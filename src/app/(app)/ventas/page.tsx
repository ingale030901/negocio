import Link from "next/link";
import { Suspense } from "react";
import { CircleDot, Plus, ScanBarcode } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { connection } from "next/server";
import { movementCost, movementTotal } from "@/lib/finance";
import { ensureInventorySetup } from "@/lib/inventory";
import { formatMoney } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { currentUsdToCupRate } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { Button } from "@/components/ui/button";
import { ExportButtons } from "@/components/export-buttons";
import { SalesHistory } from "./SalesHistory";

async function getSalesData() {
  try {
    await connection();
    const inventory = await ensureInventorySetup();
    const [sales, customers, products, usdToCupRate] = await Promise.all([
      prisma.movement.findMany({
        where: { type: "SALE" },
        include: {
          items: { include: { product: true } },
          customer: true,
          payments: true,
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      }),
      prisma.customer.findMany({ orderBy: { name: "asc" } }),
      prisma.product.findMany({
        orderBy: { name: "asc" },
        include: { stockLevels: true },
      }),
      currentUsdToCupRate(),
    ]);

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const activeSales = sales.filter((sale) => sale.status !== "CANCELLED");
    const monthSales = activeSales.filter((sale) => sale.date >= startOfMonth);
    const todaySales = activeSales.filter((sale) => sale.date >= startOfToday);

    const monthRevenue: Record<Currency, number> = { CUP: 0, USD: 0 };
    const monthProfit: Record<Currency, number> = { CUP: 0, USD: 0 };
    for (const sale of monthSales) {
      if (sale.currency === "CUP" || sale.currency === "USD") {
        monthRevenue[sale.currency] += movementTotal(sale);
        monthProfit[sale.currency] += movementTotal(sale) - movementCost(sale);
      }
    }
    const averageTicket =
      monthSales.length > 0 ? monthRevenue.CUP / monthSales.length : 0;

    const rows = sales.map((sale) => {
      const total = movementTotal(sale);
      const cost = movementCost(sale);
      return {
        id: sale.id,
        date: sale.date.toISOString(),
        currency: sale.currency,
        status: sale.status,
        notes: sale.notes,
        paymentMethod: sale.paymentMethod,
        paidAmount: Number(sale.paidAmount),
        customerId: sale.customerId,
        customerName: sale.customer?.name ?? null,
        employeeId: sale.employeeId,
        dueDate: sale.dueDate?.toISOString() ?? null,
        total,
        profit: total - cost,
        cost,
        due:
          sale.status === "CANCELLED"
            ? 0
            : Math.max(0, total - Number(sale.paidAmount)),
        payments: sale.payments.map((payment) => ({
          method: payment.method,
          cashAmount: payment.cashAmount,
          transferAmount: payment.transferAmount,
          cashPercent: payment.cashPercent,
          transferPercent: payment.transferPercent,
          usdAmount: payment.usdAmount,
          cupAmount: payment.cupAmount,
          exchangeRate: payment.exchangeRate,
        })),
        items: sale.items.map((item) => ({
          id: item.id,
          productId: item.productId,
          name: item.product.name,
          unit: item.product.unit,
          quantity: item.quantity,
          unitPrice: Number(item.unitPrice),
          unitCost: Number(item.unitCost),
        })),
      };
    });

    return {
      rows,
      customers: customers.map((customer) => ({
        id: customer.id,
        name: customer.name,
      })),
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        unit: product.unit,
        currency: product.currency,
        salePrice: Number(product.salePrice),
        costPrice: Number(product.costPrice),
        stock:
          product.stockLevels.find(
            (level) => level.warehouseId === inventory.store.id
          )?.quantity ?? 0,
      })),
      todayCount: todaySales.length,
      todayRevenue: todaySales.reduce(
        (acc, sale) => (sale.currency === "CUP" ? acc + movementTotal(sale) : acc),
        0
      ),
      monthCount: monthSales.length,
      monthRevenue,
      monthProfit,
      averageTicket,
      openCount: activeSales.filter((sale) => sale.status === "OPEN").length,
      openTotal: activeSales
        .filter(
          (sale) =>
            sale.status === "OPEN" &&
            (sale.currency === "CUP" || sale.currency === "USD")
        )
        .reduce((acc, sale) => acc + movementTotal(sale), 0),
      startOfToday: startOfToday.toISOString(),
      startOfMonth: startOfMonth.toISOString(),
      usdToCupRate,
    };
  } catch {
    return null;
  }
}

async function SalesContent() {
  const data = await getSalesData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudieron cargar las ventas"
        text="Revisa la conexión con la base de datos."
      />
    );
  }

  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Ventas de hoy"
          value={String(data.todayCount)}
          icon={ScanBarcode}
          hint={formatMoney(data.todayRevenue, "CUP")}
        />
        <StatCard
          label="Ventas del mes"
          value={String(data.monthCount)}
          icon={Plus}
          tone="success"
          hint={`${formatMoney(data.monthRevenue.CUP, "CUP")} · ${formatMoney(data.monthRevenue.USD, "USD")}`}
        />
        <StatCard
          label="Ganancia del mes"
          value={formatMoney(data.monthProfit.CUP, "CUP")}
          icon={Plus}
          tone={data.monthProfit.CUP >= 0 ? "success" : "danger"}
          hint={formatMoney(data.monthProfit.USD, "USD")}
        />
        <StatCard
          label="Órdenes abiertas"
          value={String(data.openCount)}
          icon={CircleDot}
          tone={data.openCount > 0 ? "warning" : "default"}
          hint={
            data.openCount > 0
              ? `${formatMoney(data.openTotal, "CUP")} por cobrar`
              : "Todas las ventas cobradas"
          }
        />
      </div>
      <SalesHistory
        sales={data.rows}
        products={data.products}
        customers={data.customers}
        startOfToday={data.startOfToday}
        startOfMonth={data.startOfMonth}
        usdToCupRate={data.usdToCupRate}
      />
    </>
  );
}

export default function SalesPage() {
  return (
    <AppShell>
      <PageHeader
        icon={ScanBarcode}
        eyebrow="Operaciones"
        title="Ventas"
        subtitle="Historial completo, órdenes abiertas, notas y devoluciones antes de cerrar el cobro."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ExportButtons report="ventas" />
            <Button asChild>
              <Link href="/vender">
                <Plus />
                Nueva venta
              </Link>
            </Button>
          </div>
        }
      />
      <Suspense fallback={<LoadingState rows={3} />}>
        <SalesContent />
      </Suspense>
    </AppShell>
  );
}
