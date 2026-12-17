"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import {
  type Currency,
  type MovementType,
  type PaymentMethod,
  type ProductType,
  PRODUCT_TYPES,
  isCurrency,
  isPaymentMethod,
} from "@/lib/types";
import {
  applyStockChange,
  applyTransfer,
  ensureInventorySetup,
} from "@/lib/inventory";
import { autoCloseDueSessions } from "@/lib/finance";
import { accrueCurrentTaxes, accrueTaxForPeriod, currentPeriod } from "@/lib/tax";
import {
  aggregateRequirements,
  expandProductRequirements,
  recipeMapOf,
  recipeWouldCycle,
  unitMapOf,
  type RecipeRequirement,
} from "@/lib/recipe-tree";
import { convertQuantity, roundQuantity, unitLabel } from "@/lib/units";
import { currentUsdToCupRate } from "@/lib/auth";
import {
  CASH_DENOMINATIONS,
  buildSalePayment,
  countedFromDenominations,
  denominationFieldName,
  round2,
  type PaymentRowInput,
} from "@/lib/payments";
import { refreshDailySummary } from "@/lib/daily-summary";

const BUSINESS_PATHS = [
  "/",
  "/vender",
  "/ventas",
  "/compras",
  "/perdidas",
  "/elaboracion",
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
  const rawType = str(formData.get("type"));
  const type: ProductType = PRODUCT_TYPES.includes(rawType as ProductType)
    ? (rawType as ProductType)
    : "SIMPLE";
  const initialQuantity = Math.max(0, roundQuantity(num(formData.get("quantity"))));

  try {
    const inventory = await ensureInventorySetup();
    const targetWarehouseId = str(formData.get("warehouseId"));
    const requestedWarehouse = targetWarehouseId
      ? await prisma.warehouse.findUnique({ where: { id: targetWarehouseId } })
      : null;
    const warehouse = requestedWarehouse ?? inventory.main;
    if (warehouse.type === "STORE") {
      return {
        error:
          "El IPV no crea productos: se llena automáticamente con los productos de los demás almacenes.",
      };
    }

    const warehouses = await prisma.warehouse.findMany({
      where: { active: true },
      select: { id: true },
    });

    const product = await prisma.product.create({
      data: {
        name,
        sku: str(formData.get("sku")) || null,
        type,
        unit: str(formData.get("unit")) || null,
        quantity: 0,
        minStock:
          str(formData.get("minStock")) === ""
            ? 5
            : Math.max(0, roundQuantity(num(formData.get("minStock")))),
        costPrice: Math.max(0, num(formData.get("costPrice"))),
        salePrice: Math.max(0, num(formData.get("salePrice"))),
        currency: currencyOf(str(formData.get("currency"))),
        expirationDate: parseOptionalDate(expirationRaw),
        categoryId,
      },
    });

    await prisma.$transaction(async (tx) => {
      // Todos los almacenes (incluido el IPV) reciben el producto en su
      // catálogo con stock 0; el IPV siempre refleja el catálogo global.
      for (const item of warehouses) {
        await tx.stockLevel.upsert({
          where: {
            productId_warehouseId: {
              productId: product.id,
              warehouseId: item.id,
            },
          },
          update: {},
          create: {
            productId: product.id,
            warehouseId: item.id,
            quantity: 0,
          },
        });
      }
      if (initialQuantity > 0) {
        await applyStockChange(tx, {
          productId: product.id,
          warehouseId: warehouse.id,
          delta: initialQuantity,
          type: "ENTRY",
          unitCost: Math.max(0, num(formData.get("costPrice"))),
          referenceType: "PRODUCT",
          referenceId: product.id,
          notes: "Saldo inicial al crear el producto",
        });
      }
    });

    revalidateBusiness();
    return { ok: true, id: product.id };
  } catch {
    return { error: "No se pudo crear el producto (¿SKU duplicado?)" };
  }
}

export async function updateProduct(id: string, formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };

  const rawType = str(formData.get("type"));

  try {
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) return { error: "Producto no encontrado" };

    await prisma.product.update({
      where: { id },
      data: {
        name,
        sku: str(formData.get("sku")) || null,
        type: PRODUCT_TYPES.includes(rawType as ProductType)
          ? rawType
          : existing.type,
        unit: str(formData.get("unit")) || null,
        minStock:
          str(formData.get("minStock")) === ""
            ? 5
            : Math.max(0, roundQuantity(num(formData.get("minStock")))),
        costPrice: Math.max(0, num(formData.get("costPrice"))),
        salePrice: Math.max(0, num(formData.get("salePrice"))),
        currency: currencyOf(str(formData.get("currency"))),
        expirationDate: parseOptionalDate(str(formData.get("expirationDate"))),
        categoryId: str(formData.get("categoryId")) || null,
      },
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

type RecipeItemInput = {
  productId: string;
  quantity: number;
  unit: string | null;
};

function parseRecipeItems(formData: FormData): RecipeItemInput[] {
  const productIds = formData.getAll("itemProductId").map(String);
  const quantities = formData.getAll("itemQuantity").map(Number);
  const units = formData.getAll("itemUnit").map(String);
  const items: RecipeItemInput[] = [];

  productIds.forEach((productId, index) => {
    if (!productId) return;
    const rawQuantity = quantities[index] ?? 0;
    const quantity = roundQuantity(rawQuantity, 6);
    if (!Number.isFinite(quantity) || quantity <= 0) return;
    const unitRaw = (units[index] ?? "").trim();
    items.push({ productId, quantity, unit: unitRaw || null });
  });

  return items;
}

async function saveRecipe(id: string | null, formData: FormData) {
  const name = str(formData.get("name"));
  const productId = str(formData.get("productId"));
  const warehouseId = str(formData.get("warehouseId"));
  const notes = str(formData.get("notes")) || null;
  const active = str(formData.get("active")) !== "false";
  const rawItems = parseRecipeItems(formData);

  if (!name) return { error: "Ponle nombre a la ficha técnica." };
  if (!productId) return { error: "Selecciona el producto elaborado." };
  if (!warehouseId) return { error: "Selecciona el almacén de insumos." };
  if (rawItems.length === 0) {
    return { error: "Agrega al menos un insumo a la ficha técnica." };
  }
  if (rawItems.some((item) => item.productId === productId)) {
    return { error: "Un producto no puede consumirse a sí mismo." };
  }

  try {
    const [product, warehouse, allProducts, allRecipes] = await Promise.all([
      prisma.product.findUnique({ where: { id: productId } }),
      prisma.warehouse.findUnique({ where: { id: warehouseId } }),
      prisma.product.findMany({
        select: { id: true, name: true, unit: true, costPrice: true, currency: true },
      }),
      prisma.recipe.findMany({ include: { items: true } }),
    ]);

    if (!product) return { error: "Producto elaborado no encontrado." };
    if (!warehouse) return { error: "Almacén de insumos no encontrado." };

    const productById = new Map(allProducts.map((item) => [item.id, item]));
    const unitByProduct = unitMapOf(allProducts);
    const inputs = rawItems
      .map((item) => productById.get(item.productId))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (inputs.length !== rawItems.length) {
      return { error: "Uno de los insumos ya no existe." };
    }
    if (inputs.some((input) => input.currency !== product.currency)) {
      return {
        error:
          "Todos los insumos deben estar en la misma moneda que el producto elaborado.",
      };
    }

    const mergedItems = new Map<string, RecipeItemInput>();
    for (const item of rawItems) {
      const inputProduct = productById.get(item.productId)!;
      const itemUnit = item.unit ?? inputProduct.unit;
      const inProductUnit = convertQuantity(
        item.quantity,
        itemUnit,
        inputProduct.unit
      );
      if (inProductUnit === null) {
        return {
          error: `La unidad "${unitLabel(itemUnit)}" no es compatible con "${inputProduct.name}" (se mide en ${unitLabel(inputProduct.unit)}).`,
        };
      }
      const existing = mergedItems.get(item.productId);
      if (existing) {
        const existingUnit = existing.unit ?? inputProduct.unit;
        const existingInProductUnit =
          convertQuantity(existing.quantity, existingUnit, inputProduct.unit) ??
          existing.quantity;
        const totalInProductUnit = roundQuantity(
          existingInProductUnit + inProductUnit,
          6
        );
        const back = convertQuantity(
          totalInProductUnit,
          inputProduct.unit,
          existingUnit
        );
        existing.quantity = roundQuantity(back ?? totalInProductUnit, 6);
      } else {
        mergedItems.set(item.productId, { ...item });
      }
    }
    const items = [...mergedItems.values()];

    const recipeByProduct = recipeMapOf(
      allRecipes.map((recipe) => ({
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
    if (recipeWouldCycle(productId, items, recipeByProduct)) {
      return {
        error:
          "La ficha genera un ciclo: un insumo termina dependiendo de este mismo producto.",
      };
    }

    const conflict = await prisma.recipe.findFirst({
      where: { productId, NOT: id ? { id } : undefined },
    });
    if (conflict) {
      return {
        error: "Ese producto ya tiene una ficha técnica. Edita la existente.",
      };
    }

    const requirements: RecipeRequirement[] = [];
    for (const item of items) {
      const inputProduct = productById.get(item.productId)!;
      const normalized = convertQuantity(
        item.quantity,
        item.unit ?? inputProduct.unit,
        inputProduct.unit
      );
      const quantity = normalized === null ? item.quantity : normalized;
      const subRecipe = recipeByProduct.get(item.productId);
      if (subRecipe?.active) {
        requirements.push(
          ...expandProductRequirements(
            item.productId,
            quantity,
            recipeByProduct,
            unitByProduct,
            new Set([productId])
          )
        );
      } else {
        requirements.push({
          productId: item.productId,
          warehouseId,
          quantity,
        });
      }
    }
    const cost = aggregateRequirements(requirements).reduce((acc, item) => {
      const input = productById.get(item.productId);
      return acc + item.quantity * Number(input?.costPrice ?? 0);
    }, 0);

    await prisma.$transaction(async (tx) => {
      const recipeData = {
        name,
        productId,
        warehouseId,
        notes,
        active,
      };
      const recipe = id
        ? await tx.recipe.update({
            where: { id },
            data: recipeData,
          })
        : await tx.recipe.create({ data: recipeData });

      await tx.recipeItem.deleteMany({ where: { recipeId: recipe.id } });
      await tx.recipeItem.createMany({
        data: items.map((item) => ({
          recipeId: recipe.id,
          productId: item.productId,
          quantity: item.quantity,
          unit: item.unit,
        })),
      });

      await tx.product.update({
        where: { id: productId },
        data: {
          type: "ELABORATED",
          ...(cost > 0
            ? { costPrice: Math.round(cost * 100) / 100 }
            : {}),
        },
      });
    });

    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo guardar la ficha técnica." };
  }
}

export async function createRecipe(formData: FormData) {
  return saveRecipe(null, formData);
}

export async function updateRecipe(id: string, formData: FormData) {
  return saveRecipe(id, formData);
}

export async function deleteRecipe(id: string) {
  try {
    await prisma.recipe.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar la ficha técnica." };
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

export async function updateCategory(id: string, formData: FormData) {
  const name = str(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.category.update({ where: { id }, data: { name } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar la categoría (¿nombre repetido?)" };
  }
}

export async function deleteCategory(id: string) {
  try {
    const products = await prisma.product.count({ where: { categoryId: id } });
    if (products > 0) {
      return {
        error: `No se puede eliminar: ${products} producto(s) usan esta categoría.`,
      };
    }
    await prisma.category.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar la categoría" };
  }
}

type ItemInput = { productId: string; quantity: number; unitPrice: number };

function parseItems(formData: FormData): ItemInput[] {
  const productIds = formData.getAll("productId").map(String);
  const quantities = formData.getAll("quantity").map(Number);
  const prices = formData.getAll("unitPrice").map(Number);

  const merged = new Map<string, ItemInput>();
  productIds.forEach((productId, i) => {
    const quantity = roundQuantity(quantities[i] ?? 0, 6);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0) return;
    const existing = merged.get(productId);
    const price = Number.isFinite(prices[i]) ? prices[i] : 0;
    if (existing) {
      existing.quantity = roundQuantity(existing.quantity + quantity, 6);
      if (price > 0) existing.unitPrice = price;
    } else {
      merged.set(productId, { productId, quantity, unitPrice: price });
    }
  });

  return [...merged.values()];
}

function paymentForSale(raw: string): PaymentMethod {
  return isPaymentMethod(raw) ? raw : "CASH";
}

function optionalNumber(formData: FormData, key: string): number | undefined {
  const raw = str(formData.get(key));
  if (raw === "") return undefined;
  const value = parseFloat(raw.replace(",", "."));
  return Number.isFinite(value) ? value : undefined;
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

  const rawAttachment = str(formData.get("attachment"));
  const attachment =
    rawAttachment.startsWith("data:image/") && rawAttachment.length < 4_000_000
      ? rawAttachment
      : null;
  const attachmentName = attachment
    ? str(formData.get("attachmentName")) || "comprobante"
    : null;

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
    const fallbackRate = await currentUsdToCupRate();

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

      const requiredIds = new Set<string>();
      const [activeRecipes, saleUnitProducts] =
        type === "SALE"
          ? await Promise.all([
              tx.recipe.findMany({
                where: { active: true },
                include: { items: true },
              }),
              tx.product.findMany({ select: { id: true, unit: true } }),
            ])
          : [[], []];
      const unitByProduct = unitMapOf(saleUnitProducts);
      const recipeByProduct = recipeMapOf(
        activeRecipes.map((recipe) => ({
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
      const productionPlans = new Map<
        string,
        { requirements: RecipeRequirement[]; producible: number }
      >();
      if (type === "SALE") {
        for (const product of products) {
          const recipe = recipeByProduct.get(product.id);
          if (!recipe?.active) continue;
          const requirements = expandProductRequirements(
            product.id,
            1,
            recipeByProduct,
            unitByProduct
          );
          productionPlans.set(product.id, { requirements, producible: 0 });
          for (const requirement of requirements) {
            requiredIds.add(requirement.productId);
          }
        }
      }
      const recipeLevels =
        requiredIds.size > 0
          ? await tx.stockLevel.findMany({
              where: { productId: { in: [...requiredIds] } },
            })
          : [];
      const levelKey = (productId: string, warehouseId: string) =>
        `${warehouseId}:${productId}`;
      const levelMap = new Map(
        recipeLevels.map((level) => [
          levelKey(level.productId, level.warehouseId),
          level.quantity,
        ])
      );

      const detailed = items.map((item) => {
        const product = byId.get(item.productId);
        if (!product) throw new Error("Producto no encontrado");
        if (product.currency !== currency) {
          throw new Error(
            `"${product.name}" está en ${product.currency}. Cambia la moneda del movimiento a ${product.currency}.`
          );
        }
        const storeStock =
          product.stockLevels.find(
            (level) => level.warehouseId === warehouseId
          )?.quantity ?? 0;

        const plan = productionPlans.get(product.id);
        let producible = 0;
        if (plan && plan.requirements.length > 0) {
          producible = Math.min(
            ...plan.requirements.map((requirement) => {
              const available =
                levelMap.get(
                  levelKey(requirement.productId, requirement.warehouseId)
                ) ?? 0;
              return Math.floor(
                available / Math.max(0.0001, requirement.quantity) + 1e-9
              );
            })
          );
          if (!Number.isFinite(producible)) producible = 0;
          plan.producible = Math.max(0, producible);
        }

        const available = roundQuantity(
          storeStock + Math.max(0, producible),
          6
        );
        if (
          (type === "SALE" || type === "LOSS") &&
          available + 1e-9 < item.quantity
        ) {
          const recipeHint =
            type === "SALE" && producible > 0
              ? ` (${storeStock} en IPV + ${producible} elaborables)`
              : "";
          throw new Error(
            `Stock insuficiente de "${product.name}" en ${warehouse.name}${recipeHint}. Disponible: ${available}.`
          );
        }
        const fallback =
          type === "SALE" ? Number(product.salePrice) : Number(product.costPrice);
        const unitPrice = item.unitPrice > 0 ? item.unitPrice : fallback;
        return { ...item, unitPrice, product, storeStock, plan };
      });

      const total = detailed.reduce(
        (acc, item) => acc + item.quantity * item.unitPrice,
        0
      );

      let paidAmount = total;
      let paymentRow: PaymentRowInput | null = null;
      if (type === "SALE") {
        const built = buildSalePayment({
          method: paymentMethod,
          currency,
          total,
          paidAmountRaw: num(formData.get("paidAmount")),
          mixedCashPercentRaw: optionalNumber(formData, "mixedCashPercent"),
          mixedTransferPercentRaw: optionalNumber(formData, "mixedTransferPercent"),
          dualUsdRaw: optionalNumber(formData, "dualUsdAmount"),
          dualCupRaw: optionalNumber(formData, "dualCupAmount"),
          exchangeRateRaw: optionalNumber(formData, "exchangeRate"),
          fallbackRate,
        });
        if ("error" in built) throw new Error(built.error);
        paidAmount = built.paidAmount;
        if (
          (paymentMethod === "CREDIT" || status === "OPEN") &&
          paidAmount > total + 0.001
        ) {
          throw new Error(
            "El adelanto no puede ser mayor que el total de la venta."
          );
        }
        paymentRow = built.row;
      } else if (type === "PURCHASE") {
        paidAmount = total;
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
          attachment,
          attachmentName,
          paidAmount: round2(paidAmount),
          customerId: type === "SALE" ? customerId : null,
          supplierId,
          employeeId,
          warehouseId,
          cashSessionId,
          payments:
            type === "SALE" && paymentRow
              ? { create: [{ ...paymentRow }] }
              : undefined,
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

        if (type === "SALE" && item.plan) {
          const fromStock = Math.min(item.quantity, item.storeStock);
          const toProduce = item.quantity - fromStock;
          if (toProduce > 0) {
            const requirements = aggregateRequirements(
              expandProductRequirements(
                item.product.id,
                toProduce,
                recipeByProduct,
                unitByProduct
              )
            );
            for (const requirement of requirements) {
              await applyStockChange(tx, {
                productId: requirement.productId,
                warehouseId: requirement.warehouseId,
                delta: -requirement.quantity,
                type: "PRODUCTION",
                unitCost: 0,
                referenceType: "MOVEMENT",
                referenceId: movement.id,
                notes: `Insumo para ${toProduce} × ${item.product.name}`,
                employeeId,
                date,
              });
            }
            await applyStockChange(tx, {
              productId: item.productId,
              warehouseId,
              delta: toProduce,
              type: "PRODUCTION",
              unitCost: Number(item.product.costPrice),
              referenceType: "MOVEMENT",
              referenceId: movement.id,
              notes: `Elaboración al momento de ${toProduce} × ${item.product.name}`,
              employeeId,
              date,
            });
          }
        }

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

    await refreshDailySummary(date);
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
    const fallbackRate = await currentUsdToCupRate();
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
    const [products, allRecipes, allUnitProducts] = await Promise.all([
      prisma.product.findMany({
        where: { id: { in: productIds } },
        include: { stockLevels: true },
      }),
      prisma.recipe.findMany({ include: { items: true } }),
      prisma.product.findMany({ select: { id: true, unit: true } }),
    ]);
    const byId = new Map(products.map((product) => [product.id, product]));
    const unitByProduct = unitMapOf(allUnitProducts);
    const recipeByProduct = recipeMapOf(
      allRecipes.map((recipe) => ({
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
          const product = byId.get(productId);
          if (!recipeByProduct.get(productId)?.active) {
            const name = product?.name ?? "producto";
            return {
              error: `No hay suficiente IPV de "${name}" para agregar esa cantidad.`,
            };
          }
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

    let paidAmount = round2(total);
    let paymentRow: PaymentRowInput | null = null;
    if (status === "CANCELLED") {
      paidAmount = 0;
    } else {
      const built = buildSalePayment({
        method: status === "OPEN" ? "CREDIT" : paymentMethod,
        currency: movement.currency as "CUP" | "USD",
        total,
        paidAmountRaw: num(formData.get("paidAmount")),
        mixedCashPercentRaw: optionalNumber(formData, "mixedCashPercent"),
        mixedTransferPercentRaw: optionalNumber(formData, "mixedTransferPercent"),
        dualUsdRaw: optionalNumber(formData, "dualUsdAmount"),
        dualCupRaw: optionalNumber(formData, "dualCupAmount"),
        exchangeRateRaw: optionalNumber(formData, "exchangeRate"),
        fallbackRate,
      });
      if ("error" in built) return { error: built.error };
      paidAmount = built.paidAmount;
      if (
        (status === "OPEN" ||
          paymentMethod === "CREDIT") &&
        paidAmount > total + 0.001
      ) {
        return {
          error: "El adelanto no puede ser mayor que el total de la venta.",
        };
      }
      paymentRow = built.row;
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
          const recipe = recipeByProduct.get(productId);
          if (delta > 0 && recipe?.active) {
            const requirements = aggregateRequirements(
              expandProductRequirements(
                productId,
                delta,
                recipeByProduct,
                unitByProduct
              )
            );
            for (const requirement of requirements) {
              await applyStockChange(tx, {
                productId: requirement.productId,
                warehouseId: requirement.warehouseId,
                delta: -requirement.quantity,
                type: "PRODUCTION",
                unitCost: 0,
                referenceType: "MOVEMENT",
                referenceId: movement.id,
                notes: `Insumo para ${delta} × ${product.name} (edición)`,
                employeeId,
              });
            }
            await applyStockChange(tx, {
              productId,
              warehouseId: storeId,
              delta,
              type: "PRODUCTION",
              unitCost: Number(product.costPrice),
              referenceType: "MOVEMENT",
              referenceId: movement.id,
              notes: `Elaboración al editar venta de ${product.name}`,
              employeeId,
            });
          }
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

      await tx.movementPayment.deleteMany({ where: { movementId: id } });
      if (status !== "CANCELLED" && paymentRow) {
        await tx.movementPayment.create({
          data: { movementId: id, ...paymentRow },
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
          paymentMethod:
            status === "OPEN"
              ? "CREDIT"
              : status === "CANCELLED"
                ? movement.paymentMethod
                : paymentMethod,
          paidAmount: round2(paidAmount),
        },
      });

      return { ok: true };
    });

    await refreshDailySummary(movement.date);
    await refreshDailySummary(parseDate(str(formData.get("date"))));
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
      await tx.movementPayment.deleteMany({ where: { movementId: id } });
      await tx.movement.update({
        where: { id },
        data: { status: "CANCELLED", paidAmount: 0 },
      });
    });

    await refreshDailySummary(movement.date);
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

    await refreshDailySummary(movement.date);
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
    await refreshDailySummary(date);
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo registrar el pago" };
  }
}

export async function deleteCustomerPayment(id: string) {
  try {
    const payment = await prisma.customerPayment.findUnique({
      where: { id },
      select: { date: true },
    });
    await prisma.customerPayment.delete({ where: { id } });
    if (payment) await refreshDailySummary(payment.date);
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
    await refreshDailySummary(date);
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo registrar el gasto" };
  }
}

export async function deleteExpense(id: string) {
  try {
    const expense = await prisma.expense.findUnique({
      where: { id },
      select: { date: true },
    });
    await prisma.expense.delete({ where: { id } });
    if (expense) await refreshDailySummary(expense.date);
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el gasto" };
  }
}

/* ───────────────────────── Almacenes ───────────────────────── */

function warehouseTypeOf(raw: string) {
  return raw === "STORE" || raw === "PRODUCTION" ? raw : "WAREHOUSE";
}

export async function createWarehouse(formData: FormData) {
  const name = str(formData.get("name"));
  const type = warehouseTypeOf(str(formData.get("type")));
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
  const type = warehouseTypeOf(str(formData.get("type")));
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
  const quantity = roundQuantity(num(formData.get("quantity")), 6);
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
    if (!level || level.quantity + 1e-9 < quantity) {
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

type ProduceInput = {
  productId: string;
  productionWarehouseId: string;
  storeWarehouseId: string;
  quantity: number;
  notes?: string | null;
  employeeId?: string | null;
  date?: Date;
};

/**
 * Elabora N unidades de un producto con ficha técnica activa.
 * Descuenta los insumos del almacén de producción y deja el producto
 * terminado listo para vender en el almacén de destino (IPV).
 */
export async function produceProduct(input: ProduceInput): Promise<{ ok?: boolean; error?: string; produced?: number; maxProducible?: number }> {
  const { productId, productionWarehouseId, storeWarehouseId, quantity, notes, employeeId, date } = input;
  if (!productId || !productionWarehouseId || !storeWarehouseId) {
    return { error: "Selecciona producto y almacenes." };
  }
  if (productionWarehouseId === storeWarehouseId) {
    return { error: "El almacén de insumos y el destino deben ser diferentes." };
  }
  if (quantity <= 0) return { error: "La cantidad debe ser mayor que cero." };

  try {
    return await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) return { error: "Producto no encontrado" };

      const [allRecipes, allLevels, allUnitProducts] = await Promise.all([
        tx.recipe.findMany({ include: { items: true } }),
        tx.stockLevel.findMany({
          select: { productId: true, warehouseId: true, quantity: true },
        }),
        tx.product.findMany({ select: { id: true, unit: true } }),
      ]);
      const unitByProduct = unitMapOf(allUnitProducts);
      const recipeByProduct = recipeMapOf(
        allRecipes.map((item) => ({
          id: item.id,
          productId: item.productId,
          warehouseId: item.warehouseId,
          active: item.active,
          productUnit: unitByProduct.get(item.productId) ?? null,
          items: item.items.map((component) => ({
            productId: component.productId,
            quantity: component.quantity,
            unit: component.unit,
          })),
        }))
      );
      const recipe = recipeByProduct.get(productId);
      if (!recipe || !recipe.active) {
        return { error: "El producto no tiene una ficha técnica activa." };
      }

      const requirements = aggregateRequirements(
        expandProductRequirements(productId, 1, recipeByProduct, unitByProduct)
      );
      if (requirements.length === 0) {
        return { error: "La ficha técnica no tiene insumos válidos." };
      }
      const levelMap = new Map(
        allLevels.map((level) => [
          `${level.warehouseId}:${level.productId}`,
          level.quantity,
        ])
      );

      let maxProducible = Infinity;
      for (const requirement of requirements) {
        const available =
          levelMap.get(
            `${requirement.warehouseId}:${requirement.productId}`
          ) ?? 0;
        maxProducible = Math.min(
          maxProducible,
          Math.floor(available / Math.max(0.0001, requirement.quantity) + 1e-9)
        );
      }
      if (!Number.isFinite(maxProducible) || maxProducible <= 0) {
        return {
          error: "No hay insumos suficientes para elaborar ni una unidad.",
          maxProducible: 0,
        };
      }

      const toProduce = Math.min(quantity, maxProducible);
      const noteSuffix = notes?.trim() ? ` · ${notes.trim()}` : "";

      for (const requirement of requirements) {
        await applyStockChange(tx, {
          productId: requirement.productId,
          warehouseId: requirement.warehouseId,
          delta: -(requirement.quantity * toProduce),
          type: "PRODUCTION",
          unitCost: 0,
          referenceType: "PRODUCTION",
          notes: `Insumo para ${toProduce} × ${product.name}${noteSuffix}`,
          employeeId,
          date,
        });
      }

      await applyStockChange(tx, {
        productId,
        warehouseId: storeWarehouseId,
        delta: toProduce,
        type: "PRODUCTION",
        unitCost: Number(product.costPrice),
        referenceType: "PRODUCTION",
        notes: `Producto elaborado listo para vender: ${toProduce} × ${product.name}${noteSuffix}`,
        employeeId,
        date,
      });

      return { ok: true, produced: toProduce, maxProducible };
    });
  } catch {
    return { error: "No se pudo elaborar el producto" };
  }
}

export async function adjustWarehouseStock(formData: FormData) {
  const productId = str(formData.get("productId"));
  const warehouseId = str(formData.get("warehouseId"));
  const kind = str(formData.get("kind")) === "EXIT" ? "EXIT" : "ENTRY";
  const quantity = roundQuantity(num(formData.get("quantity")), 6);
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
      if (!level || level.quantity + 1e-9 < quantity) {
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

/* ───────────────────────── Roles del equipo ───────────────────────── */

function roleData(formData: FormData) {
  const areas = str(formData.get("areas"))
    .split(/[,\n]/)
    .map((area) => area.trim())
    .filter(Boolean);
  return {
    name: str(formData.get("name")),
    salary: Math.max(0, num(formData.get("salary"))),
    salaryCurrency: currencyOf(str(formData.get("salaryCurrency"))),
    areas: [...new Set(areas)].join(", "),
    active: str(formData.get("active")) !== "false",
    notes: str(formData.get("notes")) || null,
  };
}

export async function createEmployeeRole(formData: FormData) {
  const data = roleData(formData);
  if (!data.name) return { error: "El nombre del rol o cargo es obligatorio" };
  try {
    await prisma.employeeRole.create({ data });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el rol (¿ya existe uno con ese nombre?)" };
  }
}

export async function updateEmployeeRole(id: string, formData: FormData) {
  const data = roleData(formData);
  if (!data.name) return { error: "El nombre del rol o cargo es obligatorio" };
  try {
    await prisma.employeeRole.update({ where: { id }, data });
    // Mantiene sincronizados cargo y salario de los empleados que usan el rol.
    await prisma.employee.updateMany({
      where: { roleId: id },
      data: {
        position: data.name,
        salary: data.salary,
        salaryCurrency: data.salaryCurrency,
      },
    });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el rol" };
  }
}

export async function deleteEmployeeRole(id: string) {
  try {
    const linked = await prisma.employee.count({ where: { roleId: id } });
    if (linked > 0) {
      return {
        error: `No se puede eliminar: ${linked} empleado(s) tienen este rol. Puedes desactivarlo.`,
      };
    }
    await prisma.employeeRole.delete({ where: { id } });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el rol" };
  }
}

/* ───────────────────────── Empleados ───────────────────────── */

function employeeData(formData: FormData) {
  return {
    name: str(formData.get("name")),
    roleId: str(formData.get("roleId")) || null,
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

async function resolveEmployeeData(formData: FormData) {
  const data = employeeData(formData);
  if (!data.roleId) return { data };
  const role = await prisma.employeeRole.findUnique({
    where: { id: data.roleId },
  });
  if (!role) return { error: "El rol seleccionado ya no existe." };
  return {
    data: {
      ...data,
      position: role.name,
      salary: Number(role.salary),
      salaryCurrency: role.salaryCurrency,
    },
  };
}

export async function createEmployee(formData: FormData) {
  const resolved = await resolveEmployeeData(formData);
  if (resolved.error || !resolved.data) {
    return { error: resolved.error ?? "Datos inválidos" };
  }
  if (!resolved.data.name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.employee.create({ data: resolved.data });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el empleado" };
  }
}

export async function updateEmployee(id: string, formData: FormData) {
  const resolved = await resolveEmployeeData(formData);
  if (resolved.error || !resolved.data) {
    return { error: resolved.error ?? "Datos inválidos" };
  }
  if (!resolved.data.name) return { error: "El nombre es obligatorio" };
  try {
    await prisma.employee.update({ where: { id }, data: resolved.data });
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
  const employeeIds = [
    ...new Set(
      formData
        .getAll("employeeId")
        .map((value) => String(value))
        .filter(Boolean)
    ),
  ];
  const startAt = parseOptionalDate(str(formData.get("startAt")));
  const endAt = parseOptionalDate(str(formData.get("endAt")));
  const status = ["SCHEDULED", "ACTIVE", "COMPLETED", "ABSENT"].includes(
    str(formData.get("status"))
  )
    ? str(formData.get("status"))
    : "SCHEDULED";

  if (employeeIds.length === 0) {
    return { error: "Selecciona al menos un empleado." };
  }
  if (!startAt || !endAt) return { error: "Indica inicio y fin del turno." };
  if (endAt <= startAt) {
    return { error: "El fin del turno debe ser posterior al inicio." };
  }

  try {
    const found = await prisma.employee.count({
      where: { id: { in: employeeIds } },
    });
    if (found !== employeeIds.length) {
      return { error: "Uno de los empleados seleccionados ya no existe." };
    }
    const notes = str(formData.get("notes")) || null;
    await prisma.workShift.createMany({
      data: employeeIds.map((employeeId) => ({
        employeeId,
        startAt,
        endAt,
        status,
        notes,
      })),
    });
    revalidateBusiness();
    return { ok: true, created: employeeIds.length };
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
  const employeeId = str(formData.get("employeeId"));
  try {
    await prisma.workShift.update({
      where: { id },
      data: {
        ...(employeeId ? { employeeId } : {}),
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
  const rawFrequency = str(formData.get("frequency"));
  const frequency = ["DAILY", "MONTHLY", "QUARTERLY", "YEARLY", "ONE_TIME"].includes(
    rawFrequency
  )
    ? rawFrequency
    : "MONTHLY";
  const rawMethod = str(formData.get("method"));
  const method = rawMethod === "PERCENT" ? "PERCENT" : "FIXED";
  const rawBase = str(formData.get("base"));
  const base = ["SALES", "PROFIT", "PAYROLL", "PRODUCT"].includes(rawBase)
    ? rawBase
    : "SALES";
  const rawDueDay = Math.round(num(formData.get("dueDay")));

  return {
    name: str(formData.get("name")),
    amount: Math.max(0, num(formData.get("amount"))),
    currency: currencyOf(str(formData.get("currency"))),
    frequency,
    dueDate: parseDate(str(formData.get("dueDate"))),
    periodLabel: str(formData.get("periodLabel")) || null,
    notes: str(formData.get("notes")) || null,
    autoApply: str(formData.get("autoApply")) === "true",
    method,
    base,
    rate: Math.max(0, num(formData.get("rate"))),
    dueDay:
      Number.isFinite(rawDueDay) && rawDueDay > 0 ? Math.min(60, rawDueDay) : 10,
    productId: str(formData.get("productId")) || null,
  };
}

function validateTax(data: ReturnType<typeof taxData>) {
  if (!data.name) return "El nombre del impuesto es obligatorio";
  if (data.method === "FIXED" && data.amount <= 0) {
    return "Un impuesto de monto fijo debe ser mayor que cero";
  }
  if (data.method === "PERCENT" && data.rate <= 0) {
    return "Define el porcentaje que se aplicará";
  }
  if (data.base === "PRODUCT" && !data.productId) {
    return "Selecciona el producto sobre el que se calcula";
  }
  return null;
}

export async function createTax(formData: FormData) {
  const data = taxData(formData);
  const error = validateTax(data);
  if (error) return { error };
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
  const error = validateTax(data);
  if (error) return { error };
  try {
    await prisma.tax.update({ where: { id }, data });
    revalidateBusiness();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el impuesto" };
  }
}

export async function generateTaxAccruals() {
  try {
    const result = await accrueCurrentTaxes();
    revalidateBusiness();
    return {
      ok: true,
      success:
        result.created > 0
          ? `Se generaron ${result.created} obligaciones del período.`
          : "Las obligaciones del período ya estaban generadas.",
    };
  } catch {
    return { error: "No se pudieron generar las obligaciones" };
  }
}

export async function generateTaxAccrualForRule(id: string) {
  try {
    const rule = await prisma.tax.findUnique({ where: { id } });
    if (!rule || !rule.autoApply || rule.sourceTaxId) {
      return { error: "Esta no es una regla automática." };
    }
    const period = currentPeriod(rule.frequency);
    if (!period) return { error: "Esta frecuencia no genera períodos." };
    const tax = await accrueTaxForPeriod(rule.id, period);
    revalidateBusiness();
    return tax
      ? { ok: true, success: `Obligación de ${period.label} generada.` }
      : {
          error:
            "No hay una base gravable todavía o el período ya fue generado.",
        };
  } catch {
    return { error: "No se pudo generar la obligación" };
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

    const rawDenominations = new Map<
      string,
      { currency: "CUP" | "USD"; denomination: number; quantity: number }
    >();
    let hasDenominationInput = false;
    for (const currency of ["CUP", "USD"] as const) {
      for (const denomination of CASH_DENOMINATIONS[currency]) {
        const field = denominationFieldName(currency, denomination);
        const raw = str(formData.get(field));
        if (raw === "") continue;
        const quantity = Math.max(0, Math.trunc(parseFloat(raw) || 0));
        hasDenominationInput = true;
        if (quantity > 0) {
          rawDenominations.set(`${currency}:${denomination}`, {
            currency,
            denomination,
            quantity,
          });
        }
      }
    }
    const denominationRows = [...rawDenominations.values()];
    const countedCUP = hasDenominationInput
      ? countedFromDenominations(denominationRows, "CUP")
      : round2(Math.max(0, num(formData.get("countedCUP"))));
    const countedUSD = hasDenominationInput
      ? countedFromDenominations(denominationRows, "USD")
      : round2(Math.max(0, num(formData.get("countedUSD"))));

    await prisma.$transaction(async (tx) => {
      await tx.cashSession.update({
        where: { id },
        data: {
          closedAt: new Date(),
          countedCUP,
          countedUSD,
          notes: str(formData.get("notes")) || session.notes,
          autoClosed: false,
        },
      });
      if (hasDenominationInput) {
        await tx.cashDenominationCount.deleteMany({
          where: { cashSessionId: id },
        });
        if (denominationRows.length > 0) {
          await tx.cashDenominationCount.createMany({
            data: denominationRows.map((row) => ({
              cashSessionId: id,
              currency: row.currency,
              denomination: row.denomination,
              quantity: row.quantity,
            })),
          });
        }
      }
      if (session.workShiftId) {
        await tx.workShift.update({
          where: { id: session.workShiftId },
          data: { status: "COMPLETED" },
        });
      }
    });
    await refreshDailySummary(new Date());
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
