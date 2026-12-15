import { convertQuantity, roundQuantity } from "@/lib/units";

/**
 * Utilidades puras para expandir fichas técnicas anidadas.
 *
 * Una receta puede usar como insumo otro producto elaborado que tenga su
 * propia ficha técnica. En ese caso el insumo se expande recursivamente en
 * los componentes de su subreceta y cada componente se descuenta del almacén
 * definido en la ficha que lo introduce.
 *
 * Las cantidades de cada insumo se convierten de la unidad elegida en la ficha
 * a la unidad de stock del producto (por ejemplo 120 g de harina -> 0.12 kg).
 */

export type RecipeNode = {
  id: string;
  name?: string;
  productId: string;
  warehouseId: string;
  active: boolean;
  productUnit?: string | null;
  items: { productId: string; quantity: number; unit?: string | null }[];
};

export type RecipeRequirement = {
  productId: string;
  warehouseId: string;
  quantity: number;
};

export type UnitByProduct = Map<string, string | null>;

export function recipeMapOf(recipes: RecipeNode[]) {
  const map = new Map<string, RecipeNode>();
  for (const recipe of recipes) map.set(recipe.productId, recipe);
  return map;
}

export function unitMapOf(
  products: { id: string; unit?: string | null }[]
): UnitByProduct {
  return new Map(products.map((product) => [product.id, product.unit ?? null]));
}

/**
 * Expande los insumos necesarios para elaborar `quantity` unidades de un
 * producto. Las cantidades devueltas quedan expresadas en la unidad de stock
 * de cada insumo (la de su producto) y en el almacén definido por la ficha
 * que lo introdujo.
 */
export function expandProductRequirements(
  productId: string,
  quantity: number,
  recipeByProduct: Map<string, RecipeNode>,
  unitByProduct: UnitByProduct = new Map(),
  visited: Set<string> = new Set()
): RecipeRequirement[] {
  const recipe = recipeByProduct.get(productId);
  if (!recipe || !recipe.active || quantity <= 0) return [];

  const nextVisited = new Set(visited);
  nextVisited.add(productId);

  const requirements: RecipeRequirement[] = [];
  for (const item of recipe.items) {
    const itemProduct = recipeByProduct.get(item.productId);
    const targetUnit =
      unitByProduct.get(item.productId) ?? itemProduct?.productUnit ?? null;
    const sourceUnit = item.unit ?? targetUnit;
    const converted = convertQuantity(item.quantity, sourceUnit, targetUnit);
    // Si la unidad guardada es incompatible (datos antiguos), se usa tal cual
    // para no romper las fichas existentes.
    const perUnit = converted === null ? item.quantity : converted;
    const amount = roundQuantity(perUnit * quantity, 6);
    if (amount <= 0) continue;
    const subRecipe = recipeByProduct.get(item.productId);
    if (subRecipe?.active && !nextVisited.has(item.productId)) {
      requirements.push(
        ...expandProductRequirements(
          item.productId,
          amount,
          recipeByProduct,
          unitByProduct,
          nextVisited
        )
      );
    } else {
      requirements.push({
        productId: item.productId,
        warehouseId: recipe.warehouseId,
        quantity: amount,
      });
    }
  }
  return requirements;
}

export function aggregateRequirements(requirements: RecipeRequirement[]) {
  const merged = new Map<string, RecipeRequirement>();
  for (const requirement of requirements) {
    const key = `${requirement.warehouseId}:${requirement.productId}`;
    const existing = merged.get(key);
    if (existing) existing.quantity = roundQuantity(existing.quantity + requirement.quantity, 6);
    else merged.set(key, { ...requirement });
  }
  return [...merged.values()];
}

/**
 * Insumos agregados (en unidad de stock) necesarios para elaborar 1 unidad.
 */
export function recipeRequirementsForOne(
  productId: string,
  recipeByProduct: Map<string, RecipeNode>,
  unitByProduct: UnitByProduct = new Map()
): RecipeRequirement[] {
  return aggregateRequirements(
    expandProductRequirements(productId, 1, recipeByProduct, unitByProduct)
  );
}

export function maxProducibleFromRequirements(
  requirements: RecipeRequirement[],
  stockOf: (productId: string, warehouseId: string) => number
): number {
  if (requirements.length === 0) return 0;
  let max = Infinity;
  for (const requirement of requirements) {
    if (requirement.quantity <= 0) continue;
    const available = stockOf(requirement.productId, requirement.warehouseId);
    const can = Math.floor(available / requirement.quantity + 1e-9);
    max = Math.min(max, can);
  }
  return Number.isFinite(max) ? Math.max(0, max) : 0;
}

export function recipeWouldCycle(
  productId: string,
  items: { productId: string }[],
  recipeByProduct: Map<string, RecipeNode>
) {
  const map = new Map(recipeByProduct);
  map.delete(productId);

  function reaches(targetId: string, currentId: string, seen: Set<string>): boolean {
    if (currentId === targetId) return true;
    if (seen.has(currentId)) return false;
    const recipe = map.get(currentId);
    if (!recipe?.active) return false;
    const nextSeen = new Set(seen);
    nextSeen.add(currentId);
    return recipe.items.some((item) =>
      reaches(targetId, item.productId, nextSeen)
    );
  }

  return items.some((item) =>
    reaches(productId, item.productId, new Set())
  );
}
