import { Suspense } from "react";
import { HandCoins, UsersRound } from "lucide-react";
import { getCustomerLedger } from "@/lib/finance";
import { formatMoney, todayInputValue } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { CustomersClient } from "./CustomersClient";

async function CustomersContent() {
  let ledger;
  try {
    ledger = await getCustomerLedger();
  } catch {
    return (
      <EmptyState
        title="No se pudieron cargar los clientes"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  let creditMonth = 0;
  for (const row of ledger.rows) {
    for (const sale of row.sales) {
      if (sale.date < startOfMonth) continue;
      if (sale.currency === "CUP") creditMonth += sale.total - sale.paidAmount;
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Por cobrar (CUP)"
          value={formatMoney(ledger.totals.CUP, "CUP")}
          icon={HandCoins}
          tone={ledger.totals.CUP > 0 ? "warning" : "default"}
          hint={`${ledger.debtors} cliente${ledger.debtors === 1 ? "" : "s"} con deuda`}
        />
        <StatCard
          label="Por cobrar (USD)"
          value={formatMoney(ledger.totals.USD, "USD")}
          icon={HandCoins}
          tone={ledger.totals.USD > 0 ? "info" : "default"}
          hint="Saldos pendientes en dólares"
        />
        <StatCard
          label="Fiado este mes (CUP)"
          value={formatMoney(creditMonth, "CUP")}
          icon={UsersRound}
          hint="Nuevo crédito otorgado"
        />
        <StatCard
          label="Clientes registrados"
          value={String(ledger.rows.length)}
          icon={UsersRound}
          tone="success"
          hint={`${ledger.rows.length - ledger.debtors} al día`}
        />
      </div>

      <CustomersClient
        today={todayInputValue()}
        customers={ledger.rows.map((row) => ({
          id: row.id,
          name: row.name,
          phone: row.phone,
          address: row.address,
          notes: row.notes,
          createdAt: row.createdAt.toISOString(),
          balance: row.balance,
          totalCredit: row.totalCredit,
          totalPaid: row.totalPaid,
          lastActivity: row.lastActivity?.toISOString() ?? null,
          sales: row.sales.map((sale) => ({
            ...sale,
            date: sale.date.toISOString(),
          })),
          payments: row.payments.map((payment) => ({
            ...payment,
            date: payment.date.toISOString(),
          })),
        }))}
      />
    </div>
  );
}

export default function CustomersPage() {
  return (
    <AppShell>
      <PageHeader
        icon={UsersRound}
        eyebrow="Personas"
        title="Clientes y fiados"
        subtitle="Lleva la cartera al día: registra clientes, anota fiados y cobra sus deudas."
        action={<ExportButtons report="clientes" />}
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <CustomersContent />
      </Suspense>
    </AppShell>
  );
}
