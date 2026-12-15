"use client";

import { useMemo, useState } from "react";
import { ShieldAlert, TriangleAlert } from "lucide-react";
import { deleteMovement } from "@/lib/actions";
import {
  buildDayOptions,
  dayKey,
  formatDateTime,
  formatMoney,
  groupByDay,
} from "@/lib/format";
import { formatQuantity } from "@/lib/units";
import { reasonOf } from "@/lib/losses";
import { DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import {
  DayFilterControls,
  DayGroupHeader,
  RecordSearchInput,
} from "@/components/records-filters";
import { cn } from "@/lib/utils";

export type LossRow = {
  id: string;
  date: string;
  currency: string;
  notes: string | null;
  reason: string;
  warehouseName: string | null;
  employeeName: string | null;
  total: number;
  items: {
    id: string;
    productName: string;
    quantity: number;
    unit: string | null;
  }[];
};

export function LossesHistory({ losses }: { losses: LossRow[] }) {
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [grouped, setGrouped] = useState(true);
  const [reasonFilter, setReasonFilter] = useState("all");

  const days = useMemo(
    () => buildDayOptions(losses.map((loss) => loss.date)),
    [losses]
  );

  const reasonTabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const loss of losses) {
      counts.set(loss.reason, (counts.get(loss.reason) ?? 0) + 1);
    }
    const tabs = [
      { value: "all", label: "Todas", count: losses.length },
      ...Array.from(counts.entries()).map(([reason, count]) => ({
        value: reason,
        label: reason,
        count,
      })),
    ];
    return tabs;
  }, [losses]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return losses.filter((loss) => {
      if (reasonFilter !== "all" && loss.reason !== reasonFilter) return false;
      if (day && dayKey(loss.date) !== day) return false;
      if (!needle) return true;
      return (
        loss.reason.toLowerCase().includes(needle) ||
        (loss.notes ?? "").toLowerCase().includes(needle) ||
        (loss.warehouseName ?? "").toLowerCase().includes(needle) ||
        (loss.employeeName ?? "").toLowerCase().includes(needle) ||
        loss.items.some((item) =>
          item.productName.toLowerCase().includes(needle)
        )
      );
    });
  }, [losses, search, day, reasonFilter]);

  const groups = useMemo(
    () => groupByDay(filtered, (loss) => loss.date),
    [filtered]
  );

  const renderLoss = (loss: LossRow) => (
    <div
      key={loss.id}
      className="rounded-2xl bg-muted/30 p-3.5 transition-colors hover:bg-muted/45"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">{loss.reason}</p>
            <ToneBadge tone="danger">{loss.currency}</ToneBadge>
          </div>
          <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
            {formatDateTime(loss.date)}
            {loss.warehouseName ? ` · ${loss.warehouseName}` : ""}
            {loss.employeeName ? ` · ${loss.employeeName}` : ""}
            {loss.notes?.includes(" · ")
              ? ` · ${loss.notes.split(" · ").slice(1).join(" · ")}`
              : loss.notes && loss.notes !== loss.reason
                ? ` · ${loss.notes}`
                : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-heading text-base font-bold text-destructive tabular-nums">
            −{formatMoney(loss.total, loss.currency)}
          </span>
          <DeleteButton
            action={deleteMovement}
            id={loss.id}
            iconOnly
            confirmText="¿Eliminar este registro? El stock se revertirá."
          />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {loss.items.map((item) => (
          <span
            key={item.id}
            className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-[0.65rem] font-medium text-muted-foreground shadow-[var(--shadow-soft-sm)]"
          >
            {item.productName}
            <span className="font-semibold text-foreground">
              ×{formatQuantity(item.quantity)} {item.unit ?? "u"}
            </span>
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 border-b border-border/50 pb-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <RecordSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Buscar por producto, motivo, almacén o nota..."
            ariaLabel="Buscar pérdidas"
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
          {reasonTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setReasonFilter(tab.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-all",
                reasonFilter === tab.value
                  ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                  : "bg-muted/50 text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[0.58rem] leading-none tabular-nums",
                  reasonFilter === tab.value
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
          icon={<ShieldAlert className="size-5" />}
          title={
            losses.length === 0
              ? "Sin pérdidas registradas"
              : "Sin resultados"
          }
          text={
            losses.length === 0
              ? "No has dado de baja mercancía. ¡Buen control!"
              : "Prueba con otro término, día o motivo."
          }
        />
      ) : grouped ? (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.key} className="space-y-2">
              <DayGroupHeader
                heading={group.heading}
                count={group.items.length}
                unit="registro"
              />
              <div className="space-y-2">
                {group.items.map((loss) => renderLoss(loss))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((loss) => renderLoss(loss))}
        </div>
      )}
    </div>
  );
}
