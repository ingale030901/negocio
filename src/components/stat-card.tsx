import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "default" | "success" | "danger" | "warning" | "info";

const tones: Record<Tone, { value: string; icon: string }> = {
  default: {
    value: "text-foreground",
    icon: "bg-primary/10 text-primary",
  },
  success: {
    value: "text-emerald-600 dark:text-emerald-400",
    icon: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
  },
  danger: {
    value: "text-destructive",
    icon: "bg-destructive/12 text-destructive",
  },
  warning: {
    value: "text-amber-600 dark:text-amber-400",
    icon: "bg-amber-500/14 text-amber-600 dark:text-amber-400",
  },
  info: {
    value: "text-sky-600 dark:text-sky-400",
    icon: "bg-sky-500/12 text-sky-600 dark:text-sky-400",
  },
};

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
  icon: Icon,
  trend,
  trendLabel = "vs. mes anterior",
  footer,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
  icon?: LucideIcon;
  trend?: number | null;
  trendLabel?: string;
  footer?: React.ReactNode;
  className?: string;
}) {
  const trendPositive = typeof trend === "number" && trend >= 0;
  const TrendIcon =
    typeof trend !== "number" ? Minus : trendPositive ? ArrowUpRight : ArrowDownRight;

  return (
    <div
      className={cn(
        "soft-hover relative flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)] sm:p-5",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.68rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
          {label}
        </p>
        {Icon && (
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-xl",
              tones[tone].icon
            )}
          >
            <Icon className="size-[1.05rem]" />
          </span>
        )}
      </div>
      <p
        className={cn(
          "mt-3 font-heading text-[1.38rem] leading-tight font-bold tracking-tight tabular-nums sm:text-2xl",
          tones[tone].value
        )}
      >
        {value}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] text-muted-foreground">
        {typeof trend === "number" && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold",
              trendPositive
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-destructive/10 text-destructive"
            )}
          >
            <TrendIcon className="size-3" />
            {trend > 0 ? "+" : ""}
            {trend}%
          </span>
        )}
        {typeof trend === "number" && <span>{trendLabel}</span>}
        {hint && <span className="truncate">{hint}</span>}
      </div>
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}
