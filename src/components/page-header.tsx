import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  icon: Icon,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-3.5">
        {Icon && (
          <span className="mt-0.5 flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-primary shadow-[var(--shadow-soft-sm)]">
            <Icon className="size-5" />
          </span>
        )}
        <div className="min-w-0 space-y-1">
          {eyebrow && (
            <p className="text-[0.66rem] font-semibold tracking-[0.18em] text-muted-foreground/80 uppercase">
              {eyebrow}
            </p>
          )}
          <h1 className="text-gradient font-heading text-[1.7rem] leading-tight font-bold tracking-tight sm:text-[2.05rem]">
            {title}
          </h1>
          {subtitle && (
            <p className="max-w-2xl text-sm text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      {action && (
        <div className="flex flex-wrap items-center gap-2">{action}</div>
      )}
    </div>
  );
}
