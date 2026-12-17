import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { renderPdf, renderXlsx } from "@/lib/exports/generate";
import {
  buildExpirationsExport,
  buildLossesExport,
  buildRecipesExport,
  buildStockMovementsExport,
  buildWarehouseExport,
  buildWarehousesExport,
} from "@/lib/exports/inventory";
import {
  buildEmployeesExport,
  buildExpensesExport,
  buildPurchasesExport,
  buildSuppliersExport,
  buildTaxesExport,
} from "@/lib/exports/operations";
import {
  buildCashExport,
  buildCustomersExport,
  buildDailySummaryExport,
  buildPeriodReportExport,
  buildSalesExport,
} from "@/lib/exports/sales";
import type { ExportDocument, ExportFormat } from "@/lib/exports/types";

const BUILDERS: Record<
  string,
  (searchParams: URLSearchParams) => Promise<ExportDocument>
> = {
  "resumen-diario": () => buildDailySummaryExport(),
  "reporte-periodo": (params) => buildPeriodReportExport(params),
  almacenes: () => buildWarehousesExport(),
  almacen: (params) => buildWarehouseExport(params),
  movimientos: (params) => buildStockMovementsExport(params),
  ventas: () => buildSalesExport(),
  clientes: () => buildCustomersExport(),
  caja: () => buildCashExport(),
  compras: () => buildPurchasesExport(),
  gastos: () => buildExpensesExport(),
  perdidas: () => buildLossesExport(),
  proveedores: () => buildSuppliersExport(),
  empleados: () => buildEmployeesExport(),
  impuestos: () => buildTaxesExport(),
  vencimientos: () => buildExpirationsExport(),
  elaboracion: () => buildRecipesExport(),
};

const MIME_TYPES: Record<ExportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

function slugify(value: string) {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "exportacion"
  );
}

function timestamp(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(
    date.getDate()
  )}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ type: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "No autenticado. Inicia sesión para descargar reportes." },
      { status: 401 }
    );
  }

  const { type } = await context.params;
  const builder = BUILDERS[type];
  if (!builder) {
    return NextResponse.json(
      { error: "Tipo de exportación no encontrado." },
      { status: 404 }
    );
  }

  const url = new URL(request.url);
  const formatParam = (url.searchParams.get("format") ?? "xlsx").toLowerCase();
  const format: ExportFormat | null =
    formatParam === "xlsx" || formatParam === "pdf" ? formatParam : null;
  if (!format) {
    return NextResponse.json(
      { error: "Formato no soportado. Usa format=xlsx o format=pdf." },
      { status: 400 }
    );
  }

  try {
    const generatedAt = new Date();
    const document = await builder(url.searchParams);
    document.generatedAt = generatedAt;

    const body =
      format === "xlsx"
        ? renderXlsx(document)
        : await renderPdf(document);

    const filename = `${slugify(document.slug || type)}-${timestamp(
      generatedAt
    )}.${format}`;

    return new Response(new Uint8Array(body), {
      status: 200,
      headers: {
        "Content-Type": MIME_TYPES[format],
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(body.length),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(`[export] ${type} (${format}) falló:`, error);
    return NextResponse.json(
      { error: "No se pudo generar la descarga. Intenta nuevamente." },
      { status: 500 }
    );
  }
}
