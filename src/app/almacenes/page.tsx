import { Suspense } from "react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  Warehouse,
} from "lucide-react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureInventorySetup } from "@/lib/inventory";
import { formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { WarehousesClient } from "./WarehousesClient";

async function getData() {
  try {
    await connection();
    const inventory = await ensureInventorySetup();
    const [warehouses, levels, movements, products, employees] =
      await Promise.all([
        prisma.warehouse.findMany({
          orderBy: [{ type: "asc" }, { name: "asc" }],
        }),
        prisma.stockLevel.findMany({
          include: {
            product: { include: { category: true } },
            warehouse: true,
          },
        }),
        prisma.stockMovement.findMany({
          include: {
            product: true,
            fromWarehouse: true,
            toWarehouse: true,
            employee: { select: { name: true } },
          },
          orderBy: { date: "desc" },
          take: 150,
        }),
        prisma.product.findMany({
          orderBy: { name: "asc" },
          include: { category: true },
        }),
        prisma.employee.findMany({
          where: { status: "ACTIVE" },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        }),
      ]);

    const stocksByProduct = new Map<string, Record<string, number>>();
    for (const level of levels) {
      const current = stocksByProduct.get(level.productId) ?? {};
      current[level.warehouseId] = level.quantity;
      stocksByProduct.set(level.productId, current);
    }

    return {
      storeId: inventory.store.id,
      warehouses: warehouses.map((warehouse) => ({
        id: warehouse.id,
        name: warehouse.name,
        type: warehouse.type,
        address: warehouse.address,
        notes: warehouse.notes,
        active: warehouse.active,
      })),
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        currency: product.currency,
        costPrice: Number(product.costPrice),
        salePrice: Number(product.salePrice),
        minStock: product.minStock,
        category: product.category?.name ?? null,
        stocks: stocksByProduct.get(product.id) ?? {},
      })),
      levels: levels.map((level) => ({
        productId: level.productId,
        warehouseId: level.warehouseId,
        quantity: level.quantity,
        productName: level.product.name,
        unit: level.product.unit,
        currency: level.product.currency,
        costPrice: Number(level.product.costPrice),
        minStock: level.product.minStock,
        category: level.product.category?.name ?? null,
      })),
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        quantity: movement.quantity,
        unitCost: Number(movement.unitCost),
        notes: movement.notes,
        date: movement.date.toISOString(),
        productName: movement.product.name,
        unit: movement.product.unit,
        currency: movement.product.currency,
        fromWarehouse: movement.fromWarehouse?.name ?? null,
        toWarehouse: movement.toWarehouse?.name ?? null,
        employeeName: movement.employee?.name ?? null,
      })),
      employees,
    };
  } catch {
    return null;
  }
}

async function WarehousesContent() {
  const data = await getData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudo cargar el inventario"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const ipv = data.levels.filter((level) => level.warehouseId === data.storeId);
  const ipvUnits = ipv.reduce((acc, level) => acc + level.quantity, 0);
  const ipvValue = { CUP: 0, USD: 0 };
  for (const level of ipv) {
    if (level.currency === "CUP" || level.currency === "USD") {
      ipvValue[level.currency] += level.quantity * level.costPrice;
    }
  }

  const monthMovements = data.movements.filter(
    (movement) => new Date(movement.date) >= monthStart
  );
  const entries = monthMovements
    .filter((movement) => movement.type === "ENTRY" || movement.type === "RETURN")
    .reduce((acc, movement) => acc + movement.quantity, 0);
  const exits = monthMovements
    .filter((movement) =>
      ["EXIT", "SALE", "LOSS"].includes(movement.type)
    )
    .reduce((acc, movement) => acc + movement.quantity, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Unidades en IPV"
          value={String(ipvUnits)}
          icon={Boxes}
          tone="info"
          hint="Disponibles para vender ahora"
        />
        <StatCard
          label="Valor del IPV"
          value={formatMoney(ipvValue.CUP, "CUP")}
          icon={Warehouse}
          hint={`${formatMoney(ipvValue.USD, "USD")} en USD`}
        />
        <StatCard
          label="Entradas del mes"
          value={String(entries)}
          icon={ArrowDownToLine}
          tone="success"
          hint="Compras, devoluciones y ajustes"
        />
        <StatCard
          label="Salidas del mes"
          value={String(exits)}
          icon={ArrowUpFromLine}
          tone="warning"
          hint="Ventas, bajas y ajustes"
        />
      </div>

      <WarehousesClient
        storeId={data.storeId}
        warehouses={data.warehouses}
        products={data.products}
        levels={data.levels}
        movements={data.movements}
        employees={data.employees}
      />
    </div>
  );
}

export default function WarehousesPage() {
  return (
    <AppShell>
      <PageHeader
        icon={Warehouse}
        eyebrow="Inventario"
        title="Almacenes e IPV"
        subtitle="Tu piso de venta se arma con los productos que envías desde los almacenes. Controla cada entrada, salida y transferencia."
        action={
          <span className="hidden items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[0.7rem] font-medium text-muted-foreground shadow-[var(--shadow-soft-sm)] sm:flex">
            <ArrowLeftRight className="size-3.5 text-primary" />
            Multialmacén
          </span>
        }
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <WarehousesContent />
      </Suspense>
    </AppShell>
  );
}
