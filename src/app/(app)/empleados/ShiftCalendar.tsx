"use client";

import * as React from "react";
import type { CalendarDay, Modifiers } from "react-day-picker";
import { es } from "react-day-picker/locale/es";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { formatTime, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export type CalendarShift = {
  id: string;
  employeeName: string;
  startAt: string;
  endAt: string;
  status: string;
};

type ShiftCalendarContextValue = {
  shiftsByDay: Map<string, CalendarShift[]>;
  todayKey: string;
};

const ShiftCalendarContext = React.createContext<ShiftCalendarContextValue>({
  shiftsByDay: new Map(),
  todayKey: "",
});

function localDateKey(value: Date | string) {
  const d = typeof value === "string" ? new Date(value) : value;
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function chipTone(status: string) {
  if (status === "ACTIVE")
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
  if (status === "ABSENT") return "bg-rose-500/15 text-rose-700 dark:text-rose-300";
  if (status === "COMPLETED") return "bg-muted text-muted-foreground";
  return "bg-sky-500/15 text-sky-700 dark:text-sky-300";
}

function ShiftDayButton({
  day,
  modifiers,
  className,
  ...props
}: React.ComponentProps<"button"> & {
  day: CalendarDay;
  modifiers: Modifiers;
}) {
  const { shiftsByDay, todayKey } = React.useContext(ShiftCalendarContext);
  const dateKey = localDateKey(day.date);
  const dayShifts = shiftsByDay.get(dateKey) ?? [];
  const isToday = dateKey === todayKey;
  const selected = Boolean(modifiers.selected);
  const outside = Boolean(modifiers.outside || day.outside);

  return (
    <button
      type="button"
      {...props}
      className={cn(
        "flex h-full w-full min-w-0 flex-col gap-1 rounded-2xl border p-1.5 text-left transition-all",
        "hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        isToday
          ? "border-primary/50 bg-primary/[0.06]"
          : "border-border/50 bg-card/70",
        selected && "border-primary bg-primary/[0.08] ring-2 ring-primary/25",
        outside && "opacity-40",
        className
      )}
    >
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full text-[0.68rem] font-semibold tabular-nums",
          isToday
            ? "bg-primary text-primary-foreground"
            : "text-foreground/80"
        )}
      >
        {day.date.getDate()}
      </span>

      <span className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
        {dayShifts.slice(0, 2).map((shift) => (
          <span
            key={shift.id}
            className={cn(
              "flex min-w-0 items-center justify-between gap-1 rounded-lg px-1.5 py-0.5 text-[0.58rem] leading-tight",
              chipTone(shift.status)
            )}
          >
            <span className="flex min-w-0 items-center gap-1">
              <span className="hidden size-4 shrink-0 items-center justify-center rounded-full bg-card/70 text-[0.5rem] font-bold lg:inline-flex">
                {initials(shift.employeeName)}
              </span>
              <span className="truncate font-semibold">
                {shift.employeeName.split(" ")[0]}
              </span>
            </span>
            <span className="shrink-0 tabular-nums opacity-75">
              {formatTime(shift.startAt)}
            </span>
          </span>
        ))}
        {dayShifts.length > 2 && (
          <span className="px-1 text-[0.56rem] font-semibold text-primary">
            +{dayShifts.length - 2} turno{dayShifts.length - 2 === 1 ? "" : "s"}
          </span>
        )}
      </span>
    </button>
  );
}

export function ShiftCalendar({
  shiftsByDay,
  viewDate,
  onViewDateChange,
  selectedDay,
  onSelectDay,
  todayKey,
}: {
  shiftsByDay: Map<string, CalendarShift[]>;
  viewDate: Date;
  onViewDateChange: (date: Date) => void;
  selectedDay: string;
  onSelectDay: (dateKey: string) => void;
  todayKey: string;
}) {
  const selectedDate = React.useMemo(
    () => new Date(`${selectedDay}T00:00:00`),
    [selectedDay]
  );

  const contextValue = React.useMemo(
    () => ({ shiftsByDay, todayKey }),
    [shiftsByDay, todayKey]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const today = new Date(`${todayKey}T00:00:00`);
            onViewDateChange(
              new Date(today.getFullYear(), today.getMonth(), 1)
            );
            onSelectDay(todayKey);
          }}
        >
          Hoy
        </Button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.62rem] text-muted-foreground">
          {[
            { label: "Programado", cls: "bg-sky-500" },
            { label: "En turno", cls: "bg-emerald-500" },
            { label: "Completado", cls: "bg-muted-foreground/50" },
            { label: "Ausente", cls: "bg-rose-500" },
          ].map((item) => (
            <span key={item.label} className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", item.cls)} />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      <ShiftCalendarContext.Provider value={contextValue}>
        <Calendar
          mode="single"
          locale={es}
          month={viewDate}
          onMonthChange={(month) =>
            onViewDateChange(new Date(month.getFullYear(), month.getMonth(), 1))
          }
          selected={selectedDate}
          onSelect={(date) => {
            if (date) onSelectDay(localDateKey(date));
          }}
          captionLayout="dropdown"
          startMonth={new Date(2018, 0)}
          endMonth={new Date(2036, 11)}
          showOutsideDays
          className="w-full p-0"
          classNames={{
            root: "w-full",
            months: "w-full",
            month: "relative w-full gap-2",
            nav: "absolute inset-x-0 top-0 flex items-center justify-between px-1",
            button_previous:
              "inline-flex size-8 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            button_next:
              "inline-flex size-8 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            month_caption:
              "flex h-9 w-full items-center justify-center px-12",
            caption_label: "text-sm font-bold",
            dropdowns: "flex items-center justify-center gap-1.5 text-sm",
            dropdown_root:
              "relative rounded-xl border border-border/60 bg-muted/35 px-2.5 py-1 shadow-[var(--shadow-soft-sm)]",
            dropdown: "absolute inset-0 cursor-pointer opacity-0",
            month_grid: "mt-2 w-full table-fixed border-collapse",
            weekdays: "",
            weekday:
              "pb-1.5 text-center text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground",
            week: "",
            day: "h-24 p-1 align-top",
            outside: "opacity-40",
          }}
          components={{ DayButton: ShiftDayButton }}
        />
      </ShiftCalendarContext.Provider>
    </div>
  );
}
