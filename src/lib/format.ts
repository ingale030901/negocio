// Zona horaria fija del negocio (Cuba, UTC-5) para que servidor y cliente
// formateen las fechas exactamente igual y no fallen al hidratar.
export const APP_TIME_ZONE = "Etc/GMT+5";

export function formatMoney(
  amount: number | string | { toString(): string },
  currency: string
): string {
  const value =
    typeof amount === "string" ? parseFloat(amount) : Number(amount.toString());
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = Math.abs(safe).toLocaleString("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? "-" : ""}$${formatted} ${
    currency === "USD" ? "USD" : "CUP"
  }`;
}

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dayHeadingFormatter = new Intl.DateTimeFormat("es-ES", {
  timeZone: APP_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Fecha local del negocio (UTC-5) como YYYY-MM-DD. */
export function dayKey(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return dayKeyFormatter.format(d);
}

export function todayInputValue(date = new Date()): string {
  return dayKey(date);
}

export function dayHeading(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  const text = dayHeadingFormatter.format(d);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Opciones únicas de día (más reciente primero) para filtros por fecha. */
export function buildDayOptions(
  dates: (Date | string)[]
): { value: string; label: string }[] {
  const options = new Map<string, string>();
  for (const raw of dates) {
    const date = typeof raw === "string" ? new Date(raw) : raw;
    const key = dayKey(date);
    if (key && !options.has(key)) options.set(key, dayHeading(date));
  }
  return [...options.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([value, label]) => ({ value, label }));
}

export type DayGroup<T> = {
  key: string;
  heading: string;
  date: Date;
  items: T[];
};

/** Agrupa registros por día del negocio, del más reciente al más antiguo. */
export function groupByDay<T>(
  items: T[],
  getDate: (item: T) => Date | string
): DayGroup<T>[] {
  const groups = new Map<string, DayGroup<T>>();
  for (const item of items) {
    const raw = getDate(item);
    const date = typeof raw === "string" ? new Date(raw) : raw;
    const key = dayKey(date);
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(key, {
        key,
        heading: dayHeading(date),
        date,
        items: [item],
      });
    }
  }
  return [...groups.values()].sort((a, b) => b.key.localeCompare(a.key));
}

export function formatNumber(value: number, fractionDigits = 0): string {
  return value.toLocaleString("es-ES", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function formatDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: APP_TIME_ZONE,
  });
}

export function formatDateShort(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    timeZone: APP_TIME_ZONE,
  });
}

export function formatDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("es-ES", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  });
}

export function formatTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  });
}

export function daysUntil(date: Date | string): number {
  const d = typeof date === "string" ? new Date(date) : date;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function toNumber(
  value: { toString(): string } | number | string
): number {
  if (typeof value === "number") return value;
  const parsed = parseFloat(value.toString());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
