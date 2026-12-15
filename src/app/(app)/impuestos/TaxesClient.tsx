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
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import {
  createTax,
  deleteTax,
  generateTaxAccrualForRule,
  generateTaxAccruals,
  setTaxStatus,
  updateTax,
} from "@/lib/actions";
import {
  TAX_BASE_LABELS,
  TAX_FREQUENCY_LABELS,
  TAX_METHOD_LABELS,
  TAX_PRESETS,
  TAX_STATUS_LABELS,
  type TaxBase,
  type TaxFrequency,
  type TaxMethod,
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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormMessage, DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";

export type TaxRow = {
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
  method: string;
  base: string;
  rate: number;
  dueDay: number;
  autoApply: boolean;
  productId: string | null;
  generated: boolean;
  sourceTaxId: string | null;
};

type ProductOption = { id: string; name: string; currency: string };

const CUSTOM_PRESET = "__custom__";

const PRESET_GROUPS = [...new Set(TAX_PRESETS.map((preset) => preset.group))];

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

function isRule(tax: TaxRow) {
  return tax.autoApply && !tax.sourceTaxId;
}

function calculationLabel(tax: TaxRow) {
  if (tax.method === "PERCENT") {
    return `${tax.rate}% de ${(
      TAX_BASE_LABELS[tax.base as TaxBase] ?? tax.base
    ).toLowerCase()}`;
  }
  return "Monto fijo";
}

export function TaxesClient({
  taxes,
  products,
}: {
  taxes: TaxRow[];
  products: ProductOption[];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"pending" | "paid" | "all">("pending");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TaxRow | null>(null);
  const [presetKey, setPresetKey] = useState(CUSTOM_PRESET);
  const [nameValue, setNameValue] = useState("");
  const [method, setMethod] = useState<TaxMethod>("PERCENT");
  const [base, setBase] = useState<TaxBase>("SALES");
  const [rateValue, setRateValue] = useState("");
  const [amountValue, setAmountValue] = useState("");
  const [currency, setCurrency] = useState("CUP");
  const [frequency, setFrequency] = useState<TaxFrequency>("MONTHLY");
  const [dueDayValue, setDueDayValue] = useState("20");
  const [dueDateValue, setDueDateValue] = useState(todayInputValue());
  const [productId, setProductId] = useState("");
  const [autoApply, setAutoApply] = useState(false);
  const [periodLabel, setPeriodLabel] = useState("");
  const [notesValue, setNotesValue] = useState("");
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  const pendingTaxes = taxes.filter((tax) => tax.status === "PENDING");
  const paidTaxes = taxes.filter((tax) => tax.status === "PAID");
  const autoRules = taxes.filter(isRule);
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

  const selectedPreset =
    presetKey === CUSTOM_PRESET
      ? null
      : TAX_PRESETS.find((preset) => preset.key === presetKey) ?? null;

  function openTax(tax?: TaxRow) {
    const preset =
      tax && TAX_PRESETS.find((item) => item.name === tax.name)
        ? TAX_PRESETS.find((item) => item.name === tax.name)!.key
        : CUSTOM_PRESET;
    setEditing(tax ?? null);
    setPresetKey(preset);
    setNameValue(tax?.name ?? "");
    setMethod(tax?.method === "PERCENT" ? "PERCENT" : "FIXED");
    setBase((tax?.base as TaxBase) ?? "SALES");
    setRateValue(tax && tax.rate > 0 ? String(tax.rate) : "");
    setAmountValue(tax && tax.amount > 0 ? String(tax.amount) : "");
    setCurrency(tax?.currency ?? "CUP");
    setFrequency((tax?.frequency as TaxFrequency) ?? "MONTHLY");
    setDueDayValue(String(tax?.dueDay ?? 20));
    setDueDateValue(
      tax ? todayInputValue(new Date(tax.dueDate)) : todayInputValue()
    );
    setProductId(tax?.productId ?? "");
    setAutoApply(tax?.autoApply ?? false);
    setPeriodLabel(tax?.periodLabel ?? "");
    setNotesValue(tax?.notes ?? "");
    setMessage({});
    setDialogOpen(true);
  }

  function applyPreset(key: string) {
    setPresetKey(key);
    const preset = TAX_PRESETS.find((item) => item.key === key);
    if (!preset) return;
    setNameValue(preset.name);
    setMethod(preset.method);
    setBase(preset.base);
    setRateValue(preset.rate > 0 ? String(preset.rate) : "");
    setAmountValue(preset.amount > 0 ? String(preset.amount) : "");
    setFrequency(preset.frequency);
    setDueDayValue(String(preset.dueDay));
    setAutoApply(preset.autoApply);
    setNotesValue(preset.notes);
    setProductId("");
    setPeriodLabel("");
  }

  function submitTax(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("name", nameValue);
    formData.set("method", method);
    formData.set("base", method === "FIXED" ? "SALES" : base);
    formData.set("rate", method === "PERCENT" ? rateValue || "0" : "0");
    formData.set("amount", method === "FIXED" ? amountValue || "0" : "0");
    formData.set("currency", currency);
    formData.set("frequency", frequency);
    formData.set("dueDay", dueDayValue);
    formData.set("dueDate", dueDateValue);
    formData.set(
      "productId",
      method === "PERCENT" && base === "PRODUCT" ? productId : ""
    );
    formData.set("autoApply", autoApply ? "true" : "false");
    formData.set("periodLabel", periodLabel);
    formData.set("notes", notesValue);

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

  function generateAll() {
    startTransition(async () => {
      const result = await generateTaxAccruals();
      if ("error" in result) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({ success: result.success });
      router.refresh();
    });
  }

  function generateRule(tax: TaxRow) {
    startTransition(async () => {
      const result = await generateTaxAccrualForRule(tax.id);
      if ("error" in result) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({ success: `Obligación generada para ${tax.name}.` });
      router.refresh();
    });
  }

  const productOptions = products.filter(
    (product) => !product.currency || product.currency === currency
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-[var(--shadow-soft-sm)]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="soft-inset flex w-full rounded-2xl p-1 sm:w-auto">
              {[
                {
                  value: "pending",
                  label: "Pendientes",
                  count: pendingTaxes.length,
                },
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
            <div className="flex flex-wrap items-center gap-2">
              {autoRules.length > 0 && (
                <Button
                  variant="outline"
                  onClick={generateAll}
                  disabled={pending}
                  title="Generar las obligaciones del período en curso"
                >
                  <RefreshCw className={pending ? "animate-spin" : undefined} />
                  Generar período
                </Button>
              )}
              <Button onClick={() => openTax()}>
                <Plus />
                Impuesto
              </Button>
            </div>
          </div>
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
          <p className="mt-2 text-[0.6rem] text-muted-foreground/80">
            {autoRules.length} reglas automáticas configuradas
          </p>
        </div>
      </div>

      {message.error && <FormMessage error={message.error} />}
      {message.success && <FormMessage success={message.success} />}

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
              ? "Elige del catálogo de impuestos y tasas de Cuba, ajusta la tasa y deja que el sistema genere las obligaciones."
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
            const rule = isRule(tax);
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
                      {tax.generated ? " · generado" : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <ToneBadge
                      tone={
                        rule ? "info" : isPaid ? "success" : overdue ? "danger" : "warning"
                      }
                    >
                      {rule
                        ? "Automático"
                        : TAX_STATUS_LABELS[tax.status] ?? tax.status}
                    </ToneBadge>
                    {rule && (
                      <span className="text-[0.55rem] text-muted-foreground">
                        se genera al cerrar
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-muted/30 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[0.55rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      {rule ? "Cálculo" : "Monto"}
                    </p>
                    <p className="font-heading text-lg font-bold tabular-nums">
                      {rule
                        ? calculationLabel(tax)
                        : formatMoney(tax.amount, tax.currency)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[0.55rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      {isPaid ? "Pagado" : "Vence"}
                    </p>
                    <p className="text-xs font-semibold">
                      {formatDate(
                        isPaid && tax.paidAt ? tax.paidAt : tax.dueDate
                      )}
                    </p>
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <ToneBadge tone={isPaid ? "success" : rule ? "info" : dueTone(days)}>
                    {isPaid ? (
                      <>
                        <BadgeCheck className="mr-1 size-3" />
                        Al día
                      </>
                    ) : rule ? (
                      <>
                        <Sparkles className="mr-1 size-3" />
                        {TAX_METHOD_LABELS[tax.method as TaxMethod] ??
                          tax.method}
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
                    {rule
                      ? `Día ${tax.dueDay} del cierre`
                      : `${formatMoney(
                          dailyProvision(tax.amount, tax.frequency),
                          tax.currency
                        )} /día`}
                  </span>
                </div>

                {tax.notes && (
                  <p className="mt-2 line-clamp-2 rounded-xl bg-muted/25 px-2.5 py-2 text-[0.63rem] text-muted-foreground">
                    {tax.notes}
                  </p>
                )}

                <div className="mt-auto flex items-center gap-1.5 pt-3">
                  {rule ? (
                    <Button
                      variant="soft"
                      size="sm"
                      className="flex-1"
                      onClick={() => generateRule(tax)}
                      disabled={pending}
                    >
                      <RefreshCw />
                      Generar ahora
                    </Button>
                  ) : (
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
                  )}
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-card/50 px-4 py-3 text-[0.7rem] text-muted-foreground shadow-[var(--shadow-soft-sm)]">
        <span className="flex items-center gap-1.5">
          <CalendarClock className="size-3.5 text-primary" />
          Las reglas automáticas crean la obligación al cerrar cada período.
        </span>
        <span className="flex items-center gap-1.5">
          <CircleCheck className="size-3.5 text-emerald-500" />
          Los impuestos pagados se descuentan de la ganancia neta en reportes.
        </span>
        <span className="flex items-center gap-1.5">
          <BadgePercent className="size-3.5 text-amber-500" />
          Tasas referenciales editables: confirma con la ONAT o tu contador.
        </span>
      </div>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BadgePercent className="size-4 text-primary" />
              {editing ? "Editar impuesto" : "Nuevo impuesto o tasa"}
            </DialogTitle>
            <DialogDescription>
              Parte del catálogo de impuestos y tasas de Cuba y ajusta todos sus
              campos: cálculo, base, frecuencia y generación automática.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitTax} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Tipo de impuesto o tasa *</Label>
              <Select value={presetKey} onValueChange={applyPreset}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Elige un tipo del catálogo" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  <SelectItem value={CUSTOM_PRESET}>
                    Personalizado / otro
                  </SelectItem>
                  {PRESET_GROUPS.map((group) => (
                    <SelectGroup key={group}>
                      <SelectLabel>{group}</SelectLabel>
                      {TAX_PRESETS.filter((preset) => preset.group === group).map(
                        (preset) => (
                          <SelectItem key={preset.key} value={preset.key}>
                            {preset.name}
                          </SelectItem>
                        )
                      )}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              <p className="rounded-xl bg-muted/35 px-3 py-2 text-[0.66rem] leading-snug text-muted-foreground">
                {selectedPreset?.description ??
                  "Define manualmente el nombre, el cálculo y la base del impuesto."}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tax-name" className="text-xs">
                Nombre *
              </Label>
              <Input
                id="tax-name"
                value={nameValue}
                onChange={(event) => setNameValue(event.target.value)}
                placeholder="Ej: Impuesto sobre las Ventas"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Forma de cálculo</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(["PERCENT", "FIXED"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setMethod(option)}
                    className={cn(
                      "flex h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all",
                      method === option
                        ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                        : "bg-muted/45 text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {TAX_METHOD_LABELS[option]}
                    {option === "PERCENT" ? " (%)" : " (monto)"}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {method === "PERCENT" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="tax-rate" className="text-xs">
                      Tasa / porcentaje *
                    </Label>
                    <Input
                      id="tax-rate"
                      type="number"
                      min="0"
                      step="0.01"
                      value={rateValue}
                      onChange={(event) => setRateValue(event.target.value)}
                      placeholder="Ej: 10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Base imponible</Label>
                    <Select
                      value={base}
                      onValueChange={(value) => setBase(value as TaxBase)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(TAX_BASE_LABELS) as TaxBase[]).map(
                          (option) => (
                            <SelectItem key={option} value={option}>
                              {TAX_BASE_LABELS[option]}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="tax-amount" className="text-xs">
                    Monto a pagar *
                  </Label>
                  <Input
                    id="tax-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={amountValue}
                    onChange={(event) => setAmountValue(event.target.value)}
                    placeholder="Ej: 2500"
                  />
                </div>
              )}
            </div>

            {method === "PERCENT" && base === "PRODUCT" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Producto gravado *</Label>
                <Select value={productId} onValueChange={setProductId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecciona el producto" />
                  </SelectTrigger>
                  <SelectContent>
                    {productOptions.map((product) => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {productOptions.length === 0 && (
                  <p className="text-[0.65rem] text-muted-foreground">
                    No hay productos en {currency}. Crea uno en Inventario o
                    cambia la moneda.
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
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
              <div className="space-y-1.5">
                <Label className="text-xs">Frecuencia</Label>
                <Select
                  value={frequency}
                  onValueChange={(value) =>
                    setFrequency(value as TaxFrequency)
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(
                      [
                        "DAILY",
                        "MONTHLY",
                        "QUARTERLY",
                        "YEARLY",
                        "ONE_TIME",
                      ] as TaxFrequency[]
                    ).map((option) => (
                      <SelectItem key={option} value={option}>
                        {TAX_FREQUENCY_LABELS[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tax-due-day" className="text-xs">
                  Día de pago tras el cierre
                </Label>
                <Input
                  id="tax-due-day"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={dueDayValue}
                  onChange={(event) => setDueDayValue(event.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tax-due" className="text-xs">
                  Fecha de vencimiento / primer pago
                </Label>
                <Input
                  id="tax-due"
                  type="date"
                  value={dueDateValue}
                  onChange={(event) => setDueDateValue(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tax-period" className="text-xs">
                  Período (opcional)
                </Label>
                <Input
                  id="tax-period"
                  value={periodLabel}
                  onChange={(event) => setPeriodLabel(event.target.value)}
                  placeholder="Ej: diciembre 2026"
                />
              </div>
            </div>

            <label className="flex items-start justify-between gap-3 rounded-2xl bg-muted/35 px-3 py-3">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Sparkles className="size-3.5 text-primary" />
                  Generar la obligación automáticamente
                </span>
                <span className="mt-0.5 block text-[0.66rem] leading-snug text-muted-foreground">
                  Al cerrar cada período ({TAX_FREQUENCY_LABELS[frequency]?.toLowerCase()}),
                  el sistema calcula esta regla y deja una obligación pendiente.
                </span>
              </span>
              <input
                type="checkbox"
                checked={autoApply}
                onChange={(event) => setAutoApply(event.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
              />
            </label>

            <div className="space-y-1.5">
              <Label htmlFor="tax-notes" className="text-xs">
                Notas
              </Label>
              <Textarea
                id="tax-notes"
                value={notesValue}
                onChange={(event) => setNotesValue(event.target.value)}
                rows={2}
                placeholder="Número de referencia, entidad, exenciones..."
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
