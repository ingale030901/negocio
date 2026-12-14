import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

type Tone = "default" | "success" | "danger" | "warning" | "info";

const tones: Record<Tone, string> = {
  default: "bg-muted/70 text-muted-foreground",
  success:
    "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300",
  danger:
    "bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-red-300",
  warning:
    "bg-amber-500/14 text-amber-700 dark:bg-amber-400/12 dark:text-amber-300",
  info: "bg-sky-500/12 text-sky-700 dark:bg-sky-400/12 dark:text-sky-300",
};

export function ToneBadge({
  tone = "default",
  className,
  ...props
}: React.ComponentProps<typeof Badge> & { tone?: Tone }) {
  return (
    <Badge
      variant="outline"
      className={cn("border-transparent shadow-none", tones[tone], className)}
      {...props}
    />
  );
}
