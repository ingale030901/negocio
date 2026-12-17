import { Suspense } from "react";
import {
  CalendarClock,
  HandCoins,
  UserCheck,
  UsersRound,
} from "lucide-react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/page-header";
import { ExportButtons } from "@/components/export-buttons";
import { StatCard } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { EmployeesClient } from "./EmployeesClient";

function monthlySalary(amount: number, frequency: string) {
  if (frequency === "WEEKLY") return amount * 4.333;
  if (frequency === "DAILY") return amount * 30;
  return amount;
}

async function getData() {
  try {
    await connection();
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const [employees, shifts, payments, roles] = await Promise.all([
      prisma.employee.findMany({
        include: { role: true },
        orderBy: [{ status: "asc" }, { name: "asc" }],
      }),
      prisma.workShift.findMany({
        include: { employee: { select: { name: true, position: true } } },
        orderBy: { startAt: "asc" },
      }),
      prisma.expense.findMany({
        where: { category: "Salarios", employeeId: { not: null } },
        include: { employee: { select: { name: true } } },
        orderBy: { date: "desc" },
        take: 40,
      }),
      prisma.employeeRole.findMany({
        orderBy: [{ active: "desc" }, { name: "asc" }],
      }),
    ]);

    return {
      roles: roles.map((role) => ({
        id: role.id,
        name: role.name,
        salary: Number(role.salary),
        salaryCurrency: role.salaryCurrency,
        areas: role.areas,
        active: role.active,
        notes: role.notes,
      })),
      employees: employees.map((employee) => ({
        id: employee.id,
        name: employee.name,
        roleId: employee.roleId,
        roleName: employee.role?.name ?? employee.position,
        roleAreas: employee.role?.areas ?? "",
        position: employee.role?.name ?? employee.position,
        phone: employee.phone,
        email: employee.email,
        address: employee.address,
        salary: Number(employee.salary),
        salaryCurrency: employee.salaryCurrency,
        payFrequency: employee.payFrequency,
        paymentMethod: employee.paymentMethod,
        workMode: employee.workMode,
        status: employee.status,
        hireDate: employee.hireDate?.toISOString() ?? null,
        notes: employee.notes,
      })),
      shifts: shifts.map((shift) => ({
        id: shift.id,
        employeeId: shift.employeeId,
        employeeName: shift.employee.name,
        position: shift.employee.position,
        startAt: shift.startAt.toISOString(),
        endAt: shift.endAt.toISOString(),
        status: shift.status,
        notes: shift.notes,
      })),
      payments: payments.map((payment) => ({
        id: payment.id,
        employeeName: payment.employee?.name ?? "Empleado",
        description: payment.description,
        amount: Number(payment.amount),
        currency: payment.currency,
        method: payment.method,
        date: payment.date.toISOString(),
      })),
      monthPayments: payments
        .filter((payment) => payment.date >= startOfMonth)
        .reduce(
          (acc, payment) => {
            if (payment.currency === "CUP" || payment.currency === "USD") {
              acc[payment.currency] += Number(payment.amount);
            }
            return acc;
          },
          { CUP: 0, USD: 0 }
        ),
      now: now.toISOString(),
    };
  } catch {
    return null;
  }
}

async function EmployeesContent() {
  const data = await getData();
  if (!data) {
    return (
      <EmptyState
        title="No se pudo cargar el equipo"
        text="Revisa la conexión con la base de datos y ejecuta npx prisma db push."
      />
    );
  }

  const now = new Date(data.now);
  const active = data.employees.filter((employee) => employee.status === "ACTIVE");
  const payroll = { CUP: 0, USD: 0 };
  for (const employee of active) {
    if (employee.salaryCurrency === "CUP" || employee.salaryCurrency === "USD") {
      payroll[employee.salaryCurrency] += monthlySalary(
        employee.salary,
        employee.payFrequency
      );
    }
  }
  const onShift = data.shifts.filter(
    (shift) =>
      new Date(shift.startAt) <= now &&
      new Date(shift.endAt) >= now &&
      shift.status !== "COMPLETED" &&
      shift.status !== "ABSENT"
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard
          label="Equipo activo"
          value={String(active.length)}
          icon={UsersRound}
          hint={`${data.employees.length} empleados registrados`}
        />
        <StatCard
          label="Nómina mensual"
          value={formatMoney(payroll.CUP, "CUP")}
          icon={HandCoins}
          tone="info"
          hint={`${formatMoney(payroll.USD, "USD")} en USD`}
        />
        <StatCard
          label="En turno ahora"
          value={String(onShift.length)}
          icon={UserCheck}
          tone={onShift.length > 0 ? "success" : "default"}
          hint={onShift.map((shift) => shift.employeeName).join(", ") || "Sin turnos activos"}
        />
        <StatCard
          label="Salarios pagados (mes)"
          value={formatMoney(data.monthPayments.CUP, "CUP")}
          icon={CalendarClock}
          tone="warning"
          hint={formatMoney(data.monthPayments.USD, "USD")}
        />
      </div>

      <EmployeesClient
        employees={data.employees}
        roles={data.roles}
        shifts={data.shifts}
        payments={data.payments}
        now={data.now}
      />
    </div>
  );
}

export default function EmployeesPage() {
  return (
    <AppShell>
      <PageHeader
        icon={UsersRound}
        eyebrow="Personas"
        title="Empleados y turnos"
        subtitle="Organiza a tu equipo, programa turnos, controla salarios y registra cada pago."
        action={<ExportButtons report="empleados" />}
      />
      <Suspense fallback={<LoadingState rows={4} />}>
        <EmployeesContent />
      </Suspense>
    </AppShell>
  );
}
