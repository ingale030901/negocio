import { Suspense } from "react";
import { connection } from "next/server";
import {
  Activity,
  Coins,
  Database,
  Landmark,
  ShieldCheck,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { getRecentDailySummaries } from "@/lib/daily-summary";
import { formatDate, formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminClient } from "./AdminClient";

async function getAdminData() {
  try {
    await connection();
    const admin = await requireAdmin();
    const account = admin.accountId
      ? await prisma.account.findUnique({ where: { id: admin.accountId } })
      : await prisma.account.findFirst({ orderBy: { createdAt: "asc" } });
    const accountId = account?.id ?? admin.accountId ?? null;
    const [users, counts, summaries] = await Promise.all([
      prisma.user.findMany({
        where: accountId ? { accountId } : {},
        include: {
          account: { select: { name: true } },
          _count: { select: { sessions: true } },
        },
        orderBy: [{ role: "asc" }, { name: "asc" }],
      }),
      Promise.all([
        prisma.product.count(),
        prisma.movement.count({ where: { type: "SALE" } }),
        prisma.movement.count(),
        prisma.stockMovement.count(),
        prisma.customer.count(),
        prisma.employee.count(),
        prisma.cashSession.count({ where: { closedAt: { not: null } } }),
      ]),
      getRecentDailySummaries(6),
    ]);

    const [
      products,
      sales,
      movements,
      stockMovements,
      customers,
      employees,
      closedSessions,
    ] = counts;
    const activeUsers = users.filter((user) => user.active).length;

    return {
      adminId: admin.id,
      account: account
        ? {
            id: account.id,
            name: account.name,
            slug: account.slug,
            usdToCupRate: Number(account.usdToCupRate),
            phone: account.phone,
            address: account.address,
          }
        : null,
      users: users.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        active: user.active,
        accountName: user.account?.name ?? null,
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
        sessions: user._count.sessions,
      })),
      metrics: {
        products,
        sales,
        movements,
        stockMovements,
        customers,
        employees,
        closedSessions,
        activeUsers,
        totalUsers: users.length,
      },
      summaries,
    };
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    return null;
  }
}

async function AdminContent() {
  const data = await getAdminData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudo cargar la administración"
        text="Revisa la conexión con la base de datos y vuelve a intentarlo."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Usuarios activos"
          value={`${data.metrics.activeUsers} / ${data.metrics.totalUsers}`}
          icon={Users}
          tone="success"
          hint="Cuentas con acceso al sistema"
        />
        <StatCard
          label="Tasa de toque"
          value={`${data.account?.usdToCupRate ?? 320} CUP`}
          icon={Coins}
          tone="info"
          hint="Por cada 1 USD en pagos doble moneda"
        />
        <StatCard
          label="Ventas registradas"
          value={String(data.metrics.sales)}
          icon={Landmark}
          hint={`${data.metrics.closedSessions} cierres de caja`}
        />
        <StatCard
          label="Actividad del sistema"
          value={String(data.metrics.movements)}
          icon={Activity}
          hint={`${data.metrics.stockMovements} movimientos de stock · ${data.metrics.products} productos`}
        />
      </div>

      <AdminClient
        currentUserId={data.adminId}
        account={data.account}
        users={data.users}
      />

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>Resumen diario de operaciones</CardTitle>
            <CardDescription>
              Últimos cierres y totales consolidados por día (hora Cuba).
            </CardDescription>
          </div>
          <Database className="mt-1 size-4 text-primary" />
        </CardHeader>
        <CardContent>
          {data.summaries.length === 0 ? (
            <p className="rounded-2xl bg-muted/35 px-4 py-6 text-center text-xs text-muted-foreground">
              Aún no hay resúmenes diarios. Se generan al registrar ventas,
              gastos o cerrar la caja.
            </p>
          ) : (
            <div className="space-y-2">
              {data.summaries.map((summary) => {
                const balanced =
                  Math.abs(summary.differenceCUP) < 0.01 &&
                  Math.abs(summary.differenceUSD) < 0.01;
                return (
                  <div
                    key={summary.date}
                    className="rounded-2xl bg-muted/30 px-3 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {formatDate(`${summary.date}T12:00:00.000Z`)}
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-[0.65rem] text-muted-foreground">
                        <span>{summary.salesCount} ventas</span>
                        <span>·</span>
                        <span>{summary.expensesCount} gastos</span>
                        <span>·</span>
                        <span>{summary.sessionsClosed} cierres</span>
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[0.68rem] sm:grid-cols-4">
                      <span>
                        Ventas:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.salesTotalCUP, "CUP")}
                        </b>
                      </span>
                      <span>
                        USD:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.salesTotalUSD, "USD")}
                        </b>
                      </span>
                      <span>
                        Gastos:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.expensesTotalCUP, "CUP")}
                        </b>
                      </span>
                      <span
                        className={
                          balanced
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-amber-700 dark:text-amber-300"
                        }
                      >
                        Diferencia:{" "}
                        <b className="tabular-nums">
                          {formatMoney(summary.differenceCUP, "CUP")} ·{" "}
                          {formatMoney(summary.differenceUSD, "USD")}
                        </b>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminPage() {
  return (
    <AppShell>
      <PageHeader
        icon={ShieldCheck}
        eyebrow="Administración"
        title="Panel del propietario"
        subtitle="Gestiona usuarios, roles, la tasa de cambio y supervisa la actividad del sistema."
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <AdminContent />
      </Suspense>
    </AppShell>
  );
}
