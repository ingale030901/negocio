"use client";

import { useEffect, useState } from "react";
import { ChevronDown, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { signOut } from "@/lib/auth-actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type User = { id: string; name: string; email: string; role: string };

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  CASHIER: "Cajero",
};

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MN";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data?.user) setUser(data.user);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const label = user?.name ?? "Mi cuenta";
  const role = user ? (ROLE_LABELS[user.role] ?? user.role) : "Sesión activa";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex items-center gap-2 rounded-2xl bg-card px-1.5 py-1 text-left shadow-[var(--shadow-soft-sm)] transition-colors hover:bg-card/80",
            compact && "px-1.5"
          )}
          aria-label="Menú de la cuenta"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-[linear-gradient(135deg,var(--primary),color-mix(in_oklch,var(--chart-1)_55%,var(--primary)))] font-heading text-[0.68rem] font-bold text-primary-foreground">
            {user ? initialsOf(user.name) : <UserRound className="size-4" />}
          </span>
          {!compact && (
            <>
              <span className="hidden min-w-0 leading-tight sm:block">
                <span className="block max-w-[130px] truncate text-[0.76rem] font-semibold">
                  {label}
                </span>
                <span className="block text-[0.62rem] text-muted-foreground">
                  {role}
                </span>
              </span>
              <ChevronDown className="mr-1 hidden size-3.5 shrink-0 text-muted-foreground sm:block" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UserRound className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{label}</span>
            <span className="block truncate text-[0.7rem] font-normal text-muted-foreground">
              {user?.email ?? "Cuenta del negocio"}
            </span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="px-2 py-1.5 text-[0.7rem] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2 py-1 font-medium">
            <ShieldCheck className="size-3" />
            {role}
          </span>
        </div>
        <DropdownMenuSeparator />
        <form action={signOut}>
          <DropdownMenuItem asChild>
            <button
              type="submit"
              className="w-full cursor-pointer text-destructive focus:text-destructive"
            >
              <LogOut />
              Cerrar sesión
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
