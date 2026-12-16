import type { Currency, PaymentMethod } from "@/lib/types";
import { PAYMENT_METHODS } from "@/lib/types";

export const DEFAULT_USD_TO_CUP_RATE = 320;

/** Billetes y monedas contados en el cierre de caja. */
export const CASH_DENOMINATIONS: Record<Currency, number[]> = {
  CUP: [1000, 500, 200, 100, 50, 20, 10, 5, 1],
  USD: [100, 50, 20, 10, 5, 2, 1],
};

export function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function denominationFieldName(currency: Currency, denomination: number) {
  return `denom_${currency}_${denomination}`;
}

export function countedFromDenominations(
  counts: { currency: string; denomination: number; quantity: number }[],
  currency: Currency
): number {
  return round2(
    counts
      .filter((row) => row.currency === currency)
      .reduce(
        (acc, row) => acc + Number(row.denomination) * Math.max(0, Number(row.quantity) || 0),
        0
      )
  );
}

/** Descompone un monto en la menor cantidad de billetes/monedas disponibles. */
export function greedyDenominationCounts(
  amount: number,
  currency: Currency
): { currency: Currency; denomination: number; quantity: number }[] {
  let remaining = Math.max(0, round2(amount));
  const rows: { currency: Currency; denomination: number; quantity: number }[] = [];
  for (const denomination of CASH_DENOMINATIONS[currency]) {
    if (remaining <= 0) break;
    const quantity = Math.floor((remaining + 1e-6) / denomination);
    if (quantity > 0) {
      rows.push({ currency, denomination, quantity });
      remaining = round2(remaining - quantity * denomination);
    }
  }
  return rows;
}

export type PaymentMixTotals = Record<PaymentMethod, number>;
export type PaymentMix = Record<Currency, PaymentMixTotals>;

export function emptyPaymentMix(): PaymentMix {
  const row = (): PaymentMixTotals =>
    Object.fromEntries(PAYMENT_METHODS.map((method) => [method, 0])) as PaymentMixTotals;
  return { CUP: row(), USD: row() };
}

export type SaleLikeForMix = {
  currency: string;
  paymentMethod: string;
  total: number;
  payments?: { method: string; amount: number }[];
};

export function addSalePaymentToMix(mix: PaymentMix, sale: SaleLikeForMix) {
  const currency = sale.currency as Currency;
  const bucket = mix[currency];
  if (!bucket) return;
  const rows = sale.payments ?? [];
  if (rows.length > 0) {
    for (const row of rows) {
      const method = PAYMENT_METHODS.includes(row.method as PaymentMethod)
        ? (row.method as PaymentMethod)
        : "CASH";
      bucket[method] += Number(row.amount) || 0;
    }
    return;
  }
  const method = PAYMENT_METHODS.includes(sale.paymentMethod as PaymentMethod)
    ? (sale.paymentMethod as PaymentMethod)
    : "CASH";
  bucket[method] += sale.total;
}

export type PaymentRowInput = {
  method: PaymentMethod;
  currency: Currency;
  amount: number;
  cashAmount?: number | null;
  transferAmount?: number | null;
  cashPercent?: number | null;
  transferPercent?: number | null;
  usdAmount?: number | null;
  cupAmount?: number | null;
  exchangeRate?: number | null;
};

export type BuildPaymentInput = {
  method: PaymentMethod;
  currency: Currency;
  total: number;
  paidAmountRaw?: number;
  mixedCashPercentRaw?: number;
  mixedTransferPercentRaw?: number;
  dualUsdRaw?: number;
  exchangeRateRaw?: number;
  fallbackRate: number;
};

export function buildSalePayment(
  input: BuildPaymentInput
): { error: string } | { paidAmount: number; row: PaymentRowInput } {
  const { method, currency, total } = input;
  const amount = round2(total);

  if (method === "CASH" || method === "TRANSFER") {
    return {
      paidAmount: amount,
      row: { method, currency, amount },
    };
  }

  if (method === "CREDIT") {
    return {
      paidAmount: round2(Math.max(0, input.paidAmountRaw ?? 0)),
      row: { method: "CREDIT", currency, amount },
    };
  }

  if (method === "MIXED") {
    let transfer = input.mixedTransferPercentRaw;
    let cash = input.mixedCashPercentRaw;
    const hasTransfer = typeof transfer === "number" && Number.isFinite(transfer);
    const hasCash = typeof cash === "number" && Number.isFinite(cash);
    if (!hasTransfer && !hasCash) {
      transfer = 50;
      cash = 50;
    } else if (!hasTransfer) {
      transfer = 100 - (cash as number);
    } else if (!hasCash) {
      cash = 100 - (transfer as number);
    }
    const transferPercent = round2(transfer as number);
    const cashPercent = round2(cash as number);
    if (
      transferPercent < 0 ||
      cashPercent < 0 ||
      Math.abs(transferPercent + cashPercent - 100) > 0.01
    ) {
      return {
        error:
          "En el pago mixto, los porcentajes de transferencia y efectivo deben sumar 100%.",
      };
    }
    const cashAmount = round2((amount * cashPercent) / 100);
    const transferAmount = round2(amount - cashAmount);
    return {
      paidAmount: amount,
      row: {
        method: "MIXED",
        currency,
        amount,
        cashAmount,
        transferAmount,
        cashPercent,
        transferPercent,
      },
    };
  }

  // DUAL: parte en USD a la tasa de toque y el resto en CUP.
  if (currency !== "CUP") {
    return {
      error: "El pago en doble moneda solo está disponible para ventas en CUP.",
    };
  }
  const usdAmount = round2(input.dualUsdRaw ?? 0);
  if (!(usdAmount > 0)) {
    return { error: "Indica cuántos USD entrega el cliente en el pago doble moneda." };
  }
  const exchangeRate =
    input.exchangeRateRaw && input.exchangeRateRaw > 0
      ? input.exchangeRateRaw
      : input.fallbackRate;
  if (!(exchangeRate > 0)) {
    return { error: "La tasa de cambio USD→CUP no es válida." };
  }
  const usdValue = round2(usdAmount * exchangeRate);
  if (usdValue > amount + 0.01) {
    return {
      error:
        "La parte pagada en USD supera el total de la venta. Ajusta la cantidad de dólares.",
    };
  }
  const cupAmount = round2(Math.max(0, amount - usdValue));
  return {
    paidAmount: amount,
    row: {
      method: "DUAL",
      currency: "CUP",
      amount,
      usdAmount,
      cupAmount,
      exchangeRate,
    },
  };
}
