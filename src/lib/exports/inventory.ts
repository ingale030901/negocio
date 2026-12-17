import { daysUntil, formatMoney } from "@/lib/format";
import {
  STOCK_MOVEMENT_LABELS,
  WAREHOUSE_TYPE_LABELS,
} from "@/lib/inventory";
import { reasonOf } from "@/lib/losses";
import { prisma } from "@/lib/prisma";
import {
  PRODUCT_TYPE_LABELS,
  type ProductType,
} from "@/lib/types";
import { getWarehouseDetailData } from "@/lib/warehouse-detail";
import type { ExportColumn, ExportDocument, ExportRow } from "./types";

function moneyColumn(
  key: string,
  label: string,
  currency: "CUP" | "USD",
  width = 13
): ExportColumn {
  return {
    key,
    label,
    format: "money",
    currency,
    align: "right",
    width,
  };
}

function moneyColumnByRow(
  key: string,
  label: string,
  currencyKey = "currency",
  width = 13
): ExportColumn {
  return {
    key,
    label,
    format: "money",
    currencyKey,
    align: "right",
    width,
  };
}

function stockState(quantity: number, minStock: number) {
  if (quantity <= 0) return "Agotado";
  if (quantity <= minStock) return "Stock bajo";
  return "Disponible";
}

function productTypeLabel(type: string) {
  return PRODUCT_TYPE_LABELS[type as ProductType] ?? type;
}

export async function buildWarehousesExport(): Promise<ExportDocument> {
  const [warehouses, levels, products, categories] = await Promise.all([
    prisma.warehouse.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] }),
    prisma.stockLevel.findMany({
      include: {
        warehouse: { select: { name: true, type: true, address: true } },
        product: {
          include: { category: { select: { name: true } } },
        },
      },
      orderBy: [{ warehouse: { name: "asc" } }, { product: { name: "asc" } }],
    }),
    prisma.product.findMany({
      include: { category: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { name: "asc" },
    }),
  ]);

  const productById = new Map(products.map((product) => [product.id, product]));
  const totalByProduct = new Map<string, number>();
  for (const level of levels) {
    totalByProduct.set(
      level.productId,
      (totalByProduct.get(level.productId) ?? 0) + level.quantity
    );
  }

  const stockRows: ExportRow[] = levels
    .filter((level) => level.quantity > 0)
    .map((level) => {
      const product = level.product;
      const value = level.quantity * Number(product.costPrice);
      return {
        warehouse: level.warehouse.name,
        warehouseType:
          WAREHOUSE_TYPE_LABELS[level.warehouse.type] ?? level.warehouse.type,
        product: product.name,
        sku: product.sku ?? "",
        category: product.category?.name ?? "",
        productType: productTypeLabel(product.type),
        unit: product.unit ?? "",
        quantity: level.quantity,
        minStock: product.minStock,
        costPrice: Number(product.costPrice),
        currency: product.currency,
        value,
        state: stockState(level.quantity, product.minStock),
      };
    });

  const warehouseRows: ExportRow[] = warehouses.map((warehouse) => {
    const warehouseLevels = levels.filter(
      (level) => level.warehouseId === warehouse.id && level.quantity > 0
    );
    let units = 0;
    let lowStock = 0;
    let valueCUP = 0;
    let valueUSD = 0;
    for (const level of warehouseLevels) {
      const product = productById.get(level.productId);
      if (!product) continue;
      units += level.quantity;
      if (level.quantity <= product.minStock) lowStock += 1;
      const value = level.quantity * Number(product.costPrice);
      if (product.currency === "USD") valueUSD += value;
      else valueCUP += value;
    }
    return {
      name: warehouse.name,
      type: WAREHOUSE_TYPE_LABELS[warehouse.type] ?? warehouse.type,
      address: warehouse.address ?? "",
      products: warehouseLevels.length,
      units,
      lowStock,
      valueCUP,
      valueUSD,
      active: warehouse.active ? "Sí" : "No",
      notes: warehouse.notes ?? "",
    };
  });

  const outRows: ExportRow[] = products
    .filter(
      (product) =>
        product.type !== "SERVICE" && (totalByProduct.get(product.id) ?? 0) <= 0
    )
    .map((product) => ({
      product: product.name,
      sku: product.sku ?? "",
      category: product.category?.name ?? "",
      type: productTypeLabel(product.type),
      unit: product.unit ?? "",
      minStock: product.minStock,
      costPrice: Number(product.costPrice),
      currency: product.currency,
      value: 0,
    }));

  const categoryRows: ExportRow[] = categories.map((category) => {
    const categoryProducts = products.filter(
      (product) => product.categoryId === category.id
    );
    let units = 0;
    let valueCUP = 0;
    let valueUSD = 0;
    for (const product of categoryProducts) {
      const quantity = totalByProduct.get(product.id) ?? 0;
      units += quantity;
      const value = quantity * Number(product.costPrice);
      if (product.currency === "USD") valueUSD += value;
      else valueCUP += value;
    }
    return {
      category: category.name,
      products: category._count.products,
      units,
      valueCUP,
      valueUSD,
    };
  });

  const totals = warehouseRows.reduce<{
    units: number;
    valueCUP: number;
    valueUSD: number;
    lowStock: number;
  }>(
    (acc, row) => {
      acc.units += Number(row.units) || 0;
      acc.valueCUP += Number(row.valueCUP) || 0;
      acc.valueUSD += Number(row.valueUSD) || 0;
      acc.lowStock += Number(row.lowStock) || 0;
      return acc;
    },
    { units: 0, valueCUP: 0, valueUSD: 0, lowStock: 0 }
  );

  return {
    slug: "almacenes",
    title: "Inventario y almacenes",
    subtitle: "Existencias por ubicación, valor del inventario y productos agotados",
    summary: [
      { label: "Ubicaciones", value: String(warehouses.length) },
      { label: "Unidades en stock", value: totals.units.toLocaleString("es-ES") },
      { label: "Valor inventario CUP", value: formatMoney(totals.valueCUP, "CUP") },
      { label: "Valor inventario USD", value: formatMoney(totals.valueUSD, "USD") },
      { label: "Referencias con stock bajo", value: String(totals.lowStock) },
      { label: "Productos agotados", value: String(outRows.length) },
    ],
    tables: [
      {
        name: "Inventario",
        title: "Inventario por almacén",
        columns: [
          { key: "warehouse", label: "Almacén", width: 22 },
          { key: "warehouseType", label: "Tipo", width: 13 },
          { key: "product", label: "Producto", width: 26 },
          { key: "sku", label: "SKU", width: 12 },
          { key: "category", label: "Categoría", width: 16 },
          { key: "productType", label: "Tipo producto", width: 14 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          { key: "minStock", label: "Mínimo", format: "number", align: "right", width: 9 },
          moneyColumnByRow("costPrice", "Costo unitario"),
          { key: "currency", label: "Moneda", width: 8 },
          moneyColumnByRow("value", "Valor"),
          { key: "state", label: "Estado", width: 12 },
        ],
        rows: stockRows,
      },
      {
        name: "Resumen por almacen",
        title: "Resumen por almacén",
        columns: [
          { key: "name", label: "Almacén", width: 24 },
          { key: "type", label: "Tipo", width: 14 },
          { key: "address", label: "Dirección", width: 26 },
          { key: "products", label: "Productos", format: "integer", align: "right", width: 10 },
          { key: "units", label: "Unidades", format: "number", align: "right", width: 10 },
          { key: "lowStock", label: "Stock bajo", format: "integer", align: "right", width: 10 },
          moneyColumn("valueCUP", "Valor CUP", "CUP"),
          moneyColumn("valueUSD", "Valor USD", "USD"),
          { key: "active", label: "Activo", width: 8 },
          { key: "notes", label: "Notas", width: 24 },
        ],
        rows: warehouseRows,
        totalsRow: {
          name: "TOTAL",
          units: totals.units,
          lowStock: totals.lowStock,
          valueCUP: totals.valueCUP,
          valueUSD: totals.valueUSD,
        },
      },
      {
        name: "Productos agotados",
        title: "Productos agotados",
        columns: [
          { key: "product", label: "Producto", width: 26 },
          { key: "sku", label: "SKU", width: 12 },
          { key: "category", label: "Categoría", width: 16 },
          { key: "type", label: "Tipo", width: 14 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "minStock", label: "Mínimo", format: "number", align: "right", width: 9 },
          moneyColumnByRow("costPrice", "Costo unitario"),
          { key: "currency", label: "Moneda", width: 8 },
        ],
        rows: outRows,
      },
      {
        name: "Valor por categoria",
        title: "Valor del inventario por categoría",
        columns: [
          { key: "category", label: "Categoría", width: 24 },
          { key: "products", label: "Productos", format: "integer", align: "right", width: 10 },
          { key: "units", label: "Unidades", format: "number", align: "right", width: 10 },
          moneyColumn("valueCUP", "Valor CUP", "CUP"),
          moneyColumn("valueUSD", "Valor USD", "USD"),
        ],
        rows: categoryRows,
      },
    ],
    notes: [
      "El valor del inventario se calcula con el costo unitario registrado para cada producto.",
      "Los servicios no se incluyen en el listado de productos agotados.",
    ],
  };
}

export async function buildWarehouseExport(
  searchParams: URLSearchParams
): Promise<ExportDocument> {
  const id = searchParams.get("id") ?? "";
  const data = await getWarehouseDetailData(id);

  if (!data || data.missing) {
    return {
      slug: "almacen",
      title: "Almacén no encontrado",
      subtitle: "La ubicación solicitada no existe o fue eliminada",
      tables: [],
    };
  }

  const stockRows: ExportRow[] = data.products.map((product) => ({
    product: product.name,
    sku: product.sku ?? "",
    category: product.categoryName ?? "",
    type: productTypeLabel(product.type),
    unit: product.unit ?? "",
    stock: product.stock,
    totalStock: product.totalStock,
    minStock: product.minStock,
    costPrice: product.costPrice,
    salePrice: product.salePrice,
    currency: product.currency,
    value: product.stock * product.costPrice,
    state: stockState(product.stock, product.minStock),
  }));

  const movementRows: ExportRow[] = data.movements.map((movement) => ({
    date: movement.date,
    type: STOCK_MOVEMENT_LABELS[movement.type] ?? movement.type,
    product: movement.productName,
    unit: movement.unit ?? "",
    quantity: movement.quantity,
    direction: movement.direction === "in" ? "Entrada" : "Salida",
    from: movement.fromWarehouse ?? "",
    to: movement.toWarehouse ?? "",
    employee: movement.employeeName ?? "",
    notes: movement.notes ?? "",
  }));

  const totals = data.products.reduce(
    (acc, product) => {
      acc.units += product.stock;
      if (product.currency === "USD") acc.valueUSD += product.stock * product.costPrice;
      else acc.valueCUP += product.stock * product.costPrice;
      if (product.stock <= 0) acc.out += 1;
      else if (product.stock <= product.minStock) acc.low += 1;
      return acc;
    },
    { units: 0, valueCUP: 0, valueUSD: 0, low: 0, out: 0 }
  );

  return {
    slug: `almacen-${data.warehouse.name}`,
    title: `Almacén: ${data.warehouse.name}`,
    subtitle: `${WAREHOUSE_TYPE_LABELS[data.warehouse.type] ?? data.warehouse.type}${
      data.warehouse.address ? ` · ${data.warehouse.address}` : ""
    }`,
    summary: [
      { label: "Productos en catálogo", value: String(data.products.length) },
      { label: "Unidades en stock", value: totals.units.toLocaleString("es-ES") },
      { label: "Valor CUP", value: formatMoney(totals.valueCUP, "CUP") },
      { label: "Valor USD", value: formatMoney(totals.valueUSD, "USD") },
      { label: "Stock bajo", value: String(totals.low) },
      { label: "Agotados", value: String(totals.out) },
    ],
    tables: [
      {
        name: "Stock",
        title: "Stock del almacén",
        columns: [
          { key: "product", label: "Producto", width: 26 },
          { key: "sku", label: "SKU", width: 12 },
          { key: "category", label: "Categoría", width: 16 },
          { key: "type", label: "Tipo", width: 14 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "stock", label: "Stock aquí", format: "number", align: "right", width: 11 },
          { key: "totalStock", label: "Stock total", format: "number", align: "right", width: 11 },
          { key: "minStock", label: "Mínimo", format: "number", align: "right", width: 9 },
          moneyColumnByRow("costPrice", "Costo"),
          moneyColumnByRow("salePrice", "Precio venta"),
          { key: "currency", label: "Moneda", width: 8 },
          moneyColumnByRow("value", "Valor"),
          { key: "state", label: "Estado", width: 12 },
        ],
        rows: stockRows,
      },
      {
        name: "Movimientos",
        title: "Movimientos del almacén",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "type", label: "Tipo", width: 13 },
          { key: "product", label: "Producto", width: 24 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          { key: "direction", label: "Dirección", width: 10 },
          { key: "from", label: "Desde", width: 18 },
          { key: "to", label: "Hacia", width: 18 },
          { key: "employee", label: "Responsable", width: 18 },
          { key: "notes", label: "Notas", width: 26 },
        ],
        rows: movementRows,
      },
    ],
    notes: [
      "Los movimientos muestran hasta los últimos 200 registros de esta ubicación.",
    ],
  };
}

export async function buildStockMovementsExport(
  searchParams: URLSearchParams
): Promise<ExportDocument> {
  const warehouseId = searchParams.get("warehouseId");
  const productId = searchParams.get("productId");
  const movements = await prisma.stockMovement.findMany({
    where: {
      ...(warehouseId
        ? { OR: [{ fromWarehouseId: warehouseId }, { toWarehouseId: warehouseId }] }
        : {}),
      ...(productId ? { productId } : {}),
    },
    include: {
      product: { select: { name: true, unit: true } },
      fromWarehouse: { select: { name: true } },
      toWarehouse: { select: { name: true } },
      employee: { select: { name: true } },
    },
    orderBy: { date: "desc" },
  });

  const rows: ExportRow[] = movements.map((movement) => ({
    date: movement.date,
    type: STOCK_MOVEMENT_LABELS[movement.type] ?? movement.type,
    product: movement.product.name,
    unit: movement.product.unit ?? "",
    quantity: movement.quantity,
    from: movement.fromWarehouse?.name ?? "",
    to: movement.toWarehouse?.name ?? "",
    unitCost: Number(movement.unitCost),
    employee: movement.employee?.name ?? "",
    notes: movement.notes ?? "",
  }));

  return {
    slug: "movimientos-almacen",
    title: "Histórico de movimientos de almacén",
    subtitle: "Entradas, salidas, transferencias, ventas, pérdidas y ajustes",
    summary: [
      { label: "Movimientos", value: String(movements.length) },
      {
        label: "Unidades movidas",
        value: movements
          .reduce((acc, movement) => acc + Math.abs(movement.quantity), 0)
          .toLocaleString("es-ES"),
      },
    ],
    tables: [
      {
        name: "Movimientos",
        title: "Movimientos de stock",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "type", label: "Tipo", width: 13 },
          { key: "product", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          { key: "from", label: "Desde", width: 20 },
          { key: "to", label: "Hacia", width: 20 },
          { key: "unitCost", label: "Costo unitario", format: "number", align: "right", width: 12 },
          { key: "employee", label: "Responsable", width: 18 },
          { key: "notes", label: "Notas", width: 28 },
        ],
        rows,
      },
    ],
  };
}

export async function buildExpirationsExport(): Promise<ExportDocument> {
  const products = await prisma.product.findMany({
    where: { expirationDate: { not: null } },
    include: { category: { select: { name: true } } },
    orderBy: { expirationDate: "asc" },
  });

  const rows: ExportRow[] = products.map((product) => {
    const days = daysUntil(product.expirationDate!);
    return {
      product: product.name,
      category: product.category?.name ?? "",
      unit: product.unit ?? "",
      quantity: product.quantity,
      expirationDate: product.expirationDate,
      days,
      status:
        days < 0 ? "Vencido" : days <= 7 ? "Crítico" : days <= 30 ? "Próximo" : "Vigente",
      costPrice: Number(product.costPrice),
      currency: product.currency,
      value: product.quantity * Number(product.costPrice),
    };
  });

  const expired = rows.filter((row) => Number(row.days) < 0).length;
  const critical = rows.filter((row) => {
    const days = Number(row.days);
    return days >= 0 && days <= 7;
  }).length;
  const soon = rows.filter((row) => {
    const days = Number(row.days);
    return days > 7 && days <= 30;
  }).length;

  return {
    slug: "vencimientos",
    title: "Control de vencimientos",
    subtitle: "Productos con fecha de caducidad y valor en riesgo",
    summary: [
      { label: "Productos con vencimiento", value: String(products.length) },
      { label: "Vencidos", value: String(expired) },
      { label: "Vencen en 7 días", value: String(critical) },
      { label: "Vencen en 30 días", value: String(soon) },
    ],
    tables: [
      {
        name: "Vencimientos",
        title: "Productos por vencer",
        columns: [
          { key: "product", label: "Producto", width: 26 },
          { key: "category", label: "Categoría", width: 16 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          { key: "expirationDate", label: "Vence", format: "date", width: 12 },
          { key: "days", label: "Días", format: "integer", align: "right", width: 8 },
          { key: "status", label: "Estado", width: 11 },
          moneyColumnByRow("costPrice", "Costo"),
          { key: "currency", label: "Moneda", width: 8 },
          moneyColumnByRow("value", "Valor"),
        ],
        rows,
      },
    ],
    notes: [
      "Los días negativos indican que el producto ya está vencido.",
    ],
  };
}

export async function buildLossesExport(): Promise<ExportDocument> {
  const movements = await prisma.movement.findMany({
    where: { type: "LOSS" },
    include: {
      items: { include: { product: { select: { name: true, unit: true } } } },
      warehouse: { select: { name: true } },
      employee: { select: { name: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const rows: ExportRow[] = [];
  const itemRows: ExportRow[] = [];
  const totals = { CUP: 0, USD: 0, units: 0 };
  for (const movement of movements) {
    const total = movement.items.reduce(
      (acc, item) => acc + item.quantity * Number(item.unitPrice),
      0
    );
    const units = movement.items.reduce((acc, item) => acc + item.quantity, 0);
    totals.units += units;
    if (movement.currency === "CUP") totals.CUP += total;
    if (movement.currency === "USD") totals.USD += total;

    rows.push({
      date: movement.date,
      reason: reasonOf(movement.notes),
      warehouse: movement.warehouse?.name ?? "",
      employee: movement.employee?.name ?? "",
      currency: movement.currency,
      total,
      units,
      notes: movement.notes ?? "",
    });

    for (const item of movement.items) {
      itemRows.push({
        date: movement.date,
        reason: reasonOf(movement.notes),
        product: item.product.name,
        unit: item.product.unit ?? "",
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        currency: movement.currency,
        total: item.quantity * Number(item.unitPrice),
        warehouse: movement.warehouse?.name ?? "",
        employee: movement.employee?.name ?? "",
      });
    }
  }

  return {
    slug: "perdidas",
    title: "Pérdidas y mermas",
    subtitle: "Productos dados de baja, motivos y valor perdido",
    summary: [
      { label: "Registros", value: String(movements.length) },
      { label: "Unidades perdidas", value: totals.units.toLocaleString("es-ES") },
      { label: "Pérdidas CUP", value: formatMoney(totals.CUP, "CUP") },
      { label: "Pérdidas USD", value: formatMoney(totals.USD, "USD") },
    ],
    tables: [
      {
        name: "Perdidas",
        title: "Historial de pérdidas",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "reason", label: "Motivo", width: 18 },
          { key: "warehouse", label: "Almacén", width: 20 },
          { key: "employee", label: "Responsable", width: 18 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "units", label: "Unidades", format: "number", align: "right", width: 10 },
          moneyColumnByRow("total", "Total"),
          { key: "notes", label: "Notas", width: 30 },
        ],
        rows,
      },
      {
        name: "Detalle de productos",
        title: "Detalle de productos perdidos",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "reason", label: "Motivo", width: 18 },
          { key: "product", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          moneyColumnByRow("unitPrice", "Costo unitario"),
          { key: "currency", label: "Moneda", width: 8 },
          moneyColumnByRow("total", "Total"),
          { key: "warehouse", label: "Almacén", width: 18 },
          { key: "employee", label: "Responsable", width: 18 },
        ],
        rows: itemRows,
      },
    ],
  };
}

export async function buildRecipesExport(): Promise<ExportDocument> {
  const recipes = await prisma.recipe.findMany({
    include: {
      product: { select: { name: true, type: true, unit: true } },
      warehouse: { select: { name: true } },
      items: {
        include: { product: { select: { name: true, unit: true } } },
      },
    },
    orderBy: { name: "asc" },
  });

  const recipeRows: ExportRow[] = recipes.map((recipe) => ({
    name: recipe.name,
    product: recipe.product.name,
    productType: productTypeLabel(recipe.product.type),
    unit: recipe.product.unit ?? "",
    warehouse: recipe.warehouse.name,
    ingredients: recipe.items.length,
    active: recipe.active ? "Sí" : "No",
    notes: recipe.notes ?? "",
  }));

  const ingredientRows: ExportRow[] = recipes.flatMap((recipe) =>
    recipe.items.map((item) => ({
      recipe: recipe.name,
      product: recipe.product.name,
      ingredient: item.product.name,
      quantity: item.quantity,
      unit: item.unit ?? item.product.unit ?? "",
      warehouse: recipe.warehouse.name,
    }))
  );

  return {
    slug: "elaboracion",
    title: "Elaboración y recetas",
    subtitle: "Fichas técnicas, productos elaborados e ingredientes",
    summary: [
      { label: "Recetas", value: String(recipes.length) },
      {
        label: "Recetas activas",
        value: String(recipes.filter((recipe) => recipe.active).length),
      },
      { label: "Ingredientes registrados", value: String(ingredientRows.length) },
    ],
    tables: [
      {
        name: "Recetas",
        title: "Recetas",
        columns: [
          { key: "name", label: "Receta", width: 24 },
          { key: "product", label: "Producto", width: 24 },
          { key: "productType", label: "Tipo", width: 13 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "warehouse", label: "Almacén", width: 20 },
          { key: "ingredients", label: "Ingredientes", format: "integer", align: "right", width: 11 },
          { key: "active", label: "Activa", width: 8 },
          { key: "notes", label: "Notas", width: 28 },
        ],
        rows: recipeRows,
      },
      {
        name: "Ingredientes",
        title: "Ingredientes por receta",
        columns: [
          { key: "recipe", label: "Receta", width: 24 },
          { key: "product", label: "Producto", width: 24 },
          { key: "ingredient", label: "Ingrediente", width: 24 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "warehouse", label: "Almacén", width: 20 },
        ],
        rows: ingredientRows,
      },
    ],
  };
}
