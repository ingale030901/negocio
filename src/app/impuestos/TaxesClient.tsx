"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  BadgePercent,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  createTax,
  deleteTax,
  setTaxStatus,
  updateTax,
} from "@/lib/actions";
import {
  TAX_FREQUENCY_LABELS,
  TAX_STATUS_LABELS,
  type TaxFrequency,
} from "@/lib/types";
import { daysUntil, formatDate, formatMoney, todayInputValue } from "@/lib/format";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormMessage, DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";

type TaxRow = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  frequency: string;
  dueDate: string;
  status: string;
  paidAt: string | null;
  periodLabel: string | null;
  notes: string | null;
};

function dailyProvision(amount: number, frequency: string) {
  if (frequency === "QUARTERLY") return amount / 90;
  if (frequency === "YEARLY") return amount / 365;
  if (frequency === "ONE_TIME") return amount / 30;
  return amount / 30;
}

function dueTone(days: number) {
  if (days < 0) return "danger" as const;
  if (days <= 7) return "warning" as const;
  return "info" as const;
}

export function TaxesClient({
  taxes,
}: {
  taxes: TaxRow[];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"pending" | "paid" | "all">("pending");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TaxRow | null>(null);
  const [currency, setCurrency] = useState("CUP");
  const [frequency, setFrequency] = useState("MONTHLY");
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  const pendingTaxes = taxes.filter((tax) => tax.status === "PENDING");
  const paidTaxes = taxes.filter((tax) => tax.status === "PAID");
  const provision = pendingTaxes.reduce(
    (acc, tax) => {
      if (tax.currency === "CUP" || tax.currency === "USD") {
        acc[tax.currency] += dailyProvision(tax.amount, tax.frequency);
      }
      return acc;
    },
    { CUP: 0, USD: 0 }
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return taxes.filter((tax) => {
      if (filter === "pending" && tax.status !== "PENDING") return false;
      if (filter === "paid" && tax.status !== "PAID") return false;
      if (!needle) return true;
      return (
        tax.name.toLowerCase().includes(needle) ||
        (tax.periodLabel ?? "").toLowerCase().includes(needle) ||
        (tax.notes ?? "").toLowerCase().includes(needle)
      );
    });
  }, [taxes, filter, search]);

  function openTax(tax?: TaxRow) {
    setEditing(tax ?? null);
    setCurrency(tax?.currency ?? "CUP");
    setFrequency(tax?.frequency ?? "MONTHLY");
    setMessage({});
    setDialogOpen(true);
  }

  function submitTax(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("currency", currency);
    formData.set("frequency", frequency);
    startTransition(async () => {
      const result = editing
        ? await updateTax(editing.id, formData)
        : await createTax(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setDialogOpen(false);
      setEditing(null);
      setMessage({});
      router.refresh();
    });
  }

  function toggleStatus(id: string, status: string) {
    startTransition(async () => {
      const result = await setTaxStatus(
        id,
        status === "PAID" ? "PENDING" : "PAID"
      );
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({});
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-[var(--shadow-soft-sm)] sm:flex-row sm:items-center">
          <div className="soft-inset flex w-full rounded-2xl p-1 sm:w-auto">
            {[
              { value: "pending", label: "Pendientes", count: pendingTaxes.length },
              { value: "paid", label: "Pagados", count: paidTaxes.length },
              { value: "all", label: "Todos", count: taxes.length },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setFilter(option.value as typeof filter)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[0.68rem] font-semibold transition-all sm:flex-none",
                  filter === option.value
                    ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {option.label}
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[0.55rem] font-bold">
                  {option.count}
                </span>
              </button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar impuesto..."
              className="bg-muted/35 pl-9"
            />
          </div>
          <Button onClick={() => openTax()}>
            <Plus />
            Impuesto
          </Button>
        </div>

        <div className="rounded-3xl bg-[linear-gradient(135deg,var(--card),color-mix(in_oklch,var(--card)_86%,var(--primary)))] p-4 shadow-[var(--shadow-soft-sm)]">
          <p className="flex items-center gap-2 text-[0.65rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            <ReceiptText className="size-3.5 text-primary" />
            Provisión diaria
          </p>
          <p className="mt-2 font-heading text-xl font-bold tabular-nums">
            {formatMoney(provision.CUP, "CUP")}
          </p>
          <p className="text-[0.68rem] text-muted-foreground">
            {formatMoney(provision.USD, "USD")} · aparta esto cada día
          </p>
        </div>
      </div>

      {message.error && <FormMessage error={message.error} />}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<BadgePercent className="size-5" />}
          title={
            taxes.length === 0
              ? "Aún no has registrado impuestos"
              : "Sin resultados en este filtro"
          }
          text={
            taxes.length === 0
              ? "Agrega tus obligaciones para saber cuándo y cuánto pagar."
              : "Cambia el filtro o busca otro nombre."
          }
          action={
            taxes.length === 0 ? (
              <Button size="sm" onClick={() => openTax()}>
                <Plus />
                Agregar impuesto
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((tax) => {
            const days = daysUntil(tax.dueDate);
            const isPaid = tax.status === "PAID";
            const overdue = !isPaid && days < 0;
            return (
              <div
                key={tax.id}
                className={cn(
                  "soft-hover flex flex-col rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]",
                  isPaid && "opacity-80"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-heading text-sm font-bold">
                      {tax.name}
                    </p>
                    <p className="text-[0.65rem] text-muted-foreground">
                      {TAX_FREQUENCY_LABELS[tax.frequency as TaxFrequency] ??
                        tax.frequency}
                      {tax.periodLabel ? ` · ${tax.periodLabel}` : ""}
                    </p>
                  </div>
                  <ToneBadge tone={isPaid ? "success" : overdue ? "danger" : "warning"}>
                    {TAX_STATUS_LABELS[tax.status] ?? tax.status}
                  </ToneBadge>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-muted/30 px-3 py-2.5">
                  <div>
                    <p className="text-[0.55rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      Monto
                    </p>
                    <p className="font-heading text-lg font-bold tabular-nums">
                      {formatMoney(tax.amount, tax.currency)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[0.55rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      {isPaid ? "Pagado" : "Vence"}
                    </p>
                    <p className="text-xs font-semibold">
                      {formatDate(isPaid && tax.paidAt ? tax.paidAt : tax.dueDate)}
                    </p>
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <ToneBadge tone={isPaid ? "success" : dueTone(days)}>
                    {isPaid ? (
                      <>
                        <BadgeCheck className="mr-1 size-3" />
                        Al día
                      </>
                    ) : overdue ? (
                      <>
                        <CircleAlert className="mr-1 size-3" />
                        Venció hace {Math.abs(days)} días
                      </>
                    ) : days === 0 ? (
                      "Vence hoy"
                    ) : (
                      `Faltan ${days} días`
                    )}
                  </ToneBadge>
                  <span className="text-[0.62rem] text-muted-foreground">
                    {formatMoney(
                      dailyProvision(tax.amount, tax.frequency),
                      tax.currency
                    )}{" "}
                    /día
                  </span>
                </div>

                {tax.notes && (
                  <p className="mt-2 line-clamp-2 rounded-xl bg-muted/25 px-2.5 py-2 text-[0.63rem] text-muted-foreground">
                    {tax.notes}
                  </p>
                )}

                <div className="mt-auto flex items-center gap-1.5 pt-3">
                  <Button
                    variant={isPaid ? "outline" : "default"}
                    size="sm"
                    className="flex-1"
                    onClick={() => toggleStatus(tax.id, tax.status)}
                    disabled={pending}
                  >
                    {isPaid ? <RotateCcw /> : <CircleCheck />}
                    {isPaid ? "Reabrir" : "Marcar pagado"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => openTax(tax)}
                    aria-label="Editar impuesto"
                    className="text-muted-foreground"
                  >
                    <Pencil />
                  </Button>
                  <DeleteButton
                    action={deleteTax}
                    id={tax.id}
                    iconOnly
                    confirmText="¿Eliminar este impuesto? Si ya está pagado, también se quitará del reporte."
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card/50 px-4 py-3 text-[0.7rem] text-muted-foreground shadow-[var(--shadow-soft-sm)]">
        <span className="flex items-center gap-1.5">
          <CalendarClock className="size-3.5 text-primary" />
          Los impuestos pagados se descuentan de la ganancia neta en reportes.
        </span>
        <span className="flex items-center gap-1.5">
          <CircleCheck className="size-3.5 text-emerald-500" />
          La provisión diaria te ayuda a apartar dinero a tiempo.
        </span>
      </div>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BadgePercent className="size-4 text-primary" />
              {editing ? "Editar impuesto" : "Nuevo impuesto"}
            </DialogTitle>
            <DialogDescription>
              Registra el monto, la frecuencia y la fecha límite de pago.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitTax} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="tax-name" className="text-xs">
                Nombre
              </Label>
              <Input
                id="tax-name"
                name="name"
                defaultValue={editing?.name ?? ""}
                placeholder="Ej: Impuesto sobre ventas"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="tax-amount" className="text-xs">
                  Monto
                </Label>
                <Input
                  id="tax-amount"
                  name="amount"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={editing?.amount ?? ""}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Moneda</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CUP">CUP</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Frecuencia</Label>
                <Select value={frequency} onValueChange={setFrequency}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MONTHLY">Mensual</SelectItem>
                    <SelectItem value="QUARTERLY">Trimestral</SelectItem>
                    <SelectItem value="YEARLY">Anual</SelectItem>
                    <SelectItem value="ONE_TIME">Único</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tax-due" className="text-xs">
                  Vence
                </Label>
                <Input
                  id="tax-due"
                  name="dueDate"
                  type="date"
                  defaultValue={
                    editing
                      ? todayInputValue(new Date(editing.dueDate))
                      : todayInputValue()
                  }
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-period" className="text-xs">
                Período
              </Label>
              <Input
                id="tax-period"
                name="periodLabel"
                defaultValue={editing?.periodLabel ?? ""}
                placeholder="Ej: diciembre 2026"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tax-notes" className="text-xs">
                Notas
              </Label>
              <Textarea
                id="tax-notes"
                name="notes"
                defaultValue={editing?.notes ?? ""}
                rows={2}
                placeholder="Número de referencia, entidad..."
              />
            </div>
            {editing?.status === "PAID" && (
              <p className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                Este impuesto está marcado como pagado.
              </p>
            )}
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando..." : "Guardar impuesto"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
