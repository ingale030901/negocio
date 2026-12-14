import Link from "next/link";
import { Suspense } from "react";
import {
  Boxes,
  CalendarClock,
  PackageOpen,
  Wallet,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { ensureInventorySetup } from "@/lib/inventory";
import { formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { Button } from "@/components/ui/button";
import { ProductsClient } from "./ProductsClient";

async function ProductsContent() {
  let products;
  let categories;
  let storeId = "";
  try {
    await connection();
    const inventory = await ensureInventorySetup();
    storeId = inventory.store.id;
    [products, categories] = await Promise.all([
      prisma.product.findMany({
        include: { category: true, stockLevels: true },
        orderBy: { name: "asc" },
      }),
      prisma.category.findMany({ orderBy: { name: "asc" } }),
    ]);
  } catch {
    return (
      <EmptyState
        title="No se pudo cargar el catálogo"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const lowStock = products.filter(
    (product) => product.quantity <= product.minStock
  );
  const ipvUnits = products.reduce(
    (acc, product) =>
      acc +
      (product.stockLevels.find((level) => level.warehouseId === storeId)
        ?.quantity ?? 0),
    0
  );
  const value = { CUP: 0, USD: 0 };
  for (const product of products) {
    if (product.currency === "CUP" || product.currency === "USD") {
      value[product.currency] += product.quantity * Number(product.costPrice);
    }
  }
  const now = new Date();
  const limit = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const expiring = products.filter(
    (product) =>
      product.expirationDate && product.expirationDate <= limit
  ).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Productos"
          value={String(products.length)}
          icon={Boxes}
          hint={`${categories.length} categorías · ${ipvUnits} uds en IPV`}
        />
        <StatCard
          label="Stock bajo"
          value={String(lowStock.length)}
          icon={PackageOpen}
          tone={lowStock.length > 0 ? "warning" : "success"}
          hint="Productos en o bajo el mínimo"
        />
        <StatCard
          label="Valor del inventario"
          value={formatMoney(value.CUP, "CUP")}
          icon={Wallet}
          tone="info"
          hint={`${formatMoney(value.USD, "USD")} en USD`}
        />
        <StatCard
          label="Por vencer (30 días)"
          value={String(expiring)}
          icon={CalendarClock}
          tone={expiring > 0 ? "danger" : "success"}
          hint="Revisa la sección de vencimientos"
        />
      </div>

      <ProductsClient
        products={products}
        categories={categories}
        storeId={storeId}
      />
    </div>
  );
}

export default function ProductsPage() {
  return (
    <AppShell>
      <PageHeader
        icon={Boxes}
        eyebrow="Inventario"
        title="Productos"
        subtitle="Administra tu catálogo, precios, márgenes y existencias desde un solo lugar."
        action={
          <Button asChild variant="outline">
            <Link href="/vencimientos">
              <CalendarClock />
              Vencimientos
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<LoadingState rows={5} />}>
        <ProductsContent />
      </Suspense>
    </AppShell>
  );
}
