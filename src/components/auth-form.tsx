"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  AtSign,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { signIn, signUp, type AuthState } from "@/lib/auth-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      size="lg"
      disabled={pending}
      className="h-12 w-full rounded-2xl text-sm font-semibold shadow-[var(--shadow-button)]"
    >
      {pending ? (
        <>
          <Loader2 className="animate-spin" />
          Procesando...
        </>
      ) : (
        <>
          {label}
          <ArrowRight />
        </>
      )}
    </Button>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const isRegister = mode === "register";
  const action = isRegister ? signUp : signIn;
  const [state, formAction] = useActionState<AuthState, FormData>(action, {});
  const [showPassword, setShowPassword] = useState(false);
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/";

  return (
    <form action={formAction} className="space-y-5">
      {!isRegister && <input type="hidden" name="next" value={next} />}

      {state.error && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
        >
          {state.error}
        </div>
      )}

      {isRegister && (
        <div className="space-y-2">
          <Label htmlFor="name" className="text-xs font-semibold">
            Nombre completo
          </Label>
          <div className="relative">
            <UserRound className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="name"
              name="name"
              required
              minLength={2}
              autoComplete="name"
              placeholder="Alejandro García"
              className="h-12 rounded-2xl pl-10"
            />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="email" className="text-xs font-semibold">
          Correo electrónico
        </Label>
        <div className="relative">
          <AtSign className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="tu@negocio.com"
            className="h-12 rounded-2xl pl-10"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password" className="text-xs font-semibold">
            Contraseña
          </Label>
          {!isRegister && (
            <span className="text-[0.7rem] text-muted-foreground">
              Mínimo 8 caracteres
            </span>
          )}
        </div>
        <div className="relative">
          <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            minLength={isRegister ? 8 : undefined}
            autoComplete={isRegister ? "new-password" : "current-password"}
            placeholder="••••••••"
            className="h-12 rounded-2xl pr-11 pl-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="absolute top-1/2 right-3.5 -translate-y-1/2 rounded-lg p-1 text-muted-foreground transition-colors hover:text-foreground"
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          >
            {showPassword ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        </div>
      </div>

      {isRegister && (
        <div className="space-y-2">
          <Label htmlFor="confirmPassword" className="text-xs font-semibold">
            Confirmar contraseña
          </Label>
          <div className="relative">
            <ShieldCheck className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Repite tu contraseña"
              className="h-12 rounded-2xl pl-10"
            />
          </div>
        </div>
      )}

      <SubmitButton
        label={isRegister ? "Crear mi cuenta" : "Iniciar sesión"}
      />

      <p className="text-center text-sm text-muted-foreground">
        {isRegister ? (
          <>
            ¿Ya tienes cuenta?{" "}
            <Link
              href="/login"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              Inicia sesión
            </Link>
          </>
        ) : (
          <>
            ¿Primera vez aquí?{" "}
            <Link
              href="/registro"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              Crea tu cuenta
            </Link>
          </>
        )}
      </p>

      {isRegister && (
        <p className="rounded-2xl bg-muted/60 px-4 py-3 text-center text-[0.72rem] leading-relaxed text-muted-foreground">
          La primera cuenta registrada será administradora del negocio. Las
          cuentas siguientes se crean como cajeras.
        </p>
      )}
    </form>
  );
}
