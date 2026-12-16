import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BadgePercent,
  Boxes,
  CalendarClock,
  CircleCheck,
  CircleDollarSign,
  HandCoins,
  Landmark,
  PackageOpen,
  ReceiptText,
  ScanBarcode,
  ShoppingCart,
  Sparkles,
  UsersRound,
  Wallet,
  Warehouse,
} from "lucide-react";
import { getDashboardStats } from "@/lib/stats";
import { formatDate, formatMoney, formatTime, daysUntil } from "@/lib/format";
import { movementCost, movementTotal } from "@/lib/finance";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ToneBadge } from "@/components/tone-badge";
import { TrendChart } from "@/components/trend-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function paymentTone(method: string) {
  if (method === "CREDIT") return "warning" as const;
  if (method === "TRANSFER" || method === "MIXED" || method === "DUAL")
    return "info" as const;
  return "success" as const;
}

function SectionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground">
      <Link href={href}>
        {children}
        <ArrowUpRight className="size-3.5" />
      </Link>
    </Button>
  );
}

export default function DashboardPage() {
  return (
    <AppShell>
      <Suspense fallback={<LoadingState rows={3} />}>
        <DashboardContent />
      </Suspense>
    </AppShell>
  );
}

async function DashboardContent() {
  let stats;
  try {
    stats = await getDashboardStats();
  } catch {
    return (
      <EmptyState
        title="No se pudo cargar el negocio"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const { counts, month, today, totals, trends, cash, lowStock, expiring, recentSales, topProducts, debtorsList, workforce, taxes, ipv } = stats;
  const todayLabel = new Date().toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Etc/GMT+5",
  });
  const alerts = counts.lowStock + counts.expiring;

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#1a574c_0%,#246b5c_52%,#327d69_100%)] p-5 text-white shadow-[var(--shadow-soft-lg)] sm:p-7">
        <div className="grid-lines pointer-events-none absolute inset-0 opacity-20" />
        <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 size-64 rounded-full bg-amber-300/15 blur-3xl" />
        <div className="relative flex flex-col gap-7 xl:flex-row xl:items-stretch xl:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.68rem] font-semibold tracking-wide uppercase backdrop-blur">
              <Sparkles className="size-3.5 text-amber-300" />
              Tu tienda, hoy
            </span>
            <h1 className="mt-4 font-heading text-[1.8rem] leading-[1.12] font-bold tracking-tight sm:text-[2.4rem]">
              Todo tu negocio,
              <br className="hidden sm:block" /> en un solo lugar.
            </h1>
            <p className="mt-2 max-w-lg text-sm text-white/65">
              {todayLabel} · {counts.products} productos, {counts.customers} clientes y{" "}
              {counts.sales} ventas registradas.
            </p>

            <div className="mt-6 flex flex-wrap items-end gap-x-8 gap-y-4">
              <div>
                <p className="text-[0.65rem] font-semibold tracking-[0.16em] text-white/50 uppercase">
                  Ventas de hoy
                </p>
                <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                  {formatMoney(today.revenue.CUP, "CUP")}
                </p>
                <p className="text-xs text-white/55">
                  {formatMoney(today.revenue.USD, "USD")} · {today.salesCount} ventas
                </p>
              </div>
              <div className="h-10 w-px bg-white/15" />
              <div>
                <p className="text-[0.65rem] font-semibold tracking-[0.16em] text-white/50 uppercase">
                  Ganancia de hoy
                </p>
                <p className="mt-1 font-heading text-2xl font-bold text-amber-200 tabular-nums">
                  {formatMoney(today.profit.CUP, "CUP")}
                </p>
                <p className="text-xs text-white/55">
                  {formatMoney(today.profit.USD, "USD")} bruto
                </p>
                <p className="mt-1 text-[0.65rem] font-medium text-emerald-200">
                  Real: {formatMoney(today.realNet.CUP, "CUP")}
                </p>
              </div>
            </div>
          </div>

          <div className="flex w-full flex-col gap-3 xl:max-w-xs xl:self-end">
            <div className="rounded-2xl border border-white/12 bg-white/10 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-xs font-semibold text-white/75">
                  <Landmark className="size-4 text-amber-200" />
                  {cash ? "Caja abierta" : "Caja cerrada"}
                </span>
                {cash ? (
                  <span className="flex items-center gap-1 text-[0.62rem] text-white/55">
                    desde {formatTime(cash.openedAt)}
                  </span>
                ) : (
                  <ToneBadge tone="warning" className="bg-amber-300/15 text-amber-100">
                    Pendiente
                  </ToneBadge>
                )}
              </div>
              {cash ? (
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[0.62rem] text-white/45 uppercase">Efectivo esperado</p>
                    <p className="font-heading text-lg font-semibold tabular-nums">
                      {formatMoney(cash.summary.expected.CUP, "CUP")}
                    </p>
                    <p className="text-[0.68rem] text-white/50">
                      {formatMoney(cash.summary.expected.USD, "USD")}
                    </p>
                  </div>
                  <Link
                    href="/caja"
                    className="flex size-8 items-center justify-center rounded-xl bg-white/10 transition-colors hover:bg-white/20"
                    aria-label="Ir a caja"
                  >
                    <ArrowUpRight className="size-4" />
                  </Link>
                </div>
              ) : (
                <p className="mt-2 text-xs text-white/55">
                  Abre la caja para controlar el efectivo del día.
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                asChild
                className="h-11 flex-1 bg-white text-emerald-950 shadow-none hover:bg-white/90"
              >
                <Link href="/vender">
                  <ScanBarcode />
                  Vender
                </Link>
              </Button>
              <Button
                asChild
                className="h-11 border border-white/15 bg-white/10 text-white shadow-none hover:bg-white/20"
              >
                <Link href="/compras">
                  <ShoppingCart />
                  Compra
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                className="h-11 bg-white/5 text-white/80 hover:bg-white/15 hover:text-white"
                size="icon"
              >
                <Link href="/gastos" aria-label="Registrar gasto">
                  <ReceiptText />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Ventas del mes"
          value={formatMoney(month.revenue.CUP, "CUP")}
          icon={Wallet}
          tone="default"
          trend={month.revenueGrowth.CUP}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {month.salesCount} ventas · {formatMoney(month.revenue.USD, "USD")}
            </p>
          }
        />
        <StatCard
          label="Ganancia neta"
          value={formatMoney(month.net.CUP, "CUP")}
          icon={Banknote}
          tone={month.net.CUP >= 0 ? "success" : "danger"}
          trend={month.profitGrowth.CUP}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              Ventas − costos − gastos · {formatMoney(month.net.USD, "USD")}
            </p>
          }
        />
        <StatCard
          label="Por cobrar"
          value={formatMoney(totals.receivables.CUP, "CUP")}
          icon={HandCoins}
          tone={totals.receivables.CUP > 0 || totals.receivables.USD > 0 ? "warning" : "default"}
          hint={`${counts.debtors} cliente${counts.debtors === 1 ? "" : "s"} con deuda`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              Fiados · {formatMoney(totals.receivables.USD, "USD")}
            </p>
          }
        />
        <StatCard
          label="Gastos del mes"
          value={formatMoney(month.expenses.CUP, "CUP")}
          icon={ReceiptText}
          tone="danger"
          hint="Alquiler, servicios y más"
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {formatMoney(month.expenses.USD, "USD")}
            </p>
          }
        />
      </div>

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Ganancia real de hoy"
          value={formatMoney(today.realNet.CUP, "CUP")}
          icon={CircleDollarSign}
          tone={today.realNet.CUP >= 0 ? "success" : "danger"}
          hint={`${formatMoney(today.realNet.USD, "USD")} después de todo`}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              Descuenta costo, pérdidas, gastos, nómina e impuestos.
            </p>
          }
        />
        <StatCard
          label="Stock en el IPV"
          value={`${ipv.units} uds`}
          icon={Warehouse}
          tone={ipv.lowStock > 0 ? "warning" : "info"}
          hint={formatMoney(ipv.value.CUP, "CUP")}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {formatMoney(ipv.value.USD, "USD")} ·{" "}
              {ipv.lowStock > 0
                ? `${ipv.lowStock} referencias bajas`
                : "Piso de venta abastecido"}
            </p>
          }
        />
        <StatCard
          label="Equipo en turno"
          value={String(workforce.onShift)}
          icon={UsersRound}
          tone={workforce.onShift > 0 ? "success" : "default"}
          hint={`${workforce.active} activos de ${workforce.total}`}
          footer={
            <p className="truncate text-[0.7rem] text-muted-foreground">
              {workforce.todayShifts.length > 0
                ? workforce.todayShifts
                    .slice(0, 2)
                    .map((shift) => `${shift.employeeName} ${formatTime(shift.startAt)}`)
                    .join(" · ")
                : "Sin turnos para hoy"}
            </p>
          }
        />
        <StatCard
          label="Impuestos pendientes"
          value={formatMoney(taxes.pending.CUP, "CUP")}
          icon={BadgePercent}
          tone={taxes.pending.CUP > 0 || taxes.pending.USD > 0 ? "warning" : "success"}
          hint={formatMoney(taxes.pending.USD, "USD")}
          footer={
            <p className="text-[0.7rem] text-muted-foreground">
              {taxes.next[0]
                ? `${taxes.next[0].name} vence ${formatDate(taxes.next[0].dueDate)}`
                : "Todo al día"}
            </p>
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Flujo del negocio</CardTitle>
              <CardDescription>Ingresos, ganancia neta y gastos de los últimos 6 meses.</CardDescription>
            </div>
            <Badge variant="outline" className="mt-0.5 hidden sm:inline-flex">
              6 meses
            </Badge>
          </CardHeader>
          <CardContent>
            <TrendChart data={trends} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Alertas</CardTitle>
              <CardDescription>Lo que necesita tu atención.</CardDescription>
            </div>
            <Badge
              variant="outline"
              className={
                alerts > 0
                  ? "border-transparent bg-amber-500/12 text-amber-700 dark:text-amber-300"
                  : "border-transparent bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
              }
            >
              {alerts > 0 ? `${alerts} avisos` : "Todo en orden"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {alerts === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl bg-muted/40 px-4 py-8 text-center">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600">
                  <CircleCheck className="size-5" />
                </span>
                <p className="mt-2 text-sm font-semibold">Inventario saludable</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sin stock bajo ni vencimientos próximos.
                </p>
              </div>
            ) : (
              <>
                {lowStock.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <PackageOpen className="size-3.5 text-amber-500" />
                        Stock bajo
                      </p>
                      <Link href="/almacenes" className="text-[0.68rem] font-medium text-primary hover:underline">
                        Ver todo
                      </Link>
                    </div>
                    <div className="space-y-1">
                      {lowStock.slice(0, 4).map((product) => (
                        <div
                          key={product.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-2.5 py-2"
                        >
                          <span className="truncate text-xs font-medium">{product.name}</span>
                          <ToneBadge
                            tone={product.quantity === 0 ? "danger" : "warning"}
                            className="shrink-0"
                          >
                            {product.quantity} {product.unit ?? "uds"}
                          </ToneBadge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {expiring.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <CalendarClock className="size-3.5 text-sky-500" />
                        Vencimientos
                      </p>
                      <Link href="/vencimientos" className="text-[0.68rem] font-medium text-primary hover:underline">
                        Ver todo
                      </Link>
                    </div>
                    <div className="space-y-1">
                      {expiring.slice(0, 3).map((product) => {
                        const days = daysUntil(product.expirationDate!);
                        return (
                          <div
                            key={product.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-2.5 py-2"
                          >
                            <span className="truncate text-xs font-medium">{product.name}</span>
                            <ToneBadge
                              tone={days <= 7 ? "danger" : "warning"}
                              className="shrink-0"
                            >
                              {days < 0 ? `Venció ${Math.abs(days)}d` : days === 0 ? "Hoy" : `${days}d`}
                            </ToneBadge>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Últimas ventas</CardTitle>
              <CardDescription>Movimientos recientes del mostrador.</CardDescription>
            </div>
            <SectionLink href="/ventas">Ver todas</SectionLink>
          </CardHeader>
          <CardContent>
            {recentSales.length === 0 ? (
              <EmptyState text="Aún no hay ventas. Abre el punto de venta para registrar la primera." />
            ) : (
              <div className="divide-y divide-border/50">
                {recentSales.map((sale) => {
                  const total = movementTotal(sale);
                  const profit = total - movementCost(sale);
                  return (
                    <div
                      key={sale.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary">
                          <Wallet className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {sale.customer?.name ?? "Venta de mostrador"}
                          </p>
                          <p className="text-[0.68rem] text-muted-foreground">
                            {formatDate(sale.date)} · {sale.items.length} artículo
                            {sale.items.length === 1 ? "" : "s"} ·{" "}
                            {sale.items.map((item) => item.product.name).join(", ")}
                          </p>
                          <ToneBadge tone={paymentTone(sale.paymentMethod)} className="mt-1.5">
                            {PAYMENT_METHOD_LABELS[sale.paymentMethod as PaymentMethod] ??
                              sale.paymentMethod}
                          </ToneBadge>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums">
                          {formatMoney(total, sale.currency)}
                        </p>
                        <p
                          className={`text-[0.7rem] font-medium tabular-nums ${
                            profit >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {profit >= 0 ? "+" : ""}
                          {formatMoney(profit, sale.currency)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Cuentas por cobrar</CardTitle>
              <CardDescription>Fiados pendientes de tus clientes.</CardDescription>
            </div>
            <SectionLink href="/clientes">Cobrar</SectionLink>
          </CardHeader>
          <CardContent>
            {debtorsList.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl bg-muted/40 px-4 py-8 text-center">
                <HandCoins className="size-5 text-muted-foreground/60" />
                <p className="mt-2 text-sm font-semibold">Nadie te debe</p>
                <p className="mt-1 text-xs text-muted-foreground">La cartera está limpia.</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {debtorsList.map((debtor) => (
                  <Link
                    href="/clientes"
                    key={debtor.id}
                    className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-muted/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">{debtor.name}</span>
                      <span className="block text-[0.65rem] text-muted-foreground">
                        {debtor.phone ?? "Sin teléfono"}
                      </span>
                    </span>
                    <span className="text-right">
                      {debtor.balance.CUP > 0 && (
                        <span className="block text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                          {formatMoney(debtor.balance.CUP, "CUP")}
                        </span>
                      )}
                      {debtor.balance.USD > 0 && (
                        <span className="block text-[0.65rem] text-muted-foreground tabular-nums">
                          {formatMoney(debtor.balance.USD, "USD")}
                        </span>
                      )}
                    </span>
                  </Link>
                ))}
                <div className="mt-2 flex items-center justify-between rounded-xl bg-amber-500/10 px-3 py-2.5 text-xs">
                  <span className="font-medium text-amber-800 dark:text-amber-200">Total pendiente</span>
                  <span className="font-semibold tabular-nums">
                    {formatMoney(totals.receivables.CUP, "CUP")}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Caja</CardTitle>
              <CardDescription>Efectivo del turno actual.</CardDescription>
            </div>
            <SectionLink href="/caja">Gestionar</SectionLink>
          </CardHeader>
          <CardContent>
            {cash ? (
              <div className="space-y-2 text-xs">
                {[
                  ["Fondo inicial", cash.summary.opening.CUP],
                  ["Ventas en efectivo", cash.summary.salesCash.CUP],
                  ["Cobros de fiados", cash.summary.collectionsCash.CUP],
                  ["Compras en efectivo", -cash.summary.purchasesCash.CUP],
                  ["Gastos en efectivo", -cash.summary.expensesCash.CUP],
                ].map(([label, value]) => (
                  <div key={String(label)} className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium tabular-nums">
                      {formatMoney(Number(value), "CUP")}
                    </span>
                  </div>
                ))}
                <div className="mt-1 flex items-center justify-between border-t border-border/60 pt-2.5">
                  <span className="font-semibold">Esperado en caja</span>
                  <span className="font-heading text-base font-bold text-primary tabular-nums">
                    {formatMoney(cash.summary.expected.CUP, "CUP")}
                  </span>
                </div>
                <p className="text-right text-[0.65rem] text-muted-foreground">
                  {formatMoney(cash.summary.expected.USD, "USD")}
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl bg-muted/40 px-4 py-7 text-center">
                <Landmark className="size-5 text-muted-foreground/60" />
                <p className="mt-2 text-sm font-semibold">Caja cerrada</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Abre la caja para empezar a controlar el efectivo.
                </p>
                <Button asChild size="sm" className="mt-3">
                  <Link href="/caja">Abrir caja</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Productos estrella</CardTitle>
            <CardDescription>Lo más vendido este mes.</CardDescription>
          </CardHeader>
          <CardContent>
            {topProducts.length === 0 ? (
              <EmptyState text="Las ventas del mes aparecerán aquí." />
            ) : (
              <div className="space-y-3">
                {topProducts.slice(0, 4).map((product, index) => {
                  const max = Math.max(...topProducts.map((item) => item.quantity), 1);
                  return (
                    <div key={`${product.currency}-${product.name}`}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-lg bg-muted text-[0.6rem] font-bold text-muted-foreground">
                            {index + 1}
                          </span>
                          <span className="truncate font-medium">{product.name}</span>
                        </span>
                        <span className="shrink-0 text-muted-foreground">
                          {product.quantity} {product.unit ?? "uds"}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-[linear-gradient(90deg,var(--primary),color-mix(in_oklch,var(--chart-2)_65%,var(--primary)))]"
                          style={{ width: `${Math.max(8, (product.quantity / max) * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-right text-[0.62rem] text-muted-foreground tabular-nums">
                        {formatMoney(product.revenue, product.currency)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="md:col-span-2 xl:col-span-1">
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Vencimientos</CardTitle>
              <CardDescription>Próximos 30 días.</CardDescription>
            </div>
            <SectionLink href="/vencimientos">Ver</SectionLink>
          </CardHeader>
          <CardContent>
            {expiring.length === 0 ? (
              <EmptyState text="Ningún producto está por vencer. Excelente." />
            ) : (
              <div className="space-y-1.5">
                {expiring.slice(0, 4).map((product) => {
                  const days = daysUntil(product.expirationDate!);
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-2.5 py-2"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium">{product.name}</span>
                        <span className="block text-[0.62rem] text-muted-foreground">
                          {formatDate(product.expirationDate!)} · {product.quantity} {product.unit ?? "uds"}
                        </span>
                      </span>
                      <ToneBadge tone={days <= 7 ? "danger" : "warning"} className="shrink-0">
                        {days < 0 ? `Venció` : days === 0 ? "Hoy" : `${days} días`}
                      </ToneBadge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Equipo y turnos</CardTitle>
              <CardDescription>Quién trabaja hoy y a qué hora.</CardDescription>
            </div>
            <SectionLink href="/empleados">Gestionar</SectionLink>
          </CardHeader>
          <CardContent>
            {workforce.todayShifts.length === 0 ? (
              <EmptyState text="Sin turnos programados para hoy." />
            ) : (
              <div className="space-y-1.5">
                {workforce.todayShifts.slice(0, 5).map((shift) => (
                  <div
                    key={shift.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-3 py-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <UsersRound className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate text-xs font-medium">
                        {shift.employeeName}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-[0.65rem] text-muted-foreground tabular-nums">
                      {formatTime(shift.startAt)}–{formatTime(shift.endAt)}
                      <ToneBadge
                        tone={
                          shift.status === "ACTIVE"
                            ? "success"
                            : shift.status === "ABSENT"
                              ? "danger"
                              : "default"
                        }
                      >
                        {shift.status === "ACTIVE"
                          ? "En turno"
                          : shift.status === "ABSENT"
                            ? "Ausente"
                            : shift.status === "COMPLETED"
                              ? "Completado"
                              : "Programado"}
                      </ToneBadge>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Impuestos por pagar</CardTitle>
              <CardDescription>
                Provisión diaria: {formatMoney(taxes.dailyProvision.CUP, "CUP")}
              </CardDescription>
            </div>
            <SectionLink href="/impuestos">Ver todos</SectionLink>
          </CardHeader>
          <CardContent>
            {taxes.next.length === 0 ? (
              <EmptyState text="No tienes impuestos pendientes." />
            ) : (
              <div className="space-y-1.5">
                {taxes.next.slice(0, 4).map((tax) => {
                  const days = daysUntil(tax.dueDate);
                  return (
                    <div
                      key={tax.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-3 py-2"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <BadgePercent className="size-3.5 shrink-0 text-primary" />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium">
                            {tax.name}
                          </span>
                          <span className="block text-[0.6rem] text-muted-foreground">
                            {formatDate(tax.dueDate)}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="text-xs font-semibold tabular-nums">
                          {formatMoney(tax.amount, tax.currency)}
                        </span>
                        <ToneBadge tone={days < 0 ? "danger" : days <= 7 ? "warning" : "info"}>
                          {days < 0 ? "Vencido" : days === 0 ? "Hoy" : `${days}d`}
                        </ToneBadge>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card/50 px-4 py-3 text-xs text-muted-foreground shadow-[var(--shadow-soft-sm)]">
        <span className="flex items-center gap-2">
          <Boxes className="size-4" />
          {counts.products} productos · {counts.lowStock} con stock bajo ·{" "}
          {counts.expiring} por vencer
        </span>
        <Link href="/reportes" className="flex items-center gap-1 font-semibold text-primary hover:underline">
          Ver reportes completos
          <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
