import { prisma } from "@/lib/prisma";
import { APP_TIME_ZONE, toNumber } from "@/lib/format";
import type { Currency } from "@/lib/types";
import type { Prisma } from "@prisma/client";
import { greedyDenominationCounts, round2 } from "@/lib/payments";
import { refreshDailySummary } from "@/lib/daily-summary";

export type Money = Record<Currency, number>;

export const zeroMoney = (): Money => ({ CUP: 0, USD: 0 });

export function movementTotal(movement: {
  items: { quantity: number; unitPrice: number | { toString(): string } }[];
}): number {
  return movement.items.reduce(
    (acc, item) => acc + item.quantity * toNumber(item.unitPrice),
    0
  );
}

export function movementCost(movement: {
  items: { quantity: number; unitCost: number | { toString(): string } }[];
}): number {
  return movement.items.reduce(
    (acc, item) => acc + item.quantity * toNumber(item.unitCost),
    0
  );
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function addMoney(target: Money, currency: string, amount: number) {
  if (currency === "USD" || currency === "CUP") {
    target[currency] += amount;
  }
}

export type SaleWithItems = Prisma.MovementGetPayload<{
  include: { items: true };
}>;

export type PaymentRow = {
  id: string;
  date: Date;
  currency: string;
  amount: number;
  method: string;
  notes: string | null;
};

export type CustomerLedgerRow = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  createdAt: Date;
  balance: Money;
  totalCredit: Money;
  totalPaid: Money;
  lastActivity: Date | null;
  sales: {
    id: string;
    date: Date;
    currency: string;
    status: string;
    total: number;
    paidAmount: number;
  }[];
  payments: PaymentRow[];
};

export async function getCustomerLedger(): Promise<{
  rows: CustomerLedgerRow[];
  totals: Money;
  debtors: number;
}> {
  const [customers, creditSales, payments] = await Promise.all([
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    prisma.movement.findMany({
      where: {
        type: "SALE",
        paymentMethod: "CREDIT",
        status: { not: "CANCELLED" },
      },
      include: { items: true },
      orderBy: { date: "desc" },
    }),
    prisma.customerPayment.findMany({ orderBy: { date: "desc" } }),
  ]);

  const rows: CustomerLedgerRow[] = customers.map((customer) => {
    const sales = creditSales.filter((sale) => sale.customerId === customer.id);
    const customerPayments = payments.filter(
      (payment) => payment.customerId === customer.id
    );
    const balance = zeroMoney();
    const totalCredit = zeroMoney();
    const totalPaid = zeroMoney();

    for (const sale of sales) {
      const total = movementTotal(sale);
      addMoney(totalCredit, sale.currency, total);
      addMoney(balance, sale.currency, total - Number(sale.paidAmount));
    }
    for (const payment of customerPayments) {
      addMoney(totalPaid, payment.currency, Number(payment.amount));
      addMoney(balance, payment.currency, -Number(payment.amount));
    }

    const activity = [
      ...sales.map((sale) => sale.date),
      ...customerPayments.map((payment) => payment.date),
    ].sort((a, b) => b.getTime() - a.getTime());

    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      notes: customer.notes,
      createdAt: customer.createdAt,
      balance: { CUP: round(balance.CUP), USD: round(balance.USD) },
      totalCredit: {
        CUP: round(totalCredit.CUP),
        USD: round(totalCredit.USD),
      },
      totalPaid: {
        CUP: round(totalPaid.CUP),
        USD: round(totalPaid.USD),
      },
      lastActivity: activity[0] ?? null,
      sales: sales.map((sale) => ({
        id: sale.id,
        date: sale.date,
        currency: sale.currency,
        status: sale.status,
        total: round(movementTotal(sale)),
        paidAmount: round(Number(sale.paidAmount)),
      })),
      payments: customerPayments.map((payment) => ({
        id: payment.id,
        date: payment.date,
        currency: payment.currency,
        amount: round(Number(payment.amount)),
        method: payment.method,
        notes: payment.notes,
      })),
    };
  });

  const totals = zeroMoney();
  for (const row of rows) {
    addMoney(totals, "CUP", Math.max(0, row.balance.CUP));
    addMoney(totals, "USD", Math.max(0, row.balance.USD));
  }

  return {
    rows,
    totals,
    debtors: rows.filter(
      (row) => row.balance.CUP > 0.01 || row.balance.USD > 0.01
    ).length,
  };
}

export type CashDenominationSummary = {
  currency: Currency;
  denomination: number;
  quantity: number;
  subtotal: number;
};

export type CashSummary = {
  opening: Money;
  salesCash: Money;
  salesTransfer: Money;
  salesMixed: Money;
  salesDual: Money;
  creditDownpayments: Money;
  purchasesCash: Money;
  expensesCash: Money;
  collectionsCash: Money;
  expected: Money;
  counted: Money | null;
  difference: Money | null;
  salesCount: number;
  purchasesCount: number;
  expensesCount: number;
  paymentsCount: number;
  denominations: CashDenominationSummary[];
};

export type CashSessionSummary = {
  id: string;
  openedAt: Date;
  closedAt: Date | null;
  autoCloseAt: Date | null;
  autoClosed: boolean;
  notes: string | null;
  employeeName: string | null;
  shiftLabel: string | null;
  summary: CashSummary;
};

type CashMovement = Prisma.MovementGetPayload<{
  include: { items: true; payments: true };
}>;
type CashExpense = Prisma.ExpenseGetPayload<object>;
type CashPayment = Prisma.CustomerPaymentGetPayload<object>;

function inSession(
  session: {
    id: string;
    openedAt: Date;
    closedAt: Date | null;
  },
  row: { createdAt: Date; cashSessionId: string | null }
) {
  if (row.cashSessionId) return row.cashSessionId === session.id;
  const end = session.closedAt ?? new Date();
  return row.createdAt >= session.openedAt && row.createdAt <= end;
}

function summarizeWindow(
  session: {
    id: string;
    openedAt: Date;
    closedAt: Date | null;
    openingCUP: number;
    openingUSD: number;
    countedCUP: number | null;
    countedUSD: number | null;
  },
  movements: CashMovement[],
  expenses: CashExpense[],
  payments: CashPayment[],
  denominations: CashDenominationSummary[] = []
): CashSummary {
  const opening: Money = {
    CUP: Number(session.openingCUP),
    USD: Number(session.openingUSD),
  };
  const salesCash = zeroMoney();
  const salesTransfer = zeroMoney();
  const salesMixed = zeroMoney();
  const salesDual = zeroMoney();
  const creditDownpayments = zeroMoney();
  const purchasesCash = zeroMoney();
  const expensesCash = zeroMoney();
  const collectionsCash = zeroMoney();
  let salesCount = 0;
  let purchasesCount = 0;
  let expensesCount = 0;
  let paymentsCount = 0;

  for (const movement of movements) {
    if (!inSession(session, movement)) continue;
    const total = movementTotal(movement);
    if (movement.type === "SALE") {
      if (movement.status === "CANCELLED") continue;
      salesCount += 1;
      const rows = movement.payments ?? [];
      if (rows.length > 0) {
        for (const row of rows) {
          if (row.method === "CASH") {
            addMoney(salesCash, row.currency, Number(row.amount));
          } else if (row.method === "TRANSFER") {
            addMoney(salesTransfer, row.currency, Number(row.amount));
          } else if (row.method === "CREDIT") {
            addMoney(
              creditDownpayments,
              movement.currency,
              Number(movement.paidAmount)
            );
          } else if (row.method === "MIXED") {
            addMoney(salesMixed, row.currency, Number(row.amount));
            addMoney(salesCash, row.currency, Number(row.cashAmount ?? 0));
            addMoney(salesTransfer, row.currency, Number(row.transferAmount ?? 0));
          } else if (row.method === "DUAL") {
            addMoney(salesDual, "CUP", Number(row.amount));
            addMoney(salesCash, "CUP", Number(row.cupAmount ?? 0));
            addMoney(salesCash, "USD", Number(row.usdAmount ?? 0));
          }
        }
      } else if (movement.paymentMethod === "TRANSFER") {
        addMoney(salesTransfer, movement.currency, total);
      } else if (movement.paymentMethod === "CREDIT") {
        addMoney(
          creditDownpayments,
          movement.currency,
          Number(movement.paidAmount)
        );
      } else {
        addMoney(
          salesCash,
          movement.currency,
          Number(movement.paidAmount) || total
        );
      }
    } else if (
      movement.type === "PURCHASE" &&
      movement.paymentMethod === "CASH"
    ) {
      purchasesCount += 1;
      addMoney(purchasesCash, movement.currency, total);
    }
  }

  for (const expense of expenses) {
    if (!inSession(session, expense)) continue;
    if (expense.method !== "CASH") continue;
    expensesCount += 1;
    addMoney(expensesCash, expense.currency, Number(expense.amount));
  }

  for (const payment of payments) {
    if (!inSession(session, payment)) continue;
    if (payment.method !== "CASH") continue;
    paymentsCount += 1;
    addMoney(collectionsCash, payment.currency, Number(payment.amount));
  }

  const expected: Money = {
    CUP: round(
      opening.CUP +
        salesCash.CUP +
        creditDownpayments.CUP +
        collectionsCash.CUP -
        purchasesCash.CUP -
        expensesCash.CUP
    ),
    USD: round(
      opening.USD +
        salesCash.USD +
        creditDownpayments.USD +
        collectionsCash.USD -
        purchasesCash.USD -
        expensesCash.USD
    ),
  };

  const hasCount =
    session.countedCUP !== null || session.countedUSD !== null;
  const counted = hasCount
    ? {
        CUP: Number(session.countedCUP ?? 0),
        USD: Number(session.countedUSD ?? 0),
      }
    : null;
  const difference = counted
    ? {
        CUP: round(counted.CUP - expected.CUP),
        USD: round(counted.USD - expected.USD),
      }
    : null;

  return {
    opening,
    salesCash,
    salesTransfer,
    salesMixed,
    salesDual,
    creditDownpayments,
    purchasesCash,
    expensesCash,
    collectionsCash,
    expected,
    counted,
    difference,
    salesCount,
    purchasesCount,
    expensesCount,
    paymentsCount,
    denominations,
  };
}

/**
 * Cierra las cajas cuyo cierre automático ya venció.
 * Se ejecuta de forma perezosa al consultar la caja o el dashboard.
 */
export async function autoCloseDueSessions(now = new Date()) {
  const due = await prisma.cashSession.findMany({
    where: { closedAt: null, autoCloseAt: { lte: now } },
  });
  if (due.length === 0) return;

  const earliest = due.reduce(
    (min, session) => (session.openedAt < min ? session.openedAt : min),
    due[0].openedAt
  );
  const [movements, expenses, payments] = await Promise.all([
    prisma.movement.findMany({
      where: {
        createdAt: { gte: earliest },
        type: { in: ["SALE", "PURCHASE"] },
      },
      include: { items: true, payments: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.expense.findMany({
      where: { createdAt: { gte: earliest } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.customerPayment.findMany({
      where: { createdAt: { gte: earliest } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  for (const session of due) {
    const closedAt = session.autoCloseAt ?? now;
    const summary = summarizeWindow(
      { ...session, closedAt },
      movements,
      expenses,
      payments
    );
    const denominationRows = [
      ...greedyDenominationCounts(summary.expected.CUP, "CUP"),
      ...greedyDenominationCounts(summary.expected.USD, "USD"),
    ];
    await prisma.$transaction(async (tx) => {
      await tx.cashSession.update({
        where: { id: session.id },
        data: {
          closedAt,
          countedCUP: summary.expected.CUP,
          countedUSD: summary.expected.USD,
          autoClosed: true,
        },
      });
      await tx.cashDenominationCount.deleteMany({
        where: { cashSessionId: session.id },
      });
      if (denominationRows.length > 0) {
        await tx.cashDenominationCount.createMany({
          data: denominationRows.map((row) => ({
            cashSessionId: session.id,
            currency: row.currency,
            denomination: row.denomination,
            quantity: row.quantity,
          })),
        });
      }
    });
    if (session.workShiftId) {
      await prisma.workShift.update({
        where: { id: session.workShiftId },
        data: { status: "COMPLETED" },
      });
    }
    await refreshDailySummary(closedAt);
  }
}

export async function getCashSessions(): Promise<{
  sessions: CashSessionSummary[];
  open: CashSessionSummary | null;
}> {
  await autoCloseDueSessions();

  const sessions = await prisma.cashSession.findMany({
    orderBy: { openedAt: "desc" },
    include: {
      employee: { select: { name: true } },
      workShift: { select: { startAt: true, endAt: true } },
      denominations: true,
    },
  });
  if (sessions.length === 0) return { sessions: [], open: null };

  const earliest = sessions[sessions.length - 1].openedAt;
  const [movements, expenses, payments] = await Promise.all([
    prisma.movement.findMany({
      where: {
        createdAt: { gte: earliest },
        type: { in: ["SALE", "PURCHASE"] },
      },
      include: { items: true, payments: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.expense.findMany({
      where: { createdAt: { gte: earliest } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.customerPayment.findMany({
      where: { createdAt: { gte: earliest } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const summaries: CashSessionSummary[] = sessions.map((session) => {
    const denominations: CashDenominationSummary[] = session.denominations
      .filter((row) => row.quantity > 0)
      .map((row): CashDenominationSummary => ({
        currency: row.currency === "USD" ? "USD" : "CUP",
        denomination: Number(row.denomination),
        quantity: row.quantity,
        subtotal: round2(Number(row.denomination) * row.quantity),
      }))
      .sort((a, b) =>
        a.currency === b.currency
          ? b.denomination - a.denomination
          : a.currency.localeCompare(b.currency)
      );
    return {
      id: session.id,
      openedAt: session.openedAt,
      closedAt: session.closedAt,
      autoCloseAt: session.autoCloseAt,
      autoClosed: session.autoClosed,
      notes: session.notes,
      employeeName: session.employee?.name ?? null,
      shiftLabel: session.workShift
        ? `${session.workShift.startAt.toLocaleTimeString("es-ES", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: APP_TIME_ZONE,
          })} – ${session.workShift.endAt.toLocaleTimeString("es-ES", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: APP_TIME_ZONE,
          })}`
        : null,
      summary: summarizeWindow(
        session,
        movements,
        expenses,
        payments,
        denominations
      ),
    };
  });

  return {
    sessions: summaries,
    open: summaries.find((session) => session.closedAt === null) ?? null,
  };
}

export async function getCashOpen(): Promise<CashSessionSummary | null> {
  const { open } = await getCashSessions();
  return open;
}

export function saleProfit(sale: SaleWithItems): number {
  return movementTotal(sale) - movementCost(sale);
}
