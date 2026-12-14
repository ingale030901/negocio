"use client";

import { useId, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatMoney } from "@/lib/format";
import type { Currency } from "@/lib/types";
import type { TrendData } from "@/components/trend-chart";
import { cn } from "@/lib/utils";

const chartConfig = {
  revenue: { label: "Ingresos", color: "var(--chart-1)" },
  net: { label: "Ganancia neta", color: "var(--chart-2)" },
  expenses: { label: "Gastos", color: "var(--chart-3)" },
} satisfies ChartConfig;

const labels: Record<string, string> = {
  revenue: "Ingresos",
  net: "Ganancia neta",
  expenses: "Gastos",
};

function compact(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(".", ",")}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(".", ",")}k`;
  }
  return String(Math.round(value));
}

function TooltipCard({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; value?: number; color?: string }[];
  label?: string;
  currency: Currency;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-40 rounded-2xl bg-popover/95 p-3 text-xs shadow-[var(--shadow-soft-lg)] backdrop-blur">
      <p className="mb-2 font-semibold text-foreground">{label}</p>
      <div className="space-y-1.5">
        {payload.map((item) => (
          <div
            key={String(item.dataKey)}
            className="flex items-center justify-between gap-4"
          >
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="size-1.5 rounded-full"
                style={{ background: item.color }}
              />
              {labels[String(item.dataKey)] ?? item.dataKey}
            </span>
            <span className="font-semibold tabular-nums">
              {formatMoney(Number(item.value ?? 0), currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TrendChartClient({
  data,
  compact: compactHeight = false,
}: {
  data: TrendData;
  compact?: boolean;
}) {
  const [currency, setCurrency] = useState<Currency>("CUP");
  const id = useId().replace(/:/g, "");
  const points = data[currency] ?? [];
  const hasData = points.some(
    (point) => point.revenue !== 0 || point.net !== 0 || point.expenses !== 0
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-[0.7rem] text-muted-foreground">
          {Object.entries(chartConfig).map(([key, config]) => (
            <span key={key} className="flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: config.color }}
              />
              {config.label}
            </span>
          ))}
        </div>
        <div className="soft-inset flex rounded-xl p-0.5">
          {(["CUP", "USD"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setCurrency(option)}
              className={cn(
                "rounded-[0.6rem] px-2.5 py-1 text-[0.65rem] font-semibold transition-all",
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

      <div className="relative">
        <ChartContainer
          config={chartConfig}
          className={cn(
            "aspect-auto w-full",
            compactHeight ? "h-[220px]" : "h-[280px]"
          )}
        >
          <AreaChart data={points} margin={{ left: -18, right: 8, top: 8 }}>
            <defs>
              <linearGradient id={`revenue-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--color-revenue)"
                  stopOpacity={0.28}
                />
                <stop
                  offset="95%"
                  stopColor="var(--color-revenue)"
                  stopOpacity={0}
                />
              </linearGradient>
              <linearGradient id={`net-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--color-net)"
                  stopOpacity={0.2}
                />
                <stop
                  offset="95%"
                  stopColor="var(--color-net)"
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="color-mix(in oklch, var(--foreground) 7%, transparent)"
              strokeDasharray="4 7"
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={10}
              tick={{ fontSize: 11 }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={54}
              tickFormatter={compact}
              tick={{ fontSize: 10 }}
            />
            <ReferenceLine
              y={0}
              stroke="color-mix(in oklch, var(--foreground) 12%, transparent)"
            />
            <ChartTooltip
              cursor={{
                stroke: "color-mix(in oklch, var(--foreground) 16%, transparent)",
                strokeDasharray: "4 4",
              }}
              content={<TooltipCard currency={currency} />}
            />
            <Area
              type="monotone"
              dataKey="revenue"
              stroke="var(--color-revenue)"
              strokeWidth={2.4}
              fill={`url(#revenue-${id})`}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
            <Area
              type="monotone"
              dataKey="net"
              stroke="var(--color-net)"
              strokeWidth={2.4}
              fill={`url(#net-${id})`}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
            <Area
              type="monotone"
              dataKey="expenses"
              stroke="var(--color-expenses)"
              strokeWidth={1.8}
              strokeDasharray="5 4"
              fill="transparent"
              activeDot={{ r: 3, strokeWidth: 0 }}
            />
          </AreaChart>
        </ChartContainer>
        {!hasData && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="rounded-full bg-card/85 px-4 py-2 text-xs font-medium text-muted-foreground shadow-[var(--shadow-soft-sm)] backdrop-blur">
              Sin movimientos en {currency} para este período
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
