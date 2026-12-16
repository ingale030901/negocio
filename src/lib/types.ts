export type Currency = "USD" | "CUP";
export type MovementType = "SALE" | "PURCHASE" | "LOSS";
export type PaymentMethod =
  | "CASH"
  | "TRANSFER"
  | "CREDIT"
  | "MIXED"
  | "DUAL";
export type SaleStatus = "COMPLETED" | "OPEN" | "CANCELLED";
export type WarehouseType = "WAREHOUSE" | "STORE" | "PRODUCTION";
export type ProductType = "SIMPLE" | "ELABORATED" | "INPUT" | "SERVICE";
export type StockMovementType =
  | "ENTRY"
  | "EXIT"
  | "TRANSFER"
  | "SALE"
  | "LOSS"
  | "RETURN"
  | "PRODUCTION"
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

export const WAREHOUSE_TYPES: WarehouseType[] = [
  "WAREHOUSE",
  "STORE",
  "PRODUCTION",
];

export const WAREHOUSE_TYPE_LABELS: Record<string, string> = {
  WAREHOUSE: "Almacén general",
  STORE: "Piso de venta (IPV)",
  PRODUCTION: "Área de elaboración",
};

export const WAREHOUSE_TYPE_DESCRIPTIONS: Record<string, string> = {
  WAREHOUSE:
    "Guarda mercancía, insumos y productos terminados. Desde aquí transfieres al IPV.",
  STORE:
    "Solo lo que está listo para vender. El POS descuenta de este almacén.",
  PRODUCTION:
    "Aquí viven los insumos de tus fichas técnicas. Al vender un producto elaborado, el sistema descuenta estos insumos.",
};

export const PRODUCT_TYPES: ProductType[] = [
  "SIMPLE",
  "ELABORATED",
  "INPUT",
  "SERVICE",
];

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  SIMPLE: "Producto simple",
  ELABORATED: "Producto elaborado / menú",
  INPUT: "Insumo / materia prima",
  SERVICE: "Servicio",
};

export const PRODUCT_TYPE_DESCRIPTIONS: Record<ProductType, string> = {
  SIMPLE: "Se compra y se vende tal cual. Controla stock normal.",
  ELABORATED:
    "Se prepara con una ficha técnica. Su disponibilidad se calcula por los insumos.",
  INPUT: "Materia prima o insumo que se consume en una ficha técnica.",
  SERVICE: "No lleva stock; se cobra como concepto en una venta.",
};

export const STOCK_MOVEMENT_LABELS: Record<string, string> = {
  ENTRY: "Entrada",
  EXIT: "Salida",
  TRANSFER: "Transferencia",
  SALE: "Venta",
  LOSS: "Baja",
  RETURN: "Devolución",
  PRODUCTION: "Elaboración",
  ADJUSTMENT: "Ajuste",
};

export const PAYMENT_METHODS: PaymentMethod[] = [
  "CASH",
  "TRANSFER",
  "CREDIT",
  "MIXED",
  "DUAL",
];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  CREDIT: "Fiado",
  MIXED: "Mixto",
  DUAL: "Doble moneda",
};

export const PAYMENT_METHOD_SHORT: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transfer.",
  CREDIT: "Fiado",
  MIXED: "Mixto",
  DUAL: "2 monedas",
};

export const PAYMENT_METHOD_DESCRIPTIONS: Record<PaymentMethod, string> = {
  CASH: "Cobro total en efectivo (CUP o USD).",
  TRANSFER: "Cobro total por transferencia bancaria.",
  CREDIT: "Venta fiada: se cobra después o con adelanto.",
  MIXED: "Parte por transferencia y parte en efectivo (porcentajes).",
  DUAL: "Parte en USD a la tasa de toque y el resto en CUP.",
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
  "DAILY",
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
  "ONE_TIME",
] as const;
export type TaxFrequency = (typeof TAX_FREQUENCIES)[number];
export const TAX_FREQUENCY_LABELS: Record<TaxFrequency, string> = {
  DAILY: "Diario",
  MONTHLY: "Mensual",
  QUARTERLY: "Trimestral",
  YEARLY: "Anual",
  ONE_TIME: "Único",
};

export const TAX_METHODS = ["FIXED", "PERCENT"] as const;
export type TaxMethod = (typeof TAX_METHODS)[number];
export const TAX_METHOD_LABELS: Record<TaxMethod, string> = {
  FIXED: "Monto fijo",
  PERCENT: "Porcentaje",
};

export const TAX_BASES = ["SALES", "PROFIT", "PAYROLL", "PRODUCT"] as const;
export type TaxBase = (typeof TAX_BASES)[number];
export const TAX_BASE_LABELS: Record<TaxBase, string> = {
  SALES: "Ventas del período",
  PROFIT: "Ganancia bruta",
  PAYROLL: "Nómina pagada",
  PRODUCT: "Ventas de un producto",
};

export const TAX_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendiente",
  PAID: "Pagado",
};

export type TaxPreset = {
  key: string;
  group: string;
  name: string;
  description: string;
  method: TaxMethod;
  rate: number;
  amount: number;
  base: TaxBase;
  frequency: TaxFrequency;
  dueDay: number;
  autoApply: boolean;
  notes: string;
};

/**
 * Catálogo referencial de impuestos y tasas que suelen aplicar a negocios
 * en Cuba. Todas las tasas, bases y frecuencias son editables: confirma
 * siempre la tasa vigente y las exenciones con la ONAT o tu contador.
 */
export const TAX_PRESETS: TaxPreset[] = [
  {
    key: "ventas",
    group: "Ventas y consumo",
    name: "Impuesto sobre las Ventas",
    description: "Gravamen sobre la venta de bienes y mercancías.",
    method: "PERCENT",
    rate: 10,
    amount: 0,
    base: "SALES",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: true,
    notes:
      "Tasa general referencial del 10% sobre ventas. Revisa si tu actividad está sujeta o exenta.",
  },
  {
    key: "iva",
    group: "Ventas y consumo",
    name: "IVA (Impuesto al Valor Agregado)",
    description: "Impuesto al valor agregado sobre bienes y servicios.",
    method: "PERCENT",
    rate: 20,
    amount: 0,
    base: "SALES",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: true,
    notes:
      "Tasa general referencial del 20%. Puede existir tasa reducida o exención según la actividad. Confirma con la ONAT.",
  },
  {
    key: "servicios",
    group: "Ventas y consumo",
    name: "Impuesto sobre los Servicios",
    description: "Gravamen sobre la prestación de servicios.",
    method: "PERCENT",
    rate: 10,
    amount: 0,
    base: "SALES",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: true,
    notes:
      "Tasa referencial configurable. Verifica qué servicios están gravados y cuáles exentos.",
  },
  {
    key: "utilidades",
    group: "Rentas y utilidades",
    name: "Impuesto sobre Utilidades",
    description: "Se calcula sobre la ganancia bruta del ejercicio.",
    method: "PERCENT",
    rate: 35,
    amount: 0,
    base: "PROFIT",
    frequency: "YEARLY",
    dueDay: 30,
    autoApply: true,
    notes:
      "Tasa general referencial del 35% sobre utilidades. Puede haber regímenes especiales, exenciones o anticipos.",
  },
  {
    key: "anticipo-utilidades",
    group: "Rentas y utilidades",
    name: "Anticipo de Utilidades",
    description: "Pago a cuenta mensual del impuesto anual sobre utilidades.",
    method: "PERCENT",
    rate: 35,
    amount: 0,
    base: "PROFIT",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: true,
    notes:
      "Anticipo referencial. Ajusta la tasa si tu régimen permite otra periodicidad.",
  },
  {
    key: "ingresos-personales",
    group: "Rentas y utilidades",
    name: "Impuesto sobre los Ingresos Personales",
    description: "Gravamen anual sobre ingresos de personas naturales.",
    method: "PERCENT",
    rate: 15,
    amount: 0,
    base: "PROFIT",
    frequency: "YEARLY",
    dueDay: 30,
    autoApply: false,
    notes:
      "La escala es progresiva. Configura aquí la tasa efectiva que te corresponda o registra el monto fijo a pagar.",
  },
  {
    key: "seguridad-social",
    group: "Nómina y seguridad social",
    name: "Contribución a la Seguridad Social",
    description: "Aporte patronal calculado sobre la nómina pagada.",
    method: "PERCENT",
    rate: 12.5,
    amount: 0,
    base: "PAYROLL",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: true,
    notes:
      "Aporte patronal referencial del 12.5% sobre salarios pagados. La retención al trabajador se configura aparte.",
  },
  {
    key: "fuerza-trabajo",
    group: "Nómina y seguridad social",
    name: "Impuesto por la Utilización de la Fuerza de Trabajo",
    description: "Gravamen asociado al personal contratado.",
    method: "PERCENT",
    rate: 5,
    amount: 0,
    base: "PAYROLL",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: true,
    notes:
      "Tasa referencial del 5% sobre la nómina. Sujeta a exenciones según la actividad.",
  },
  {
    key: "territorial",
    group: "Desarrollo local",
    name: "Contribución Territorial para el Desarrollo Local",
    description: "Aporte destinado al desarrollo del municipio.",
    method: "PERCENT",
    rate: 1,
    amount: 0,
    base: "SALES",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: true,
    notes:
      "Tasa referencial del 1% sobre ventas. Verifica la ordenanza de tu municipio.",
  },
  {
    key: "bienes-inmuebles",
    group: "Patrimonio y licencias",
    name: "Impuesto sobre Bienes Inmuebles",
    description: "Gravamen anual sobre inmuebles del negocio.",
    method: "FIXED",
    rate: 0,
    amount: 0,
    base: "SALES",
    frequency: "YEARLY",
    dueDay: 30,
    autoApply: false,
    notes:
      "Monto anual según el valor catastral del inmueble. Escribe el importe que te corresponde.",
  },
  {
    key: "vehiculos",
    group: "Patrimonio y licencias",
    name: "Impuesto sobre Vehículos",
    description: "Gravamen anual sobre los vehículos del negocio.",
    method: "FIXED",
    rate: 0,
    amount: 0,
    base: "SALES",
    frequency: "YEARLY",
    dueDay: 30,
    autoApply: false,
    notes:
      "Monto anual según el tipo y uso del vehículo. Configura el importe a pagar.",
  },
  {
    key: "licencia-bebidas",
    group: "Patrimonio y licencias",
    name: "Licencia para la Venta de Bebidas Alcohólicas",
    description: "Tasa por licencia anual para vender bebidas alcohólicas.",
    method: "FIXED",
    rate: 0,
    amount: 0,
    base: "SALES",
    frequency: "YEARLY",
    dueDay: 30,
    autoApply: false,
    notes:
      "El importe depende del municipio y del tipo de establecimiento. Configura el monto de tu licencia.",
  },
  {
    key: "publicidad",
    group: "Patrimonio y licencias",
    name: "Tasa por Propaganda y Publicidad",
    description: "Gravamen sobre la publicidad y propaganda comercial.",
    method: "PERCENT",
    rate: 5,
    amount: 0,
    base: "SALES",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: false,
    notes:
      "Tasa referencial configurable. Confirma si aplica a tu actividad y soporte publicitario.",
  },
  {
    key: "aranceles",
    group: "Comercio exterior",
    name: "Aranceles y Derechos de Aduana",
    description: "Derechos aplicables a importaciones de mercancías.",
    method: "PERCENT",
    rate: 10,
    amount: 0,
    base: "PRODUCT",
    frequency: "ONE_TIME",
    dueDay: 10,
    autoApply: false,
    notes:
      "Selecciona el producto importado y ajusta el porcentaje según la partida arancelaria.",
  },
  {
    key: "recursos-naturales",
    group: "Otros",
    name: "Tasa por Uso de Recursos Naturales",
    description: "Gravamen por el aprovechamiento de recursos naturales.",
    method: "PERCENT",
    rate: 5,
    amount: 0,
    base: "SALES",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: false,
    notes:
      "Tasa referencial configurable. Aplica solo si tu actividad aprovecha recursos naturales.",
  },
  {
    key: "otro",
    group: "Otros",
    name: "Otro impuesto o tasa",
    description: "Crea una obligación personalizada con sus propios campos.",
    method: "FIXED",
    rate: 0,
    amount: 0,
    base: "SALES",
    frequency: "MONTHLY",
    dueDay: 20,
    autoApply: false,
    notes: "",
  },
];

export function isCurrency(value: string): value is Currency {
  return value === "USD" || value === "CUP";
}

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (
    value === "CASH" ||
    value === "TRANSFER" ||
    value === "CREDIT" ||
    value === "MIXED" ||
    value === "DUAL"
  );
}
