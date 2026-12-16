import Link from "next/link";
import { Suspense } from "react";
import { History, ScanBarcode } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { getCashOpen, getCustomerLedger } from "@/lib/finance";
import { currentUsdToCupRate } from "@/lib/auth";
import { ensureInventorySetup } from "@/lib/inventory";
import {
  maxProducibleFromRequirements,
  recipeMapOf,
  recipeRequirementsForOne,
  unitMapOf,
} from "@/lib/recipe-tree";
import { todayInputValue } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { Button } from "@/components/ui/button";
import { POSClient } from "./POSClient";

async function getPOSData() {
  try {
    await connection();
    const inventory = await ensureInventorySetup();
    const [products, recipes, levels, ledger, cash, employees, usdToCupRate] = await Promise.all([
      prisma.product.findMany({
        include: {
          category: true,
          stockLevels: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.recipe.findMany({
        where: { active: true },
        include: { items: true },
      }),
      prisma.stockLevel.findMany({
        select: { productId: true, warehouseId: true, quantity: true },
      }),
      getCustomerLedger(),
      getCashOpen(),
      prisma.employee.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, position: true },
      }),
      currentUsdToCupRate(),
    ]);

    const unitByProduct = unitMapOf(products);
    const recipeByProduct = recipeMapOf(
      recipes.map((recipe) => ({
        id: recipe.id,
        productId: recipe.productId,
        warehouseId: recipe.warehouseId,
        active: recipe.active,
        productUnit: unitByProduct.get(recipe.productId) ?? null,
        items: recipe.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          unit: item.unit,
        })),
      }))
    );
    const levelMap = new Map(
      levels.map((level) => [
        `${level.warehouseId}:${level.productId}`,
        level.quantity,
      ])
    );
    const stockOf = (productId: string, warehouseId: string) =>
      levelMap.get(`${warehouseId}:${productId}`) ?? 0;

    return {
      products: products.map((product) => {
        const recipe = recipeByProduct.get(product.id);
        const requirements =
          recipe?.active
            ? recipeRequirementsForOne(
                product.id,
                recipeByProduct,
                unitByProduct
              )
            : [];
        return {
          id: product.id,
          name: product.name,
          sku: product.sku,
          unit: product.unit,
          type: product.type,
          quantity:
            product.stockLevels.find(
              (level) => level.warehouseId === inventory.store.id
            )?.quantity ?? 0,
          producible:
            product.type === "ELABORATED" && requirements.length > 0
              ? maxProducibleFromRequirements(requirements, stockOf)
              : 0,
          minStock: product.minStock,
          costPrice: Number(product.costPrice),
          salePrice: Number(product.salePrice),
          currency: product.currency,
          category: product.category?.name ?? null,
        };
      }),
      customers: ledger.rows.map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        balance: row.balance,
      })),
      employees,
      cashOpen: Boolean(cash),
      today: todayInputValue(),
      usdToCupRate,
    };
  } catch {
    return null;
  }
}

async function POSContent() {
  const data = await getPOSData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudo abrir el punto de venta"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  return (
    <POSClient
      products={data.products}
      customers={data.customers}
      employees={data.employees}
      cashOpen={data.cashOpen}
      today={data.today}
      usdToCupRate={data.usdToCupRate}
    />
  );
}

export default function POSPage() {
  return (
    <AppShell>
      <PageHeader
        icon={ScanBarcode}
        eyebrow="Caja registradora"
        title="Punto de venta"
        subtitle="Vende en segundos: elige productos, cobra y el inventario se actualiza solo."
        action={
          <Button asChild variant="outline">
            <Link href="/ventas">
              <History />
              Historial de ventas
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<LoadingState rows={3} />}>
        <POSContent />
      </Suspense>
    </AppShell>
  );
}
