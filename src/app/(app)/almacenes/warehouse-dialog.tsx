"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { createWarehouse, updateWarehouse } from "@/lib/actions";
import {
  WAREHOUSE_TYPE_DESCRIPTIONS,
  WAREHOUSE_TYPE_LABELS,
  WAREHOUSE_TYPES,
  type WarehouseType,
} from "@/lib/types";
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
import { FormMessage } from "@/components/forms";
import { cn } from "@/lib/utils";
import { WarehouseTypeIcon } from "./warehouse-meta";

export type WarehouseOption = {
  id: string;
  name: string;
  type: string;
  address: string | null;
  notes: string | null;
  active: boolean;
};

function warehouseTypeOf(value: string): WarehouseType {
  return WAREHOUSE_TYPES.includes(value as WarehouseType)
    ? (value as WarehouseType)
    : "WAREHOUSE";
}

export function WarehouseDialog({
  open,
  onOpenChange,
  warehouse,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warehouse?: WarehouseOption | null;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<WarehouseType>(
    warehouseTypeOf(warehouse?.type ?? "WAREHOUSE")
  );
  const [active, setActive] = useState(warehouse?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType(warehouseTypeOf(warehouse?.type ?? "WAREHOUSE"));
    setActive(warehouse?.active ?? true);
    setError(null);
  }, [open, warehouse]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("type", type);
    formData.set("active", active ? "true" : "false");

    startTransition(async () => {
      const result = warehouse
        ? await updateWarehouse(warehouse.id, formData)
        : await createWarehouse(formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
      onSaved?.();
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
            <WarehouseTypeIcon
              type={type}
              className="size-4 text-primary"
            />
            {warehouse ? "Editar almacén" : "Nuevo almacén"}
          </DialogTitle>
          <DialogDescription>
            {warehouse
              ? "Cambia el nombre, el tipo o deja la ubicación fuera de servicio."
              : "Crea una ubicación para separar el stock. Puedes tener varios almacenes y un solo piso de venta."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="warehouse-name" className="text-xs">
              Nombre
            </Label>
            <Input
              id="warehouse-name"
              name="name"
              defaultValue={warehouse?.name ?? ""}
              placeholder="Ej: Almacén trasero"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Tipo de ubicación</Label>
            <div className="grid gap-1.5 sm:grid-cols-3">
              {WAREHOUSE_TYPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setType(option)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[0.72rem] font-semibold transition-all",
                    type === option
                      ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                      : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <WarehouseTypeIcon type={option} className="size-3.5" />
                  {WAREHOUSE_TYPE_LABELS[option]}
                </button>
              ))}
            </div>
            <p className="rounded-xl bg-muted/35 px-3 py-2 text-[0.68rem] leading-snug text-muted-foreground">
              {WAREHOUSE_TYPE_DESCRIPTIONS[type]}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-address" className="text-xs">
                Dirección o referencia
              </Label>
              <Input
                id="warehouse-address"
                name="address"
                defaultValue={warehouse?.address ?? ""}
                placeholder="Ej: Local principal"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-notes" className="text-xs">
                Notas
              </Label>
              <Textarea
                id="warehouse-notes"
                name="notes"
                defaultValue={warehouse?.notes ?? ""}
                rows={2}
                placeholder="Responsable, horario, condiciones..."
              />
            </div>
          </div>

          {warehouse && (
            <label className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-3 py-2.5 text-xs">
              <span>
                <span className="block font-semibold">Ubicación activa</span>
                <span className="block text-[0.65rem] text-muted-foreground">
                  Si la desactivas deja de aparecer en los selectores.
                </span>
              </span>
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
            </label>
          )}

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
                : warehouse
                  ? "Guardar cambios"
                  : "Crear almacén"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewWarehouseButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        Nuevo almacén
      </Button>
      <WarehouseDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
