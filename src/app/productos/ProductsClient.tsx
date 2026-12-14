"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Boxes,
  Pencil,
  Plus,
  Search,
  Store,
  Tag,
  Tags,
} from "lucide-react";
import {
  createCategory,
  createProduct,
  deleteProduct,
  updateProduct,
} from "@/lib/actions";
import { FormMessage, SubmitButton, DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { daysUntil, formatDate, formatMoney, todayInputValue } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Category, Product } from "@prisma/client";

type ProductWithCategory = Product & {
  category: Category | null;
  stockLevels?: { warehouseId: string; quantity: number }[];
};

const emptyForm = {
  name: "",
  sku: "",
  unit: "",
  quantity: "0",
  minStock: "5",
  costPrice: "0",
  margin: "30",
  salePrice: "0",
  currency: "CUP",
  expirationDate: "",
  categoryId: "",
};

function marginOf(cost: number, sale: number): string {
  if (cost <= 0) return "0";
  return String(Math.round((sale / cost - 1) * 1000) / 10);
}

function saleFromMargin(cost: number, margin: number): string {
  if (!Number.isFinite(margin)) return "0";
  return (Math.round(cost * (1 + margin / 100) * 100) / 100).toFixed(2);
}

function stockTone(quantity: number, minStock: number) {
  if (quantity === 0) return "danger" as const;
  if (quantity <= minStock) return "warning" as const;
  return "success" as const;
}

function ipvStock(product: ProductWithCategory, storeId: string) {
  return (
    product.stockLevels?.find((level) => level.warehouseId === storeId)
      ?.quantity ?? 0
  );
}

function expirationTone(days: number) {
  if (days <= 7) return "danger" as const;
  if (days <= 30) return "warning" as const;
  return "default" as const;
}

export function ProductsClient({
  products,
  categories,
  storeId,
}: {
  products: ProductWithCategory[];
  categories: Category[];
  storeId: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState("all");
  const [editing, setEditing] = useState<ProductWithCategory | null>(null);
  const [creating, setCreating] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((product) => {
      if (
        categoryFilter !== "all" &&
        (product.categoryId ?? "none") !== categoryFilter
      )
        return false;
      if (stockFilter === "low" && product.quantity > product.minStock)
        return false;
      if (stockFilter === "out" && product.quantity !== 0) return false;
      if (!needle) return true;
      return (
        product.name.toLowerCase().includes(needle) ||
        (product.sku ?? "").toLowerCase().includes(needle) ||
        (product.category?.name ?? "").toLowerCase().includes(needle)
      );
    });
  }, [products, search, categoryFilter, stockFilter]);

  function openCreate() {
    setForm(emptyForm);
    setMessage({});
    setCreating(true);
    setEditing(null);
  }

  function openEdit(product: ProductWithCategory) {
    setForm({
      name: product.name,
      sku: product.sku ?? "",
      unit: product.unit ?? "",
      quantity: String(product.quantity),
      minStock: String(product.minStock),
      costPrice: String(product.costPrice),
      margin: marginOf(Number(product.costPrice), Number(product.salePrice)),
      salePrice: String(product.salePrice),
      currency: product.currency,
      expirationDate: product.expirationDate
        ? todayInputValue(new Date(product.expirationDate))
        : "",
      categoryId: product.categoryId ?? "",
    });
    setMessage({});
    setEditing(product);
    setCreating(false);
  }

  function closeProductDialog() {
    setCreating(false);
    setEditing(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = editing
        ? await updateProduct(editing.id, formData)
        : await createProduct(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      closeProductDialog();
      setMessage({});
      router.refresh();
    });
  }

  const productDialogOpen = creating || Boolean(editing);
  const marginValue = Number(form.margin) || 0;
  const saleValue = Number(form.salePrice) || 0;
  const costValue = Number(form.costPrice) || 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-[var(--shadow-soft-sm)] xl:flex-row xl:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar producto, SKU o categoría..."
            className="border-0 bg-muted/35 pl-10 shadow-none"
            aria-label="Buscar productos"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger
              className="w-[150px] bg-muted/35"
              aria-label="Filtrar por categoría"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toda categoría</SelectItem>
              <SelectItem value="none">Sin categoría</SelectItem>
              {categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={stockFilter} onValueChange={setStockFilter}>
            <SelectTrigger
              className="w-[140px] bg-muted/35"
              aria-label="Filtrar por stock"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo el stock</SelectItem>
              <SelectItem value="low">Stock bajo</SelectItem>
              <SelectItem value="out">Agotados</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => setCatOpen(true)}>
            <Tags />
            Categoría
          </Button>
          <Button onClick={openCreate}>
            <Plus />
            Producto
          </Button>
        </div>
      </div>

      {(message.error || message.success) && (
        <FormMessage error={message.error} success={message.success} />
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Boxes className="size-5" />}
          title={
            products.length === 0 ? "Tu catálogo está vacío" : "Sin resultados"
          }
          text={
            products.length === 0
              ? "Crea tu primer producto para empezar a vender."
              : "Prueba con otra búsqueda o cambia los filtros."
          }
          action={
            products.length === 0 ? (
              <Button size="sm" onClick={openCreate}>
                <Plus />
                Crear producto
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)] lg:block">
            <Table className="min-w-[880px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead className="text-right">Costo</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead>Vence</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((product) => {
                  const days = product.expirationDate
                    ? daysUntil(product.expirationDate)
                    : null;
                  const margin =
                    Number(product.costPrice) > 0
                      ? ((Number(product.salePrice) - Number(product.costPrice)) /
                          Number(product.costPrice)) *
                        100
                      : 0;
                  const capacity = Math.max(
                    product.minStock * 3,
                    product.quantity,
                    1
                  );
                  const ipv = ipvStock(product, storeId);
                  return (
                    <TableRow key={product.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary">
                            <Boxes className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">
                              {product.name}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.62rem] text-muted-foreground">
                              {product.sku && <span>{product.sku}</span>}
                              {product.category && (
                                <ToneBadge tone="info">
                                  {product.category.name}
                                </ToneBadge>
                              )}
                              {!product.category && <span>Sin categoría</span>}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <ToneBadge
                            tone={stockTone(product.quantity, product.minStock)}
                          >
                            {product.quantity} {product.unit ?? "uds"}
                          </ToneBadge>
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                product.quantity === 0
                                  ? "bg-destructive"
                                  : product.quantity <= product.minStock
                                    ? "bg-amber-500"
                                    : "bg-emerald-500"
                              )}
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(
                                    6,
                                    (product.quantity / capacity) * 100
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                        <p className="mt-1 text-[0.6rem] text-muted-foreground">
                          Mínimo {product.minStock}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[0.6rem] font-medium text-primary">
                          <Store className="size-3" />
                          IPV {ipv} {product.unit ?? "uds"}
                        </p>
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                        {formatMoney(product.costPrice, product.currency)}
                      </TableCell>
                      <TableCell className="text-right">
                        <p className="text-xs font-semibold tabular-nums">
                          {formatMoney(product.salePrice, product.currency)}
                        </p>
                        <p
                          className={cn(
                            "text-[0.62rem] font-medium tabular-nums",
                            margin >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                          )}
                        >
                          {margin >= 0 ? "+" : ""}
                          {margin.toFixed(1)}% margen
                        </p>
                      </TableCell>
                      <TableCell>
                        {days === null ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <ToneBadge tone={expirationTone(days)}>
                            {days < 0
                              ? `Vencido ${Math.abs(days)}d`
                              : days === 0
                                ? "Vence hoy"
                                : formatDate(product.expirationDate!)}
                          </ToneBadge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openEdit(product)}
                            aria-label={`Editar ${product.name}`}
                          >
                            <Pencil />
                          </Button>
                          <DeleteButton
                            action={deleteProduct}
                            id={product.id}
                            iconOnly
                            confirmText={`¿Eliminar "${product.name}"? Esta acción no se puede deshacer.`}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:hidden">
            {filtered.map((product) => {
              const days = product.expirationDate
                ? daysUntil(product.expirationDate)
                : null;
              const ipv = ipvStock(product, storeId);
              return (
                <div
                  key={product.id}
                  className="rounded-3xl bg-card p-3.5 shadow-[var(--shadow-soft-sm)]"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary">
                      <Boxes className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">
                        {product.name}
                      </p>
                      <p className="text-[0.62rem] text-muted-foreground">
                        {product.category?.name ?? "Sin categoría"}
                        {product.sku ? ` · ${product.sku}` : ""}
                      </p>
                    </div>
                    <ToneBadge
                      tone={stockTone(product.quantity, product.minStock)}
                    >
                      {product.quantity} {product.unit ?? "uds"}
                    </ToneBadge>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[0.6rem] text-muted-foreground">Precio</p>
                      <p className="text-sm font-bold tabular-nums">
                        {formatMoney(product.salePrice, product.currency)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[0.6rem] text-muted-foreground">Costo</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatMoney(product.costPrice, product.currency)}
                      </p>
                    </div>
                    {days !== null && (
                      <ToneBadge tone={expirationTone(days)}>
                        <CalendarClock />
                        {days < 0 ? "Vencido" : `${days}d`}
                      </ToneBadge>
                    )}
                  </div>
                  <div className="mt-2.5 flex justify-end gap-1 border-t border-border/50 pt-2">
                    <span className="mr-auto flex items-center gap-1 text-[0.62rem] font-medium text-primary">
                      <Store className="size-3" />
                      IPV {ipv} {product.unit ?? "uds"}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(product)}
                    >
                      <Pencil />
                      Editar
                    </Button>
                    <DeleteButton
                      action={deleteProduct}
                      id={product.id}
                      iconOnly
                      confirmText={`¿Eliminar "${product.name}"?`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <Dialog
        open={productDialogOpen}
        onOpenChange={(open) => {
          if (!open) closeProductDialog();
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Editar producto" : "Nuevo producto"}
            </DialogTitle>
            <DialogDescription>
              Define precios, existencias y vencimiento. El margen se calcula
              automáticamente.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Nombre *" htmlFor="product-name">
              <Input
                id="product-name"
                name="name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                placeholder="Ej: Arroz 1kg"
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="SKU" htmlFor="product-sku">
                <Input
                  id="product-sku"
                  name="sku"
                  value={form.sku}
                  onChange={(event) =>
                    setForm({ ...form, sku: event.target.value })
                  }
                  placeholder="Opcional"
                />
              </Field>
              <Field label="Unidad" htmlFor="product-unit">
                <Input
                  id="product-unit"
                  name="unit"
                  value={form.unit}
                  onChange={(event) =>
                    setForm({ ...form, unit: event.target.value })
                  }
                  placeholder="kg, litro, caja"
                />
              </Field>
              <Field label="Categoría" htmlFor="product-category">
                <Select
                  value={form.categoryId || "none"}
                  onValueChange={(value) =>
                    setForm({
                      ...form,
                      categoryId: value === "none" ? "" : value,
                    })
                  }
                >
                  <SelectTrigger id="product-category" className="w-full">
                    <SelectValue placeholder="Sin categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin categoría</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <input
                  type="hidden"
                  name="categoryId"
                  value={form.categoryId}
                />
              </Field>
            </div>

            <div className="rounded-2xl bg-muted/30 p-3">
              <p className="mb-2.5 flex items-center gap-1.5 text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                <Tags className="size-3.5" />
                Inventario
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Stock total" htmlFor="product-quantity">
                  <Input
                    id="product-quantity"
                    name="quantity"
                    type="number"
                    min="0"
                    value={form.quantity}
                    onChange={(event) =>
                      setForm({ ...form, quantity: event.target.value })
                    }
                  />
                </Field>
                <Field label="Stock mínimo" htmlFor="product-minstock">
                  <Input
                    id="product-minstock"
                    name="minStock"
                    type="number"
                    min="0"
                    value={form.minStock}
                    onChange={(event) =>
                      setForm({ ...form, minStock: event.target.value })
                    }
                  />
                </Field>
                <Field label="Moneda" htmlFor="product-currency">
                  <Select
                    value={form.currency}
                    onValueChange={(value) =>
                      setForm({ ...form, currency: value })
                    }
                  >
                    <SelectTrigger id="product-currency" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CUP">CUP</SelectItem>
                      <SelectItem value="USD">USD</SelectItem>
                    </SelectContent>
                  </Select>
                  <input
                    type="hidden"
                    name="currency"
                    value={form.currency}
                  />
                </Field>
              </div>
            </div>

            <div className="rounded-2xl bg-muted/30 p-3">
              <p className="mb-2.5 flex items-center gap-1.5 text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                <Tag className="size-3.5" />
                Precios
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Costo" htmlFor="product-cost">
                  <Input
                    id="product-cost"
                    name="costPrice"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.costPrice}
                    onChange={(event) => {
                      const cost = event.target.value;
                      const margin = parseFloat(form.margin);
                      setForm({
                        ...form,
                        costPrice: cost,
                        salePrice: saleFromMargin(
                          parseFloat(cost) || 0,
                          Number.isFinite(margin) ? margin : 0
                        ),
                      });
                    }}
                  />
                </Field>
                <Field label="Margen (%)" htmlFor="product-margin">
                  <Input
                    id="product-margin"
                    type="number"
                    step="1"
                    value={form.margin}
                    onChange={(event) => {
                      const margin = event.target.value;
                      setForm({
                        ...form,
                        margin,
                        salePrice: saleFromMargin(
                          parseFloat(form.costPrice) || 0,
                          parseFloat(margin) || 0
                        ),
                      });
                    }}
                    placeholder="30"
                  />
                </Field>
                <Field label="Precio de venta" htmlFor="product-sale">
                  <Input
                    id="product-sale"
                    name="salePrice"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.salePrice}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        salePrice: event.target.value,
                        margin: marginOf(
                          costValue,
                          parseFloat(event.target.value) || 0
                        ),
                      })
                    }
                  />
                </Field>
              </div>
              <div className="mt-2.5 flex items-center justify-between rounded-xl bg-card px-3 py-2 text-xs">
                <span className="text-muted-foreground">
                  Ganancia por unidad
                </span>
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    saleValue - costValue >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-destructive"
                  )}
                >
                  {formatMoney(saleValue - costValue, form.currency)} ·{" "}
                  {marginValue.toFixed(1)}%
                </span>
              </div>
            </div>

            <Field label="Fecha de vencimiento" htmlFor="product-expiration">
              <Input
                id="product-expiration"
                name="expirationDate"
                type="date"
                value={form.expirationDate}
                onChange={(event) =>
                  setForm({ ...form, expirationDate: event.target.value })
                }
              />
            </Field>

            <FormMessage error={message.error} />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeProductDialog}
              >
                Cancelar
              </Button>
              <SubmitButton pending={pending}>
                {editing ? "Guardar cambios" : "Crear producto"}
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tags className="size-4 text-primary" />
              Nueva categoría
            </DialogTitle>
            <DialogDescription>
              Agrupa productos para encontrarlos más rápido en el POS.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const formData = new FormData(event.currentTarget);
              startTransition(async () => {
                const result = await createCategory(formData);
                if (result?.error) {
                  setMessage({ error: result.error });
                  return;
                }
                setCatOpen(false);
                setMessage({});
                router.refresh();
              });
            }}
            className="space-y-3"
          >
            <Field label="Nombre *" htmlFor="category-name">
              <Input
                id="category-name"
                name="name"
                required
                placeholder="Ej: Alimentos"
              />
            </Field>
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {categories.map((category) => (
                  <ToneBadge key={category.id} tone="default">
                    {category.name}
                  </ToneBadge>
                ))}
              </div>
            )}
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCatOpen(false)}
              >
                Cancelar
              </Button>
              <SubmitButton pending={pending}>Crear categoría</SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs">
        {label}
      </Label>
      {children}
    </div>
  );
}
