import { Suspense } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Crear cuenta" };

export default function RegisterPage() {
  return (
    <AuthLayout
      eyebrow="Empieza hoy"
      title="Crea la cuenta de tu negocio"
      subtitle="Registra tu usuario y accede al panel completo de tu ERP."
    >
      <Suspense fallback={<div className="h-[420px] animate-pulse rounded-2xl bg-muted/60" />}>
        <AuthForm mode="register" />
      </Suspense>
    </AuthLayout>
  );
}
