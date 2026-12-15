"use client";

import { CalendarDays, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const ALL_DAYS = "__all_days__";

export function DayFilterControls({
  day,
  onDayChange,
  days,
  grouped,
  onGroupedChange,
  className,
}: {
  day: string;
  onDayChange: (value: string) => void;
  days: { value: string; label: string }[];
  grouped: boolean;
  onGroupedChange: (value: boolean) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Select
        value={day || ALL_DAYS}
        onValueChange={(value) => onDayChange(value === ALL_DAYS ? "" : value)}
      >
        <SelectTrigger
          size="sm"
          className="min-w-0 flex-1 sm:w-48 sm:flex-none"
          aria-label="Filtrar por día"
        >
          <CalendarDays className="size-3.5 shrink-0" />
          <SelectValue placeholder="Todos los días" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_DAYS}>Todos los días</SelectItem>
          {days.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <button
        type="button"
        onClick={() => onGroupedChange(!grouped)}
        className={cn(
          "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[0.7rem] font-semibold transition-all",
          grouped
            ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
            : "bg-muted/50 text-muted-foreground hover:text-foreground"
        )}
        aria-pressed={grouped}
      >
        <CalendarDays className="size-3.5" />
        Agrupar por día
      </button>
    </div>
  );
}

export function RecordSearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="bg-[color-mix(in_oklch,var(--background)_55%,var(--card))] pl-10"
        aria-label={ariaLabel ?? placeholder}
      />
    </div>
  );
}

export function DayGroupHeader({
  heading,
  count,
  unit = "registro",
  className,
}: {
  heading: string;
  count: number;
  unit?: string;
  className?: string;
}) {
  const plural = unit.endsWith("s") ? `${unit}es` : `${unit}s`;
  return (
    <div
      className={cn(
        "flex items-center gap-2 px-3.5 py-2.5",
        className
      )}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-[0.6rem] font-bold text-muted-foreground">
        {heading.match(/\d+/)?.[0]?.padStart(2, "0") ?? "•"}
      </span>
      <span className="text-[0.78rem] font-semibold">{heading}</span>
      <span className="ml-auto text-[0.65rem] text-muted-foreground">
        {count} {count === 1 ? unit : plural}
      </span>
    </div>
  );
}
