import { Suspense } from "react";
import { Building2, ShoppingCart, Truck, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { movementTotal } from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { SuppliersClient } from "./SuppliersClient";

async function SuppliersContent() {
  let suppliers;
  try {
    await connection();
    suppliers = await prisma.supplier.findMany({
      orderBy: { name: "asc" },
      include: {
        movements: {
          where: { type: "PURCHASE" },
          include: { items: true },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        },
      },
    });
  } catch {
    return (
      <EmptyState
        title="No se pudieron cargar los proveedores"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const rows = suppliers.map((supplier) => {
    const totals = { CUP: 0, USD: 0 };
    for (const movement of supplier.movements) {
      if (movement.currency === "CUP" || movement.currency === "USD") {
        totals[movement.currency] += movementTotal(movement);
      }
    }
    return {
      id: supplier.id,
      name: supplier.name,
      contact: supplier.contact,
      phone: supplier.phone,
      notes: supplier.notes,
      purchases: supplier.movements.length,
      totals,
      lastPurchase: supplier.movements[0]?.date.toISOString() ?? null,
      recent: supplier.movements.slice(0, 5).map((movement) => ({
        id: movement.id,
        date: movement.date.toISOString(),
        currency: movement.currency,
        total: movementTotal(movement),
        items: movement.items.reduce((acc, item) => acc + item.quantity, 0),
      })),
    };
  });

  const totalPurchases = rows.reduce((acc, row) => acc + row.purchases, 0);
  const active = rows.filter((row) => row.purchases > 0).length;
  const totalCUP = rows.reduce((acc, row) => acc + row.totals.CUP, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Proveedores"
          value={String(rows.length)}
          icon={Truck}
          hint={`${active} con compras registradas`}
        />
        <StatCard
          label="Comprado en total (CUP)"
          value={formatMoney(totalCUP, "CUP")}
          icon={Wallet}
          tone="info"
          hint="Histórico de compras"
        />
        <StatCard
          label="Compras registradas"
          value={String(totalPurchases)}
          icon={ShoppingCart}
          hint="Entradas de mercancía"
        />
        <StatCard
          label="Sin compras aún"
          value={String(rows.length - active)}
          icon={Building2}
          tone={rows.length - active > 0 ? "warning" : "success"}
          hint="Proveedores nuevos"
        />
      </div>

      <SuppliersClient suppliers={rows} />
    </div>
  );
}

export default function SuppliersPage() {
  return (
    <AppShell>
      <PageHeader
        icon={Truck}
        eyebrow="Personas"
        title="Proveedores"
        subtitle="Guarda contactos y consulta cuánto has comprado a cada proveedor."
        action={<ExportButtons report="proveedores" />}
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <SuppliersContent />
      </Suspense>
    </AppShell>
  );
}
