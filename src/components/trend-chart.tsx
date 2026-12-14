"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { Currency } from "@/lib/types";

export type TrendPoint = {
  label: string;
  fullLabel: string;
  revenue: number;
  net: number;
  expenses: number;
};

export type TrendData = Record<Currency, TrendPoint[]>;

const TrendChartClient = dynamic(
  () =>
    import("@/components/trend-chart-client").then(
      (mod) => mod.TrendChartClient
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3">
        <Skeleton className="h-8 w-44 rounded-xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    ),
  }
);

export function TrendChart({
  data,
  compact = false,
}: {
  data: TrendData;
  compact?: boolean;
}) {
  return <TrendChartClient data={data} compact={compact} />;
}
