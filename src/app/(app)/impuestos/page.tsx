import { Suspense } from "react";
import {
  BadgePercent,
  CalendarClock,
  CircleCheck,
  ReceiptText,
} from "lucide-react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatDate, formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { TaxesClient } from "./TaxesClient";

async function getData() {
  try {
    await connection();
    const [taxes, products] = await Promise.all([
      prisma.tax.findMany({
        orderBy: [{ status: "asc" }, { dueDate: "asc" }],
      }),
      prisma.product.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
    ]);
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      products,
      taxes: taxes.map((tax) => ({
        id: tax.id,
        name: tax.name,
        amount: Number(tax.amount),
        currency: tax.currency,
        frequency: tax.frequency,
        dueDate: tax.dueDate.toISOString(),
        status: tax.status,
        paidAt: tax.paidAt?.toISOString() ?? null,
        periodLabel: tax.periodLabel,
        notes: tax.notes,
        method: tax.method,
        base: tax.base,
        rate: Number(tax.rate),
        dueDay: tax.dueDay,
        autoApply: tax.autoApply,
        productId: tax.productId,
        generated: tax.generated,
        sourceTaxId: tax.sourceTaxId,
      })),
      monthPaid: taxes
        .filter(
          (tax) => tax.status === "PAID" && (tax.paidAt ?? tax.dueDate) >= startOfMonth
        )
        .reduce(
          (acc, tax) => {
            if (tax.currency === "CUP" || tax.currency === "USD") {
              acc[tax.currency] += Number(tax.amount);
            }
            return acc;
          },
          { CUP: 0, USD: 0 }
        ),
    };
  } catch {
    return null;
  }
}

async function TaxesContent() {
  const data = await getData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudieron cargar los impuestos"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const now = new Date();
  const pending = data.taxes.filter((tax) => tax.status === "PENDING");
  const overdue = pending.filter((tax) => new Date(tax.dueDate) < now);
  const pendingTotals = pending.reduce(
    (acc, tax) => {
      if (tax.currency === "CUP" || tax.currency === "USD") {
        acc[tax.currency] += tax.amount;
      }
      return acc;
    },
    { CUP: 0, USD: 0 }
  );
  const next = pending[0];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Por pagar"
          value={formatMoney(pendingTotals.CUP, "CUP")}
          icon={BadgePercent}
          tone={overdue.length > 0 ? "danger" : "warning"}
          hint={`${formatMoney(pendingTotals.USD, "USD")} · ${pending.length} pendientes`}
        />
        <StatCard
          label="Próximo vencimiento"
          value={next ? formatDate(next.dueDate) : "—"}
          icon={CalendarClock}
          tone="info"
          hint={next ? `${next.name} · ${formatMoney(next.amount, next.currency)}` : "Todo al día"}
        />
        <StatCard
          label="Vencidos"
          value={String(overdue.length)}
          icon={ReceiptText}
          tone={overdue.length > 0 ? "danger" : "success"}
          hint={overdue.length > 0 ? "Revisa y regulariza" : "Sin atrasos"}
        />
        <StatCard
          label="Pagado este mes"
          value={formatMoney(data.monthPaid.CUP, "CUP")}
          icon={CircleCheck}
          tone="success"
          hint={formatMoney(data.monthPaid.USD, "USD")}
        />
      </div>

      <TaxesClient taxes={data.taxes} products={data.products} />
    </div>
  );
}

export default function TaxesPage() {
  return (
    <AppShell>
      <PageHeader
        icon={BadgePercent}
        eyebrow="Operaciones"
        title="Impuestos"
        subtitle="Programa tus obligaciones, mira cuánto debes apartar cada día y marca cada pago."
        action={<ExportButtons report="impuestos" />}
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <TaxesContent />
      </Suspense>
    </AppShell>
  );
}
