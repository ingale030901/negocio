import { Suspense } from "react";
import { CalendarRange, ReceiptText, TrendingDown, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { formatMoney, todayInputValue } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ExpensesClient } from "./ExpensesClient";

async function ExpensesContent() {
  let expenses;
  try {
    await connection();
    expenses = await prisma.expense.findMany({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });
  } catch {
    return (
      <EmptyState
        title="No se pudieron cargar los gastos"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const month = expenses.filter((expense) => expense.date >= startOfMonth);
  const monthCUP = month
    .filter((expense) => expense.currency === "CUP")
    .reduce((acc, expense) => acc + Number(expense.amount), 0);
  const monthUSD = month
    .filter((expense) => expense.currency === "USD")
    .reduce((acc, expense) => acc + Number(expense.amount), 0);

  const byCategory = new Map<string, { CUP: number; USD: number }>();
  for (const expense of month) {
    const current = byCategory.get(expense.category) ?? { CUP: 0, USD: 0 };
    if (expense.currency === "CUP") current.CUP += Number(expense.amount);
    if (expense.currency === "USD") current.USD += Number(expense.amount);
    byCategory.set(expense.category, current);
  }
  const top = [...byCategory.entries()].sort(
    (a, b) => b[1].CUP + b[1].USD - (a[1].CUP + a[1].USD)
  )[0];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Gastos del mes (CUP)"
          value={formatMoney(monthCUP, "CUP")}
          icon={ReceiptText}
          tone="danger"
          hint={`${month.length} gastos registrados`}
        />
        <StatCard
          label="Gastos del mes (USD)"
          value={formatMoney(monthUSD, "USD")}
          icon={Wallet}
          tone="warning"
          hint="Servicios y operación en divisas"
        />
        <StatCard
          label="Categoría principal"
          value={top ? top[0] : "—"}
          icon={TrendingDown}
          tone="info"
          hint={
            top
              ? `${formatMoney(top[1].CUP, "CUP")} · ${formatMoney(top[1].USD, "USD")}`
              : "Sin gastos este mes"
          }
        />
        <StatCard
          label="Historial de gastos"
          value={String(expenses.length)}
          icon={CalendarRange}
          hint="Todos los registros"
        />
      </div>

      <ExpensesClient
        expenses={expenses.map((expense) => ({
          id: expense.id,
          category: expense.category,
          description: expense.description,
          amount: Number(expense.amount),
          currency: expense.currency,
          method: expense.method,
          date: expense.date.toISOString(),
        }))}
        breakdown={[...byCategory.entries()]
          .map(([category, amounts]) => ({ category, ...amounts }))
          .sort((a, b) => b.CUP + b.USD - (a.CUP + a.USD))}
        today={todayInputValue()}
      />
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <AppShell>
      <PageHeader
        icon={ReceiptText}
        eyebrow="Operaciones"
        title="Gastos"
        subtitle="Registra alquiler, salarios, servicios y todo lo que sale de tu caja."
        action={<ExportButtons report="gastos" />}
      />
      <Suspense fallback={<LoadingState rows={3} />}>
        <ExpensesContent />
      </Suspense>
    </AppShell>
  );
}
