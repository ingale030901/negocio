import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import type {
  ExportCell,
  ExportColumn,
  ExportDocument,
  ExportRow,
  ExportTable,
} from "./types";

const BUSINESS_NAME = "Kchiin ERP";

export function exportTimestamp(date = new Date()) {
  return formatDateTime(date);
}

function currencyOf(
  column: ExportColumn,
  row: ExportRow | undefined
): "CUP" | "USD" {
  if (column.currency) return column.currency;
  const raw = row && column.currencyKey ? row[column.currencyKey] : undefined;
  return raw === "USD" ? "USD" : "CUP";
}

function numericValue(value: ExportCell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toDate(value: ExportCell): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function formatNumberValue(value: number) {
  return value.toLocaleString("es-ES", {
    maximumFractionDigits: 4,
  });
}

export function formatCellForPdf(
  column: ExportColumn,
  row: ExportRow
): string {
  const value = row[column.key];
  if (value === null || value === undefined || value === "") return "";
  const format = column.format ?? "text";
  switch (format) {
    case "money": {
      const num = numericValue(value);
      return num === null ? String(value) : formatMoney(num, currencyOf(column, row));
    }
    case "integer": {
      const num = numericValue(value);
      return num === null
        ? String(value)
        : Math.round(num).toLocaleString("es-ES");
    }
    case "number": {
      const num = numericValue(value);
      return num === null ? String(value) : formatNumberValue(num);
    }
    case "date": {
      const date = toDate(value);
      return date ? formatDate(date) : String(value);
    }
    case "datetime": {
      const date = toDate(value);
      return date ? formatDateTime(date) : String(value);
    }
    default:
      return String(value);
  }
}

/** Convierte signos tipográficos no soportados por las fuentes PDF estándar. */
export function pdfSafe(value: string): string {
  return value
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00D7/g, "x")
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/[\u2022\u25CF]/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x00-\xFF]/g, "");
}

function cleanSheetName(raw: string, used: Set<string>, index: number) {
  const base =
    (raw || `Hoja ${index + 1}`)
      .replace(/[\[\]:*?/\\]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 31) || `Hoja ${index + 1}`;
  let name = base;
  let suffix = 2;
  while (used.has(name)) {
    const tail = ` (${suffix})`;
    name = `${base.slice(0, 31 - tail.length)}${tail}`;
    suffix += 1;
  }
  used.add(name);
  return name;
}

function excelCellValue(column: ExportColumn, row: ExportRow): ExportCell {
  const value = row[column.key];
  if (value === null || value === undefined) return "";
  const format = column.format ?? "text";
  if (format === "money" || format === "number" || format === "integer") {
    const num = numericValue(value);
    return num === null ? String(value) : num;
  }
  if (format === "date" || format === "datetime") {
    return toDate(value) ?? String(value);
  }
  return String(value);
}

function excelNumberFormat(column: ExportColumn): string | null {
  switch (column.format) {
    case "money":
      return "#,##0.00";
    case "integer":
      return "#,##0";
    case "number":
      return "#,##0.####";
    case "date":
      return "dd/mm/yyyy";
    case "datetime":
      return "dd/mm/yyyy hh:mm";
    default:
      return null;
  }
}

function buildWorksheet(doc: ExportDocument, table: ExportTable, index: number) {
  const columnCount = Math.max(1, table.columns.length);
  const data: ExportCell[][] = [];
  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] =
    [];

  function addTitleRow(text: string, merge = true) {
    const rowIndex = data.length;
    const row = new Array<ExportCell>(columnCount).fill("");
    row[0] = text;
    data.push(row);
    if (merge && columnCount > 1) {
      merges.push({
        s: { r: rowIndex, c: 0 },
        e: { r: rowIndex, c: columnCount - 1 },
      });
    }
  }

  addTitleRow(doc.title);
  if (doc.subtitle) addTitleRow(doc.subtitle);
  addTitleRow(
    `Generado: ${exportTimestamp(doc.generatedAt)} · ${BUSINESS_NAME}`
  );

  if (index === 0 && doc.summary && doc.summary.length > 0) {
    data.push(new Array<ExportCell>(columnCount).fill(""));
    for (const item of doc.summary) {
      const row = new Array<ExportCell>(columnCount).fill("");
      row[0] = item.label;
      if (columnCount >= 2) row[1] = item.value;
      data.push(row);
    }
  }

  data.push(new Array<ExportCell>(columnCount).fill(""));

  if (doc.tables.length > 1 && table.title) {
    addTitleRow(table.title);
  }

  const headerRowIndex = data.length;
  data.push(table.columns.map((column) => column.label));

  for (const row of table.rows) {
    data.push(table.columns.map((column) => excelCellValue(column, row)));
  }

  if (table.totalsRow) {
    data.push(
      table.columns.map((column, colIndex) => {
        if (table.totalsRow && table.totalsRow[column.key] !== undefined) {
          return excelCellValue(column, table.totalsRow);
        }
        return colIndex === 0 ? "TOTAL" : "";
      })
    );
  }

  if (index === 0 && doc.notes && doc.notes.length > 0) {
    data.push(new Array<ExportCell>(columnCount).fill(""));
    for (const note of doc.notes) addTitleRow(note);
  }

  const sheet = XLSX.utils.aoa_to_sheet(data, { cellDates: true });

  // Aplicar formatos numéricos y de fecha a las celdas de cada columna.
  for (let colIndex = 0; colIndex < table.columns.length; colIndex += 1) {
    const column = table.columns[colIndex];
    const numberFormat = excelNumberFormat(column);
    if (!numberFormat) continue;
    for (let rowIndex = headerRowIndex + 1; rowIndex < data.length; rowIndex += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r: rowIndex, c: colIndex })];
      if (cell && cell.t !== "s" && cell.t !== "z") cell.z = numberFormat;
    }
  }

  const widths = table.columns.map((column, colIndex) => {
    if (column.width) return { wch: Math.min(60, Math.max(8, column.width)) };
    let maxLength = column.label.length;
    for (const row of table.rows.slice(0, 200)) {
      const text = formatCellForPdf(column, row);
      if (text.length > maxLength) maxLength = text.length;
    }
    return { wch: Math.min(44, Math.max(10, maxLength + 2)) };
  });
  sheet["!cols"] = widths;
  if (merges.length > 0) sheet["!merges"] = merges;
  if (table.columns.length > 0) {
    const lastRow = Math.max(
      headerRowIndex,
      headerRowIndex + table.rows.length + (table.totalsRow ? 1 : 0)
    );
    sheet["!autofilter"] = {
      ref: XLSX.utils.encode_range({
        s: { r: headerRowIndex, c: 0 },
        e: { r: lastRow, c: table.columns.length - 1 },
      }),
    };
  }

  return { sheet, name: table.name };
}

export function renderXlsx(doc: ExportDocument): Buffer {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const tables =
    doc.tables.length > 0
      ? doc.tables
      : [{ name: doc.title, columns: [], rows: [] } satisfies ExportTable];

  tables.forEach((table, index) => {
    const { sheet, name } = buildWorksheet(doc, table, index);
    XLSX.utils.book_append_sheet(
      workbook,
      sheet,
      cleanSheetName(name, usedNames, index)
    );
  });

  const output = XLSX.write(workbook, {
    type: "buffer",
    bookType: "xlsx",
    compression: true,
  }) as Buffer;
  return Buffer.isBuffer(output) ? output : Buffer.from(output);
}

function columnHalign(column: ExportColumn): "left" | "center" | "right" {
  if (column.align) return column.align;
  if (
    column.format === "money" ||
    column.format === "number" ||
    column.format === "integer"
  ) {
    return "right";
  }
  return "left";
}

type AutoTableDoc = {
  lastAutoTable?: { finalY?: number };
};

export async function renderPdf(doc: ExportDocument): Promise<Buffer> {
  const generated = doc.generatedAt ?? new Date();
  const docPdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });
  const pageWidth = docPdf.internal.pageSize.getWidth();
  const pageHeight = docPdf.internal.pageSize.getHeight();
  const marginX = 10;

  docPdf.setProperties({
    title: pdfSafe(doc.title),
    subject: pdfSafe(doc.subtitle ?? doc.title),
    creator: BUSINESS_NAME,
  });

  // Encabezado principal
  docPdf.setFillColor(23, 79, 69);
  docPdf.rect(0, 0, pageWidth, 24, "F");
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFont("helvetica", "bold");
  docPdf.setFontSize(15);
  docPdf.text(pdfSafe(doc.title), marginX, 11.5);
  docPdf.setFont("helvetica", "normal");
  docPdf.setFontSize(8.5);
  if (doc.subtitle) {
    docPdf.text(pdfSafe(doc.subtitle), marginX, 17);
  }
  docPdf.text(
    pdfSafe(`Generado: ${exportTimestamp(generated)}`),
    pageWidth - marginX,
    doc.subtitle ? 17 : 14,
    { align: "right" }
  );

  let cursorY = 30;

  if (doc.summary && doc.summary.length > 0) {
    const summaryBody = doc.summary.map((item) => [
      pdfSafe(item.label),
      pdfSafe(item.value),
    ]);
    autoTable(docPdf, {
      body: summaryBody,
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 16 },
      theme: "plain",
      styles: {
        font: "helvetica",
        fontSize: 8,
        cellPadding: { top: 0.8, bottom: 0.8, left: 1, right: 1 },
        textColor: [38, 52, 49],
      },
      columnStyles: {
        0: { cellWidth: 68, textColor: [104, 118, 114] },
        1: { fontStyle: "bold" },
      },
      tableWidth: pageWidth - marginX * 2,
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 0) {
          data.cell.text = [pdfSafe(String(data.cell.raw ?? ""))];
        }
      },
    });
    cursorY =
      ((docPdf as unknown as AutoTableDoc).lastAutoTable?.finalY ?? cursorY) +
      7;
  }

  const tables =
    doc.tables.length > 0
      ? doc.tables
      : [{ name: doc.title, columns: [], rows: [] } satisfies ExportTable];

  for (const table of tables) {
    if (table.rows.length === 0 && table.columns.length === 0) continue;
    if (cursorY > pageHeight - 32) {
      docPdf.addPage();
      cursorY = 16;
    }

    if (table.title && doc.tables.length > 1) {
      docPdf.setTextColor(23, 79, 69);
      docPdf.setFont("helvetica", "bold");
      docPdf.setFontSize(10.5);
      docPdf.text(pdfSafe(table.title), marginX, cursorY);
      cursorY += 4;
    }

    const manyColumns = table.columns.length > 11;
    const fontSize = manyColumns
      ? table.columns.length > 16
        ? 5.7
        : 6.3
      : table.columns.length > 8
        ? 6.9
        : 7.6;

    const head = [table.columns.map((column) => pdfSafe(column.label))];
    const body =
      table.rows.length > 0
        ? table.rows.map((row) =>
            table.columns.map((column) =>
              pdfSafe(formatCellForPdf(column, row))
            )
          )
        : [table.columns.map(() => "")];
    const totalsRow = table.totalsRow;
    const foot = totalsRow
      ? [
          table.columns.map((column, colIndex) => {
            const value = totalsRow[column.key];
            if (value !== undefined) {
              return pdfSafe(formatCellForPdf(column, totalsRow));
            }
            return colIndex === 0 ? "TOTAL" : "";
          }),
        ]
      : undefined;

    const columnStyles: Record<number, { halign: "left" | "center" | "right" }> =
      {};
    table.columns.forEach((column, index) => {
      columnStyles[index] = { halign: columnHalign(column) };
    });

    autoTable(docPdf, {
      head,
      body,
      foot,
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 16, bottom: 16 },
      theme: "grid",
      tableWidth: pageWidth - marginX * 2,
      rowPageBreak: "avoid",
      showHead: "everyPage",
      styles: {
        font: "helvetica",
        fontSize,
        cellPadding: { top: 1.1, bottom: 1.1, left: 1.3, right: 1.3 },
        overflow: "linebreak",
        textColor: [35, 45, 43],
        lineColor: [218, 226, 223],
        lineWidth: 0.1,
        valign: "middle",
      },
      headStyles: {
        fillColor: [23, 79, 69],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize,
        halign: "left",
      },
      footStyles: {
        fillColor: [232, 239, 236],
        textColor: [20, 45, 39],
        fontStyle: "bold",
        fontSize,
      },
      alternateRowStyles: { fillColor: [247, 250, 248] },
      columnStyles,
    });

    cursorY =
      ((docPdf as unknown as AutoTableDoc).lastAutoTable?.finalY ?? cursorY) + 8;
  }

  if (doc.notes && doc.notes.length > 0) {
    if (cursorY > pageHeight - 26) {
      docPdf.addPage();
      cursorY = 16;
    }
    docPdf.setFont("helvetica", "normal");
    docPdf.setFontSize(7.5);
    docPdf.setTextColor(100, 114, 110);
    for (const note of doc.notes) {
      const lines = docPdf.splitTextToSize(pdfSafe(note), pageWidth - marginX * 2);
      for (const line of lines) {
        if (cursorY > pageHeight - 12) {
          docPdf.addPage();
          cursorY = 16;
        }
        docPdf.text(line, marginX, cursorY);
        cursorY += 4;
      }
    }
  }

  // Pie de página en todas las hojas
  const totalPages = docPdf.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    docPdf.setPage(page);
    docPdf.setFont("helvetica", "normal");
    docPdf.setFontSize(7);
    docPdf.setTextColor(120, 132, 128);
    docPdf.text(
      pdfSafe(`${BUSINESS_NAME} · ${doc.title}`),
      marginX,
      pageHeight - 6
    );
    docPdf.text(
      `Pagina ${page} de ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6,
      { align: "right" }
    );
  }

  const arrayBuffer = docPdf.output("arraybuffer");
  return Buffer.from(arrayBuffer);
}
