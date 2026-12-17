import Link from "next/link";
import { Suspense } from "react";
import {
  Banknote,
  Boxes,
  PackagePlus,
  Receipt,
  ShoppingCart,
  Truck,
  Wallet,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { movementTotal } from "@/lib/finance";
import { formatMoney, todayInputValue } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ToneBadge } from "@/components/tone-badge";
import { MovementForm } from "@/components/MovementForm";
import { Button } from "@/components/ui/button";
import { PurchasesHistory, type PurchaseRow } from "./PurchasesHistory";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

async function getData() {
  await connection();
    const [movements, products, suppliers, warehouses, employees] = await Promise.all([
      prisma.movement.findMany({
        where: { type: "PURCHASE" },
        include: {
          items: { include: { product: true } },
          supplier: true,
          warehouse: true,
          employee: { select: { name: true } },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      }),
      prisma.product.findMany({
        orderBy: { name: "asc" },
        include: { stockLevels: true },
      }),
      prisma.supplier.findMany({ orderBy: { name: "asc" } }),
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
    return { movements, products, suppliers, warehouses, employees };
  }

async function PurchasesContent() {
  let data;
  try {
    data = await getData();
  } catch {
    return (
      <EmptyState
        title="No se pudieron cargar las compras"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }
  const { movements, products, suppliers, warehouses, employees } = data;
  const today = todayInputValue();
  const purchaseRows: PurchaseRow[] = movements.map((movement) => ({
    id: movement.id,
    date: movement.date.toISOString(),
    currency: movement.currency,
    paymentMethod: movement.paymentMethod,
    notes: movement.notes,
    supplierName: movement.supplier?.name ?? null,
    warehouseName: movement.warehouse?.name ?? null,
    employeeName: movement.employee?.name ?? null,
    total: movementTotal(movement),
    attachment: movement.attachment,
    attachmentName: movement.attachmentName,
    items: movement.items.map((item) => ({
      id: item.id,
      productName: item.product.name,
      quantity: item.quantity,
      unit: item.product.unit,
    })),
  }));

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const totals: Record<string, number> = { CUP: 0, USD: 0 };
  const monthTotals: Record<string, number> = { CUP: 0, USD: 0 };
  for (const movement of movements) {
    const total = movementTotal(movement);
    totals[movement.currency] = (totals[movement.currency] ?? 0) + total;
    if (movement.date >= startOfMonth) {
      monthTotals[movement.currency] =
        (monthTotals[movement.currency] ?? 0) + total;
    }
  }
  const cashMonth = movements
    .filter(
      (movement) =>
        movement.date >= startOfMonth &&
        movement.paymentMethod === "CASH" &&
        movement.currency === "CUP"
    )
    .reduce((acc, movement) => acc + movementTotal(movement), 0);
  const unitsMonth = movements
    .filter((movement) => movement.date >= startOfMonth)
    .reduce(
      (acc, movement) =>
        acc + movement.items.reduce((sum, item) => sum + item.quantity, 0),
      0
    );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Compras del mes"
          value={formatMoney(monthTotals.CUP, "CUP")}
          icon={ShoppingCart}
          hint={formatMoney(monthTotals.USD, "USD")}
        />
        <StatCard
          label="Unidades compradas"
          value={String(unitsMonth)}
          icon={Boxes}
          tone="info"
          hint="Mercancía que entró al almacén"
        />
        <StatCard
          label="Pagado en efectivo (CUP)"
          value={formatMoney(cashMonth, "CUP")}
          icon={Banknote}
          tone="warning"
          hint="Compras del mes en efectivo"
        />
        <StatCard
          label="Proveedores"
          value={String(suppliers.length)}
          icon={Truck}
          hint={`${movements.length} compras registradas`}
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card className="xl:order-2 xl:sticky xl:top-20 xl:h-[calc(100dvh_-_6.5rem)] xl:overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackagePlus className="size-4 text-primary" />
              Registrar compra
            </CardTitle>
            <CardDescription>
              La mercancía entra al inventario al guardar.
            </CardDescription>
          </CardHeader>
          <CardContent className="xl:flex xl:min-h-0 xl:flex-1 xl:flex-col">
            {products.length === 0 ? (
              <EmptyState
                title="Sin productos"
                text="Primero crea productos en el catálogo."
                action={
                  <Button asChild size="sm">
                    <Link href="/almacenes">Ir a almacenes</Link>
                  </Button>
                }
              />
            ) : (
              <MovementForm
                type="PURCHASE"
                products={products}
                suppliers={suppliers}
                warehouses={warehouses}
                employees={employees}
                today={today}
              />
            )}
          </CardContent>
        </Card>

        <Card className="xl:order-1">
          <CardHeader className="flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Historial de compras</CardTitle>
              <CardDescription>
                {movements.length} entradas · {formatMoney(totals.CUP, "CUP")} en
                total
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/proveedores">
                <Truck />
                Proveedores
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {purchaseRows.length === 0 ? (
              <EmptyState
                icon={<ShoppingCart className="size-5" />}
                title="A?n no hay compras"
                text="Registra tu primera entrada de mercanc?a con el formulario."
              />
            ) : (
              <PurchasesHistory purchases={purchaseRows} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function PurchasesPage() {
  return (
    <AppShell>
      <PageHeader
        icon={ShoppingCart}
        eyebrow="Operaciones"
        title="Compras"
        subtitle="Registra la entrada de mercancía, controla tu inversión y asóciala a cada proveedor."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ExportButtons report="compras" />
            <Button asChild variant="outline">
              <Link href="/proveedores">
                <Truck />
                Proveedores
              </Link>
            </Button>
          </div>
        }
      />
      <Suspense fallback={<LoadingState rows={3} />}>
        <PurchasesContent />
      </Suspense>
    </AppShell>
  );
}
