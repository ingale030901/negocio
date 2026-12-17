import {
  getAnalytics,
  resolveAnalyticsPeriod,
} from "@/lib/analytics";
import { getRecentDailySummaries } from "@/lib/daily-summary";
import {
  getCashSessions,
  getCustomerLedger,
  movementCost,
  movementTotal,
} from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import {
  PAYMENT_METHOD_LABELS,
  SALE_STATUS_LABELS,
  type PaymentMethod,
  type SaleStatus,
} from "@/lib/types";
import type { ExportColumn, ExportDocument, ExportRow } from "./types";

function moneyColumn(
  key: string,
  label: string,
  currency: "CUP" | "USD",
  width = 13
): ExportColumn {
  return {
    key,
    label,
    format: "money",
    currency,
    align: "right",
    width,
  };
}

function moneyColumnByRow(
  key: string,
  label: string,
  currencyKey = "currency",
  width = 13
): ExportColumn {
  return {
    key,
    label,
    format: "money",
    currencyKey,
    align: "right",
    width,
  };
}

function sumMoney(rows: { currency: string; amount: number }[]) {
  const totals = { CUP: 0, USD: 0 };
  for (const row of rows) {
    if (row.currency === "CUP") totals.CUP += Number(row.amount) || 0;
    if (row.currency === "USD") totals.USD += Number(row.amount) || 0;
  }
  return totals;
}

const DAILY_KIND_LABELS: Record<string, string> = {
  SALE: "Venta",
  COLLECTION: "Cobro",
  PURCHASE: "Compra",
  EXPENSE: "Gasto",
};

export async function buildDailySummaryExport(): Promise<ExportDocument> {
  const [summaries, cash] = await Promise.all([
    getRecentDailySummaries(400),
    getCashSessions(),
  ]);

  const salesTotals = sumMoney(
    summaries.map((row) => ({ currency: "CUP", amount: row.salesTotalCUP })).concat(
      summaries.map((row) => ({ currency: "USD", amount: row.salesTotalUSD }))
    )
  );
  const collectionsTotals = sumMoney(
    summaries
      .map((row) => ({ currency: "CUP", amount: row.collectionsCUP }))
      .concat(
        summaries.map((row) => ({ currency: "USD", amount: row.collectionsUSD }))
      )
  );

  const summaryRows: ExportRow[] = summaries.map((row) => ({
    date: row.date,
    sessionsClosed: row.sessionsClosed,
    salesCount: row.salesCount,
    purchasesCount: row.purchasesCount,
    expensesCount: row.expensesCount,
    paymentsCount: row.paymentsCount,
    salesTotalCUP: row.salesTotalCUP,
    salesTotalUSD: row.salesTotalUSD,
    purchasesTotalCUP: row.purchasesTotalCUP,
    purchasesTotalUSD: row.purchasesTotalUSD,
    expensesTotalCUP: row.expensesTotalCUP,
    expensesTotalUSD: row.expensesTotalUSD,
    collectionsCUP: row.collectionsCUP,
    collectionsUSD: row.collectionsUSD,
    countedCUP: row.countedCUP,
    countedUSD: row.countedUSD,
    differenceCUP: row.differenceCUP,
    differenceUSD: row.differenceUSD,
  }));

  const lineRows: ExportRow[] = summaries.flatMap((summary) =>
    summary.lines.map((line) => ({
      date: summary.date,
      kind: DAILY_KIND_LABELS[line.kind] ?? line.kind,
      method:
        PAYMENT_METHOD_LABELS[line.method as PaymentMethod] ?? line.method,
      currency: line.currency,
      amount: line.amount,
    }))
  );

  const denominationRows: ExportRow[] = cash.sessions.flatMap((session) =>
    session.summary.denominations.map((row) => ({
      openedAt: session.openedAt,
      closedAt: session.closedAt,
      employee: session.employeeName ?? "",
      currency: row.currency,
      denomination: row.denomination,
      quantity: row.quantity,
      subtotal: row.subtotal,
      status: session.closedAt
        ? session.autoClosed
          ? "Cerrada automáticamente"
          : "Cerrada"
        : "Abierta",
    }))
  );

  return {
    slug: "resumen-diario",
    title: "Resumen diario y cierres",
    subtitle: "Totales consolidados por día, métodos de pago y conteo de billetes",
    summary: [
      { label: "Días resumidos", value: String(summaries.length) },
      { label: "Ventas acumuladas CUP", value: formatMoney(salesTotals.CUP, "CUP") },
      { label: "Ventas acumuladas USD", value: formatMoney(salesTotals.USD, "USD") },
      {
        label: "Cobros acumulados CUP",
        value: formatMoney(collectionsTotals.CUP, "CUP"),
      },
      {
        label: "Cobros acumulados USD",
        value: formatMoney(collectionsTotals.USD, "USD"),
      },
      { label: "Sesiones de caja", value: String(cash.sessions.length) },
    ],
    tables: [
      {
        name: "Resumen diario",
        title: "Resumen diario",
        columns: [
          { key: "date", label: "Fecha", format: "date", width: 11 },
          { key: "sessionsClosed", label: "Cierres", format: "integer", align: "right", width: 8 },
          { key: "salesCount", label: "Ventas", format: "integer", align: "right", width: 8 },
          { key: "purchasesCount", label: "Compras", format: "integer", align: "right", width: 9 },
          { key: "expensesCount", label: "Gastos", format: "integer", align: "right", width: 8 },
          { key: "paymentsCount", label: "Cobros", format: "integer", align: "right", width: 8 },
          moneyColumn("salesTotalCUP", "Ventas CUP", "CUP"),
          moneyColumn("salesTotalUSD", "Ventas USD", "USD"),
          moneyColumn("purchasesTotalCUP", "Compras CUP", "CUP"),
          moneyColumn("purchasesTotalUSD", "Compras USD", "USD"),
          moneyColumn("expensesTotalCUP", "Gastos CUP", "CUP"),
          moneyColumn("expensesTotalUSD", "Gastos USD", "USD"),
          moneyColumn("collectionsCUP", "Cobros CUP", "CUP"),
          moneyColumn("collectionsUSD", "Cobros USD", "USD"),
          moneyColumn("countedCUP", "Contado CUP", "CUP"),
          moneyColumn("countedUSD", "Contado USD", "USD"),
          moneyColumn("differenceCUP", "Diferencia CUP", "CUP"),
          moneyColumn("differenceUSD", "Diferencia USD", "USD"),
        ],
        rows: summaryRows,
      },
      {
        name: "Desglose por metodo",
        title: "Desglose por método de pago",
        columns: [
          { key: "date", label: "Fecha", format: "date", width: 11 },
          { key: "kind", label: "Tipo", width: 11 },
          { key: "method", label: "Método", width: 16 },
          { key: "currency", label: "Moneda", width: 9 },
          moneyColumnByRow("amount", "Importe", "currency", 14),
        ],
        rows: lineRows,
      },
      {
        name: "Conteo de billetes",
        title: "Conteo de billetes por sesión",
        columns: [
          { key: "openedAt", label: "Apertura", format: "datetime", width: 16 },
          { key: "closedAt", label: "Cierre", format: "datetime", width: 16 },
          { key: "status", label: "Estado", width: 18 },
          { key: "employee", label: "Responsable", width: 18 },
          { key: "currency", label: "Moneda", width: 9 },
          { key: "denomination", label: "Denominación", format: "number", align: "right", width: 12 },
          { key: "quantity", label: "Cantidad", format: "integer", align: "right", width: 10 },
          moneyColumnByRow("subtotal", "Subtotal", "currency", 13),
        ],
        rows: denominationRows,
      },
    ],
    notes: [
      "El resumen diario se actualiza automáticamente con ventas, cobros, gastos, compras y cierres de caja.",
      "Las diferencias negativas indican faltante en caja y las positivas sobrante al cierre.",
    ],
  };
}

export async function buildPeriodReportExport(
  searchParams: URLSearchParams
): Promise<ExportDocument> {
  const periodParam = searchParams.get("periodo") ?? undefined;
  const periodInfo = resolveAnalyticsPeriod(periodParam);
  const periodKey = periodInfo.key as string;
  const [analytics, reports] = await Promise.all([
    getAnalytics(periodKey),
    import("@/lib/reports").then((mod) => mod.getReports()),
  ]);

  const current = analytics.current;
  const previous = analytics.previous;
  const change = analytics.change;

  const indicatorRows: ExportRow[] = [
    {
      metric: "Ventas",
      CUP: current.CUP.revenue,
      USD: current.USD.revenue,
      prevCUP: previous.CUP.revenue,
      prevUSD: previous.USD.revenue,
      changeCUP: change.revenue.CUP,
      changeUSD: change.revenue.USD,
    },
    {
      metric: "Costo de ventas",
      CUP: current.CUP.cost,
      USD: current.USD.cost,
      prevCUP: previous.CUP.cost,
      prevUSD: previous.USD.cost,
    },
    {
      metric: "Ganancia bruta",
      CUP: current.CUP.profit,
      USD: current.USD.profit,
      prevCUP: previous.CUP.profit,
      prevUSD: previous.USD.profit,
      changeCUP: change.profit.CUP,
      changeUSD: change.profit.USD,
    },
    {
      metric: "Pérdidas",
      CUP: current.CUP.losses,
      USD: current.USD.losses,
      prevCUP: previous.CUP.losses,
      prevUSD: previous.USD.losses,
      changeCUP: change.losses.CUP,
      changeUSD: change.losses.USD,
    },
    {
      metric: "Gastos",
      CUP: current.CUP.expenses,
      USD: current.USD.expenses,
      prevCUP: previous.CUP.expenses,
      prevUSD: previous.USD.expenses,
      changeCUP: change.expenses.CUP,
      changeUSD: change.expenses.USD,
    },
    {
      metric: "Impuestos",
      CUP: current.CUP.taxes,
      USD: current.USD.taxes,
      prevCUP: previous.CUP.taxes,
      prevUSD: previous.USD.taxes,
    },
    {
      metric: "Ganancia neta",
      CUP: current.CUP.net,
      USD: current.USD.net,
      prevCUP: previous.CUP.net,
      prevUSD: previous.USD.net,
      changeCUP: change.net.CUP,
      changeUSD: change.net.USD,
    },
    {
      metric: "Unidades vendidas",
      CUP: current.CUP.units,
      USD: current.USD.units,
      prevCUP: previous.CUP.units,
      prevUSD: previous.USD.units,
    },
    {
      metric: "Cantidad de ventas",
      CUP: current.CUP.count,
      USD: current.USD.count,
      prevCUP: previous.CUP.count,
      prevUSD: previous.USD.count,
    },
    {
      metric: "Ticket promedio",
      CUP: current.CUP.avgTicket,
      USD: current.USD.avgTicket,
      prevCUP: previous.CUP.avgTicket,
      prevUSD: previous.USD.avgTicket,
      changeCUP: change.avgTicket.CUP,
      changeUSD: change.avgTicket.USD,
    },
    {
      metric: "Margen bruto (%)",
      CUP: current.CUP.margin,
      USD: current.USD.margin,
      prevCUP: previous.CUP.margin,
      prevUSD: previous.USD.margin,
    },
  ];

  const paymentRows: ExportRow[] = (["CUP", "USD"] as const).map((currency) => {
    const methods = analytics.paymentMix[currency];
    const total = Object.values(methods).reduce((acc, value) => acc + value, 0);
    return {
      currency,
      CASH: methods.CASH,
      TRANSFER: methods.TRANSFER,
      CREDIT: methods.CREDIT,
      MIXED: methods.MIXED,
      DUAL: methods.DUAL,
      total,
    };
  });

  const topProductRows: ExportRow[] = analytics.topProducts.map((product) => ({
    name: product.name,
    unit: product.unit ?? "",
    currency: product.currency,
    quantity: product.quantity,
    revenue: product.revenue,
    cost: product.cost,
    profit: product.profit,
    margin: product.margin,
    share: product.share,
  }));

  const warehouseRows: ExportRow[] = analytics.warehouseSnapshots.map((row) => ({
    name: row.name,
    type: row.type,
    references: row.references,
    units: row.units,
    lowStock: row.lowStock,
    valueCUP: row.valueCUP,
    valueUSD: row.valueUSD,
  }));

  const lowStockRows: ExportRow[] = analytics.lowStock.map((product) => ({
    name: product.name,
    unit: product.unit ?? "",
    currency: product.currency,
    quantity: product.quantity,
    minStock: product.minStock,
  }));

  const expiringRows: ExportRow[] = analytics.expiring.map((product) => ({
    name: product.name,
    unit: product.unit ?? "",
    currency: product.currency,
    quantity: product.quantity,
    value: product.value,
    days: product.days,
  }));

  const deadStockRows: ExportRow[] = analytics.deadStock.map((product) => ({
    name: product.name,
    unit: product.unit ?? "",
    currency: product.currency,
    quantity: product.quantity,
    costPrice: product.costPrice,
    value: product.value,
    lastSale: product.lastSale,
    daysSinceSale: product.daysSinceSale,
  }));

  const debtorRows: ExportRow[] = analytics.receivables.debtors.map((debtor) => ({
    name: debtor.name,
    phone: debtor.phone ?? "",
    balanceCUP: debtor.balanceCUP,
    balanceUSD: debtor.balanceUSD,
    overdueCUP: debtor.overdueCUP,
    overdueUSD: debtor.overdueUSD,
    overdueCount: debtor.overdueCount,
    oldestDue: debtor.oldestDue,
    nextDue: debtor.nextDue,
    lastActivity: debtor.lastActivity,
  }));

  const expenseCategoryRows: ExportRow[] = analytics.expenseByCategory.map(
    (row) => ({ category: row.category, CUP: row.CUP, USD: row.USD })
  );

  const weekdayRows: ExportRow[] = analytics.weekday.map((row) => ({
    label: row.label,
    count: row.count,
    CUP: row.CUP,
    USD: row.USD,
  }));

  const bucketRows = (buckets: typeof reports.weeks): ExportRow[] =>
    buckets.flatMap((bucket) =>
      (["CUP", "USD"] as const)
        .filter((currency) => bucket.byCurrency[currency].activity)
        .map((currency) => {
          const totals = bucket.byCurrency[currency];
          return {
            label: bucket.label,
            currency,
            revenue: totals.revenue,
            cost: totals.cost,
            expenses: totals.expenses,
            taxes: totals.taxes,
            losses: totals.losses,
            purchases: totals.purchases,
            net: totals.net,
          };
        })
    );

  const pendingTaxes = await prisma.tax.findMany({
    where: { status: "PENDING" },
    orderBy: { dueDate: "asc" },
  });
  const taxRows: ExportRow[] = pendingTaxes.map((tax) => ({
    name: tax.name,
    currency: tax.currency,
    amount: Number(tax.amount),
    dueDate: tax.dueDate,
    frequency: tax.frequency,
    status: tax.dueDate < new Date() ? "Vencido" : "Pendiente",
  }));

  const insightRows: ExportRow[] = analytics.insights.map((insight) => ({
    tone:
      insight.tone === "danger"
        ? "Crítico"
        : insight.tone === "warning"
          ? "Atención"
          : insight.tone === "success"
            ? "Positivo"
            : "Información",
    title: insight.title,
    text: insight.text,
  }));

  const rangeLabel = periodInfo.rangeLabel;
  const totalSalesCount = current.CUP.count + current.USD.count;

  return {
    slug: `reporte-${periodKey}`,
    title: "Reporte integral del período",
    subtitle: `${periodInfo.label} · ${rangeLabel} · Comparado con ${periodInfo.previousLabel.toLowerCase()}`,
    summary: [
      { label: "Período", value: `${periodInfo.label} (${rangeLabel})` },
      { label: "Ventas registradas", value: String(totalSalesCount) },
      {
        label: "Ventas CUP",
        value: formatMoney(current.CUP.revenue, "CUP"),
      },
      {
        label: "Ventas USD",
        value: formatMoney(current.USD.revenue, "USD"),
      },
      {
        label: "Ganancia neta CUP",
        value: formatMoney(current.CUP.net, "CUP"),
      },
      {
        label: "Ganancia neta USD",
        value: formatMoney(current.USD.net, "USD"),
      },
      {
        label: "Margen bruto CUP",
        value: `${current.CUP.margin.toFixed(1)}%`,
      },
      {
        label: "Valor inventario",
        value: `${formatMoney(analytics.inventory.value.CUP, "CUP")} · ${formatMoney(
          analytics.inventory.value.USD,
          "USD"
        )}`,
      },
    ],
    tables: [
      {
        name: "Indicadores",
        title: "Indicadores del período",
        columns: [
          { key: "metric", label: "Indicador", width: 22 },
          moneyColumn("CUP", "Actual CUP", "CUP"),
          moneyColumn("USD", "Actual USD", "USD"),
          moneyColumn("prevCUP", "Anterior CUP", "CUP"),
          moneyColumn("prevUSD", "Anterior USD", "USD"),
          { key: "changeCUP", label: "Cambio CUP (%)", format: "number", align: "right", width: 14 },
          { key: "changeUSD", label: "Cambio USD (%)", format: "number", align: "right", width: 14 },
        ],
        rows: indicatorRows,
      },
      {
        name: "Metodos de pago",
        title: "Métodos de pago del período",
        columns: [
          { key: "currency", label: "Moneda", width: 9 },
          moneyColumnByRow("CASH", "Efectivo"),
          moneyColumnByRow("TRANSFER", "Transferencia"),
          moneyColumnByRow("CREDIT", "Fiado"),
          moneyColumnByRow("MIXED", "Mixto"),
          moneyColumnByRow("DUAL", "Doble moneda"),
          moneyColumnByRow("total", "Total"),
        ],
        rows: paymentRows,
      },
      {
        name: "Top productos",
        title: "Productos con más ingresos",
        columns: [
          { key: "name", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "currency", label: "Moneda", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          moneyColumnByRow("revenue", "Ingresos"),
          moneyColumnByRow("cost", "Costo"),
          moneyColumnByRow("profit", "Ganancia"),
          { key: "margin", label: "Margen (%)", format: "number", align: "right", width: 11 },
          { key: "share", label: "Participación (%)", format: "number", align: "right", width: 14 },
        ],
        rows: topProductRows,
      },
      {
        name: "Almacenes",
        title: "Inventario por almacén",
        columns: [
          { key: "name", label: "Almacén", width: 24 },
          { key: "type", label: "Tipo", width: 12 },
          { key: "references", label: "Referencias", format: "integer", align: "right", width: 11 },
          { key: "units", label: "Unidades", format: "number", align: "right", width: 10 },
          { key: "lowStock", label: "Stock bajo", format: "integer", align: "right", width: 10 },
          moneyColumn("valueCUP", "Valor CUP", "CUP"),
          moneyColumn("valueUSD", "Valor USD", "USD"),
        ],
        rows: warehouseRows,
      },
      {
        name: "Stock bajo",
        title: "Productos con stock bajo",
        columns: [
          { key: "name", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "currency", label: "Moneda", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          { key: "minStock", label: "Mínimo", format: "number", align: "right", width: 10 },
        ],
        rows: lowStockRows,
      },
      {
        name: "Por vencer",
        title: "Productos próximos a vencer (30 días)",
        columns: [
          { key: "name", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "currency", label: "Moneda", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          moneyColumnByRow("value", "Valor"),
          { key: "days", label: "Días", format: "integer", align: "right", width: 8 },
        ],
        rows: expiringRows,
      },
      {
        name: "Stock muerto",
        title: "Productos sin rotación",
        columns: [
          { key: "name", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "currency", label: "Moneda", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          moneyColumnByRow("costPrice", "Costo unitario"),
          moneyColumnByRow("value", "Valor"),
          { key: "lastSale", label: "Última venta", format: "date", width: 12 },
          { key: "daysSinceSale", label: "Días sin venta", format: "integer", align: "right", width: 12 },
        ],
        rows: deadStockRows,
      },
      {
        name: "Cartera",
        title: "Cuentas por cobrar",
        columns: [
          { key: "name", label: "Cliente", width: 24 },
          { key: "phone", label: "Teléfono", width: 14 },
          moneyColumn("balanceCUP", "Saldo CUP", "CUP"),
          moneyColumn("balanceUSD", "Saldo USD", "USD"),
          moneyColumn("overdueCUP", "Vencido CUP", "CUP"),
          moneyColumn("overdueUSD", "Vencido USD", "USD"),
          { key: "overdueCount", label: "Vencidas", format: "integer", align: "right", width: 9 },
          { key: "oldestDue", label: "Vencimiento más antiguo", format: "date", width: 14 },
          { key: "nextDue", label: "Próximo vencimiento", format: "date", width: 14 },
          { key: "lastActivity", label: "Última actividad", format: "datetime", width: 16 },
        ],
        rows: debtorRows,
      },
      {
        name: "Resumen semanal",
        title: "Detalle por semana",
        columns: [
          { key: "label", label: "Semana", width: 22 },
          { key: "currency", label: "Moneda", width: 9 },
          moneyColumnByRow("revenue", "Ventas"),
          moneyColumnByRow("cost", "Costo"),
          moneyColumnByRow("expenses", "Gastos"),
          moneyColumnByRow("taxes", "Impuestos"),
          moneyColumnByRow("losses", "Pérdidas"),
          moneyColumnByRow("purchases", "Compras"),
          moneyColumnByRow("net", "Ganancia neta"),
        ],
        rows: bucketRows(reports.weeks),
      },
      {
        name: "Resumen mensual",
        title: "Detalle por mes",
        columns: [
          { key: "label", label: "Mes", width: 22 },
          { key: "currency", label: "Moneda", width: 9 },
          moneyColumnByRow("revenue", "Ventas"),
          moneyColumnByRow("cost", "Costo"),
          moneyColumnByRow("expenses", "Gastos"),
          moneyColumnByRow("taxes", "Impuestos"),
          moneyColumnByRow("losses", "Pérdidas"),
          moneyColumnByRow("purchases", "Compras"),
          moneyColumnByRow("net", "Ganancia neta"),
        ],
        rows: bucketRows(reports.months),
      },
      {
        name: "Gastos por categoria",
        title: "Gastos por categoría",
        columns: [
          { key: "category", label: "Categoría", width: 24 },
          moneyColumn("CUP", "CUP", "CUP"),
          moneyColumn("USD", "USD", "USD"),
        ],
        rows: expenseCategoryRows,
      },
      {
        name: "Ventas por dia",
        title: "Ventas por día de la semana (90 días)",
        columns: [
          { key: "label", label: "Día", width: 16 },
          { key: "count", label: "Ventas", format: "integer", align: "right", width: 10 },
          moneyColumn("CUP", "CUP", "CUP"),
          moneyColumn("USD", "USD", "USD"),
        ],
        rows: weekdayRows,
      },
      {
        name: "Impuestos pendientes",
        title: "Impuestos pendientes",
        columns: [
          { key: "name", label: "Impuesto", width: 26 },
          { key: "currency", label: "Moneda", width: 9 },
          moneyColumnByRow("amount", "Importe"),
          { key: "dueDate", label: "Vencimiento", format: "date", width: 12 },
          { key: "frequency", label: "Frecuencia", width: 12 },
          { key: "status", label: "Estado", width: 11 },
        ],
        rows: taxRows,
      },
      {
        name: "Puntos clave",
        title: "Alertas y recomendaciones",
        columns: [
          { key: "tone", label: "Nivel", width: 12 },
          { key: "title", label: "Título", width: 24 },
          { key: "text", label: "Detalle", width: 70 },
        ],
        rows: insightRows,
      },
    ],
    notes: [
      "El reporte integral resume el período seleccionado y compara con el tramo anterior.",
      "Los métodos mixtos y de doble moneda se reparten entre efectivo y transferencia según lo recaudado.",
    ],
  };
}

export async function buildSalesExport(): Promise<ExportDocument> {
  const sales = await prisma.movement.findMany({
    where: { type: "SALE" },
    include: {
      items: { include: { product: { select: { name: true, unit: true } } } },
      customer: { select: { name: true } },
      employee: { select: { name: true } },
      payments: true,
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const rows: ExportRow[] = [];
  const itemRows: ExportRow[] = [];
  const totals = {
    CUP: 0,
    USD: 0,
    profitCUP: 0,
    profitUSD: 0,
    dueCUP: 0,
    dueUSD: 0,
    count: 0,
  };

  for (const sale of sales) {
    const total = movementTotal(sale);
    const cost = movementCost(sale);
    const profit = total - cost;
    const paid = Number(sale.paidAmount);
    const due = sale.status === "CANCELLED" ? 0 : Math.max(0, total - paid);
    const methodLabel =
      PAYMENT_METHOD_LABELS[sale.paymentMethod as PaymentMethod] ??
      sale.paymentMethod;
    const productsSummary = sale.items
      .map(
        (item) =>
          `${item.quantity} × ${item.product.name}${
            item.product.unit ? ` (${item.product.unit})` : ""
          }`
      )
      .join("; ");

    if (sale.status !== "CANCELLED") {
      totals.count += 1;
      if (sale.currency === "CUP") {
        totals.CUP += total;
        totals.profitCUP += profit;
        totals.dueCUP += due;
      } else if (sale.currency === "USD") {
        totals.USD += total;
        totals.profitUSD += profit;
        totals.dueUSD += due;
      }
    }

    rows.push({
      date: sale.date,
      status:
        SALE_STATUS_LABELS[sale.status as SaleStatus] ?? sale.status,
      customer: sale.customer?.name ?? "Consumidor final",
      employee: sale.employee?.name ?? "",
      currency: sale.currency,
      method: methodLabel,
      total,
      paid,
      due,
      profit,
      products: productsSummary,
      notes: sale.notes ?? "",
    });

    for (const item of sale.items) {
      itemRows.push({
        date: sale.date,
        customer: sale.customer?.name ?? "Consumidor final",
        currency: sale.currency,
        method: methodLabel,
        product: item.product.name,
        unit: item.product.unit ?? "",
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        unitCost: Number(item.unitCost),
        subtotal: item.quantity * Number(item.unitPrice),
        profit:
          item.quantity * (Number(item.unitPrice) - Number(item.unitCost)),
      });
    }
  }

  return {
    slug: "ventas",
    title: "Historial de ventas",
    subtitle: "Ventas registradas, productos vendidos, cobros y ganancias",
    summary: [
      { label: "Ventas activas", value: String(totals.count) },
      { label: "Total vendido CUP", value: formatMoney(totals.CUP, "CUP") },
      { label: "Total vendido USD", value: formatMoney(totals.USD, "USD") },
      { label: "Ganancia CUP", value: formatMoney(totals.profitCUP, "CUP") },
      { label: "Ganancia USD", value: formatMoney(totals.profitUSD, "USD") },
      { label: "Pendiente de cobro CUP", value: formatMoney(totals.dueCUP, "CUP") },
      { label: "Pendiente de cobro USD", value: formatMoney(totals.dueUSD, "USD") },
    ],
    tables: [
      {
        name: "Ventas",
        title: "Ventas",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "status", label: "Estado", width: 12 },
          { key: "customer", label: "Cliente", width: 22 },
          { key: "employee", label: "Vendedor", width: 16 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "method", label: "Método", width: 14 },
          moneyColumnByRow("total", "Total"),
          moneyColumnByRow("paid", "Pagado"),
          moneyColumnByRow("due", "Pendiente"),
          moneyColumnByRow("profit", "Ganancia"),
          { key: "products", label: "Productos", width: 42 },
          { key: "notes", label: "Notas", width: 24 },
        ],
        rows,
      },
      {
        name: "Detalle de productos",
        title: "Detalle de productos vendidos",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "customer", label: "Cliente", width: 22 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "method", label: "Método", width: 14 },
          { key: "product", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          moneyColumnByRow("unitPrice", "Precio unitario"),
          moneyColumnByRow("unitCost", "Costo unitario"),
          moneyColumnByRow("subtotal", "Subtotal"),
          moneyColumnByRow("profit", "Ganancia"),
        ],
        rows: itemRows,
      },
    ],
    notes: [
      "Las ventas canceladas se muestran con estado Cancelada y no suman a los totales.",
      "El pendiente corresponde al saldo no pagado de la venta; los abonos registrados en Clientes se reflejan en la cartera.",
    ],
  };
}

export async function buildCustomersExport(): Promise<ExportDocument> {
  const ledger = await getCustomerLedger();

  const cardRows: ExportRow[] = [];
  const creditRows: ExportRow[] = [];
  const paymentRows: ExportRow[] = [];

  for (const customer of ledger.rows) {
    cardRows.push({
      name: customer.name,
      phone: customer.phone ?? "",
      address: customer.address ?? "",
      salesCount: customer.sales.length,
      totalCreditCUP: customer.totalCredit.CUP,
      totalCreditUSD: customer.totalCredit.USD,
      totalPaidCUP: customer.totalPaid.CUP,
      totalPaidUSD: customer.totalPaid.USD,
      balanceCUP: customer.balance.CUP,
      balanceUSD: customer.balance.USD,
      lastActivity: customer.lastActivity,
      notes: customer.notes ?? "",
    });

    for (const sale of customer.sales) {
      creditRows.push({
        date: sale.date,
        customer: customer.name,
        currency: sale.currency,
        status: SALE_STATUS_LABELS[sale.status as SaleStatus] ?? sale.status,
        total: sale.total,
        paidAmount: sale.paidAmount,
        balance: Math.max(0, sale.total - sale.paidAmount),
      });
    }

    for (const payment of customer.payments) {
      paymentRows.push({
        date: payment.date,
        customer: customer.name,
        currency: payment.currency,
        method:
          PAYMENT_METHOD_LABELS[payment.method as PaymentMethod] ??
          payment.method,
        amount: payment.amount,
        notes: payment.notes ?? "",
      });
    }
  }

  return {
    slug: "clientes",
    title: "Clientes y fiados",
    subtitle: "Cartera, ventas a crédito y abonos registrados",
    summary: [
      { label: "Clientes registrados", value: String(ledger.rows.length) },
      { label: "Clientes con deuda", value: String(ledger.debtors) },
      { label: "Por cobrar CUP", value: formatMoney(ledger.totals.CUP, "CUP") },
      { label: "Por cobrar USD", value: formatMoney(ledger.totals.USD, "USD") },
    ],
    tables: [
      {
        name: "Cartera",
        title: "Cartera de clientes",
        columns: [
          { key: "name", label: "Cliente", width: 24 },
          { key: "phone", label: "Teléfono", width: 14 },
          { key: "address", label: "Dirección", width: 24 },
          { key: "salesCount", label: "Fiados", format: "integer", align: "right", width: 8 },
          moneyColumn("totalCreditCUP", "Fiado CUP", "CUP"),
          moneyColumn("totalCreditUSD", "Fiado USD", "USD"),
          moneyColumn("totalPaidCUP", "Abonado CUP", "CUP"),
          moneyColumn("totalPaidUSD", "Abonado USD", "USD"),
          moneyColumn("balanceCUP", "Saldo CUP", "CUP"),
          moneyColumn("balanceUSD", "Saldo USD", "USD"),
          { key: "lastActivity", label: "Última actividad", format: "datetime", width: 16 },
          { key: "notes", label: "Notas", width: 24 },
        ],
        rows: cardRows,
        totalsRow: {
          name: "TOTAL",
          balanceCUP: ledger.totals.CUP,
          balanceUSD: ledger.totals.USD,
        },
      },
      {
        name: "Ventas a credito",
        title: "Ventas a crédito",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "customer", label: "Cliente", width: 24 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "status", label: "Estado", width: 12 },
          moneyColumnByRow("total", "Total"),
          moneyColumnByRow("paidAmount", "Adelanto"),
          moneyColumnByRow("balance", "Saldo"),
        ],
        rows: creditRows,
      },
      {
        name: "Abonos",
        title: "Abonos de clientes",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "customer", label: "Cliente", width: 24 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "method", label: "Método", width: 14 },
          moneyColumnByRow("amount", "Importe"),
          { key: "notes", label: "Notas", width: 30 },
        ],
        rows: paymentRows,
      },
    ],
    notes: [
      "El saldo pendiente descuenta los abonos registrados desde el módulo de Clientes.",
    ],
  };
}

export async function buildCashExport(): Promise<ExportDocument> {
  const { sessions, open } = await getCashSessions();

  const sessionRows: ExportRow[] = sessions.map((session) => ({
    openedAt: session.openedAt,
    closedAt: session.closedAt,
    status: session.closedAt
      ? session.autoClosed
        ? "Cerrada automáticamente"
        : "Cerrada"
      : "Abierta",
    employee: session.employeeName ?? "",
    shift: session.shiftLabel ?? "",
    openingCUP: session.summary.opening.CUP,
    openingUSD: session.summary.opening.USD,
    expectedCUP: session.summary.expected.CUP,
    expectedUSD: session.summary.expected.USD,
    countedCUP: session.summary.counted?.CUP ?? null,
    countedUSD: session.summary.counted?.USD ?? null,
    differenceCUP: session.summary.difference?.CUP ?? null,
    differenceUSD: session.summary.difference?.USD ?? null,
    salesCount: session.summary.salesCount,
    purchasesCount: session.summary.purchasesCount,
    expensesCount: session.summary.expensesCount,
    paymentsCount: session.summary.paymentsCount,
    notes: session.notes ?? "",
  }));

  const detailRows: ExportRow[] = sessions.map((session) => ({
    openedAt: session.openedAt,
    closedAt: session.closedAt,
    salesCashCUP: session.summary.salesCash.CUP,
    salesCashUSD: session.summary.salesCash.USD,
    salesTransferCUP: session.summary.salesTransfer.CUP,
    salesTransferUSD: session.summary.salesTransfer.USD,
    salesMixedCUP: session.summary.salesMixed.CUP,
    salesMixedUSD: session.summary.salesMixed.USD,
    salesDualCUP: session.summary.salesDual.CUP,
    salesDualUSD: session.summary.salesDual.USD,
    creditDownpaymentsCUP: session.summary.creditDownpayments.CUP,
    creditDownpaymentsUSD: session.summary.creditDownpayments.USD,
    purchasesCashCUP: session.summary.purchasesCash.CUP,
    purchasesCashUSD: session.summary.purchasesCash.USD,
    expensesCashCUP: session.summary.expensesCash.CUP,
    expensesCashUSD: session.summary.expensesCash.USD,
    collectionsCashCUP: session.summary.collectionsCash.CUP,
    collectionsCashUSD: session.summary.collectionsCash.USD,
  }));

  const denominationRows: ExportRow[] = sessions.flatMap((session) =>
    session.summary.denominations.map((row) => ({
      openedAt: session.openedAt,
      closedAt: session.closedAt,
      employee: session.employeeName ?? "",
      currency: row.currency,
      denomination: row.denomination,
      quantity: row.quantity,
      subtotal: row.subtotal,
    }))
  );

  const closed = sessions.find((session) => session.closedAt !== null);
  return {
    slug: "caja",
    title: "Histórico de caja y cierres",
    subtitle: "Sesiones, arqueo por método de pago y conteo de billetes",
    summary: [
      { label: "Sesiones registradas", value: String(sessions.length) },
      {
        label: "Caja abierta",
        value: open ? formatMoney(open.summary.expected.CUP, "CUP") : "No",
      },
      {
        label: "Esperado USD (caja abierta)",
        value: open ? formatMoney(open.summary.expected.USD, "USD") : "—",
      },
      {
        label: "Último cierre",
        value: closed?.closedAt
          ? `${formatMoney(closed.summary.counted?.CUP ?? 0, "CUP")} · ${formatMoney(
              closed.summary.counted?.USD ?? 0,
              "USD"
            )}`
          : "Sin cierres",
      },
    ],
    tables: [
      {
        name: "Sesiones",
        title: "Sesiones de caja",
        columns: [
          { key: "openedAt", label: "Apertura", format: "datetime", width: 16 },
          { key: "closedAt", label: "Cierre", format: "datetime", width: 16 },
          { key: "status", label: "Estado", width: 18 },
          { key: "employee", label: "Responsable", width: 18 },
          { key: "shift", label: "Turno", width: 14 },
          moneyColumn("openingCUP", "Fondo CUP", "CUP"),
          moneyColumn("openingUSD", "Fondo USD", "USD"),
          moneyColumn("expectedCUP", "Esperado CUP", "CUP"),
          moneyColumn("expectedUSD", "Esperado USD", "USD"),
          moneyColumn("countedCUP", "Contado CUP", "CUP"),
          moneyColumn("countedUSD", "Contado USD", "USD"),
          moneyColumn("differenceCUP", "Diferencia CUP", "CUP"),
          moneyColumn("differenceUSD", "Diferencia USD", "USD"),
          { key: "salesCount", label: "Ventas", format: "integer", align: "right", width: 8 },
          { key: "purchasesCount", label: "Compras", format: "integer", align: "right", width: 8 },
          { key: "expensesCount", label: "Gastos", format: "integer", align: "right", width: 8 },
          { key: "paymentsCount", label: "Cobros", format: "integer", align: "right", width: 8 },
          { key: "notes", label: "Notas", width: 22 },
        ],
        rows: sessionRows,
      },
      {
        name: "Detalle por metodo",
        title: "Detalle de recaudación por método",
        columns: [
          { key: "openedAt", label: "Apertura", format: "datetime", width: 16 },
          { key: "closedAt", label: "Cierre", format: "datetime", width: 16 },
          moneyColumn("salesCashCUP", "Efectivo ventas CUP", "CUP"),
          moneyColumn("salesCashUSD", "Efectivo ventas USD", "USD"),
          moneyColumn("salesTransferCUP", "Transferencia CUP", "CUP"),
          moneyColumn("salesTransferUSD", "Transferencia USD", "USD"),
          moneyColumn("salesMixedCUP", "Mixto CUP", "CUP"),
          moneyColumn("salesMixedUSD", "Mixto USD", "USD"),
          moneyColumn("salesDualCUP", "Doble moneda CUP", "CUP"),
          moneyColumn("salesDualUSD", "Doble moneda USD", "USD"),
          moneyColumn("creditDownpaymentsCUP", "Adelantos fiado CUP", "CUP"),
          moneyColumn("creditDownpaymentsUSD", "Adelantos fiado USD", "USD"),
          moneyColumn("purchasesCashCUP", "Compras efectivo CUP", "CUP"),
          moneyColumn("purchasesCashUSD", "Compras efectivo USD", "USD"),
          moneyColumn("expensesCashCUP", "Gastos efectivo CUP", "CUP"),
          moneyColumn("expensesCashUSD", "Gastos efectivo USD", "USD"),
          moneyColumn("collectionsCashCUP", "Cobros efectivo CUP", "CUP"),
          moneyColumn("collectionsCashUSD", "Cobros efectivo USD", "USD"),
        ],
        rows: detailRows,
      },
      {
        name: "Conteo de billetes",
        title: "Conteo de billetes por sesión",
        columns: [
          { key: "openedAt", label: "Apertura", format: "datetime", width: 16 },
          { key: "closedAt", label: "Cierre", format: "datetime", width: 16 },
          { key: "employee", label: "Responsable", width: 18 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "denomination", label: "Denominación", format: "number", align: "right", width: 12 },
          { key: "quantity", label: "Cantidad", format: "integer", align: "right", width: 10 },
          moneyColumnByRow("subtotal", "Subtotal"),
        ],
        rows: denominationRows,
      },
    ],
    notes: [
      "El esperado de caja suma ventas en efectivo, adelantos, cobros y resta compras y gastos en efectivo.",
      "Las ventas mixtas y de doble moneda muestran su importe total y su parte efectiva se incluye en el esperado.",
    ],
  };
}
