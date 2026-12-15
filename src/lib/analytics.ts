import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/format";
import {
  addMoney,
  getCashSessions,
  getCustomerLedger,
  movementCost,
  movementTotal,
  zeroMoney,
  type Money,
} from "@/lib/finance";
import { ensureInventorySetup } from "@/lib/inventory";
import type { Currency } from "@/lib/types";

const DAY = 24 * 60 * 60 * 1000;
const CURRENCIES = ["CUP", "USD"] as const;

export const ANALYTICS_PERIODS = [
  { key: "week", label: "Esta semana" },
  { key: "month", label: "Este mes" },
  { key: "prev-month", label: "Mes anterior" },
  { key: "quarter", label: "3 meses" },
  { key: "year", label: "Este año" },
] as const;

export type AnalyticsPeriodKey = (typeof ANALYTICS_PERIODS)[number]["key"];

type Range = { start: Date; end: Date };

export type AnalyticsPeriod = {
  key: AnalyticsPeriodKey;
  label: string;
  rangeLabel: string;
  previousLabel: string;
  start: Date;
  end: Date;
  previousStart: Date;
  previousEnd: Date;
  days: number;
  groupBy: "day" | "week" | "month";
};

export type CurrencyTotals = {
  revenue: number;
  cost: number;
  profit: number;
  losses: number;
  expenses: number;
  taxes: number;
  salaryExpenses: number;
  net: number;
  units: number;
  count: number;
  avgTicket: number;
  margin: number;
};

export type PeriodTotals = Record<Currency, CurrencyTotals>;

export type MetricChange = Record<Currency, number | null>;

export type PeriodChange = {
  revenue: MetricChange;
  profit: MetricChange;
  net: MetricChange;
  expenses: MetricChange;
  losses: MetricChange;
  avgTicket: MetricChange;
  count: MetricChange;
  units: MetricChange;
};

export type ProductPerformance = {
  productId: string;
  name: string;
  unit: string | null;
  currency: Currency;
  quantity: number;
  revenue: number;
  cost: number;
  profit: number;
  margin: number;
  share: number;
};

export type DeadStockItem = {
  id: string;
  name: string;
  unit: string | null;
  currency: Currency;
  quantity: number;
  costPrice: number;
  value: number;
  lastSale: Date | null;
  daysSinceSale: number | null;
};

export type WarehouseSnapshot = {
  id: string;
  name: string;
  type: string;
  references: number;
  units: number;
  lowStock: number;
  valueCUP: number;
  valueUSD: number;
};

export type LowStockItem = {
  id: string;
  name: string;
  unit: string | null;
  currency: Currency;
  quantity: number;
  minStock: number;
};

export type ExpiringItem = {
  id: string;
  name: string;
  unit: string | null;
  currency: Currency;
  quantity: number;
  value: number;
  days: number;
};

export type DebtorSnapshot = {
  id: string;
  name: string;
  phone: string | null;
  balanceCUP: number;
  balanceUSD: number;
  overdueCUP: number;
  overdueUSD: number;
  overdueCount: number;
  oldestDue: Date | null;
  nextDue: Date | null;
  lastActivity: Date | null;
};

export type BreakEvenSnapshot = {
  grossMargin: Record<Currency, number>;
  fixedCosts: Money;
  revenueNeeded: Record<Currency, number | null>;
  monthlyRevenue: Money;
  progress: Record<Currency, number | null>;
  gap: Money;
};

export type InsightTone = "danger" | "warning" | "info" | "success";

export type Insight = {
  tone: InsightTone;
  title: string;
  text: string;
  href: string;
  action: string;
};

type TaxRow = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  dueDate: Date;
  status: string;
  paidAt: Date | null;
};

type ExpenseRow = {
  category: string;
  amount: number;
  currency: string;
  date: Date;
};

type SaleItemRow = {
  productId: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  product: { name: string; unit: string | null; costPrice: number };
};

type SaleRow = {
  id: string;
  date: Date;
  currency: string;
  items: SaleItemRow[];
};

type MovementRow = {
  id: string;
  date: Date;
  currency: string;
  items: { productId: string; quantity: number; unitPrice: number; unitCost: number }[];
};

function startOfDay(date: Date) {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value;
}

function startOfWeek(date: Date) {
  const value = startOfDay(date);
  const diff = (value.getDay() + 6) % 7;
  value.setDate(value.getDate() - diff);
  return value;
}

function addDays(date: Date, days: number) {
  const value = new Date(date);
  value.setDate(value.getDate() + days);
  return value;
}

function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function shortDay(date: Date) {
  return capitalize(
    date.toLocaleDateString("es-ES", { day: "numeric", month: "short" })
  );
}

function longDay(date: Date) {
  return capitalize(
    date.toLocaleDateString("es-ES", {
      weekday: "short",
      day: "numeric",
      month: "short",
    })
  );
}

function monthLabel(date: Date) {
  return capitalize(
    date.toLocaleDateString("es-ES", { month: "long", year: "numeric" })
  );
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

function monthlySalary(amount: number, frequency: string) {
  if (frequency === "WEEKLY") return amount * 4.333;
  if (frequency === "DAILY") return amount * 30;
  return amount;
}

function inRange(date: Date, range: Range) {
  return date >= range.start && date < range.end;
}

function displayEnd(period: AnalyticsPeriod) {
  return new Date(period.end.getTime() - 1);
}

export function resolveAnalyticsPeriod(
  raw: string | undefined,
  now = new Date()
): AnalyticsPeriod {
  const known = ANALYTICS_PERIODS.some((item) => item.key === raw);
  const key: AnalyticsPeriodKey = known
    ? (raw as AnalyticsPeriodKey)
    : "month";

  let start: Date;
  let end = now;
  let label = "Este mes";
  let previousLabel = "Tramo anterior";
  let groupBy: AnalyticsPeriod["groupBy"] = "day";

  if (key === "week") {
    start = startOfWeek(now);
    label = "Esta semana";
    previousLabel = "Semana anterior (mismo tramo)";
  } else if (key === "prev-month") {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 1);
    label = "Mes anterior";
    previousLabel = "Mes anterior a ese";
  } else if (key === "quarter") {
    start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    label = "Últimos 3 meses";
    previousLabel = "3 meses anteriores";
    groupBy = "week";
  } else if (key === "year") {
    start = new Date(now.getFullYear(), 0, 1);
    label = "Este año";
    previousLabel = "Año anterior (mismo tramo)";
    groupBy = "month";
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const span = Math.max(DAY, end.getTime() - start.getTime());
  const previousEnd = start;
  const previousStart =
    key === "prev-month"
      ? new Date(now.getFullYear(), now.getMonth() - 2, 1)
      : new Date(start.getTime() - span);
  const period: AnalyticsPeriod = {
    key,
    label,
    rangeLabel: "",
    previousLabel,
    start,
    end,
    previousStart,
    previousEnd,
    days: Math.max(1, Math.ceil(span / DAY)),
    groupBy,
  };

  period.rangeLabel = `${shortDay(period.start)} – ${shortDay(
    displayEnd(period)
  )}`;

  return period;
}

function emptyCurrencyTotals(): CurrencyTotals {
  return {
    revenue: 0,
    cost: 0,
    profit: 0,
    losses: 0,
    expenses: 0,
    taxes: 0,
    salaryExpenses: 0,
    net: 0,
    units: 0,
    count: 0,
    avgTicket: 0,
    margin: 0,
  };
}

function buildTotals(
  range: Range,
  sales: SaleRow[],
  losses: MovementRow[],
  expenses: ExpenseRow[],
  taxes: TaxRow[]
): PeriodTotals {
  const totals: PeriodTotals = {
    CUP: emptyCurrencyTotals(),
    USD: emptyCurrencyTotals(),
  };

  for (const sale of sales) {
    if (!inRange(sale.date, range)) continue;
    const currency = sale.currency as Currency;
    const row = totals[currency];
    if (!row) continue;
    row.count += 1;
    row.revenue += movementTotal(sale);
    row.cost += movementCost(sale);
    row.units += sale.items.reduce((acc, item) => acc + item.quantity, 0);
  }

  for (const loss of losses) {
    if (!inRange(loss.date, range)) continue;
    const row = totals[loss.currency as Currency];
    if (!row) continue;
    row.losses += movementTotal(loss);
  }

  for (const expense of expenses) {
    if (!inRange(expense.date, range)) continue;
    const row = totals[expense.currency as Currency];
    if (!row) continue;
    const amount = Number(expense.amount);
    row.expenses += amount;
    if (expense.category === "Salarios") row.salaryExpenses += amount;
  }

  for (const tax of taxes) {
    if (tax.status !== "PAID") continue;
    const paidAt = tax.paidAt ?? tax.dueDate;
    if (!inRange(paidAt, range)) continue;
    const row = totals[tax.currency as Currency];
    if (!row) continue;
    row.taxes += Number(tax.amount);
  }

  for (const currency of CURRENCIES) {
    const row = totals[currency];
    row.revenue = round(row.revenue);
    row.cost = round(row.cost);
    row.profit = round(row.revenue - row.cost);
    row.losses = round(row.losses);
    row.expenses = round(row.expenses);
    row.taxes = round(row.taxes);
    row.salaryExpenses = round(row.salaryExpenses);
    row.net = round(row.profit - row.losses - row.expenses - row.taxes);
    row.avgTicket = row.count > 0 ? round(row.revenue / row.count) : 0;
    row.margin = row.revenue > 0 ? round((row.profit / row.revenue) * 100) : 0;
  }

  return totals;
}

function makeChange(
  current: PeriodTotals,
  previous: PeriodTotals,
  metric: keyof CurrencyTotals
): MetricChange {
  return {
    CUP: percentChange(current.CUP[metric], previous.CUP[metric]),
    USD: percentChange(current.USD[metric], previous.USD[metric]),
  };
}

function buildTrend(
  period: AnalyticsPeriod,
  sales: SaleRow[],
  losses: MovementRow[],
  expenses: ExpenseRow[],
  taxes: TaxRow[]
) {
  const buckets: { start: Date; end: Date; label: string; fullLabel: string }[] =
    [];

  if (period.groupBy === "month") {
    let cursor = new Date(period.start.getFullYear(), period.start.getMonth(), 1);
    while (cursor < period.end) {
      const next = addMonths(cursor, 1);
      buckets.push({
        start: cursor,
        end: next,
        label: capitalize(
          cursor.toLocaleDateString("es-ES", { month: "short" })
        ),
        fullLabel: monthLabel(cursor),
      });
      cursor = next;
    }
  } else if (period.groupBy === "week") {
    let cursor = startOfWeek(period.start);
    while (cursor < period.end) {
      const next = addDays(cursor, 7);
      buckets.push({
        start: cursor,
        end: next,
        label: shortDay(cursor),
        fullLabel: `${shortDay(cursor)} – ${shortDay(addDays(next, -1))}`,
      });
      cursor = next;
    }
  } else {
    let cursor = startOfDay(period.start);
    while (cursor < period.end) {
      const next = addDays(cursor, 1);
      buckets.push({
        start: cursor,
        end: next,
        label: cursor.toLocaleDateString("es-ES", {
          day: "numeric",
          month: "short",
        }),
        fullLabel: longDay(cursor),
      });
      cursor = next;
    }
  }

  const trend: Record<
    Currency,
    { label: string; fullLabel: string; revenue: number; net: number; expenses: number }[]
  > = { CUP: [], USD: [] };

  for (const bucket of buckets) {
    const totals = buildTotals(bucket, sales, losses, expenses, taxes);
    for (const currency of CURRENCIES) {
      trend[currency].push({
        label: bucket.label,
        fullLabel: bucket.fullLabel,
        revenue: totals[currency].revenue,
        net: totals[currency].net,
        expenses: totals[currency].expenses,
      });
    }
  }

  return trend;
}

export async function getAnalytics(rawPeriod?: string) {
  await connection();

  const now = new Date();
  const period = resolveAnalyticsPeriod(rawPeriod, now);
  const inventory = await ensureInventorySetup();

  const [
    sales,
    losses,
    expenses,
    taxes,
    products,
    warehouses,
    customerLedger,
    cash,
    employees,
    creditSales,
  ] = await Promise.all([
    prisma.movement.findMany({
      where: { type: "SALE", status: { not: "CANCELLED" } },
      include: {
        items: {
          include: {
            product: { select: { name: true, unit: true, costPrice: true } },
          },
        },
      },
      orderBy: { date: "desc" },
    }),
    prisma.movement.findMany({
      where: { type: "LOSS" },
      include: { items: true },
      orderBy: { date: "desc" },
    }),
    prisma.expense.findMany({ orderBy: { date: "desc" } }),
    prisma.tax.findMany({ orderBy: { dueDate: "asc" } }),
    prisma.product.findMany({
      include: { category: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.warehouse.findMany({
      include: {
        stocks: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                unit: true,
                currency: true,
                costPrice: true,
                minStock: true,
              },
            },
          },
        },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    }),
    getCustomerLedger(),
    getCashSessions(),
    prisma.employee.findMany({ orderBy: { name: "asc" } }),
    prisma.movement.findMany({
      where: {
        type: "SALE",
        paymentMethod: "CREDIT",
        status: { not: "CANCELLED" },
      },
      include: {
        items: true,
        customer: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { date: "asc" },
    }),
  ]);

  const current = buildTotals(period, sales, losses, expenses, taxes);
  const previous = buildTotals(
    { start: period.previousStart, end: period.previousEnd },
    sales,
    losses,
    expenses,
    taxes
  );

  const change: PeriodChange = {
    revenue: makeChange(current, previous, "revenue"),
    profit: makeChange(current, previous, "profit"),
    net: makeChange(current, previous, "net"),
    expenses: makeChange(current, previous, "expenses"),
    losses: makeChange(current, previous, "losses"),
    avgTicket: makeChange(current, previous, "avgTicket"),
    count: makeChange(current, previous, "count"),
    units: makeChange(current, previous, "units"),
  };

  const trend = buildTrend(period, sales, losses, expenses, taxes);

  const selectedSales = sales.filter((sale) => inRange(sale.date, period));

  const productMap = new Map<
    string,
    {
      productId: string;
      name: string;
      unit: string | null;
      currency: Currency;
      quantity: number;
      revenue: number;
      cost: number;
    }
  >();
  for (const sale of selectedSales) {
    const currency = sale.currency as Currency;
    if (!CURRENCIES.includes(currency)) continue;
    for (const item of sale.items) {
      const key = `${currency}:${item.productId}`;
      const row = productMap.get(key) ?? {
        productId: item.productId,
        name: item.product.name,
        unit: item.product.unit,
        currency,
        quantity: 0,
        revenue: 0,
        cost: 0,
      };
      row.quantity += item.quantity;
      row.revenue += item.quantity * Number(item.unitPrice);
      row.cost += item.quantity * Number(item.unitCost);
      productMap.set(key, row);
    }
  }

  const revenueByCurrency = {
    CUP: Math.max(current.CUP.revenue, 0),
    USD: Math.max(current.USD.revenue, 0),
  };

  const productPerformance: ProductPerformance[] = [...productMap.values()]
    .map((row) => ({
      ...row,
      revenue: round(row.revenue),
      cost: round(row.cost),
      profit: round(row.revenue - row.cost),
      margin:
        row.revenue > 0
          ? round(((row.revenue - row.cost) / row.revenue) * 100)
          : 0,
      share:
        revenueByCurrency[row.currency] > 0
          ? round((row.revenue / revenueByCurrency[row.currency]) * 100)
          : 0,
    }))
    .sort((a, b) => b.profit - a.profit);

  const topProducts = productPerformance.slice(0, 8);
  const lowMarginProducts = productPerformance
    .filter((product) => product.revenue > 0 && product.margin < 20)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const lastSaleByProduct = new Map<string, Date>();
  for (const sale of sales) {
    for (const item of sale.items) {
      const previousDate = lastSaleByProduct.get(item.productId);
      if (!previousDate || sale.date > previousDate) {
        lastSaleByProduct.set(item.productId, sale.date);
      }
    }
  }

  const allDeadStock: DeadStockItem[] = products
    .filter((product) => product.quantity > 0)
    .map((product) => {
      const lastSale = lastSaleByProduct.get(product.id) ?? null;
      const daysSinceSale = lastSale
        ? Math.floor((now.getTime() - lastSale.getTime()) / DAY)
        : null;
      return {
        id: product.id,
        name: product.name,
        unit: product.unit,
        currency: product.currency as Currency,
        quantity: product.quantity,
        costPrice: Number(product.costPrice),
        value: round(product.quantity * Number(product.costPrice)),
        lastSale,
        daysSinceSale,
      };
    })
    .filter(
      (product) =>
        product.daysSinceSale === null || product.daysSinceSale >= 30
    )
    .sort((a, b) => b.value - a.value);

  const deadStock = allDeadStock.slice(0, 8);

  const warehouseSnapshots: WarehouseSnapshot[] = warehouses.map(
    (warehouse) => {
      const value = zeroMoney();
      let units = 0;
      let references = 0;
      let lowStock = 0;
      for (const level of warehouse.stocks) {
        if (level.quantity <= 0) continue;
        units += level.quantity;
        references += 1;
        addMoney(
          value,
          level.product.currency,
          level.quantity * Number(level.product.costPrice)
        );
        if (level.quantity <= level.product.minStock) lowStock += 1;
      }
      return {
        id: warehouse.id,
        name: warehouse.name,
        type: warehouse.type,
        references,
        units,
        lowStock,
        valueCUP: round(value.CUP),
        valueUSD: round(value.USD),
      };
    }
  );

  const ipv = warehouseSnapshots.find(
    (warehouse) => warehouse.id === inventory.store.id
  );
  const ipvWarehouse = warehouses.find(
    (warehouse) => warehouse.id === inventory.store.id
  );

  const lowStock: LowStockItem[] = (ipvWarehouse?.stocks ?? [])
    .filter((level) => level.quantity <= level.product.minStock)
    .map((level) => ({
      id: level.product.id,
      name: level.product.name,
      unit: level.product.unit,
      currency: level.product.currency as Currency,
      quantity: level.quantity,
      minStock: level.product.minStock,
    }))
    .sort((a, b) => a.quantity - b.quantity);

  const expiringLimit = new Date(now.getTime() + 30 * DAY);
  const expiring: ExpiringItem[] = products
    .filter(
      (product) =>
        product.quantity > 0 &&
        product.expirationDate &&
        product.expirationDate <= expiringLimit
    )
    .map((product) => ({
      id: product.id,
      name: product.name,
      unit: product.unit,
      currency: product.currency as Currency,
      quantity: product.quantity,
      value: round(product.quantity * Number(product.costPrice)),
      days: Math.ceil(
        (startOfDay(product.expirationDate!).getTime() -
          startOfDay(now).getTime()) /
          DAY
      ),
    }))
    .sort((a, b) => a.days - b.days);

  const inventoryValue = zeroMoney();
  for (const product of products) {
    addMoney(
      inventoryValue,
      product.currency,
      product.quantity * Number(product.costPrice)
    );
  }

  const inventoryUnits = products.reduce(
    (acc, product) => acc + product.quantity,
    0
  );

  const deadStockValue = zeroMoney();
  for (const product of allDeadStock) {
    addMoney(deadStockValue, product.currency, product.value);
  }

  const pendingTaxes = taxes.filter((tax) => tax.status === "PENDING");
  const pending = zeroMoney();
  const overdueTaxes = zeroMoney();
  const upcomingTaxes = zeroMoney();
  let overdueTaxCount = 0;
  const in30Days = new Date(now.getTime() + 30 * DAY);
  for (const tax of pendingTaxes) {
    const amount = Number(tax.amount);
    addMoney(pending, tax.currency, amount);
    if (tax.dueDate < now) {
      addMoney(overdueTaxes, tax.currency, amount);
      overdueTaxCount += 1;
    } else if (tax.dueDate <= in30Days) {
      addMoney(upcomingTaxes, tax.currency, amount);
    }
  }

  const activeEmployees = employees.filter(
    (employee) => employee.status === "ACTIVE"
  );
  const monthlyPayroll = zeroMoney();
  for (const employee of activeEmployees) {
    addMoney(
      monthlyPayroll,
      employee.salaryCurrency,
      monthlySalary(Number(employee.salary), employee.payFrequency)
    );
  }
  const dailyPayroll: Money = {
    CUP: monthlyPayroll.CUP / 30,
    USD: monthlyPayroll.USD / 30,
  };

  const trailing: Range = {
    start: new Date(now.getTime() - 90 * DAY),
    end: now,
  };
  const trailingTotals = buildTotals(trailing, sales, losses, expenses, taxes);
  const breakEvenFixedCosts = zeroMoney();
  const monthlyRevenue = zeroMoney();
  const revenueNeeded: Record<Currency, number | null> = {
    CUP: null,
    USD: null,
  };
  const breakEvenProgress: Record<Currency, number | null> = {
    CUP: null,
    USD: null,
  };
  const breakEvenGap = zeroMoney();

  for (const currency of CURRENCIES) {
    const row = trailingTotals[currency];
    breakEvenFixedCosts[currency] = round(
      monthlyPayroll[currency] +
        (row.expenses - row.salaryExpenses) / 3 +
        row.taxes / 3
    );
    monthlyRevenue[currency] = round(row.revenue / 3);
    const marginRatio = row.margin / 100;
    const needed = breakEvenFixedCosts[currency] / marginRatio;
    if (marginRatio > 0 && needed > 0) {
      revenueNeeded[currency] = round(needed);
      breakEvenProgress[currency] = Math.round(
        (monthlyRevenue[currency] / needed) * 100
      );
      breakEvenGap[currency] = round(Math.max(0, needed - monthlyRevenue[currency]));
    }
  }

  const breakEven: BreakEvenSnapshot = {
    grossMargin: {
      CUP: trailingTotals.CUP.margin,
      USD: trailingTotals.USD.margin,
    },
    fixedCosts: breakEvenFixedCosts,
    revenueNeeded,
    monthlyRevenue,
    progress: breakEvenProgress,
    gap: breakEvenGap,
  };

  const receivables = customerLedger.totals;
  const debtsByCustomer = new Map<
    string,
    {
      overdueCUP: number;
      overdueUSD: number;
      overdueCount: number;
      oldestDue: Date | null;
      nextDue: Date | null;
    }
  >();
  for (const sale of creditSales) {
    const outstanding = movementTotal(sale) - Number(sale.paidAmount);
    if (outstanding <= 0.01 || !sale.customerId) continue;
    const customer = debtsByCustomer.get(sale.customerId) ?? {
      overdueCUP: 0,
      overdueUSD: 0,
      overdueCount: 0,
      oldestDue: null,
      nextDue: null,
    };
    const dueDate = sale.dueDate;
    if (dueDate && dueDate < now) {
      if (sale.currency === "CUP") customer.overdueCUP += outstanding;
      if (sale.currency === "USD") customer.overdueUSD += outstanding;
      customer.overdueCount += 1;
      if (!customer.oldestDue || dueDate < customer.oldestDue) {
        customer.oldestDue = dueDate;
      }
    } else if (dueDate) {
      if (!customer.nextDue || dueDate < customer.nextDue) {
        customer.nextDue = dueDate;
      }
    }
    debtsByCustomer.set(sale.customerId, customer);
  }

  const debtors: DebtorSnapshot[] = customerLedger.rows
    .filter((row) => row.balance.CUP > 0.01 || row.balance.USD > 0.01)
    .map((row) => {
      const debts = debtsByCustomer.get(row.id);
      return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        balanceCUP: row.balance.CUP,
        balanceUSD: row.balance.USD,
        overdueCUP: round(Math.min(row.balance.CUP, debts?.overdueCUP ?? 0)),
        overdueUSD: round(Math.min(row.balance.USD, debts?.overdueUSD ?? 0)),
        overdueCount: debts?.overdueCount ?? 0,
        oldestDue: debts?.oldestDue ?? null,
        nextDue: debts?.nextDue ?? null,
        lastActivity: row.lastActivity,
      };
    })
    .sort((a, b) => {
      const overdue = b.overdueCUP + b.overdueUSD - (a.overdueCUP + a.overdueUSD);
      if (overdue !== 0) return overdue;
      return b.balanceCUP + b.balanceUSD - (a.balanceCUP + a.balanceUSD);
    });

  const overdueReceivables = zeroMoney();
  let overdueDebtors = 0;
  const upcomingReceivables = zeroMoney();
  for (const debtor of debtors) {
    addMoney(overdueReceivables, "CUP", debtor.overdueCUP);
    addMoney(overdueReceivables, "USD", debtor.overdueUSD);
    if (debtor.overdueCUP > 0 || debtor.overdueUSD > 0) overdueDebtors += 1;
    if (debtor.nextDue && debtor.nextDue <= in30Days) {
      addMoney(upcomingReceivables, "CUP", debtor.balanceCUP);
      addMoney(upcomingReceivables, "USD", debtor.balanceUSD);
    }
  }

  const cashExpected = cash.open?.summary.expected ?? zeroMoney();
  const liquidity: Money = {
    CUP: cashExpected.CUP + receivables.CUP,
    USD: cashExpected.USD + receivables.USD,
  };
  const commitments: Money = {
    CUP: pending.CUP + monthlyPayroll.CUP,
    USD: pending.USD + monthlyPayroll.USD,
  };
  const coverage = {
    CUP:
      commitments.CUP > 0
        ? Math.round((liquidity.CUP / commitments.CUP) * 100) / 100
        : null,
    USD:
      commitments.USD > 0
        ? Math.round((liquidity.USD / commitments.USD) * 100) / 100
        : null,
  };

  const weekday: {
    label: string;
    count: number;
    CUP: number;
    USD: number;
  }[] = [
    "Lunes",
    "Martes",
    "Miércoles",
    "Jueves",
    "Viernes",
    "Sábado",
    "Domingo",
  ].map((label) => ({ label, count: 0, CUP: 0, USD: 0 }));
  const weekdayStart = new Date(now.getTime() - 90 * DAY);
  for (const sale of sales) {
    if (sale.date < weekdayStart) continue;
    const index = (sale.date.getDay() + 6) % 7;
    const row = weekday[index];
    row.count += 1;
    if (sale.currency === "CUP" || sale.currency === "USD") {
      row[sale.currency] += movementTotal(sale);
    }
  }
  for (const row of weekday) {
    row.CUP = round(row.CUP);
    row.USD = round(row.USD);
  }

  const expenseByCategory = new Map<string, { CUP: number; USD: number }>();
  for (const expense of expenses) {
    if (!inRange(expense.date, period)) continue;
    const row = expenseByCategory.get(expense.category) ?? {
      CUP: 0,
      USD: 0,
    };
    if (expense.currency === "CUP") row.CUP += Number(expense.amount);
    if (expense.currency === "USD") row.USD += Number(expense.amount);
    expenseByCategory.set(expense.category, row);
  }

  const paymentMix: Record<
    Currency,
    { CASH: number; TRANSFER: number; CREDIT: number }
  > = {
    CUP: { CASH: 0, TRANSFER: 0, CREDIT: 0 },
    USD: { CASH: 0, TRANSFER: 0, CREDIT: 0 },
  };
  for (const sale of selectedSales) {
    const currency = sale.currency as Currency;
    if (!paymentMix[currency]) continue;
    const method =
      sale.paymentMethod === "TRANSFER"
        ? "TRANSFER"
        : sale.paymentMethod === "CREDIT"
          ? "CREDIT"
          : "CASH";
    paymentMix[currency][method] += movementTotal(sale);
  }
  for (const currency of CURRENCIES) {
    for (const method of ["CASH", "TRANSFER", "CREDIT"] as const) {
      paymentMix[currency][method] = round(paymentMix[currency][method]);
    }
  }

  const insights: Insight[] = [];
  if (!cash.open) {
    insights.push({
      tone: "warning",
      title: "Caja cerrada",
      text: "Abre la caja para controlar el efectivo de hoy y cuadrar el turno.",
      href: "/caja",
      action: "Abrir caja",
    });
  }
  if (overdueReceivables.CUP + overdueReceivables.USD > 0.01) {
    insights.push({
      tone: "danger",
      title: "Cobros vencidos",
      text: `${formatMoney(overdueReceivables.CUP, "CUP")} vencidos en ${overdueDebtors} cliente${
        overdueDebtors === 1 ? "" : "s"
      }.`,
      href: "/clientes",
      action: "Cobrar",
    });
  }
  if (overdueTaxCount > 0) {
    insights.push({
      tone: "danger",
      title: "Impuestos vencidos",
      text: `${overdueTaxCount} obligación${
        overdueTaxCount === 1 ? "" : "es"
      } por ${formatMoney(overdueTaxes.CUP, "CUP")}.`,
      href: "/impuestos",
      action: "Revisar",
    });
  }
  if (lowStock.length > 0) {
    insights.push({
      tone: "warning",
      title: "IPV con stock bajo",
      text: `${lowStock.length} referencia${
        lowStock.length === 1 ? "" : "s"
      } por debajo del mínimo para vender.`,
      href: "/almacenes",
      action: "Reponer IPV",
    });
  }
  if (expiring.length > 0) {
    insights.push({
      tone: "warning",
      title: "Vencimientos próximos",
      text: `${expiring.length} producto${
        expiring.length === 1 ? "" : "s"
      } vencen en los próximos 30 días.`,
      href: "/vencimientos",
      action: "Revisar",
    });
  }
  if (deadStockValue.CUP + deadStockValue.USD > 0.01) {
    insights.push({
      tone: "info",
      title: "Capital dormido",
      text: `${formatMoney(
        deadStockValue.CUP,
        "CUP"
      )} en productos sin ventas hace 30 días o más.`,
      href: "/almacenes",
      action: "Ver stock",
    });
  }
  if (current.CUP.net < 0 || current.USD.net < 0) {
    const isCUP = current.CUP.net < 0;
    insights.push({
      tone: "danger",
      title: "El período cierra en pérdida",
      text: `Pérdida neta de ${formatMoney(
        isCUP ? current.CUP.net : current.USD.net,
        isCUP ? "CUP" : "USD"
      )} tras costos, gastos e impuestos.`,
      href: "/gastos",
      action: "Revisar gastos",
    });
  } else if (current.CUP.revenue > 0 && current.CUP.margin < 20) {
    insights.push({
      tone: "warning",
      title: "Margen bajo",
      text: `Tu margen bruto es ${current.CUP.margin.toFixed(
        1
      )}%. Revisa precios y costos.`,
      href: "/almacenes",
      action: "Revisar precios",
    });
  }
  if (
    change.revenue.CUP !== null &&
    change.revenue.CUP <= -15 &&
    current.CUP.count > 0
  ) {
    insights.push({
      tone: "warning",
      title: "Ventas en caída",
      text: `Las ventas bajaron ${Math.abs(change.revenue.CUP).toFixed(
        1
      )}% frente al período anterior.`,
      href: "/vender",
      action: "Vender",
    });
  } else if (
    change.revenue.CUP !== null &&
    change.revenue.CUP >= 15 &&
    current.CUP.count > 0
  ) {
    insights.push({
      tone: "success",
      title: "Buen ritmo de ventas",
      text: `Las ventas crecieron ${change.revenue.CUP.toFixed(
        1
      )}% frente al período anterior.`,
      href: "/ventas",
      action: "Ver ventas",
    });
  }
  if (breakEven.revenueNeeded.CUP !== null && breakEven.gap.CUP > 0) {
    insights.push({
      tone:
        (breakEven.progress.CUP ?? 0) >= 70 ? "warning" : "danger",
      title: "Punto de equilibrio",
      text: `Necesitas vender ${formatMoney(
        breakEven.revenueNeeded.CUP,
        "CUP"
      )} al mes; tu ritmo actual es ${formatMoney(
        breakEven.monthlyRevenue.CUP,
        "CUP"
      )}.`,
      href: "/vender",
      action: "Vender más",
    });
  }

  const severity: Record<InsightTone, number> = {
    danger: 0,
    warning: 1,
    info: 2,
    success: 3,
  };

  return {
    generatedAt: now,
    period,
    current,
    previous,
    change,
    trend,
    topProducts,
    lowMarginProducts,
    deadStock,
    deadStockValue,
    lowStock,
    expiring,
    warehouseSnapshots,
    inventory: {
      units: inventoryUnits,
      value: inventoryValue,
      ipvUnits: ipv?.units ?? 0,
      ipvValueCUP: ipv?.valueCUP ?? 0,
      ipvValueUSD: ipv?.valueUSD ?? 0,
      ipvLowStock: ipv?.lowStock ?? 0,
    },
    receivables: {
      totals: receivables,
      overdue: overdueReceivables,
      overdueDebtors,
      upcoming30: upcomingReceivables,
      debtors,
    },
    taxes: {
      pending,
      overdue: overdueTaxes,
      overdueCount: overdueTaxCount,
      upcoming30: upcomingTaxes,
      next: pendingTaxes.slice(0, 5).map((tax) => ({
        id: tax.id,
        name: tax.name,
        amount: Number(tax.amount),
        currency: tax.currency as Currency,
        dueDate: tax.dueDate,
      })),
    },
    payroll: {
      activeEmployees: activeEmployees.length,
      monthly: monthlyPayroll,
      daily: dailyPayroll,
    },
    breakEven,
    cash: {
      open: Boolean(cash.open),
      expected: cashExpected,
      openedAt: cash.open?.openedAt ?? null,
      lastClosedAt:
        cash.sessions.find((session) => session.closedAt !== null)
          ?.closedAt ?? null,
    },
    situation: {
      liquidity,
      commitments,
      coverage,
      inventoryValue,
    },
    weekday,
    expenseByCategory: [...expenseByCategory.entries()]
      .map(([category, amounts]) => ({
        category,
        CUP: round(amounts.CUP),
        USD: round(amounts.USD),
      }))
      .sort((a, b) => b.CUP + b.USD - (a.CUP + a.USD)),
    paymentMix,
    insights: insights
      .sort((a, b) => severity[a.tone] - severity[b.tone])
      .slice(0, 6),
  };
}

export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;
