import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Boxes,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CircleDollarSign,
  CreditCard,
  HandCoins,
  Landmark,
  PackageOpen,
  ReceiptText,
  ShoppingCart,
  Target,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Wallet,
  Warehouse,
} from "lucide-react";
import {
  ANALYTICS_PERIODS,
  getAnalytics,
  type InsightTone,
} from "@/lib/analytics";
import { getReports, type PeriodBucket } from "@/lib/reports";
import { getRecentDailySummaries } from "@/lib/daily-summary";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ToneBadge } from "@/components/tone-badge";
import { TrendChart } from "@/components/trend-chart";
import { ExportButtons } from "@/components/export-buttons";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatMoney } from "@/lib/format";
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const CURRENCIES = ["CUP", "USD"] as const;

function moneyTone(value: number) {
  return value >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive";
}

function marginTone(value: number) {
  if (value >= 25) return "success" as const;
  if (value >= 10) return "warning" as const;
  return "danger" as const;
}

function PeriodSelector({ active }: { active?: string }) {
  const current = ANALYTICS_PERIODS.some((period) => period.key === active)
    ? active
    : "month";

  return (
    <div className="flex flex-wrap gap-1 rounded-2xl bg-card p-1 shadow-[var(--shadow-soft-sm)]">
      {ANALYTICS_PERIODS.map((period) => (
        <Button
          key={period.key}
          asChild
          variant={current === period.key ? "default" : "ghost"}
          size="xs"
        >
          <Link href={`/reportes?periodo=${period.key}`}>{period.label}</Link>
        </Button>
      ))}
    </div>
  );
}

const INSIGHT_STYLES: Record<
  InsightTone,
  { box: string; icon: string; Icon: typeof CircleAlert }
> = {
  danger: {
    box: "bg-destructive/8 hover:bg-destructive/12",
    icon: "bg-destructive/12 text-destructive",
    Icon: CircleAlert,
  },
  warning: {
    box: "bg-amber-500/8 hover:bg-amber-500/14",
    icon: "bg-amber-500/14 text-amber-600 dark:text-amber-300",
    Icon: TriangleAlert,
  },
  info: {
    box: "bg-sky-500/8 hover:bg-sky-500/14",
    icon: "bg-sky-500/12 text-sky-600 dark:text-sky-300",
    Icon: Target,
  },
  success: {
    box: "bg-emerald-500/8 hover:bg-emerald-500/14",
    icon: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
    Icon: CircleCheck,
  },
};

function PeriodSummary({ bucket }: { bucket: PeriodBucket }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {CURRENCIES.map((currency) => {
        const totals = bucket.byCurrency[currency];
        return (
          <div key={currency} className="rounded-2xl bg-muted/30 p-3">
            <div className="flex items-center justify-between">
              <ToneBadge tone={currency === "CUP" ? "warning" : "info"}>
                {currency}
              </ToneBadge>
              <span className="text-[0.6rem] text-muted-foreground">
                {totals.activity ? "Con actividad" : "Sin movimientos"}
              </span>
            </div>
            <div className="mt-2.5 space-y-1.5 text-[0.7rem]">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Ventas</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(totals.revenue, currency)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Gastos</span>
                <span className="font-medium text-destructive tabular-nums">
                  {formatMoney(totals.expenses, currency)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Impuestos</span>
                <span className="font-medium text-destructive tabular-nums">
                  {formatMoney(totals.taxes, currency)}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-t border-border/60 pt-1.5">
                <span className="font-medium">Ganancia neta</span>
                <span
                  className={cn("font-bold tabular-nums", moneyTone(totals.net))}
                >
                  {formatMoney(totals.net, currency)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Extremes({
  data,
}: {
  data: Awaited<ReturnType<typeof getReports>>["monthExtremes"];
}) {
  return (
    <div className="space-y-2.5">
      {CURRENCIES.map((currency) => {
        const best = data.best[currency];
        const worst = data.worst[currency];
        return (
          <div key={currency} className="rounded-2xl bg-muted/30 px-3 py-2.5">
            <ToneBadge tone={currency === "CUP" ? "warning" : "info"}>
              {currency}
            </ToneBadge>
            <div className="mt-2 space-y-1.5 text-[0.7rem]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <ArrowUpRight className="size-3" />
                  Mejor
                </span>
                <span className="text-right text-muted-foreground">
                  {best ? best.label : "sin datos"}{" "}
                  {best && (
                    <span className="font-semibold text-foreground">
                      {formatMoney(best.net, currency)}
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-1.5">
                <span className="flex items-center gap-1 text-destructive">
                  <ArrowDownRight className="size-3" />
                  Peor
                </span>
                <span className="text-right text-muted-foreground">
                  {worst ? worst.label : "sin datos"}{" "}
                  {worst && (
                    <span className="font-semibold text-foreground">
                      {formatMoney(worst.net, currency)}
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PeriodTable({
  buckets,
  labelHeader,
  recentFirst,
}: {
  buckets: PeriodBucket[];
  labelHeader: string;
  recentFirst?: boolean;
}) {
  const rows = (recentFirst ? [...buckets].reverse() : buckets).flatMap(
    (bucket) =>
      CURRENCIES.filter((currency) => bucket.byCurrency[currency].activity).map(
        (currency) => ({
          label: bucket.label,
          currency,
          totals: bucket.byCurrency[currency],
        })
      )
  );

  if (rows.length === 0) {
    return <EmptyState text="Aún no hay movimientos en este período." />;
  }

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[860px]">
        <TableHeader>
          <TableRow>
            <TableHead>{labelHeader}</TableHead>
            <TableHead>Moneda</TableHead>
            <TableHead className="text-right">Ventas</TableHead>
            <TableHead className="text-right">Costo</TableHead>
            <TableHead className="text-right">Gastos</TableHead>
            <TableHead className="text-right">Impuestos</TableHead>
            <TableHead className="text-right">Pérdidas</TableHead>
            <TableHead className="text-right">Compras</TableHead>
            <TableHead className="text-right">Ganancia neta</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={`${row.label}-${row.currency}-${index}`}>
              <TableCell className="text-xs font-medium">{row.label}</TableCell>
              <TableCell>
                <ToneBadge tone={row.currency === "CUP" ? "warning" : "info"}>
                  {row.currency}
                </ToneBadge>
              </TableCell>
              <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                {formatMoney(row.totals.revenue, row.currency)}
              </TableCell>
              <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                {formatMoney(row.totals.cost, row.currency)}
              </TableCell>
              <TableCell className="text-right text-xs text-destructive tabular-nums">
                {formatMoney(row.totals.expenses, row.currency)}
              </TableCell>
              <TableCell className="text-right text-xs text-destructive tabular-nums">
                {formatMoney(row.totals.taxes, row.currency)}
              </TableCell>
              <TableCell className="text-right text-xs text-destructive tabular-nums">
                {formatMoney(row.totals.losses, row.currency)}
              </TableCell>
              <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                {formatMoney(row.totals.purchases, row.currency)}
              </TableCell>
              <TableCell
                className={cn(
                  "text-right text-xs font-bold tabular-nums",
                  moneyTone(row.totals.net)
                )}
              >
                {formatMoney(row.totals.net, row.currency)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

async function ReportsContent({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const params = await searchParams;
  const periodo =
    typeof params.periodo === "string" ? params.periodo : undefined;
  let reports;
  let analytics;
  let dailySummaries;
  try {
    [reports, analytics, dailySummaries] = await Promise.all([
      getReports(),
      getAnalytics(periodo),
      getRecentDailySummaries(7),
    ]);
  } catch {
    return (
      <EmptyState
        title="No se pudieron generar los análisis"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const {
    currentWeek,
    currentMonth,
    weeks,
    months,
    weekExtremes,
    monthExtremes,
  } = reports;

  const {
    period,
    current,
    change,
    trend,
    topProducts,
    lowMarginProducts,
    deadStock,
    deadStockValue,
    lowStock,
    expiring,
    warehouseSnapshots,
    inventory,
    receivables,
    taxes,
    payroll,
    breakEven,
    cash,
    situation,
    weekday,
    expenseByCategory,
    paymentMix,
    insights,
  } = analytics;

  const expenseRatio =
    current.CUP.revenue > 0
      ? (current.CUP.expenses / current.CUP.revenue) * 100
      : 0;
  const totalExpenses = expenseByCategory.reduce(
    (acc, row) => acc + row.CUP + row.USD,
    0
  );
  const bestWeekday = [...weekday].sort((a, b) => b.CUP - a.CUP)[0];
  const maxWeekday = Math.max(...weekday.map((day) => day.CUP), 1);
  const paymentLabels: Record<PaymentMethod, string> = PAYMENT_METHOD_LABELS;
  const paymentColors: Record<PaymentMethod, string> = {
    CASH: "bg-emerald-500",
    TRANSFER: "bg-sky-500",
    CREDIT: "bg-amber-500",
    MIXED: "bg-violet-500",
    DUAL: "bg-rose-500",
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodSelector active={periodo} />
        <p className="text-[0.68rem] text-muted-foreground">
          Se actualiza con cada venta, gasto o movimiento de stock.
        </p>
      </div>

      <div className="flex flex-col gap-2 rounded-3xl bg-[linear-gradient(120deg,#174f45,#246b5c_55%,#3a8772)] p-4 text-white shadow-[var(--shadow-soft-lg)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <p className="text-[0.62rem] font-semibold tracking-[0.18em] text-white/50 uppercase">
            Análisis del período
          </p>
          <p className="mt-1 font-heading text-lg font-bold">
            {period.label} · {period.rangeLabel}
          </p>
          <p className="text-xs text-white/60">
            Comparado con {period.previousLabel.toLowerCase()} ·{" "}
            {current.CUP.count + current.USD.count} ventas registradas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-right">
          <div>
            <p className="text-[0.6rem] tracking-wide text-white/50 uppercase">
              Ganancia neta
            </p>
            <p
              className={cn(
                "font-heading text-xl font-bold tabular-nums",
                current.CUP.net >= 0 ? "text-amber-200" : "text-red-200"
              )}
            >
              {formatMoney(current.CUP.net, "CUP")}
            </p>
          </div>
          <div className="h-8 w-px bg-white/15" />
          <div>
            <p className="text-[0.6rem] tracking-wide text-white/50 uppercase">
              Margen bruto
            </p>
            <p className="font-heading text-xl font-bold tabular-nums">
              {current.CUP.margin.toFixed(1)}%
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Caja disponible"
          value={formatMoney(cash.expected.CUP, "CUP")}
          icon={Landmark}
          tone={cash.open ? "success" : "warning"}
          hint={formatMoney(cash.expected.USD, "USD")}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {cash.open ? "Caja abierta para operar" : "Caja cerrada · ábrela para cobrar"}
            </p>
          }
        />
        <StatCard
          label="Por cobrar"
          value={formatMoney(receivables.totals.CUP, "CUP")}
          icon={HandCoins}
          tone={
            receivables.overdue.CUP + receivables.overdue.USD > 0
              ? "danger"
              : receivables.totals.CUP + receivables.totals.USD > 0
                ? "warning"
                : "success"
          }
          hint={`${formatMoney(receivables.totals.USD, "USD")} en USD`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {receivables.overdueDebtors > 0
                ? `${formatMoney(receivables.overdue.CUP, "CUP")} vencidos en ${receivables.overdueDebtors} clientes`
                : `${receivables.debtors.length} clientes con saldo`}
            </p>
          }
        />
        <StatCard
          label="Inventario total"
          value={formatMoney(inventory.value.CUP, "CUP")}
          icon={Warehouse}
          tone="info"
          hint={`${formatMoney(inventory.value.USD, "USD")} en USD`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {inventory.units} uds · IPV {inventory.ipvUnits} uds (
              {formatMoney(inventory.ipvValueCUP, "CUP")})
            </p>
          }
        />
        <StatCard
          label="Compromisos 30 días"
          value={formatMoney(situation.commitments.CUP, "CUP")}
          icon={ReceiptText}
          tone={situation.commitments.CUP + situation.commitments.USD > 0 ? "warning" : "success"}
          hint={formatMoney(situation.commitments.USD, "USD")}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              Impuestos pendientes + nómina mensual estimada
            </p>
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Decisiones rápidas</CardTitle>
              <CardDescription>
                Alertas y oportunidades calculadas con tus datos de hoy.
              </CardDescription>
            </div>
            <Target className="mt-1 size-4 text-primary" />
          </CardHeader>
          <CardContent>
            {insights.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl bg-emerald-500/8 px-4 py-8 text-center">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600">
                  <CircleCheck className="size-5" />
                </span>
                <p className="mt-2 text-sm font-semibold">Todo bajo control</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sin cobros vencidos, stock crítico ni impuestos atrasados.
                </p>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {insights.map((insight) => {
                  const style = INSIGHT_STYLES[insight.tone];
                  return (
                    <Link
                      key={`${insight.title}-${insight.href}`}
                      href={insight.href}
                      className={cn(
                        "flex items-start gap-2.5 rounded-2xl p-3 transition-colors",
                        style.box
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-xl",
                          style.icon
                        )}
                      >
                        <style.Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold">
                          {insight.title}
                        </span>
                        <span className="mt-0.5 block text-[0.65rem] leading-snug text-muted-foreground">
                          {insight.text}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[0.6rem] font-semibold text-primary">
                        {insight.action}
                        <ArrowUpRight className="size-3" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Liquidez y compromisos</CardTitle>
            <CardDescription>
              Lo que tienes disponible frente a lo que debes cubrir.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {CURRENCIES.map((currency) => {
              const liquidity = situation.liquidity[currency];
              const commitments = situation.commitments[currency];
              const coverage = situation.coverage[currency];
              const width =
                commitments > 0
                  ? Math.min(100, (liquidity / commitments) * 100)
                  : 100;
              return (
                <div key={currency}>
                  <div className="flex items-center justify-between gap-2 text-[0.7rem]">
                    <span className="font-semibold">{currency}</span>
                    <ToneBadge
                      tone={
                        coverage === null || coverage >= 1
                          ? "success"
                          : coverage >= 0.6
                            ? "warning"
                            : "danger"
                      }
                    >
                      {coverage === null
                        ? "Sin compromisos"
                        : `${coverage.toFixed(1)}× cobertura`}
                    </ToneBadge>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        coverage === null || coverage >= 1
                          ? "bg-emerald-500"
                          : coverage >= 0.6
                            ? "bg-amber-500"
                            : "bg-destructive"
                      )}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[0.62rem] text-muted-foreground">
                    <span>Disponible {formatMoney(liquidity, currency)}</span>
                    <span>Debes {formatMoney(commitments, currency)}</span>
                  </div>
                </div>
              );
            })}

            <div className="grid grid-cols-2 gap-1.5 border-t border-border/60 pt-2 text-[0.62rem]">
              <div className="rounded-xl bg-muted/30 px-2 py-1.5">
                <p className="text-muted-foreground">Caja</p>
                <p className="font-semibold tabular-nums">
                  {formatMoney(cash.expected.CUP, "CUP")}
                </p>
              </div>
              <div className="rounded-xl bg-muted/30 px-2 py-1.5">
                <p className="text-muted-foreground">Por cobrar</p>
                <p className="font-semibold tabular-nums">
                  {formatMoney(receivables.totals.CUP, "CUP")}
                </p>
              </div>
              <div className="rounded-xl bg-muted/30 px-2 py-1.5">
                <p className="text-muted-foreground">Impuestos</p>
                <p className="font-semibold tabular-nums">
                  {formatMoney(taxes.pending.CUP, "CUP")}
                </p>
              </div>
              <div className="rounded-xl bg-muted/30 px-2 py-1.5">
                <p className="text-muted-foreground">Nómina/mes</p>
                <p className="font-semibold tabular-nums">
                  {formatMoney(payroll.monthly.CUP, "CUP")}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Ventas del período"
          value={formatMoney(current.CUP.revenue, "CUP")}
          icon={Wallet}
          trend={change.revenue.CUP}
          trendLabel={`vs. ${period.previousLabel.toLowerCase()}`}
          hint={`${formatMoney(current.USD.revenue, "USD")} en USD`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {current.CUP.count} ventas en CUP · {current.USD.count} en USD
            </p>
          }
        />
        <StatCard
          label="Ganancia bruta"
          value={formatMoney(current.CUP.profit, "CUP")}
          icon={TrendingUp}
          tone={current.CUP.profit >= 0 ? "success" : "danger"}
          trend={change.profit.CUP}
          trendLabel="vs. tramo anterior"
          hint={`Margen ${current.CUP.margin.toFixed(1)}%`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {formatMoney(current.USD.profit, "USD")} en USD
            </p>
          }
        />
        <StatCard
          label="Ganancia neta"
          value={formatMoney(current.CUP.net, "CUP")}
          icon={CircleDollarSign}
          tone={current.CUP.net >= 0 ? "success" : "danger"}
          trend={change.net.CUP}
          trendLabel="vs. tramo anterior"
          hint={`${formatMoney(current.USD.net, "USD")} en USD`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              Después de costos, pérdidas, gastos e impuestos
            </p>
          }
        />
        <StatCard
          label="Ticket promedio"
          value={formatMoney(current.CUP.avgTicket, "CUP")}
          icon={ShoppingCart}
          trend={change.avgTicket.CUP}
          trendLabel="vs. tramo anterior"
          hint={`${current.CUP.count + current.USD.count} ventas`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {formatMoney(current.USD.avgTicket, "USD")} por venta en USD
            </p>
          }
        />
        <StatCard
          label="Gastos del período"
          value={formatMoney(current.CUP.expenses, "CUP")}
          icon={ReceiptText}
          tone={expenseRatio > 45 ? "danger" : "warning"}
          trend={
            change.expenses.CUP === null ? null : -change.expenses.CUP
          }
          trendLabel={
            change.expenses.CUP !== null && change.expenses.CUP > 0
              ? "más gasto que el tramo anterior"
              : "menos gasto que el tramo anterior"
          }
          hint={`${expenseRatio.toFixed(1)}% de las ventas`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {formatMoney(current.USD.expenses, "USD")} en USD
            </p>
          }
        />
        <StatCard
          label="Pérdidas"
          value={formatMoney(current.CUP.losses, "CUP")}
          icon={TriangleAlert}
          tone={current.CUP.losses > 0 ? "danger" : "success"}
          hint={`${formatMoney(current.USD.losses, "USD")} en USD`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {deadStock.length > 0
                ? `${formatMoney(deadStockValue.CUP, "CUP")} en stock sin rotación`
                : "Sin pérdidas registradas en el período"}
            </p>
          }
        />
        <StatCard
          label="Nómina pagada"
          value={formatMoney(current.CUP.salaryExpenses, "CUP")}
          icon={Banknote}
          tone="info"
          hint={`${payroll.activeEmployees} empleados activos`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              Costo mensual estimado {formatMoney(payroll.monthly.CUP, "CUP")}
            </p>
          }
        />
        <StatCard
          label="Unidades vendidas"
          value={String(current.CUP.units + current.USD.units)}
          icon={Boxes}
          trend={change.units.CUP}
          trendLabel="vs. tramo anterior"
          hint={`${current.CUP.count + current.USD.count} tickets`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {current.CUP.units} en CUP · {current.USD.units} en USD
            </p>
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Flujo del período</CardTitle>
              <CardDescription>
                Ventas, ganancia neta y gastos · {period.rangeLabel}
              </CardDescription>
            </div>
            <TrendingUp className="mt-1 size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <TrendChart data={trend} compact />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Mejores días</CardTitle>
              <CardDescription>Ventas de los últimos 90 días.</CardDescription>
            </div>
            <CalendarClock className="mt-1 size-4 text-primary" />
          </CardHeader>
          <CardContent className="space-y-2">
            {weekday.map((day) => (
              <div key={day.label}>
                <div className="flex items-center justify-between gap-2 text-[0.68rem]">
                  <span className="font-medium">{day.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatMoney(day.CUP, "CUP")} · {day.count} ventas
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      day.label === bestWeekday?.label
                        ? "bg-primary"
                        : "bg-primary/45"
                    )}
                    style={{
                      width: `${Math.max(4, (day.CUP / maxWeekday) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
            <p className="pt-1 text-[0.65rem] text-muted-foreground">
              {bestWeekday && bestWeekday.CUP > 0
                ? `Tu mejor día es ${bestWeekday.label}. Refuerza personal y stock ese día.`
                : "Aún no hay ventas suficientes para calcular tus mejores días."}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Rentabilidad por producto</CardTitle>
              <CardDescription>
                Qué te deja más dinero, no solo qué vende más.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="h-8 text-xs">
              <Link href="/almacenes">
                Catálogo
                <ArrowUpRight className="size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {topProducts.length === 0 ? (
              <div className="px-4 pb-4">
                <EmptyState text="Las ventas del período aparecerán aquí con su margen." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table className="min-w-[640px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Producto</TableHead>
                      <TableHead className="text-right">Vendidas</TableHead>
                      <TableHead className="text-right">Ingresos</TableHead>
                      <TableHead className="text-right">Ganancia</TableHead>
                      <TableHead className="text-right">Margen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topProducts.map((product) => (
                      <TableRow key={`${product.currency}-${product.productId}`}>
                        <TableCell>
                          <p className="flex items-center gap-2 text-xs font-semibold">
                            {product.name}
                            <ToneBadge
                              tone={product.currency === "CUP" ? "warning" : "info"}
                            >
                              {product.currency}
                            </ToneBadge>
                          </p>
                          <p className="text-[0.62rem] text-muted-foreground">
                            {product.share.toFixed(1)}% de los ingresos
                          </p>
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                          {product.quantity} {product.unit ?? "uds"}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatMoney(product.revenue, product.currency)}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right text-xs font-semibold tabular-nums",
                            moneyTone(product.profit)
                          )}
                        >
                          {formatMoney(product.profit, product.currency)}
                        </TableCell>
                        <TableCell className="text-right">
                          <ToneBadge tone={marginTone(product.margin)}>
                            {product.margin.toFixed(1)}%
                          </ToneBadge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Capital dormido</CardTitle>
              <CardDescription>
                Productos con stock y 30+ días sin venderse.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {deadStock.length === 0 ? (
                <EmptyState text="Todo tu stock se está moviendo." />
              ) : (
                <div className="space-y-1.5">
                  {deadStock.slice(0, 5).map((product) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-2.5 py-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium">
                          {product.name}
                        </span>
                        <span className="block text-[0.6rem] text-muted-foreground">
                          {product.quantity} uds ·{" "}
                          {product.daysSinceSale === null
                            ? "sin ventas"
                            : `${product.daysSinceSale} días sin venderse`}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-[0.65rem] font-semibold tabular-nums">
                        {formatMoney(product.value, product.currency)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between rounded-xl bg-amber-500/10 px-3 py-2 text-[0.65rem]">
                    <span className="font-medium text-amber-800 dark:text-amber-200">
                      Valor parado
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(deadStockValue.CUP, "CUP")}
                    </span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Margen bajo</CardTitle>
              <CardDescription>
                Productos con ventas y menos de 20% de margen.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {lowMarginProducts.length === 0 ? (
                <EmptyState text="Ningún producto vendido está por debajo del 20%." />
              ) : (
                <div className="space-y-1.5">
                  {lowMarginProducts.map((product) => (
                    <div
                      key={`${product.currency}-${product.productId}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-2.5 py-2"
                    >
                      <span className="min-w-0 truncate text-xs font-medium">
                        {product.name}
                      </span>
                      <ToneBadge tone={marginTone(product.margin)}>
                        {product.margin.toFixed(1)}%
                      </ToneBadge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Cobros pendientes</CardTitle>
              <CardDescription>
                Cartera total {formatMoney(receivables.totals.CUP, "CUP")} ·{" "}
                {formatMoney(receivables.totals.USD, "USD")}
              </CardDescription>
            </div>
            <HandCoins className="mt-1 size-4 text-primary" />
          </CardHeader>
          <CardContent>
            {receivables.debtors.length === 0 ? (
              <EmptyState text="Nadie te debe. La cartera está limpia." />
            ) : (
              <div className="space-y-1.5">
                {receivables.debtors.slice(0, 6).map((debtor) => (
                  <div
                    key={debtor.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-2.5 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">
                        {debtor.name}
                      </span>
                      <span className="block text-[0.6rem] text-muted-foreground">
                        {debtor.overdueCount > 0
                          ? `${debtor.overdueCount} vencido${debtor.overdueCount === 1 ? "" : "s"}`
                          : debtor.nextDue
                            ? `Vence ${formatDate(debtor.nextDue)}`
                            : "Sin fecha de vencimiento"}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-xs font-semibold tabular-nums">
                        {formatMoney(debtor.balanceCUP, "CUP")}
                      </span>
                      {debtor.overdueCUP > 0 && (
                        <span className="block text-[0.6rem] font-medium text-destructive tabular-nums">
                          {formatMoney(debtor.overdueCUP, "CUP")} vencido
                        </span>
                      )}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-xl bg-destructive/8 px-3 py-2 text-[0.65rem]">
                  <span className="font-medium text-destructive">Total vencido</span>
                  <span className="font-semibold text-destructive tabular-nums">
                    {formatMoney(receivables.overdue.CUP, "CUP")}
                  </span>
                </div>
                <Button asChild variant="outline" size="sm" className="mt-1 w-full">
                  <Link href="/clientes">Gestionar cobros</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Impuestos y obligaciones</CardTitle>
              <CardDescription>
                Pendiente {formatMoney(taxes.pending.CUP, "CUP")} ·{" "}
                {formatMoney(taxes.pending.USD, "USD")}
              </CardDescription>
            </div>
            <ReceiptText className="mt-1 size-4 text-primary" />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-xl bg-destructive/8 px-2.5 py-2">
                <p className="text-[0.6rem] text-muted-foreground">Vencido</p>
                <p className="text-xs font-semibold text-destructive tabular-nums">
                  {formatMoney(taxes.overdue.CUP, "CUP")}
                </p>
                <p className="text-[0.58rem] text-muted-foreground">
                  {taxes.overdueCount} obligaciones
                </p>
              </div>
              <div className="rounded-xl bg-amber-500/10 px-2.5 py-2">
                <p className="text-[0.6rem] text-muted-foreground">Próximos 30 días</p>
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                  {formatMoney(taxes.upcoming30.CUP, "CUP")}
                </p>
                <p className="text-[0.58rem] text-muted-foreground">
                  {formatMoney(taxes.upcoming30.USD, "USD")} en USD
                </p>
              </div>
            </div>
            {taxes.next.length === 0 ? (
              <EmptyState text="Sin impuestos pendientes." />
            ) : (
              <div className="space-y-1">
                {taxes.next.slice(0, 4).map((tax) => (
                  <div
                    key={tax.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-2.5 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium">
                        {tax.name}
                      </span>
                      <span className="block text-[0.6rem] text-muted-foreground">
                        Vence {formatDate(tax.dueDate)}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums">
                      {formatMoney(tax.amount, tax.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link href="/impuestos">Gestionar impuestos</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Salud del inventario</CardTitle>
            <CardDescription>
              Dónde está tu mercancía y cuánto valor tienes parado.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {warehouseSnapshots.map((warehouse) => (
              <div
                key={warehouse.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                    {warehouse.name}
                    <ToneBadge tone={warehouse.type === "STORE" ? "warning" : "info"}>
                      {warehouse.type === "STORE" ? "IPV" : "Almacén"}
                    </ToneBadge>
                  </span>
                  <span className="block text-[0.6rem] text-muted-foreground">
                    {warehouse.references} referencias · {warehouse.units} uds ·{" "}
                    {warehouse.lowStock} con stock bajo
                  </span>
                </span>
                <span className="shrink-0 text-right text-[0.65rem] font-semibold tabular-nums">
                  {formatMoney(warehouse.valueCUP, "CUP")}
                  <span className="block text-[0.58rem] font-normal text-muted-foreground">
                    {formatMoney(warehouse.valueUSD, "USD")}
                  </span>
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-xl bg-sky-500/8 px-3 py-2 text-[0.65rem]">
              <span className="font-medium text-sky-800 dark:text-sky-200">
                Valor total del inventario
              </span>
              <span className="font-semibold tabular-nums">
                {formatMoney(inventory.value.CUP, "CUP")} ·{" "}
                {formatMoney(inventory.value.USD, "USD")}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Riesgos de stock</CardTitle>
            <CardDescription>
              Lo que puede frenar tus ventas o convertirse en pérdida.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[0.68rem] font-semibold text-muted-foreground">
                <PackageOpen className="size-3.5 text-amber-500" />
                Stock bajo en el IPV · {lowStock.length}
              </p>
              {lowStock.length === 0 ? (
                <p className="rounded-xl bg-emerald-500/8 px-3 py-2 text-[0.65rem] text-emerald-700 dark:text-emerald-300">
                  El piso de venta está abastecido.
                </p>
              ) : (
                <div className="space-y-1">
                  {lowStock.slice(0, 4).map((product) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-2.5 py-2"
                    >
                      <span className="min-w-0 truncate text-xs font-medium">
                        {product.name}
                      </span>
                      <ToneBadge tone={product.quantity === 0 ? "danger" : "warning"}>
                        {product.quantity}/{product.minStock}
                      </ToneBadge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[0.68rem] font-semibold text-muted-foreground">
                <CalendarClock className="size-3.5 text-sky-500" />
                Vencen en 30 días · {expiring.length}
              </p>
              {expiring.length === 0 ? (
                <p className="rounded-xl bg-emerald-500/8 px-3 py-2 text-[0.65rem] text-emerald-700 dark:text-emerald-300">
                  Sin vencimientos próximos.
                </p>
              ) : (
                <div className="space-y-1">
                  {expiring.slice(0, 4).map((product) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-2.5 py-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium">
                          {product.name}
                        </span>
                        <span className="block text-[0.6rem] text-muted-foreground">
                          {product.quantity} uds ·{" "}
                          {formatMoney(product.value, product.currency)}
                        </span>
                      </span>
                      <ToneBadge tone={product.days <= 7 ? "danger" : "warning"}>
                        {product.days < 0
                          ? `Venció ${Math.abs(product.days)}d`
                          : product.days === 0
                            ? "Hoy"
                            : `${product.days}d`}
                      </ToneBadge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Gastos por categoría</CardTitle>
            <CardDescription>
              Dónde se va el dinero · {period.label.toLowerCase()}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {expenseByCategory.length === 0 ? (
              <EmptyState text="Sin gastos registrados en el período." />
            ) : (
              <div className="space-y-2.5">
                {expenseByCategory.slice(0, 6).map((expense) => (
                  <div key={expense.category}>
                    <div className="flex items-center justify-between gap-2 text-[0.7rem]">
                      <span className="font-medium">{expense.category}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {formatMoney(expense.CUP, "CUP")}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-destructive/70"
                        style={{
                          width: `${Math.max(
                            4,
                            totalExpenses > 0
                              ? ((expense.CUP + expense.USD) / totalExpenses) * 100
                              : 0
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Métodos de pago</CardTitle>
            <CardDescription>
              Cómo cobraron tus clientes, separado por moneda y forma de pago.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {CURRENCIES.map((currency) => {
              const methods = paymentMix[currency];
              const total = PAYMENT_METHODS.reduce(
                (acc, method) => acc + methods[method],
                0
              );
              return (
                <div key={currency}>
                  <div className="mb-1.5 flex items-center justify-between text-[0.7rem]">
                    <span className="font-semibold">{currency}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatMoney(total, currency)}
                    </span>
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-muted">
                    {PAYMENT_METHODS.map((method) => {
                      const value = methods[method];
                      const percentage = total > 0 ? (value / total) * 100 : 0;
                      if (value <= 0) return null;
                      return (
                        <div
                          key={method}
                          className={cn("h-full", paymentColors[method])}
                          style={{ width: `${percentage}%` }}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1 text-[0.6rem]">
                    {PAYMENT_METHODS.map((method) => (
                      <div
                        key={method}
                        className="flex items-center justify-between gap-1"
                      >
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <span
                            className={cn(
                              "size-1.5 shrink-0 rounded-full",
                              paymentColors[method]
                            )}
                          />
                          {paymentLabels[method]}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {methods[method] > 0
                            ? formatMoney(methods[method], currency)
                            : "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
            <p className="rounded-xl bg-muted/30 px-2.5 py-2 text-[0.6rem] text-muted-foreground">
              <CreditCard className="mr-1 inline size-3" />
              Mixto suma su parte en efectivo a Efectivo y su parte por
              transferencia a Transferencia. Doble moneda suma lo recibido en
              USD al bloque USD y lo recibido en CUP al bloque CUP.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compromisos del período</CardTitle>
            <CardDescription>
              Lo pagado y lo que falta por cubrir.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-[0.7rem]">
            <div className="flex items-center justify-between rounded-xl bg-muted/30 px-3 py-2">
              <span className="text-muted-foreground">Nómina pagada</span>
              <span className="font-semibold tabular-nums">
                {formatMoney(current.CUP.salaryExpenses, "CUP")}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-muted/30 px-3 py-2">
              <span className="text-muted-foreground">Impuestos pagados</span>
              <span className="font-semibold tabular-nums">
                {formatMoney(current.CUP.taxes, "CUP")}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-amber-500/10 px-3 py-2">
              <span className="text-amber-800 dark:text-amber-200">
                Impuestos pendientes
              </span>
              <span className="font-semibold tabular-nums text-amber-800 dark:text-amber-200">
                {formatMoney(taxes.pending.CUP, "CUP")}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-muted/30 px-3 py-2">
              <span className="text-muted-foreground">Nómina mensual</span>
              <span className="font-semibold tabular-nums">
                {formatMoney(payroll.monthly.CUP, "CUP")}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-muted/30 px-3 py-2">
              <span className="text-muted-foreground">Provisión diaria</span>
              <span className="font-semibold tabular-nums">
                {formatMoney(payroll.daily.CUP, "CUP")}
              </span>
            </div>
            <div className="space-y-2 rounded-xl bg-primary/8 px-3 py-2.5">
              <p className="flex items-center justify-between text-[0.62rem] font-semibold text-primary">
                Punto de equilibrio mensual
                <Target className="size-3.5" />
              </p>
              {CURRENCIES.map((currency) => {
                const needed = breakEven.revenueNeeded[currency];
                if (needed === null) return null;
                const progress = breakEven.progress[currency] ?? 0;
                const covered = progress >= 100;
                return (
                  <div key={currency}>
                    <div className="flex items-center justify-between gap-2 text-[0.62rem]">
                      <span className="text-muted-foreground">
                        Vender {formatMoney(needed, currency)}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {progress}% del ritmo
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-primary/15">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          covered ? "bg-emerald-500" : "bg-primary"
                        )}
                        style={{ width: `${Math.min(100, Math.max(3, progress))}%` }}
                      />
                    </div>
                    <p className="mt-0.5 text-[0.58rem] text-muted-foreground">
                      Ritmo actual{" "}
                      {formatMoney(breakEven.monthlyRevenue[currency], currency)}
                      /mes
                      {breakEven.gap[currency] > 0
                        ? ` · faltan ${formatMoney(breakEven.gap[currency], currency)}`
                        : " · cubierto"}
                    </p>
                  </div>
                );
              })}
              {breakEven.revenueNeeded.CUP === null &&
                breakEven.revenueNeeded.USD === null && (
                  <p className="text-[0.58rem] text-muted-foreground">
                    Registra ventas con margen para calcular tu punto de
                    equilibrio.
                  </p>
                )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Esta semana</CardTitle>
            <CardDescription>{currentWeek.label}</CardDescription>
          </CardHeader>
          <CardContent>
            <PeriodSummary bucket={currentWeek} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Este mes</CardTitle>
            <CardDescription>{currentMonth.label}</CardDescription>
          </CardHeader>
          <CardContent>
            <PeriodSummary bucket={currentMonth} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Mejores y peores semanas</CardTitle>
            <CardDescription>Últimas 8 semanas.</CardDescription>
          </CardHeader>
          <CardContent>
            <Extremes data={weekExtremes} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Mejores y peores meses</CardTitle>
            <CardDescription>Últimos 6 meses.</CardDescription>
          </CardHeader>
          <CardContent>
            <Extremes data={monthExtremes} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Detalle por semana</CardTitle>
          <CardDescription>Últimas 8 semanas de operación.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <PeriodTable buckets={weeks} labelHeader="Semana" recentFirst />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Detalle por mes</CardTitle>
          <CardDescription>Últimos 6 meses de operación.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <PeriodTable buckets={months} labelHeader="Mes" recentFirst />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Resumen diario y cierres</CardTitle>
          <CardDescription>
            Totales consolidados por día con pagos mixtos, doble moneda y
            conteo de billetes de los cierres.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {dailySummaries.length === 0 ? (
            <p className="rounded-2xl bg-muted/35 px-4 py-6 text-center text-xs text-muted-foreground">
              Se generará automáticamente al registrar ventas, gastos o cerrar
              la caja.
            </p>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {dailySummaries.map((summary) => {
                const balanced =
                  Math.abs(summary.differenceCUP) < 0.01 &&
                  Math.abs(summary.differenceUSD) < 0.01;
                const saleLines = summary.lines.filter(
                  (line) => line.kind === "SALE"
                );
                return (
                  <div
                    key={summary.date}
                    className="rounded-2xl bg-muted/30 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {formatDate(`${summary.date}T12:00:00.000Z`)}
                      </span>
                      <span
                        className={cn(
                          "rounded-lg px-1.5 py-0.5 text-[0.58rem] font-bold uppercase",
                          balanced
                            ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                            : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                        )}
                      >
                        {summary.sessionsClosed > 0
                          ? balanced
                            ? "Caja cuadrada"
                            : "Con diferencia"
                          : "Sin cierre"}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[0.68rem]">
                      <span>
                        Ventas:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.salesTotalCUP, "CUP")}
                        </b>
                      </span>
                      <span>
                        Ventas USD:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.salesTotalUSD, "USD")}
                        </b>
                      </span>
                      <span>
                        Cobros:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.collectionsCUP, "CUP")}
                        </b>
                      </span>
                      <span>
                        Gastos:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.expensesTotalCUP, "CUP")}
                        </b>
                      </span>
                    </div>
                    {saleLines.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {saleLines.map((line) => (
                          <span
                            key={`${line.method}-${line.currency}`}
                            className="rounded-lg bg-card px-1.5 py-0.5 text-[0.6rem] text-muted-foreground shadow-[var(--shadow-soft-sm)]"
                          >
                            {paymentLabels[line.method as PaymentMethod] ??
                              line.method}
                            :{" "}
                            {formatMoney(
                              line.amount,
                              line.currency === "USD" ? "USD" : "CUP"
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                    {summary.sessionsClosed > 0 && (
                      <p className="mt-2 text-[0.62rem] text-muted-foreground">
                        Contado: {formatMoney(summary.countedCUP, "CUP")} ·{" "}
                        {formatMoney(summary.countedUSD, "USD")} · Diferencia:{" "}
                        {formatMoney(summary.differenceCUP, "CUP")} /{" "}
                        {formatMoney(summary.differenceUSD, "USD")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card/60 px-4 py-3 text-[0.7rem] text-muted-foreground shadow-[var(--shadow-soft-sm)]">
        <span className="flex items-center gap-1.5">
          <TrendingDown className="size-3.5 text-destructive" />
          La ganancia neta descuenta costo, pérdidas, gastos e impuestos.
        </span>
        <span className="flex items-center gap-1.5">
          <Banknote className="size-3.5 text-primary" />
          Las compras no se descuentan como gasto: se convierten en inventario.
        </span>
      </div>
    </div>
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const params = await searchParams;
  return (
    <AppShell>
      <PageHeader
        icon={TrendingUp}
        eyebrow="Análisis"
        title="Reportes y decisiones"
        subtitle="Tu situación real, el análisis por período y lo que conviene hacer ahora para vender más y perder menos."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ExportButtons
              report="reporte-periodo"
              params={{ periodo: params.periodo }}
              label="Período"
            />
            <ExportButtons report="resumen-diario" label="Resumen diario" />
          </div>
        }
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <ReportsContent searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
