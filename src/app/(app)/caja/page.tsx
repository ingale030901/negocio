import { Suspense } from "react";
import { Landmark } from "lucide-react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCashSessions } from "@/lib/finance";
import { formatDateTime, formatMoney, formatTime } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { CashClient } from "./CashClient";

async function getData() {
  const data = await getCashSessions();
  const now = new Date();
  const [employees, shifts] = await Promise.all([
    prisma.employee.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, position: true },
    }),
    prisma.workShift.findMany({
      where: {
        endAt: { gte: now },
        status: { in: ["SCHEDULED", "ACTIVE"] },
      },
      orderBy: { startAt: "asc" },
      take: 40,
      include: { employee: { select: { name: true } } },
    }),
  ]);

  return {
    sessions: data.sessions,
    open: data.open,
    employees,
    shifts: shifts.map((shift) => ({
      id: shift.id,
      employeeId: shift.employeeId,
      employeeName: shift.employee.name,
      startAt: shift.startAt.toISOString(),
      endAt: shift.endAt.toISOString(),
      status: shift.status,
    })),
  };
}

async function CashContent() {
  let data;
  try {
    await connection();
    data = await getData();
  } catch {
    return (
      <EmptyState
        title="No se pudo cargar la caja"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const open = data.open;
  const sessions = data.sessions.map((session) => ({
    id: session.id,
    openedAt: session.openedAt.toISOString(),
    closedAt: session.closedAt?.toISOString() ?? null,
    autoCloseAt: session.autoCloseAt?.toISOString() ?? null,
    autoClosed: session.autoClosed,
    employeeName: session.employeeName,
    shiftLabel: session.shiftLabel,
    notes: session.notes,
    summary: session.summary,
  }));

  const closed = sessions.filter((session) => session.closedAt).slice(0, 5);
  const lastDifference = closed[0]?.summary.difference;
  const autoClosed = sessions.filter((session) => session.autoClosed).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Esperado en caja (CUP)"
          value={formatMoney(open?.summary.expected.CUP ?? 0, "CUP")}
          icon={Landmark}
          tone={open ? "success" : "default"}
          hint={
            open
              ? open.employeeName
                ? `Turno de ${open.employeeName}`
                : "Turno abierto"
              : "Caja cerrada"
          }
        />
        <StatCard
          label="Esperado en caja (USD)"
          value={formatMoney(open?.summary.expected.USD ?? 0, "USD")}
          icon={Landmark}
          tone={open ? "info" : "default"}
          hint="Incluye fondo inicial"
        />
        <StatCard
          label="Ventas del turno"
          value={String(open?.summary.salesCount ?? 0)}
          icon={Landmark}
          hint={
            open
              ? `${open.summary.expensesCount} gastos · ${open.summary.purchasesCount} compras`
              : "Abre la caja para empezar"
          }
        />
        <StatCard
          label="Último cuadre"
          value={
            lastDifference
              ? formatMoney(lastDifference.CUP, "CUP")
              : "—"
          }
          icon={Landmark}
          tone={
            !lastDifference
              ? "default"
              : lastDifference.CUP === 0 && lastDifference.USD === 0
                ? "success"
                : "warning"
          }
          hint={
            lastDifference
              ? `${formatMoney(lastDifference.USD, "USD")} de diferencia · ${autoClosed} cierres automáticos`
              : "Sin cierres todavía"
          }
        />
      </div>

      {open?.autoCloseAt && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sky-500/10 px-4 py-3 text-xs text-sky-800 dark:text-sky-200">
          <span>
            Cierre automático programado para{" "}
            <strong>{formatDateTime(open.autoCloseAt)}</strong>
            {open.shiftLabel ? ` · turno ${open.shiftLabel}` : ""}.
          </span>
          <span className="font-medium text-sky-700/80 dark:text-sky-300/80">
            {formatTime(open.autoCloseAt)} · el sistema lo cierra solo
          </span>
        </div>
      )}

      <CashClient
        sessions={sessions}
        employees={data.employees}
        shifts={data.shifts}
        cashOpen={Boolean(open)}
      />
    </div>
  );
}

export default function CashPage() {
  return (
    <AppShell>
      <PageHeader
        icon={Landmark}
        eyebrow="Día a día"
        title="Caja"
        subtitle="Abre el turno con tu fondo inicial, elige al responsable y deja que la caja se cierre sola a la hora que quieras."
        action={<ExportButtons report="caja" />}
      />
      <Suspense fallback={<LoadingState rows={3} />}>
        <CashContent />
      </Suspense>
    </AppShell>
  );
}
