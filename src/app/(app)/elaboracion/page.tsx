import { Suspense } from "react";
import { ChefHat, Factory, Package, Warehouse } from "lucide-react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { ElaboracionClient } from "./ElaboracionClient";

async function getData() {
  try {
    await connection();
    const [warehouses, products, recipes, levels, employees] =
      await Promise.all([
        prisma.warehouse.findMany({
          where: { active: true },
          orderBy: [{ type: "asc" }, { name: "asc" }],
          select: { id: true, name: true, type: true },
        }),
        prisma.product.findMany({
          orderBy: { name: "asc" },
          include: { stockLevels: true },
        }),
        prisma.recipe.findMany({
          include: {
            product: { select: { id: true, name: true, type: true, unit: true } },
            warehouse: { select: { id: true, name: true } },
            items: { include: { product: { select: { id: true, name: true, unit: true } } } },
          },
          orderBy: { name: "asc" },
        }),
        prisma.stockLevel.findMany({
          select: { productId: true, warehouseId: true, quantity: true },
        }),
        prisma.employee.findMany({
          where: { status: "ACTIVE" },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        }),
      ]);

    const production = warehouses.find((w) => w.type === "PRODUCTION");
    const store = warehouses.find((w) => w.type === "STORE");

    return {
      warehouses: warehouses.map((w) => ({ id: w.id, name: w.name, type: w.type })),
      productionId: production?.id ?? null,
      storeId: store?.id ?? null,
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        type: product.type,
        unit: product.unit,
        currency: product.currency,
        costPrice: Number(product.costPrice),
        salePrice: Number(product.salePrice),
        stockLevels: product.stockLevels.map((level) => ({
          warehouseId: level.warehouseId,
          quantity: level.quantity,
        })),
      })),
      recipes: recipes.map((recipe) => ({
        id: recipe.id,
        name: recipe.name,
        productId: recipe.productId,
        productName: recipe.product.name,
        productType: recipe.product.type,
        productUnit: recipe.product.unit,
        warehouseId: recipe.warehouseId,
        warehouseName: recipe.warehouse.name,
        notes: recipe.notes ?? null,
        active: recipe.active,
        items: recipe.items.map((item) => ({
          productId: item.productId,
          productName: item.product.name,
          productUnit: item.product.unit,
          quantity: item.quantity,
          unit: item.unit ?? item.product.unit,
        })),
      })),
      levels: levels.map((level) => ({
        productId: level.productId,
        warehouseId: level.warehouseId,
        quantity: level.quantity,
      })),
      employees,
    };
  } catch {
    return null;
  }
}

async function ElaboracionContent() {
  const data = await getData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudo cargar el área de elaboración"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const productionLevels = data.levels.filter(
    (level) => level.warehouseId === data.productionId
  );
  const productionStockValue = productionLevels.reduce(
    (acc, level) => {
      const product = data.products.find((p) => p.id === level.productId);
      if (product && (product.currency === "CUP" || product.currency === "USD")) {
        acc[product.currency] += level.quantity * product.costPrice;
      }
      return acc;
    },
    { CUP: 0, USD: 0 }
  );

  const elaboratedWithRecipe = data.products.filter(
    (product) =>
      product.type === "ELABORATED" &&
      data.recipes.some((recipe) => recipe.productId === product.id && recipe.active)
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Fichas técnicas"
          value={String(data.recipes.length)}
          icon={Factory}
          hint="Productos con receta de elaboración"
        />
        <StatCard
          label="Productos elaborados"
          value={String(elaboratedWithRecipe.length)}
          icon={Package}
          hint="Disponibles para producir y vender"
        />
        <StatCard
          label="Insumos en producción"
          value={formatMoney(productionStockValue.CUP, "CUP")}
          icon={Warehouse}
          hint={formatMoney(productionStockValue.USD, "USD")}
        />
        <StatCard
          label="Almacén de producción"
          value={data.productionId ? "Configurado" : "No configurado"}
          icon={Warehouse}
          tone={data.productionId ? "success" : "warning"}
          hint={data.productionId ? "Donde se descuentan los insumos" : "Crea un almacén de tipo Área de elaboración"}
        />
      </div>

      <ElaboracionClient
        warehouses={data.warehouses}
        productionId={data.productionId}
        storeId={data.storeId}
        products={data.products}
        recipes={data.recipes}
        levels={data.levels}
        employees={data.employees}
      />
    </div>
  );
}

export default function ElaboracionPage() {
  return (
    <AppShell>
      <PageHeader
        icon={ChefHat}
        eyebrow="Inventario"
        title="Área de elaboración"
        subtitle="Gestiona las fichas técnicas de tus productos del menú y calcula cuántos puedes elaborar con los insumos disponibles."
        action={<ExportButtons report="elaboracion" />}
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <ElaboracionContent />
      </Suspense>
    </AppShell>
  );
}
