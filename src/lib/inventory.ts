import type { Prisma, Warehouse } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const DEFAULT_MAIN_WAREHOUSE = "Almacén principal";
export const DEFAULT_STORE_WAREHOUSE = "Piso de venta (IPV)";

type Tx = Prisma.TransactionClient;

export type InventorySetup = {
  warehouses: Warehouse[];
  main: Warehouse;
  store: Warehouse;
};

/**
 * Garantiza que exista al menos un almacén y un piso de venta (IPV).
 * También crea los niveles de stock que falten, usando Product.quantity
 * como saldo inicial para no perder los datos anteriores.
 */
export async function ensureInventorySetup(): Promise<InventorySetup> {
  let main = await prisma.warehouse.findFirst({
    where: { type: "WAREHOUSE" },
    orderBy: { createdAt: "asc" },
  });
  if (!main) {
    main = await prisma.warehouse.create({
      data: {
        name: DEFAULT_MAIN_WAREHOUSE,
        type: "WAREHOUSE",
        notes: "Almacén principal del negocio.",
      },
    });
  }

  let store = await prisma.warehouse.findFirst({
    where: { type: "STORE" },
    orderBy: { createdAt: "asc" },
  });
  if (!store) {
    store = await prisma.warehouse.create({
      data: {
        name: DEFAULT_STORE_WAREHOUSE,
        type: "STORE",
        notes: "Inventario disponible para la venta en el punto de venta.",
      },
    });
  }

  const products = await prisma.product.findMany({
    select: {
      id: true,
      name: true,
      quantity: true,
      costPrice: true,
      stockLevels: { select: { warehouseId: true, quantity: true } },
    },
  });

  for (const product of products) {
    const hasMain = product.stockLevels.some(
      (level) => level.warehouseId === main!.id
    );
    const hasStore = product.stockLevels.some(
      (level) => level.warehouseId === store!.id
    );

    if (!hasMain) {
      const initial = product.stockLevels.length === 0 ? product.quantity : 0;
      await prisma.stockLevel.upsert({
        where: {
          productId_warehouseId: {
            productId: product.id,
            warehouseId: main.id,
          },
        },
        update: {},
        create: {
          productId: product.id,
          warehouseId: main.id,
          quantity: initial,
        },
      });
      if (initial > 0) {
        await prisma.stockMovement.create({
          data: {
            type: "ENTRY",
            productId: product.id,
            quantity: initial,
            toWarehouseId: main.id,
            unitCost: Number(product.costPrice),
            notes: "Saldo inicial del inventario",
          },
        });
      }
    }

    if (!hasStore) {
      await prisma.stockLevel.upsert({
        where: {
          productId_warehouseId: {
            productId: product.id,
            warehouseId: store.id,
          },
        },
        update: {},
        create: {
          productId: product.id,
          warehouseId: store.id,
          quantity: 0,
        },
      });
    }
  }

  const warehouses = await prisma.warehouse.findMany({
    where: { active: true },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });

  return {
    warehouses,
    main,
    store,
  };
}

export async function getPrimaryStore(): Promise<Warehouse> {
  const { store } = await ensureInventorySetup();
  return store;
}

export type StockChangeInput = {
  productId: string;
  warehouseId: string;
  delta: number;
  type: "ENTRY" | "EXIT" | "SALE" | "LOSS" | "RETURN" | "ADJUSTMENT";
  unitCost?: number;
  referenceType?: string;
  referenceId?: string;
  notes?: string | null;
  employeeId?: string | null;
  date?: Date;
};

/**
 * Aplica una entrada o salida de stock en un almacén, actualiza el total
 * del producto y deja el registro en el historial de almacén.
 */
export async function applyStockChange(tx: Tx, input: StockChangeInput) {
  const { productId, warehouseId, delta } = input;
  if (delta === 0) return;

  await tx.stockLevel.upsert({
    where: {
      productId_warehouseId: { productId, warehouseId },
    },
    update: { quantity: { increment: delta } },
    create: {
      productId,
      warehouseId,
      quantity: Math.max(0, delta),
    },
  });

  await tx.product.update({
    where: { id: productId },
    data: { quantity: { increment: delta } },
  });

  await tx.stockMovement.create({
    data: {
      type: input.type,
      productId,
      quantity: Math.abs(delta),
      fromWarehouseId: delta < 0 ? warehouseId : null,
      toWarehouseId: delta > 0 ? warehouseId : null,
      unitCost: input.unitCost ?? 0,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      notes: input.notes,
      employeeId: input.employeeId ?? null,
      date: input.date ?? new Date(),
    },
  });
}

export async function applyTransfer(
  tx: Tx,
  input: {
    productId: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    quantity: number;
    unitCost?: number;
    notes?: string | null;
    employeeId?: string | null;
  }
) {
  if (input.quantity <= 0 || input.fromWarehouseId === input.toWarehouseId) {
    return;
  }

  await tx.stockLevel.upsert({
    where: {
      productId_warehouseId: {
        productId: input.productId,
        warehouseId: input.fromWarehouseId,
      },
    },
    update: { quantity: { decrement: input.quantity } },
    create: {
      productId: input.productId,
      warehouseId: input.fromWarehouseId,
      quantity: 0,
    },
  });

  await tx.stockLevel.upsert({
    where: {
      productId_warehouseId: {
        productId: input.productId,
        warehouseId: input.toWarehouseId,
      },
    },
    update: { quantity: { increment: input.quantity } },
    create: {
      productId: input.productId,
      warehouseId: input.toWarehouseId,
      quantity: input.quantity,
    },
  });

  await tx.stockMovement.create({
    data: {
      type: "TRANSFER",
      productId: input.productId,
      quantity: input.quantity,
      fromWarehouseId: input.fromWarehouseId,
      toWarehouseId: input.toWarehouseId,
      unitCost: input.unitCost ?? 0,
      notes: input.notes,
      employeeId: input.employeeId ?? null,
    },
  });
}

export async function getStoreStockMap(): Promise<Map<string, number>> {
  const { store } = await ensureInventorySetup();
  const levels = await prisma.stockLevel.findMany({
    where: { warehouseId: store.id },
    select: { productId: true, quantity: true },
  });
  return new Map(levels.map((level) => [level.productId, level.quantity]));
}

export const STOCK_MOVEMENT_LABELS: Record<string, string> = {
  ENTRY: "Entrada",
  EXIT: "Salida",
  TRANSFER: "Transferencia",
  SALE: "Venta",
  LOSS: "Baja",
  RETURN: "Devolución",
  ADJUSTMENT: "Ajuste",
};

export const WAREHOUSE_TYPE_LABELS: Record<string, string> = {
  WAREHOUSE: "Almacén",
  STORE: "Piso de venta (IPV)",
};
