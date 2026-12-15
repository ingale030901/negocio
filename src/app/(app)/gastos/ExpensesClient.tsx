"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CalendarDays,
  CreditCard,
  Plus,
  ReceiptText,
  Search,
  Tag,
  Wallet,
} from "lucide-react";
import { createExpense, deleteExpense } from "@/lib/actions";
import { buildDayOptions, dayKey, formatDate, formatMoney, groupByDay } from "@/lib/format";
import { DayFilterControls, DayGroupHeader, RecordSearchInput } from "@/components/records-filters";
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHOD_SHORT,
  type Currency,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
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
import { FormMessage, DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";

export type ExpenseRow = {
  id: string;
  category: string;
  description: string | null;
  amount: number;
  currency: string;
  method: string;
  date: string;
};

export function ExpensesClient({
  expenses,
  breakdown,
  today,
}: {
  expenses: ExpenseRow[];
  breakdown: { category: string; CUP: number; USD: number }[];
  today: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dayFilter, setDayFilter] = useState("");
  const [grouped, setGrouped] = useState(true);
  const [currency, setCurrency] = useState<Currency>("CUP");
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"CASH" | "TRANSFER">("CASH");
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return expenses.filter((expense) => {
      if (categoryFilter !== "all" && expense.category !== categoryFilter)
        return false;
      if (dayFilter && dayKey(expense.date) !== dayFilter) return false;
      if (!needle) return true;
      return (
        expense.category.toLowerCase().includes(needle) ||
        (expense.description ?? "").toLowerCase().includes(needle)
      );
    });
  }, [expenses, search, categoryFilter, dayFilter]);

  const days = useMemo(
    () => buildDayOptions(expenses.map((expense) => expense.date)),
    [expenses]
  );
  const groups = useMemo(
    () => groupByDay(filtered, (expense) => expense.date),
    [filtered]
  );
  const displayGroups = grouped
    ? groups
    : [{ key: "all", heading: "", items: filtered }];

  const filteredTotal = filtered.reduce(
    (acc, expense) => acc + (expense.currency === "CUP" ? expense.amount : 0),
    0
  );

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set("category", category);
    formData.set("amount", amount);
    formData.set("currency", currency);
    formData.set("method", method);
    formData.set("date", date);
    formData.set("description", description);

    startTransition(async () => {
      const result = await createExpense(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({ success: "Gasto registrado correctamente." });
      setAmount("");
      setDescription("");
      setMethod("CASH");
      setDate(today);
      router.refresh();
    });
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[370px_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Plus className="size-4" />
            </span>
            <div>
              <p className="font-heading text-sm font-bold">Nuevo gasto</p>
              <p className="text-[0.68rem] text-muted-foreground">
                Se descuenta del efectivo o banco
              </p>
            </div>
          </div>

          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="expense-category">Categoría</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id="expense-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Moneda</Label>
              <div className="soft-inset flex rounded-xl p-1">
                {(["CUP", "USD"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setCurrency(option)}
                    className={cn(
                      "flex-1 rounded-[0.65rem] px-3 py-1.5 text-xs font-bold transition-all",
                      currency === option
                        ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expense-amount">Monto *</Label>
              <Input
                id="expense-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Forma de pago</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(["CASH", "TRANSFER"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setMethod(option)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all",
                      method === option
                        ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                        : "bg-muted/50 text-muted-foreground hover:bg-muted"
                    )}
                  >
                    {option === "CASH" ? (
                      <Banknote className="size-3.5" />
                    ) : (
                      <CreditCard className="size-3.5" />
                    )}
                    {PAYMENT_METHOD_SHORT[option]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expense-date">Fecha</Label>
              <Input
                id="expense-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expense-description">Descripción</Label>
              <Textarea
                id="expense-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ej: factura de la luz de noviembre"
                rows={2}
              />
            </div>

            <FormMessage error={message.error} success={message.success} />

            <Button
              type="submit"
              disabled={pending}
              className="w-full"
              size="lg"
            >
              {pending ? "Registrando..." : "Registrar gasto"}
            </Button>
          </form>
        </div>

        {breakdown.length > 0 && (
          <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
            <p className="mb-2.5 flex items-center gap-1.5 text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
              <Tag className="size-3.5" />
              Este mes por categoría
            </p>
            <div className="space-y-2">
              {breakdown.map((item) => {
                const max = Math.max(
                  ...breakdown.map((entry) => entry.CUP),
                  1
                );
                return (
                  <div key={item.category}>
                    <div className="flex items-center justify-between gap-2 text-[0.68rem]">
                      <span className="font-medium">{item.category}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {formatMoney(item.CUP, "CUP")}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-[linear-gradient(90deg,var(--chart-3),color-mix(in_oklch,var(--chart-3)_60%,var(--primary)))]"
                        style={{
                          width: `${Math.max(6, (item.CUP / max) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
        <div className="flex flex-col gap-2 border-b border-border/50 p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <RecordSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar gasto o descripción..."
              ariaLabel="Buscar gastos"
            />
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger
                className="w-full bg-muted/35 sm:w-[170px]"
                aria-label="Filtrar por categoría"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las categorías</SelectItem>
                {EXPENSE_CATEGORIES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DayFilterControls
            day={dayFilter}
            onDayChange={setDayFilter}
            days={days}
            grouped={grouped}
            onGroupedChange={setGrouped}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<ReceiptText className="size-5" />}
              title={
                expenses.length === 0 ? "Sin gastos registrados" : "Sin resultados"
              }
              text={
                expenses.length === 0
                  ? "Registra tu primer gasto con el formulario de la izquierda."
                  : "Prueba con otro término, día o categoría."
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {displayGroups.map((group) => (
              <div key={group.key}>
                {grouped && (
                  <DayGroupHeader
                    heading={group.heading}
                    count={group.items.length}
                    unit="gasto"
                    className="bg-muted/20"
                  />
                )}
                <div className="divide-y divide-border/40">
                  {group.items.map((expense) => (
                    <div
                      key={expense.id}
                      className="flex items-center gap-3 px-3.5 py-3 transition-colors hover:bg-muted/25"
                    >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-destructive/8 text-destructive">
                  <ReceiptText className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-xs font-semibold">
                      {expense.description || expense.category}
                    </p>
                    <ToneBadge tone="default">{expense.category}</ToneBadge>
                    <ToneBadge
                      tone={expense.method === "CASH" ? "success" : "info"}
                    >
                      {PAYMENT_METHOD_SHORT[expense.method as "CASH"] ??
                        expense.method}
                    </ToneBadge>
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-[0.62rem] text-muted-foreground">
                    <CalendarDays className="size-3" />
                    {formatDate(expense.date)}
                    {expense.description ? ` · ${expense.category}` : ""}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-bold text-destructive tabular-nums">
                  −{formatMoney(expense.amount, expense.currency)}
                </p>
                <DeleteButton
                  action={deleteExpense}
                  id={expense.id}
                  iconOnly
                  confirmText="¿Eliminar este gasto? Esta acción no se puede deshacer."
                />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border/50 px-4 py-2.5 text-[0.65rem] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Wallet className="size-3.5" />
            {filtered.length} de {expenses.length} gastos
          </span>
          <span className="font-semibold text-foreground">
            {formatMoney(filteredTotal, "CUP")} en CUP
          </span>
        </div>
      </div>
    </div>
  );
}
