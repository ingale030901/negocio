import { prisma } from "@/lib/prisma";
import { dayKey } from "@/lib/format";
import { round2 } from "@/lib/payments";
import {
  getCurrentUser,
  getOrCreateDefaultAccount,
} from "@/lib/auth";

type PaymentRow = {
  method: string;
  currency: string;
  amount: number;
  cashAmount: number | null;
  transferAmount: number | null;
  usdAmount: number | null;
  cupAmount: number | null;
};

type MovementForSummary = {
  id: string;
  type: string;
  status: string;
  currency: string;
  paymentMethod: string;
  paidAmount: number;
  items: { quantity: number; unitPrice: number }[];
  payments: PaymentRow[];
};

function totalOf(movement: { items: { quantity: number; unitPrice: number }[] }) {
  return round2(
    movement.items.reduce(
      (acc, item) => acc + item.quantity * Number(item.unitPrice),
      0
    )
  );
}

function emptyCurrencyTotals() {
  return { CUP: 0, USD: 0 };
}

function addCurrency(
  target: { CUP: number; USD: number },
  currency: string,
  amount: number
) {
  if (currency === "CUP" || currency === "USD") target[currency] += amount;
}

function expectedOfSession(
  session: { openingCUP: number; openingUSD: number },
  movements: MovementForSummary[],
  expenses: { method: string; currency: string; amount: number }[],
  payments: { method: string; currency: string; amount: number }[]
) {
  const expected = {
    CUP: Number(session.openingCUP),
    USD: Number(session.openingUSD),
  };

  for (const movement of movements) {
    const total = totalOf(movement);
    if (movement.type === "SALE") {
      if (movement.status === "CANCELLED") continue;
      const rows = movement.payments;
      if (rows.length > 0) {
        for (const row of rows) {
          if (row.method === "CASH") {
            addCurrency(expected, row.currency, Number(row.amount));
          } else if (row.method === "CREDIT") {
            addCurrency(expected, movement.currency, Number(movement.paidAmount));
          } else if (row.method === "MIXED") {
            addCurrency(
              expected,
              row.currency,
              Number(row.cashAmount ?? 0)
            );
          } else if (row.method === "DUAL") {
            addCurrency(expected, "CUP", Number(row.cupAmount ?? 0));
            addCurrency(expected, "USD", Number(row.usdAmount ?? 0));
          }
        }
      } else if (movement.paymentMethod === "TRANSFER") {
        // no afecta efectivo
      } else if (movement.paymentMethod === "CREDIT") {
        addCurrency(expected, movement.currency, Number(movement.paidAmount));
      } else {
        addCurrency(
          expected,
          movement.currency,
          Number(movement.paidAmount) || total
        );
      }
    } else if (movement.type === "PURCHASE" && movement.paymentMethod === "CASH") {
      addCurrency(expected, movement.currency, -total);
    }
  }

  for (const expense of expenses) {
    if (expense.method !== "CASH") continue;
    addCurrency(expected, expense.currency, -Number(expense.amount));
  }
  for (const payment of payments) {
    if (payment.method !== "CASH") continue;
    addCurrency(expected, payment.currency, Number(payment.amount));
  }
  return expected;
}

function dayBounds(dateKeyValue: string) {
  // Hora fija de Cuba (UTC-5): medianoche local = 05:00 UTC.
  const start = new Date(`${dateKeyValue}T05:00:00.000Z`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

export async function rebuildDailySummary(dateKeyValue: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKeyValue)) return;
  const { start, end } = dayBounds(dateKeyValue);
  const [sales, purchases, expenses, payments, closedSessions, currentUser] =
    await Promise.all([
      prisma.movement.findMany({
        where: {
          type: "SALE",
          status: { not: "CANCELLED" },
          date: { gte: start, lt: end },
        },
        include: { items: true, payments: true },
      }),
      prisma.movement.findMany({
        where: {
          type: "PURCHASE",
          date: { gte: start, lt: end },
        },
        include: { items: true, payments: true },
      }),
      prisma.expense.findMany({
        where: { date: { gte: start, lt: end } },
      }),
      prisma.customerPayment.findMany({
        where: { date: { gte: start, lt: end } },
      }),
      prisma.cashSession.findMany({
        where: { closedAt: { gte: start, lt: end } },
      }),
      getCurrentUser().catch(() => null),
    ]);

  const account =
    (currentUser?.accountId
      ? await prisma.account.findUnique({ where: { id: currentUser.accountId } })
      : null) ?? (await getOrCreateDefaultAccount());

  const lines = new Map<string, { kind: string; method: string; currency: string; amount: number }>();
  const addLine = (kind: string, method: string, currency: string, amount: number) => {
    if (currency !== "CUP" && currency !== "USD") return;
    if (!Number.isFinite(amount) || Math.abs(amount) < 0.0001) return;
    const key = `${kind}|${method}|${currency}`;
    const current = lines.get(key) ?? { kind, method, currency, amount: 0 };
    current.amount += amount;
    lines.set(key, current);
  };

  const salesTotal = emptyCurrencyTotals();
  const purchasesTotal = emptyCurrencyTotals();
  const expensesTotal = emptyCurrencyTotals();
  const collectionsTotal = emptyCurrencyTotals();

  for (const sale of sales) {
    const total = totalOf(sale);
    addCurrency(salesTotal, sale.currency, total);
    if (sale.payments.length > 0) {
      for (const row of sale.payments) {
        if (row.method === "MIXED") {
          if (row.cashAmount != null || row.transferAmount != null) {
            addLine("SALE", "CASH", sale.currency, Number(row.cashAmount ?? 0));
            addLine(
              "SALE",
              "TRANSFER",
              sale.currency,
              Number(row.transferAmount ?? 0)
            );
          } else {
            addLine("SALE", row.method, sale.currency, Number(row.amount));
          }
        } else if (row.method === "DUAL") {
          if (row.usdAmount != null || row.cupAmount != null) {
            addLine("SALE", "CASH", "CUP", Number(row.cupAmount ?? 0));
            addLine("SALE", "CASH", "USD", Number(row.usdAmount ?? 0));
          } else {
            addLine("SALE", row.method, sale.currency, Number(row.amount));
          }
        } else {
          addLine("SALE", row.method, sale.currency, Number(row.amount));
        }
      }
    } else {
      addLine("SALE", sale.paymentMethod, sale.currency, total);
    }
  }

  for (const purchase of purchases) {
    const total = totalOf(purchase);
    addCurrency(purchasesTotal, purchase.currency, total);
    addLine("PURCHASE", purchase.paymentMethod, purchase.currency, total);
  }

  for (const expense of expenses) {
    addCurrency(expensesTotal, expense.currency, Number(expense.amount));
    addLine("EXPENSE", expense.method, expense.currency, Number(expense.amount));
  }

  for (const payment of payments) {
    addCurrency(collectionsTotal, payment.currency, Number(payment.amount));
    addLine("COLLECTION", payment.method, payment.currency, Number(payment.amount));
  }

  let countedCUP = 0;
  let countedUSD = 0;
  let differenceCUP = 0;
  let differenceUSD = 0;

  for (const session of closedSessions) {
    const [sessionMovements, sessionExpenses, sessionPayments] = await Promise.all([
      prisma.movement.findMany({
        where: { cashSessionId: session.id, type: { in: ["SALE", "PURCHASE"] } },
        include: { items: true, payments: true },
      }),
      prisma.expense.findMany({ where: { cashSessionId: session.id } }),
      prisma.customerPayment.findMany({ where: { cashSessionId: session.id } }),
    ]);
    const expected = expectedOfSession(
      session,
      sessionMovements,
      sessionExpenses,
      sessionPayments
    );
    const counted = {
      CUP: Number(session.countedCUP ?? 0),
      USD: Number(session.countedUSD ?? 0),
    };
    countedCUP = round2(countedCUP + counted.CUP);
    countedUSD = round2(countedUSD + counted.USD);
    differenceCUP = round2(differenceCUP + counted.CUP - expected.CUP);
    differenceUSD = round2(differenceUSD + counted.USD - expected.USD);
  }

  const summaryData = {
    accountId: account.id,
    sessionsClosed: closedSessions.length,
    salesCount: sales.length,
    purchasesCount: purchases.length,
    expensesCount: expenses.length,
    paymentsCount: payments.length,
    salesTotalCUP: round2(salesTotal.CUP),
    salesTotalUSD: round2(salesTotal.USD),
    purchasesTotalCUP: round2(purchasesTotal.CUP),
    purchasesTotalUSD: round2(purchasesTotal.USD),
    expensesTotalCUP: round2(expensesTotal.CUP),
    expensesTotalUSD: round2(expensesTotal.USD),
    collectionsCUP: round2(collectionsTotal.CUP),
    collectionsUSD: round2(collectionsTotal.USD),
    countedCUP,
    countedUSD,
    differenceCUP,
    differenceUSD,
  };

  const lineRows = [...lines.values()].map((line) => ({
    kind: line.kind,
    method: line.method,
    currency: line.currency,
    amount: round2(line.amount),
  }));

  await prisma.$transaction(async (tx) => {
    const summary = await tx.dailySummary.upsert({
      where: {
        accountId_date: { accountId: account.id, date: dateKeyValue },
      },
      update: summaryData,
      create: { date: dateKeyValue, ...summaryData },
    });
    await tx.dailySummaryLine.deleteMany({
      where: { dailySummaryId: summary.id },
    });
    if (lineRows.length > 0) {
      await tx.dailySummaryLine.createMany({
        data: lineRows.map((line) => ({
          dailySummaryId: summary.id,
          ...line,
        })),
      });
    }
  });
}

export type DailySummaryView = {
  date: string;
  sessionsClosed: number;
  salesCount: number;
  purchasesCount: number;
  expensesCount: number;
  paymentsCount: number;
  salesTotalCUP: number;
  salesTotalUSD: number;
  purchasesTotalCUP: number;
  purchasesTotalUSD: number;
  expensesTotalCUP: number;
  expensesTotalUSD: number;
  collectionsCUP: number;
  collectionsUSD: number;
  countedCUP: number;
  countedUSD: number;
  differenceCUP: number;
  differenceUSD: number;
  lines: { kind: string; method: string; currency: string; amount: number }[];
};

export async function getRecentDailySummaries(
  limit = 7
): Promise<DailySummaryView[]> {
  const user = await getCurrentUser().catch(() => null);
  const rows = await prisma.dailySummary.findMany({
    where: user?.accountId ? { accountId: user.accountId } : {},
    orderBy: { date: "desc" },
    take: limit,
    include: { lines: true },
  });
  return rows.map((row) => ({
    date: row.date,
    sessionsClosed: row.sessionsClosed,
    salesCount: row.salesCount,
    purchasesCount: row.purchasesCount,
    expensesCount: row.expensesCount,
    paymentsCount: row.paymentsCount,
    salesTotalCUP: Number(row.salesTotalCUP),
    salesTotalUSD: Number(row.salesTotalUSD),
    purchasesTotalCUP: Number(row.purchasesTotalCUP),
    purchasesTotalUSD: Number(row.purchasesTotalUSD),
    expensesTotalCUP: Number(row.expensesTotalCUP),
    expensesTotalUSD: Number(row.expensesTotalUSD),
    collectionsCUP: Number(row.collectionsCUP),
    collectionsUSD: Number(row.collectionsUSD),
    countedCUP: Number(row.countedCUP),
    countedUSD: Number(row.countedUSD),
    differenceCUP: Number(row.differenceCUP),
    differenceUSD: Number(row.differenceUSD),
    lines: row.lines.map((line) => ({
      kind: line.kind,
      method: line.method,
      currency: line.currency,
      amount: Number(line.amount),
    })),
  }));
}

export async function refreshDailySummary(date: Date | string) {
  try {
    const key = dayKey(date);
    if (key) await rebuildDailySummary(key);
  } catch {
    // El resumen diario es una ayuda de reportes: no debe romper la operación.
  }
}
