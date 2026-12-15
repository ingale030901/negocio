"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  CircleCheck,
  CreditCard,
  HandCoins,
  MapPin,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Search,
  UserRoundPlus,
  UsersRound,
  Wallet,
} from "lucide-react";
import {
  createCustomer,
  createCustomerPayment,
  deleteCustomer,
  deleteCustomerPayment,
  updateCustomer,
} from "@/lib/actions";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  initials,
} from "@/lib/format";
import { PAYMENT_METHOD_SHORT, type Currency } from "@/lib/types";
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
import { cn } from "@/lib/utils";

type Money = Record<Currency, number>;

export type CustomerAccount = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  createdAt: string;
  balance: Money;
  totalCredit: Money;
  totalPaid: Money;
  lastActivity: string | null;
  sales: {
    id: string;
    date: string;
    currency: string;
    total: number;
    paidAmount: number;
  }[];
  payments: {
    id: string;
    date: string;
    currency: string;
    amount: number;
    method: string;
    notes: string | null;
  }[];
};

function hasDebt(balance: Money) {
  return balance.CUP > 0.01 || balance.USD > 0.01;
}

const emptyForm = { name: "", phone: "", address: "", notes: "" };

export function CustomersClient({
  customers,
  today,
}: {
  customers: CustomerAccount[];
  today: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "debt" | "clear">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerAccount | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [selected, setSelected] = useState<CustomerAccount | null>(null);
  const [paying, setPaying] = useState<CustomerAccount | null>(null);
  const [payCurrency, setPayCurrency] = useState<Currency>("CUP");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("CASH");
  const [payDate, setPayDate] = useState(today);
  const [payNotes, setPayNotes] = useState("");
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return customers
      .filter((customer) => {
        if (filter === "debt" && !hasDebt(customer.balance)) return false;
        if (filter === "clear" && hasDebt(customer.balance)) return false;
        if (!needle) return true;
        return (
          customer.name.toLowerCase().includes(needle) ||
          (customer.phone ?? "").toLowerCase().includes(needle) ||
          (customer.address ?? "").toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => {
        const debtA = hasDebt(a.balance) ? 1 : 0;
        const debtB = hasDebt(b.balance) ? 1 : 0;
        if (debtA !== debtB) return debtB - debtA;
        return a.name.localeCompare(b.name);
      });
  }, [customers, search, filter]);

  const debtors = customers.filter((customer) => hasDebt(customer.balance)).length;

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMessage({});
    setFormOpen(true);
  }

  function openEdit(customer: CustomerAccount) {
    setEditing(customer);
    setForm({
      name: customer.name,
      phone: customer.phone ?? "",
      address: customer.address ?? "",
      notes: customer.notes ?? "",
    });
    setMessage({});
    setFormOpen(true);
  }

  function openPayment(customer: CustomerAccount) {
    setPaying(customer);
    setPayCurrency(customer.balance.CUP > 0.01 ? "CUP" : "USD");
    setPayAmount("");
    setPayMethod("CASH");
    setPayDate(today);
    setPayNotes("");
    setMessage({});
  }

  const payingBalance = paying
    ? payCurrency === "CUP"
      ? paying.balance.CUP
      : paying.balance.USD
    : 0;

  function submitCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = editing
        ? await updateCustomer(editing.id, formData)
        : await createCustomer(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setFormOpen(false);
      setMessage({});
      setNotice(editing ? "Cliente actualizado." : "Cliente registrado.");
      router.refresh();
    });
  }

  function submitPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paying) return;
    const amount = parseFloat(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage({ error: "Escribe un monto mayor que cero." });
      return;
    }
    if (amount > payingBalance + 0.01) {
      setMessage({
        error: `El pago supera la deuda de ${formatMoney(payingBalance, payCurrency)}.`,
      });
      return;
    }
    const formData = new FormData();
    formData.set("customerId", paying.id);
    formData.set("amount", String(amount));
    formData.set("currency", payCurrency);
    formData.set("method", payMethod);
    formData.set("date", payDate);
    formData.set("notes", payNotes);

    startTransition(async () => {
      const result = await createCustomerPayment(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setPaying(null);
      setMessage({});
      setNotice(
        `Cobro de ${formatMoney(amount, payCurrency)} registrado a ${paying.name}.`
      );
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
            placeholder="Buscar por nombre, teléfono o dirección..."
            className="border-0 bg-muted/35 pl-10 shadow-none"
            aria-label="Buscar clientes"
          />
        </div>
        <div className="soft-inset flex shrink-0 rounded-xl p-1">
          {[
            { value: "all", label: `Todos (${customers.length})` },
            { value: "debt", label: `Deben (${debtors})` },
            { value: "clear", label: "Al día" },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFilter(option.value as typeof filter)}
              className={cn(
                "rounded-[0.65rem] px-2.5 py-1.5 text-[0.68rem] font-semibold whitespace-nowrap transition-all",
                filter === option.value
                  ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <Button onClick={openCreate} className="shrink-0">
          <UserRoundPlus />
          Nuevo cliente
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<UsersRound className="size-5" />}
          title={customers.length === 0 ? "Aún no tienes clientes" : "Sin resultados"}
          text={
            customers.length === 0
              ? "Crea tu primer cliente para empezar a fiar y cobrar."
              : "Prueba con otro nombre o cambia el filtro."
          }
          action={
            customers.length === 0 ? (
              <Button size="sm" onClick={openCreate}>
                <Plus />
                Crear cliente
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((customer) => {
            const owes = hasDebt(customer.balance);
            return (
              <div
                key={customer.id}
                className="soft-hover flex flex-col rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]"
              >
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 font-heading text-sm font-bold text-primary">
                    {initials(customer.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-heading text-[0.95rem] font-bold">
                      {customer.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.65rem] text-muted-foreground">
                      {customer.phone ? (
                        <span className="flex items-center gap-1">
                          <Phone className="size-3" />
                          {customer.phone}
                        </span>
                      ) : (
                        <span>Sin teléfono</span>
                      )}
                      {customer.lastActivity && (
                        <span className="flex items-center gap-1">
                          <CalendarDays className="size-3" />
                          {formatDate(customer.lastActivity)}
                        </span>
                      )}
                    </div>
                  </div>
                  <ToneBadge tone={owes ? "warning" : "success"}>
                    {owes ? "Debe" : "Al día"}
                  </ToneBadge>
                </div>

                <div
                  className={cn(
                    "mt-3 rounded-2xl px-3 py-2.5",
                    owes ? "bg-amber-500/8" : "bg-muted/35"
                  )}
                >
                  {owes ? (
                    <div className="space-y-0.5">
                      {customer.balance.CUP > 0.01 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[0.65rem] text-muted-foreground">
                            Saldo CUP
                          </span>
                          <span className="text-sm font-bold text-amber-700 tabular-nums dark:text-amber-300">
                            {formatMoney(customer.balance.CUP, "CUP")}
                          </span>
                        </div>
                      )}
                      {customer.balance.USD > 0.01 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[0.65rem] text-muted-foreground">
                            Saldo USD
                          </span>
                          <span className="text-sm font-bold text-amber-700 tabular-nums dark:text-amber-300">
                            {formatMoney(customer.balance.USD, "USD")}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-center text-[0.7rem] font-medium text-muted-foreground">
                      Sin deudas pendientes
                    </p>
                  )}
                </div>

                <div className="mt-2 flex items-center justify-between text-[0.65rem] text-muted-foreground">
                  <span>
                    Fiado total:{" "}
                    <span className="font-medium text-foreground">
                      {formatMoney(customer.totalCredit.CUP, "CUP")}
                    </span>
                  </span>
                  <span>
                    Pagado:{" "}
                    <span className="font-medium text-foreground">
                      {formatMoney(customer.totalPaid.CUP, "CUP")}
                    </span>
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-1.5 border-t border-border/50 pt-3">
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={!owes}
                    onClick={() => openPayment(customer)}
                  >
                    <HandCoins />
                    Cobrar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelected(customer)}
                  >
                    Ver cuenta
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => openEdit(customer)}
                    aria-label={`Editar ${customer.name}`}
                  >
                    <Pencil />
                  </Button>
                  <DeleteButton
                    action={deleteCustomer}
                    id={customer.id}
                    iconOnly
                    confirmText={`¿Eliminar a "${customer.name}"? Se conservarán sus ventas, pero perderás el historial de cobros.`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Editar cliente" : "Nuevo cliente"}
            </DialogTitle>
            <DialogDescription>
              Guarda sus datos para agilizar fiados y cobros.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCustomer} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="customer-name">Nombre *</Label>
              <Input
                id="customer-name"
                name="name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                placeholder="Ej: María Pérez"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="customer-phone">Teléfono</Label>
                <Input
                  id="customer-phone"
                  name="phone"
                  value={form.phone}
                  onChange={(event) =>
                    setForm({ ...form, phone: event.target.value })
                  }
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="customer-address">Dirección</Label>
                <Input
                  id="customer-address"
                  name="address"
                  value={form.address}
                  onChange={(event) =>
                    setForm({ ...form, address: event.target.value })
                  }
                  placeholder="Opcional"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="customer-notes">Notas</Label>
              <Textarea
                id="customer-notes"
                name="notes"
                value={form.notes}
                onChange={(event) =>
                  setForm({ ...form, notes: event.target.value })
                }
                placeholder="Ej: pasa a pagar los viernes"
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
                {editing ? "Guardar cambios" : "Crear cliente"}
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(paying)}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {paying && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <HandCoins className="size-4 text-primary" />
                  Registrar cobro
                </DialogTitle>
                <DialogDescription>
                  {paying.name} · debe{" "}
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    {formatMoney(paying.balance.CUP, "CUP")}
                    {paying.balance.USD > 0.01
                      ? ` · ${formatMoney(paying.balance.USD, "USD")}`
                      : ""}
                  </span>
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={submitPayment} className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Moneda</Label>
                  <div className="soft-inset flex rounded-xl p-1">
                    {(["CUP", "USD"] as const).map((currency) => {
                      const disabled = paying.balance[currency] <= 0.01;
                      return (
                        <button
                          key={currency}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setPayCurrency(currency);
                            setPayAmount("");
                          }}
                          className={cn(
                            "flex-1 rounded-[0.65rem] px-3 py-1.5 text-xs font-bold transition-all disabled:opacity-35",
                            payCurrency === currency
                              ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {currency}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="payment-amount">Monto *</Label>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(payingBalance))}
                      className="text-[0.68rem] font-semibold text-primary hover:underline"
                    >
                      Cobrar todo ({formatMoney(payingBalance, payCurrency)})
                    </button>
                  </div>
                  <Input
                    id="payment-amount"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    max={payingBalance}
                    required
                    value={payAmount}
                    onChange={(event) => setPayAmount(event.target.value)}
                    placeholder="0.00"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(["CASH", "TRANSFER"] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPayMethod(method)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all",
                        payMethod === method
                          ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                          : "bg-muted/50 text-muted-foreground hover:bg-muted"
                      )}
                    >
                      {method === "CASH" ? (
                        <Banknote className="size-3.5" />
                      ) : (
                        <CreditCard className="size-3.5" />
                      )}
                      {PAYMENT_METHOD_SHORT[method]}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payment-date">Fecha</Label>
                  <Input
                    id="payment-date"
                    type="date"
                    value={payDate}
                    onChange={(event) => setPayDate(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payment-notes">Nota</Label>
                  <Input
                    id="payment-notes"
                    value={payNotes}
                    onChange={(event) => setPayNotes(event.target.value)}
                    placeholder="Opcional"
                  />
                </div>
                <FormMessage error={message.error} />
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPaying(null)}
                  >
                    Cancelar
                  </Button>
                  <SubmitButton pending={pending} pendingText="Cobrando...">
                    Registrar cobro
                  </SubmitButton>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {selected.name}
                  <ToneBadge
                    tone={hasDebt(selected.balance) ? "warning" : "success"}
                  >
                    {hasDebt(selected.balance) ? "Debe" : "Al día"}
                  </ToneBadge>
                </DialogTitle>
                <DialogDescription className="space-y-1">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {selected.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="size-3" />
                        {selected.phone}
                      </span>
                    )}
                    {selected.address && (
                      <span className="flex items-center gap-1">
                        <MapPin className="size-3" />
                        {selected.address}
                      </span>
                    )}
                    {selected.notes && (
                      <span className="flex items-center gap-1">
                        <NotebookPen className="size-3" />
                        {selected.notes}
                      </span>
                    )}
                  </span>
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    label: "Fiado total",
                    value: selected.totalCredit,
                    tone: "",
                  },
                  {
                    label: "Pagado",
                    value: selected.totalPaid,
                    tone: "text-emerald-600 dark:text-emerald-400",
                  },
                  {
                    label: "Pendiente",
                    value: selected.balance,
                    tone: hasDebt(selected.balance)
                      ? "text-amber-600 dark:text-amber-300"
                      : "text-emerald-600 dark:text-emerald-400",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl bg-muted/35 px-2.5 py-2"
                  >
                    <p className="text-[0.58rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      {item.label}
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 text-xs font-bold tabular-nums",
                        item.tone
                      )}
                    >
                      {formatMoney(item.value.CUP, "CUP")}
                    </p>
                    {item.value.USD > 0 && (
                      <p className="text-[0.65rem] text-muted-foreground tabular-nums">
                        {formatMoney(item.value.USD, "USD")}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <p className="mb-2 text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  Movimientos de la cuenta
                </p>
                {selected.sales.length === 0 && selected.payments.length === 0 ? (
                  <EmptyState text="Este cliente todavía no tiene fiados ni pagos." />
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {[
                      ...selected.sales.map((sale) => ({
                        kind: "sale" as const,
                        id: sale.id,
                        date: sale.date,
                        currency: sale.currency,
                        amount: sale.total,
                        pending: sale.total - sale.paidAmount,
                        method: "CREDIT",
                      })),
                      ...selected.payments.map((payment) => ({
                        kind: "payment" as const,
                        id: payment.id,
                        date: payment.date,
                        currency: payment.currency,
                        amount: payment.amount,
                        pending: 0,
                        method: payment.method,
                      })),
                    ]
                      .sort(
                        (a, b) =>
                          new Date(b.date).getTime() - new Date(a.date).getTime()
                      )
                      .map((entry) => (
                        <div
                          key={`${entry.kind}-${entry.id}`}
                          className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-3 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={cn(
                                "flex size-7 shrink-0 items-center justify-center rounded-lg",
                                entry.kind === "sale"
                                  ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                                  : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                              )}
                            >
                              {entry.kind === "sale" ? (
                                <ArrowUpRight className="size-3.5" />
                              ) : (
                                <ArrowDownLeft className="size-3.5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-medium">
                                {entry.kind === "sale" ? "Venta fiada" : "Cobro"}
                              </p>
                              <p className="text-[0.62rem] text-muted-foreground">
                                {formatDateTime(entry.date)}
                                {entry.kind === "sale" && entry.pending > 0.01
                                  ? ` · debía ${formatMoney(entry.pending, entry.currency)}`
                                  : ""}
                                {entry.kind === "payment"
                                  ? ` · ${PAYMENT_METHOD_SHORT[entry.method as "CASH"] ?? entry.method}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={cn(
                                "text-xs font-bold tabular-nums",
                                entry.kind === "sale"
                                  ? "text-foreground"
                                  : "text-emerald-600 dark:text-emerald-400"
                              )}
                            >
                              {entry.kind === "sale" ? "" : "+"}
                              {formatMoney(entry.amount, entry.currency)}
                            </span>
                            {entry.kind === "payment" && (
                              <DeleteButton
                                action={deleteCustomerPayment}
                                id={entry.id}
                                iconOnly
                                label="Eliminar cobro"
                                confirmText="¿Eliminar este cobro? La deuda volverá a subir."
                              />
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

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
                <Button
                  disabled={!hasDebt(selected.balance)}
                  onClick={() => {
                    setSelected(null);
                    openPayment(selected);
                  }}
                >
                  <Wallet />
                  Cobrar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
