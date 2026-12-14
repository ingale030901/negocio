export type Currency = "USD" | "CUP";
export type MovementType = "SALE" | "PURCHASE" | "LOSS";
export type PaymentMethod = "CASH" | "TRANSFER" | "CREDIT";
export type SaleStatus = "COMPLETED" | "OPEN" | "CANCELLED";
export type WarehouseType = "WAREHOUSE" | "STORE";
export type StockMovementType =
  | "ENTRY"
  | "EXIT"
  | "TRANSFER"
  | "SALE"
  | "LOSS"
  | "RETURN"
  | "ADJUSTMENT";

export const CURRENCIES = ["CUP", "USD"] as const;

export const MOVEMENT_TYPES: Record<MovementType, string> = {
  SALE: "Venta",
  PURCHASE: "Compra",
  LOSS: "Pérdida",
};

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  COMPLETED: "Completada",
  OPEN: "Abierta",
  CANCELLED: "Cancelada",
};

export const WAREHOUSE_TYPES: WarehouseType[] = ["WAREHOUSE", "STORE"];

export const WAREHOUSE_TYPE_LABELS: Record<string, string> = {
  WAREHOUSE: "Almacén",
  STORE: "Piso de venta (IPV)",
};

export const STOCK_MOVEMENT_LABELS: Record<string, string> = {
  ENTRY: "Entrada",
  EXIT: "Salida",
  TRANSFER: "Transferencia",
  SALE: "Venta",
  LOSS: "Baja",
  RETURN: "Devolución",
  ADJUSTMENT: "Ajuste",
};

export const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "TRANSFER", "CREDIT"];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  CREDIT: "Fiado",
};

export const PAYMENT_METHOD_SHORT: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transfer.",
  CREDIT: "Fiado",
};

export const EXPENSE_CATEGORIES = [
  "Alquiler",
  "Salarios",
  "Electricidad",
  "Agua",
  "Internet",
  "Transporte",
  "Impuestos",
  "Mantenimiento",
  "Otros",
] as const;

export const LOSS_REASONS = [
  "Producto vencido",
  "Producto dañado",
  "Rotura",
  "Pérdida / extravío",
  "Consumo propio",
  "Otro",
] as const;

export const WORK_MODES = ["FULL_TIME", "PART_TIME", "SHIFT"] as const;
export type WorkMode = (typeof WORK_MODES)[number];
export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  FULL_TIME: "Tiempo completo",
  PART_TIME: "Medio tiempo",
  SHIFT: "Por turnos",
};

export const PAY_FREQUENCIES = ["MONTHLY", "WEEKLY", "DAILY"] as const;
export type PayFrequency = (typeof PAY_FREQUENCIES)[number];
export const PAY_FREQUENCY_LABELS: Record<PayFrequency, string> = {
  MONTHLY: "Mensual",
  WEEKLY: "Semanal",
  DAILY: "Diario",
};

export const EMPLOYEE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Activo",
  INACTIVE: "Inactivo",
};

export const SHIFT_STATUSES = [
  "SCHEDULED",
  "ACTIVE",
  "COMPLETED",
  "ABSENT",
] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];
export const SHIFT_STATUS_LABELS: Record<ShiftStatus, string> = {
  SCHEDULED: "Programado",
  ACTIVE: "En curso",
  COMPLETED: "Completado",
  ABSENT: "Ausente",
};

export const TAX_FREQUENCIES = [
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
  "ONE_TIME",
] as const;
export type TaxFrequency = (typeof TAX_FREQUENCIES)[number];
export const TAX_FREQUENCY_LABELS: Record<TaxFrequency, string> = {
  MONTHLY: "Mensual",
  QUARTERLY: "Trimestral",
  YEARLY: "Anual",
  ONE_TIME: "Único",
};

export const TAX_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendiente",
  PAID: "Pagado",
};

export function isCurrency(value: string): value is Currency {
  return value === "USD" || value === "CUP";
}

export function isPaymentMethod(value: string): value is PaymentMethod {
  return value === "CASH" || value === "TRANSFER" || value === "CREDIT";
}
