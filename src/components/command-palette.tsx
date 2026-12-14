"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CornerDownLeft, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NAV_GROUPS } from "@/components/nav-items";
import { cn } from "@/lib/utils";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      const timeout = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timeout);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          !normalized ||
          item.label.toLowerCase().includes(normalized) ||
          item.description.toLowerCase().includes(normalized)
      ),
    })).filter((group) => group.items.length > 0);
  }, [query]);

  const first = filtered[0]?.items[0];

  function handleOpenChange(next: boolean) {
    if (!next) setQuery("");
    onOpenChange(next);
  }

  function go(href: string) {
    handleOpenChange(false);
    router.push(href);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="gap-0 overflow-hidden p-0 sm:max-w-xl"
        showCloseButton={false}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Buscar en el sistema</DialogTitle>
          <DialogDescription>
            Navega rápidamente a cualquier sección de Mi Negocio.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3 border-b border-border/50 px-5 py-4">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && first) {
                event.preventDefault();
                go(first.href);
              }
            }}
            placeholder="Buscar sección o acción..."
            className="h-8 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <kbd className="hidden shrink-0 rounded-lg bg-muted px-2 py-1 text-[0.65rem] font-semibold text-muted-foreground sm:block">
            ESC
          </kbd>
        </div>
        <div className="max-h-[min(56vh,420px)] overflow-y-auto p-2.5">
          {filtered.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              No encontramos esa sección.
            </p>
          ) : (
            filtered.map((group) => (
              <div key={group.label} className="mb-2 last:mb-0">
                <p className="px-3 py-2 text-[0.65rem] font-semibold tracking-[0.16em] text-muted-foreground/80 uppercase">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((item, index) => {
                    const isFirst =
                      group.label === filtered[0]?.label && index === 0;
                    return (
                      <button
                        key={item.href}
                        type="button"
                        onClick={() => go(item.href)}
                        className={cn(
                          "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-accent",
                          isFirst && "bg-accent/60"
                        )}
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-muted-foreground shadow-[var(--shadow-soft-sm)] group-hover:text-primary">
                          <item.icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">
                            {item.label}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {item.description}
                          </span>
                        </span>
                        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border/50 bg-muted/20 px-5 py-2.5 text-[0.7rem] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <CornerDownLeft className="size-3" /> Enter para abrir
          </span>
          <span>Mi Negocio · Búsqueda rápida</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
