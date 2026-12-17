"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  CalendarDays,
  ChefHat,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import {
  adjustWarehouseStock,
  createLoss,
  createProduct,
  deleteProduct,
  produceProduct,
  transferStock,
  updateProduct,
} from "@/lib/actions";
import {
  LOSS_REASONS,
  PRODUCT_TYPES,
  PRODUCT_TYPE_DESCRIPTIONS,
  PRODUCT_TYPE_LABELS,
  STOCK_MOVEMENT_LABELS,
  WAREHOUSE_TYPE_DESCRIPTIONS,
  type Currency,
  type ProductType,
} from "@/lib/types";
import {
  dayHeading,
  dayKey,
  formatDate,
  formatDateTime,
  formatMoney,
  groupByDay,
} from "@/lib/format";
import {
  formatQuantity,
  formatQuantityWithUnit,
  roundQuantity,
} from "@/lib/units";
import {
  maxProducibleFromRequirements,
  recipeMapOf,
  recipeRequirementsForOne,
  unitMapOf,
} from "@/lib/recipe-tree";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ExportButtons } from "@/components/export-buttons";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { StatCard } from "@/components/stat-card";
import { ToneBadge } from "@/components/tone-badge";
import { EmptyState } from "@/components/empty-state";
import { FormMessage } from "@/components/forms";
import { WarehouseDialog, type WarehouseOption } from "../warehouse-dialog";
import {
  WarehouseTypeBadge,
  WarehouseTypeIcon,
  warehouseTypeIconClass,
} from "../warehouse-meta";

export type WarehouseDetail = WarehouseOption;

export type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  type: string;
  unit: string | null;
  categoryId: string | null;
  categoryName: string | null;
  currency: string;
  costPrice: number;
  salePrice: number;
  minStock: number;
  expirationDate: string | null;
  stock: number;
  totalStock: number;
};

type EmployeeRow = { id: string; name: string };
type CategoryRow = { id: string; name: string };

export type LevelRow = {
  productId: string;
  warehouseId: string;
  quantity: number;
};

export type RecipeRow = {
  id: string;
  name: string;
  productId: string;
  productName: string;
  productUnit: string | null;
  warehouseId: string;
  warehouseName: string;
  active: boolean;
  notes: string | null;
  items: { productId: string; quantity: number; unit: string | null }[];
};

export type MovementRow = {
  id: string;
  type: string;
  quantity: number;
  notes: string | null;
  date: string;
  direction: "in" | "out";
  productName: string;
  unit: string | null;
  fromWarehouse: string | null;
  toWarehouse: string | null;
  employeeName: string | null;
};

type StockKind = "ENTRY" | "EXIT";
type StockFilter = "all" | "low" | "out";
type MovementTab = "all" | "in" | "out" | "transfer";

const NO_CATEGORY = "__none__";
const ALL_TYPES = "__all__";

function productTypeOf(value: string | undefined): ProductType {
  return PRODUCT_TYPES.includes(value as ProductType)
    ? (value as ProductType)
    : "SIMPLE";
}

function currencyOf(value: string | undefined): Currency {
  return value === "USD" ? "USD" : "CUP";
}

function productTypeTone(
  type: string
): "default" | "success" | "warning" | "info" {
  if (type === "ELABORATED") return "success";
  if (type === "INPUT") return "warning";
  if (type === "SERVICE") return "info";
  return "default";
}

function movementTone(type: string): "success" | "danger" | "warning" | "info" {
  if (type === "ENTRY" || type === "RETURN" || type === "PRODUCTION") {
    return "success";
  }
  if (type === "LOSS") return "danger";
  if (type === "TRANSFER") return "info";
  return "warning";
}

export function WarehouseDetailClient({
  warehouse,
  warehouses,
  products,
  employees,
  categories,
  movements,
  levels = [],
  recipes = [],
  embedded = false,
}: {
  warehouse: WarehouseDetail;
  warehouses: WarehouseDetail[];
  products: ProductRow[];
  employees: EmployeeRow[];
  categories: CategoryRow[];
  movements: MovementRow[];
  levels?: LevelRow[];
  recipes?: RecipeRow[];
  embedded?: boolean;
}) {
  const isStore = embedded || warehouse.type === "STORE";
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState(ALL_TYPES);
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [movementTab, setMovementTab] = useState<MovementTab>("all");
  const [movementSearch, setMovementSearch] = useState("");
  const [movementDay, setMovementDay] = useState("");
  const [groupMovements, setGroupMovements] = useState(true);
  const [viewTab, setViewTab] = useState<"products" | "movements">("products");
  const [productionOpen, setProductionOpen] = useState(false);

  const [productDialog, setProductDialog] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [stockDialog, setStockDialog] = useState<{
    open: boolean;
    kind: StockKind;
    productId: string;
  }>({ open: false, kind: "ENTRY", productId: "" });
  const [transferDialog, setTransferDialog] = useState<{
    open: boolean;
    productId: string;
  }>({ open: false, productId: "" });
  const [lossDialog, setLossDialog] = useState<{
    open: boolean;
    productId: string;
  }>({ open: false, productId: "" });
  const [editingWarehouse, setEditingWarehouse] = useState(false);
  const [deleting, setDeleting] = useState<ProductRow | null>(null);

  const stats = useMemo(() => {
    let units = 0;
    let valueCUP = 0;
    let valueUSD = 0;
    let low = 0;
    let out = 0;
    let withStock = 0;

    for (const product of products) {
      if (product.stock > 0) {
        withStock += 1;
        units += product.stock;
        const value = product.stock * product.costPrice;
        if (product.currency === "USD") valueUSD += value;
        else valueCUP += value;
      }
      if (product.type === "SERVICE") continue;
      if (product.stock <= 0) out += 1;
      else if (product.stock <= product.minStock) low += 1;
    }

    return { units, valueCUP, valueUSD, low, out, withStock };
  }, [products]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((product) => {
      if (typeFilter !== ALL_TYPES && product.type !== typeFilter) return false;
      if (stockFilter === "low") {
        if (product.stock <= 0 || product.stock > product.minStock) {
          return false;
        }
      }
      if (stockFilter === "out" && product.stock > 0) return false;
      if (!needle) return true;
      return (
        product.name.toLowerCase().includes(needle) ||
        (product.sku ?? "").toLowerCase().includes(needle) ||
        (product.categoryName ?? "").toLowerCase().includes(needle)
      );
    });
  }, [products, search, typeFilter, stockFilter]);

  const productsWithStock = useMemo(
    () => products.filter((product) => product.stock > 0),
    [products]
  );

  const movementTabs = useMemo(
    () => [
      { key: "all" as const, label: "Todos", count: movements.length },
      {
        key: "in" as const,
        label: "Entradas",
        count: movements.filter((movement) => movement.direction === "in")
          .length,
      },
      {
        key: "out" as const,
        label: "Salidas",
        count: movements.filter((movement) => movement.direction === "out")
          .length,
      },
      {
        key: "transfer" as const,
        label: "Transferencias",
        count: movements.filter((movement) => movement.type === "TRANSFER")
          .length,
      },
    ],
    [movements]
  );

  const movementDays = useMemo(() => {
    const days = new Map<string, string>();
    for (const movement of movements) {
      const key = dayKey(movement.date);
      if (key && !days.has(key)) days.set(key, dayHeading(movement.date));
    }
    return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [movements]);

  const visibleMovements = useMemo(() => {
    const needle = movementSearch.trim().toLowerCase();
    return movements.filter((movement) => {
      if (movementTab === "transfer" && movement.type !== "TRANSFER") {
        return false;
      }
      if (
        (movementTab === "in" || movementTab === "out") &&
        movement.direction !== movementTab
      ) {
        return false;
      }
      if (movementDay && dayKey(movement.date) !== movementDay) return false;
      if (!needle) return true;
      return (
        movement.productName.toLowerCase().includes(needle) ||
        (movement.notes ?? "").toLowerCase().includes(needle) ||
        (movement.employeeName ?? "").toLowerCase().includes(needle) ||
        (movement.fromWarehouse ?? "").toLowerCase().includes(needle) ||
        (movement.toWarehouse ?? "").toLowerCase().includes(needle)
      );
    });
  }, [movements, movementTab, movementDay, movementSearch]);

  const movementGroups = useMemo(
    () => groupByDay(visibleMovements, (movement) => movement.date),
    [visibleMovements]
  );

  const recipeByProduct = useMemo(
    () => recipeMapOf(recipes),
    [recipes]
  );
  const unitByProduct = useMemo(() => unitMapOf(products), [products]);
  const levelMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const level of levels) {
      map.set(`${level.warehouseId}:${level.productId}`, level.quantity);
    }
    return map;
  }, [levels]);
  const activeRecipes = useMemo(
    () => recipes.filter((recipe) => recipe.active),
    [recipes]
  );

  function renderMovement(movement: MovementRow) {
    return (
      <div key={movement.id} className="flex gap-3 p-3">
        <span
          className={cn(
            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl",
            movement.direction === "in"
              ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
              : "bg-destructive/10 text-destructive"
          )}
        >
          {movement.direction === "in" ? (
            <ArrowDownToLine className="size-3.5" />
          ) : (
            <ArrowUpFromLine className="size-3.5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.78rem] font-semibold">
            {movement.productName}
          </p>
          <p className="text-[0.65rem] text-muted-foreground">
            <span
              className={cn(
                "font-medium",
                movement.type === "LOSS"
                  ? "text-destructive"
                  : "text-foreground/70"
              )}
            >
              {STOCK_MOVEMENT_LABELS[movement.type] ?? movement.type}
            </span>
            {movement.direction === "in"
              ? movement.fromWarehouse
                ? ` · desde ${movement.fromWarehouse}`
                : ""
              : movement.toWarehouse
                ? ` · hacia ${movement.toWarehouse}`
                : ""}
          </p>
          {movement.notes && (
            <p className="mt-0.5 line-clamp-2 text-[0.64rem] text-muted-foreground/80">
              {movement.notes}
            </p>
          )}
          <p className="mt-0.5 text-[0.62rem] text-muted-foreground/70">
            {formatDateTime(movement.date)}
            {movement.employeeName ? ` · ${movement.employeeName}` : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p
            className={cn(
              "font-heading text-xs font-bold tabular-nums",
              movement.direction === "in"
                ? "text-emerald-600 dark:text-emerald-300"
                : "text-destructive"
            )}
          >
            {movement.direction === "in" ? "+" : "−"}
            {formatQuantity(movement.quantity)}
            <span className="ml-0.5 text-[0.6rem] font-medium text-muted-foreground">
              {movement.unit ?? "u"}
            </span>
          </p>
        </div>
      </div>
    );
  }

  function openNewProduct() {
    setEditingProduct(null);
    setProductDialog(true);
  }

  function openEditProduct(product: ProductRow) {
    setEditingProduct(product);
    setProductDialog(true);
  }

  function openStock(kind: StockKind, productId: string) {
    setStockDialog({ open: true, kind, productId });
  }

  function openTransfer(productId: string) {
    setTransferDialog({ open: true, productId });
  }

  function openLoss(productId: string) {
    setLossDialog({ open: true, productId });
  }

  return (
    <div className="space-y-5">
      <div>
        {!embedded && (
          <Link
            href="/almacenes"
            className="inline-flex items-center gap-1.5 rounded-full px-1 py-1 text-[0.72rem] font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Almacenes
          </Link>
        )}

        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              className={cn(
                "mt-0.5 flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-[var(--shadow-soft-sm)]",
                warehouseTypeIconClass(warehouse.type)
              )}
            >
              <WarehouseTypeIcon type={warehouse.type} className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-gradient font-heading text-[1.7rem] leading-tight font-bold tracking-tight sm:text-[2.05rem]">
                  {warehouse.name}
                </h1>
                <WarehouseTypeBadge type={warehouse.type} />
                {!warehouse.active && (
                  <ToneBadge tone="default">Inactivo</ToneBadge>
                )}
              </div>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {warehouse.address
                  ? `${warehouse.address} · ${WAREHOUSE_TYPE_DESCRIPTIONS[warehouse.type] ?? ""}`
                  : WAREHOUSE_TYPE_DESCRIPTIONS[warehouse.type] ??
                    "Gestiona el stock de esta ubicación."}
              </p>
              {warehouse.notes && (
                <p className="text-[0.72rem] text-muted-foreground/80">
                  {warehouse.notes}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ExportButtons report="almacen" params={{ id: warehouse.id }} />
            {!embedded && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingWarehouse(true)}
              >
                <Pencil />
                Editar
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => openStock("ENTRY", "")}
            >
              <ArrowDownToLine />
              {isStore ? "Entrada desde almacén" : "Entrada"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => openTransfer("")}
              disabled={productsWithStock.length === 0}
            >
              <ArrowLeftRight />
              Transferir
            </Button>
            {isStore && activeRecipes.length > 0 && (
              <Button
                size="sm"
                onClick={() => setProductionOpen(true)}
              >
                <ChefHat />
                Elaborar en el día
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => openLoss("")}
              disabled={productsWithStock.length === 0}
            >
              <TriangleAlert />
              Pérdida
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Productos aquí"
          value={`${stats.withStock} / ${products.length}`}
          icon={Package}
          hint={`${products.length} en el catálogo de esta ubicación`}
        />
        <StatCard
          label="Unidades en stock"
          value={formatQuantity(stats.units)}
          icon={Boxes}
          tone="info"
          hint="Suma de existencias disponibles"
        />
        <StatCard
          label="Valor del stock"
          value={formatMoney(stats.valueCUP, "CUP")}
          icon={Wallet}
          hint={`${formatMoney(stats.valueUSD, "USD")} en divisas`}
        />
        <StatCard
          label="Requieren reposición"
          value={String(stats.low + stats.out)}
          icon={TriangleAlert}
          tone={stats.out > 0 ? "danger" : stats.low > 0 ? "warning" : "success"}
          hint={`${stats.out} agotados · ${stats.low} por debajo del mínimo`}
        />
      </div>

      <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-muted/20 p-3">
          <div className="soft-inset flex rounded-2xl bg-muted/40 p-1">
            {[
              {
                value: "products" as const,
                label: "Productos",
                count: products.length,
              },
              {
                value: "movements" as const,
                label: "Entradas y salidas",
                count: movements.length,
              },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setViewTab(option.value)}
                className={cn(
                  "flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[0.72rem] font-semibold transition-all",
                  viewTab === option.value
                    ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {option.label}
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[0.58rem] font-bold">
                  {option.count}
                </span>
              </button>
            ))}
          </div>
          <Button size="sm" onClick={openNewProduct} className={cn(isStore && "hidden")}>
            <Plus />
            Nuevo producto
          </Button>
        </div>

        <div className={cn(viewTab !== "products" && "hidden")}>
          <div className="space-y-3 border-b border-border/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-heading text-sm font-bold">
                  Productos del almacén
                </p>
                <p className="text-[0.68rem] text-muted-foreground">
                  {isStore
                    ? "El IPV se llena automáticamente con los productos de los almacenes. Aquí solo gestionas su stock y sus movimientos."
                    : "Crea productos aquí o registra entradas, salidas y transferencias sobre cada uno."}
                </p>
              </div>
              <ToneBadge tone="default">
                {filtered.length} de {products.length}
              </ToneBadge>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nombre, SKU o categoría..."
                  className="h-9 pl-9"
                />
              </div>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger size="sm" className="sm:w-44">
                  <SelectValue placeholder="Tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_TYPES}>Todos los tipos</SelectItem>
                  {PRODUCT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {PRODUCT_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={stockFilter}
                onValueChange={(value) => setStockFilter(value as StockFilter)}
              >
                <SelectTrigger size="sm" className="sm:w-40">
                  <SelectValue placeholder="Stock" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todo el stock</SelectItem>
                  <SelectItem value="low">Stock bajo</SelectItem>
                  <SelectItem value="out">Agotados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={
                  products.length === 0
                    ? isStore
                      ? "El IPV aún no tiene productos"
                      : "Este almacén aún no tiene productos"
                    : "Ningún producto coincide con el filtro"
                }
                text={
                  products.length === 0
                    ? isStore
                      ? "Los productos aparecen aquí automáticamente cuando se crean en los demás almacenes."
                      : "Crea el primer producto y define su stock inicial, precio y unidad de medida."
                    : "Prueba con otra búsqueda o cambia los filtros."
                }
                action={
                  products.length === 0 ? (
                    isStore ? undefined : (
                      <Button size="sm" onClick={openNewProduct}>
                        <Plus />
                        Crear producto
                      </Button>
                    )
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearch("");
                        setTypeFilter(ALL_TYPES);
                        setStockFilter("all");
                      }}
                    >
                      Limpiar filtros
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <>
              <div className="hidden items-center gap-4 border-b border-border/50 bg-muted/25 px-3.5 py-2 text-[0.6rem] font-semibold tracking-[0.12em] text-muted-foreground/80 uppercase sm:flex">
                <span className="min-w-0 flex-1 pl-12">Producto</span>
                <span className="grid w-64 shrink-0 grid-cols-3 gap-4">
                  <span>Stock</span>
                  <span>Costo</span>
                  <span>Venta</span>
                </span>
                <span className="w-[8.75rem] shrink-0 text-right">
                  Opciones
                </span>
              </div>
              <div className="max-h-[34rem] divide-y divide-border/40 overflow-y-auto">
              {filtered.map((product) => {
                const low =
                  product.type !== "SERVICE" &&
                  product.stock > 0 &&
                  product.stock <= product.minStock;
                const out =
                  product.type !== "SERVICE" && product.stock <= 0;
                return (
                  <div
                    key={product.id}
                    className="flex flex-col gap-3 p-3.5 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-xl",
                          out
                            ? "bg-destructive/10 text-destructive"
                            : low
                              ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                              : "bg-primary/8 text-primary"
                        )}
                      >
                        <Package className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-heading text-[0.82rem] font-bold">
                            {product.name}
                          </p>
                          <ToneBadge tone={productTypeTone(product.type)}>
                            {PRODUCT_TYPE_LABELS[
                              productTypeOf(product.type)
                            ] ?? product.type}
                          </ToneBadge>
                          {low && <ToneBadge tone="warning">Stock bajo</ToneBadge>}
                          {out && <ToneBadge tone="danger">Agotado</ToneBadge>}
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.66rem] text-muted-foreground">
                          {product.sku && <span>SKU {product.sku}</span>}
                          {product.sku && <span className="text-border">·</span>}
                          <span>{product.categoryName ?? "Sin categoría"}</span>
                          <span className="text-border">·</span>
                          <span>Mín. {formatQuantity(product.minStock)}</span>
                          {product.expirationDate && (
                            <>
                              <span className="text-border">·</span>
                              <span>Vence {formatDate(product.expirationDate)}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="grid shrink-0 grid-cols-3 items-center gap-4 sm:w-64">
                      <div>
                        <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                          Stock
                        </p>
                        <p
                          className={cn(
                            "font-heading text-sm font-bold tabular-nums",
                            out
                              ? "text-destructive"
                              : low
                                ? "text-amber-600 dark:text-amber-300"
                                : ""
                          )}
                        >
                          {formatQuantity(product.stock)}
                          <span className="ml-1 text-[0.62rem] font-medium text-muted-foreground">
                            {product.unit ?? "u"}
                          </span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                          Costo
                        </p>
                        <p className="text-xs font-semibold tabular-nums">
                          {formatMoney(product.costPrice, product.currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                          Venta
                        </p>
                        <p className="text-xs font-semibold tabular-nums">
                          {formatMoney(product.salePrice, product.currency)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
                      <Button
                        variant="soft"
                        size="xs"
                        onClick={() => openStock("ENTRY", product.id)}
                      >
                        <ArrowDownToLine />
                        Entrada
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label={`Opciones de ${product.name}`}
                            title="Opciones del producto"
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-64">
                          <DropdownMenuLabel className="truncate">
                            {product.name}
                          </DropdownMenuLabel>
                          <DropdownMenuItem
                            onSelect={() => openStock("ENTRY", product.id)}
                          >
                            <ArrowDownToLine />
                            Registrar entrada
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => openStock("EXIT", product.id)}
                            disabled={product.stock <= 0}
                          >
                            <ArrowUpFromLine />
                            Dar salida
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => openTransfer(product.id)}
                            disabled={product.stock <= 0}
                          >
                            <ArrowLeftRight />
                            Transferir a otro almacén
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => openLoss(product.id)}
                            disabled={product.stock <= 0}
                          >
                            <TriangleAlert />
                            Registrar pérdida
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {product.type === "ELABORATED" && (
                            <DropdownMenuItem asChild>
                              <Link href="/elaboracion">
                                <ChefHat />
                                Ficha técnica / elaborar
                              </Link>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem asChild>
                            <Link href="/vender">
                              <Package />
                              Vender en el POS
                            </Link>
                          </DropdownMenuItem>
                          {!isStore && (
                            <>
                              <DropdownMenuItem
                                onSelect={() => openEditProduct(product)}
                              >
                                <Pencil />
                                Editar producto
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => setDeleting(product)}
                              >
                                <Trash2 />
                                Eliminar producto
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                );
              })}
              </div>
            </>
          )}
        </div>

        <div className={cn(viewTab !== "movements" && "hidden")}>
          <div className="flex items-center justify-between gap-2 border-b border-border/50 p-4">
            <div>
              <p className="font-heading text-sm font-bold">
                Movimientos del almacén
              </p>
              <p className="text-[0.68rem] text-muted-foreground">
                Entradas y salidas incluyen transferencias según su dirección.
                Filtra por día, busca o agrupa por fecha.
              </p>
            </div>
            <ToneBadge tone="default">{visibleMovements.length}</ToneBadge>
            <ExportButtons
              report="movimientos"
              params={{ warehouseId: warehouse.id }}
              label="Movimientos"
            />
          </div>

          <div className="flex flex-wrap gap-1 border-b border-border/50 bg-muted/25 px-3 py-2">
            {movementTabs.map((tab) => {
              const active = movementTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMovementTab(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-all",
                    active
                      ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                      : "text-muted-foreground hover:bg-card/50 hover:text-foreground"
                  )}
                >
                  {tab.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[0.6rem] leading-none tabular-nums",
                      active
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 border-b border-border/50 p-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={movementSearch}
                onChange={(event) => setMovementSearch(event.target.value)}
                placeholder="Buscar producto, almacén, nota o responsable..."
                className="h-9 pl-9"
                aria-label="Buscar movimientos"
              />
            </div>
            <Select
              value={movementDay || ALL_TYPES}
              onValueChange={(value) =>
                setMovementDay(value === ALL_TYPES ? "" : value)
              }
            >
              <SelectTrigger size="sm" className="sm:w-52" aria-label="Filtrar por día">
                <CalendarDays className="size-3.5" />
                <SelectValue placeholder="Todos los días" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_TYPES}>Todos los días</SelectItem>
                {movementDays.map(([key, heading]) => (
                  <SelectItem key={key} value={key}>
                    {heading}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <button
              type="button"
              onClick={() => setGroupMovements((value) => !value)}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[0.7rem] font-semibold transition-all",
                groupMovements
                  ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                  : "bg-muted/50 text-muted-foreground hover:text-foreground"
              )}
            >
              <CalendarDays className="size-3.5" />
              Agrupar por día
            </button>
          </div>

          {visibleMovements.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={
                  movementTab === "all"
                    ? "Sin movimientos para mostrar"
                    : movementTab === "in"
                      ? "Sin entradas registradas"
                      : movementTab === "out"
                        ? "Sin salidas registradas"
                        : "Sin transferencias registradas"
                }
                text={
                  movementSearch || movementDay
                    ? "Prueba con otro término o quita el filtro de día."
                    : "Cuando registres una entrada, salida o transferencia aparecerá aquí."
                }
              />
            </div>
          ) : groupMovements ? (
            <div className="max-h-[34rem] divide-y divide-border/40 overflow-y-auto">
              {movementGroups.map((group) => (
                <div key={group.key}>
                  <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border/40 bg-card/95 px-3.5 py-2 backdrop-blur">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-muted text-[0.58rem] font-bold text-muted-foreground">
                      {group.key.slice(8, 10)}
                    </span>
                    <span className="text-[0.72rem] font-semibold">
                      {group.heading}
                    </span>
                    <span className="ml-auto text-[0.62rem] text-muted-foreground">
                      {group.items.length} movimiento
                      {group.items.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <div className="divide-y divide-border/40">
                    {group.items.map((movement) => renderMovement(movement))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="max-h-[34rem] divide-y divide-border/40 overflow-y-auto">
              {visibleMovements.map((movement) => renderMovement(movement))}
            </div>
          )}
        </div>
      </div>

      <ProductDialog
        open={productDialog}
        onOpenChange={(open) => {
          setProductDialog(open);
          if (!open) setEditingProduct(null);
        }}
        warehouse={warehouse}
        categories={categories}
        product={editingProduct}
      />

      <StockDialog
        open={stockDialog.open}
        onOpenChange={(open) =>
          setStockDialog((current) => ({ ...current, open }))
        }
        warehouse={warehouse}
        warehouses={warehouses}
        products={products}
        levels={levels}
        employees={employees}
        isStore={isStore}
        kind={stockDialog.kind}
        initialProductId={stockDialog.productId}
      />

      <ProductionDialog
        open={productionOpen}
        onOpenChange={setProductionOpen}
        storeWarehouse={warehouse}
        warehouses={warehouses}
        products={products}
        recipes={recipes}
        levels={levels}
        employees={employees}
      />

      <TransferDialog
        open={transferDialog.open}
        onOpenChange={(open) =>
          setTransferDialog((current) => ({ ...current, open }))
        }
        warehouse={warehouse}
        warehouses={warehouses}
        products={productsWithStock}
        employees={employees}
        initialProductId={transferDialog.productId}
      />

      <LossDialog
        open={lossDialog.open}
        onOpenChange={(open) =>
          setLossDialog((current) => ({ ...current, open }))
        }
        warehouse={warehouse}
        products={productsWithStock}
        employees={employees}
        initialProductId={lossDialog.productId}
      />

      <WarehouseDialog
        open={editingWarehouse}
        onOpenChange={setEditingWarehouse}
        warehouse={warehouse}
      />

      <DeleteProductDialog
        product={deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      />
    </div>
  );
}

/* ───────────────────────── Diálogos ───────────────────────── */

function ProductDialog({
  open,
  onOpenChange,
  warehouse,
  categories,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warehouse: WarehouseDetail;
  categories: CategoryRow[];
  product: ProductRow | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<ProductType>(
    productTypeOf(product?.type)
  );
  const [currency, setCurrency] = useState<Currency>(
    currencyOf(product?.currency)
  );
  const [categoryId, setCategoryId] = useState<string>(
    product?.categoryId ?? NO_CATEGORY
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType(productTypeOf(product?.type));
    setCurrency(currencyOf(product?.currency));
    setCategoryId(product?.categoryId ?? NO_CATEGORY);
    setError(null);
  }, [open, product]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("type", type);
    formData.set("currency", currency);
    formData.set("categoryId", categoryId === NO_CATEGORY ? "" : categoryId);
    formData.set("warehouseId", warehouse.id);

    startTransition(async () => {
      const result = product
        ? await updateProduct(product.id, formData)
        : await createProduct(formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="size-4 text-primary" />
            {product ? "Editar producto" : "Nuevo producto"}
          </DialogTitle>
          <DialogDescription>
            {product
              ? `Actualiza los datos de "${product.name}". El stock se ajusta con entradas, salidas y transferencias.`
              : "El producto quedará en el catálogo de este almacén. Si indicas cantidad inicial se registra como entrada de stock."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
            <div className="space-y-1.5">
              <Label htmlFor="product-name" className="text-xs">
                Nombre *
              </Label>
              <Input
                id="product-name"
                name="name"
                defaultValue={product?.name ?? ""}
                placeholder="Ej: Café con leche"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-sku" className="text-xs">
                SKU / código
              </Label>
              <Input
                id="product-sku"
                name="sku"
                defaultValue={product?.sku ?? ""}
                placeholder="Opcional"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Tipo de producto</Label>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {PRODUCT_TYPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setType(option)}
                  className={cn(
                    "flex flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left transition-all",
                    type === option
                      ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                      : "bg-muted/45 text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <span className="text-[0.74rem] font-semibold">
                    {PRODUCT_TYPE_LABELS[option]}
                  </span>
                  <span
                    className={cn(
                      "text-[0.62rem] leading-snug",
                      type === option
                        ? "text-primary-foreground/80"
                        : "text-muted-foreground"
                    )}
                  >
                    {PRODUCT_TYPE_DESCRIPTIONS[option]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-unit" className="text-xs">
                Unidad de medida
              </Label>
              <Input
                id="product-unit"
                name="unit"
                defaultValue={product?.unit ?? ""}
                placeholder="u, kg, L..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-category" className="text-xs">
                Categoría
              </Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id="product-category" className="w-full">
                  <SelectValue placeholder="Sin categoría" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>Sin categoría</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-min" className="text-xs">
                Stock mínimo
              </Label>
              <Input
                id="product-min"
                name="minStock"
                type="number"
                min={0}
                step="any"
                defaultValue={product?.minStock ?? 5}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-cost" className="text-xs">
                Precio de costo
              </Label>
              <Input
                id="product-cost"
                name="costPrice"
                type="number"
                min={0}
                step="0.01"
                defaultValue={product?.costPrice ?? 0}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="product-sale" className="text-xs">
                Precio de venta
              </Label>
              <Input
                id="product-sale"
                name="salePrice"
                type="number"
                min={0}
                step="0.01"
                defaultValue={product?.salePrice ?? 0}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Moneda</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(["CUP", "USD"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setCurrency(option)}
                    className={cn(
                      "h-10 rounded-xl text-xs font-semibold transition-all",
                      currency === option
                        ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                        : "bg-muted/45 text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {!product && (
              <div className="space-y-1.5">
                <Label htmlFor="product-quantity" className="text-xs">
                  Cantidad inicial en este almacén
                </Label>
                <Input
                  id="product-quantity"
                  name="quantity"
                  type="number"
                  min={0}
                  step="any"
                  defaultValue={0}
                />
                <p className="text-[0.62rem] text-muted-foreground">
                  Se registra como una entrada de stock a tu nombre.
                </p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="product-expiration" className="text-xs">
                Fecha de vencimiento
              </Label>
              <Input
                id="product-expiration"
                name="expirationDate"
                type="date"
                defaultValue={
                  product?.expirationDate
                    ? product.expirationDate.slice(0, 10)
                    : ""
                }
              />
            </div>
          </div>

          <FormMessage error={error} />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? "Guardando..."
                : product
                  ? "Guardar cambios"
                  : "Crear producto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StockDialog({
  open,
  onOpenChange,
  warehouse,
  warehouses,
  products,
  levels,
  employees,
  isStore,
  kind,
  initialProductId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warehouse: WarehouseDetail;
  warehouses: WarehouseDetail[];
  products: ProductRow[];
  levels: LevelRow[];
  employees: EmployeeRow[];
  isStore: boolean;
  kind: StockKind;
  initialProductId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<StockKind>(kind);
  const [productId, setProductId] = useState(initialProductId);
  const [originId, setOriginId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("");
  const [notes, setNotes] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const otherWarehouses = useMemo(
    () => warehouses.filter((item) => item.id !== warehouse.id && item.active),
    [warehouses, warehouse.id]
  );
  const defaultOrigin =
    otherWarehouses.find((item) => item.type === "PRODUCTION")?.id ??
    otherWarehouses.find((item) => item.type === "WAREHOUSE")?.id ??
    otherWarehouses[0]?.id ??
    "";

  useEffect(() => {
    if (!open) return;
    setMode(kind);
    setProductId(initialProductId);
    setOriginId(defaultOrigin);
    setDestinationId("");
    setQuantity("1");
    setUnitCost("");
    setNotes("");
    setEmployeeId("");
    setError(null);
  }, [open, kind, initialProductId, defaultOrigin]);

  const product = products.find((item) => item.id === productId) ?? null;
  const origin = otherWarehouses.find((item) => item.id === originId) ?? null;
  const destination =
    otherWarehouses.find((item) => item.id === destinationId) ?? null;
  const isStoreEntry = isStore && mode === "ENTRY";
  const isTransfer =
    isStoreEntry || (mode === "EXIT" && Boolean(destinationId));

  const available = useMemo(() => {
    if (!product) return 0;
    if (isStoreEntry) {
      if (!originId) return 0;
      return (
        levels.find(
          (level) =>
            level.productId === product.id &&
            level.warehouseId === originId
        )?.quantity ?? 0
      );
    }
    return product.stock;
  }, [product, isStoreEntry, originId, levels]);

  const requested = roundQuantity(Number(quantity) || 0, 6);

  function selectProduct(value: string) {
    const next = value === NO_CATEGORY ? "" : value;
    setProductId(next);
    const found = products.find((item) => item.id === next);
    setUnitCost(found ? String(found.costPrice) : "");
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId) {
      setError("Selecciona un producto.");
      return;
    }
    if (isStoreEntry && !originId) {
      setError("Selecciona el almacén de origen.");
      return;
    }
    if (requested <= 0) {
      setError("La cantidad debe ser mayor que cero.");
      return;
    }
    if (
      (mode === "EXIT" || isStoreEntry) &&
      requested > available + 1e-9
    ) {
      const where = isStoreEntry
        ? `en ${origin?.name ?? "el almacén de origen"}`
        : "en este almacén";
      setError(`Solo hay ${formatQuantity(available)} disponibles ${where}.`);
      return;
    }

    const formData = new FormData();
    formData.set("productId", productId);
    formData.set("quantity", String(requested));
    formData.set("notes", notes);
    formData.set("employeeId", employeeId);

    if (isTransfer) {
      formData.set(
        "fromWarehouseId",
        isStoreEntry ? originId : warehouse.id
      );
      formData.set(
        "toWarehouseId",
        isStoreEntry ? warehouse.id : destinationId
      );
    } else {
      formData.set("warehouseId", warehouse.id);
      formData.set("kind", mode);
      formData.set("unitCost", unitCost);
    }

    startTransition(async () => {
      const result = isTransfer
        ? await transferStock(formData)
        : await adjustWarehouseStock(formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  const title = isStoreEntry
    ? "Entrada desde almacén"
    : mode === "ENTRY"
      ? "Registrar entrada"
      : "Dar salida";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {mode === "ENTRY" ? (
              <ArrowDownToLine className="size-4 text-primary" />
            ) : (
              <ArrowUpFromLine className="size-4 text-primary" />
            )}
            {title}
          </DialogTitle>
          <DialogDescription>
            {isStoreEntry
              ? `Elige de qué almacén sale la mercancía para el IPV. Queda registrada como salida en el almacén de origen y entrada en ${warehouse.name}.`
              : mode === "ENTRY"
                ? `Suma unidades al stock de ${warehouse.name}. Úsalo para compras, devoluciones o ajustes positivos.`
                : `Resta unidades del stock de ${warehouse.name}. Si eliges destino, se registra como transferencia; si no, como salida directa.`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-muted/40 p-1">
            {(["ENTRY", "EXIT"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setMode(option);
                  setError(null);
                }}
                className={cn(
                  "flex h-8 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all",
                  mode === option
                    ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {option === "ENTRY" ? (
                  <ArrowDownToLine className="size-3.5" />
                ) : (
                  <ArrowUpFromLine className="size-3.5" />
                )}
                {option === "ENTRY"
                  ? isStore
                    ? "Entrada"
                    : "Entrada"
                  : "Salida"}
              </button>
            ))}
          </div>

          {isStoreEntry && (
            <div className="space-y-1.5">
              <Label className="text-xs">Almacén de origen *</Label>
              <Select
                value={originId || NO_CATEGORY}
                onValueChange={(value) =>
                  setOriginId(value === NO_CATEGORY ? "" : value)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecciona el almacén de origen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY} disabled>
                    Selecciona el almacén de origen
                  </SelectItem>
                  {otherWarehouses.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[0.64rem] text-muted-foreground">
                Se descontará del almacén de origen y quedará registrado como
                salida/transferencia con su responsable y nota.
              </p>
            </div>
          )}

          {mode === "EXIT" && (
            <div className="space-y-1.5">
              <Label className="text-xs">Destino (opcional)</Label>
              <Select
                value={destinationId || NO_CATEGORY}
                onValueChange={(value) =>
                  setDestinationId(value === NO_CATEGORY ? "" : value)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Sin destino (salida directa)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>
                    Sin destino (salida directa)
                  </SelectItem>
                  {otherWarehouses.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {destination && (
                <p className="rounded-xl bg-muted/35 px-3 py-2 text-[0.66rem] leading-snug text-muted-foreground">
                  Se moverá stock de {warehouse.name} hacia {destination.name}.
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">Producto *</Label>
            <Select
              value={productId || NO_CATEGORY}
              onValueChange={selectProduct}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecciona un producto" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CATEGORY} disabled>
                  Selecciona un producto
                </SelectItem>
                {products.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} · {formatQuantity(item.stock)}{" "}
                    {item.unit ?? "u"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {product && (
            <div className="flex items-center justify-between rounded-xl bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                Disponible en{" "}
                {isStoreEntry ? (origin?.name ?? "el origen") : warehouse.name}
              </span>
              <span className="font-heading font-bold tabular-nums">
                {formatQuantityWithUnit(available, product.unit)}
              </span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="stock-quantity" className="text-xs">
                Cantidad *
              </Label>
              <Input
                id="stock-quantity"
                type="number"
                min={0}
                step="any"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
              {(mode === "EXIT" || isStoreEntry) && product && (
                <button
                  type="button"
                  className="text-[0.65rem] font-semibold text-primary hover:underline"
                  onClick={() => setQuantity(String(available))}
                >
                  Usar todo el disponible ({formatQuantity(available)})
                </button>
              )}
            </div>
            {mode === "ENTRY" && !isStore && (
              <div className="space-y-1.5">
                <Label htmlFor="stock-cost" className="text-xs">
                  Costo unitario
                </Label>
                <Input
                  id="stock-cost"
                  type="number"
                  min={0}
                  step="0.01"
                  value={unitCost}
                  onChange={(event) => setUnitCost(event.target.value)}
                  placeholder={product ? String(product.costPrice) : "0.00"}
                />
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="stock-notes" className="text-xs">
                Nota
              </Label>
              <Textarea
                id="stock-notes"
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={
                  isStoreEntry || mode === "EXIT"
                    ? "Motivo, destino, referencia..."
                    : "Proveedor, factura, motivo..."
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stock-employee" className="text-xs">
                Responsable
              </Label>
              <Select
                value={employeeId || NO_CATEGORY}
                onValueChange={(value) =>
                  setEmployeeId(value === NO_CATEGORY ? "" : value)
                }
              >
                <SelectTrigger id="stock-employee" className="w-full">
                  <SelectValue placeholder="Sin responsable" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>Sin responsable</SelectItem>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <FormMessage error={error} />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? "Registrando..."
                : isTransfer
                  ? isStoreEntry
                    ? "Registrar entrada"
                    : "Transferir"
                  : mode === "ENTRY"
                    ? "Registrar entrada"
                    : "Registrar salida"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProductionDialog({
  open,
  onOpenChange,
  storeWarehouse,
  warehouses,
  products,
  recipes,
  levels,
  employees,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeWarehouse: WarehouseDetail;
  warehouses: WarehouseDetail[];
  products: ProductRow[];
  recipes: RecipeRow[];
  levels: LevelRow[];
  employees: EmployeeRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [notes, setNotes] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProductId("");
    setQuantity("1");
    setNotes("");
    setEmployeeId("");
    setError(null);
  }, [open]);

  const recipeByProduct = useMemo(() => recipeMapOf(recipes), [recipes]);
  const unitByProduct = useMemo(() => unitMapOf(products), [products]);
  const levelMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const level of levels) {
      map.set(`${level.warehouseId}:${level.productId}`, level.quantity);
    }
    return map;
  }, [levels]);

  const productiveProducts = useMemo(() => {
    const activeIds = new Set(
      recipes.filter((recipe) => recipe.active).map((recipe) => recipe.productId)
    );
    return products.filter((product) => activeIds.has(product.id));
  }, [products, recipes]);

  const product = products.find((item) => item.id === productId) ?? null;
  const recipe = productId ? recipeByProduct.get(productId) ?? null : null;

  const requirements = useMemo(() => {
    if (!productId) return [];
    return recipeRequirementsForOne(
      productId,
      recipeByProduct,
      unitByProduct
    );
  }, [productId, recipeByProduct, unitByProduct]);

  const maxProducible = useMemo(() => {
    if (!productId || !recipe?.active) return 0;
    return maxProducibleFromRequirements(
      requirements,
      (pid, wid) => levelMap.get(`${wid}:${pid}`) ?? 0
    );
  }, [productId, recipe, requirements, levelMap]);

  const target = Math.max(0, Math.floor(Number(quantity) || 0));
  const toProduce = Math.min(target, maxProducible);

  const inputRows = requirements.map((requirement) => {
    const inputProduct = products.find(
      (item) => item.id === requirement.productId
    );
    const available =
      levelMap.get(`${requirement.warehouseId}:${requirement.productId}`) ?? 0;
    const warehouseName =
      warehouses.find((item) => item.id === requirement.warehouseId)?.name ??
      "Almacén";
    const needed = requirement.quantity * Math.max(toProduce, 1);
    return {
      ...requirement,
      productName: inputProduct?.name ?? "Insumo",
      unit: inputProduct?.unit ?? null,
      warehouseName,
      available,
      needed,
      missing: Math.max(0, needed - available),
    };
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId || !product || !recipe) {
      setError("Selecciona un producto elaborado con ficha técnica.");
      return;
    }
    if (!recipe.active) {
      setError("La ficha técnica de este producto está inactiva.");
      return;
    }
    if (target <= 0) {
      setError("Indica una cantidad mayor que cero.");
      return;
    }
    if (toProduce <= 0) {
      setError("No hay insumos suficientes para elaborar ni una unidad.");
      return;
    }
    const fallbackWarehouse = warehouses.find(
      (item) => item.id !== storeWarehouse.id && item.active
    );
    const productionWarehouseId =
      recipe.warehouseId !== storeWarehouse.id
        ? recipe.warehouseId
        : fallbackWarehouse?.id ?? "";
    if (!productionWarehouseId) {
      setError("No hay un almacén de insumos configurado.");
      return;
    }

    startTransition(async () => {
      const result = await produceProduct({
        productId,
        productionWarehouseId,
        storeWarehouseId: storeWarehouse.id,
        quantity: toProduce,
        notes: notes
          ? `${notes} · Elaboración en el día desde IPV`
          : "Elaboración en el día desde IPV",
        employeeId: employeeId || undefined,
        date: new Date(),
      });
      if (result?.error) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ChefHat className="size-4 text-primary" />
            Elaborar en el día
          </DialogTitle>
          <DialogDescription>
            Pide elaboraciones como pizzas o pan para el IPV. Los insumos se
            descuentan automáticamente de sus almacenes según la ficha técnica
            y el producto terminado entra a {storeWarehouse.name}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Producto elaborado *</Label>
            <Select
              value={productId || NO_CATEGORY}
              onValueChange={(value) => {
                setProductId(value === NO_CATEGORY ? "" : value);
                setError(null);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecciona un producto" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CATEGORY} disabled>
                  Selecciona un producto
                </SelectItem>
                {productiveProducts.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} · stock {formatQuantity(item.stock)}{" "}
                    {item.unit ?? "u"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {product && recipe && (
            <div className="space-y-2 rounded-2xl bg-muted/35 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Disponible para elaborar ahora
                </span>
                <span className="font-heading text-base font-bold tabular-nums">
                  {maxProducible} {product.unit ?? "u"}
                </span>
              </div>
              <div className="space-y-1">
                {inputRows.map((row) => (
                  <div
                    key={`${row.warehouseId}:${row.productId}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-[0.68rem]"
                  >
                    <span className="truncate">
                      {row.productName}{" "}
                      <span className="text-muted-foreground">
                        ×{formatQuantity(row.quantity)} {row.unit ?? "u"} ·{" "}
                        {row.warehouseName}
                      </span>
                    </span>
                    <span
                      className={
                        row.missing > 0
                          ? "font-semibold text-destructive"
                          : "font-medium text-emerald-600 dark:text-emerald-300"
                      }
                    >
                      {row.missing > 0
                        ? `falta ${formatQuantityWithUnit(row.missing, row.unit)}`
                        : `hay ${formatQuantityWithUnit(row.available, row.unit)}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prod-quantity" className="text-xs">
                Cantidad a elaborar *
              </Label>
              <Input
                id="prod-quantity"
                type="number"
                min={1}
                step={1}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
              {product && (
                <p className="text-[0.64rem] text-muted-foreground">
                  Se elaborarán{" "}
                  <span className="font-semibold text-foreground">
                    {toProduce}
                  </span>{" "}
                  de {target} solicitadas.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prod-employee" className="text-xs">
                Responsable
              </Label>
              <Select
                value={employeeId || NO_CATEGORY}
                onValueChange={(value) =>
                  setEmployeeId(value === NO_CATEGORY ? "" : value)
                }
              >
                <SelectTrigger id="prod-employee" className="w-full">
                  <SelectValue placeholder="Sin responsable" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>Sin responsable</SelectItem>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-notes" className="text-xs">
              Nota (opcional)
            </Label>
            <Textarea
              id="prod-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej: pedido del mediodía"
            />
          </div>

          <FormMessage error={error} />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || !productId}>
              {pending
                ? "Elaborando..."
                : `Elaborar ${product ? `${toProduce} × ${product.name}` : ""}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TransferDialog({
  open,
  onOpenChange,
  warehouse,
  warehouses,
  products,
  employees,
  initialProductId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warehouse: WarehouseDetail;
  warehouses: WarehouseDetail[];
  products: ProductRow[];
  employees: EmployeeRow[];
  initialProductId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const destinations = useMemo(
    () =>
      warehouses.filter(
        (item) => item.id !== warehouse.id && item.active
      ),
    [warehouses, warehouse.id]
  );
  const defaultDestination =
    destinations.find((item) => item.type === "STORE")?.id ??
    destinations[0]?.id ??
    "";

  const [productId, setProductId] = useState(initialProductId);
  const [destinationId, setDestinationId] = useState(defaultDestination);
  const [quantity, setQuantity] = useState("1");
  const [notes, setNotes] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProductId(initialProductId);
    setDestinationId(defaultDestination);
    setQuantity("1");
    setNotes("");
    setEmployeeId("");
    setError(null);
  }, [open, initialProductId, defaultDestination]);

  const product = products.find((item) => item.id === productId) ?? null;
  const available = product?.stock ?? 0;
  const destination = destinations.find((item) => item.id === destinationId);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId) {
      setError("Selecciona un producto.");
      return;
    }
    if (!destinationId) {
      setError("Selecciona el almacén de destino.");
      return;
    }
    const requested = roundQuantity(Number(quantity) || 0, 6);
    if (requested <= 0) {
      setError("La cantidad debe ser mayor que cero.");
      return;
    }
    if (requested > available + 1e-9) {
      setError(
        `Solo hay ${formatQuantity(available)} disponibles en este almacén.`
      );
      return;
    }

    const formData = new FormData();
    formData.set("productId", productId);
    formData.set("fromWarehouseId", warehouse.id);
    formData.set("toWarehouseId", destinationId);
    formData.set("quantity", String(requested));
    formData.set("notes", notes);
    formData.set("employeeId", employeeId);

    startTransition(async () => {
      const result = await transferStock(formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRight className="size-4 text-primary" />
            Transferir stock
          </DialogTitle>
          <DialogDescription>
            Mueve unidades desde {warehouse.name} hacia otra ubicación. El
            stock se descuenta aquí y se suma en el destino.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Producto *</Label>
            <Select
              value={productId || NO_CATEGORY}
              onValueChange={(value) =>
                setProductId(value === NO_CATEGORY ? "" : value)
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecciona un producto" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CATEGORY} disabled>
                  Selecciona un producto
                </SelectItem>
                {products.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} · {formatQuantity(item.stock)} {item.unit ?? "u"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Destino *</Label>
            <Select value={destinationId} onValueChange={setDestinationId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecciona el destino" />
              </SelectTrigger>
              <SelectContent>
                {destinations.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {destination && (
              <p className="rounded-xl bg-muted/35 px-3 py-2 text-[0.66rem] leading-snug text-muted-foreground">
                {WAREHOUSE_TYPE_DESCRIPTIONS[destination.type]}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="transfer-quantity" className="text-xs">
                Cantidad a mover *
              </Label>
              <Input
                id="transfer-quantity"
                type="number"
                min={0}
                max={available}
                step="any"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
              {product && (
                <div className="flex items-center justify-between text-[0.65rem] text-muted-foreground">
                  <span>
                    Disponible: {formatQuantity(available)}{" "}
                    {product.unit ?? "u"}
                  </span>
                  <button
                    type="button"
                    className="font-semibold text-primary hover:underline"
                    onClick={() => setQuantity(String(available))}
                  >
                    Usar todo
                  </button>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="transfer-employee" className="text-xs">
                Responsable
              </Label>
              <Select
                value={employeeId || NO_CATEGORY}
                onValueChange={(value) =>
                  setEmployeeId(value === NO_CATEGORY ? "" : value)
                }
              >
                <SelectTrigger id="transfer-employee" className="w-full">
                  <SelectValue placeholder="Sin responsable" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>Sin responsable</SelectItem>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-notes" className="text-xs">
              Nota
            </Label>
            <Textarea
              id="transfer-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej: Reposición del piso de venta"
            />
          </div>

          <FormMessage error={error} />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || !destinationId}>
              {pending ? "Transfiriendo..." : "Transferir"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LossDialog({
  open,
  onOpenChange,
  warehouse,
  products,
  employees,
  initialProductId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warehouse: WarehouseDetail;
  products: ProductRow[];
  employees: EmployeeRow[];
  initialProductId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [productId, setProductId] = useState(initialProductId);
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState<string>(LOSS_REASONS[0]);
  const [notes, setNotes] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProductId(initialProductId);
    setQuantity("1");
    setReason(LOSS_REASONS[0]);
    setNotes("");
    setEmployeeId("");
    setError(null);
  }, [open, initialProductId]);

  const product = products.find((item) => item.id === productId) ?? null;
  const available = product?.stock ?? 0;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId || !product) {
      setError("Selecciona un producto.");
      return;
    }
    const requested = roundQuantity(Number(quantity) || 0, 6);
    if (requested <= 0) {
      setError("La cantidad debe ser mayor que cero.");
      return;
    }
    if (requested > available + 1e-9) {
      setError(
        `Solo hay ${formatQuantity(available)} disponibles en este almacén.`
      );
      return;
    }

    const formData = new FormData();
    formData.set("productId", productId);
    formData.set("quantity", String(requested));
    formData.set("unitPrice", String(product.costPrice));
    formData.set("currency", product.currency);
    formData.set("warehouseId", warehouse.id);
    formData.set("employeeId", employeeId);
    formData.set(
      "notes",
      notes ? `${reason}: ${notes}` : String(reason)
    );

    startTransition(async () => {
      const result = await createLoss(formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TriangleAlert className="size-4 text-destructive" />
            Registrar pérdida
          </DialogTitle>
          <DialogDescription>
            Da de baja unidades por vencimiento, daño o extravío. Queda
            registrado con su costo para los reportes.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Producto *</Label>
            <Select
              value={productId || NO_CATEGORY}
              onValueChange={(value) =>
                setProductId(value === NO_CATEGORY ? "" : value)
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecciona un producto" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CATEGORY} disabled>
                  Selecciona un producto
                </SelectItem>
                {products.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} · {formatQuantity(item.stock)} {item.unit ?? "u"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="loss-quantity" className="text-xs">
                Cantidad *
              </Label>
              <Input
                id="loss-quantity"
                type="number"
                min={0}
                max={available}
                step="any"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
              {product && (
                <p className="text-[0.65rem] text-muted-foreground">
                  Disponible: {formatQuantity(available)}{" "}
                  {product.unit ?? "u"} · Costo:{" "}
                  {formatMoney(product.costPrice, product.currency)}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Motivo</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LOSS_REASONS.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="loss-notes" className="text-xs">
                Detalle
              </Label>
              <Textarea
                id="loss-notes"
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ej: Se rompió una caja al moverla"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loss-employee" className="text-xs">
                Responsable
              </Label>
              <Select
                value={employeeId || NO_CATEGORY}
                onValueChange={(value) =>
                  setEmployeeId(value === NO_CATEGORY ? "" : value)
                }
              >
                <SelectTrigger id="loss-employee" className="w-full">
                  <SelectValue placeholder="Sin responsable" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>Sin responsable</SelectItem>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <FormMessage error={error} />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending ? "Registrando..." : "Registrar pérdida"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteProductDialog({
  product,
  onOpenChange,
}: {
  product: ProductRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (product) setError(null);
  }, [product]);

  return (
    <AlertDialog
      open={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) {
          setError(null);
          onOpenChange(false);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminar producto</AlertDialogTitle>
          <AlertDialogDescription>
            ¿Seguro que quieres eliminar “{product?.name}”? También se borran
            sus niveles de stock e historial. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              if (!product) return;
              startTransition(async () => {
                const result = await deleteProduct(product.id);
                if (result?.error) {
                  setError(result.error);
                  return;
                }
                onOpenChange(false);
                router.refresh();
              });
            }}
          >
            {pending ? "Eliminando..." : "Sí, eliminar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
