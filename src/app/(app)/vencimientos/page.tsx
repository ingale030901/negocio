import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  CalendarClock,
  CircleAlert,
  Clock3,
  PackageCheck,
  TriangleAlert,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { formatDate, formatMoney, daysUntil } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ToneBadge } from "@/components/tone-badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

async function ExpirationsContent() {
  let products;
  try {
    await connection();
    products = await prisma.product.findMany({
      where: { expirationDate: { not: null } },
      include: { category: true },
      orderBy: { expirationDate: "asc" },
    });
  } catch {
    return (
      <EmptyState
        title="No se pudieron cargar los vencimientos"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const expired = products.filter((product) => daysUntil(product.expirationDate!) < 0);
  const critical = products.filter((product) => {
    const days = daysUntil(product.expirationDate!);
    return days >= 0 && days <= 7;
  });
  const soon = products.filter((product) => {
    const days = daysUntil(product.expirationDate!);
    return days > 7 && days <= 30;
  });
  const later = products.filter((product) => daysUntil(product.expirationDate!) > 30);

  const atRiskValue = [...expired, ...critical].reduce(
    (acc, product) => {
      if (product.currency === "CUP" || product.currency === "USD") {
        acc[product.currency] += product.quantity * Number(product.costPrice);
      }
      return acc;
    },
    { CUP: 0, USD: 0 }
  );

  const groups = [
    {
      key: "expired",
      title: "Vencidos",
      description: "Retíralos del inventario y registra la pérdida.",
      tone: "danger" as const,
      icon: TriangleAlert,
      products: expired,
    },
    {
      key: "critical",
      title: "Vencen esta semana",
      description: "Prioriza su venta o promoción.",
      tone: "danger" as const,
      icon: CircleAlert,
      products: critical,
    },
    {
      key: "soon",
      title: "Vencen en 30 días",
      description: "Organiza la rotación para no perderlos.",
      tone: "warning" as const,
      icon: Clock3,
      products: soon,
    },
    {
      key: "later",
      title: "Más adelante",
      description: "Sin riesgo inmediato.",
      tone: "success" as const,
      icon: PackageCheck,
      products: later,
    },
  ].filter((group) => group.products.length > 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Vencidos"
          value={String(expired.length)}
          icon={TriangleAlert}
          tone={expired.length > 0 ? "danger" : "success"}
          hint="Requieren acción inmediata"
        />
        <StatCard
          label="Vencen en 7 días"
          value={String(critical.length)}
          icon={CircleAlert}
          tone={critical.length > 0 ? "danger" : "default"}
          hint="Última oportunidad"
        />
        <StatCard
          label="Vencen en 30 días"
          value={String(soon.length)}
          icon={CalendarClock}
          tone={soon.length > 0 ? "warning" : "default"}
          hint="Planifica su rotación"
        />
        <StatCard
          label="Valor en riesgo (CUP)"
          value={formatMoney(atRiskValue.CUP, "CUP")}
          icon={Clock3}
          tone={atRiskValue.CUP > 0 ? "warning" : "success"}
          hint={`${formatMoney(atRiskValue.USD, "USD")} en USD`}
        />
      </div>

      {products.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="size-5" />}
          title="Sin fechas de vencimiento"
          text="Agrega una fecha al editar tus productos para controlar su caducidad."
          action={
            <Button asChild size="sm">
              <Link href="/almacenes">Ir a productos</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <div
              key={group.key}
              className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft-sm)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "flex size-9 items-center justify-center rounded-xl",
                      group.tone === "danger"
                        ? "bg-destructive/10 text-destructive"
                        : group.tone === "warning"
                          ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                          : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    <group.icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{group.title}</p>
                    <p className="text-[0.68rem] text-muted-foreground">
                      {group.description}
                    </p>
                  </div>
                </div>
                <ToneBadge tone={group.tone}>
                  {group.products.length} producto
                  {group.products.length === 1 ? "" : "s"}
                </ToneBadge>
              </div>
              <div className="divide-y divide-border/40">
                {group.products.map((product) => {
                  const days = daysUntil(product.expirationDate!);
                  return (
                    <div
                      key={product.id}
                      className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/25"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground">
                        <CalendarClock className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">
                          {product.name}
                        </p>
                        <p className="text-[0.62rem] text-muted-foreground">
                          {product.category?.name ?? "Sin categoría"} · vence{" "}
                          {formatDate(product.expirationDate!)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <ToneBadge
                          tone={
                            product.quantity === 0
                              ? "default"
                              : product.quantity <= product.minStock
                                ? "warning"
                                : "success"
                          }
                        >
                          {product.quantity} {product.unit ?? "uds"}
                        </ToneBadge>
                        <ToneBadge tone={group.tone}>
                          {days < 0
                            ? `Hace ${Math.abs(days)} días`
                            : days === 0
                              ? "Vence hoy"
                              : `En ${days} días`}
                        </ToneBadge>
                        <span className="w-24 text-right text-xs font-medium text-muted-foreground tabular-nums">
                          {formatMoney(
                            product.quantity * Number(product.costPrice),
                            product.currency
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card/60 px-4 py-3 text-xs text-muted-foreground shadow-[var(--shadow-soft-sm)]">
            <span>
              Revisa el vencimiento al recibir mercancía y al vender.
            </span>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/perdidas">
                  <TriangleAlert />
                  Registrar pérdida
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/almacenes">
                  Ver productos
                  <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ExpirationsPage() {
  return (
    <AppShell>
      <PageHeader
        icon={CalendarClock}
        eyebrow="Inventario"
        title="Vencimientos"
        subtitle="Anticípate a la caducidad: vende primero lo que está por vencer y evita pérdidas."
        action={<ExportButtons report="vencimientos" />}
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <ExpirationsContent />
      </Suspense>
    </AppShell>
  );
}
