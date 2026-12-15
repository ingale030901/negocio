import { Suspense } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <AuthLayout
      eyebrow="Bienvenido de vuelta"
      title="Inicia sesión en tu negocio"
      subtitle="Entra con tu cuenta para continuar administrando ventas, inventario y finanzas."
    >
      <Suspense fallback={<div className="h-[340px] animate-pulse rounded-2xl bg-muted/60" />}>
        <AuthForm mode="login" />
      </Suspense>
    </AuthLayout>
  );
}
