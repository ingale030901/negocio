export type ExportFormat = "xlsx" | "pdf";

export type ExportColumnFormat =
  | "text"
  | "number"
  | "integer"
  | "money"
  | "date"
  | "datetime";

export type ExportColumn = {
  key: string;
  label: string;
  format?: ExportColumnFormat;
  /** Campo de la fila que indica la moneda (para columnas de dinero). */
  currencyKey?: string;
  /** Moneda fija cuando la columna siempre está en una sola moneda. */
  currency?: "CUP" | "USD";
  align?: "left" | "center" | "right";
  /** Ancho aproximado en caracteres para Excel. */
  width?: number;
};

export type ExportCell = string | number | Date | null | undefined;

export type ExportRow = Record<string, ExportCell>;

export type ExportTable = {
  /** Nombre de la hoja en Excel (se sanea automáticamente). */
  name: string;
  title?: string;
  columns: ExportColumn[];
  rows: ExportRow[];
  totalsRow?: ExportRow;
};

export type ExportSummaryItem = {
  label: string;
  value: string;
};

export type ExportDocument = {
  slug: string;
  title: string;
  subtitle?: string;
  generatedAt?: Date;
  summary?: ExportSummaryItem[];
  tables: ExportTable[];
  notes?: string[];
};
