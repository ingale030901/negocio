import { FileSpreadsheet, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

export type ExportButtonParams = Record<
  string,
  string | number | boolean | null | undefined
>;

function buildHref(
  report: string,
  format: "xlsx" | "pdf",
  params?: ExportButtonParams
) {
  const search = new URLSearchParams();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === null || value === undefined || value === "") continue;
      search.set(key, String(value));
    }
  }
  search.set("format", format);
  return `/api/export/${encodeURIComponent(report)}?${search.toString()}`;
}

export function ExportButtons({
  report,
  params,
  label = "Descargar",
  className,
}: {
  /** Slug del reporte: resumen-diario, ventas, caja, almacenes, etc. */
  report: string;
  params?: ExportButtonParams;
  label?: string;
  className?: string;
}) {
  const baseClass =
    "inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-[0.72rem] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none";
  return (
    <div
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-2xl bg-card p-1 shadow-[var(--shadow-soft-sm)]",
        className
      )}
    >
      <span className="hidden pl-1.5 text-[0.62rem] font-semibold tracking-[0.14em] text-muted-foreground/80 uppercase sm:inline">
        {label}
      </span>
      <a
        href={buildHref(report, "xlsx", params)}
        download
        title="Descargar en Excel (.xlsx)"
        className={cn(
          baseClass,
          "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
        )}
      >
        <FileSpreadsheet className="size-3.5" />
        Excel
      </a>
      <a
        href={buildHref(report, "pdf", params)}
        download
        title="Descargar en PDF (.pdf)"
        className={cn(
          baseClass,
          "bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
        )}
      >
        <FileText className="size-3.5" />
        PDF
      </a>
    </div>
  );
}
