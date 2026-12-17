import { Suspense } from "react";
import {
  ArrowLeftRight,
  Boxes,
  TriangleAlert,
  Wallet,
  Warehouse,
} from "lucide-react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureInventorySetup } from "@/lib/inventory";
import { getWarehouseDetailData } from "@/lib/warehouse-detail";
import { formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ExportButtons } from "@/components/export-buttons";
import { NewWarehouseButton } from "./warehouse-dialog";
import { WarehousesOverviewClient } from "./WarehousesOverviewClient";

const TYPE_ORDER: Record<string, number> = {
  STORE: 0,
  WAREHOUSE: 1,
  PRODUCTION: 2,
};

async function getData() {
  await connection();
  try {
    const inventory = await ensureInventorySetup();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [warehouses, levels, products, movements30d, categories, ipvData] =
      await Promise.all([
        prisma.warehouse.findMany({ orderBy: { name: "asc" } }),
        prisma.stockLevel.findMany({
          select: { productId: true, warehouseId: true, quantity: true },
        }),
        prisma.product.findMany({
          select: {
            id: true,
            type: true,
            minStock: true,
            costPrice: true,
            currency: true,
          },
        }),
        prisma.stockMovement.count({
          where: { date: { gte: thirtyDaysAgo } },
        }),
        prisma.category.findMany({
          include: { _count: { select: { products: true } } },
          orderBy: { name: "asc" },
        }),
        getWarehouseDetailData(inventory.store.id),
      ]);

    const productById = new Map(products.map((product) => [product.id, product]));
    const totalByProduct = new Map<string, number>();
    for (const level of levels) {
      totalByProduct.set(
        level.productId,
        (totalByProduct.get(level.productId) ?? 0) + level.quantity
      );
    }

    const totals = { CUP: 0, USD: 0, units: 0 };
    const rows = warehouses
      .map((warehouse) => {
        const warehouseLevels = levels.filter(
          (level) => level.warehouseId === warehouse.id
        );
        let withStock = 0;
        let units = 0;
        let lowStock = 0;
        let valueCUP = 0;
        let valueUSD = 0;

        for (const level of warehouseLevels) {
          if (level.quantity <= 0) continue;
          const product = productById.get(level.productId);
          if (!product) continue;
          withStock += 1;
          units += level.quantity;
          if (level.quantity <= product.minStock) lowStock += 1;
          const value = level.quantity * Number(product.costPrice);
          if (product.currency === "USD") valueUSD += value;
          else valueCUP += value;
        }

        totals.CUP += valueCUP;
        totals.USD += valueUSD;
        totals.units += units;

        return {
          id: warehouse.id,
          name: warehouse.name,
          type: warehouse.type,
          address: warehouse.address,
          notes: warehouse.notes,
          active: warehouse.active,
          withStock,
          units,
          lowStock,
          valueCUP,
          valueUSD,
        };
      })
      .sort((a, b) => {
        const rank = (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9);
        return rank !== 0 ? rank : a.name.localeCompare(b.name);
      });

    let lowProducts = 0;
    let outProducts = 0;
    for (const product of products) {
      if (product.type === "SERVICE") continue;
      const total = totalByProduct.get(product.id) ?? 0;
      if (total <= 0) outProducts += 1;
      else if (total <= product.minStock) lowProducts += 1;
    }

    const locationRows = rows.filter((row) => row.id !== inventory.store.id);

    return {
      storeId: inventory.store.id,
      rows: locationRows,
      totalLocations: rows.length,
      ipv: ipvData && !ipvData.missing ? ipvData : null,
      totals,
      lowProducts,
      outProducts,
      movements30d,
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        productCount: category._count.products,
      })),
    };
  } catch (error) {
    console.error("[almacenes] getData falló:", error);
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

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Valor del inventario"
          value={formatMoney(data.totals.CUP, "CUP")}
          icon={Wallet}
          hint={`${formatMoney(data.totals.USD, "USD")} en divisas`}
        />
        <StatCard
          label="Unidades en stock"
          value={String(data.totals.units)}
          icon={Boxes}
          tone="info"
          hint={`En ${data.totalLocations} ${data.totalLocations === 1 ? "ubicación" : "ubicaciones"}`}
        />
        <StatCard
          label="Productos con stock bajo"
          value={String(data.lowProducts)}
          icon={TriangleAlert}
          tone={data.lowProducts > 0 ? "warning" : "success"}
          hint={`${data.outProducts} agotados en todos los almacenes`}
        />
        <StatCard
          label="Movimientos (30 días)"
          value={String(data.movements30d)}
          icon={ArrowLeftRight}
          hint="Entradas, salidas y transferencias"
        />
      </div>

      <WarehousesOverviewClient
        rows={data.rows}
        categories={data.categories}
        ipv={data.ipv}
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
        title="Almacenes"
        subtitle="Cada almacén tiene su propio catálogo y su stock. Gestiona el IPV desde su propia pestaña y entra en cada almacén para crear productos, registrar entradas, dar salidas o transferir mercancía."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ExportButtons report="almacenes" label="Inventario" />
            <NewWarehouseButton />
          </div>
        }
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <WarehousesContent />
      </Suspense>
    </AppShell>
  );
}
