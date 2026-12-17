import { movementTotal } from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import {
  EMPLOYEE_STATUS_LABELS,
  PAY_FREQUENCY_LABELS,
  PAYMENT_METHOD_LABELS,
  SHIFT_STATUS_LABELS,
  TAX_BASE_LABELS,
  TAX_FREQUENCY_LABELS,
  TAX_METHOD_LABELS,
  TAX_STATUS_LABELS,
  WORK_MODE_LABELS,
  type PayFrequency,
  type PaymentMethod,
  type ShiftStatus,
  type TaxBase,
  type TaxFrequency,
  type TaxMethod,
  type WorkMode,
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

function monthlySalary(amount: number, frequency: string) {
  if (frequency === "WEEKLY") return amount * 4.333;
  if (frequency === "DAILY") return amount * 30;
  return amount;
}

export async function buildPurchasesExport(): Promise<ExportDocument> {
  const purchases = await prisma.movement.findMany({
    where: { type: "PURCHASE" },
    include: {
      items: { include: { product: { select: { name: true, unit: true } } } },
      supplier: { select: { name: true } },
      warehouse: { select: { name: true } },
      employee: { select: { name: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const rows: ExportRow[] = [];
  const itemRows: ExportRow[] = [];
  const totals = { CUP: 0, USD: 0, units: 0, count: purchases.length };

  for (const purchase of purchases) {
    const total = movementTotal(purchase);
    if (purchase.currency === "CUP") totals.CUP += total;
    if (purchase.currency === "USD") totals.USD += total;
    const units = purchase.items.reduce((acc, item) => acc + item.quantity, 0);
    totals.units += units;
    const method =
      PAYMENT_METHOD_LABELS[purchase.paymentMethod as PaymentMethod] ??
      purchase.paymentMethod;

    rows.push({
      date: purchase.date,
      supplier: purchase.supplier?.name ?? "Sin proveedor",
      warehouse: purchase.warehouse?.name ?? "",
      employee: purchase.employee?.name ?? "",
      currency: purchase.currency,
      method,
      units,
      total,
      attachment: purchase.attachmentName ?? (purchase.attachment ? "Adjunto" : ""),
      notes: purchase.notes ?? "",
    });

    for (const item of purchase.items) {
      itemRows.push({
        date: purchase.date,
        supplier: purchase.supplier?.name ?? "Sin proveedor",
        currency: purchase.currency,
        product: item.product.name,
        unit: item.product.unit ?? "",
        quantity: item.quantity,
        unitCost: Number(item.unitPrice),
        subtotal: item.quantity * Number(item.unitPrice),
        warehouse: purchase.warehouse?.name ?? "",
      });
    }
  }

  return {
    slug: "compras",
    title: "Compras y aprovisionamiento",
    subtitle: "Compras registradas, productos recibidos y costos de reposición",
    summary: [
      { label: "Compras registradas", value: String(totals.count) },
      { label: "Total comprado CUP", value: formatMoney(totals.CUP, "CUP") },
      { label: "Total comprado USD", value: formatMoney(totals.USD, "USD") },
      { label: "Unidades recibidas", value: totals.units.toLocaleString("es-ES") },
    ],
    tables: [
      {
        name: "Compras",
        title: "Compras",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "supplier", label: "Proveedor", width: 24 },
          { key: "warehouse", label: "Almacén destino", width: 20 },
          { key: "employee", label: "Responsable", width: 18 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "method", label: "Método", width: 14 },
          { key: "units", label: "Unidades", format: "number", align: "right", width: 10 },
          moneyColumnByRow("total", "Total"),
          { key: "attachment", label: "Adjunto", width: 16 },
          { key: "notes", label: "Notas", width: 28 },
        ],
        rows,
      },
      {
        name: "Detalle de productos",
        title: "Detalle de productos comprados",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "supplier", label: "Proveedor", width: 24 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "product", label: "Producto", width: 26 },
          { key: "unit", label: "Unidad", width: 9 },
          { key: "quantity", label: "Cantidad", format: "number", align: "right", width: 10 },
          moneyColumnByRow("unitCost", "Costo unitario"),
          moneyColumnByRow("subtotal", "Subtotal"),
          { key: "warehouse", label: "Almacén", width: 20 },
        ],
        rows: itemRows,
      },
    ],
    notes: [
      "Cada compra incrementa el inventario del almacén de destino al guardarse.",
    ],
  };
}

export async function buildExpensesExport(): Promise<ExportDocument> {
  const expenses = await prisma.expense.findMany({
    include: { employee: { select: { name: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const rows: ExportRow[] = expenses.map((expense) => ({
    date: expense.date,
    category: expense.category,
    description: expense.description ?? "",
    currency: expense.currency,
    method:
      PAYMENT_METHOD_LABELS[expense.method as PaymentMethod] ?? expense.method,
    amount: Number(expense.amount),
    employee: expense.employee?.name ?? "",
  }));

  const totals = { CUP: 0, USD: 0 };
  const byCategory = new Map<string, { CUP: number; USD: number; count: number }>();
  for (const expense of expenses) {
    const amount = Number(expense.amount);
    if (expense.currency === "CUP") totals.CUP += amount;
    if (expense.currency === "USD") totals.USD += amount;
    const current = byCategory.get(expense.category) ?? {
      CUP: 0,
      USD: 0,
      count: 0,
    };
    if (expense.currency === "CUP") current.CUP += amount;
    if (expense.currency === "USD") current.USD += amount;
    current.count += 1;
    byCategory.set(expense.category, current);
  }

  const categoryRows: ExportRow[] = [...byCategory.entries()]
    .map(([category, values]) => ({
      category,
      count: values.count,
      CUP: values.CUP,
      USD: values.USD,
    }))
    .sort((a, b) => Number(b.CUP) + Number(b.USD) - (Number(a.CUP) + Number(a.USD)));

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const month = expenses.filter((expense) => expense.date >= monthStart);
  const monthTotals = { CUP: 0, USD: 0 };
  for (const expense of month) {
    if (expense.currency === "CUP") monthTotals.CUP += Number(expense.amount);
    if (expense.currency === "USD") monthTotals.USD += Number(expense.amount);
  }

  return {
    slug: "gastos",
    title: "Gastos y salidas de caja",
    subtitle: "Historial completo de gastos, categorías y responsables",
    summary: [
      { label: "Gastos registrados", value: String(expenses.length) },
      { label: "Gastos del mes CUP", value: formatMoney(monthTotals.CUP, "CUP") },
      { label: "Gastos del mes USD", value: formatMoney(monthTotals.USD, "USD") },
      { label: "Total histórico CUP", value: formatMoney(totals.CUP, "CUP") },
      { label: "Total histórico USD", value: formatMoney(totals.USD, "USD") },
    ],
    tables: [
      {
        name: "Gastos",
        title: "Historial de gastos",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "category", label: "Categoría", width: 16 },
          { key: "description", label: "Descripción", width: 32 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "method", label: "Método", width: 14 },
          moneyColumnByRow("amount", "Importe"),
          { key: "employee", label: "Empleado", width: 18 },
        ],
        rows,
      },
      {
        name: "Por categoria",
        title: "Gastos por categoría",
        columns: [
          { key: "category", label: "Categoría", width: 18 },
          { key: "count", label: "Registros", format: "integer", align: "right", width: 10 },
          moneyColumn("CUP", "CUP", "CUP"),
          moneyColumn("USD", "USD", "USD"),
        ],
        rows: categoryRows,
      },
    ],
    notes: [
      "Los gastos con categoría Salarios descuentan la nómina pagada del equipo.",
    ],
  };
}

export async function buildSuppliersExport(): Promise<ExportDocument> {
  const suppliers = await prisma.supplier.findMany({
    include: {
      movements: {
        where: { type: "PURCHASE" },
        include: { items: true },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      },
    },
    orderBy: { name: "asc" },
  });

  const rows: ExportRow[] = [];
  const purchaseRows: ExportRow[] = [];
  const totals = { CUP: 0, USD: 0, purchases: 0 };

  for (const supplier of suppliers) {
    const purchases = supplier.movements;
    const sums = { CUP: 0, USD: 0 };
    for (const purchase of purchases) {
      const total = movementTotal(purchase);
      if (purchase.currency === "CUP") sums.CUP += total;
      if (purchase.currency === "USD") sums.USD += total;
      totals.purchases += 1;
      purchaseRows.push({
        date: purchase.date,
        supplier: supplier.name,
        currency: purchase.currency,
        method:
          PAYMENT_METHOD_LABELS[purchase.paymentMethod as PaymentMethod] ??
          purchase.paymentMethod,
        total,
        notes: purchase.notes ?? "",
      });
    }
    totals.CUP += sums.CUP;
    totals.USD += sums.USD;
    rows.push({
      name: supplier.name,
      contact: supplier.contact ?? "",
      phone: supplier.phone ?? "",
      purchases: purchases.length,
      CUP: sums.CUP,
      USD: sums.USD,
      lastPurchase: purchases[0]?.date ?? null,
      notes: supplier.notes ?? "",
    });
  }

  return {
    slug: "proveedores",
    title: "Proveedores y compras",
    subtitle: "Directorio de proveedores, historial y montos comprados",
    summary: [
      { label: "Proveedores", value: String(suppliers.length) },
      { label: "Compras registradas", value: String(totals.purchases) },
      { label: "Total comprado CUP", value: formatMoney(totals.CUP, "CUP") },
      { label: "Total comprado USD", value: formatMoney(totals.USD, "USD") },
    ],
    tables: [
      {
        name: "Proveedores",
        title: "Directorio de proveedores",
        columns: [
          { key: "name", label: "Proveedor", width: 26 },
          { key: "contact", label: "Contacto", width: 20 },
          { key: "phone", label: "Teléfono", width: 14 },
          { key: "purchases", label: "Compras", format: "integer", align: "right", width: 9 },
          moneyColumn("CUP", "Comprado CUP", "CUP"),
          moneyColumn("USD", "Comprado USD", "USD"),
          { key: "lastPurchase", label: "Última compra", format: "date", width: 13 },
          { key: "notes", label: "Notas", width: 30 },
        ],
        rows,
      },
      {
        name: "Compras",
        title: "Compras por proveedor",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "supplier", label: "Proveedor", width: 26 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "method", label: "Método", width: 14 },
          moneyColumnByRow("total", "Total"),
          { key: "notes", label: "Notas", width: 30 },
        ],
        rows: purchaseRows,
      },
    ],
  };
}

export async function buildEmployeesExport(): Promise<ExportDocument> {
  const [employees, shifts, payments, roles] = await Promise.all([
    prisma.employee.findMany({
      include: { role: true },
      orderBy: [{ status: "asc" }, { name: "asc" }],
    }),
    prisma.workShift.findMany({
      include: { employee: { select: { name: true, position: true } } },
      orderBy: { startAt: "desc" },
    }),
    prisma.expense.findMany({
      where: { category: "Salarios", employeeId: { not: null } },
      include: { employee: { select: { name: true } } },
      orderBy: { date: "desc" },
    }),
    prisma.employeeRole.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
  ]);

  const payroll = { CUP: 0, USD: 0 };
  const employeeRows: ExportRow[] = employees.map((employee) => {
    const monthly = monthlySalary(Number(employee.salary), employee.payFrequency);
    if (employee.status === "ACTIVE") {
      if (employee.salaryCurrency === "CUP") payroll.CUP += monthly;
      if (employee.salaryCurrency === "USD") payroll.USD += monthly;
    }
    return {
      name: employee.name,
      role: employee.role?.name ?? employee.position,
      areas: employee.role?.areas ?? "",
      phone: employee.phone ?? "",
      email: employee.email ?? "",
      address: employee.address ?? "",
      salary: Number(employee.salary),
      currency: employee.salaryCurrency,
      frequency:
        PAY_FREQUENCY_LABELS[employee.payFrequency as PayFrequency] ??
        employee.payFrequency,
      monthlySalary: monthly,
      monthlyCurrency: employee.salaryCurrency,
      paymentMethod:
        PAYMENT_METHOD_LABELS[employee.paymentMethod as PaymentMethod] ??
        employee.paymentMethod,
      workMode:
        WORK_MODE_LABELS[employee.workMode as WorkMode] ?? employee.workMode,
      status: EMPLOYEE_STATUS_LABELS[employee.status] ?? employee.status,
      hireDate: employee.hireDate,
      notes: employee.notes ?? "",
    };
  });

  const shiftRows: ExportRow[] = shifts.map((shift) => ({
    employee: shift.employee.name,
    position: shift.employee.position,
    startAt: shift.startAt,
    endAt: shift.endAt,
    hours:
      Math.round(
        ((shift.endAt.getTime() - shift.startAt.getTime()) / 3_600_000) * 100
      ) / 100,
    status: SHIFT_STATUS_LABELS[shift.status as ShiftStatus] ?? shift.status,
    notes: shift.notes ?? "",
  }));

  const paymentRows: ExportRow[] = payments.map((payment) => ({
    date: payment.date,
    employee: payment.employee?.name ?? "Empleado",
    description: payment.description ?? "",
    currency: payment.currency,
    method:
      PAYMENT_METHOD_LABELS[payment.method as PaymentMethod] ?? payment.method,
    amount: Number(payment.amount),
  }));

  const roleRows: ExportRow[] = roles.map((role) => ({
    name: role.name,
    salary: Number(role.salary),
    currency: role.salaryCurrency,
    areas: role.areas,
    employees: employees.filter((employee) => employee.roleId === role.id).length,
    active: role.active ? "Sí" : "No",
    notes: role.notes ?? "",
  }));

  const paidTotals = { CUP: 0, USD: 0 };
  for (const payment of payments) {
    if (payment.currency === "CUP") paidTotals.CUP += Number(payment.amount);
    if (payment.currency === "USD") paidTotals.USD += Number(payment.amount);
  }

  return {
    slug: "empleados",
    title: "Empleados, turnos y nómina",
    subtitle: "Equipo, cargos, turnos programados y pagos de salarios",
    summary: [
      { label: "Empleados registrados", value: String(employees.length) },
      {
        label: "Empleados activos",
        value: String(employees.filter((employee) => employee.status === "ACTIVE").length),
      },
      { label: "Nómina mensual CUP", value: formatMoney(payroll.CUP, "CUP") },
      { label: "Nómina mensual USD", value: formatMoney(payroll.USD, "USD") },
      { label: "Salarios pagados CUP", value: formatMoney(paidTotals.CUP, "CUP") },
      { label: "Salarios pagados USD", value: formatMoney(paidTotals.USD, "USD") },
    ],
    tables: [
      {
        name: "Empleados",
        title: "Plantilla de empleados",
        columns: [
          { key: "name", label: "Empleado", width: 24 },
          { key: "role", label: "Cargo", width: 18 },
          { key: "areas", label: "Áreas", width: 20 },
          { key: "phone", label: "Teléfono", width: 14 },
          { key: "email", label: "Correo", width: 22 },
          { key: "address", label: "Dirección", width: 24 },
          moneyColumnByRow("salary", "Salario", "currency"),
          { key: "currency", label: "Moneda", width: 8 },
          { key: "frequency", label: "Frecuencia", width: 12 },
          moneyColumnByRow("monthlySalary", "Mensual", "monthlyCurrency"),
          { key: "paymentMethod", label: "Pago", width: 12 },
          { key: "workMode", label: "Jornada", width: 14 },
          { key: "status", label: "Estado", width: 9 },
          { key: "hireDate", label: "Alta", format: "date", width: 12 },
          { key: "notes", label: "Notas", width: 26 },
        ],
        rows: employeeRows,
      },
      {
        name: "Turnos",
        title: "Turnos del equipo",
        columns: [
          { key: "employee", label: "Empleado", width: 22 },
          { key: "position", label: "Cargo", width: 18 },
          { key: "startAt", label: "Inicio", format: "datetime", width: 16 },
          { key: "endAt", label: "Fin", format: "datetime", width: 16 },
          { key: "hours", label: "Horas", format: "number", align: "right", width: 8 },
          { key: "status", label: "Estado", width: 12 },
          { key: "notes", label: "Notas", width: 28 },
        ],
        rows: shiftRows,
      },
      {
        name: "Pagos de salario",
        title: "Pagos de salario registrados",
        columns: [
          { key: "date", label: "Fecha", format: "datetime", width: 16 },
          { key: "employee", label: "Empleado", width: 22 },
          { key: "description", label: "Descripción", width: 32 },
          { key: "currency", label: "Moneda", width: 8 },
          { key: "method", label: "Método", width: 14 },
          moneyColumnByRow("amount", "Importe"),
        ],
        rows: paymentRows,
      },
      {
        name: "Cargos",
        title: "Cargos y salarios base",
        columns: [
          { key: "name", label: "Cargo", width: 22 },
          moneyColumnByRow("salary", "Salario base", "currency"),
          { key: "currency", label: "Moneda", width: 8 },
          { key: "areas", label: "Áreas", width: 24 },
          { key: "employees", label: "Empleados", format: "integer", align: "right", width: 10 },
          { key: "active", label: "Activo", width: 8 },
          { key: "notes", label: "Notas", width: 28 },
        ],
        rows: roleRows,
      },
    ],
    notes: [
      "La nómina mensual convierte salarios semanales (x4.333) y diarios (x30) a su equivalente mensual.",
      "Los pagos de salario se registran como gastos de categoría Salarios vinculados al empleado.",
    ],
  };
}

export async function buildTaxesExport(): Promise<ExportDocument> {
  const taxes = await prisma.tax.findMany({
    include: { product: { select: { name: true } } },
    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
  });

  const now = new Date();
  const rows: ExportRow[] = taxes.map((tax) => {
    const overdue = tax.status === "PENDING" && tax.dueDate < now;
    return {
      name: tax.name,
      currency: tax.currency,
      amount: Number(tax.amount),
      frequency:
        TAX_FREQUENCY_LABELS[tax.frequency as TaxFrequency] ?? tax.frequency,
      dueDate: tax.dueDate,
      status: overdue
        ? "Vencido"
        : (TAX_STATUS_LABELS[tax.status] ?? tax.status),
      paidAt: tax.paidAt,
      method: TAX_METHOD_LABELS[tax.method as TaxMethod] ?? tax.method,
      base: TAX_BASE_LABELS[tax.base as TaxBase] ?? tax.base,
      rate: Number(tax.rate),
      product: tax.product?.name ?? "",
      periodLabel: tax.periodLabel ?? "",
      autoApply: tax.autoApply ? "Sí" : "No",
      notes: tax.notes ?? "",
    };
  });

  const pending = taxes.filter((tax) => tax.status === "PENDING");
  const paid = taxes.filter((tax) => tax.status === "PAID");
  const sums = {
    pendingCUP: 0,
    pendingUSD: 0,
    overdueCUP: 0,
    overdueUSD: 0,
    paidCUP: 0,
    paidUSD: 0,
  };
  for (const tax of pending) {
    const amount = Number(tax.amount);
    if (tax.currency === "CUP") sums.pendingCUP += amount;
    if (tax.currency === "USD") sums.pendingUSD += amount;
    if (tax.dueDate < now) {
      if (tax.currency === "CUP") sums.overdueCUP += amount;
      if (tax.currency === "USD") sums.overdueUSD += amount;
    }
  }
  for (const tax of paid) {
    if (tax.currency === "CUP") sums.paidCUP += Number(tax.amount);
    if (tax.currency === "USD") sums.paidUSD += Number(tax.amount);
  }

  return {
    slug: "impuestos",
    title: "Impuestos y obligaciones fiscales",
    subtitle: "Calendario fiscal, montos pendientes y pagos realizados",
    summary: [
      { label: "Impuestos registrados", value: String(taxes.length) },
      { label: "Pendientes", value: String(pending.length) },
      {
        label: "Vencidos",
        value: String(
          pending.filter((tax) => tax.dueDate < now).length
        ),
      },
      { label: "Pendiente CUP", value: formatMoney(sums.pendingCUP, "CUP") },
      { label: "Pendiente USD", value: formatMoney(sums.pendingUSD, "USD") },
      { label: "Vencido CUP", value: formatMoney(sums.overdueCUP, "CUP") },
      { label: "Vencido USD", value: formatMoney(sums.overdueUSD, "USD") },
      { label: "Pagado CUP", value: formatMoney(sums.paidCUP, "CUP") },
      { label: "Pagado USD", value: formatMoney(sums.paidUSD, "USD") },
    ],
    tables: [
      {
        name: "Impuestos",
        title: "Obligaciones fiscales",
        columns: [
          { key: "name", label: "Impuesto", width: 26 },
          { key: "currency", label: "Moneda", width: 8 },
          moneyColumnByRow("amount", "Importe"),
          { key: "frequency", label: "Frecuencia", width: 12 },
          { key: "dueDate", label: "Vence", format: "date", width: 12 },
          { key: "status", label: "Estado", width: 11 },
          { key: "paidAt", label: "Pagado el", format: "date", width: 12 },
          { key: "method", label: "Cálculo", width: 13 },
          { key: "base", label: "Base", width: 20 },
          { key: "rate", label: "Tasa (%)", format: "number", align: "right", width: 9 },
          { key: "product", label: "Producto", width: 20 },
          { key: "periodLabel", label: "Período", width: 14 },
          { key: "autoApply", label: "Automático", width: 11 },
          { key: "notes", label: "Notas", width: 28 },
        ],
        rows,
      },
    ],
    notes: [
      "Los impuestos vencidos son obligaciones pendientes cuya fecha de pago ya pasó.",
      "Los impuestos automáticos se generan a partir de ventas, ganancias o nómina según su base.",
    ],
  };
}
