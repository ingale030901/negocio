import { Building2, ChefHat, Store } from "lucide-react";
import { ToneBadge } from "@/components/tone-badge";
import { WAREHOUSE_TYPE_LABELS } from "@/lib/types";
import { cn } from "@/lib/utils";

export type WarehouseBadgeTone = "info" | "warning" | "success";

export function warehouseTypeTone(type: string): WarehouseBadgeTone {
  if (type === "STORE") return "warning";
  if (type === "PRODUCTION") return "success";
  return "info";
}

export function warehouseTypeIconClass(type: string) {
  if (type === "STORE") {
    return "bg-amber-500/12 text-amber-600 dark:text-amber-300";
  }
  if (type === "PRODUCTION") {
    return "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300";
  }
  return "bg-primary/10 text-primary";
}

export function WarehouseTypeIcon({
  type,
  className,
}: {
  type: string;
  className?: string;
}) {
  const Icon =
    type === "STORE" ? Store : type === "PRODUCTION" ? ChefHat : Building2;
  return <Icon className={className} />;
}

export function WarehouseTypeBadge({
  type,
  className,
}: {
  type: string;
  className?: string;
}) {
  return (
    <ToneBadge tone={warehouseTypeTone(type)} className={cn(className)}>
      {WAREHOUSE_TYPE_LABELS[type] ?? type}
    </ToneBadge>
  );
}
