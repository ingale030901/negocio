"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Banknote,
  Check,
  ChevronDown,
  CircleDot,
  Coins,
  CreditCard,
  HandCoins,
  History,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  StickyNote,
  Store,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { createSale } from "@/lib/actions";
import { formatMoney } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, type Currency, type PaymentMethod } from "@/lib/types";
import { Button } from "@/components/ui/button";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage } from "@/components/forms";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";

type POSProduct = {
  id: string;
  name: string;
  sku: string | null;
  unit: string | null;
  type: string;
  quantity: number;
  producible: number;
  minStock: number;
  costPrice: number;
  salePrice: number;
  currency: string;
  category: string | null;
};

type POSCustomer = {
  id: string;
  name: string;
  phone: string | null;
  balance: Record<Currency, number>;
};

type POSEmployee = { id: string; name: string; position: string | null };

type CartItem = {
  productId: string;
  name: string;
  unit: string | null;
  unitPrice: number;
  quantity: number;
  stock: number; // unidades disponibles totales (IPV + elaborables)
  ipvStock: number;
  producible: number;
  type: string;
};

type SuccessState = {
  total: number;
  currency: Currency;
  method: PaymentMethod;
  customerName: string | null;
  change: number;
  due: number;
  open: boolean;
  detail?: string;
};

const paymentOptions: {
  value: PaymentMethod;
  label: string;
  icon: typeof Banknote;
}[] = [
  { value: "CASH", label: "Efectivo", icon: Banknote },
  { value: "TRANSFER", label: "Transfer.", icon: CreditCard },
  { value: "CREDIT", label: "Fiado", icon: HandCoins },
  { value: "MIXED", label: "Mixto", icon: ArrowLeftRight },
  { value: "DUAL", label: "Doble moneda", icon: Coins },
];

export function POSClient({
  products,
  customers,
  employees,
  cashOpen,
  today,
  usdToCupRate,
}: {
  products: POSProduct[];
  customers: POSCustomer[];
  employees: POSEmployee[];
  cashOpen: boolean;
  today: string;
  usdToCupRate: number;
}) {
  const router = useRouter();
  const initialCurrency: Currency = products.some(
    (product) => product.currency === "CUP"
  )
    ? "CUP"
    : products.some((product) => product.currency === "USD")
      ? "USD"
      : "CUP";

  const [currency, setCurrency] = useState<Currency>(initialCurrency);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [customerId, setCustomerId] = useState("none");
  const [employeeId, setEmployeeId] = useState("none");
  const [openOrder, setOpenOrder] = useState(false);
  const [received, setReceived] = useState("");
  const [downpayment, setDownpayment] = useState("");
  const [mixedTransferPercent, setMixedTransferPercent] = useState("50");
  const [dualUsd, setDualUsd] = useState("");
  const [dualCup, setDualCup] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(today);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [success, setSuccess] = useState<SuccessState | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const cartWrapRef = useRef<HTMLDivElement | null>(null);
  const [cartMaxHeight, setCartMaxHeight] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    function updateCartHeight() {
      const element = cartWrapRef.current;
      if (!element || window.innerWidth < 1024) {
        setCartMaxHeight(null);
        return;
      }
      const top = Math.max(96, element.getBoundingClientRect().top);
      setCartMaxHeight(
        Math.max(360, Math.round(window.innerHeight - top - 16))
      );
    }
    updateCartHeight();
    window.addEventListener("resize", updateCartHeight);
    window.addEventListener("scroll", updateCartHeight, { passive: true });
    return () => {
      window.removeEventListener("resize", updateCartHeight);
      window.removeEventListener("scroll", updateCartHeight);
    };
  }, []);

  const currencyProducts = useMemo(
    () => products.filter((product) => product.currency === currency),
    [products, currency]
  );

  const categories = useMemo(
    () =>
      [...new Set(currencyProducts.map((product) => product.category).filter(Boolean))] as string[],
    [currencyProducts]
  );

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return currencyProducts.filter((product) => {
      if (category !== "all" && product.category !== category) return false;
      if (!needle) return true;
      return (
        product.name.toLowerCase().includes(needle) ||
        (product.sku ?? "").toLowerCase().includes(needle) ||
        (product.category ?? "").toLowerCase().includes(needle)
      );
    });
  }, [currencyProducts, search, category]);

  const total = cart.reduce(
    (acc, item) => acc + item.unitPrice * item.quantity,
    0
  );
  const itemCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const selectedCustomer =
    customers.find((customer) => customer.id === customerId) ?? null;
  const receivedNumber = received === "" ? total : Number(received);
  const change = receivedNumber - total;
  const downpaymentNumber = downpayment === "" ? 0 : Number(downpayment);
  const due = total - downpaymentNumber;
  const mixedTransferPct = Math.min(
    100,
    Math.max(0, mixedTransferPercent === "" ? 0 : Number(mixedTransferPercent) || 0)
  );
  const mixedCashPct = Math.round((100 - mixedTransferPct) * 100) / 100;
  const mixedCashAmount = Math.round((total * mixedCashPct) / 100 * 100) / 100;
  const mixedTransferAmount = Math.round((total - mixedCashAmount) * 100) / 100;
  const dualUsdNumber = Math.max(0, Number(dualUsd) || 0);
  const dualUsdRounded = Math.round(dualUsdNumber * 100) / 100;
  const dualCupParsed =
    dualCup === "" ? null : Math.round((Number(dualCup) || 0) * 100) / 100;
  const dualUsdValue =
    Math.round(dualUsdRounded * usdToCupRate * 100) / 100;
  const dualCupRounded =
    dualCupParsed === null
      ? Math.round(Math.max(0, total - dualUsdValue) * 100) / 100
      : dualCupParsed;
  const dualReceived =
    Math.round((dualUsdValue + dualCupRounded) * 100) / 100;
  const dualDifference = Math.round((total - dualReceived) * 100) / 100;

  function switchCurrency(next: Currency) {
    if (cart.length > 0) return;
    setCurrency(next);
    setCategory("all");
    setSuccess(null);
    setMessage({});
  }

  function addToCart(product: POSProduct) {
    const available = product.quantity + product.producible;
    if (available <= 0) return;
    setSuccess(null);
    setMessage({});
    setCart((previous) => {
      const existing = previous.find((item) => item.productId === product.id);
      if (existing) {
        if (existing.quantity >= available) return previous;
        return previous.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...previous,
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          unitPrice: Number(product.salePrice),
          quantity: 1,
          stock: available,
          ipvStock: product.quantity,
          producible: product.producible,
          type: product.type,
        },
      ];
    });
  }

  function updateQuantity(productId: string, quantity: number) {
    setCart((previous) =>
      previous.map((item) =>
        item.productId === productId
          ? {
              ...item,
              quantity: Math.min(Math.max(1, quantity), item.stock),
            }
          : item
      )
    );
  }

  function removeItem(productId: string) {
    setCart((previous) =>
      previous.filter((item) => item.productId !== productId)
    );
  }

  function clearCart() {
    setCart([]);
    setReceived("");
    setDownpayment("");
    setMixedTransferPercent("50");
    setDualUsd("");
    setDualCup("");
    setNotes("");
    setMessage({});
  }

  function resetSale() {
    clearCart();
    setSuccess(null);
    setCustomerId("none");
    setEmployeeId("none");
    setOpenOrder(false);
    setPaymentMethod("CASH");
    setCartOpen(false);
    setDate(today);
  }

  function submit() {
    if (cart.length === 0) {
      setMessage({ error: "Agrega al menos un producto al carrito." });
      return;
    }
    if ((paymentMethod === "CREDIT" || openOrder) && customerId === "none") {
      setMessage({
        error: openOrder
          ? "Selecciona el cliente para dejar la orden abierta."
          : "Selecciona el cliente para dejar la venta fiada.",
      });
      return;
    }
    if (
      !openOrder &&
      paymentMethod === "CASH" &&
      received !== "" &&
      change < -0.001
    ) {
      setMessage({ error: "El efectivo recibido no cubre el total." });
      return;
    }
    if (
      (paymentMethod === "CREDIT" || openOrder) &&
      downpaymentNumber > total + 0.001
    ) {
      setMessage({ error: "El adelanto no puede superar el total." });
      return;
    }
    if (paymentMethod === "MIXED" && !openOrder) {
      if (
        !Number.isFinite(Number(mixedTransferPercent)) ||
        Number(mixedTransferPercent) < 0 ||
        Number(mixedTransferPercent) > 100
      ) {
        setMessage({
          error: "El porcentaje de transferencia debe estar entre 0 y 100.",
        });
        return;
      }
    }
    if (paymentMethod === "DUAL" && !openOrder) {
      if (currency !== "CUP") {
        setMessage({
          error: "El pago doble moneda solo está disponible en ventas en CUP.",
        });
        return;
      }
      if (!(dualUsdRounded > 0)) {
        setMessage({
          error: "Indica cuántos USD entrega el cliente en el pago doble moneda.",
        });
        return;
      }
      if (dualCupRounded < 0) {
        setMessage({
          error: "El monto recibido en CUP no puede ser negativo.",
        });
        return;
      }
      if (Math.abs(dualDifference) > 0.01) {
        setMessage({
          error:
            dualDifference > 0
              ? `El pago doble moneda no cubre el total: faltan ${formatMoney(dualDifference, "CUP")}.`
              : `El pago doble moneda supera el total: sobran ${formatMoney(-dualDifference, "CUP")}.`,
        });
        return;
      }
    }

    const effectiveMethod: PaymentMethod = openOrder ? "CREDIT" : paymentMethod;
    const formData = new FormData();
    formData.set("currency", currency);
    formData.set("paymentMethod", effectiveMethod);
    formData.set("status", openOrder ? "OPEN" : "COMPLETED");
    formData.set("customerId", customerId === "none" ? "" : customerId);
    formData.set("employeeId", employeeId === "none" ? "" : employeeId);
    formData.set(
      "paidAmount",
      effectiveMethod === "CREDIT" ? String(downpaymentNumber) : String(total)
    );
    if (effectiveMethod === "MIXED") {
      formData.set("mixedTransferPercent", String(mixedTransferPct));
      formData.set("mixedCashPercent", String(mixedCashPct));
    }
    if (effectiveMethod === "DUAL") {
      formData.set("dualUsdAmount", String(dualUsdRounded));
      formData.set("dualCupAmount", String(dualCupRounded));
      formData.set("exchangeRate", String(usdToCupRate));
    }
    formData.set("date", date);
    formData.set("notes", notes);
    for (const item of cart) {
      formData.append("productId", item.productId);
      formData.append("quantity", String(item.quantity));
      formData.append("unitPrice", String(item.unitPrice));
    }

    const saleCurrency = currency;
    const saleMethod = effectiveMethod;
    const saleTotal = total;
    const saleChange =
      !openOrder && paymentMethod === "CASH" ? Math.max(0, change) : 0;
    const saleDue =
      effectiveMethod === "CREDIT" ? Math.max(0, due) : 0;
    const customerName =
      customerId === "none" ? null : (selectedCustomer?.name ?? null);
    const saleDetail =
      effectiveMethod === "MIXED"
        ? `${mixedCashPct}% efectivo · ${mixedTransferPct}% transferencia`
        : effectiveMethod === "DUAL"
          ? `${dualUsdRounded} USD × ${usdToCupRate} + ${formatMoney(dualCupRounded, "CUP")}`
          : undefined;

    startTransition(async () => {
      const result = await createSale(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setSuccess({
        total: saleTotal,
        currency: saleCurrency,
        method: saleMethod,
        customerName,
        change: saleChange,
        due: saleDue,
        open: openOrder,
        detail: saleDetail,
      });
      setCart([]);
      setReceived("");
      setDownpayment("");
      setMixedTransferPercent("50");
      setDualUsd("");
      setDualCup("");
      setNotes("");
      setMessage({});
      router.refresh();
    });
  }

  const cartPanel = (
    <div
      className="flex max-h-[calc(100dvh-7rem)] flex-col overflow-y-auto rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-lg)]"
      style={
        cartMaxHeight ? { maxHeight: `${cartMaxHeight}px` } : undefined
      }
    >
      {success ? (
        <div className="flex flex-col items-center px-2 py-6 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600">
            <Check className="size-8" />
          </span>
          <p className="mt-4 font-heading text-xl font-bold">
            {success.open ? "Orden abierta" : "Venta registrada"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {success.customerName ?? "Cliente de mostrador"} ·{" "}
            {success.open
              ? "Por cobrar en el historial"
              : PAYMENT_METHOD_LABELS[success.method]}
          </p>
          {success.detail && (
            <p className="mt-0.5 text-[0.68rem] text-muted-foreground">
              {success.detail}
            </p>
          )}
          <p className="mt-5 font-heading text-3xl font-bold tracking-tight tabular-nums">
            {formatMoney(success.total, success.currency)}
          </p>
          {success.change > 0 && (
            <div className="mt-4 w-full rounded-2xl bg-amber-500/10 px-4 py-3">
              <p className="text-[0.65rem] font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-300">
                Cambio a devolver
              </p>
              <p className="font-heading text-lg font-bold text-amber-700 tabular-nums dark:text-amber-300">
                {formatMoney(success.change, success.currency)}
              </p>
            </div>
          )}
          {success.due > 0 && (
            <div className="mt-4 w-full rounded-2xl bg-destructive/8 px-4 py-3">
              <p className="text-[0.65rem] font-semibold tracking-wide text-destructive uppercase">
                {success.open ? "Queda por cobrar" : "Quedó fiado"}
              </p>
              <p className="font-heading text-lg font-bold text-destructive tabular-nums">
                {formatMoney(success.due, success.currency)}
              </p>
            </div>
          )}
          <Button onClick={resetSale} className="mt-6 w-full" size="lg">
            <Plus />
            Nueva venta
          </Button>
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="mt-1 text-muted-foreground"
          >
            <a href="/ventas">
              <History />
              Ver historial
            </a>
          </Button>
        </div>
      ) : (
        <>
          <div className="flex shrink-0 items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 font-heading text-lg font-bold tracking-tight">
                Carrito
                {notes.trim() && (
                  <StickyNote
                    className="size-4 text-amber-500"
                    aria-label="La venta tiene nota"
                  />
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {cart.length === 0
                  ? "Toca un producto para comenzar"
                  : `${itemCount} artículo${itemCount === 1 ? "" : "s"} · ${formatMoney(total, currency)}`}
              </p>
            </div>
            {cart.length > 0 && (
              <Button
                variant="ghost"
                size="xs"
                onClick={clearCart}
                className="text-muted-foreground"
              >
                <Trash2 />
                Vaciar
              </Button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-2xl bg-muted/35 px-4 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-card text-muted-foreground/50 shadow-[var(--shadow-soft-sm)]">
                <ShoppingBag className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold">Carrito vacío</p>
              <p className="mt-1 max-w-[220px] text-xs text-muted-foreground">
                Selecciona productos del catálogo para armar la venta.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-4 min-h-[5rem] flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1">
                {cart.map((item) => (
                  <div
                    key={item.productId}
                    className="rounded-2xl bg-muted/35 p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{item.name}</p>
                        <p className="text-[0.62rem] text-muted-foreground">
                          {formatMoney(item.unitPrice, currency)} c/u ·{" "}
                          {item.ipvStock} IPV{item.producible > 0 ? ` + ${item.producible} elab.` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId)}
                        className="flex size-6 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`Quitar ${item.name}`}
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(item.productId, item.quantity - 1)
                          }
                          disabled={item.quantity <= 1}
                          className="flex size-7 items-center justify-center rounded-lg bg-card text-muted-foreground shadow-[var(--shadow-soft-sm)] transition-colors hover:text-foreground disabled:opacity-40"
                          aria-label="Quitar una unidad"
                        >
                          <Minus className="size-3" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(item.productId, item.quantity + 1)
                          }
                          disabled={item.quantity >= item.stock}
                          className="flex size-7 items-center justify-center rounded-lg bg-card text-muted-foreground shadow-[var(--shadow-soft-sm)] transition-colors hover:text-foreground disabled:opacity-40"
                          aria-label="Agregar una unidad"
                        >
                          <Plus className="size-3" />
                        </button>
                      </div>
                      <p className="text-xs font-semibold tabular-nums">
                        {formatMoney(item.unitPrice * item.quantity, currency)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="shrink-0">
              <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
                <span className="text-xs font-medium text-muted-foreground">
                  Total a cobrar
                </span>
                <span className="font-heading text-xl font-bold tabular-nums">
                  {formatMoney(total, currency)}
                </span>
              </div>

              <div className="mt-4">
                <p className="mb-2 text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  Método de pago
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {paymentOptions.map((option) => {
                    const Icon = option.icon;
                    const active =
                      !openOrder && paymentMethod === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          setOpenOrder(false);
                          setPaymentMethod(option.value);
                          setMessage({});
                        }}
                        className={cn(
                          "flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[0.65rem] font-semibold transition-all",
                          active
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
                <button
                  type="button"
                  onClick={() => {
                    setOpenOrder((previous) => {
                      const next = !previous;
                      if (next) setPaymentMethod("CREDIT");
                      return next;
                    });
                    setMessage({});
                  }}
                  className={cn(
                    "mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-[0.68rem] font-semibold transition-all",
                    openOrder
                      ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                      : "bg-muted/35 text-muted-foreground hover:bg-muted/60"
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <CircleDot className="size-4" />
                    Dejar la orden abierta
                  </span>
                  <span className="text-[0.6rem] font-medium">
                    {openOrder ? "Por cobrar" : "Se cobra después"}
                  </span>
                </button>
              </div>

              <div className="mt-3 space-y-2">
                <div className="space-y-1">
                  <Label className="text-[0.68rem] text-muted-foreground">
                    Cliente {paymentMethod === "CREDIT" || openOrder ? "*" : "(opcional)"}
                  </Label>
                  <Select value={customerId} onValueChange={setCustomerId}>
                    <SelectTrigger className="w-full" aria-label="Cliente">
                      <SelectValue placeholder="Cliente de mostrador" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        <UserRound className="size-4" />
                        Cliente de mostrador
                      </SelectItem>
                      {customers.map((customer) => (
                        <SelectItem key={customer.id} value={customer.id}>
                          {customer.name}
                          {customer.balance.CUP > 0
                            ? ` · debe ${customer.balance.CUP.toFixed(0)} CUP`
                            : customer.balance.USD > 0
                              ? ` · debe ${customer.balance.USD.toFixed(2)} USD`
                              : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedCustomer &&
                    (selectedCustomer.balance.CUP > 0 ||
                      selectedCustomer.balance.USD > 0) && (
                      <p className="text-[0.62rem] text-amber-700 dark:text-amber-300">
                        Deuda actual: {formatMoney(selectedCustomer.balance.CUP, "CUP")}
                        {selectedCustomer.balance.USD > 0
                          ? ` · ${formatMoney(selectedCustomer.balance.USD, "USD")}`
                          : ""}
                      </p>
                    )}
                </div>

                {!openOrder && paymentMethod === "CASH" && (
                  <div className="space-y-1">
                    <Label
                      htmlFor="received"
                      className="text-[0.68rem] text-muted-foreground"
                    >
                      Efectivo recibido
                    </Label>
                    <Input
                      id="received"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={received}
                      onChange={(event) => setReceived(event.target.value)}
                      placeholder={total.toFixed(2)}
                      className="h-9"
                    />
                    {received !== "" && (
                      <p
                        className={cn(
                          "text-[0.68rem] font-medium",
                          change >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-destructive"
                        )}
                      >
                        {change >= 0
                          ? `Cambio: ${formatMoney(change, currency)}`
                          : `Falta: ${formatMoney(Math.abs(change), currency)}`}
                      </p>
                    )}
                  </div>
                )}

                {(paymentMethod === "CREDIT" || openOrder) && (
                  <div className="space-y-1">
                    <Label
                      htmlFor="downpayment"
                      className="text-[0.68rem] text-muted-foreground"
                    >
                      Adelanto (opcional)
                    </Label>
                    <Input
                      id="downpayment"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={downpayment}
                      onChange={(event) => setDownpayment(event.target.value)}
                      placeholder="0.00"
                      className="h-9"
                    />
                    <p className="text-[0.68rem] text-muted-foreground">
                      Queda fiado:{" "}
                      <span className="font-semibold text-foreground">
                        {formatMoney(Math.max(0, due), currency)}
                      </span>
                    </p>
                  </div>
                )}

                {!openOrder && paymentMethod === "MIXED" && (
                  <div className="space-y-2 rounded-xl bg-muted/35 p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label
                          htmlFor="mixed-transfer"
                          className="text-[0.68rem] text-muted-foreground"
                        >
                          % Transferencia
                        </Label>
                        <Input
                          id="mixed-transfer"
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          max="100"
                          value={mixedTransferPercent}
                          onChange={(event) =>
                            setMixedTransferPercent(event.target.value)
                          }
                          className="h-9"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[0.68rem] text-muted-foreground">
                          % Efectivo
                        </Label>
                        <Input
                          type="number"
                          value={mixedCashPct}
                          readOnly
                          tabIndex={-1}
                          className="h-9 bg-muted/50 text-muted-foreground"
                        />
                      </div>
                    </div>
                    <div className="space-y-0.5 text-[0.68rem]">
                      <p className="flex justify-between gap-2">
                        <span className="text-muted-foreground">
                          Transferencia ({mixedTransferPct}%)
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatMoney(mixedTransferAmount, currency)}
                        </span>
                      </p>
                      <p className="flex justify-between gap-2">
                        <span className="text-muted-foreground">
                          Efectivo ({mixedCashPct}%)
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatMoney(mixedCashAmount, currency)}
                        </span>
                      </p>
                    </div>
                  </div>
                )}

                {!openOrder && paymentMethod === "DUAL" && (
                  <div className="space-y-2 rounded-xl bg-muted/35 p-3">
                    {currency !== "CUP" ? (
                      <p className="text-[0.68rem] text-amber-700 dark:text-amber-300">
                        El pago doble moneda solo está disponible para ventas en
                        CUP.
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label
                              htmlFor="dual-usd"
                              className="text-[0.68rem] text-muted-foreground"
                            >
                              USD recibidos
                            </Label>
                            <Input
                              id="dual-usd"
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              min="0"
                              value={dualUsd}
                              onChange={(event) =>
                                setDualUsd(event.target.value)
                              }
                              placeholder="0.00"
                              className="h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label
                              htmlFor="dual-cup"
                              className="text-[0.68rem] text-muted-foreground"
                            >
                              CUP recibidos
                            </Label>
                            <Input
                              id="dual-cup"
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              min="0"
                              value={dualCup}
                              onChange={(event) =>
                                setDualCup(event.target.value)
                              }
                              placeholder={Math.max(0, total - dualUsdValue).toFixed(2)}
                              className="h-9"
                            />
                          </div>
                        </div>
                        <div className="space-y-0.5 text-[0.68rem]">
                          <p className="flex justify-between gap-2">
                            <span className="text-muted-foreground">
                              Equivalente en CUP (tasa {usdToCupRate})
                            </span>
                            <span className="font-semibold tabular-nums">
                              {formatMoney(dualUsdValue, "CUP")}
                            </span>
                          </p>
                          <p className="flex justify-between gap-2">
                            <span className="text-muted-foreground">
                              Total recibido
                            </span>
                            <span className="font-semibold tabular-nums">
                              {formatMoney(dualReceived, "CUP")}
                            </span>
                          </p>
                          <p
                            className={cn(
                              "font-medium",
                              dualCupRounded < 0 ||
                                Math.abs(dualDifference) > 0.01
                                ? "text-destructive"
                                : "text-emerald-600 dark:text-emerald-400"
                            )}
                          >
                            {dualCupRounded < 0
                              ? "El monto en CUP no puede ser negativo."
                              : Math.abs(dualDifference) <= 0.01
                                ? "Cobro exacto"
                                : dualDifference > 0
                                  ? `Faltan: ${formatMoney(dualDifference, "CUP")}`
                                  : `Sobran: ${formatMoney(-dualDifference, "CUP")}`}
                          </p>
                        </div>
                        <p className="text-[0.6rem] text-muted-foreground">
                          Se guarda por separado lo recaudado en USD y lo
                          recaudado en CUP.
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>

              <details className="mt-3 rounded-xl bg-muted/35 px-3 py-2">
                <summary className="flex cursor-pointer list-none items-center justify-between text-[0.68rem] font-medium text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    Fecha, vendedor y nota
                    {notes.trim() && (
                      <StickyNote className="size-3.5 text-amber-500" />
                    )}
                  </span>
                  <ChevronDown className="size-3.5" />
                </summary>
                <div className="mt-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                      aria-label="Fecha de la venta"
                      className="h-9"
                    />
                    <Select value={employeeId} onValueChange={setEmployeeId}>
                      <SelectTrigger className="h-9" aria-label="Vendedor">
                        <SelectValue placeholder="Vendedor" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sin vendedor</SelectItem>
                        {employees.map((employee) => (
                          <SelectItem key={employee.id} value={employee.id}>
                            {employee.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Nota visible en el historial"
                    aria-label="Nota de la venta"
                    className="h-9"
                  />
                </div>
              </details>

              <FormMessage error={message.error} success={message.success} />

              <Button
                onClick={submit}
                disabled={
                  pending ||
                  (!openOrder &&
                    paymentMethod === "CASH" &&
                    received !== "" &&
                    change < -0.001)
                }
                size="lg"
                className="mt-4 w-full"
              >
                {pending ? (
                  "Registrando..."
                ) : (
                  <>
                    {openOrder ? <CircleDot /> : <Check />}
                    {openOrder
                      ? "Dejar orden abierta"
                      : `Cobrar ${formatMoney(total, currency)}`}
                  </>
                )}
              </Button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );

  return (
    <div>
      {!cashOpen && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-500/10 px-4 py-3 text-sm">
          <p className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
            <Store className="size-4" />
            La caja está cerrada. Puedes vender, pero para controlar el efectivo abre la caja.
          </p>
          <Button asChild size="sm" variant="outline">
            <a href="/caja">Abrir caja</a>
          </Button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="soft-inset flex rounded-xl p-1">
              {(["CUP", "USD"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => switchCurrency(option)}
                  disabled={cart.length > 0 && currency !== option}
                  title={
                    cart.length > 0 && currency !== option
                      ? "Vacía el carrito para cambiar de moneda"
                      : undefined
                  }
                  className={cn(
                    "rounded-[0.65rem] px-3 py-1.5 text-xs font-bold transition-all",
                    currency === option
                      ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                      : "text-muted-foreground hover:text-foreground disabled:opacity-40"
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
            <div className="relative min-w-[210px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar producto, SKU o categoría..."
                className="bg-card pl-10 shadow-[var(--shadow-soft-sm)]"
                aria-label="Buscar productos"
              />
            </div>
            <ToneBadge tone="info" className="h-8 px-3">
              {filteredProducts.length} productos
            </ToneBadge>
          </div>

          <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {[{ name: "all", label: "Todos" }, ...categories.map((name) => ({ name, label: name }))].map(
              (option) => (
                <button
                  key={option.name}
                  type="button"
                  onClick={() => setCategory(option.name)}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1.5 text-[0.7rem] font-semibold transition-all",
                    category === option.name
                      ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                      : "bg-card text-muted-foreground shadow-[var(--shadow-soft-sm)] hover:text-foreground"
                  )}
                >
                  {option.label}
                </button>
              )
            )}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-3xl border border-dashed border-border/80 bg-card/40 px-6 py-16 text-center">
              <Search className="size-6 text-muted-foreground/50" />
              <p className="mt-3 text-sm font-semibold">Sin productos en {currency}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Prueba con otra búsqueda u otra categoría.
              </p>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-4">
              {filteredProducts.map((product) => {
                const inCart = cart.find((item) => item.productId === product.id);
                const available = product.quantity + product.producible;
                const soldOut = available <= 0;
                const atLimit = inCart ? inCart.quantity >= available : false;
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addToCart(product)}
                    disabled={soldOut || atLimit}
                    className={cn(
                      "group flex min-h-[148px] flex-col rounded-2xl bg-card p-3 text-left shadow-[var(--shadow-soft-sm)] transition-all duration-200",
                      "hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-55"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-[0.62rem] font-medium text-muted-foreground">
                        {product.category ?? "Sin categoría"}
                      </span>
                      <ToneBadge
                        tone={
                          soldOut
                            ? "danger"
                            : product.quantity <= product.minStock
                              ? "warning"
                              : "success"
                        }
                        className="shrink-0"
                      >
                        {product.type === "ELABORATED"
                          ? `${product.quantity} IPV + ${product.producible} elaborables`
                          : `${product.quantity} ${product.unit ?? "uds"}`}
                      </ToneBadge>
                    </div>
                    <p className="mt-2 line-clamp-2 text-sm leading-snug font-semibold">
                      {product.name}
                    </p>
                    <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                      <div>
                        <p className="font-heading text-[0.95rem] font-bold tabular-nums">
                          {formatMoney(product.salePrice, currency)}
                        </p>
                        {inCart && (
                          <p className="text-[0.6rem] font-medium text-primary">
                            {inCart.quantity} en el carrito
                          </p>
                        )}
                      </div>
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-xl transition-all",
                          atLimit
                            ? "bg-muted text-muted-foreground"
                            : "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground"
                        )}
                      >
                        {atLimit ? <Check className="size-4" /> : <Plus className="size-4" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <aside className="hidden lg:block">
          <div ref={cartWrapRef} className="sticky top-24">
            {cartPanel}
          </div>
        </aside>
      </div>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(5.6rem+env(safe-area-inset-bottom))] z-30 px-4 md:bottom-5 lg:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="mx-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl bg-[linear-gradient(135deg,var(--primary),color-mix(in_oklch,var(--chart-1)_60%,var(--primary)))] px-4 py-3 text-primary-foreground shadow-[var(--shadow-soft-lg)]"
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className="relative">
                <ShoppingCart className="size-5" />
                <span className="absolute -top-1.5 -right-2 flex size-4 items-center justify-center rounded-full bg-amber-300 text-[0.55rem] font-bold text-amber-950">
                  {itemCount}
                </span>
              </span>
              Ver carrito
            </span>
            <span className="flex items-center gap-1 text-sm font-bold tabular-nums">
              {formatMoney(total, currency)}
              <ChevronDown className="size-4 rotate-180" />
            </span>
          </button>
        </div>
      )}

      <Dialog open={cartOpen} onOpenChange={setCartOpen}>
        <DialogContent className="max-h-[88dvh] overflow-y-auto p-0 sm:max-w-md [&>[data-slot=dialog-close]]:top-4">
          <DialogHeader className="sr-only">
            <DialogTitle>Carrito de venta</DialogTitle>
            <DialogDescription>
              Revisa los productos y cobra la venta.
            </DialogDescription>
          </DialogHeader>
          {cartPanel}
        </DialogContent>
      </Dialog>

      <div className="mt-5 flex items-center justify-center gap-1.5 text-[0.65rem] text-muted-foreground lg:hidden">
        <Sparkles className="size-3" />
        Stock IPV + unidades que se pueden elaborar con los insumos disponibles
      </div>
    </div>
  );
}
