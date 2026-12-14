"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CalendarDays,
  CircleCheck,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Search,
  ShoppingCart,
  Truck,
  UserRound,
  Wallet,
} from "lucide-react";
import {
  createSupplier,
  deleteSupplier,
  updateSupplier,
} from "@/lib/actions";
import { formatDate, formatMoney, initials } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage, SubmitButton, DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";

export type SupplierRow = {
  id: string;
  name: string;
  contact: string | null;
  phone: string | null;
  notes: string | null;
  purchases: number;
  totals: { CUP: number; USD: number };
  lastPurchase: string | null;
  recent: {
    id: string;
    date: string;
    currency: string;
    total: number;
    items: number;
  }[];
};

const emptyForm = { name: "", contact: "", phone: "", notes: "" };

export function SuppliersClient({ suppliers }: { suppliers: SupplierRow[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [selected, setSelected] = useState<SupplierRow | null>(null);
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return suppliers;
    return suppliers.filter(
      (supplier) =>
        supplier.name.toLowerCase().includes(needle) ||
        (supplier.contact ?? "").toLowerCase().includes(needle) ||
        (supplier.phone ?? "").toLowerCase().includes(needle)
    );
  }, [suppliers, search]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage({});
    setFormOpen(true);
  }

  function openEdit(supplier: SupplierRow) {
    setEditing(supplier);
    setForm({
      name: supplier.name,
      contact: supplier.contact ?? "",
      phone: supplier.phone ?? "",
      notes: supplier.notes ?? "",
    });
    setMessage({});
    setFormOpen(true);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = editing
        ? await updateSupplier(editing.id, formData)
        : await createSupplier(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setFormOpen(false);
      setMessage({});
      setNotice(editing ? "Proveedor actualizado." : "Proveedor registrado.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CircleCheck className="size-4" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline-offset-2 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-[var(--shadow-soft-sm)] sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar proveedor, contacto o teléfono..."
            className="border-0 bg-muted/35 pl-10 shadow-none"
            aria-label="Buscar proveedores"
          />
        </div>
        <Button onClick={openCreate} className="shrink-0">
          <Plus />
          Nuevo proveedor
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Truck className="size-5" />}
          title={
            suppliers.length === 0 ? "Aún no tienes proveedores" : "Sin resultados"
          }
          text={
            suppliers.length === 0
              ? "Registra a quién le compras para asociar tus compras."
              : "Prueba con otro nombre o teléfono."
          }
          action={
            suppliers.length === 0 ? (
              <Button size="sm" onClick={openCreate}>
                <Plus />
                Crear proveedor
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((supplier) => (
            <div
              key={supplier.id}
              className="soft-hover flex flex-col rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]"
            >
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 font-heading text-sm font-bold text-primary">
                  {initials(supplier.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-heading text-[0.95rem] font-bold">
                    {supplier.name}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.65rem] text-muted-foreground">
                    {supplier.contact && (
                      <span className="flex items-center gap-1">
                        <UserRound className="size-3" />
                        {supplier.contact}
                      </span>
                    )}
                    {supplier.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="size-3" />
                        {supplier.phone}
                      </span>
                    )}
                    {!supplier.contact && !supplier.phone && (
                      <span>Sin datos de contacto</span>
                    )}
                  </div>
                </div>
                <ToneBadge
                  tone={supplier.purchases > 0 ? "success" : "default"}
                >
                  {supplier.purchases} compra{supplier.purchases === 1 ? "" : "s"}
                </ToneBadge>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-muted/35 px-3 py-2">
                  <p className="text-[0.58rem] font-semibold tracking-wide text-muted-foreground uppercase">
                    Comprado CUP
                  </p>
                  <p className="mt-0.5 text-xs font-bold tabular-nums">
                    {formatMoney(supplier.totals.CUP, "CUP")}
                  </p>
                </div>
                <div className="rounded-2xl bg-muted/35 px-3 py-2">
                  <p className="text-[0.58rem] font-semibold tracking-wide text-muted-foreground uppercase">
                    Comprado USD
                  </p>
                  <p className="mt-0.5 text-xs font-bold tabular-nums">
                    {formatMoney(supplier.totals.USD, "USD")}
                  </p>
                </div>
              </div>

              <div className="mt-2 flex items-center gap-1.5 text-[0.65rem] text-muted-foreground">
                <CalendarDays className="size-3" />
                {supplier.lastPurchase
                  ? `Última compra: ${formatDate(supplier.lastPurchase)}`
                  : "Sin compras registradas todavía"}
              </div>

              <div className="mt-3 flex items-center gap-1.5 border-t border-border/50 pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setSelected(supplier)}
                >
                  <ShoppingCart />
                  Ver compras
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => openEdit(supplier)}
                  aria-label={`Editar ${supplier.name}`}
                >
                  <Pencil />
                </Button>
                <DeleteButton
                  action={deleteSupplier}
                  id={supplier.id}
                  iconOnly
                  confirmText={`¿Eliminar a "${supplier.name}"? Las compras quedarán sin proveedor.`}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Editar proveedor" : "Nuevo proveedor"}
            </DialogTitle>
            <DialogDescription>
              Guárdalo para asociarlo a tus compras y consultar tu historial.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="supplier-name">Nombre *</Label>
              <Input
                id="supplier-name"
                name="name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                placeholder="Ej: Distribuidora La Estrella"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="supplier-contact">Contacto</Label>
                <Input
                  id="supplier-contact"
                  name="contact"
                  value={form.contact}
                  onChange={(event) =>
                    setForm({ ...form, contact: event.target.value })
                  }
                  placeholder="Nombre del vendedor"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-phone">Teléfono</Label>
                <Input
                  id="supplier-phone"
                  name="phone"
                  value={form.phone}
                  onChange={(event) =>
                    setForm({ ...form, phone: event.target.value })
                  }
                  placeholder="Opcional"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="supplier-notes">Notas</Label>
              <Textarea
                id="supplier-notes"
                name="notes"
                value={form.notes}
                onChange={(event) =>
                  setForm({ ...form, notes: event.target.value })
                }
                placeholder="Ej: entrega los martes, pago a 15 días"
                rows={2}
              />
            </div>
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Cancelar
              </Button>
              <SubmitButton pending={pending}>
                {editing ? "Guardar cambios" : "Crear proveedor"}
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.name}</DialogTitle>
                <DialogDescription>
                  {selected.purchases} compras registradas ·{" "}
                  {formatMoney(selected.totals.CUP, "CUP")} en total
                </DialogDescription>
              </DialogHeader>
              {selected.notes && (
                <div className="flex items-start gap-2 rounded-2xl bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                  <NotebookPen className="mt-0.5 size-3.5 shrink-0" />
                  {selected.notes}
                </div>
              )}
              {selected.recent.length === 0 ? (
                <EmptyState
                  icon={<ShoppingCart className="size-5" />}
                  title="Sin compras"
                  text="Aún no has registrado compras a este proveedor."
                />
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    Últimas compras
                  </p>
                  {selected.recent.map((purchase) => (
                    <div
                      key={purchase.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-3 py-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex size-8 items-center justify-center rounded-xl bg-card text-primary shadow-[var(--shadow-soft-sm)]">
                          <Wallet className="size-3.5" />
                        </span>
                        <div>
                          <p className="text-xs font-semibold">
                            {formatDate(purchase.date)}
                          </p>
                          <p className="text-[0.62rem] text-muted-foreground">
                            {purchase.items} unidades · {purchase.currency}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-bold tabular-nums">
                        {formatMoney(purchase.total, purchase.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelected(null);
                    openEdit(selected);
                  }}
                >
                  <Pencil />
                  Editar datos
                </Button>
                <Button asChild>
                  <a href="/compras">
                    <Building2 />
                    Ir a compras
                  </a>
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
