"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import {
  type Currency,
  type MovementType,
  type PaymentMethod,
  isCurrency,
  isPaymentMethod,
} from "@/lib/types";
import {
  applyStockChange,
  applyTransfer,
  ensureInventorySetup,
} from "@/lib/inventory";
import { autoCloseDueSessions } from "@/lib/finance";

const BUSINESS_PATHS = [
  "/",
  "/vender",
  "/ventas",
  "/compras",
  "/perdidas",
  "/productos",
  "/vencimientos",
  "/reportes",
  "/clientes",
  "/proveedores",
  "/gastos",
  "/caja",
  "/almacenes",
  "/empleados",
  "/impuestos",
];

function revalidateBusiness() {
  for (const path of BUSINESS_PATHS) revalidatePath(path);
}

function num(value: FormDataEntryValue | null): number {
  const n = parseFloat(String(value ?? "0").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function str(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim();
}

function parseDate(value: string): Date {
  if (!value) return new Date();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function parseOptionalDate(value: string): Date | null {
  if (!value) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function currencyOf(value: string, fallback: Currency = "CUP"): Currency {
  return isCurrency(value) ? value : fallback;
}

async function getOpenCashSessionId(): Promise<string | null> {
  const session = await prisma.cashSession.findFirst({
    where: { closedAt: null },
    orderBy: { openedAt: "desc" },
    select: { id: true },
  });
  return session?.id ?? null;
}

export async function createProduct(formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };

  const expirationRaw = str(formData.get("expirationDate"));
  const categoryId = str(formData.get("categoryId")) || null;

  try {
    await prisma.product.create({
      data: {
        name,
        sku: str(formData.get("sku")) || null,
        unit: str(formData.get("unit")) || null,
        quantity: Math.max(0, Math.round(num(formData.get("quantity")))),
        minStock:
          str(formData.get("minStock")) === ""
            ? 5
            : Math.max(0, Math.round(num(formData.get("minStock")))),
        costPrice: Math.max(0, num(formData.get("costPrice"))),
        salePrice: Math.max(0, num(formData.get("salePrice"))),
        currency: currencyOf(str(formData.get("currency"))),
        expirationDate: parseOptionalDate(expirationRaw),
        categoryId,
      },
    });
    await ensureInventorySetup();
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el producto (¿SKU duplicado?)" };
  }
}

export async function updateProduct(id: string, formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };

  try {
    const inventory = await ensureInventorySetup();
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) return { error: "Producto no encontrado" };

    const newQuantity = Math.max(
      0,
      Math.round(num(formData.get("quantity")))
    );
    const delta = newQuantity - existing.quantity;
    const level = await prisma.stockLevel.findUnique({
      where: {
        productId_warehouseId: {
          productId: id,
          warehouseId: inventory.main.id,
        },
      },
    });
    if (delta < 0 && (level?.quantity ?? 0) + delta < 0) {
      return {
        error:
          "No puedes dejar el almacén principal con stock negativo. Ajusta el inventario desde Almacenes.",
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          name,
          sku: str(formData.get("sku")) || null,
          unit: str(formData.get("unit")) || null,
          minStock:
            str(formData.get("minStock")) === ""
              ? 5
              : Math.max(0, Math.round(num(formData.get("minStock")))),
          costPrice: Math.max(0, num(formData.get("costPrice"))),
          salePrice: Math.max(0, num(formData.get("salePrice"))),
          currency: currencyOf(str(formData.get("currency"))),
          expirationDate: parseOptionalDate(str(formData.get("expirationDate"))),
          categoryId: str(formData.get("categoryId")) || null,
        },
      });
      if (delta !== 0) {
        await applyStockChange(tx, {
          productId: id,
          warehouseId: inventory.main.id,
          delta,
          type: "ADJUSTMENT",
          unitCost: Number(existing.costPrice),
          referenceType: "PRODUCT",
          referenceId: id,
          notes: "Ajuste manual desde la edición del producto",
        });
      }
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el producto" };
  }
}

export async function deleteProduct(id: string) {
  try {
    await prisma.product.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar (tiene movimientos asociados)" };
  }
}

export async function createCategory(formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.category.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear la categoría" };
  }
}

type ItemInput = { productId: string; quantity: number; unitPrice: number };

function parseItems(formData: FormData): ItemInput[] {
  const productIds = formData.getAll("productId").map(String);
  const quantities = formData.getAll("quantity").map(Number);
  const prices = formData.getAll("unitPrice").map(Number);

  const merged = new Map<string, ItemInput>();
  productIds.forEach((productId, i) => {
    const quantity = Math.round(quantities[i] ?? 0);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0) return;
    const existing = merged.get(productId);
    const price = Number.isFinite(prices[i]) ? prices[i] : 0;
    if (existing) {
      existing.quantity += quantity;
      if (price > 0) existing.unitPrice = price;
    } else {
      merged.set(productId, { productId, quantity, unitPrice: price });
    }
  });

  return [...merged.values()];
}

function paymentForSale(raw: string): PaymentMethod {
  return raw === "TRANSFER" || raw === "CREDIT" ? raw : "CASH";
}

export async function createMovement(type: MovementType, formData: FormData) {
  const items = parseItems(formData);
  if (items.length === 0) return { error: "Agrega al menos un producto" };

  const currency = currencyOf(str(formData.get("currency")));
  const notes = str(formData.get("notes")) || null;
  const date = parseDate(str(formData.get("date")));
  const dueDate = parseOptionalDate(str(formData.get("dueDate")));
  const customerId = str(formData.get("customerId")) || null;
  const supplierId =
    type === "PURCHASE" ? str(formData.get("supplierId")) || null : null;
  const employeeId = str(formData.get("employeeId")) || null;
  const status =
    type === "SALE" && str(formData.get("status")) === "OPEN"
      ? "OPEN"
      : "COMPLETED";
  const paymentMethod: PaymentMethod =
    type === "SALE"
      ? status === "OPEN"
        ? "CREDIT"
        : paymentForSale(str(formData.get("paymentMethod")))
      : type === "PURCHASE"
        ? str(formData.get("paymentMethod")) === "TRANSFER"
          ? "TRANSFER"
          : "CASH"
        : "CASH";

  if (type === "SALE" && status === "OPEN" && !customerId) {
    return {
      error:
        "Para dejar una venta abierta debes seleccionar el cliente al que se le fía.",
    };
  }
  if (
    type === "SALE" &&
    status === "COMPLETED" &&
    paymentMethod === "CREDIT" &&
    !customerId
  ) {
    return { error: "Para fiar una venta debes seleccionar un cliente." };
  }

  try {
    const inventory = await ensureInventorySetup();
    const cashSessionId = await getOpenCashSessionId();

    const warehouseId =
      type === "SALE"
        ? inventory.store.id
        : str(formData.get("warehouseId")) || inventory.main.id;
    const warehouse = inventory.warehouses.find(
      (item) => item.id === warehouseId
    );
    if (!warehouse) {
      return { error: "Selecciona un almacén válido." };
    }

    const result = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: items.map((item) => item.productId) } },
        include: { stockLevels: true },
      });
      const byId = new Map(products.map((product) => [product.id, product]));

      const detailed = items.map((item) => {
        const product = byId.get(item.productId);
        if (!product) throw new Error("Producto no encontrado");
        if (product.currency !== currency) {
          throw new Error(
            `"${product.name}" está en ${product.currency}. Cambia la moneda del movimiento a ${product.currency}.`
          );
        }
        const available =
          product.stockLevels.find(
            (level) => level.warehouseId === warehouseId
          )?.quantity ?? 0;
        if (
          (type === "SALE" || type === "LOSS") &&
          available < item.quantity
        ) {
          throw new Error(
            `Stock insuficiente de "${product.name}" en ${warehouse.name}. Disponible: ${available}.`
          );
        }
        const fallback =
          type === "SALE" ? Number(product.salePrice) : Number(product.costPrice);
        const unitPrice = item.unitPrice > 0 ? item.unitPrice : fallback;
        return { ...item, unitPrice, product };
      });

      const total = detailed.reduce(
        (acc, item) => acc + item.quantity * item.unitPrice,
        0
      );

      let paidAmount = total;
      if (type === "SALE" && (paymentMethod === "CREDIT" || status === "OPEN")) {
        const received = Math.max(0, num(formData.get("paidAmount")));
        if (received > total + 0.001) {
          throw new Error(
            "El adelanto no puede ser mayor que el total de la venta."
          );
        }
        paidAmount = received;
      }
      if (type === "LOSS") paidAmount = 0;

      const movement = await tx.movement.create({
        data: {
          type,
          status,
          date,
          dueDate,
          notes,
          currency,
          paymentMethod,
          paidAmount:
            Math.round(
              (type === "SALE" ? paidAmount : type === "PURCHASE" ? total : 0) *
                100
            ) / 100,
          customerId: type === "SALE" ? customerId : null,
          supplierId,
          employeeId,
          warehouseId,
          cashSessionId,
          items: {
            create: detailed.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              unitCost:
                type === "SALE"
                  ? Number(item.product.costPrice)
                  : item.unitPrice,
            })),
          },
        },
      });

      for (const item of detailed) {
        const delta =
          type === "PURCHASE" ? item.quantity : -item.quantity;
        await applyStockChange(tx, {
          productId: item.productId,
          warehouseId,
          delta,
          type:
            type === "PURCHASE"
              ? "ENTRY"
              : type === "LOSS"
                ? "LOSS"
                : "SALE",
          unitCost: Number(item.product.costPrice),
          referenceType: "MOVEMENT",
          referenceId: movement.id,
          notes,
          employeeId,
          date,
        });
      }

      return movement;
    });

    revalidateBusiness();
    return { ok: true, id: result.id };
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "No se pudo registrar el movimiento";
    return { error: msg };
  }
}

export async function createSale(formData: FormData) {
  return createMovement("SALE", formData);
}

export async function createPurchase(formData: FormData) {
  return createMovement("PURCHASE", formData);
}

export async function createLoss(formData: FormData) {
  return createMovement("LOSS", formData);
}

export async function updateSale(id: string, formData: FormData) {
  try {
    const movement = await prisma.movement.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!movement || movement.type !== "SALE") {
      return { error: "Venta no encontrada" };
    }
    if (movement.status === "CANCELLED") {
      return { error: "Esta venta está cancelada y no se puede editar." };
    }

    const inventory = await ensureInventorySetup();
    const storeId = inventory.store.id;
    const requestedStatus = str(formData.get("status"));
    const status =
      requestedStatus === "CANCELLED"
        ? "CANCELLED"
        : requestedStatus === "OPEN"
          ? "OPEN"
          : "COMPLETED";
    const customerId = str(formData.get("customerId")) || null;
    const employeeId = str(formData.get("employeeId")) || movement.employeeId;
    const paymentMethod: PaymentMethod =
      status === "OPEN"
        ? "CREDIT"
        : paymentForSale(str(formData.get("paymentMethod")));

    if (status === "OPEN" && !customerId) {
      return {
        error: "Para dejar la venta abierta debes seleccionar un cliente.",
      };
    }
    if (
      status === "COMPLETED" &&
      paymentMethod === "CREDIT" &&
      !customerId
    ) {
      return { error: "Una venta fiada necesita un cliente." };
    }

    const items =
      status === "CANCELLED" ? [] : parseItems(formData);
    if (status !== "CANCELLED" && items.length === 0) {
      return { error: "La venta debe tener al menos un producto." };
    }

    const oldByProduct = new Map<string, number>();
    for (const item of movement.items) {
      oldByProduct.set(
        item.productId,
        (oldByProduct.get(item.productId) ?? 0) + item.quantity
      );
    }
    const newByProduct = new Map<string, ItemInput>();
    for (const item of items) {
      newByProduct.set(item.productId, item);
    }

    const productIds = [
      ...new Set([...oldByProduct.keys(), ...newByProduct.keys()]),
    ];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { stockLevels: true },
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    for (const product of products) {
      if (product.currency !== movement.currency) {
        return {
          error: `"${product.name}" está en ${product.currency}, la venta está en ${movement.currency}.`,
        };
      }
    }

    const deltas = new Map<string, number>();
    for (const productId of productIds) {
      const before = oldByProduct.get(productId) ?? 0;
      const after = newByProduct.get(productId)?.quantity ?? 0;
      deltas.set(productId, after - before);
    }

    let storeLevels = new Map<string, number>();
    if (status !== "CANCELLED") {
      storeLevels = new Map(
        products.map((product) => [
          product.id,
          product.stockLevels.find((level) => level.warehouseId === storeId)
            ?.quantity ?? 0,
        ])
      );
      for (const [productId, delta] of deltas) {
        if (delta > 0 && (storeLevels.get(productId) ?? 0) < delta) {
          const name = byId.get(productId)?.name ?? "producto";
          return {
            error: `No hay suficiente IPV de "${name}" para agregar esa cantidad.`,
          };
        }
      }
    }

    const total =
      status === "CANCELLED"
        ? 0
        : items.reduce((acc, item) => {
            const product = byId.get(item.productId)!;
            const price =
              item.unitPrice > 0
                ? item.unitPrice
                : Number(product.salePrice);
            return acc + item.quantity * price;
          }, 0);

    let paidAmount = total;
    if (status === "CANCELLED") {
      paidAmount = 0;
    } else if (paymentMethod === "CREDIT" || status === "OPEN") {
      const received = Math.max(0, num(formData.get("paidAmount")));
      if (received > total + 0.001) {
        return {
          error: "El adelanto no puede ser mayor que el total de la venta.",
        };
      }
      paidAmount = received;
    }

    const result = await prisma.$transaction(async (tx) => {
      if (status === "CANCELLED") {
        for (const [productId, quantity] of oldByProduct) {
          if (quantity <= 0) continue;
          await applyStockChange(tx, {
            productId,
            warehouseId: storeId,
            delta: quantity,
            type: "RETURN",
            referenceType: "MOVEMENT",
            referenceId: movement.id,
            notes: "Devolución por cancelación de venta",
            employeeId,
          });
        }
      } else {
        for (const [productId, delta] of deltas) {
          if (delta === 0) continue;
          const product = byId.get(productId)!;
          await applyStockChange(tx, {
            productId,
            warehouseId: storeId,
            delta: -delta,
            type: delta > 0 ? "SALE" : "RETURN",
            unitCost: Number(product.costPrice),
            referenceType: "MOVEMENT",
            referenceId: movement.id,
            notes: "Edición de venta",
            employeeId,
          });
        }

        await tx.movementItem.deleteMany({ where: { movementId: id } });
        await tx.movementItem.createMany({
          data: items.map((item) => {
            const product = byId.get(item.productId)!;
            return {
              movementId: id,
              productId: item.productId,
              quantity: item.quantity,
              unitPrice:
                item.unitPrice > 0
                  ? item.unitPrice
                  : Number(product.salePrice),
              unitCost: Number(product.costPrice),
            };
          }),
        });
      }

      await tx.movement.update({
        where: { id },
        data: {
          status,
          customerId,
          employeeId,
          notes: str(formData.get("notes")) || null,
          dueDate: parseOptionalDate(str(formData.get("dueDate"))),
          date: parseDate(str(formData.get("date"))),
          paymentMethod,
          paidAmount: Math.round(paidAmount * 100) / 100,
        },
      });

      return { ok: true };
    });

    revalidateBusiness();
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo editar la venta";
    return { error: msg };
  }
}

export async function cancelSale(id: string) {
  try {
    const movement = await prisma.movement.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!movement || movement.type !== "SALE") {
      return { error: "Venta no encontrada" };
    }
    if (movement.status === "CANCELLED") {
      return { ok: true };
    }

    const inventory = await ensureInventorySetup();
    await prisma.$transaction(async (tx) => {
      for (const item of movement.items) {
        await applyStockChange(tx, {
          productId: item.productId,
          warehouseId: inventory.store.id,
          delta: item.quantity,
          type: "RETURN",
          unitCost: Number(item.unitCost),
          referenceType: "MOVEMENT",
          referenceId: movement.id,
          notes: "Devolución por cancelación de venta",
          employeeId: movement.employeeId,
        });
      }
      await tx.movement.update({
        where: { id },
        data: { status: "CANCELLED", paidAmount: 0 },
      });
    });

    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo cancelar la venta" };
  }
}

export async function deleteMovement(id: string) {
  try {
    const movement = await prisma.movement.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!movement) return { error: "Movimiento no encontrado" };

    const inventory = await ensureInventorySetup();
    await prisma.$transaction(async (tx) => {
      for (const item of movement.items) {
        if (movement.status === "CANCELLED") break;
        const warehouseId =
          movement.warehouseId ??
          (movement.type === "SALE" ? inventory.store.id : inventory.main.id);
        const delta =
          movement.type === "PURCHASE" ? -item.quantity : item.quantity;
        await applyStockChange(tx, {
          productId: item.productId,
          warehouseId,
          delta,
          type: delta < 0 ? "EXIT" : "RETURN",
          unitCost: Number(item.unitCost),
          referenceType: "MOVEMENT_DELETE",
          referenceId: movement.id,
          notes: "Reversión por eliminación de movimiento",
        });
      }
      await tx.stockMovement.deleteMany({
        where: { referenceId: movement.id, referenceType: "MOVEMENT" },
      });
      await tx.movement.delete({ where: { id } });
    });

    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el movimiento" };
  }
}

export async function createCustomer(formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.customer.create({
      data: {
        name,
        phone: str(formData.get("phone")) || null,
        address: str(formData.get("address")) || null,
        notes: str(formData.get("notes")) || null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el cliente" };
  }
}

export async function updateCustomer(id: string, formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.customer.update({
      where: { id },
      data: {
        name,
        phone: str(formData.get("phone")) || null,
        address: str(formData.get("address")) || null,
        notes: str(formData.get("notes")) || null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el cliente" };
  }
}

export async function deleteCustomer(id: string) {
  try {
    const [movements, payments] = await Promise.all([
      prisma.movement.count({ where: { customerId: id } }),
      prisma.customerPayment.count({ where: { customerId: id } }),
    ]);
    if (movements > 0 || payments > 0) {
      return {
        error:
          "No se puede eliminar: el cliente tiene ventas o pagos registrados.",
      };
    }
    await prisma.customer.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el cliente" };
  }
}

export async function createCustomerPayment(formData: FormData) {
  const customerId = str(formData.get("customerId"));
  const amount = Math.round(num(formData.get("amount")) * 100) / 100;
  const currency = currencyOf(str(formData.get("currency")));
  const method = str(formData.get("method")) === "TRANSFER" ? "TRANSFER" : "CASH";
  const date = parseDate(str(formData.get("date")));
  const notes = str(formData.get("notes")) || null;
  const cashSessionId = await getOpenCashSessionId();

  if (!customerId) return { error: "Selecciona un cliente" };
  if (amount <= 0) return { error: "El monto debe ser mayor que cero" };

  try {
    const [customer, sales, payments] = await Promise.all([
      prisma.customer.findUnique({ where: { id: customerId } }),
      prisma.movement.findMany({
        where: {
          customerId,
          type: "SALE",
          paymentMethod: "CREDIT",
          status: { not: "CANCELLED" },
        },
        include: { items: true },
      }),
      prisma.customerPayment.findMany({ where: { customerId } }),
    ]);
    if (!customer) return { error: "Cliente no encontrado" };

    const debt = sales
      .filter((sale) => sale.currency === currency)
      .reduce(
        (acc, sale) =>
          acc +
          sale.items.reduce(
            (sum, item) => sum + item.quantity * Number(item.unitPrice),
            0
          ) -
          Number(sale.paidAmount),
        0
      );
    const paid = payments
      .filter((payment) => payment.currency === currency)
      .reduce((acc, payment) => acc + Number(payment.amount), 0);
    const balance = debt - paid;

    if (amount > balance + 0.01) {
      return {
        error: `El pago supera la deuda pendiente (${balance.toFixed(2)} ${currency}).`,
      };
    }

    await prisma.customerPayment.create({
      data: {
        customerId,
        amount,
        currency,
        method,
        date,
        notes,
        cashSessionId,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo registrar el pago" };
  }
}

export async function deleteCustomerPayment(id: string) {
  try {
    await prisma.customerPayment.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el pago" };
  }
}

export async function createSupplier(formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.supplier.create({
      data: {
        name,
        contact: str(formData.get("contact")) || null,
        phone: str(formData.get("phone")) || null,
        notes: str(formData.get("notes")) || null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el proveedor" };
  }
}

export async function updateSupplier(id: string, formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.supplier.update({
      where: { id },
      data: {
        name,
        contact: str(formData.get("contact")) || null,
        phone: str(formData.get("phone")) || null,
        notes: str(formData.get("notes")) || null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el proveedor" };
  }
}

export async function deleteSupplier(id: string) {
  try {
    const movements = await prisma.movement.count({
      where: { supplierId: id },
    });
    if (movements > 0) {
      return {
        error: "No se puede eliminar: el proveedor tiene compras registradas.",
      };
    }
    await prisma.supplier.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el proveedor" };
  }
}

export async function createExpense(formData: FormData) {
  const category = str(formData.get("category")) || "Otros";
  const amount = Math.round(num(formData.get("amount")) * 100) / 100;
  const currency = currencyOf(str(formData.get("currency")));
  const method = str(formData.get("method")) === "TRANSFER" ? "TRANSFER" : "CASH";
  const date = parseDate(str(formData.get("date")));
  const description = str(formData.get("description")) || null;
  const employeeId = str(formData.get("employeeId")) || null;
  const cashSessionId = await getOpenCashSessionId();

  if (amount <= 0) return { error: "El monto debe ser mayor que cero" };

  try {
    await prisma.expense.create({
      data: {
        category,
        description,
        amount,
        currency,
        method,
        date,
        employeeId,
        cashSessionId,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo registrar el gasto" };
  }
}

export async function deleteExpense(id: string) {
  try {
    await prisma.expense.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el gasto" };
  }
}

/* ───────────────────────── Almacenes ───────────────────────── */

export async function createWarehouse(formData: FormData) {
  const name = str(formData.get("name"));
  const type = str(formData.get("type")) === "STORE" ? "STORE" : "WAREHOUSE";
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.warehouse.create({
      data: {
        name,
        type,
        address: str(formData.get("address")) || null,
        notes: str(formData.get("notes")) || null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el almacén (¿nombre duplicado?)" };
  }
}

export async function updateWarehouse(id: string, formData: FormData) {
  const name = str(formData.get("name"));
  const type = str(formData.get("type")) === "STORE" ? "STORE" : "WAREHOUSE";
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.warehouse.update({
      where: { id },
      data: {
        name,
        type,
        address: str(formData.get("address")) || null,
        notes: str(formData.get("notes")) || null,
        active: str(formData.get("active")) !== "false",
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el almacén" };
  }
}

export async function transferStock(formData: FormData) {
  const productId = str(formData.get("productId"));
  const fromWarehouseId = str(formData.get("fromWarehouseId"));
  const toWarehouseId = str(formData.get("toWarehouseId"));
  const quantity = Math.round(num(formData.get("quantity")));
  const notes = str(formData.get("notes")) || null;
  const employeeId = str(formData.get("employeeId")) || null;

  if (!productId || !fromWarehouseId || !toWarehouseId) {
    return { error: "Selecciona producto y almacenes." };
  }
  if (fromWarehouseId === toWarehouseId) {
    return { error: "El almacén de origen y destino deben ser diferentes." };
  }
  if (quantity <= 0) return { error: "La cantidad debe ser mayor que cero." };

  try {
    const level = await prisma.stockLevel.findUnique({
      where: {
        productId_warehouseId: { productId, warehouseId: fromWarehouseId },
      },
    });
    if (!level || level.quantity < quantity) {
      return {
        error: `No hay suficiente stock en el almacén de origen (disponible: ${level?.quantity ?? 0}).`,
      };
    }
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) return { error: "Producto no encontrado" };

    await prisma.$transaction(async (tx) => {
      await applyTransfer(tx, {
        productId,
        fromWarehouseId,
        toWarehouseId,
        quantity,
        unitCost: Number(product.costPrice),
        notes,
        employeeId,
      });
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo transferir el stock" };
  }
}

export async function adjustWarehouseStock(formData: FormData) {
  const productId = str(formData.get("productId"));
  const warehouseId = str(formData.get("warehouseId"));
  const kind = str(formData.get("kind")) === "EXIT" ? "EXIT" : "ENTRY";
  const quantity = Math.round(num(formData.get("quantity")));
  const unitCost = Math.max(0, num(formData.get("unitCost")));
  const notes = str(formData.get("notes")) || null;
  const employeeId = str(formData.get("employeeId")) || null;

  if (!productId || !warehouseId) {
    return { error: "Selecciona un producto y un almacén." };
  }
  if (quantity <= 0) return { error: "La cantidad debe ser mayor que cero." };

  try {
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) return { error: "Producto no encontrado" };

    if (kind === "EXIT") {
      const level = await prisma.stockLevel.findUnique({
        where: {
          productId_warehouseId: { productId, warehouseId },
        },
      });
      if (!level || level.quantity < quantity) {
        return {
          error: `Stock insuficiente en el almacén (disponible: ${level?.quantity ?? 0}).`,
        };
      }
    }

    await prisma.$transaction(async (tx) => {
      await applyStockChange(tx, {
        productId,
        warehouseId,
        delta: kind === "ENTRY" ? quantity : -quantity,
        type: kind === "ENTRY" ? "ENTRY" : "EXIT",
        unitCost: unitCost || Number(product.costPrice),
        referenceType: "MANUAL",
        notes,
        employeeId,
      });
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo registrar el ajuste" };
  }
}

/* ───────────────────────── Empleados ───────────────────────── */

function employeeData(formData: FormData) {
  return {
    name: str(formData.get("name")),
    position: str(formData.get("position")) || "Vendedor",
    phone: str(formData.get("phone")) || null,
    email: str(formData.get("email")) || null,
    address: str(formData.get("address")) || null,
    salary: Math.max(0, num(formData.get("salary"))),
    salaryCurrency: currencyOf(str(formData.get("salaryCurrency"))),
    payFrequency: ["MONTHLY", "WEEKLY", "DAILY"].includes(
      str(formData.get("payFrequency"))
    )
      ? str(formData.get("payFrequency"))
      : "MONTHLY",
    paymentMethod:
      str(formData.get("paymentMethod")) === "TRANSFER" ? "TRANSFER" : "CASH",
    workMode: ["FULL_TIME", "PART_TIME", "SHIFT"].includes(
      str(formData.get("workMode"))
    )
      ? str(formData.get("workMode"))
      : "FULL_TIME",
    status:
      str(formData.get("status")) === "INACTIVE" ? "INACTIVE" : "ACTIVE",
    hireDate: parseOptionalDate(str(formData.get("hireDate"))),
    notes: str(formData.get("notes")) || null,
  };
}

export async function createEmployee(formData: FormData) {
  const data = employeeData(formData);
  if (!data.name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.employee.create({ data });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el empleado" };
  }
}

export async function updateEmployee(id: string, formData: FormData) {
  const data = employeeData(formData);
  if (!data.name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.employee.update({ where: { id }, data });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el empleado" };
  }
}

export async function deleteEmployee(id: string) {
  try {
    const [movements, sessions, expenses] = await Promise.all([
      prisma.movement.count({ where: { employeeId: id } }),
      prisma.cashSession.count({ where: { employeeId: id } }),
      prisma.expense.count({ where: { employeeId: id } }),
    ]);
    if (movements > 0 || sessions > 0 || expenses > 0) {
      return {
        error:
          "No se puede eliminar: tiene ventas, caja o pagos registrados. Puedes marcarlo como inactivo.",
      };
    }
    await prisma.employee.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el empleado" };
  }
}

export async function createWorkShift(formData: FormData) {
  const employeeId = str(formData.get("employeeId"));
  const startAt = parseOptionalDate(str(formData.get("startAt")));
  const endAt = parseOptionalDate(str(formData.get("endAt")));
  const status = ["SCHEDULED", "ACTIVE", "COMPLETED", "ABSENT"].includes(
    str(formData.get("status"))
  )
    ? str(formData.get("status"))
    : "SCHEDULED";

  if (!employeeId) return { error: "Selecciona un empleado." };
  if (!startAt || !endAt) return { error: "Indica inicio y fin del turno." };
  if (endAt <= startAt) {
    return { error: "El fin del turno debe ser posterior al inicio." };
  }

  try {
    await prisma.workShift.create({
      data: {
        employeeId,
        startAt,
        endAt,
        status,
        notes: str(formData.get("notes")) || null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el turno" };
  }
}

export async function updateWorkShift(id: string, formData: FormData) {
  const startAt = parseOptionalDate(str(formData.get("startAt")));
  const endAt = parseOptionalDate(str(formData.get("endAt")));
  if (!startAt || !endAt || endAt <= startAt) {
    return { error: "El rango del turno no es válido." };
  }
  try {
    await prisma.workShift.update({
      where: { id },
      data: {
        startAt,
        endAt,
        status: ["SCHEDULED", "ACTIVE", "COMPLETED", "ABSENT"].includes(
          str(formData.get("status"))
        )
          ? str(formData.get("status"))
          : "SCHEDULED",
        notes: str(formData.get("notes")) || null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el turno" };
  }
}

export async function setWorkShiftStatus(id: string, status: string) {
  if (!["SCHEDULED", "ACTIVE", "COMPLETED", "ABSENT"].includes(status)) {
    return { error: "Estado inválido" };
  }
  try {
    await prisma.workShift.update({ where: { id }, data: { status } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el turno" };
  }
}

export async function deleteWorkShift(id: string) {
  try {
    await prisma.workShift.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el turno" };
  }
}

export async function payEmployeeSalary(formData: FormData) {
  const employeeId = str(formData.get("employeeId"));
  const amount = Math.round(num(formData.get("amount")) * 100) / 100;
  const currency = currencyOf(str(formData.get("currency")));
  const method = str(formData.get("method")) === "TRANSFER" ? "TRANSFER" : "CASH";
  const date = parseDate(str(formData.get("date")));
  const notes = str(formData.get("notes")) || null;

  if (!employeeId) return { error: "Selecciona un empleado." };
  if (amount <= 0) return { error: "El monto debe ser mayor que cero." };

  try {
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
    });
    if (!employee) return { error: "Empleado no encontrado" };

    const cashSessionId = await getOpenCashSessionId();
    await prisma.expense.create({
      data: {
        category: "Salarios",
        description: `Salario de ${employee.name}${notes ? ` · ${notes}` : ""}`,
        amount,
        currency,
        method,
        date,
        employeeId,
        cashSessionId,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo registrar el pago de salario" };
  }
}

/* ───────────────────────── Impuestos ───────────────────────── */

function taxData(formData: FormData) {
  return {
    name: str(formData.get("name")),
    amount: Math.max(0, num(formData.get("amount"))),
    currency: currencyOf(str(formData.get("currency"))),
    frequency: ["MONTHLY", "QUARTERLY", "YEARLY", "ONE_TIME"].includes(
      str(formData.get("frequency"))
    )
      ? str(formData.get("frequency"))
      : "MONTHLY",
    dueDate: parseDate(str(formData.get("dueDate"))),
    periodLabel: str(formData.get("periodLabel")) || null,
    notes: str(formData.get("notes")) || null,
  };
}

export async function createTax(formData: FormData) {
  const data = taxData(formData);
  if (!data.name) return { error: "El nombre del impuesto es obligatorio" };
  if (data.amount <= 0) return { error: "El monto debe ser mayor que cero" };
  try {
    await prisma.tax.create({ data });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el impuesto" };
  }
}

export async function updateTax(id: string, formData: FormData) {
  const data = taxData(formData);
  if (!data.name) return { error: "El nombre del impuesto es obligatorio" };
  if (data.amount <= 0) return { error: "El monto debe ser mayor que cero" };
  try {
    await prisma.tax.update({ where: { id }, data });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el impuesto" };
  }
}

export async function setTaxStatus(id: string, status: string) {
  if (status !== "PAID" && status !== "PENDING") {
    return { error: "Estado inválido" };
  }
  try {
    await prisma.tax.update({
      where: { id },
      data: {
        status,
        paidAt: status === "PAID" ? new Date() : null,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el impuesto" };
  }
}

export async function deleteTax(id: string) {
  try {
    await prisma.tax.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el impuesto" };
  }
}

/* ───────────────────────── Caja ───────────────────────── */

export async function openCashSession(formData: FormData) {
  try {
    await autoCloseDueSessions();
    const current = await prisma.cashSession.findFirst({
      where: { closedAt: null },
    });
    if (current) return { error: "Ya hay una caja abierta" };

    const employeeId = str(formData.get("employeeId")) || null;
    const workShiftId = str(formData.get("workShiftId")) || null;
    const mode = str(formData.get("autoCloseMode")) || "NONE";
    let autoCloseAt: Date | null = null;

    if (workShiftId) {
      const shift = await prisma.workShift.findUnique({
        where: { id: workShiftId },
      });
      if (!shift) return { error: "Turno no encontrado" };
      if (mode === "SHIFT") autoCloseAt = shift.endAt;
    }

    if (mode === "AT") {
      autoCloseAt = parseOptionalDate(str(formData.get("autoCloseAt")));
    }

    if (mode === "DAILY") {
      const time = str(formData.get("autoCloseTime")) || "20:00";
      const [hours, minutes] = time.split(":").map(Number);
      const target = new Date();
      target.setHours(
        Number.isFinite(hours) ? hours : 20,
        Number.isFinite(minutes) ? minutes : 0,
        0,
        0
      );
      if (target.getTime() <= Date.now()) {
        target.setDate(target.getDate() + 1);
      }
      autoCloseAt = target;
    }

    await prisma.$transaction(async (tx) => {
      await tx.cashSession.create({
        data: {
          openedAt: new Date(),
          openingCUP: Math.max(0, num(formData.get("openingCUP"))),
          openingUSD: Math.max(0, num(formData.get("openingUSD"))),
          notes: str(formData.get("notes")) || null,
          employeeId,
          workShiftId,
          autoCloseAt,
        },
      });
      if (workShiftId) {
        await tx.workShift.update({
          where: { id: workShiftId },
          data: { status: "ACTIVE" },
        });
      }
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo abrir la caja" };
  }
}

export async function closeCashSession(id: string, formData: FormData) {
  try {
    const session = await prisma.cashSession.findUnique({ where: { id } });
    if (!session) return { error: "Caja no encontrada" };
    if (session.closedAt) return { error: "Esta caja ya está cerrada" };

    await prisma.$transaction(async (tx) => {
      await tx.cashSession.update({
        where: { id },
        data: {
          closedAt: new Date(),
          countedCUP: Math.max(0, num(formData.get("countedCUP"))),
          countedUSD: Math.max(0, num(formData.get("countedUSD"))),
          notes: str(formData.get("notes")) || session.notes,
          autoClosed: false,
        },
      });
      if (session.workShiftId) {
        await tx.workShift.update({
          where: { id: session.workShiftId },
          data: { status: "COMPLETED" },
        });
      }
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo cerrar la caja" };
  }
}

export async function updatePaymentMethodForMovement(
  id: string,
  paymentMethod: PaymentMethod
) {
  if (!isPaymentMethod(paymentMethod)) return { error: "Método inválido" };
  try {
    await prisma.movement.update({ where: { id }, data: { paymentMethod } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el movimiento" };
  }
}
