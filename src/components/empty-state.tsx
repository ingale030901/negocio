import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  text,
  title,
  icon,
  action,
  className,
}: {
  text?: string;
  title?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-3xl border border-dashed border-border/80 bg-card/40 px-6 py-12 text-center",
        className
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-2xl bg-card text-muted-foreground/60 shadow-[var(--shadow-soft-sm)]">
        {icon ?? <Inbox className="size-5" />}
      </span>
      {title && (
        <p className="mt-3 font-heading text-sm font-semibold">{title}</p>
      )}
      {text && (
        <p className="mt-1 max-w-sm px-2 text-sm text-muted-foreground">{text}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
