import type { ReactNode } from "react";
import {
  BarChart3,
  Boxes,
  ReceiptText,
  ShieldCheck,
  Store,
  Wallet,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

const FEATURES = [
  {
    icon: Boxes,
    title: "Inventario y almacenes",
    text: "Controla stock por ubicación, transferencias, pérdidas y vencimientos.",
  },
  {
    icon: Wallet,
    title: "Punto de venta y caja",
    text: "Cobra en efectivo, transferencia o fiado con control de turnos.",
  },
  {
    icon: ReceiptText,
    title: "Compras, gastos e impuestos",
    text: "Historial diario, fotos de comprobantes y provisiones automáticas.",
  },
  {
    icon: BarChart3,
    title: "Reportes y nómina",
    text: "Ganancias reales, tendencias y pagos de empleados en un solo lugar.",
  },
];

export function AuthLayout({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute -top-40 -left-32 size-[28rem] rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 -bottom-40 size-[30rem] rounded-full bg-accent/60 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1240px] flex-col lg:flex-row lg:items-stretch lg:gap-10 lg:p-6">
        <section className="relative hidden flex-1 overflow-hidden rounded-[2.2rem] bg-[linear-gradient(145deg,color-mix(in_oklch,var(--primary)_90%,black),color-mix(in_oklch,var(--chart-1)_70%,var(--primary)))] p-10 text-primary-foreground shadow-[var(--shadow-soft-lg)] lg:flex lg:flex-col">
          <div className="pointer-events-none absolute -top-20 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute bottom-10 -left-20 size-80 rounded-full bg-black/10 blur-3xl" />

          <div className="relative flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
              <Store className="size-6" />
            </span>
            <div>
              <p className="font-heading text-lg leading-tight font-bold">
                Mi Negocio
              </p>
              <p className="text-[0.68rem] font-medium tracking-[0.16em] text-primary-foreground/70 uppercase">
                ERP de tienda
              </p>
            </div>
          </div>

          <div className="relative mt-14 max-w-md">
            <p className="text-[0.7rem] font-semibold tracking-[0.2em] text-primary-foreground/70 uppercase">
              Todo tu negocio, en orden
            </p>
            <h1 className="mt-3 font-heading text-4xl leading-[1.08] font-bold tracking-tight">
              Vende, controla y crece desde un solo panel.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-primary-foreground/80">
              Un ERP pensado para tiendas pequeñas: rápido, claro y con manejo
              separado de CUP y USD.
            </p>
          </div>

          <ul className="relative mt-10 grid gap-3">
            {FEATURES.map((feature) => (
              <li
                key={feature.title}
                className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                  <feature.icon className="size-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">
                    {feature.title}
                  </span>
                  <span className="block text-[0.76rem] leading-relaxed text-primary-foreground/70">
                    {feature.text}
                  </span>
                </span>
              </li>
            ))}
          </ul>

          <p className="relative mt-auto flex items-center gap-2 pt-8 text-[0.7rem] text-primary-foreground/65">
            <ShieldCheck className="size-3.5" />
            Sesiones protegidas y contraseñas cifradas con scrypt.
          </p>
        </section>

        <section className="flex flex-1 flex-col px-5 py-8 sm:px-10 lg:max-w-[520px] lg:justify-center lg:px-4">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-2.5">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,var(--primary),color-mix(in_oklch,var(--chart-1)_55%,var(--primary)))] text-primary-foreground shadow-[var(--shadow-button)]">
                <Store className="size-5" />
              </span>
              <div>
                <p className="font-heading text-[0.98rem] leading-tight font-bold">
                  Mi Negocio
                </p>
                <p className="text-[0.62rem] font-medium tracking-[0.14em] text-muted-foreground uppercase">
                  ERP de tienda
                </p>
              </div>
            </div>
            <ThemeToggle compact />
          </div>

          <div className="hidden justify-end lg:flex">
            <ThemeToggle compact />
          </div>

          <div className="mt-4 lg:mt-8">
            <p className="text-[0.68rem] font-semibold tracking-[0.18em] text-primary uppercase">
              {eyebrow}
            </p>
            <h2 className="mt-2 font-heading text-3xl font-bold tracking-tight">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {subtitle}
            </p>
          </div>

          <div className="soft-card mt-7 rounded-[1.7rem] p-5 sm:p-6">
            {children}
          </div>
        </section>
      </div>
    </div>
  );
}
