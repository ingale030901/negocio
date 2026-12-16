"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronRight,
  Command,
  Menu,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";
import { KchiinMark } from "@/components/kchiin-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/user-menu";
import { CommandPalette } from "@/components/command-palette";
import {
  findNavItem,
  MOBILE_NAV,
  NAV_GROUPS,
} from "@/components/nav-items";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

const subscribeToNothing = () => () => {};

function getTodayLabel() {
  return new Date().toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Etc/GMT+5",
  });
}

function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onNavigate}
      className="flex items-center gap-3 rounded-2xl px-1.5 py-1"
    >
      <span className="kchiin-mark flex size-11 shrink-0 items-center justify-center rounded-2xl text-primary-foreground shadow-[var(--shadow-button)]">
        <KchiinMark className="size-6" />
      </span>
      <span className="min-w-0">
        <span className="kchiin-wordmark block font-heading text-[1.08rem] leading-tight font-bold tracking-tight">
          Kchiin
        </span>
        <span className="block text-[0.66rem] font-medium tracking-[0.17em] text-muted-foreground uppercase">
          Gestión de tienda
        </span>
      </span>
    </Link>
  );
}

function NavLinks({
  onNavigate,
  isAdmin,
}: {
  onNavigate?: () => void;
  isAdmin: boolean;
}) {
  const pathname = usePathname();
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.adminOnly || isAdmin),
  })).filter((group) => group.items.length > 0);

  return (
    <nav className="space-y-5" aria-label="Navegación principal">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 px-3 text-[0.63rem] font-semibold tracking-[0.18em] text-muted-foreground/70 uppercase">
            {group.label}
          </p>
          <div className="space-y-1">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group flex items-center gap-2.5 rounded-2xl px-2.5 py-2 text-[0.84rem] transition-all duration-200",
                    active
                      ? "bg-card font-semibold text-foreground shadow-[var(--shadow-soft-sm)]"
                      : "text-muted-foreground hover:bg-card/55 hover:text-foreground"
                  )}
                >
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-xl transition-all duration-200",
                      active
                        ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                        : "text-muted-foreground group-hover:bg-muted group-hover:text-foreground"
                    )}
                  >
                    <item.icon className="size-[1.05rem]" />
                  </span>
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.badge && (
                    <Badge
                      variant="secondary"
                      className="h-5 bg-accent/70 px-1.5 text-[0.6rem] text-accent-foreground"
                    >
                      {item.badge}
                    </Badge>
                  )}
                  {active && (
                    <span className="size-1.5 rounded-full bg-primary shadow-[0_0_0_3px_color-mix(in_oklch,var(--primary)_15%,transparent)]" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SaleShortcut({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/vender"
      onClick={onNavigate}
      className="group relative flex items-center gap-3 overflow-hidden rounded-2xl bg-[linear-gradient(135deg,color-mix(in_oklch,var(--primary)_92%,black),color-mix(in_oklch,var(--chart-1)_75%,var(--primary)))] p-3 text-primary-foreground shadow-[var(--shadow-soft)] transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0"
    >
      <span className="pointer-events-none absolute -right-6 -top-8 size-24 rounded-full bg-white/10 blur-xl" />
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
        <ScanBarcode className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Nueva venta</span>
        <span className="block text-[0.68rem] text-primary-foreground/70">
          Abrir punto de venta
        </span>
      </span>
      <ArrowRight className="size-4 opacity-60 transition-transform duration-200 group-hover:translate-x-0.5" />
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const current = findNavItem(pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const todayLabel = useSyncExternalStore<string | null>(
    subscribeToNothing,
    getTodayLabel,
    () => null
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data?.user?.role) setRole(data.user.role);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  return (
    <div className="min-h-screen">
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-[278px] shrink-0 p-3 pr-0 md:flex">
          <div className="flex h-full w-full flex-col rounded-[1.9rem] border border-white/40 bg-sidebar/95 p-4 shadow-[var(--shadow-soft)] backdrop-blur-xl dark:border-white/5">
            <Brand />
            <div className="mt-4">
              <SaleShortcut />
            </div>
            <div className="no-scrollbar -mx-1 mt-5 flex-1 overflow-y-auto px-1 pb-4">
              <NavLinks isAdmin={role === "ADMIN"} />
            </div>
            <div className="mt-2 border-t border-sidebar-border/60 pt-3">
              <ThemeToggle />
              <div className="mt-3 flex items-center justify-between px-1 text-[0.65rem] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Sistema local
                </span>
                <span className="font-medium">v2.0</span>
              </div>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 glass-bar border-b border-border/40">
            <div className="mx-auto flex h-16 w-full max-w-[1500px] items-center gap-3 px-4 md:px-8">
              <Button
                variant="outline"
                size="icon"
                className="md:hidden"
                onClick={() => setMobileOpen(true)}
                aria-label="Abrir menú"
              >
                <Menu />
              </Button>

              <div className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
                <span className="text-muted-foreground">Kchiin</span>
                <ChevronRight className="size-3.5 text-muted-foreground/50" />
                <span className="truncate font-semibold">
                  {current?.label ?? "Inicio"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="group hidden h-10 w-full max-w-xs items-center gap-2.5 rounded-2xl bg-card/70 px-3.5 text-sm text-muted-foreground shadow-[var(--shadow-inset)] transition-colors hover:text-foreground sm:flex"
              >
                <Search className="size-4" />
                <span className="flex-1 text-left">Buscar o ir a...</span>
                <kbd className="flex items-center gap-0.5 rounded-lg bg-muted px-1.5 py-0.5 text-[0.6rem] font-semibold">
                  <Command className="size-2.5" />K
                </kbd>
              </button>

              <Button
                variant="outline"
                size="icon"
                className="sm:hidden"
                onClick={() => setPaletteOpen(true)}
                aria-label="Buscar"
              >
                <Search />
              </Button>

              <div className="ml-auto flex items-center gap-2.5">
                <p className="hidden text-right text-[0.7rem] leading-tight text-muted-foreground lg:block">
                  <span className="block font-semibold text-foreground">
                    {todayLabel ?? "Hoy"}
                  </span>
                  <span>Resumen en vivo</span>
                </p>
                <div className="hidden h-8 w-px bg-border/60 lg:block" />
                <ThemeToggle compact />
                <UserMenu />
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 pt-6 pb-28 sm:px-6 md:px-8 md:pt-8 md:pb-12">
            {children}
          </main>
        </div>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
        aria-label="Navegación rápida"
      >
        <div className="mx-auto flex max-w-md items-center justify-between rounded-[1.7rem] border border-white/50 bg-card/90 px-2 py-1.5 shadow-[var(--shadow-soft-lg)] backdrop-blur-xl dark:border-white/5">
          {MOBILE_NAV.map((item) => {
            const active = isActive(pathname, item.href);
            const isSale = item.href === "/vender";
            if (isSale) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="-mt-6 flex flex-col items-center gap-1"
                  aria-label="Vender"
                >
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,var(--primary),color-mix(in_oklch,var(--chart-1)_60%,var(--primary)))] text-primary-foreground shadow-[var(--shadow-soft-lg)]">
                    <item.icon className="size-5" />
                  </span>
                  <span className="text-[0.6rem] font-semibold">Vender</span>
                </Link>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-w-14 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[0.6rem] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <item.icon
                  className={cn("size-5", active && "drop-shadow-[0_4px_6px_color-mix(in_oklch,var(--primary)_35%,transparent)]")}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/30 backdrop-blur-sm animate-in fade-in"
            onClick={() => setMobileOpen(false)}
            aria-label="Cerrar menú"
          />
          <aside className="absolute inset-y-0 left-0 flex w-[88%] max-w-[340px] flex-col bg-sidebar p-4 shadow-[var(--shadow-soft-lg)] animate-in slide-in-from-left">
            <div className="flex items-center justify-between">
              <Brand onNavigate={() => setMobileOpen(false)} />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(false)}
                aria-label="Cerrar menú"
              >
                <X />
              </Button>
            </div>
            <div className="mt-5">
              <SaleShortcut onNavigate={() => setMobileOpen(false)} />
            </div>
            <div className="no-scrollbar mt-6 flex-1 overflow-y-auto pb-6">
              <NavLinks
                onNavigate={() => setMobileOpen(false)}
                isAdmin={role === "ADMIN"}
              />
            </div>
            <div className="space-y-2 border-t border-sidebar-border/60 pt-3">
              <ThemeToggle />
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-card/60 px-2 py-1.5">
                <UserMenu compact />
                <span className="text-[0.66rem] text-muted-foreground">Tu cuenta</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
