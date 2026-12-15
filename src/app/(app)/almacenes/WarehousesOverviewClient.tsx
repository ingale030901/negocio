"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  FolderTree,
  MapPin,
  Pencil,
  Plus,
  Store,
  Warehouse,
} from "lucide-react";
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from "@/lib/actions";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/empty-state";
import { DeleteButton, FormMessage } from "@/components/forms";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";
import { WarehouseDialog, type WarehouseOption } from "./warehouse-dialog";
import {
  WarehouseTypeBadge,
  WarehouseTypeIcon,
  warehouseTypeIconClass,
} from "./warehouse-meta";
import {
  WarehouseDetailClient,
  type LevelRow,
  type MovementRow,
  type ProductRow,
  type RecipeRow,
  type WarehouseDetail,
} from "./[id]/WarehouseDetailClient";

export type WarehouseOverviewRow = WarehouseOption & {
  withStock: number;
  units: number;
  lowStock: number;
  valueCUP: number;
  valueUSD: number;
};

export type CategoryRow = {
  id: string;
  name: string;
  productCount: number;
};

export type IpvDetail = {
  warehouse: WarehouseDetail;
  warehouses: WarehouseDetail[];
  products: ProductRow[];
  employees: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  movements: MovementRow[];
  levels: LevelRow[];
  recipes: RecipeRow[];
};

export function WarehousesOverviewClient({
  rows,
  categories,
  ipv,
}: {
  rows: WarehouseOverviewRow[];
  categories: CategoryRow[];
  ipv: IpvDetail | null;
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseOption | null>(null);
  const [tab, setTab] = useState<"locations" | "ipv" | "categories">(
    "locations"
  );
  const [categoryDialog, setCategoryDialog] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryRow | null>(
    null
  );
  const [categoryMessage, setCategoryMessage] = useState<{
    error?: string;
  }>({});
  const [pending, startTransition] = useTransition();

  function openEdit(row: WarehouseOverviewRow) {
    setEditing(row);
    setDialogOpen(true);
  }

  function openCategory(category?: CategoryRow) {
    setEditingCategory(category ?? null);
    setCategoryMessage({});
    setCategoryDialog(true);
  }

  function submitCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = editingCategory
        ? await updateCategory(editingCategory.id, formData)
        : await createCategory(formData);
      if (result?.error) {
        setCategoryMessage({ error: result.error });
        return;
      }
      setCategoryDialog(false);
      setEditingCategory(null);
      setCategoryMessage({});
      router.refresh();
    });
  }

  return (
    <>
      <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-[var(--shadow-soft-sm)] sm:flex-row sm:items-center sm:justify-between">
        <div className="soft-inset flex w-full rounded-2xl p-1 sm:w-auto">
          {[
            {
              value: "locations" as const,
              label: "Ubicaciones",
              icon: Warehouse,
              count: rows.length,
            },
            {
              value: "ipv" as const,
              label: "IPV",
              icon: Store,
              count: ipv?.products.length ?? 0,
            },
            {
              value: "categories" as const,
              label: "Categorías",
              icon: FolderTree,
              count: categories.length,
            },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setTab(option.value)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[0.72rem] font-semibold transition-all sm:flex-none",
                tab === option.value
                  ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <option.icon className="size-3.5" />
              {option.label}
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[0.58rem] font-bold">
                {option.count}
              </span>
            </button>
          ))}
        </div>
        {tab === "categories" && (
          <Button size="sm" onClick={() => openCategory()}>
            <Plus />
            Nueva categoría
          </Button>
        )}
      </div>

      {tab === "locations" && (
        <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 p-4">
            <div>
              <p className="font-heading text-sm font-bold">Ubicaciones</p>
              <p className="text-[0.68rem] text-muted-foreground">
                Entra en un almacén para gestionar su catálogo de productos y
                sus movimientos.
              </p>
            </div>
            <span className="text-[0.68rem] font-semibold text-muted-foreground">
              {rows.length} {rows.length === 1 ? "ubicación" : "ubicaciones"}
            </span>
          </div>

          {rows.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Aún no tienes ubicaciones"
                text="Crea tu primer almacén para empezar a controlar el stock."
              />
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="group flex flex-col gap-3 p-4 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
                >
                  <Link
                    href={`/almacenes/${row.id}`}
                    className="flex min-w-0 flex-1 items-start gap-3"
                  >
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                        warehouseTypeIconClass(row.type)
                      )}
                    >
                      <WarehouseTypeIcon type={row.type} className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-heading text-sm font-bold">
                          {row.name}
                        </span>
                        <WarehouseTypeBadge type={row.type} />
                        {!row.active && (
                          <ToneBadge tone="default">Inactivo</ToneBadge>
                        )}
                        {row.lowStock > 0 && (
                          <ToneBadge tone="warning">
                            {row.lowStock} con stock bajo
                          </ToneBadge>
                        )}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.68rem] text-muted-foreground">
                        {row.address && (
                          <>
                            <span className="flex items-center gap-1">
                              <MapPin className="size-3" />
                              {row.address}
                            </span>
                            <span className="text-border">·</span>
                          </>
                        )}
                        <span>{row.withStock} productos</span>
                        <span>·</span>
                        <span>{row.units} uds</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {formatMoney(row.valueCUP, "CUP")}
                        </span>
                        {row.valueUSD > 0 && (
                          <span className="tabular-nums">
                            + {formatMoney(row.valueUSD, "USD")}
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>

                  <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Editar ${row.name}`}
                      title="Editar almacén"
                      onClick={() => openEdit(row)}
                    >
                      <Pencil />
                    </Button>
                    <Button variant="soft" size="sm" asChild>
                      <Link href={`/almacenes/${row.id}`}>
                        Gestionar
                        <ChevronRight className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "ipv" && (
        <div className="space-y-3">
          {ipv ? (
            <>
              <div className="flex items-start gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-300">
                  <Store className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-heading text-sm font-bold">
                    Piso de venta (IPV)
                  </p>
                  <p className="text-[0.68rem] text-muted-foreground">
                    Aquí gestionas solo el IPV: su catálogo, su stock y sus
                    movimientos. Las entradas desde otro almacén quedan
                    registradas como salida en su origen.
                  </p>
                </div>
              </div>
              <WarehouseDetailClient
                warehouse={ipv.warehouse}
                warehouses={ipv.warehouses}
                products={ipv.products}
                employees={ipv.employees}
                categories={ipv.categories}
                movements={ipv.movements}
                levels={ipv.levels}
                recipes={ipv.recipes}
                embedded
              />
            </>
          ) : (
            <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
              <EmptyState
                title="No se pudo cargar el IPV"
                text="Revisa la conexión con la base de datos y vuelve a intentarlo."
              />
            </div>
          )}
        </div>
      )}

      {tab === "categories" && (
        <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 p-4">
            <div>
              <p className="font-heading text-sm font-bold">
                Categorías de productos
              </p>
              <p className="text-[0.68rem] text-muted-foreground">
                Organiza tu catálogo. Estas categorías aparecen al crear o
                editar productos en cada almacén.
              </p>
            </div>
            <span className="text-[0.68rem] font-semibold text-muted-foreground">
              {categories.length}{" "}
              {categories.length === 1 ? "categoría" : "categorías"}
            </span>
          </div>

          {categories.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Aún no hay categorías"
                text="Crea categorías como Bebidas, Carnes, Harinas o Limpieza para clasificar tus productos."
                action={
                  <Button size="sm" onClick={() => openCategory()}>
                    <Plus />
                    Crear categoría
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {categories.map((category) => (
                <div
                  key={category.id}
                  className="flex items-center gap-3 rounded-2xl bg-muted/30 px-3 py-2.5"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-[var(--shadow-soft-sm)]">
                    <FolderTree className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {category.name}
                    </p>
                    <p className="text-[0.62rem] text-muted-foreground">
                      {category.productCount} producto
                      {category.productCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Editar categoría ${category.name}`}
                      onClick={() => openCategory(category)}
                    >
                      <Pencil />
                    </Button>
                    <DeleteButton
                      action={deleteCategory}
                      id={category.id}
                      iconOnly
                      confirmText={`¿Eliminar la categoría "${category.name}"?`}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <WarehouseDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
        warehouse={editing}
      />

      <Dialog
        open={categoryDialog}
        onOpenChange={(open) => {
          setCategoryDialog(open);
          if (!open) setEditingCategory(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderTree className="size-4 text-primary" />
              {editingCategory ? "Editar categoría" : "Nueva categoría"}
            </DialogTitle>
            <DialogDescription>
              Nombre visible al clasificar productos en los almacenes.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCategory} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="category-name" className="text-xs">
                Nombre
              </Label>
              <Input
                id="category-name"
                name="name"
                defaultValue={editingCategory?.name ?? ""}
                placeholder="Ej: Bebidas"
                required
              />
            </div>
            <FormMessage error={categoryMessage.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCategoryDialog(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando..." : "Guardar categoría"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
