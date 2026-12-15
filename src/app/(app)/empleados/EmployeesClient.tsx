"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Banknote,
  Briefcase,
  Calendar,
  CalendarClock,
  CalendarDays,
  Clock3,
  CreditCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  UserCheck,
  UserRound,
  UsersRound,
  Wallet,
} from "lucide-react";
import {
  createEmployee,
  createEmployeeRole,
  createWorkShift,
  deleteEmployee,
  deleteEmployeeRole,
  deleteWorkShift,
  payEmployeeSalary,
  setWorkShiftStatus,
  updateEmployee,
  updateEmployeeRole,
  updateWorkShift,
} from "@/lib/actions";
import {
  EMPLOYEE_STATUS_LABELS,
  PAY_FREQUENCY_LABELS,
  PAYMENT_METHOD_LABELS,
  SHIFT_STATUS_LABELS,
  WORK_MODE_LABELS,
  type PayFrequency,
  type PaymentMethod,
  type WorkMode,
} from "@/lib/types";
import {
  APP_TIME_ZONE,
  formatDate,
  formatMoney,
  formatTime,
  initials,
  todayInputValue,
} from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormMessage, DeleteButton } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";
import { ShiftCalendar } from "./ShiftCalendar";

type RoleRow = {
  id: string;
  name: string;
  salary: number;
  salaryCurrency: string;
  areas: string;
  active: boolean;
  notes: string | null;
};

type EmployeeRow = {
  id: string;
  name: string;
  roleId: string | null;
  roleName: string;
  roleAreas: string;
  position: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  salary: number;
  salaryCurrency: string;
  payFrequency: string;
  paymentMethod: string;
  workMode: string;
  status: string;
  hireDate: string | null;
  notes: string | null;
};

type ShiftRow = {
  id: string;
  employeeId: string;
  employeeName: string;
  position: string;
  startAt: string;
  endAt: string;
  status: string;
  notes: string | null;
};

type PaymentRow = {
  id: string;
  employeeName: string;
  description: string | null;
  amount: number;
  currency: string;
  method: string;
  date: string;
};

type Tab = "team" | "roles" | "shifts" | "calendar" | "payroll";

function monthlySalary(amount: number, frequency: string) {
  if (frequency === "WEEKLY") return amount * 4.333;
  if (frequency === "DAILY") return amount * 30;
  return amount;
}

function toLocalInput(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function nextHour() {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date;
}

function isoDate(value: Date | string) {
  const d = typeof value === "string" ? new Date(value) : value;
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function shiftTone(status: string) {
  if (status === "ACTIVE") return "success" as const;
  if (status === "ABSENT") return "danger" as const;
  if (status === "COMPLETED") return "default" as const;
  return "info" as const;
}

export function EmployeesClient({
  employees,
  roles,
  shifts,
  payments,
  now,
}: {
  employees: EmployeeRow[];
  roles: RoleRow[];
  shifts: ShiftRow[];
  payments: PaymentRow[];
  now: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("team");
  const [search, setSearch] = useState("");
  const [pending, startTransition] = useTransition();

  const [viewDate, setViewDate] = useState(() => {
    const d = new Date(now);
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [selectedDay, setSelectedDay] = useState(() => isoDate(now));
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );

  const [employeeDialog, setEmployeeDialog] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeRow | null>(
    null
  );
  const [employeeRoleId, setEmployeeRoleId] = useState(
    roles.find((role) => role.active)?.id ?? roles[0]?.id ?? ""
  );
  const [payFrequency, setPayFrequency] = useState("MONTHLY");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [workMode, setWorkMode] = useState("FULL_TIME");
  const [employeeStatus, setEmployeeStatus] = useState("ACTIVE");

  const [roleDialog, setRoleDialog] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleRow | null>(null);
  const [roleCurrency, setRoleCurrency] = useState("CUP");
  const [roleActive, setRoleActive] = useState(true);

  const [shiftDialog, setShiftDialog] = useState(false);
  const [editingShift, setEditingShift] = useState<ShiftRow | null>(null);
  const [shiftEmployeeIds, setShiftEmployeeIds] = useState<string[]>(
    employees.find((employee) => employee.status === "ACTIVE")?.id
      ? [employees.find((employee) => employee.status === "ACTIVE")!.id]
      : []
  );
  const [shiftStatus, setShiftStatus] = useState("SCHEDULED");
  const [shiftStart, setShiftStart] = useState(() => toLocalInput(nextHour()));
  const [shiftEnd, setShiftEnd] = useState(() => {
    const end = nextHour();
    end.setHours(end.getHours() + 8);
    return toLocalInput(end);
  });

  const [payOpen, setPayOpen] = useState(false);
  const [payEmployeeId, setPayEmployeeId] = useState(
    employees.find((employee) => employee.status === "ACTIVE")?.id ?? ""
  );
  const [payAmount, setPayAmount] = useState("");
  const [payCurrency, setPayCurrency] = useState("CUP");
  const [payMethod, setPayMethod] = useState("CASH");
  const [payDate, setPayDate] = useState(todayInputValue());
  const [payNotes, setPayNotes] = useState("");

  const activeEmployees = employees.filter(
    (employee) => employee.status === "ACTIVE"
  );
  const currentTime = useMemo(() => new Date(now), [now]);

  const nextShiftByEmployee = useMemo(() => {
    const map = new Map<string, ShiftRow>();
    for (const shift of shifts) {
      if (new Date(shift.endAt) < currentTime) continue;
      const existing = map.get(shift.employeeId);
      if (!existing || new Date(shift.startAt) < new Date(existing.startAt)) {
        map.set(shift.employeeId, shift);
      }
    }
    return map;
  }, [shifts, currentTime]);

  const filteredEmployees = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return employees;
    return employees.filter(
      (employee) =>
        employee.name.toLowerCase().includes(needle) ||
        employee.position.toLowerCase().includes(needle) ||
        employee.roleAreas.toLowerCase().includes(needle) ||
        (employee.phone ?? "").toLowerCase().includes(needle)
    );
  }, [employees, search]);

  const sortedShifts = useMemo(
    () =>
      [...shifts].sort(
        (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime()
      ),
    [shifts]
  );

  const recentShifts = sortedShifts.filter(
    (shift) => new Date(shift.startAt) <= currentTime
  );
  const upcomingShifts = sortedShifts
    .filter((shift) => new Date(shift.startAt) > currentTime)
    .sort(
      (a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()
    );

  const nextShifts = useMemo(() => {
    const groups = new Map<string, ShiftRow[]>();
    for (const shift of [...upcomingShifts, ...recentShifts.slice(0, 8)]) {
      const key = formatDate(shift.startAt);
      const list = groups.get(key) ?? [];
      list.push(shift);
      groups.set(key, list);
    }
    return [...groups.entries()].slice(0, 6);
  }, [upcomingShifts, recentShifts]);

  const shiftsByDay = useMemo(() => {
    const map = new Map<string, ShiftRow[]>();
    for (const shift of shifts) {
      const key = isoDate(shift.startAt);
      const list = map.get(key) ?? [];
      list.push(shift);
      map.set(key, list);
    }
    return map;
  }, [shifts]);

  const monthShifts = useMemo(
    () =>
      shifts.filter((shift) => {
        const date = new Date(shift.startAt);
        return (
          date.getFullYear() === viewDate.getFullYear() &&
          date.getMonth() === viewDate.getMonth()
        );
      }),
    [shifts, viewDate]
  );

  const selectedDayShifts = shiftsByDay.get(selectedDay) ?? [];
  const monthScheduledEmployees = new Set(
    monthShifts.map((shift) => shift.employeeId)
  ).size;
  const monthHours =
    Math.round(
      monthShifts.reduce(
        (acc, shift) =>
          acc +
          Math.max(
            0,
            (new Date(shift.endAt).getTime() -
              new Date(shift.startAt).getTime()) /
              3600000
          ),
        0
      ) * 10
    ) / 10;
  const selectedDateLabel = new Date(
    `${selectedDay}T00:00:00`
  ).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: APP_TIME_ZONE,
  });

  function openEmployee(employee?: EmployeeRow) {
    setEditingEmployee(employee ?? null);
    setEmployeeRoleId(
      employee?.roleId ??
        roles.find((role) => role.active)?.id ??
        roles[0]?.id ??
        ""
    );
    setPayFrequency(employee?.payFrequency ?? "MONTHLY");
    setPaymentMethod(employee?.paymentMethod ?? "CASH");
    setWorkMode(employee?.workMode ?? "FULL_TIME");
    setEmployeeStatus(employee?.status ?? "ACTIVE");
    setMessage({});
    setEmployeeDialog(true);
  }

  function submitEmployee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employeeRoleId) {
      setMessage({ error: "Selecciona un rol para el empleado." });
      return;
    }
    const formData = new FormData(event.currentTarget);
    formData.set("roleId", employeeRoleId);
    formData.set("payFrequency", payFrequency);
    formData.set("paymentMethod", paymentMethod);
    formData.set("workMode", workMode);
    formData.set("status", employeeStatus);
    startTransition(async () => {
      const result = editingEmployee
        ? await updateEmployee(editingEmployee.id, formData)
        : await createEmployee(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setEmployeeDialog(false);
      setEditingEmployee(null);
      setMessage({});
      router.refresh();
    });
  }

  function openRole(role?: RoleRow) {
    setEditingRole(role ?? null);
    setRoleCurrency(role?.salaryCurrency ?? "CUP");
    setRoleActive(role?.active ?? true);
    setMessage({});
    setRoleDialog(true);
  }

  function submitRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("salaryCurrency", roleCurrency);
    formData.set("active", roleActive ? "true" : "false");
    startTransition(async () => {
      const result = editingRole
        ? await updateEmployeeRole(editingRole.id, formData)
        : await createEmployeeRole(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setRoleDialog(false);
      setEditingRole(null);
      setMessage({});
      router.refresh();
    });
  }

  function openShift(employee?: EmployeeRow, dateKey?: string) {
    setEditingShift(null);
    setShiftEmployeeIds(
      employee?.id
        ? [employee.id]
        : activeEmployees[0]?.id
          ? [activeEmployees[0].id]
          : employees[0]?.id
            ? [employees[0].id]
            : []
    );
    setShiftStatus("SCHEDULED");
    const base = dateKey ? new Date(`${dateKey}T00:00:00`) : nextHour();
    base.setHours(dateKey ? 8 : base.getHours(), 0, 0, 0);
    const start = base;
    const end = new Date(start);
    end.setHours(end.getHours() + 8);
    setShiftStart(toLocalInput(start));
    setShiftEnd(toLocalInput(end));
    if (dateKey) setSelectedDay(dateKey);
    setMessage({});
    setShiftDialog(true);
  }

  function openEditShift(shift: ShiftRow) {
    setEditingShift(shift);
    setShiftEmployeeIds([shift.employeeId]);
    setShiftStatus(shift.status);
    setShiftStart(toLocalInput(shift.startAt));
    setShiftEnd(toLocalInput(shift.endAt));
    setMessage({});
    setShiftDialog(true);
  }

  function submitShift(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.delete("employeeId");
    if (editingShift) {
      formData.set("employeeId", shiftEmployeeIds[0] ?? "");
    } else {
      for (const employeeId of shiftEmployeeIds) {
        formData.append("employeeId", employeeId);
      }
    }
    formData.set("status", shiftStatus);
    formData.set("startAt", shiftStart);
    formData.set("endAt", shiftEnd);
    startTransition(async () => {
      const result = editingShift
        ? await updateWorkShift(editingShift.id, formData)
        : await createWorkShift(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setShiftDialog(false);
      setEditingShift(null);
      setMessage({});
      router.refresh();
    });
  }

  function toggleShiftEmployee(employeeId: string) {
    setShiftEmployeeIds((previous) =>
      previous.includes(employeeId)
        ? previous.filter((id) => id !== employeeId)
        : [...previous, employeeId]
    );
  }

  function quickShiftStatus(id: string, status: string) {
    startTransition(async () => {
      const result = await setWorkShiftStatus(id, status);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({});
      router.refresh();
    });
  }

  function openPay(employee?: EmployeeRow) {
    const target =
      employee ??
      employees.find((item) => item.id === payEmployeeId) ??
      activeEmployees[0];
    if (target) {
      setPayEmployeeId(target.id);
      setPayAmount(String(target.salary));
      setPayCurrency(target.salaryCurrency);
      setPayMethod(target.paymentMethod === "TRANSFER" ? "TRANSFER" : "CASH");
    }
    setPayDate(todayInputValue());
    setPayNotes("");
    setMessage({});
    setPayOpen(true);
  }

  function submitPay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("employeeId", payEmployeeId);
    formData.set("amount", payAmount);
    formData.set("currency", payCurrency);
    formData.set("method", payMethod);
    formData.set("date", payDate);
    formData.set("notes", payNotes);
    startTransition(async () => {
      const result = await payEmployeeSalary(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setPayOpen(false);
      setMessage({});
      router.refresh();
    });
  }

  const payTarget = employees.find((employee) => employee.id === payEmployeeId);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-[var(--shadow-soft-sm)] lg:flex-row lg:items-center lg:justify-between">
        <div className="soft-inset flex w-full rounded-2xl p-1 lg:w-auto">
          {[
            { value: "team", label: "Equipo", icon: UsersRound, count: employees.length },
            { value: "roles", label: "Roles", icon: Briefcase, count: roles.length },
            { value: "shifts", label: "Turnos", icon: CalendarClock, count: upcomingShifts.length },
            { value: "calendar", label: "Calendario", icon: Calendar, count: shifts.length },
            { value: "payroll", label: "Pagos", icon: Wallet, count: payments.length },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => {
                setTab(option.value as Tab);
                setMessage({});
              }}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[0.72rem] font-semibold transition-all lg:flex-none",
                tab === option.value
                  ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <option.icon className="size-3.5" />
              {option.label}
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[0.58rem] font-bold">
                {option.count}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "team" && (
            <Button onClick={() => openEmployee()}>
              <Plus />
              Nuevo empleado
            </Button>
          )}
          {tab === "roles" && (
            <Button onClick={() => openRole()}>
              <Plus />
              Nuevo rol
            </Button>
          )}
          {tab === "shifts" && (
            <Button onClick={() => openShift()}>
              <CalendarDays />
              Programar turno
            </Button>
          )}
          {tab === "payroll" && (
            <Button onClick={() => openPay()}>
              <Banknote />
              Pagar salario
            </Button>
          )}
          {tab === "calendar" && (
            <Button onClick={() => openShift(undefined, isoDate(viewDate))}>
              <Plus />
              Nuevo turno
            </Button>
          )}
        </div>
      </div>

      {message.error && <FormMessage error={message.error} />}

      {tab === "team" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-heading text-base font-bold">Tu equipo</p>
              <p className="text-xs text-muted-foreground">
                {activeEmployees.length} activos · {employees.length - activeEmployees.length} inactivos
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por nombre o cargo..."
                className="bg-card pl-9 shadow-[var(--shadow-soft-sm)]"
              />
            </div>
          </div>

          {filteredEmployees.length === 0 ? (
            <EmptyState
              icon={<UsersRound className="size-5" />}
              title={employees.length === 0 ? "Aún no hay empleados" : "Sin resultados"}
              text={
                employees.length === 0
                  ? "Agrega a tu primer empleado para controlar turnos y salarios."
                  : "Prueba con otro nombre o cargo."
              }
              action={
                employees.length === 0 ? (
                  <Button size="sm" onClick={() => openEmployee()}>
                    <Plus />
                    Agregar empleado
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredEmployees.map((employee) => {
                const nextShift = nextShiftByEmployee.get(employee.id);
                return (
                  <div
                    key={employee.id}
                    className={cn(
                      "soft-hover flex flex-col rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]",
                      employee.status !== "ACTIVE" && "opacity-70"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 font-heading text-sm font-bold text-primary">
                        {initials(employee.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate font-heading text-sm font-bold">
                            {employee.name}
                          </p>
                          {employee.status === "ACTIVE" ? (
                            <BadgeCheck className="size-3.5 shrink-0 text-emerald-500" />
                          ) : null}
                        </div>
                        <p className="text-[0.68rem] text-muted-foreground">
                          {employee.position}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <ToneBadge
                            tone={
                              employee.status === "ACTIVE" ? "success" : "default"
                            }
                          >
                            {EMPLOYEE_STATUS_LABELS[employee.status] ?? employee.status}
                          </ToneBadge>
                          <ToneBadge tone="info">
                            {WORK_MODE_LABELS[employee.workMode as WorkMode] ??
                              employee.workMode}
                          </ToneBadge>
                          {employee.roleAreas
                            .split(",")
                            .map((area) => area.trim())
                            .filter(Boolean)
                            .map((area) => (
                              <ToneBadge key={area} tone="default">
                                <MapPin className="size-2.5" />
                                {area}
                              </ToneBadge>
                            ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1.5 rounded-2xl bg-muted/30 px-3 py-2.5 text-[0.68rem]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Wallet className="size-3.5" />
                          Salario
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatMoney(employee.salary, employee.salaryCurrency)}
                          <span className="ml-1 text-[0.6rem] font-normal text-muted-foreground">
                            /{PAY_FREQUENCY_LABELS[employee.payFrequency as PayFrequency]?.toLowerCase() ?? "mes"}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          {employee.paymentMethod === "TRANSFER" ? (
                            <CreditCard className="size-3.5" />
                          ) : (
                            <Banknote className="size-3.5" />
                          )}
                          Pago
                        </span>
                        <span className="font-medium">
                          {PAYMENT_METHOD_LABELS[employee.paymentMethod as PaymentMethod] ??
                            employee.paymentMethod}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Clock3 className="size-3.5" />
                          Próximo turno
                        </span>
                        <span className="font-medium">
                          {nextShift
                            ? `${formatDate(nextShift.startAt)} · ${formatTime(nextShift.startAt)}`
                            : "Sin turno"}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.62rem] text-muted-foreground">
                      {employee.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="size-3" />
                          {employee.phone}
                        </span>
                      )}
                      {employee.email && (
                        <span className="flex items-center gap-1 truncate">
                          <Mail className="size-3" />
                          {employee.email}
                        </span>
                      )}
                      {employee.address && (
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="size-3" />
                          {employee.address}
                        </span>
                      )}
                    </div>

                    <div className="mt-auto flex items-center gap-1.5 pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => openEmployee(employee)}
                      >
                        <Pencil />
                        Editar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1"
                        onClick={() => openPay(employee)}
                      >
                        <Banknote />
                        Pagar
                      </Button>
                      <DeleteButton
                        action={deleteEmployee}
                        id={employee.id}
                        iconOnly
                        confirmText="¿Eliminar este empleado? Si tiene ventas, caja o pagos, el sistema lo protegerá."
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "roles" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-heading text-base font-bold">Roles y áreas</p>
              <p className="text-xs text-muted-foreground">
                El rol define el cargo, el salario y las áreas donde trabaja el
                empleado. Al cambiar un rol se actualizan sus empleados.
              </p>
            </div>
          </div>

          {roles.length === 0 ? (
            <EmptyState
              icon={<Briefcase className="size-5" />}
              title="Aún no hay roles"
              text="Crea roles como Cocinero, Vendedor o Almacenero con su salario y áreas."
              action={
                <Button size="sm" onClick={() => openRole()}>
                  <Plus />
                  Crear rol
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {roles.map((role) => {
                const assigned = employees.filter(
                  (employee) => employee.roleId === role.id
                ).length;
                const areas = role.areas
                  .split(",")
                  .map((area) => area.trim())
                  .filter(Boolean);
                return (
                  <div
                    key={role.id}
                    className={cn(
                      "soft-hover flex flex-col rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]",
                      !role.active && "opacity-70"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                        <Briefcase className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-heading text-sm font-bold">
                            {role.name}
                          </p>
                          <ToneBadge tone={role.active ? "success" : "default"}>
                            {role.active ? "Activo" : "Inactivo"}
                          </ToneBadge>
                        </div>
                        <p className="text-[0.68rem] text-muted-foreground">
                          {assigned} empleado{assigned === 1 ? "" : "s"} ·{" "}
                          {formatMoney(role.salary, role.salaryCurrency)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {areas.length === 0 ? (
                        <span className="text-[0.65rem] text-muted-foreground">
                          Sin áreas definidas
                        </span>
                      ) : (
                        areas.map((area) => (
                          <ToneBadge key={area} tone="info">
                            <MapPin className="size-2.5" />
                            {area}
                          </ToneBadge>
                        ))
                      )}
                    </div>
                    {role.notes && (
                      <p className="mt-2 text-[0.65rem] text-muted-foreground">
                        {role.notes}
                      </p>
                    )}
                    <div className="mt-auto flex items-center gap-1.5 pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => openRole(role)}
                      >
                        <Pencil />
                        Editar
                      </Button>
                      <DeleteButton
                        action={deleteEmployeeRole}
                        id={role.id}
                        iconOnly
                        confirmText={`¿Eliminar el rol "${role.name}"?`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "shifts" && (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 p-4">
              <div>
                <p className="font-heading text-sm font-bold">Agenda de turnos</p>
                <p className="text-[0.68rem] text-muted-foreground">
                  {upcomingShifts.length} próximos · {recentShifts.length} anteriores
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => openShift()}>
                <Plus />
                Turno
              </Button>
            </div>

            {shifts.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<CalendarClock className="size-5" />}
                  title="Sin turnos programados"
                  text="Crea turnos para saber quién trabaja y cuándo cerrar la caja."
                  action={
                    <Button size="sm" onClick={() => openShift()}>
                      <Plus />
                      Programar turno
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-border/40">
                {nextShifts.map(([date, list]) => (
                  <div key={date} className="p-3 sm:p-4">
                    <p className="mb-2 flex items-center gap-1.5 text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                      <CalendarDays className="size-3.5" />
                      {date}
                    </p>
                    <div className="space-y-1.5">
                      {list.map((shift) => {
                        const active =
                          new Date(shift.startAt) <= currentTime &&
                          new Date(shift.endAt) >= currentTime &&
                          shift.status !== "COMPLETED" &&
                          shift.status !== "ABSENT";
                        return (
                          <div
                            key={shift.id}
                            className={cn(
                              "flex flex-wrap items-center gap-3 rounded-2xl px-3 py-2.5",
                              active ? "bg-primary/8" : "bg-muted/30"
                            )}
                          >
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-[var(--shadow-soft-sm)]">
                              <UserRound className="size-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                                {shift.employeeName}
                                <ToneBadge tone={shiftTone(shift.status)}>
                                  {SHIFT_STATUS_LABELS[shift.status as keyof typeof SHIFT_STATUS_LABELS] ??
                                    shift.status}
                                </ToneBadge>
                                {active && (
                                  <span className="flex items-center gap-1 text-[0.6rem] font-medium text-emerald-600 dark:text-emerald-400">
                                    <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                                    Ahora
                                  </span>
                                )}
                              </p>
                              <p className="text-[0.65rem] text-muted-foreground">
                                {formatTime(shift.startAt)} – {formatTime(shift.endAt)} ·{" "}
                                {shift.position}
                                {shift.notes ? ` · ${shift.notes}` : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-0.5">
                              {shift.status === "SCHEDULED" && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => quickShiftStatus(shift.id, "ACTIVE")}
                                  disabled={pending}
                                >
                                  <UserCheck />
                                  Iniciar
                                </Button>
                              )}
                              {shift.status === "ACTIVE" && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() =>
                                    quickShiftStatus(shift.id, "COMPLETED")
                                  }
                                  disabled={pending}
                                >
                                  <BadgeCheck />
                                  Terminar
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => openEditShift(shift)}
                                aria-label="Editar turno"
                                className="text-muted-foreground"
                              >
                                <Pencil />
                              </Button>
                              <DeleteButton
                                action={deleteWorkShift}
                                id={shift.id}
                                iconOnly
                                confirmText="¿Eliminar este turno del calendario?"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
            <p className="flex items-center gap-2 font-heading text-sm font-bold">
              <UserCheck className="size-4 text-primary" />
              Quién está en turno
            </p>
            <div className="mt-3 space-y-2">
              {employees.map((employee) => {
                const shift = nextShiftByEmployee.get(employee.id);
                const active =
                  shift &&
                  new Date(shift.startAt) <= currentTime &&
                  new Date(shift.endAt) >= currentTime &&
                  shift.status !== "COMPLETED" &&
                  shift.status !== "ABSENT";
                return (
                  <div
                    key={employee.id}
                    className="flex items-center gap-2.5 rounded-2xl bg-muted/30 px-3 py-2"
                  >
                    <span className="flex size-8 items-center justify-center rounded-xl bg-card text-[0.62rem] font-bold text-primary shadow-[var(--shadow-soft-sm)]">
                      {initials(employee.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">
                        {employee.name}
                      </p>
                      <p className="text-[0.6rem] text-muted-foreground">
                        {shift
                          ? `${formatTime(shift.startAt)} – ${formatTime(shift.endAt)}`
                          : "Sin turno programado"}
                      </p>
                    </div>
                    <ToneBadge
                      tone={
                        employee.status !== "ACTIVE"
                          ? "default"
                          : active
                            ? "success"
                            : "info"
                      }
                    >
                      {employee.status !== "ACTIVE"
                        ? "Inactivo"
                        : active
                          ? "En turno"
                          : "Libre"}
                    </ToneBadge>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 rounded-xl bg-primary/8 px-3 py-2 text-[0.65rem] text-muted-foreground">
              Al abrir caja puedes vincular el turno para que se cierre solo cuando termine.
            </p>
          </div>
        </div>
      )}

      {tab === "payroll" && (
        <div className="grid items-start gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
          <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)] xl:sticky xl:top-24">
            <p className="flex items-center gap-2 font-heading text-sm font-bold">
              <Banknote className="size-4 text-primary" />
              Registrar pago de salario
            </p>
            <p className="text-[0.68rem] text-muted-foreground">
              Se registra como gasto de nómina y sale de la caja si es efectivo.
            </p>
            <form onSubmit={submitPay} className="mt-3 space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Empleado</Label>
                <Select
                  value={payEmployeeId}
                  onValueChange={(value) => {
                    setPayEmployeeId(value);
                    const employee = employees.find((item) => item.id === value);
                    if (employee) {
                      setPayAmount(String(employee.salary));
                      setPayCurrency(employee.salaryCurrency);
                      setPayMethod(
                        employee.paymentMethod === "TRANSFER" ? "TRANSFER" : "CASH"
                      );
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Seleccionar empleado" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((employee) => (
                      <SelectItem key={employee.id} value={employee.id}>
                        {employee.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pay-amount" className="text-xs">
                    Monto
                  </Label>
                  <Input
                    id="pay-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={payAmount}
                    onChange={(event) => setPayAmount(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Moneda</Label>
                  <Select value={payCurrency} onValueChange={setPayCurrency}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CUP">CUP</SelectItem>
                      <SelectItem value="USD">USD</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Método</Label>
                  <Select value={payMethod} onValueChange={setPayMethod}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CASH">Efectivo</SelectItem>
                      <SelectItem value="TRANSFER">Transferencia</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pay-date" className="text-xs">
                    Fecha
                  </Label>
                  <Input
                    id="pay-date"
                    type="date"
                    value={payDate}
                    onChange={(event) => setPayDate(event.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pay-notes" className="text-xs">
                  Nota
                </Label>
                <Input
                  id="pay-notes"
                  value={payNotes}
                  onChange={(event) => setPayNotes(event.target.value)}
                  placeholder="Ej: quincena, bono..."
                />
              </div>
              {payTarget && (
                <div className="rounded-2xl bg-muted/35 px-3 py-2.5 text-[0.68rem]">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Salario mensual estimado</span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(
                        monthlySalary(payTarget.salary, payTarget.payFrequency),
                        payTarget.salaryCurrency
                      )}
                    </span>
                  </div>
                </div>
              )}
              <FormMessage error={message.error} />
              <Button type="submit" disabled={pending || !payEmployeeId} className="w-full">
                <Banknote />
                {pending ? "Registrando..." : "Registrar pago"}
              </Button>
            </form>
          </div>

          <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
            <div className="border-b border-border/50 p-4">
              <p className="font-heading text-sm font-bold">Historial de pagos</p>
              <p className="text-[0.68rem] text-muted-foreground">
                {payments.length} pagos de salario registrados
              </p>
            </div>
            {payments.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<Wallet className="size-5" />}
                  title="Sin pagos registrados"
                  text="Los salarios pagados aparecerán aquí y en tus gastos."
                />
              </div>
            ) : (
              <div className="divide-y divide-border/40">
                {payments.map((payment) => (
                  <div
                    key={payment.id}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/25"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-300">
                      <Banknote className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold">{payment.employeeName}</p>
                      <p className="text-[0.62rem] text-muted-foreground">
                        {formatDate(payment.date)} ·{" "}
                        {payment.method === "TRANSFER" ? "Transferencia" : "Efectivo"}
                        {payment.description ? ` · ${payment.description}` : ""}
                      </p>
                    </div>
                    <p className="text-xs font-bold tabular-nums">
                      {formatMoney(payment.amount, payment.currency)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "calendar" && (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="rounded-3xl bg-card p-3 shadow-[var(--shadow-soft)] sm:p-4">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-heading text-sm font-bold">
                  Planificación de turnos
                </p>
                <p className="text-[0.68rem] text-muted-foreground">
                  Toca un día para ver el detalle. Usa los desplegables del
                  calendario para saltar a cualquier mes o año.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[0.62rem] font-semibold">
                <span className="rounded-full bg-muted/40 px-2.5 py-1">
                  {monthShifts.length} turnos
                </span>
                <span className="rounded-full bg-muted/40 px-2.5 py-1">
                  {monthScheduledEmployees} personas
                </span>
                <span className="rounded-full bg-muted/40 px-2.5 py-1">
                  {monthHours} h
                </span>
              </div>
            </div>
            <ShiftCalendar
              shiftsByDay={shiftsByDay}
              viewDate={viewDate}
              onViewDateChange={setViewDate}
              selectedDay={selectedDay}
              onSelectDay={setSelectedDay}
              todayKey={isoDate(new Date(now))}
            />
          </div>

          <div className="space-y-3 xl:sticky xl:top-24">
            <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[0.6rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                    Día seleccionado
                  </p>
                  <p className="font-heading text-sm font-bold capitalize">
                    {selectedDateLabel}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => openShift(undefined, selectedDay)}
                >
                  <Plus />
                  Turno
                </Button>
              </div>

              <div className="mt-3 space-y-2">
                {selectedDayShifts.length === 0 ? (
                  <div className="rounded-2xl bg-muted/30 px-3 py-6 text-center">
                    <CalendarDays className="mx-auto size-5 text-muted-foreground" />
                    <p className="mt-2 text-xs font-semibold">
                      Sin turnos este día
                    </p>
                    <p className="text-[0.65rem] text-muted-foreground">
                      Programa el primero para cubrir la jornada.
                    </p>
                  </div>
                ) : (
                  selectedDayShifts
                    .slice()
                    .sort(
                      (a, b) =>
                        new Date(a.startAt).getTime() -
                        new Date(b.startAt).getTime()
                    )
                    .map((shift) => {
                      const active =
                        new Date(shift.startAt) <= currentTime &&
                        new Date(shift.endAt) >= currentTime &&
                        shift.status !== "COMPLETED" &&
                        shift.status !== "ABSENT";
                      return (
                        <div
                          key={shift.id}
                          className={cn(
                            "rounded-2xl px-3 py-2.5",
                            active ? "bg-primary/8" : "bg-muted/30"
                          )}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-card text-[0.6rem] font-bold text-primary shadow-[var(--shadow-soft-sm)]">
                              {initials(shift.employeeName)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold">
                                {shift.employeeName}
                              </p>
                              <p className="text-[0.62rem] text-muted-foreground">
                                {formatTime(shift.startAt)} –{" "}
                                {formatTime(shift.endAt)} · {shift.position}
                              </p>
                            </div>
                            <ToneBadge tone={shiftTone(shift.status)}>
                              {SHIFT_STATUS_LABELS[
                                shift.status as keyof typeof SHIFT_STATUS_LABELS
                              ] ?? shift.status}
                            </ToneBadge>
                          </div>
                          {shift.notes && (
                            <p className="mt-1.5 rounded-lg bg-card/60 px-2 py-1 text-[0.6rem] text-muted-foreground">
                              {shift.notes}
                            </p>
                          )}
                          <div className="mt-2 flex items-center gap-1">
                            {shift.status === "SCHEDULED" && (
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() =>
                                  quickShiftStatus(shift.id, "ACTIVE")
                                }
                                disabled={pending}
                              >
                                <UserCheck />
                                Iniciar
                              </Button>
                            )}
                            {shift.status === "ACTIVE" && (
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() =>
                                  quickShiftStatus(shift.id, "COMPLETED")
                                }
                                disabled={pending}
                              >
                                <BadgeCheck />
                                Terminar
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openEditShift(shift)}
                              aria-label="Editar turno"
                              className="ml-auto text-muted-foreground"
                            >
                              <Pencil />
                            </Button>
                            <DeleteButton
                              action={deleteWorkShift}
                              id={shift.id}
                              iconOnly
                              confirmText="¿Eliminar este turno del calendario?"
                            />
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            </div>

            <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
              <p className="font-heading text-sm font-bold">Resumen del mes</p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[0.65rem]">
                {[
                  {
                    label: "Programados",
                    count: monthShifts.filter((s) => s.status === "SCHEDULED")
                      .length,
                    tone: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
                  },
                  {
                    label: "En turno",
                    count: monthShifts.filter((s) => s.status === "ACTIVE")
                      .length,
                    tone: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
                  },
                  {
                    label: "Completados",
                    count: monthShifts.filter((s) => s.status === "COMPLETED")
                      .length,
                    tone: "bg-muted text-muted-foreground",
                  },
                  {
                    label: "Ausentes",
                    count: monthShifts.filter((s) => s.status === "ABSENT")
                      .length,
                    tone: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={cn("rounded-xl px-2.5 py-2", item.tone)}
                  >
                    <p className="text-base font-bold tabular-nums">
                      {item.count}
                    </p>
                    <p className="text-[0.58rem] font-semibold">{item.label}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 rounded-xl bg-muted/30 px-3 py-2 text-[0.62rem] text-muted-foreground">
                El calendario se guarda al instante. Al iniciar un turno puedes
                vincular la caja para cerrarla automáticamente.
              </p>
            </div>
          </div>
        </div>
      )}

      <Dialog
        open={roleDialog}
        onOpenChange={(open) => {
          setRoleDialog(open);
          if (!open) setEditingRole(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Briefcase className="size-4 text-primary" />
              {editingRole ? "Editar rol" : "Nuevo rol"}
            </DialogTitle>
            <DialogDescription>
              El rol define el cargo, el salario y las áreas donde trabaja el
              empleado.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitRole} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="role-name" className="text-xs">
                Nombre del rol / cargo
              </Label>
              <Input
                id="role-name"
                name="name"
                defaultValue={editingRole?.name ?? ""}
                placeholder="Ej: Cocinero, Vendedor, Almacenero"
                required
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="role-salary" className="text-xs">
                  Salario
                </Label>
                <Input
                  id="role-salary"
                  name="salary"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={editingRole?.salary ?? 0}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Moneda</Label>
                <Select value={roleCurrency} onValueChange={setRoleCurrency}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CUP">CUP</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-areas" className="text-xs">
                Áreas donde trabaja
              </Label>
              <Input
                id="role-areas"
                name="areas"
                defaultValue={editingRole?.areas ?? ""}
                placeholder="Ej: Cocina, Almacén, Piso de venta"
              />
              <p className="text-[0.62rem] text-muted-foreground">
                Separa las áreas con comas.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-notes" className="text-xs">
                Notas (opcional)
              </Label>
              <Textarea
                id="role-notes"
                name="notes"
                defaultValue={editingRole?.notes ?? ""}
                rows={2}
                placeholder="Ej: incluye propinas o responsabilidades"
              />
            </div>
            <Label className="flex items-center gap-1.5 text-xs font-medium">
              <input
                type="checkbox"
                checked={roleActive}
                onChange={(event) => setRoleActive(event.target.checked)}
                className="rounded"
              />
              Rol activo
            </Label>
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRoleDialog(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando..." : "Guardar rol"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={employeeDialog}
        onOpenChange={(open) => {
          setEmployeeDialog(open);
          if (!open) setEditingEmployee(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UsersRound className="size-4 text-primary" />
              {editingEmployee ? "Editar empleado" : "Nuevo empleado"}
            </DialogTitle>
            <DialogDescription>
              Datos personales, salario, forma de pago y modalidad de trabajo.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitEmployee} className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="employee-name" className="text-xs">
                  Nombre completo
                </Label>
                <Input
                  id="employee-name"
                  name="name"
                  defaultValue={editingEmployee?.name ?? ""}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Rol / cargo</Label>
                {roles.length === 0 ? (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[0.68rem] text-amber-700 dark:text-amber-300">
                    No hay roles creados. Ve a la pestaña Roles para crear el
                    primero.
                  </div>
                ) : (
                  <Select
                    value={employeeRoleId}
                    onValueChange={setEmployeeRoleId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Seleccionar rol" />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((role) => (
                        <SelectItem
                          key={role.id}
                          value={role.id}
                          disabled={!role.active && role.id !== employeeRoleId}
                        >
                          {role.name}
                          <span className="ml-2 text-xs text-muted-foreground">
                            {formatMoney(role.salary, role.salaryCurrency)}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="employee-phone" className="text-xs">
                  Teléfono
                </Label>
                <Input
                  id="employee-phone"
                  name="phone"
                  defaultValue={editingEmployee?.phone ?? ""}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="employee-email" className="text-xs">
                  Correo
                </Label>
                <Input
                  id="employee-email"
                  name="email"
                  type="email"
                  defaultValue={editingEmployee?.email ?? ""}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="employee-address" className="text-xs">
                  Dirección
                </Label>
                <Input
                  id="employee-address"
                  name="address"
                  defaultValue={editingEmployee?.address ?? ""}
                />
              </div>
            </div>

            {(() => {
              const selectedRole = roles.find(
                (role) => role.id === employeeRoleId
              );
              if (!selectedRole) return null;
              const areas = selectedRole.areas
                .split(",")
                .map((area) => area.trim())
                .filter(Boolean);
              return (
                <div className="rounded-2xl bg-muted/30 px-3 py-2.5 text-[0.68rem]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      Salario del rol
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(
                        selectedRole.salary,
                        selectedRole.salaryCurrency
                      )}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground">Áreas:</span>
                    {areas.length === 0 ? (
                      <span>sin áreas definidas</span>
                    ) : (
                      areas.map((area) => (
                        <ToneBadge key={area} tone="info">
                          {area}
                        </ToneBadge>
                      ))
                    )}
                  </div>
                </div>
              );
            })()}
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Frecuencia de pago</Label>
                <Select value={payFrequency} onValueChange={setPayFrequency}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MONTHLY">Mensual</SelectItem>
                    <SelectItem value="WEEKLY">Semanal</SelectItem>
                    <SelectItem value="DAILY">Diario</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Forma de pago</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASH">Efectivo</SelectItem>
                    <SelectItem value="TRANSFER">Transferencia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Modalidad</Label>
                <Select value={workMode} onValueChange={setWorkMode}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FULL_TIME">Tiempo completo</SelectItem>
                    <SelectItem value="PART_TIME">Medio tiempo</SelectItem>
                    <SelectItem value="SHIFT">Por turnos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Estado</Label>
                <Select value={employeeStatus} onValueChange={setEmployeeStatus}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE">Activo</SelectItem>
                    <SelectItem value="INACTIVE">Inactivo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="employee-hire" className="text-xs">
                  Fecha de alta
                </Label>
                <Input
                  id="employee-hire"
                  name="hireDate"
                  type="date"
                  defaultValue={
                    editingEmployee?.hireDate
                      ? todayInputValue(new Date(editingEmployee.hireDate))
                      : todayInputValue()
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="employee-notes" className="text-xs">
                  Notas
                </Label>
                <Input
                  id="employee-notes"
                  name="notes"
                  defaultValue={editingEmployee?.notes ?? ""}
                  placeholder="Horario, condiciones..."
                />
              </div>
            </div>

            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEmployeeDialog(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando..." : "Guardar empleado"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={shiftDialog}
        onOpenChange={(open) => {
          setShiftDialog(open);
          if (!open) setEditingShift(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="size-4 text-primary" />
              {editingShift ? "Editar turno" : "Programar turno"}
            </DialogTitle>
            <DialogDescription>
              Define inicio, fin y responsable. Puedes vincularlo a la caja.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitShift} className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">
                  {editingShift ? "Empleado" : "Empleados en este turno"}
                </Label>
                {!editingShift && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        setShiftEmployeeIds(
                          activeEmployees.map((employee) => employee.id)
                        )
                      }
                    >
                      Todos los activos
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setShiftEmployeeIds([])}
                    >
                      Limpiar
                    </Button>
                  </div>
                )}
              </div>
              {editingShift ? (
                <Select
                  value={shiftEmployeeIds[0] ?? ""}
                  onValueChange={(value) => setShiftEmployeeIds([value])}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Seleccionar empleado" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((employee) => (
                      <SelectItem key={employee.id} value={employee.id}>
                        {employee.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="max-h-52 space-y-1 overflow-y-auto rounded-2xl border border-border/60 bg-muted/20 p-1.5">
                  {employees.length === 0 ? (
                    <p className="px-2 py-3 text-center text-[0.68rem] text-muted-foreground">
                      Primero agrega empleados al equipo.
                    </p>
                  ) : (
                    employees.map((employee) => {
                      const checked = shiftEmployeeIds.includes(employee.id);
                      return (
                        <label
                          key={employee.id}
                          className={cn(
                            "flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors",
                            checked
                              ? "bg-primary/10"
                              : "hover:bg-muted/50",
                            employee.status !== "ACTIVE" && "opacity-60"
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleShiftEmployee(employee.id)}
                            className="size-3.5 rounded"
                          />
                          <span className="flex size-7 items-center justify-center rounded-lg bg-card text-[0.58rem] font-bold text-primary">
                            {initials(employee.name)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">
                              {employee.name}
                            </span>
                            <span className="block truncate text-[0.6rem] text-muted-foreground">
                              {employee.roleName}
                              {employee.roleAreas
                                ? ` · ${employee.roleAreas}`
                                : ""}
                            </span>
                          </span>
                          {employee.status !== "ACTIVE" && (
                            <ToneBadge tone="default">Inactivo</ToneBadge>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              )}
              {!editingShift && (
                <p className="text-[0.62rem] text-muted-foreground">
                  {shiftEmployeeIds.length === 0
                    ? "Selecciona al menos un empleado."
                    : `${shiftEmployeeIds.length} empleado(s) seleccionado(s). Se creará un turno para cada uno.`}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="shift-start" className="text-xs">
                  Inicio
                </Label>
                <Input
                  id="shift-start"
                  type="datetime-local"
                  value={shiftStart}
                  onChange={(event) => setShiftStart(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="shift-end" className="text-xs">
                  Fin
                </Label>
                <Input
                  id="shift-end"
                  type="datetime-local"
                  value={shiftEnd}
                  onChange={(event) => setShiftEnd(event.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Estado</Label>
              <Select value={shiftStatus} onValueChange={setShiftStatus}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SCHEDULED">Programado</SelectItem>
                  <SelectItem value="ACTIVE">En curso</SelectItem>
                  <SelectItem value="COMPLETED">Completado</SelectItem>
                  <SelectItem value="ABSENT">Ausente</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shift-notes" className="text-xs">
                Nota
              </Label>
              <Textarea
                id="shift-notes"
                name="notes"
                defaultValue={editingShift?.notes ?? ""}
                rows={2}
                placeholder="Ej: cubre la caja de la tarde"
              />
            </div>
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShiftDialog(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={pending || shiftEmployeeIds.length === 0}
              >
                {pending
                  ? "Guardando..."
                  : editingShift
                    ? "Guardar turno"
                    : `Crear ${shiftEmployeeIds.length || ""} turno${
                        shiftEmployeeIds.length === 1 ? "" : "s"
                      }`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Banknote className="size-4 text-primary" />
              Pagar salario
            </DialogTitle>
            <DialogDescription>
              El pago se registra en gastos y se descuenta de la caja si es efectivo.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitPay} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Empleado</Label>
              <Select
                value={payEmployeeId}
                onValueChange={(value) => {
                  setPayEmployeeId(value);
                  const employee = employees.find((item) => item.id === value);
                  if (employee) {
                    setPayAmount(String(employee.salary));
                    setPayCurrency(employee.salaryCurrency);
                    setPayMethod(
                      employee.paymentMethod === "TRANSFER" ? "TRANSFER" : "CASH"
                    );
                  }
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Seleccionar empleado" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="dialog-pay-amount" className="text-xs">
                  Monto
                </Label>
                <Input
                  id="dialog-pay-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={payAmount}
                  onChange={(event) => setPayAmount(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Moneda</Label>
                <Select value={payCurrency} onValueChange={setPayCurrency}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CUP">CUP</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Método</Label>
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASH">Efectivo</SelectItem>
                    <SelectItem value="TRANSFER">Transferencia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dialog-pay-date" className="text-xs">
                  Fecha
                </Label>
                <Input
                  id="dialog-pay-date"
                  type="date"
                  value={payDate}
                  onChange={(event) => setPayDate(event.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dialog-pay-notes" className="text-xs">
                Nota
              </Label>
              <Input
                id="dialog-pay-notes"
                value={payNotes}
                onChange={(event) => setPayNotes(event.target.value)}
                placeholder="Ej: pago quincenal"
              />
            </div>
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending || !payEmployeeId}>
                {pending ? "Registrando..." : "Confirmar pago"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
