import type { Tax } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export type TaxPeriod = {
  start: Date;
  end: Date;
  label: string;
};

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Devuelve el período ya cerrado más reciente para una frecuencia.
 * Por ejemplo, para un impuesto mensual en diciembre devuelve noviembre.
 */
export function lastClosedPeriod(
  frequency: string,
  now: Date = new Date()
): TaxPeriod | null {
  const year = now.getFullYear();
  const month = now.getMonth();

  if (frequency === "DAILY") {
    const start = startOfDay(now);
    start.setDate(start.getDate() - 1);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return {
      start,
      end,
      label: `${start.getDate()} ${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
    };
  }

  if (frequency === "MONTHLY") {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 1);
    return {
      start,
      end,
      label: `${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
    };
  }

  if (frequency === "QUARTERLY") {
    const currentQuarter = Math.floor(month / 3);
    const start = new Date(year, currentQuarter * 3 - 3, 1);
    const end = new Date(year, currentQuarter * 3, 1);
    return {
      start,
      end,
      label: `T${Math.floor(start.getMonth() / 3) + 1} ${start.getFullYear()}`,
    };
  }

  if (frequency === "YEARLY") {
    const start = new Date(year - 1, 0, 1);
    const end = new Date(year, 0, 1);
    return { start, end, label: `Año ${start.getFullYear()}` };
  }

  return null;
}

/** Período en curso (para generar una provisión anticipada a mano). */
export function currentPeriod(
  frequency: string,
  now: Date = new Date()
): TaxPeriod | null {
  const year = now.getFullYear();
  const month = now.getMonth();

  if (frequency === "DAILY") {
    const start = startOfDay(now);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return {
      start,
      end,
      label: `${start.getDate()} ${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
    };
  }

  if (frequency === "MONTHLY") {
    const start = new Date(year, month, 1);
    const end = new Date(year, month + 1, 1);
    return {
      start,
      end,
      label: `${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
    };
  }

  if (frequency === "QUARTERLY") {
    const quarter = Math.floor(month / 3);
    const start = new Date(year, quarter * 3, 1);
    const end = new Date(year, quarter * 3 + 3, 1);
    return {
      start,
      end,
      label: `T${quarter + 1} ${start.getFullYear()}`,
    };
  }

  if (frequency === "YEARLY") {
    const start = new Date(year, 0, 1);
    const end = new Date(year + 1, 0, 1);
    return { start, end, label: `Año ${start.getFullYear()}` };
  }

  return null;
}

export function taxDueDate(periodEnd: Date, dueDay: number): Date {
  const due = new Date(periodEnd);
  due.setDate(due.getDate() + Math.max(1, Math.min(60, Math.round(dueDay))));
  return due;
}

/**
 * Calcula la base gravable de una regla en un período.
 * Solo considera ventas completadas (no canceladas ni abiertas).
 */
export async function computeTaxBase(
  tax: Pick<
    Tax,
    "method" | "amount" | "base" | "currency" | "productId" | "rate"
  >,
  start: Date,
  end: Date
): Promise<{ base: number; amount: number }> {
  if (tax.method === "FIXED") {
    return { base: 0, amount: Math.max(0, Number(tax.amount)) };
  }

  const rate = Math.max(0, Number(tax.rate));

  if (tax.base === "PAYROLL") {
    const expenses = await prisma.expense.findMany({
      where: {
        category: "Salarios",
        currency: tax.currency,
        date: { gte: start, lt: end },
      },
      select: { amount: true },
    });
    const base = expenses.reduce((acc, expense) => acc + Number(expense.amount), 0);
    return { base, amount: (base * rate) / 100 };
  }

  const sales = await prisma.movement.findMany({
    where: {
      type: "SALE",
      status: "COMPLETED",
      currency: tax.currency,
      date: { gte: start, lt: end },
    },
    include: { items: true },
  });

  let base = 0;
  for (const sale of sales) {
    for (const item of sale.items) {
      if (tax.base === "PRODUCT" && item.productId !== tax.productId) continue;
      const price = Number(item.unitPrice);
      const cost = tax.base === "PROFIT" ? Number(item.unitCost) : 0;
      base += (price - cost) * item.quantity;
    }
  }

  return { base, amount: (base * rate) / 100 };
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Genera la obligación de un período si todavía no existe.
 * No duplica: usa sourceTaxId + periodStart como llave lógica.
 */
export async function accrueTaxForPeriod(
  taxId: string,
  period: TaxPeriod
): Promise<Tax | null> {
  const rule = await prisma.tax.findUnique({ where: { id: taxId } });
  if (!rule || !rule.autoApply || rule.sourceTaxId) return null;

  const existing = await prisma.tax.findFirst({
    where: { sourceTaxId: rule.id, periodStart: period.start },
  });
  if (existing) return existing;

  const { amount } = await computeTaxBase(rule, period.start, period.end);
  if (!(amount > 0)) return null;

  return prisma.tax.create({
    data: {
      name: rule.name,
      amount: round(amount),
      currency: rule.currency,
      frequency: rule.frequency,
      dueDate: taxDueDate(period.end, rule.dueDay),
      status: "PENDING",
      periodLabel: period.label,
      notes: rule.notes,
      autoApply: false,
      method: rule.method,
      base: rule.base,
      rate: rule.rate,
      dueDay: rule.dueDay,
      productId: rule.productId,
      generated: true,
      sourceTaxId: rule.id,
      periodStart: period.start,
      periodEnd: period.end,
    },
  });
}

/**
 * Cierra los períodos vencidos: genera automáticamente las obligaciones
 * de las reglas activas para el último día/mes/trimestre/año terminado.
 */
export async function ensureAutoTaxes(): Promise<number> {
  const rules = await prisma.tax.findMany({
    where: { autoApply: true, sourceTaxId: null },
  });

  let created = 0;
  for (const rule of rules) {
    const period = lastClosedPeriod(rule.frequency);
    if (!period) continue;
    const before = await prisma.tax.findFirst({
      where: { sourceTaxId: rule.id, periodStart: period.start },
      select: { id: true },
    });
    if (before) continue;
    const tax = await accrueTaxForPeriod(rule.id, period);
    if (tax) created += 1;
  }
  return created;
}

/** Provisiona el período en curso (botón manual del módulo de impuestos). */
export async function accrueCurrentTaxes(): Promise<{
  created: number;
  skipped: number;
}> {
  const rules = await prisma.tax.findMany({
    where: { autoApply: true, sourceTaxId: null },
  });

  let created = 0;
  let skipped = 0;
  for (const rule of rules) {
    const period = currentPeriod(rule.frequency);
    if (!period) {
      skipped += 1;
      continue;
    }
    const existing = await prisma.tax.findFirst({
      where: { sourceTaxId: rule.id, periodStart: period.start },
      select: { id: true },
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    const tax = await accrueTaxForPeriod(rule.id, period);
    if (tax) created += 1;
    else skipped += 1;
  }
  return { created, skipped };
}
