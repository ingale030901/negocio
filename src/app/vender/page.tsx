import Link from "next/link";
import { Suspense } from "react";
import { History, ScanBarcode } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { getCashOpen, getCustomerLedger } from "@/lib/finance";
import { ensureInventorySetup } from "@/lib/inventory";
import { todayInputValue } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { Button } from "@/components/ui/button";
import { POSClient } from "./POSClient";

async function getPOSData() {
  try {
    await connection();
    const inventory = await ensureInventorySetup();
    const [products, ledger, cash, employees] = await Promise.all([
      prisma.product.findMany({
        include: { category: true, stockLevels: true },
        orderBy: { name: "asc" },
      }),
      getCustomerLedger(),
      getCashOpen(),
      prisma.employee.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, position: true },
      }),
    ]);

    return {
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        quantity:
          product.stockLevels.find(
            (level) => level.warehouseId === inventory.store.id
          )?.quantity ?? 0,
        minStock: product.minStock,
        costPrice: Number(product.costPrice),
        salePrice: Number(product.salePrice),
        currency: product.currency,
        category: product.category?.name ?? null,
      })),
      customers: ledger.rows.map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        balance: row.balance,
      })),
      employees,
      cashOpen: Boolean(cash),
      today: todayInputValue(),
    };
  } catch {
    return null;
  }
}

async function POSContent() {
  const data = await getPOSData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudo abrir el punto de venta"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  return (
    <POSClient
      products={data.products}
      customers={data.customers}
      employees={data.employees}
      cashOpen={data.cashOpen}
      today={data.today}
    />
  );
}

export default function POSPage() {
  return (
    <AppShell>
      <PageHeader
        icon={ScanBarcode}
        eyebrow="Caja registradora"
        title="Punto de venta"
        subtitle="Vende en segundos: elige productos, cobra y el inventario se actualiza solo."
        action={
          <Button asChild variant="outline">
            <Link href="/ventas">
              <History />
              Historial de ventas
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<LoadingState rows={3} />}>
        <POSContent />
      </Suspense>
    </AppShell>
  );
}
