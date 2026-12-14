import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { movementCost, movementTotal } from "@/lib/finance";

export type PeriodTotals = {
  revenue: number;
  cost: number;
  purchases: number;
  losses: number;
  expenses: number;
  taxes: number;
  profit: number;
  net: number;
  activity: boolean;
};

export type PeriodBucket = {
  label: string;
  start: Date;
  byCurrency: Record<string, PeriodTotals>;
};

export type ReportExtremes = {
  best: Record<string, { label: string; net: number } | null>;
  worst: Record<string, { label: string; net: number } | null>;
};

const CURRENCIES = ["USD", "CUP"] as const;

function emptyTotals(): PeriodTotals {
  return {
    revenue: 0,
    cost: 0,
    purchases: 0,
    losses: 0,
    expenses: 0,
    taxes: 0,
    profit: 0,
    net: 0,
    activity: false,
  };
}

function startOfWeek(d: Date): Date {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  const diff = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - diff);
  return date;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function fmtDay(d: Date): string {
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type ExpenseRow = {
  date: Date;
  currency: string;
  amount: number;
  category: string;
};

export async function getReports() {
  await connection();

  const [sales, purchases, losses, expenses, taxes] = await Promise.all([
    prisma.movement.findMany({
      where: { type: "SALE", status: { not: "CANCELLED" } },
      include: { items: { include: { product: true } } },
      orderBy: { date: "desc" },
    }),
    prisma.movement.findMany({
      where: { type: "PURCHASE" },
      include: { items: true },
    }),
    prisma.movement.findMany({
      where: { type: "LOSS" },
      include: { items: true },
    }),
    prisma.expense.findMany({ orderBy: { date: "desc" } }),
    prisma.tax.findMany({ where: { status: "PAID" } }),
  ]);

  const now = new Date();
  const currentWeekStart = startOfWeek(now);
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const weekStarts: Date[] = [];
  for (let i = 7; i >= 0; i--) {
    weekStarts.push(addDays(currentWeekStart, -7 * i));
  }

  const monthStarts: Date[] = [];
  for (let i = 5; i >= 0; i--) {
    monthStarts.push(new Date(now.getFullYear(), now.getMonth() - i, 1));
  }

  function fillBuckets(starts: Date[], weekMode: boolean): PeriodBucket[] {
    return starts.map((start) => {
      const end = weekMode
        ? addDays(start, 7)
        : new Date(start.getFullYear(), start.getMonth() + 1, 1);

      const bucket: PeriodBucket = {
        label: weekMode
          ? `${capitalize(fmtDay(start))} – ${capitalize(fmtDay(addDays(end, -1)))}`
          : capitalize(
              start.toLocaleDateString("es-ES", {
                month: "long",
                year: "numeric",
              })
            ),
        start,
        byCurrency: Object.fromEntries(
          CURRENCIES.map((currency) => [currency, emptyTotals()])
        ),
      };

      for (const movement of sales) {
        if (movement.date < start || movement.date >= end) continue;
        const totals = bucket.byCurrency[movement.currency];
        if (!totals) continue;
        totals.revenue += movementTotal(movement);
        totals.cost += movementCost(movement);
        totals.activity = true;
      }

      for (const movement of purchases) {
        if (movement.date < start || movement.date >= end) continue;
        const totals = bucket.byCurrency[movement.currency];
        if (!totals) continue;
        totals.purchases += movementTotal(movement);
        totals.activity = true;
      }

      for (const movement of losses) {
        if (movement.date < start || movement.date >= end) continue;
        const totals = bucket.byCurrency[movement.currency];
        if (!totals) continue;
        totals.losses += movementTotal(movement);
        totals.activity = true;
      }

      for (const expense of expenses) {
        if (expense.date < start || expense.date >= end) continue;
        const totals = bucket.byCurrency[expense.currency];
        if (!totals) continue;
        totals.expenses += Number(expense.amount);
        totals.activity = true;
      }

      for (const tax of taxes) {
        const paidDate = tax.paidAt ?? tax.dueDate;
        if (paidDate < start || paidDate >= end) continue;
        const totals = bucket.byCurrency[tax.currency];
        if (!totals) continue;
        totals.taxes += Number(tax.amount);
        totals.activity = true;
      }

      for (const currency of CURRENCIES) {
        const totals = bucket.byCurrency[currency];
        totals.profit = totals.revenue - totals.cost;
        totals.net =
          totals.profit - totals.losses - totals.expenses - totals.taxes;
        totals.revenue = Math.round(totals.revenue * 100) / 100;
        totals.cost = Math.round(totals.cost * 100) / 100;
        totals.profit = Math.round(totals.profit * 100) / 100;
        totals.losses = Math.round(totals.losses * 100) / 100;
        totals.purchases = Math.round(totals.purchases * 100) / 100;
        totals.expenses = Math.round(totals.expenses * 100) / 100;
        totals.taxes = Math.round(totals.taxes * 100) / 100;
        totals.net = Math.round(totals.net * 100) / 100;
      }

      return bucket;
    });
  }

  const weeks = fillBuckets(weekStarts, true);
  const months = fillBuckets(monthStarts, false);

  function extremes(buckets: PeriodBucket[]): ReportExtremes {
    const best: ReportExtremes["best"] = {};
    const worst: ReportExtremes["worst"] = {};

    for (const currency of CURRENCIES) {
      const active = buckets.filter(
        (bucket) => bucket.byCurrency[currency].activity
      );
      if (active.length === 0) {
        best[currency] = null;
        worst[currency] = null;
        continue;
      }
      const sorted = [...active].sort(
        (a, b) => a.byCurrency[currency].net - b.byCurrency[currency].net
      );
      worst[currency] = {
        label: sorted[0].label,
        net: sorted[0].byCurrency[currency].net,
      };
      best[currency] = {
        label: sorted[sorted.length - 1].label,
        net: sorted[sorted.length - 1].byCurrency[currency].net,
      };
    }

    return { best, worst };
  }

  const monthsTrend = months.map((bucket) => ({
    label: bucket.label.split(" ")[0]?.slice(0, 3),
    fullLabel: bucket.label,
    CUP: {
      revenue: bucket.byCurrency.CUP.revenue,
      net: bucket.byCurrency.CUP.net,
      expenses: bucket.byCurrency.CUP.expenses,
    },
    USD: {
      revenue: bucket.byCurrency.USD.revenue,
      net: bucket.byCurrency.USD.net,
      expenses: bucket.byCurrency.USD.expenses,
    },
  }));

  const monthlySales = sales.filter((sale) => sale.date >= currentMonthStart);
  const topProductsMap = new Map<
    string,
    {
      name: string;
      currency: string;
      quantity: number;
      revenue: number;
    }
  >();
  for (const sale of monthlySales) {
    for (const item of sale.items) {
      const key = `${sale.currency}:${item.productId}`;
      const current = topProductsMap.get(key) ?? {
        name: item.product.name,
        currency: sale.currency,
        quantity: 0,
        revenue: 0,
      };
      current.quantity += item.quantity;
      current.revenue += item.quantity * Number(item.unitPrice);
      topProductsMap.set(key, current);
    }
  }
  const topProducts = [...topProductsMap.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const paymentBreakdown: Record<
    string,
    { CASH: number; TRANSFER: number; CREDIT: number }
  > = {
    CUP: { CASH: 0, TRANSFER: 0, CREDIT: 0 },
    USD: { CASH: 0, TRANSFER: 0, CREDIT: 0 },
  };
  for (const sale of monthlySales) {
    const totals = paymentBreakdown[sale.currency];
    if (!totals) continue;
    const method =
      sale.paymentMethod === "TRANSFER"
        ? "TRANSFER"
        : sale.paymentMethod === "CREDIT"
          ? "CREDIT"
          : "CASH";
    totals[method] += movementTotal(sale);
  }

  const expenseByCategory = new Map<
    string,
    { CUP: number; USD: number }
  >();
  for (const expense of expenses as ExpenseRow[]) {
    if (expense.date < currentMonthStart) continue;
    const current = expenseByCategory.get(expense.category) ?? {
      CUP: 0,
      USD: 0,
    };
    if (expense.currency === "CUP") current.CUP += Number(expense.amount);
    if (expense.currency === "USD") current.USD += Number(expense.amount);
    expenseByCategory.set(expense.category, current);
  }

  return {
    weeks,
    months,
    currentWeek: weeks[weeks.length - 1],
    currentMonth: months[months.length - 1],
    weekExtremes: extremes(weeks),
    monthExtremes: extremes(months),
    monthsTrend,
    topProducts,
    paymentBreakdown,
    expenseByCategory: [...expenseByCategory.entries()]
      .map(([category, amounts]) => ({ category, ...amounts }))
      .sort((a, b) => b.CUP + b.USD - (a.CUP + a.USD)),
  };
}
