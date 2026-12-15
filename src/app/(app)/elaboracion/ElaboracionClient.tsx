"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  Factory,
  Package,
  Plus,
  Trash2,
  Warehouse,
} from "lucide-react";
import {
  createRecipe,
  deleteRecipe,
  updateRecipe,
  produceProduct,
} from "@/lib/actions";
import { PRODUCT_TYPE_LABELS, WAREHOUSE_TYPE_LABELS } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FormMessage, DeleteButton, SubmitButton } from "@/components/forms";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";
import {
  maxProducibleFromRequirements,
  recipeMapOf,
  recipeRequirementsForOne,
  unitMapOf,
} from "@/lib/recipe-tree";
import {
  compatibleUnits,
  convertQuantity,
  describeConversion,
  formatQuantity,
  formatQuantityWithUnit,
  roundQuantity,
  unitLabel,
} from "@/lib/units";

type WarehouseOption = { id: string; name: string; type: string };
type ProductOption = {
  id: string;
  name: string;
  type: string;
  unit: string | null;
  costPrice: number;
  salePrice: number;
  currency: string;
};
type EmployeeOption = { id: string; name: string };
type RecipeRow = {
  id: string;
  name: string;
  productId: string;
  productName: string;
  productType: string;
  productUnit: string | null;
  warehouseId: string;
  warehouseName: string;
  notes: string | null;
  active: boolean;
  items: {
    productId: string;
    productName: string;
    productUnit: string | null;
    quantity: number;
    unit: string | null;
  }[];
};
type LevelRow = { productId: string; warehouseId: string; quantity: number };

type Tab = "recipes" | "produce";
type RecipeItemForm = { productId: string; quantity: string; unit: string };

export function ElaboracionClient({
  warehouses,
  productionId,
  storeId,
  products,
  recipes,
  levels,
  employees,
}: {
  warehouses: WarehouseOption[];
  productionId: string | null;
  storeId: string | null;
  products: ProductOption[];
  recipes: RecipeRow[];
  levels: LevelRow[];
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("recipes");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});

  /* ───── Estado fichas técnicas ───── */
  const [recipeDialog, setRecipeDialog] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<string | null>(null);
  const [recipeName, setRecipeName] = useState("");
  const [recipeProductId, setRecipeProductId] = useState("");
  const [recipeWarehouseId, setRecipeWarehouseId] = useState("");
  const [recipeNotes, setRecipeNotes] = useState("");
  const [recipeActive, setRecipeActive] = useState(true);
  const [recipeItems, setRecipeItems] = useState<RecipeItemForm[]>([
    { productId: "", quantity: "1", unit: "" },
  ]);

  const productionWarehouse = warehouses.find((w) => w.id === productionId);
  const storeWarehouse = warehouses.find((w) => w.id === storeId);

  const elaboratedProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.type === "ELABORATED" ||
          recipes.some((r) => r.productId === p.id)
      ),
    [products, recipes]
  );

  const inputProducts = useMemo(
    () => products.filter((p) => p.type !== "SERVICE"),
    [products]
  );

  const levelsByProductWarehouse = useMemo(() => {
    const map = new Map<string, number>();
    for (const level of levels) {
      map.set(`${level.warehouseId}:${level.productId}`, level.quantity);
    }
    return map;
  }, [levels]);

  function stockOf(productId: string, warehouseId: string | null) {
    if (!warehouseId) return 0;
    return levelsByProductWarehouse.get(`${warehouseId}:${productId}`) ?? 0;
  }

  const recipeByProduct = useMemo(() => recipeMapOf(recipes), [recipes]);
  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  );
  const unitByProduct = useMemo(() => unitMapOf(products), [products]);
  const warehouseById = useMemo(
    () => new Map(warehouses.map((warehouse) => [warehouse.id, warehouse])),
    [warehouses]
  );

  function openRecipe(recipe: RecipeRow | null) {
    setMessage({});
    if (recipe) {
      setEditingRecipe(recipe.id);
      setRecipeName(recipe.name);
      setRecipeProductId(recipe.productId);
      setRecipeWarehouseId(recipe.warehouseId);
      setRecipeNotes(recipe.notes ?? "");
      setRecipeActive(recipe.active);
      setRecipeItems(
        recipe.items.map((item) => ({
          productId: item.productId,
          quantity: String(item.quantity),
          unit: item.unit ?? item.productUnit ?? "",
        }))
      );
    } else {
      setEditingRecipe(null);
      setRecipeName("");
      setRecipeProductId("");
      setRecipeWarehouseId(productionId ?? "");
      setRecipeNotes("");
      setRecipeActive(true);
      setRecipeItems([{ productId: "", quantity: "1", unit: "" }]);
    }
    setRecipeDialog(true);
  }

  function addRecipeItem() {
    setRecipeItems([
      ...recipeItems,
      { productId: "", quantity: "1", unit: "" },
    ]);
  }
  function removeRecipeItem(index: number) {
    if (recipeItems.length === 1) return;
    setRecipeItems(recipeItems.filter((_, i) => i !== index));
  }
  function setRecipeItemField(
    index: number,
    field: keyof RecipeItemForm,
    value: string
  ) {
    setRecipeItems(
      recipeItems.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      )
    );
  }
  function selectRecipeItemProduct(index: number, productId: string) {
    const product = productById.get(productId);
    setRecipeItems(
      recipeItems.map((item, i) =>
        i === index
          ? { ...item, productId, unit: product?.unit ?? "" }
          : item
      )
    );
  }

  async function saveRecipe() {
    if (!recipeName) {
      setMessage({ error: "Dale un nombre a la ficha técnica." });
      return;
    }
    if (!recipeProductId) {
      setMessage({ error: "Selecciona el producto elaborado." });
      return;
    }
    if (!recipeWarehouseId) {
      setMessage({ error: "Selecciona el almacén de insumos." });
      return;
    }
    const validItems = recipeItems.filter(
      (item) => item.productId && (parseFloat(item.quantity) || 0) > 0
    );
    if (validItems.length === 0) {
      setMessage({ error: "Agrega al menos un insumo con cantidad mayor que cero." });
      return;
    }
    if (validItems.some((item) => item.productId === recipeProductId)) {
      setMessage({ error: "El producto no puede ser insumo de sí mismo." });
      return;
    }

    const formData = new FormData();
    formData.set("name", recipeName);
    formData.set("productId", recipeProductId);
    formData.set("warehouseId", recipeWarehouseId);
    formData.set("notes", recipeNotes);
    formData.set("active", recipeActive ? "true" : "false");
    for (const item of validItems) {
      const product = productById.get(item.productId);
      formData.append("itemProductId", item.productId);
      formData.append("itemQuantity", String(parseFloat(item.quantity)));
      formData.append("itemUnit", item.unit || product?.unit || "");
    }

    startTransition(async () => {
      const result = editingRecipe
        ? await updateRecipe(editingRecipe, formData)
        : await createRecipe(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({ success: "Ficha técnica guardada." });
      setRecipeDialog(false);
      router.refresh();
    });
  }

  /* ───── Estado producción ───── */
  const [produceProductId, setProduceProductId] = useState("");
  const [produceQuantity, setProduceQuantity] = useState("1");
  const [produceNotes, setProduceNotes] = useState("");
  const [produceEmployeeId, setProduceEmployeeId] = useState("");

  const producibleDetail = useMemo(() => {
    if (!produceProductId) return null;
    const product = products.find((p) => p.id === produceProductId);
    const recipe = recipeByProduct.get(produceProductId);
    if (!product || !recipe || !recipe.active) return null;

    const requirements = recipeRequirementsForOne(
      produceProductId,
      recipeByProduct,
      unitByProduct
    );
    const maxProducible = maxProducibleFromRequirements(
      requirements,
      (productId, warehouseId) => stockOf(productId, warehouseId)
    );
    const inputs = requirements.map((requirement) => {
      const available = stockOf(
        requirement.productId,
        requirement.warehouseId
      );
      const inputProduct = productById.get(requirement.productId);
      const can = Math.floor(
        available / Math.max(0.000001, requirement.quantity) + 1e-9
      );
      return {
        ...requirement,
        productName: inputProduct?.name ?? "Insumo",
        productUnit: inputProduct?.unit ?? null,
        warehouseName:
          warehouseById.get(requirement.warehouseId)?.name ?? "Almacén",
        available,
        can,
      };
    });
    const target = Math.max(0, roundQuantity(Number(produceQuantity) || 0, 4));
    const toProduce = roundQuantity(Math.min(target, maxProducible), 4);
    const missing = inputs.map((item) => {
      const needed = roundQuantity(item.quantity * toProduce, 6);
      return {
        ...item,
        needed,
        missing: Math.max(
          0,
          roundQuantity(needed - item.available, 6)
        ),
      };
    });
    const anyMissing = missing.some((item) => item.missing > 1e-9);

    return {
      product,
      recipe,
      maxProducible,
      target,
      toProduce,
      inputs: missing,
      anyMissing,
    };
  }, [
    produceProductId,
    produceQuantity,
    recipeByProduct,
    products,
    productById,
    warehouseById,
    levelsByProductWarehouse,
    unitByProduct,
  ]);

  async function handleProduce() {
    if (!produceProductId) {
      setMessage({ error: "Selecciona un producto elaborado." });
      return;
    }
    if (!productionId || !storeId) {
      setMessage({ error: "Falta configurar el almacén de producción o el IPV." });
      return;
    }
    const quantity = roundQuantity(Number(produceQuantity) || 0, 4);
    if (quantity <= 0) {
      setMessage({ error: "Indica una cantidad mayor que cero." });
      return;
    }
    const detail = producibleDetail;
    if (!detail || detail.toProduce <= 0) {
      setMessage({ error: "No hay insumos suficientes para elaborar ni una unidad." });
      return;
    }

    startTransition(async () => {
      const result = await produceProduct({
        productId: produceProductId,
        productionWarehouseId: productionId,
        storeWarehouseId: storeId,
        quantity: detail.toProduce,
        notes: produceNotes || null,
        employeeId: produceEmployeeId || undefined,
        date: new Date(),
      });
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({
        success: `Se elaboraron ${formatQuantity(result.produced ?? 0)} × ${detail.product.name}.`,
      });
      setProduceQuantity("1");
      setProduceNotes("");
      router.refresh();
    });
  }

  /* ───── Render ───── */
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        <Button
          onClick={() => setTab("recipes")}
          className={cn(
            "flex items-center gap-2",
            tab === "recipes"
              ? "bg-primary text-primary-foreground"
              : "bg-muted/50 text-muted-foreground hover:bg-muted"
          )}
        >
          <Factory className="size-4" /> Fichas técnicas
        </Button>
        <Button
          onClick={() => setTab("produce")}
          className={cn(
            "flex items-center gap-2",
            tab === "produce"
              ? "bg-primary text-primary-foreground"
              : "bg-muted/50 text-muted-foreground hover:bg-muted"
          )}
        >
          <Calculator className="size-4" /> Producir
        </Button>
        {tab === "recipes" && elaboratedProducts.length > 0 && (
          <Button
            onClick={() => openRecipe(null)}
            className="hidden sm:inline-flex"
          >
            <Plus /> Nueva ficha técnica
          </Button>
        )}
      </div>

      {tab === "recipes" ? <RecipesList /> : <ProducePanel />}

      {/* ── Dialog ficha técnica ── */}
      <Dialog open={recipeDialog} onOpenChange={(open) => setRecipeDialog(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingRecipe ? "Editar ficha técnica" : "Nueva ficha técnica"}
            </DialogTitle>
            <DialogDescription>
              Define el producto elaborado y los insumos que consume por cada
              unidad.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveRecipe();
            }}
            className="space-y-4 mt-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="recipe-name">Nombre de la ficha</Label>
                <Input
                  id="recipe-name"
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  placeholder="Ej: Pizza familiar"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="recipe-product">Producto elaborado (salida)</Label>
                <Select
                  value={recipeProductId}
                  onValueChange={(value) => setRecipeProductId(value)}
                >
                  <SelectTrigger id="recipe-product" className="w-full">
                    <SelectValue placeholder="Seleccionar producto..." />
                  </SelectTrigger>
                  <SelectContent>
                    {elaboratedProducts.map((product) => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {product.unit ?? "uds"}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="recipe-warehouse">Almacén de insumos</Label>
                <Select
                  value={recipeWarehouseId}
                  onValueChange={(value) => setRecipeWarehouseId(value)}
                >
                  <SelectTrigger id="recipe-warehouse" className="w-full">
                    <SelectValue placeholder="Seleccionar almacén..." />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((warehouse) => (
                      <SelectItem key={warehouse.id} value={warehouse.id}>
                        {warehouse.name}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {WAREHOUSE_TYPE_LABELS[warehouse.type]}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[0.62rem] text-muted-foreground">
                  Aquí se descuentan los insumos al elaborar.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={recipeActive}
                    onChange={(e) => setRecipeActive(e.target.checked)}
                    className="rounded"
                  />
                  Ficha técnica activa
                </Label>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-medium">
                  Insumos por unidad elaborada
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addRecipeItem}
                  className="px-2"
                >
                  <Plus className="size-3" /> Agregar insumo
                </Button>
              </div>
              <div className="max-h-[min(40dvh,18rem)] space-y-2 overflow-y-auto overscroll-contain pr-1">
                {recipeItems.map((item, index) => {
                  const itemProduct = productById.get(item.productId);
                  const unitOptions = itemProduct
                    ? compatibleUnits(itemProduct.unit)
                    : [];
                  const chosenUnit = item.unit || itemProduct?.unit || "u";
                  const conversion =
                    itemProduct && item.quantity
                      ? describeConversion(
                          parseFloat(item.quantity) || 0,
                          chosenUnit,
                          itemProduct.unit
                        )
                      : null;
                  return (
                    <div
                      key={index}
                      className="rounded-xl bg-muted/30 p-2"
                    >
                      <div className="grid grid-cols-12 items-center gap-2">
                        <div className="col-span-12 sm:col-span-4">
                          <Select
                            value={item.productId}
                            onValueChange={(value) =>
                              selectRecipeItemProduct(index, value)
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Insumo..." />
                            </SelectTrigger>
                            <SelectContent>
                              {inputProducts.map((product) => (
                                <SelectItem
                                  key={product.id}
                                  value={product.id}
                                  disabled={product.id === recipeProductId}
                                >
                                  {product.name}
                                  <span className="ml-2 text-xs text-muted-foreground">
                                    ({unitLabel(product.unit)})
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-5 sm:col-span-3">
                          <Input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            aria-label="Cantidad del insumo"
                            value={item.quantity}
                            onChange={(e) =>
                              setRecipeItemField(
                                index,
                                "quantity",
                                e.target.value
                              )
                            }
                            className="bg-card"
                          />
                        </div>
                        <div className="col-span-5 sm:col-span-3">
                          <Select
                            value={chosenUnit}
                            onValueChange={(value) =>
                              setRecipeItemField(index, "unit", value)
                            }
                            disabled={!itemProduct}
                          >
                            <SelectTrigger
                              className="w-full bg-card"
                              aria-label="Unidad del insumo"
                            >
                              <SelectValue placeholder="Unidad" />
                            </SelectTrigger>
                            <SelectContent>
                              {unitOptions.map((unit) => (
                                <SelectItem key={unit} value={unit}>
                                  {unitLabel(unit)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-2 flex items-center justify-end sm:col-span-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => removeRecipeItem(index)}
                            disabled={recipeItems.length === 1}
                            className="text-muted-foreground hover:text-destructive"
                            aria-label="Quitar insumo"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                      {conversion && (
                        <p className="mt-1 px-1 text-[0.6rem] text-muted-foreground">
                          Equivale a {conversion} de stock.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="recipe-notes">Notas (opcional)</Label>
              <Textarea
                id="recipe-notes"
                value={recipeNotes}
                onChange={(e) => setRecipeNotes(e.target.value)}
                placeholder="Ej: hornear a 180°C por 20 min"
                rows={2}
                className="min-h-[80px]"
              />
            </div>

            <FormMessage error={message.error} success={message.success} />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRecipeDialog(false)}
              >
                Cancelar
              </Button>
              <SubmitButton pending={pending}>
                {editingRecipe ? "Actualizar ficha" : "Guardar ficha"}
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );

  /* ───── Subcomponentes ───── */
  function RecipesList() {
    if (recipes.length === 0) {
      return (
        <EmptyStateFallback
          icon={<Factory className="size-5" />}
          title="Sin fichas técnicas"
          text="Crea una ficha por cada producto del menú que quieras elaborar."
        >
          <Button size="sm" onClick={() => openRecipe(null)}>
            <Plus /> Crear ficha técnica
          </Button>
        </EmptyStateFallback>
      );
    }
    return (
      <div className="space-y-3">
        {recipes.map((recipe) => {
          const requirements = recipeRequirementsForOne(
            recipe.productId,
            recipeByProduct,
            unitByProduct
          );
          const maxProducible = recipe.active
            ? maxProducibleFromRequirements(requirements, stockOf)
            : 0;
          const canProduce = maxProducible > 0;
          const finishedStock = storeId
            ? stockOf(recipe.productId, storeId)
            : 0;
          return (
            <Card
              key={recipe.id}
              className="rounded-2xl bg-card border-border/50 p-3.5"
            >
              <CardHeader className="flex-row items-start justify-between gap-2 pb-1">
                <div className="min-w-0 flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold">{recipe.name}</p>
                  <ToneBadge
                    tone={recipe.active ? "success" : "default"}
                    className="shrink-0"
                  >
                    {recipe.active ? "Activa" : "Inactiva"}
                  </ToneBadge>
                  {recipe.active && (
                    <ToneBadge
                      tone={canProduce ? "info" : "warning"}
                      className="shrink-0"
                    >
                      {canProduce
                        ? `Disponible: ${formatQuantity(maxProducible)} ${unitLabel(recipe.productUnit)}`
                        : "Sin insumos suficientes"}
                    </ToneBadge>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openRecipe(recipe)}
                    className="text-[0.65rem] px-2.5"
                  >
                    Editar
                  </Button>
                  <DeleteButton
                    action={deleteRecipe}
                    id={recipe.id}
                    iconOnly
                    confirmText={`¿Eliminar la ficha técnica "${recipe.name}"?`}
                  />
                </div>
              </CardHeader>
              <CardContent className="py-2">
                <p className="text-[0.65rem] text-muted-foreground">
                  Producto:{" "}
                  <span className="font-medium">{recipe.productName}</span>{" "}
                  <span className="text-[0.6rem] text-muted-foreground">
                    (
                    {PRODUCT_TYPE_LABELS[
                      recipe.productType as keyof typeof PRODUCT_TYPE_LABELS
                    ] ?? recipe.productType}
                    ) · {unitLabel(recipe.productUnit)}
                  </span>
                  {storeId ? (
                    <span>
                      {" "}
                      · En IPV:{" "}
                      <span className="font-medium text-foreground">
                        {formatQuantityWithUnit(
                          finishedStock,
                          recipe.productUnit
                        )}
                      </span>
                    </span>
                  ) : null}
                </p>
                <p className="text-[0.65rem] text-muted-foreground">
                  Almacén de insumos:{" "}
                  <span className="font-medium">{recipe.warehouseName}</span>
                  {recipe.notes ? ` · ${recipe.notes}` : ""}
                </p>
                <p className="mt-0.5 text-[0.6rem] text-muted-foreground/80">
                  Disponibilidad calculada automáticamente con el stock actual
                  de todos los almacenes.
                </p>
                <div className="mt-2 space-y-1">
                  {recipe.items.map((item) => {
                    const subRecipe = recipeByProduct.get(item.productId);
                    const isSubRecipe = Boolean(subRecipe?.active);
                    const itemProduct = productById.get(item.productId);
                    const itemUnit = item.unit || item.productUnit;
                    const neededStock =
                      convertQuantity(
                        item.quantity,
                        itemUnit,
                        item.productUnit
                      ) ?? item.quantity;
                    const available = stockOf(
                      item.productId,
                      recipe.warehouseId
                    );
                    const enough = available + 1e-9 >= neededStock;
                    const tone = isSubRecipe
                      ? canProduce
                        ? "success"
                        : "warning"
                      : enough
                        ? "success"
                        : "warning";
                    const conversion =
                      itemProduct &&
                      describeConversion(
                        item.quantity,
                        itemUnit,
                        item.productUnit
                      );
                    const expanded = isSubRecipe
                      ? recipeRequirementsForOne(
                          item.productId,
                          recipeByProduct,
                          unitByProduct
                        ).map((component) => ({
                          ...component,
                          quantity: roundQuantity(
                            component.quantity * neededStock,
                            6
                          ),
                        }))
                      : [];
                    return (
                      <div
                        key={`${recipe.id}:${item.productId}`}
                        className="rounded-lg bg-muted/30 px-2.5 py-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
                            <span className="truncate">
                              {item.productName} (
                              {unitLabel(item.productUnit)})
                            </span>
                            {isSubRecipe && (
                              <ToneBadge
                                tone="info"
                                className="shrink-0 text-[0.55rem] px-1.5 py-0"
                              >
                                Sub-ficha
                              </ToneBadge>
                            )}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[0.62rem] text-muted-foreground">
                              ×{formatQuantity(item.quantity)}{" "}
                              {unitLabel(itemUnit)}
                            </span>
                            <ToneBadge
                              tone={tone}
                              className="shrink-0 text-[0.58rem] px-2"
                            >
                              {isSubRecipe
                                ? canProduce
                                  ? "se elabora"
                                  : "sin insumos"
                                : `${formatQuantityWithUnit(available, item.productUnit)} disp.`}
                            </ToneBadge>
                          </div>
                        </div>
                        {conversion && (
                          <p className="mt-0.5 text-[0.58rem] text-muted-foreground">
                            Equivale a{" "}
                            {formatQuantityWithUnit(
                              neededStock,
                              item.productUnit
                            )}{" "}
                            de stock.
                          </p>
                        )}
                        {isSubRecipe && expanded.length > 0 && (
                          <div className="mt-1 space-y-0.5 border-l-2 border-border/60 pl-2">
                            {expanded.map((component) => {
                              const componentProduct = productById.get(
                                component.productId
                              );
                              return (
                                <div
                                  key={`${component.warehouseId}:${component.productId}`}
                                  className="flex items-center justify-between gap-2 text-[0.6rem] text-muted-foreground"
                                >
                                  <span className="truncate">
                                    ↳ {componentProduct?.name ?? "Insumo"} ×
                                    {formatQuantityWithUnit(
                                      component.quantity,
                                      componentProduct?.unit
                                    )}
                                  </span>
                                  <span className="shrink-0">
                                    {warehouseById.get(component.warehouseId)
                                      ?.name ?? "Almacén"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  }

  function EmptyStateFallback({
    children,
    icon,
    title,
    text,
  }: {
    children?: React.ReactNode;
    icon: React.ReactNode;
    title: string;
    text: string;
  }) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl bg-muted/40 px-4 py-10 text-center">
        {icon}
        <p className="mt-3 text-sm font-semibold">{title}</p>
        <p className="mt-1 max-w-[260px] text-xs text-muted-foreground">
          {text}
        </p>
        {children && (
          <div className="mt-4 flex items-center gap-2">{children}</div>
        )}
      </div>
    );
  }

  function ProducePanel() {
    if (!productionId || !storeId) {
      return (
        <EmptyStateFallback
          icon={<Warehouse className="size-5" />}
          title="Almacenes no configurados"
          text="Necesitas un almacén de tipo Área de elaboración y un piso de venta (IPV) para producir."
        />
      );
    }
    const producibles = products.filter(
      (p) =>
        p.type === "ELABORATED" &&
        recipes.some((r) => r.productId === p.id && r.active)
    );
    if (producibles.length === 0) {
      return (
        <EmptyStateFallback
          icon={<Package className="size-5" />}
          title="Sin productos elaborados con ficha técnica"
          text="Primero crea una ficha técnica para un producto elaborado."
        >
          <Button size="sm" onClick={() => setTab("recipes")}>
            Ir a fichas técnicas
          </Button>
        </EmptyStateFallback>
      );
    }
    const detail = producibleDetail;

    return (
      <Card className="rounded-2xl">
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="size-4" /> Plan de producción
            </CardTitle>
            <CardDescription>
              Elige cuántas unidades quieres elaborar. El sistema calcula cuántas
              puedes hacer realmente, descontando cada insumo del almacén
              definido en su ficha técnica (incluidas las sub-fichas).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="produce-product">Producto a elaborar</Label>
              <Select
                value={produceProductId}
                onValueChange={(value) => setProduceProductId(value)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Seleccionar producto..." />
                </SelectTrigger>
                <SelectContent>
                  {producibles.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name}
                      <span className="ml-2 text-xs text-muted-foreground">
                        {product.unit ?? "uds"}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="produce-quantity">Cantidad a elaborar</Label>
              <Input
                id="produce-quantity"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={produceQuantity}
                onChange={(e) => setProduceQuantity(e.target.value)}
                className="bg-card"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="produce-employee">Responsable (opcional)</Label>
              <Select
                value={produceEmployeeId}
                onValueChange={(value) => setProduceEmployeeId(value)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Sin responsable" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Sin responsable</SelectItem>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {detail && (
            <div className="rounded-xl bg-muted/40 p-3 border border-border/60">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="text-xs font-medium text-muted-foreground">
                  Disponible para elaborar con los insumos actuales
                </span>
                <span className="font-heading text-lg font-bold tabular-nums">
                  {formatQuantity(detail.maxProducible)}
                </span>
                <span className="text-xs font-medium">
                  {unitLabel(detail.product.unit)}
                </span>
              </div>
              {detail.toProduce < detail.target && (
                <p className="text-[0.65rem] text-amber-700 dark:text-amber-300 font-medium">
                  Solo se pueden elaborar{" "}
                  <span className="font-bold">
                    {formatQuantity(detail.toProduce)}
                  </span>{" "}
                  de las {formatQuantity(detail.target)} solicitadas por falta
                  de insumos.
                </p>
              )}
              <div className="mt-2 space-y-1">
                <p className="text-[0.65rem] font-medium text-muted-foreground">
                  Insumos necesarios por unidad (desde cada almacén):
                </p>
                {detail.inputs.map((item) => (
                  <div
                    key={`${item.warehouseId}:${item.productId}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate">
                      {item.productName}{" "}
                      <span className="text-muted-foreground">
                        ×{formatQuantityWithUnit(
                          item.quantity,
                          item.productUnit
                        )}{" "}
                        · {item.warehouseName}
                      </span>
                    </span>
                    <span
                      className={
                        item.missing > 0
                          ? "font-semibold text-destructive"
                          : "font-medium text-emerald-700 dark:text-emerald-300"
                      }
                    >
                      {item.missing > 0
                        ? `falta ${formatQuantityWithUnit(item.missing, item.productUnit)}`
                        : `tienes ${formatQuantityWithUnit(item.available, item.productUnit)}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="produce-notes">Nota (opcional)</Label>
            <Input
              id="produce-notes"
              value={produceNotes}
              onChange={(e) => setProduceNotes(e.target.value)}
              placeholder="Ej: lote del día"
              className="bg-card"
            />
          </div>

          <FormMessage error={message.error} success={message.success} />

          <Button
            onClick={handleProduce}
            disabled={pending || !detail || detail.toProduce <= 0}
            className="w-full"
          >
            {pending ? (
              "Elaborando..."
            ) : detail ? (
              <>
                <Package className="size-4" />
                Elaborar {formatQuantity(detail.toProduce)} × {detail.product.name}
              </>
            ) : null}
          </Button>
        </CardContent>
      </Card>
    );
  }
}
