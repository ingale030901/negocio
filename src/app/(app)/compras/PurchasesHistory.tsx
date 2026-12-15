"use client";

import { useMemo, useState } from "react";
import { Receipt, ShoppingCart, Wallet } from "lucide-react";
import { deleteMovement } from "@/lib/actions";
import {
  buildDayOptions,
  dayKey,
  formatDateTime,
  formatMoney,
  groupByDay,
} from "@/lib/format";
import { formatQuantity } from "@/lib/units";
import { DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import {
  DayFilterControls,
  DayGroupHeader,
  RecordSearchInput,
} from "@/components/records-filters";
import { cn } from "@/lib/utils";

export type PurchaseItemRow = {
  id: string;
  productName: string;
  quantity: number;
  unit: string | null;
};

export type PurchaseRow = {
  id: string;
  date: string;
  currency: string;
  paymentMethod: string;
  notes: string | null;
  supplierName: string | null;
  warehouseName: string | null;
  employeeName: string | null;
  total: number;
  attachment: string | null;
  attachmentName: string | null;
  items: PurchaseItemRow[];
};

type PaymentTab = "all" | "CASH" | "TRANSFER";

export function PurchasesHistory({ purchases }: { purchases: PurchaseRow[] }) {
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [grouped, setGrouped] = useState(true);
  const [paymentTab, setPaymentTab] = useState<PaymentTab>("all");

  const days = useMemo(
    () => buildDayOptions(purchases.map((purchase) => purchase.date)),
    [purchases]
  );

  const tabs = useMemo(
    () => [
      {
        value: "all" as PaymentTab,
        label: "Todas",
        count: purchases.length,
      },
      {
        value: "CASH" as PaymentTab,
        label: "Efectivo",
        count: purchases.filter((item) => item.paymentMethod === "CASH").length,
      },
      {
        value: "TRANSFER" as PaymentTab,
        label: "Transferencia",
        count: purchases.filter((item) => item.paymentMethod === "TRANSFER")
          .length,
      },
    ],
    [purchases]
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return purchases.filter((purchase) => {
      if (paymentTab !== "all" && purchase.paymentMethod !== paymentTab) {
        return false;
      }
      if (day && dayKey(purchase.date) !== day) return false;
      if (!needle) return true;
      return (
        (purchase.supplierName ?? "").toLowerCase().includes(needle) ||
        (purchase.notes ?? "").toLowerCase().includes(needle) ||
        (purchase.warehouseName ?? "").toLowerCase().includes(needle) ||
        (purchase.employeeName ?? "").toLowerCase().includes(needle) ||
        purchase.items.some((item) =>
          item.productName.toLowerCase().includes(needle)
        )
      );
    });
  }, [purchases, search, day, paymentTab]);

  const groups = useMemo(
    () => groupByDay(filtered, (purchase) => purchase.date),
    [filtered]
  );

  const renderPurchase = (purchase: PurchaseRow) => (
    <div
      key={purchase.id}
      className="rounded-2xl bg-muted/30 p-3.5 transition-colors hover:bg-muted/45"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">
              {purchase.supplierName ?? "Compra directa"}
            </p>
            <ToneBadge
              tone={purchase.paymentMethod === "TRANSFER" ? "info" : "success"}
            >
              {purchase.paymentMethod === "TRANSFER"
                ? "Transferencia"
                : "Efectivo"}
            </ToneBadge>
            <ToneBadge tone="default">{purchase.currency}</ToneBadge>
          </div>
          <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
            {formatDateTime(purchase.date)}
            {purchase.warehouseName ? ` · ${purchase.warehouseName}` : ""}
            {purchase.employeeName ? ` · ${purchase.employeeName}` : ""}
            {purchase.notes ? ` · ${purchase.notes}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-heading text-base font-bold tabular-nums">
            {formatMoney(purchase.total, purchase.currency)}
          </span>
          <DeleteButton
            action={deleteMovement}
            id={purchase.id}
            iconOnly
            confirmText="¿Eliminar esta compra? El stock se revertirá."
          />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {purchase.items.map((item) => (
          <span
            key={item.id}
            className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-[0.65rem] font-medium text-muted-foreground shadow-[var(--shadow-soft-sm)]"
          >
            <Wallet className="size-3 text-primary/70" />
            {item.productName}
            <span className="font-semibold text-foreground">
              ×{formatQuantity(item.quantity)} {item.unit ?? "u"}
            </span>
          </span>
        ))}
      </div>
      {purchase.attachment && (
        <div className="mt-2.5 rounded-xl border border-border/60 bg-card/40 p-2">
          <div className="mb-1.5 flex items-center gap-2 text-[0.65rem] text-muted-foreground">
            <Receipt className="size-3" />
            Comprobante adjunto
          </div>
          <a
            href={purchase.attachment}
            target="_blank"
            rel="noopener noreferrer"
            className="block overflow-hidden rounded-lg border border-border/60"
          >
            <img
              src={purchase.attachment}
              alt={`Comprobante ${purchase.attachmentName ?? "entrada"}`}
              className="max-h-[140px] max-w-[220px] object-cover"
              loading="lazy"
            />
          </a>
          {purchase.attachmentName && (
            <p className="mt-1 truncate text-[0.62rem] text-muted-foreground">
              {purchase.attachmentName}
            </p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 border-b border-border/50 pb-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <RecordSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Buscar por proveedor, producto, almacén o nota..."
            ariaLabel="Buscar compras"
          />
          <DayFilterControls
            day={day}
            onDayChange={setDay}
            days={days}
            grouped={grouped}
            onGroupedChange={setGrouped}
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setPaymentTab(tab.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-all",
                paymentTab === tab.value
                  ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                  : "bg-muted/50 text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[0.58rem] leading-none tabular-nums",
                  paymentTab === tab.value
                    ? "bg-primary-foreground/20"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="size-5" />}
          title={
            purchases.length === 0 ? "Aún no hay compras" : "Sin resultados"
          }
          text={
            purchases.length === 0
              ? "Registra tu primera entrada de mercancía con el formulario."
              : "Prueba con otro término, día o forma de pago."
          }
        />
      ) : grouped ? (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.key} className="space-y-2">
              <DayGroupHeader
                heading={group.heading}
                count={group.items.length}
                unit="entrada"
              />
              <div className="space-y-2">
                {group.items.map((purchase) => renderPurchase(purchase))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((purchase) => renderPurchase(purchase))}
        </div>
      )}
    </div>
  );
}
