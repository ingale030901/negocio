"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  CircleDot,
  CircleUserRound,
  CreditCard,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  StickyNote,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { cancelSale, deleteMovement, updateSale } from "@/lib/actions";
import {
  buildDayOptions,
  dayKey,
  formatDate,
  formatMoney,
  formatTime,
  groupByDay,
  todayInputValue,
} from "@/lib/format";
import {
  DayFilterControls,
  DayGroupHeader,
  RecordSearchInput,
} from "@/components/records-filters";
import {
  PAYMENT_METHOD_LABELS,
  SALE_STATUS_LABELS,
  type PaymentMethod,
  type SaleStatus,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToneBadge } from "@/components/tone-badge";
import { DeleteButton, FormMessage } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";

export type SaleHistoryRow = {
  id: string;
  date: string;
  currency: string;
  status: string;
  notes: string | null;
  paymentMethod: string;
  paidAmount: number;
  customerId: string | null;
  customerName: string | null;
  employeeId: string | null;
  dueDate: string | null;
  total: number;
  profit: number;
  cost: number;
  due: number;
  payments?: {
    method: string;
    cashAmount: number | null;
    transferAmount: number | null;
    cashPercent: number | null;
    transferPercent: number | null;
    usdAmount: number | null;
    cupAmount: number | null;
    exchangeRate: number | null;
  }[];
  items: {
    id: string;
    productId: string;
    name: string;
    unit: string | null;
    quantity: number;
    unitPrice: number;
    unitCost: number;
  }[];
};

export type SaleProductRow = {
  id: string;
  name: string;
  unit: string | null;
  currency: string;
  salePrice: number;
  costPrice: number;
  stock: number;
};

type CustomerOption = { id: string; name: string };

type DraftItem = {
  key: number;
  productId: string;
  quantity: string;
  unitPrice: string;
};

let draftKey = 1;

function methodTone(method: string) {
  if (method === "CREDIT") return "warning" as const;
  if (method === "TRANSFER") return "info" as const;
  if (method === "MIXED" || method === "DUAL") return "info" as const;
  return "success" as const;
}

function methodLabel(method: string) {
  return PAYMENT_METHOD_LABELS[method as PaymentMethod] ?? method;
}

function statusTone(status: string) {
  if (status === "OPEN") return "warning" as const;
  if (status === "CANCELLED") return "danger" as const;
  return "success" as const;
}

function statusLabel(status: string) {
  return SALE_STATUS_LABELS[status as SaleStatus] ?? status;
}

export function SalesHistory({
  sales,
  products,
  customers,
  startOfToday,
  startOfMonth,
  usdToCupRate,
}: {
  sales: SaleHistoryRow[];
  products: SaleProductRow[];
  customers: CustomerOption[];
  startOfToday: string;
  startOfMonth: string;
  usdToCupRate: number;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<"all" | "today" | "month">("all");
  const [method, setMethod] = useState("all");
  const [currency, setCurrency] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dayFilter, setDayFilter] = useState("");
  const [grouped, setGrouped] = useState(true);
  const [selected, setSelected] = useState<SaleHistoryRow | null>(null);
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  const [editOpen, setEditOpen] = useState(false);
  const [editSale, setEditSale] = useState<SaleHistoryRow | null>(null);
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [draftCustomer, setDraftCustomer] = useState("none");
  const [draftStatus, setDraftStatus] = useState("COMPLETED");
  const [draftMethod, setDraftMethod] = useState("CASH");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const [draftDueDate, setDraftDueDate] = useState("");
  const [draftPaid, setDraftPaid] = useState("");
  const [draftMixedTransfer, setDraftMixedTransfer] = useState("50");
  const [draftDualUsd, setDraftDualUsd] = useState("");
  const [draftDualCup, setDraftDualCup] = useState("");
  const [draftDualRate, setDraftDualRate] = useState(usdToCupRate);

  const [settleSale, setSettleSale] = useState<SaleHistoryRow | null>(null);
  const [settleMethod, setSettleMethod] = useState("CASH");
  const [settleMixedTransfer, setSettleMixedTransfer] = useState("50");
  const [settleDualUsd, setSettleDualUsd] = useState("");
  const [settleDualCup, setSettleDualCup] = useState("");

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const todayStart = new Date(startOfToday);
    const monthStart = new Date(startOfMonth);

    return sales.filter((sale) => {
      const date = new Date(sale.date);
      if (period === "today" && date < todayStart) return false;
      if (period === "month" && date < monthStart) return false;
      if (method !== "all" && sale.paymentMethod !== method) return false;
      if (currency !== "all" && sale.currency !== currency) return false;
      if (statusFilter !== "all" && sale.status !== statusFilter) return false;
      if (dayFilter && dayKey(sale.date) !== dayFilter) return false;
      if (!needle) return true;
      return (
        (sale.customerName ?? "").toLowerCase().includes(needle) ||
        (sale.notes ?? "").toLowerCase().includes(needle) ||
        sale.items.some((item) => item.name.toLowerCase().includes(needle))
      );
    });
  }, [
    sales,
    search,
    period,
    method,
    currency,
    statusFilter,
    dayFilter,
    startOfToday,
    startOfMonth,
  ]);

  const days = useMemo(
    () => buildDayOptions(sales.map((sale) => sale.date)),
    [sales]
  );
  const saleGroups = useMemo(
    () => groupByDay(filtered, (sale) => sale.date),
    [filtered]
  );
  const displayGroups = grouped
    ? saleGroups
    : [{ key: "all", heading: "", items: filtered }];

  const filteredTotal = filtered.reduce(
    (acc, sale) =>
      sale.status === "CANCELLED" || sale.currency !== "CUP"
        ? acc
        : acc + sale.total,
    0
  );
  const openCount = sales.filter((sale) => sale.status === "OPEN").length;
  const selectedPayment = selected?.payments?.[0] ?? null;

  const editProducts = products.filter(
    (product) => product.currency === editSale?.currency
  );
  const draftDetailed = draftItems.map((item) => {
    const product = products.find((row) => row.id === item.productId);
    const price =
      item.unitPrice !== ""
        ? parseFloat(item.unitPrice) || 0
        : Number(product?.salePrice ?? 0);
    return {
      ...item,
      product,
      price,
      total: (parseFloat(item.quantity) || 0) * price,
    };
  });
  const draftTotal = draftDetailed.reduce((acc, item) => acc + item.total, 0);
  const isCreditDraft =
    draftStatus === "OPEN" || draftMethod === "CREDIT";
  const draftDualUsdRounded =
    Math.round((parseFloat(draftDualUsd) || 0) * 100) / 100;
  const draftDualCupParsed =
    draftDualCup === ""
      ? null
      : Math.round((parseFloat(draftDualCup) || 0) * 100) / 100;
  const draftDualUsdValue =
    Math.round(draftDualUsdRounded * draftDualRate * 100) / 100;
  const draftDualCupRounded =
    draftDualCupParsed === null
      ? Math.round(Math.max(0, draftTotal - draftDualUsdValue) * 100) / 100
      : draftDualCupParsed;
  const draftDualReceived =
    Math.round((draftDualUsdValue + draftDualCupRounded) * 100) / 100;
  const draftDualDifference =
    Math.round((draftTotal - draftDualReceived) * 100) / 100;
  const settleDualUsdRounded =
    Math.round((parseFloat(settleDualUsd) || 0) * 100) / 100;
  const settleDualCupParsed =
    settleDualCup === ""
      ? null
      : Math.round((parseFloat(settleDualCup) || 0) * 100) / 100;
  const settleDualUsdValue =
    Math.round(settleDualUsdRounded * usdToCupRate * 100) / 100;
  const settleDualCupRounded =
    settleDualCupParsed === null
      ? Math.round(
          Math.max(0, (settleSale?.total ?? 0) - settleDualUsdValue) * 100
        ) / 100
      : settleDualCupParsed;
  const settleDualReceived =
    Math.round((settleDualUsdValue + settleDualCupRounded) * 100) / 100;
  const settleDualDifference = Math.round(
    ((settleSale?.total ?? 0) - settleDualReceived) * 100
  ) / 100;

  function openEdit(sale: SaleHistoryRow) {
    const existingPayment = sale.payments?.[0];
    setEditSale(sale);
    setDraftItems(
      sale.items.map((item) => ({
        key: draftKey++,
        productId: item.productId,
        quantity: String(item.quantity),
        unitPrice: String(item.unitPrice),
      }))
    );
    setDraftCustomer(sale.customerId ?? "none");
    setDraftStatus(sale.status === "OPEN" ? "OPEN" : "COMPLETED");
    setDraftMethod(
      sale.status === "OPEN" ? "CREDIT" : sale.paymentMethod || "CASH"
    );
    setDraftNotes(sale.notes ?? "");
    setDraftDate(todayInputValue(new Date(sale.date)));
    setDraftDueDate(
      sale.dueDate ? todayInputValue(new Date(sale.dueDate)) : ""
    );
    setDraftPaid(String(sale.paidAmount));
    setDraftMixedTransfer(
      existingPayment?.transferPercent != null
        ? String(existingPayment.transferPercent)
        : "50"
    );
    const existingDualUsd =
      existingPayment?.method === "DUAL" && existingPayment.usdAmount != null
        ? Number(existingPayment.usdAmount)
        : null;
    const existingDualRate =
      existingPayment?.method === "DUAL" && existingPayment.exchangeRate
        ? Number(existingPayment.exchangeRate)
        : usdToCupRate;
    setDraftDualUsd(existingDualUsd != null ? String(existingDualUsd) : "");
    setDraftDualRate(existingDualRate);
    setDraftDualCup(
      existingPayment?.method === "DUAL"
        ? existingPayment.cupAmount != null
          ? String(existingPayment.cupAmount)
          : String(
              Math.max(
                0,
                Math.round(
                  (sale.total - (existingDualUsd ?? 0) * existingDualRate) * 100
                ) / 100
              )
            )
        : ""
    );
    setMessage({});
    setEditOpen(true);
  }

  function addDraftItem() {
    const used = new Set(draftItems.map((item) => item.productId));
    const next = editProducts.find((product) => !used.has(product.id));
    setDraftItems((previous) => [
      ...previous,
      {
        key: draftKey++,
        productId: next?.id ?? "",
        quantity: "1",
        unitPrice: next ? String(next.salePrice) : "",
      },
    ]);
  }

  function submitEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editSale) return;
    const items = draftItems.filter(
      (item) => item.productId && (parseFloat(item.quantity) || 0) > 0
    );
    if (items.length === 0) {
      setMessage({
        error:
          "La venta debe quedar con al menos un producto. Si devuelves todo, usa Cancelar venta.",
      });
      return;
    }
    if (isCreditDraft && draftCustomer === "none") {
      setMessage({ error: "Selecciona el cliente para fiar o dejar abierta la venta." });
      return;
    }
    if (isCreditDraft && (parseFloat(draftPaid) || 0) > draftTotal + 0.001) {
      setMessage({ error: "El adelanto no puede superar el total." });
      return;
    }
    const draftMixedPct = Number(draftMixedTransfer);
    if (
      draftMethod === "MIXED" &&
      draftStatus !== "OPEN" &&
      (!Number.isFinite(draftMixedPct) ||
        draftMixedPct < 0 ||
        draftMixedPct > 100)
    ) {
      setMessage({ error: "El porcentaje de transferencia debe estar entre 0 y 100." });
      return;
    }
    if (draftMethod === "DUAL" && draftStatus !== "OPEN") {
      if (editSale.currency !== "CUP") {
        setMessage({ error: "El pago doble moneda solo aplica a ventas en CUP." });
        return;
      }
      if (!(draftDualUsdRounded > 0)) {
        setMessage({ error: "Indica los USD recibidos en el pago doble moneda." });
        return;
      }
      if (draftDualCupRounded < 0) {
        setMessage({ error: "El monto recibido en CUP no puede ser negativo." });
        return;
      }
      if (Math.abs(draftDualDifference) > 0.01) {
        setMessage({
          error:
            draftDualDifference > 0
              ? `El pago doble moneda no cubre el total: faltan ${formatMoney(draftDualDifference, "CUP")}.`
              : `El pago doble moneda supera el total: sobran ${formatMoney(-draftDualDifference, "CUP")}.`,
        });
        return;
      }
    }

    const formData = new FormData();
    formData.set("status", draftStatus);
    formData.set(
      "paymentMethod",
      draftStatus === "OPEN" ? "CREDIT" : draftMethod
    );
    formData.set("customerId", draftCustomer === "none" ? "" : draftCustomer);
    formData.set("employeeId", editSale.employeeId ?? "");
    formData.set("notes", draftNotes);
    formData.set("date", draftDate);
    formData.set("dueDate", draftDueDate);
    formData.set(
      "paidAmount",
      isCreditDraft
        ? String(parseFloat(draftPaid) || 0)
        : draftMethod === "CREDIT" || draftMethod === "MIXED" || draftMethod === "DUAL"
          ? String(draftTotal)
          : String(draftTotal)
    );
    if (draftMethod === "MIXED" && draftStatus !== "OPEN") {
      const transfer = Math.min(100, Math.max(0, draftMixedPct));
      formData.set("mixedTransferPercent", String(transfer));
      formData.set("mixedCashPercent", String(Math.round((100 - transfer) * 100) / 100));
    }
    if (draftMethod === "DUAL" && draftStatus !== "OPEN") {
      formData.set("dualUsdAmount", String(draftDualUsdRounded));
      formData.set("dualCupAmount", String(draftDualCupRounded));
      formData.set("exchangeRate", String(draftDualRate));
    }
    for (const item of items) {
      formData.append("productId", item.productId);
      formData.append("quantity", item.quantity);
      formData.append("unitPrice", item.unitPrice);
    }

    startTransition(async () => {
      const result = await updateSale(editSale.id, formData);
      if (result && "error" in result) {
        setMessage({ error: result.error });
        return;
      }
      setEditOpen(false);
      setEditSale(null);
      setSelected(null);
      setMessage({});
      router.refresh();
    });
  }

  function openSettle(sale: SaleHistoryRow) {
    setSettleSale(sale);
    setSettleMethod("CASH");
    setSettleMixedTransfer("50");
    setSettleDualUsd("");
    setSettleDualCup("");
    setMessage({});
  }

  function submitSettle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settleSale) return;
    const settleMixedPct = Number(settleMixedTransfer);
    if (
      settleMethod === "MIXED" &&
      (!Number.isFinite(settleMixedPct) || settleMixedPct < 0 || settleMixedPct > 100)
    ) {
      setMessage({ error: "El porcentaje de transferencia debe estar entre 0 y 100." });
      return;
    }
    if (settleMethod === "DUAL") {
      if (settleSale.currency !== "CUP") {
        setMessage({ error: "El pago doble moneda solo aplica a ventas en CUP." });
        return;
      }
      if (!(settleDualUsdRounded > 0)) {
        setMessage({ error: "Indica los USD recibidos en el pago doble moneda." });
        return;
      }
      if (settleDualCupRounded < 0) {
        setMessage({ error: "El monto recibido en CUP no puede ser negativo." });
        return;
      }
      if (Math.abs(settleDualDifference) > 0.01) {
        setMessage({
          error:
            settleDualDifference > 0
              ? `El pago doble moneda no cubre el total: faltan ${formatMoney(settleDualDifference, "CUP")}.`
              : `El pago doble moneda supera el total: sobran ${formatMoney(-settleDualDifference, "CUP")}.`,
        });
        return;
      }
    }
    const formData = new FormData();
    formData.set("status", "COMPLETED");
    formData.set("paymentMethod", settleMethod);
    formData.set("customerId", settleSale.customerId ?? "");
    formData.set("employeeId", settleSale.employeeId ?? "");
    formData.set("notes", settleSale.notes ?? "");
    formData.set("date", todayInputValue(new Date(settleSale.date)));
    formData.set(
      "dueDate",
      settleSale.dueDate ? todayInputValue(new Date(settleSale.dueDate)) : ""
    );
    formData.set("paidAmount", String(settleSale.total));
    if (settleMethod === "MIXED") {
      const transfer = Math.min(100, Math.max(0, settleMixedPct));
      formData.set("mixedTransferPercent", String(transfer));
      formData.set("mixedCashPercent", String(Math.round((100 - transfer) * 100) / 100));
    }
    if (settleMethod === "DUAL") {
      formData.set("dualUsdAmount", String(settleDualUsdRounded));
      formData.set("dualCupAmount", String(settleDualCupRounded));
      formData.set("exchangeRate", String(usdToCupRate));
    }
    for (const item of settleSale.items) {
      formData.append("productId", item.productId);
      formData.append("quantity", String(item.quantity));
      formData.append("unitPrice", String(item.unitPrice));
    }

    startTransition(async () => {
      const result = await updateSale(settleSale.id, formData);
      if (result && "error" in result) {
        setMessage({ error: result.error });
        return;
      }
      setSettleSale(null);
      setSelected(null);
      setMessage({});
      router.refresh();
    });
  }

  function handleCancel(sale: SaleHistoryRow) {
    startTransition(async () => {
      const result = await cancelSale(sale.id);
      if (result && "error" in result) {
        setMessage({ error: result.error });
        return;
      }
      setSelected(null);
      setMessage({});
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {message.error && <FormMessage error={message.error} />}

      <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
        <div className="flex flex-col gap-3 border-b border-border/50 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <RecordSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar por cliente, producto o nota..."
              ariaLabel="Buscar ventas"
            />
            <div className="flex gap-2">
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger className="w-[118px]" aria-label="Moneda">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toda moneda</SelectItem>
                  <SelectItem value="CUP">CUP</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger className="w-[145px]" aria-label="Método de pago">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todo pago</SelectItem>
                  <SelectItem value="CASH">Efectivo</SelectItem>
                  <SelectItem value="TRANSFER">Transferencia</SelectItem>
                  <SelectItem value="CREDIT">Fiado</SelectItem>
                  <SelectItem value="MIXED">Mixto</SelectItem>
                  <SelectItem value="DUAL">Doble moneda</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DayFilterControls
            day={dayFilter}
            onDayChange={setDayFilter}
            days={days}
            grouped={grouped}
            onGroupedChange={setGrouped}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="soft-inset flex rounded-xl p-0.5">
                {[
                  { value: "all", label: "Todo" },
                  { value: "today", label: "Hoy" },
                  { value: "month", label: "Este mes" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setPeriod(option.value as typeof period)}
                    className={cn(
                      "rounded-[0.6rem] px-2.5 py-1.5 text-[0.68rem] font-semibold transition-all",
                      period === option.value
                        ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {[
                  { value: "all", label: "Todas" },
                  { value: "OPEN", label: `Abiertas${openCount > 0 ? ` (${openCount})` : ""}` },
                  { value: "COMPLETED", label: "Completadas" },
                  { value: "CANCELLED", label: "Canceladas" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setStatusFilter(option.value)}
                    className={cn(
                      "rounded-lg px-2 py-1.5 text-[0.65rem] font-semibold transition-colors",
                      statusFilter === option.value
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/50 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[0.68rem] text-muted-foreground">
              {filtered.length} de {sales.length} ventas ·{" "}
              <span className="font-semibold text-foreground">
                {formatMoney(filteredTotal, "CUP")}
              </span>{" "}
              cobrado en CUP
            </p>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={sales.length === 0 ? "Aún no hay ventas" : "Sin resultados"}
              text={
                sales.length === 0
                  ? "Abre el punto de venta y registra tu primera venta."
                  : "Prueba con otro filtro o término de búsqueda."
              }
              icon={<ReceiptText className="size-5" />}
              action={
                sales.length === 0 ? (
                  <Button asChild size="sm">
                    <a href="/vender">Abrir punto de venta</a>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setPeriod("all");
                      setMethod("all");
                      setCurrency("all");
                      setStatusFilter("all");
                      setDayFilter("");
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
            <div className="hidden md:block">
              <Table className="min-w-[940px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Detalle</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Pago</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Ganancia</TableHead>
                    <TableHead className="w-24" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {displayGroups.map((group) => (
                    <Fragment key={group.key}>
                      {grouped && (
                        <TableRow className="bg-muted/25 hover:bg-muted/25">
                          <TableCell
                            colSpan={8}
                            className="py-1.5 text-[0.7rem] font-semibold text-muted-foreground"
                          >
                            {group.heading} · {group.items.length} venta
                            {group.items.length !== 1 ? "s" : ""}
                          </TableCell>
                        </TableRow>
                      )}
                      {group.items.map((sale) => (
                    <TableRow
                      key={sale.id}
                      className="cursor-pointer"
                      onClick={() => setSelected(sale)}
                    >
                      <TableCell>
                        <p className="text-xs font-semibold">{formatDate(sale.date)}</p>
                        <p className="text-[0.65rem] text-muted-foreground">
                          {formatTime(sale.date)}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="flex items-center gap-1.5 text-xs font-medium">
                          <CircleUserRound className="size-3.5 text-muted-foreground" />
                          {sale.customerName ?? "Mostrador"}
                          {sale.notes && (
                            <StickyNote
                              className="size-3.5 text-amber-500"
                              aria-label="Tiene nota"
                            />
                          )}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="max-w-[230px] truncate text-xs text-muted-foreground">
                          {sale.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}
                        </p>
                        <p className="text-[0.62rem] text-muted-foreground/70">
                          {sale.items.length} línea{sale.items.length === 1 ? "" : "s"} ·{" "}
                          {sale.currency}
                        </p>
                      </TableCell>
                      <TableCell>
                        <ToneBadge tone={statusTone(sale.status)}>
                          {statusLabel(sale.status)}
                        </ToneBadge>
                        {sale.status === "OPEN" && (
                          <p className="mt-1 text-[0.6rem] font-medium text-amber-700 dark:text-amber-300">
                            debe {formatMoney(sale.due, sale.currency)}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <ToneBadge tone={methodTone(sale.paymentMethod)}>
                            {methodLabel(sale.paymentMethod)}
                          </ToneBadge>
                          {sale.status === "COMPLETED" && sale.due > 0 && (
                            <span className="text-[0.6rem] font-medium text-amber-700 dark:text-amber-300">
                              debe {formatMoney(sale.due, sale.currency)}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold tabular-nums">
                        {formatMoney(sale.total, sale.currency)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right text-xs font-semibold tabular-nums",
                          sale.status === "CANCELLED"
                            ? "text-muted-foreground line-through"
                            : sale.profit >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-destructive"
                        )}
                      >
                        {formatMoney(sale.profit, sale.currency)}
                      </TableCell>
                      <TableCell>
                        <div
                          className="flex items-center gap-0.5"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {sale.status === "OPEN" && (
                            <Button
                              variant="ghost"
                              size="xs"
                              className="text-emerald-600 dark:text-emerald-400"
                              onClick={() => openSettle(sale)}
                            >
                              <Banknote />
                              Cobrar
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openEdit(sale)}
                            aria-label="Editar venta"
                            disabled={sale.status === "CANCELLED"}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setSelected(sale)}
                            aria-label="Ver detalle"
                          >
                            <ChevronRight />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                      ))}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="grid gap-2.5 p-3 md:hidden">
              {displayGroups.map((group) => (
                <Fragment key={group.key}>
                  {grouped && (
                    <DayGroupHeader
                      heading={group.heading}
                      count={group.items.length}
                      unit="venta"
                      className="px-0 pt-1"
                    />
                  )}
              {group.items.map((sale) => (
                <button
                  key={sale.id}
                  type="button"
                  onClick={() => setSelected(sale)}
                  className="flex w-full items-start gap-3 rounded-2xl bg-muted/30 p-3 text-left transition-colors hover:bg-muted/50"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-[var(--shadow-soft-sm)]">
                    {sale.status === "OPEN" ? (
                      <CircleDot className="size-4" />
                    ) : (
                      <Wallet className="size-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold">
                        {sale.customerName ?? "Venta de mostrador"}
                        {sale.notes && (
                          <StickyNote className="size-3.5 shrink-0 text-amber-500" />
                        )}
                      </span>
                      <span className="shrink-0 text-xs font-bold tabular-nums">
                        {formatMoney(sale.total, sale.currency)}
                      </span>
                    </span>
                    <span className="mt-1 block truncate text-[0.65rem] text-muted-foreground">
                      {formatDate(sale.date)} · {sale.items.length} productos · {sale.currency}
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <ToneBadge tone={statusTone(sale.status)}>
                        {statusLabel(sale.status)}
                      </ToneBadge>
                      <ToneBadge tone={methodTone(sale.paymentMethod)}>
                        {methodLabel(sale.paymentMethod)}
                      </ToneBadge>
                      {sale.status === "OPEN" && (
                        <span className="text-[0.62rem] font-medium text-amber-700 dark:text-amber-300">
                          Debe {formatMoney(sale.due, sale.currency)}
                        </span>
                      )}
                    </span>
                  </span>
                  <ChevronRight className="mt-2 size-4 shrink-0 text-muted-foreground/50" />
                </button>
              ))}
                </Fragment>
              ))}
            </div>
          </>
        )}

        <div className="flex items-center justify-between border-t border-border/50 px-4 py-2.5 text-[0.65rem] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3.5" />
            {period === "today"
              ? "Ventas de hoy"
              : period === "month"
                ? "Ventas del mes"
                : "Todo el historial"}
          </span>
          <span>{filtered.length} resultados</span>
        </div>
      </div>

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
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  Venta del {formatDate(selected.date)}
                  <span className="text-xs font-normal text-muted-foreground">
                    {formatTime(selected.date)}
                  </span>
                  <ToneBadge tone={statusTone(selected.status)}>
                    {statusLabel(selected.status)}
                  </ToneBadge>
                </DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2">
                  <span>{selected.customerName ?? "Venta de mostrador"}</span>
                  <ToneBadge tone={methodTone(selected.paymentMethod)}>
                    {methodLabel(selected.paymentMethod)}
                  </ToneBadge>
                  <span>{selected.currency}</span>
                  {selected.notes && (
                    <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
                      <StickyNote className="size-3.5" />
                      Con nota
                    </span>
                  )}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Total", value: formatMoney(selected.total, selected.currency), tone: "" },
                  { label: "Costo", value: formatMoney(selected.cost, selected.currency), tone: "" },
                  {
                    label: "Ganancia",
                    value: formatMoney(selected.profit, selected.currency),
                    tone:
                      selected.profit >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive",
                  },
                  {
                    label: selected.due > 0 ? "Pendiente" : "Cobrado",
                    value: formatMoney(
                      selected.due > 0 ? selected.due : selected.paidAmount,
                      selected.currency
                    ),
                    tone: selected.due > 0 ? "text-amber-600 dark:text-amber-300" : "",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl bg-muted/35 px-3 py-2.5"
                  >
                    <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      {item.label}
                    </p>
                    <p className={cn("mt-1 text-xs font-bold tabular-nums", item.tone)}>
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              {selectedPayment && selected.paymentMethod === "MIXED" && (
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-muted/25 p-3">
                  <div>
                    <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      Efectivo ({selectedPayment.cashPercent ?? 0}%)
                    </p>
                    <p className="mt-1 text-xs font-bold tabular-nums">
                      {formatMoney(selectedPayment.cashAmount ?? 0, selected.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                      Transferencia ({selectedPayment.transferPercent ?? 0}%)
                    </p>
                    <p className="mt-1 text-xs font-bold tabular-nums">
                      {formatMoney(
                        selectedPayment.transferAmount ?? 0,
                        selected.currency
                      )}
                    </p>
                  </div>
                </div>
              )}
              {selectedPayment && selected.paymentMethod === "DUAL" && (
                <div className="rounded-2xl bg-muted/25 p-3 text-xs">
                  <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                    Doble moneda · tasa {selectedPayment.exchangeRate ?? usdToCupRate} CUP/USD
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      USD recibidos:{" "}
                      <strong className="tabular-nums">
                        {formatMoney(selectedPayment.usdAmount ?? 0, "USD")}
                      </strong>
                    </span>
                    <span>
                      Resto en CUP:{" "}
                      <strong className="tabular-nums">
                        {formatMoney(selectedPayment.cupAmount ?? 0, "CUP")}
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  Productos
                </p>
                <div className="divide-y divide-border/50 rounded-2xl bg-muted/25 px-3">
                  {selected.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{item.name}</p>
                        <p className="text-[0.62rem] text-muted-foreground">
                          {item.quantity} {item.unit ?? "uds"} ×{" "}
                          {formatMoney(item.unitPrice, selected.currency)}
                        </p>
                      </div>
                      <p className="shrink-0 font-semibold tabular-nums">
                        {formatMoney(
                          item.quantity * item.unitPrice,
                          selected.currency
                        )}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {selected.notes && (
                <div className="rounded-2xl bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  <span className="font-semibold">Nota: </span>
                  {selected.notes}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <DeleteButton
                    action={deleteMovement}
                    id={selected.id}
                    label="Eliminar"
                    confirmText="¿Eliminar esta venta? El stock se revertirá y la deuda del cliente se ajustará."
                  />
                  {selected.status !== "CANCELLED" && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="sm" className="text-destructive" disabled={pending}>
                          <XCircle />
                          Cancelar venta
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>¿Cancelar esta venta?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Se devolverán los productos al IPV y la deuda del cliente
                            se ajustará. La venta quedará en el historial como cancelada.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Volver</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleCancel(selected)}>
                            Sí, cancelar
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {selected.status === "OPEN" && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelected(null);
                        openSettle(selected);
                      }}
                    >
                      <Banknote />
                      Cobrar orden
                    </Button>
                  )}
                  {selected.status !== "CANCELLED" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(selected)}
                    >
                      <Pencil />
                      Editar
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setSelected(null)}>
                    Cerrar
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open);
          if (!open) setEditSale(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4 text-primary" />
              Editar venta
            </DialogTitle>
            <DialogDescription>
              Ajusta cantidades para devolver productos antes de cobrar, cambia el
              pago o deja la orden abierta.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitEdit} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Estado</Label>
                <Select
                  value={draftStatus}
                  onValueChange={(value) => {
                    setDraftStatus(value);
                    if (value === "OPEN") setDraftMethod("CREDIT");
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="COMPLETED">Completada</SelectItem>
                    <SelectItem value="OPEN">Abierta (por cobrar)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Cliente</Label>
                <Select value={draftCustomer} onValueChange={setDraftCustomer}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Mostrador" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Cliente de mostrador</SelectItem>
                    {customers.map((customer) => (
                      <SelectItem key={customer.id} value={customer.id}>
                        {customer.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  Productos
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={addDraftItem}
                  disabled={draftItems.length >= editProducts.length}
                >
                  <Plus />
                  Agregar
                </Button>
              </div>
              <div className="max-h-[min(38dvh,16rem)] space-y-2 overflow-y-auto overscroll-contain pr-1">
                {draftItems.map((item) => {
                const product = products.find((row) => row.id === item.productId);
                const used = new Set(
                  draftItems
                    .filter((row) => row.key !== item.key)
                    .map((row) => row.productId)
                );
                return (
                  <div
                    key={item.key}
                    className="grid grid-cols-12 items-end gap-1.5 rounded-2xl bg-muted/30 p-2"
                  >
                    <div className="col-span-12 sm:col-span-6">
                      <Select
                        value={item.productId}
                        onValueChange={(value) => {
                          const next = editProducts.find((row) => row.id === value);
                          setDraftItems((previous) =>
                            previous.map((row) =>
                              row.key === item.key
                                ? {
                                    ...row,
                                    productId: value,
                                    unitPrice: next ? String(next.salePrice) : "",
                                  }
                                : row
                            )
                          );
                        }}
                      >
                        <SelectTrigger className="w-full bg-card" aria-label="Producto">
                          <SelectValue placeholder="Producto" />
                        </SelectTrigger>
                        <SelectContent>
                          {editProducts.map((row) => (
                            <SelectItem
                              key={row.id}
                              value={row.id}
                              disabled={used.has(row.id)}
                            >
                              {row.name}
                              <span className="ml-2 text-xs text-muted-foreground">
                                IPV {row.stock}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <Input
                        type="number"
                        min="1"
                        inputMode="numeric"
                        value={item.quantity}
                        onChange={(event) =>
                          setDraftItems((previous) =>
                            previous.map((row) =>
                              row.key === item.key
                                ? { ...row, quantity: event.target.value }
                                : row
                            )
                          )
                        }
                        aria-label="Cantidad"
                        className="bg-card"
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={item.unitPrice}
                        onChange={(event) =>
                          setDraftItems((previous) =>
                            previous.map((row) =>
                              row.key === item.key
                                ? { ...row, unitPrice: event.target.value }
                                : row
                            )
                          )
                        }
                        aria-label="Precio"
                        placeholder={product ? String(product.salePrice) : "0.00"}
                        className="bg-card"
                      />
                    </div>
                    <div className="col-span-3 flex justify-end sm:col-span-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() =>
                          setDraftItems((previous) =>
                            previous.filter((row) => row.key !== item.key)
                          )
                        }
                        aria-label="Devolver producto"
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                );
              })}
              </div>
              {draftItems.length === 0 && (
                <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                  Sin productos. Si devuelves todo, cancela la venta desde el detalle.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Forma de pago</Label>
                <Select
                  value={draftStatus === "OPEN" ? "CREDIT" : draftMethod}
                  onValueChange={(value) => {
                    setDraftMethod(value);
                    if (value === "DUAL" && draftMethod !== "DUAL") {
                      setDraftDualRate(usdToCupRate);
                    }
                  }}
                  disabled={draftStatus === "OPEN"}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASH">Efectivo</SelectItem>
                    <SelectItem value="TRANSFER">Transferencia</SelectItem>
                    <SelectItem value="CREDIT">Fiado</SelectItem>
                    <SelectItem value="MIXED">Mixto (% transferencia + % efectivo)</SelectItem>
                    <SelectItem value="DUAL">Doble moneda (USD + CUP)</SelectItem>
                  </SelectContent>
                </Select>
                {draftStatus !== "OPEN" && draftMethod === "MIXED" && (
                  <div className="rounded-xl bg-muted/35 p-2.5 text-[0.65rem]">
                    <Label
                      htmlFor="edit-mixed-transfer"
                      className="text-[0.65rem] text-muted-foreground"
                    >
                      % por transferencia (el resto en efectivo)
                    </Label>
                    <Input
                      id="edit-mixed-transfer"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={draftMixedTransfer}
                      onChange={(event) => setDraftMixedTransfer(event.target.value)}
                      className="mt-1 h-8"
                    />
                    <p className="mt-1 text-muted-foreground">
                      Efectivo: {Math.round((100 - (Number(draftMixedTransfer) || 0)) * 100) / 100}% ·{" "}
                      {formatMoney(
                        (draftTotal * Math.max(0, 100 - (Number(draftMixedTransfer) || 0))) / 100,
                        editSale?.currency ?? "CUP"
                      )}
                    </p>
                  </div>
                )}
                {draftStatus !== "OPEN" && draftMethod === "DUAL" && (
                  <div className="rounded-xl bg-muted/35 p-2.5 text-[0.65rem]">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label
                          htmlFor="edit-dual-usd"
                          className="text-[0.65rem] text-muted-foreground"
                        >
                          USD recibidos
                        </Label>
                        <Input
                          id="edit-dual-usd"
                          type="number"
                          min="0"
                          step="0.01"
                          value={draftDualUsd}
                          onChange={(event) =>
                            setDraftDualUsd(event.target.value)
                          }
                          className="mt-1 h-8"
                        />
                      </div>
                      <div>
                        <Label
                          htmlFor="edit-dual-cup"
                          className="text-[0.65rem] text-muted-foreground"
                        >
                          CUP recibidos
                        </Label>
                        <Input
                          id="edit-dual-cup"
                          type="number"
                          min="0"
                          step="0.01"
                          value={draftDualCup}
                          onChange={(event) =>
                            setDraftDualCup(event.target.value)
                          }
                          placeholder={Math.max(
                            0,
                            draftTotal - draftDualUsdValue
                          ).toFixed(2)}
                          className="mt-1 h-8"
                        />
                      </div>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Tasa {draftDualRate} CUP/USD · Equivalente:{" "}
                      {formatMoney(draftDualUsdValue, "CUP")} · Recibido:{" "}
                      {formatMoney(draftDualReceived, "CUP")}
                    </p>
                    <p
                      className={cn(
                        "mt-1 font-medium",
                        draftDualCupRounded < 0 ||
                          Math.abs(draftDualDifference) > 0.01
                          ? "text-destructive"
                          : "text-emerald-600 dark:text-emerald-400"
                      )}
                    >
                      {draftDualCupRounded < 0
                        ? "El monto en CUP no puede ser negativo."
                        : Math.abs(draftDualDifference) <= 0.01
                          ? "Cobro exacto"
                          : draftDualDifference > 0
                            ? `Faltan: ${formatMoney(draftDualDifference, "CUP")}`
                            : `Sobran: ${formatMoney(-draftDualDifference, "CUP")}`}
                    </p>
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Fecha</Label>
                <Input
                  type="date"
                  value={draftDate}
                  onChange={(event) => setDraftDate(event.target.value)}
                />
              </div>
            </div>

            {isCreditDraft && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {draftStatus === "OPEN" ? "Adelanto (opcional)" : "Monto fiado"}
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draftPaid}
                    onChange={(event) => setDraftPaid(event.target.value)}
                  />
                  <p className="text-[0.62rem] text-muted-foreground">
                    Queda por cobrar:{" "}
                    <span className="font-semibold text-foreground">
                      {formatMoney(Math.max(0, draftTotal - (parseFloat(draftPaid) || 0)), editSale?.currency ?? "CUP")}
                    </span>
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Vencimiento (opcional)</Label>
                  <Input
                    type="date"
                    value={draftDueDate}
                    onChange={(event) => setDraftDueDate(event.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="edit-sale-notes" className="text-xs">
                Nota
              </Label>
              <Textarea
                id="edit-sale-notes"
                value={draftNotes}
                onChange={(event) => setDraftNotes(event.target.value)}
                rows={2}
                placeholder="Nota visible en el historial de ventas"
              />
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-muted/40 px-4 py-3">
              <span className="text-xs font-medium text-muted-foreground">
                Nuevo total
              </span>
              <span className="font-heading text-lg font-bold tabular-nums">
                {formatMoney(draftTotal, editSale?.currency ?? "CUP")}
              </span>
            </div>

            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending || draftItems.length === 0}>
                {pending ? "Guardando..." : "Guardar cambios"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(settleSale)}
        onOpenChange={(open) => {
          if (!open) setSettleSale(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {settleSale && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Banknote className="size-4 text-primary" />
                  Cobrar orden abierta
                </DialogTitle>
                <DialogDescription>
                  {settleSale.customerName ?? "Cliente"} ·{" "}
                  {formatMoney(settleSale.total, settleSale.currency)}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={submitSettle} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Forma de pago</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: "CASH", label: "Efectivo", icon: Banknote },
                      { value: "TRANSFER", label: "Transferencia", icon: CreditCard },
                      { value: "MIXED", label: "Mixto", icon: CreditCard },
                      { value: "DUAL", label: "Doble moneda", icon: Banknote },
                    ].map((option) => {
                      const Icon = option.icon;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setSettleMethod(option.value)}
                          className={cn(
                            "flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all",
                            settleMethod === option.value
                              ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                              : "bg-muted/50 text-muted-foreground hover:bg-muted"
                          )}
                        >
                          <Icon className="size-4" />
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  {settleMethod === "MIXED" && (
                    <div className="rounded-xl bg-muted/35 p-2.5 text-[0.65rem]">
                      <Label className="text-[0.65rem] text-muted-foreground">
                        % por transferencia (el resto en efectivo)
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={settleMixedTransfer}
                        onChange={(event) =>
                          setSettleMixedTransfer(event.target.value)
                        }
                        className="mt-1 h-8"
                      />
                    </div>
                  )}
                  {settleMethod === "DUAL" && (
                    <div className="space-y-2 rounded-xl bg-muted/35 p-2.5 text-[0.65rem]">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-[0.65rem] text-muted-foreground">
                            USD recibidos
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={settleDualUsd}
                            onChange={(event) =>
                              setSettleDualUsd(event.target.value)
                            }
                            className="mt-1 h-8"
                          />
                        </div>
                        <div>
                          <Label className="text-[0.65rem] text-muted-foreground">
                            CUP recibidos
                          </Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={settleDualCup}
                            onChange={(event) =>
                              setSettleDualCup(event.target.value)
                            }
                            placeholder={Math.max(
                              0,
                              settleSale.total - settleDualUsdValue
                            ).toFixed(2)}
                            className="mt-1 h-8"
                          />
                        </div>
                      </div>
                      <p className="text-muted-foreground">
                        Tasa {usdToCupRate} CUP/USD · Equivalente:{" "}
                        {formatMoney(settleDualUsdValue, "CUP")} · Recibido:{" "}
                        {formatMoney(settleDualReceived, "CUP")}
                      </p>
                      <p
                        className={cn(
                          "font-medium",
                          settleDualCupRounded < 0 ||
                            Math.abs(settleDualDifference) > 0.01
                            ? "text-destructive"
                            : "text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {settleDualCupRounded < 0
                          ? "El monto en CUP no puede ser negativo."
                          : Math.abs(settleDualDifference) <= 0.01
                            ? "Cobro exacto"
                            : settleDualDifference > 0
                              ? `Faltan: ${formatMoney(settleDualDifference, "CUP")}`
                              : `Sobran: ${formatMoney(-settleDualDifference, "CUP")}`}
                      </p>
                    </div>
                  )}
                </div>
                <div className="rounded-2xl bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <CircleCheck className="size-3.5" />
                      Se cobra el total
                    </span>
                    <span className="font-bold tabular-nums">
                      {formatMoney(settleSale.total, settleSale.currency)}
                    </span>
                  </div>
                </div>
                {settleSale.notes && (
                  <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[0.68rem] text-amber-800 dark:text-amber-200">
                    <StickyNote className="mr-1 inline size-3.5" />
                    {settleSale.notes}
                  </p>
                )}
                <FormMessage error={message.error} />
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSettleSale(null)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={pending}>
                    {pending ? "Cobrando..." : "Confirmar cobro"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
