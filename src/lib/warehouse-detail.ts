import { prisma } from "@/lib/prisma";

export async function getWarehouseDetailData(id: string) {
  try {
    const warehouse = await prisma.warehouse.findUnique({ where: { id } });
    if (!warehouse) return { missing: true as const };

    const [
      warehouses,
      products,
      levels,
      employees,
      categories,
      movements,
      recipes,
    ] = await Promise.all([
      prisma.warehouse.findMany({ orderBy: { name: "asc" } }),
      prisma.product.findMany({
        include: { category: { select: { id: true, name: true } } },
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
      prisma.category.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.stockMovement.findMany({
        where: {
          OR: [{ fromWarehouseId: id }, { toWarehouseId: id }],
        },
        include: {
          product: { select: { name: true, unit: true } },
          fromWarehouse: { select: { name: true } },
          toWarehouse: { select: { name: true } },
          employee: { select: { name: true } },
        },
        orderBy: { date: "desc" },
        take: 200,
      }),
      prisma.recipe.findMany({
        include: {
          product: { select: { name: true, unit: true } },
          warehouse: { select: { name: true } },
          items: true,
        },
        orderBy: { name: "asc" },
      }),
    ]);

    const stockInWarehouse = new Map<string, number>();
    const totalStock = new Map<string, number>();
    for (const level of levels) {
      totalStock.set(
        level.productId,
        (totalStock.get(level.productId) ?? 0) + level.quantity
      );
      if (level.warehouseId === id) {
        stockInWarehouse.set(level.productId, level.quantity);
      }
    }

    const catalogProducts = products.filter((product) =>
      stockInWarehouse.has(product.id)
    );

    return {
      missing: false as const,
      warehouse: {
        id: warehouse.id,
        name: warehouse.name,
        type: warehouse.type,
        address: warehouse.address,
        notes: warehouse.notes,
        active: warehouse.active,
      },
      warehouses: warehouses.map((item) => ({
        id: item.id,
        name: item.name,
        type: item.type,
        address: item.address,
        notes: item.notes,
        active: item.active,
      })),
      products: catalogProducts.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        type: product.type,
        unit: product.unit,
        categoryId: product.categoryId,
        categoryName: product.category?.name ?? null,
        currency: product.currency,
        costPrice: Number(product.costPrice),
        salePrice: Number(product.salePrice),
        minStock: product.minStock,
        expirationDate: product.expirationDate
          ? product.expirationDate.toISOString()
          : null,
        stock: stockInWarehouse.get(product.id) ?? 0,
        totalStock: totalStock.get(product.id) ?? 0,
      })),
      employees,
      categories,
      levels: levels.map((level) => ({
        productId: level.productId,
        warehouseId: level.warehouseId,
        quantity: level.quantity,
      })),
      recipes: recipes.map((recipe) => ({
        id: recipe.id,
        name: recipe.name,
        productId: recipe.productId,
        productName: recipe.product.name,
        productUnit: recipe.product.unit,
        warehouseId: recipe.warehouseId,
        warehouseName: recipe.warehouse.name,
        active: recipe.active,
        notes: recipe.notes,
        items: recipe.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          unit: item.unit,
        })),
      })),
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        quantity: movement.quantity,
        notes: movement.notes,
        date: movement.date.toISOString(),
        direction:
          movement.fromWarehouseId === id
            ? ("out" as const)
            : ("in" as const),
        productName: movement.product.name,
        unit: movement.product.unit,
        fromWarehouse: movement.fromWarehouse?.name ?? null,
        toWarehouse: movement.toWarehouse?.name ?? null,
        employeeName: movement.employee?.name ?? null,
      })),
    };
  } catch (error) {
    console.error("[almacen] getData falló:", error);
    return null;
  }
}
