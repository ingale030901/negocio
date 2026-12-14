import { Suspense } from "react";
import {
  CircleAlert,
  PackageMinus,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { movementTotal } from "@/lib/finance";
import { formatDate, formatMoney, todayInputValue } from "@/lib/format";
import { LOSS_REASONS } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ToneBadge } from "@/components/tone-badge";
import { MovementForm } from "@/components/MovementForm";
import { DeleteButton } from "@/components/forms";
import { deleteMovement } from "@/lib/actions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function reasonOf(notes: string | null) {
  if (!notes) return "Otro";
  const first = notes.split(" · ")[0];
  return (LOSS_REASONS as readonly string[]).includes(first) ? first : "Otro";
}

async function getData() {
  await connection();
  const [movements, products, warehouses, employees] = await Promise.all([
    prisma.movement.findMany({
      where: { type: "LOSS" },
      include: {
        items: { include: { product: true } },
        warehouse: true,
        employee: { select: { name: true } },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.product.findMany({
      orderBy: { name: "asc" },
      include: { stockLevels: true },
    }),
    prisma.warehouse.findMany({
      where: { active: true },
      orderBy: [{ type: "asc" }, { name: "asc" }],
      select: { id: true, name: true, type: true },
    }),
    prisma.employee.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return { movements, products, warehouses, employees };
}

async function LossesContent() {
  let data;
  try {
    data = await getData();
  } catch {
    return (
      <EmptyState
        title="No se pudieron cargar las pérdidas"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }
  const { movements, products, warehouses, employees } = data;
  const today = todayInputValue();

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const totals: Record<string, number> = { CUP: 0, USD: 0 };
  const monthTotals: Record<string, number> = { CUP: 0, USD: 0 };
  let unitsMonth = 0;
  const byReason = new Map<string, number>();

  for (const movement of movements) {
    const total = movementTotal(movement);
    totals[movement.currency] = (totals[movement.currency] ?? 0) + total;
    if (movement.date >= startOfMonth) {
      monthTotals[movement.currency] =
        (monthTotals[movement.currency] ?? 0) + total;
      unitsMonth += movement.items.reduce(
        (acc, item) => acc + item.quantity,
        0
      );
      const reason = reasonOf(movement.notes);
      byReason.set(reason, (byReason.get(reason) ?? 0) + total);
    }
  }

  const topReason = [...byReason.entries()].sort((a, b) => b[1] - a[1])[0];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Pérdidas del mes (CUP)"
          value={formatMoney(monthTotals.CUP, "CUP")}
          icon={TriangleAlert}
          tone="danger"
          hint={`${formatMoney(monthTotals.USD, "USD")} en USD`}
        />
        <StatCard
          label="Unidades perdidas"
          value={String(unitsMonth)}
          icon={PackageMinus}
          tone="warning"
          hint="Mermas, roturas y vencidos"
        />
        <StatCard
          label="Registros del mes"
          value={String(
            movements.filter((movement) => movement.date >= startOfMonth).length
          )}
          icon={CircleAlert}
          hint={`${movements.length} en total`}
        />
        <StatCard
          label="Motivo principal"
          value={topReason ? topReason[0] : "—"}
          icon={ShieldAlert}
          tone="info"
          hint={
            topReason
              ? `${formatMoney(topReason[1], "CUP")} en el mes`
              : "Sin pérdidas registradas"
          }
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card className="xl:order-2 xl:sticky xl:top-20 xl:h-[calc(100dvh_-_6.5rem)] xl:overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TriangleAlert className="size-4 text-destructive" />
              Registrar pérdida
            </CardTitle>
            <CardDescription>
              El stock se descuenta automáticamente al guardar.
            </CardDescription>
          </CardHeader>
          <CardContent className="xl:flex xl:min-h-0 xl:flex-1 xl:flex-col">
            {products.length === 0 ? (
              <EmptyState
                title="Sin productos"
                text="Primero crea productos en el catálogo."
              />
            ) : (
              <MovementForm
                type="LOSS"
                products={products}
                warehouses={warehouses}
                employees={employees}
                today={today}
              />
            )}
          </CardContent>
        </Card>

        <Card className="xl:order-1">
          <CardHeader>
            <CardTitle>Historial de pérdidas</CardTitle>
            <CardDescription>
              {movements.length} registros · {formatMoney(totals.CUP, "CUP")} en
              total
            </CardDescription>
          </CardHeader>
          <CardContent>
            {movements.length === 0 ? (
              <EmptyState
                icon={<ShieldAlert className="size-5" />}
                title="Sin pérdidas registradas"
                text="No has dado de baja mercancía. ¡Buen control!"
              />
            ) : (
              <div className="space-y-2">
                {movements.map((movement) => {
                  const total = movementTotal(movement);
                  const reason = reasonOf(movement.notes);
                  return (
                    <div
                      key={movement.id}
                      className="rounded-2xl bg-muted/30 p-3.5 transition-colors hover:bg-muted/45"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold">{reason}</p>
                            <ToneBadge tone="danger">{movement.currency}</ToneBadge>
                          </div>
                          <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                            {formatDate(movement.date)}
                            {movement.warehouse ? ` · ${movement.warehouse.name}` : ""}
                            {movement.employee ? ` · ${movement.employee.name}` : ""}
                            {movement.notes?.includes(" · ")
                              ? ` · ${movement.notes.split(" · ").slice(1).join(" · ")}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-heading text-base font-bold text-destructive tabular-nums">
                            −{formatMoney(total, movement.currency)}
                          </span>
                          <DeleteButton
                            action={deleteMovement}
                            id={movement.id}
                            iconOnly
                            confirmText="¿Eliminar este registro? El stock se revertirá."
                          />
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {movement.items.map((item) => (
                          <span
                            key={item.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-[0.65rem] font-medium text-muted-foreground shadow-[var(--shadow-soft-sm)]"
                          >
                            {item.product.name}
                            <span className="font-semibold text-foreground">
                              ×{item.quantity}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function LossesPage() {
  return (
    <AppShell>
      <PageHeader
        icon={TriangleAlert}
        eyebrow="Inventario"
        title="Pérdidas y mermas"
        subtitle="Controla vencidos, roturas, daños y consumos propios para conocer tu ganancia real."
      />
      <Suspense fallback={<LoadingState rows={3} />}>
        <LossesContent />
      </Suspense>
    </AppShell>
  );
}
