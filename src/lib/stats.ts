import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { toNumber } from "@/lib/format";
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
import { ensureAutoTaxes } from "@/lib/tax";
import type { Currency } from "@/lib/types";

type MovementRow = {
  currency: string;
  date: Date;
  paymentMethod: string;
  paidAmount: number;
  items: {
    quantity: number;
    unitPrice: number;
    unitCost: number;
    productId: string;
    product?: { name: string; unit: string | null };
  }[];
};

function sumByCurrency(
  rows: MovementRow[],
  field: "unitPrice" | "unitCost"
): Money {
  const totals = zeroMoney();
  for (const row of rows) {
    for (const item of row.items) {
      addMoney(totals, row.currency, item.quantity * toNumber(item[field]));
    }
  }
  return totals;
}

function roundMoney(money: Money): Money {
  return {
    CUP: Math.round(money.CUP * 100) / 100,
    USD: Math.round(money.USD * 100) / 100,
  };
}

function monthlySalary(amount: number, frequency: string): number {
  if (frequency === "WEEKLY") return amount * 4.333;
  if (frequency === "DAILY") return amount * 30;
  return amount;
}

function taxDailyProvision(amount: number, frequency: string): number {
  if (frequency === "QUARTERLY") return amount / 90;
  if (frequency === "YEARLY") return amount / 365;
  return amount / 30;
}

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export async function getDashboardStats() {
  await connection();

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfPrevMonth = new Date(
    now.getFullYear(),
    now.getMonth() - 1,
    1
  );
  const expiringLimit = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const inventory = await ensureInventorySetup();
  await ensureAutoTaxes();

  const [
    sales,
    purchases,
    losses,
    expenses,
    products,
    expiring,
    customerLedger,
    cash,
    employees,
    shifts,
    taxes,
    ipvLevels,
  ] = await Promise.all([
    prisma.movement.findMany({
      where: { type: "SALE", status: { not: "CANCELLED" } },
      include: { items: { include: { product: true } }, customer: true },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.movement.findMany({
      where: { type: "PURCHASE" },
      include: { items: true },
    }),
    prisma.movement.findMany({
      where: { type: "LOSS" },
      include: { items: true },
    }),
    prisma.expense.findMany(),
    prisma.product.findMany({ include: { category: true } }),
    prisma.product.findMany({
      where: { expirationDate: { not: null, lte: expiringLimit } },
      orderBy: { expirationDate: "asc" },
      include: { category: true },
    }),
    getCustomerLedger(),
    getCashSessions(),
    prisma.employee.findMany({ orderBy: { name: "asc" } }),
    prisma.workShift.findMany({
      where: { endAt: { gte: startOfToday } },
      include: { employee: { select: { name: true } } },
      orderBy: { startAt: "asc" },
    }),
    prisma.tax.findMany({
      where: { status: "PENDING" },
      orderBy: { dueDate: "asc" },
    }),
    prisma.stockLevel.findMany({
      where: { warehouseId: inventory.store.id },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            unit: true,
            costPrice: true,
            currency: true,
            minStock: true,
          },
        },
      },
    }),
  ]);

  const saleableTypes = new Set(["SIMPLE", "ELABORATED"]);
  const lowStock = ipvLevels
    .filter(
      (level) =>
        saleableTypes.has(level.product.type) &&
        level.quantity <= level.product.minStock
    )
    .map((level) => ({
      id: level.product.id,
      name: level.product.name,
      unit: level.product.unit,
      quantity: level.quantity,
      minStock: level.product.minStock,
    }))
    .sort((a, b) => a.quantity - b.quantity);

  const monthlySales = sales.filter((sale) => sale.date >= startOfMonth);
  const previousMonthSales = sales.filter(
    (sale) => sale.date >= startOfPrevMonth && sale.date < startOfMonth
  );
  const todaySales = sales.filter((sale) => sale.date >= startOfToday);
  const monthlyPurchases = purchases.filter(
    (purchase) => purchase.date >= startOfMonth
  );
  const monthlyLosses = losses.filter((loss) => loss.date >= startOfMonth);
  const monthlyExpenses = expenses.filter(
    (expense) => expense.date >= startOfMonth
  );

  const salesRevenue = sumByCurrency(sales, "unitPrice");
  const salesCost = sumByCurrency(sales, "unitCost");
  const lossTotal = sumByCurrency(losses, "unitPrice");
  const purchaseTotal = sumByCurrency(purchases, "unitPrice");

  const expensesTotal = zeroMoney();
  for (const expense of expenses) {
    addMoney(expensesTotal, expense.currency, Number(expense.amount));
  }

  const monthRevenue = sumByCurrency(monthlySales, "unitPrice");
  const monthCost = sumByCurrency(monthlySales, "unitCost");
  const monthLoss = sumByCurrency(monthlyLosses, "unitPrice");
  const monthExpense = zeroMoney();
  for (const expense of monthlyExpenses) {
    addMoney(monthExpense, expense.currency, Number(expense.amount));
  }
  const monthPurchase = sumByCurrency(monthlyPurchases, "unitPrice");

  const prevRevenue = sumByCurrency(previousMonthSales, "unitPrice");
  const prevCost = sumByCurrency(previousMonthSales, "unitCost");

  const monthNet = zeroMoney();
  for (const currency of ["CUP", "USD"] as const) {
    monthNet[currency] =
      monthRevenue[currency] -
      monthCost[currency] -
      monthLoss[currency] -
      monthExpense[currency];
  }

  const today = zeroMoney();
  const todayProfit = zeroMoney();
  for (const sale of todaySales) {
    addMoney(today, sale.currency, movementTotal(sale));
    addMoney(todayProfit, sale.currency, movementTotal(sale) - movementCost(sale));
  }

  const stockValue = zeroMoney();
  for (const product of products) {
    addMoney(
      stockValue,
      product.currency,
      product.quantity * toNumber(product.costPrice)
    );
  }

  const todayExpenses = zeroMoney();
  const todayOperatingExpenses = zeroMoney();
  for (const expense of expenses) {
    if (expense.date < startOfToday) continue;
    addMoney(todayExpenses, expense.currency, Number(expense.amount));
    if (expense.category !== "Salarios") {
      addMoney(
        todayOperatingExpenses,
        expense.currency,
        Number(expense.amount)
      );
    }
  }
  const todayLoss = sumByCurrency(
    losses.filter((loss) => loss.date >= startOfToday),
    "unitPrice"
  );
  const todayCost = sumByCurrency(todaySales, "unitCost");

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

  const pendingTaxes = zeroMoney();
  const dailyTaxProvision = zeroMoney();
  for (const tax of taxes) {
    addMoney(pendingTaxes, tax.currency, Number(tax.amount));
    addMoney(
      dailyTaxProvision,
      tax.currency,
      taxDailyProvision(Number(tax.amount), tax.frequency)
    );
  }

  const realTodayNet: Money = {
    CUP:
      today.CUP -
      todayCost.CUP -
      todayLoss.CUP -
      todayOperatingExpenses.CUP -
      dailyPayroll.CUP -
      dailyTaxProvision.CUP,
    USD:
      today.USD -
      todayCost.USD -
      todayLoss.USD -
      todayOperatingExpenses.USD -
      dailyPayroll.USD -
      dailyTaxProvision.USD,
  };

  const ipvValue = zeroMoney();
  let ipvUnits = 0;
  let ipvLow = 0;
  for (const level of ipvLevels) {
    if (level.quantity <= 0) continue;
    ipvUnits += level.quantity;
    addMoney(
      ipvValue,
      level.product.currency,
      level.quantity * toNumber(level.product.costPrice)
    );
    if (
      saleableTypes.has(level.product.type) &&
      level.quantity <= level.product.minStock
    ) {
      ipvLow += 1;
    }
  }

  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );
  const currentShifts = shifts.filter(
    (shift) =>
      shift.startAt <= now &&
      shift.endAt >= now &&
      shift.status !== "ABSENT" &&
      shift.status !== "COMPLETED"
  );
  const todayShifts = shifts.filter(
    (shift) => shift.startAt >= startOfToday && shift.startAt < endOfToday
  );
  const upcomingShifts = shifts.filter((shift) => shift.startAt > now);

  const employeeMap = new Map(
    employees.map((employee) => [employee.id, employee.name])
  );
  const performanceMap = new Map<
    string,
    { name: string; CUP: number; USD: number; count: number }
  >();
  for (const sale of monthlySales) {
    if (!sale.employeeId) continue;
    const current = performanceMap.get(sale.employeeId) ?? {
      name: employeeMap.get(sale.employeeId) ?? "Empleado",
      CUP: 0,
      USD: 0,
      count: 0,
    };
    if (sale.currency === "CUP" || sale.currency === "USD") {
      current[sale.currency] += movementTotal(sale);
    }
    current.count += 1;
    performanceMap.set(sale.employeeId, current);
  }

  const last6 = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    return {
      label: date.toLocaleDateString("es-ES", { month: "short" }),
      fullLabel: date.toLocaleDateString("es-ES", {
        month: "long",
        year: "numeric",
      }),
      year: date.getFullYear(),
      month: date.getMonth(),
    };
  });

  const trends: Record<
    Currency,
    { label: string; fullLabel: string; revenue: number; net: number; expenses: number }[]
  > = { CUP: [], USD: [] };

  for (const bucket of last6) {
    for (const currency of ["CUP", "USD"] as const) {
      const bucketSales = sales.filter(
        (sale) =>
          sale.currency === currency &&
          sale.date.getFullYear() === bucket.year &&
          sale.date.getMonth() === bucket.month
      );
      const bucketLosses = losses.filter(
        (loss) =>
          loss.currency === currency &&
          loss.date.getFullYear() === bucket.year &&
          loss.date.getMonth() === bucket.month
      );
      const bucketExpenses = expenses.filter(
        (expense) =>
          expense.currency === currency &&
          expense.date.getFullYear() === bucket.year &&
          expense.date.getMonth() === bucket.month
      );

      const revenue = bucketSales.reduce(
        (acc, sale) => acc + movementTotal(sale),
        0
      );
      const cost = bucketSales.reduce(
        (acc, sale) => acc + movementCost(sale),
        0
      );
      const loss = bucketLosses.reduce(
        (acc, item) => acc + movementTotal(item),
        0
      );
      const expense = bucketExpenses.reduce(
        (acc, item) => acc + Number(item.amount),
        0
      );

      trends[currency].push({
        label: bucket.label,
        fullLabel: bucket.fullLabel,
        revenue: Math.round(revenue * 100) / 100,
        net: Math.round((revenue - cost - loss - expense) * 100) / 100,
        expenses: Math.round(expense * 100) / 100,
      });
    }
  }

  const topProductsMap = new Map<
    string,
    {
      name: string;
      unit: string | null;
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
        unit: item.product.unit,
        currency: sale.currency,
        quantity: 0,
        revenue: 0,
      };
      current.quantity += item.quantity;
      current.revenue += item.quantity * toNumber(item.unitPrice);
      topProductsMap.set(key, current);
    }
  }
  const topProducts = [...topProductsMap.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const debtorsList = customerLedger.rows
    .filter((row) => row.balance.CUP > 0.01 || row.balance.USD > 0.01)
    .sort(
      (a, b) =>
        b.balance.CUP + b.balance.USD - (a.balance.CUP + a.balance.USD)
    )
    .slice(0, 5);

  const paymentBreakdown: Record<
    Currency,
    { CASH: number; TRANSFER: number; CREDIT: number }
  > = {
    CUP: { CASH: 0, TRANSFER: 0, CREDIT: 0 },
    USD: { CASH: 0, TRANSFER: 0, CREDIT: 0 },
  };
  for (const sale of monthlySales) {
    if (sale.currency !== "USD" && sale.currency !== "CUP") continue;
    const method =
      sale.paymentMethod === "TRANSFER"
        ? "TRANSFER"
        : sale.paymentMethod === "CREDIT"
          ? "CREDIT"
          : "CASH";
    paymentBreakdown[sale.currency][method] += movementTotal(sale);
  }

  const expenseByCategory = new Map<string, { CUP: number; USD: number }>();
  for (const expense of monthlyExpenses) {
    const current = expenseByCategory.get(expense.category) ?? {
      CUP: 0,
      USD: 0,
    };
    if (expense.currency === "CUP") current.CUP += Number(expense.amount);
    if (expense.currency === "USD") current.USD += Number(expense.amount);
    expenseByCategory.set(expense.category, current);
  }

  return {
    counts: {
      products: products.length,
      sales: sales.length,
      purchases: purchases.length,
      losses: losses.length,
      expiring: expiring.length,
      lowStock: lowStock.length,
      customers: customerLedger.rows.length,
      debtors: customerLedger.debtors,
      salesToday: todaySales.length,
      salesMonth: monthlySales.length,
      openOrders: sales.filter((sale) => sale.status === "OPEN").length,
      employees: activeEmployees.length,
      onShift: currentShifts.length,
    },
    totals: {
      salesRevenue,
      salesCost,
      lossTotal,
      purchaseTotal,
      expensesTotal,
      stockValue,
      receivables: customerLedger.totals,
    },
    month: {
      revenue: roundMoney(monthRevenue),
      cost: roundMoney(monthCost),
      losses: roundMoney(monthLoss),
      expenses: roundMoney(monthExpense),
      purchases: roundMoney(monthPurchase),
      net: roundMoney(monthNet),
      payroll: roundMoney(monthlyPayroll),
      profitGrowth: {
        CUP: percentChange(
          monthRevenue.CUP - monthCost.CUP,
          prevRevenue.CUP - prevCost.CUP
        ),
        USD: percentChange(
          monthRevenue.USD - monthCost.USD,
          prevRevenue.USD - prevCost.USD
        ),
      },
      revenueGrowth: {
        CUP: percentChange(monthRevenue.CUP, prevRevenue.CUP),
        USD: percentChange(monthRevenue.USD, prevRevenue.USD),
      },
      salesCount: monthlySales.length,
    },
    today: {
      revenue: roundMoney(today),
      profit: roundMoney(todayProfit),
      cost: roundMoney(todayCost),
      losses: roundMoney(todayLoss),
      expenses: roundMoney(todayExpenses),
      payroll: roundMoney(dailyPayroll),
      taxProvision: roundMoney(dailyTaxProvision),
      realNet: roundMoney(realTodayNet),
      salesCount: todaySales.length,
    },
    workforce: {
      total: employees.length,
      active: activeEmployees.length,
      onShift: currentShifts.length,
      monthlyPayroll: roundMoney(monthlyPayroll),
      dailyPayroll: roundMoney(dailyPayroll),
      todayShifts: todayShifts.map((shift) => ({
        id: shift.id,
        employeeName: shift.employee.name,
        startAt: shift.startAt,
        endAt: shift.endAt,
        status: shift.status,
        notes: shift.notes,
      })),
      upcomingShifts: upcomingShifts.slice(0, 6).map((shift) => ({
        id: shift.id,
        employeeName: shift.employee.name,
        startAt: shift.startAt,
        endAt: shift.endAt,
        status: shift.status,
        notes: shift.notes,
      })),
      performance: [...performanceMap.values()]
        .sort((a, b) => b.CUP + b.USD - (a.CUP + a.USD))
        .slice(0, 5),
    },
    taxes: {
      pending: roundMoney(pendingTaxes),
      dailyProvision: roundMoney(dailyTaxProvision),
      next: taxes.slice(0, 5).map((tax) => ({
        id: tax.id,
        name: tax.name,
        amount: Number(tax.amount),
        currency: tax.currency,
        dueDate: tax.dueDate,
        frequency: tax.frequency,
      })),
    },
    ipv: {
      value: roundMoney(ipvValue),
      units: ipvUnits,
      lowStock: ipvLow,
    },
    trends,
    topProducts,
    debtorsList,
    paymentBreakdown,
    expenseByCategory: [...expenseByCategory.entries()]
      .map(([category, amounts]) => ({ category, ...amounts }))
      .sort((a, b) => b.CUP + b.USD - (a.CUP + a.USD)),
    cash: cash.open,
    expiring: expiring.slice(0, 7),
    lowStock: lowStock.slice(0, 8),
    recentSales: sales.slice(0, 6),
  };
}

export type DashboardStats = Awaited<ReturnType<typeof getDashboardStats>>;
