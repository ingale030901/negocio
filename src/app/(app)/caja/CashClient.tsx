"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CircleCheck,
  Clock3,
  Landmark,
  LockKeyhole,
  NotebookPen,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { closeCashSession, openCashSession } from "@/lib/actions";
import {
  buildDayOptions,
  dayKey,
  formatDateTime,
  formatMoney,
  formatTime,
  groupByDay,
} from "@/lib/format";
import type { CashSummary, Money } from "@/lib/finance";
import {
  CASH_DENOMINATIONS,
  denominationFieldName,
  greedyDenominationCounts,
  round2,
} from "@/lib/payments";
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
import { FormMessage } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import {
  DayFilterControls,
  DayGroupHeader,
  RecordSearchInput,
} from "@/components/records-filters";
import { cn } from "@/lib/utils";

type SessionRow = {
  id: string;
  openedAt: string;
  closedAt: string | null;
  autoCloseAt: string | null;
  autoClosed: boolean;
  employeeName: string | null;
  shiftLabel: string | null;
  notes: string | null;
  summary: CashSummary;
};

type EmployeeOption = { id: string; name: string; position: string | null };

type ShiftOption = {
  id: string;
  employeeId: string;
  employeeName: string;
  startAt: string;
  endAt: string;
  status: string;
};

type AutoCloseMode = "NONE" | "SHIFT" | "AT";

const emptyMoney: Money = { CUP: 0, USD: 0 };

export function CashClient({
  sessions,
  employees,
  shifts,
  cashOpen,
}: {
  sessions: SessionRow[];
  employees: EmployeeOption[];
  shifts: ShiftOption[];
  cashOpen: boolean;
}) {
  const router = useRouter();
  const open = cashOpen
    ? (sessions.find((session) => session.closedAt === null) ?? null)
    : null;
  const [openingCUP, setOpeningCUP] = useState("");
  const [openingUSD, setOpeningUSD] = useState("");
  const [openingNotes, setOpeningNotes] = useState("");
  const [employeeId, setEmployeeId] = useState("none");
  const [workShiftId, setWorkShiftId] = useState("none");
  const [autoCloseMode, setAutoCloseMode] = useState<AutoCloseMode>("NONE");
  const [autoCloseAt, setAutoCloseAt] = useState("");
  const [closing, setClosing] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<string, string>>({});
  const [closeNotes, setCloseNotes] = useState("");
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [currency, setCurrency] = useState<"CUP" | "USD">("CUP");
  const [historySearch, setHistorySearch] = useState("");
  const [historyDay, setHistoryDay] = useState("");
  const [historyGrouped, setHistoryGrouped] = useState(true);

  const historyDays = useMemo(
    () => buildDayOptions(sessions.map((session) => session.openedAt)),
    [sessions]
  );
  const filteredSessions = useMemo(() => {
    const needle = historySearch.trim().toLowerCase();
    return sessions.filter((session) => {
      if (historyDay && dayKey(session.openedAt) !== historyDay) return false;
      if (!needle) return true;
      return (
        formatDateTime(session.openedAt).toLowerCase().includes(needle) ||
        (session.employeeName ?? "").toLowerCase().includes(needle) ||
        (session.shiftLabel ?? "").toLowerCase().includes(needle) ||
        (session.notes ?? "").toLowerCase().includes(needle) ||
        (session.closedAt ? formatTime(session.closedAt) : "abierta")
          .toLowerCase()
          .includes(needle)
      );
    });
  }, [sessions, historySearch, historyDay]);
  const sessionGroups = useMemo(
    () => groupByDay(filteredSessions, (session) => session.openedAt),
    [filteredSessions]
  );

  const shiftOptions = shifts.filter(
    (shift) => employeeId === "none" || shift.employeeId === employeeId
  );
  const selectedShift = shifts.find((shift) => shift.id === workShiftId);

  function openSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (autoCloseMode === "SHIFT" && workShiftId === "none") {
      setMessage({ error: "Selecciona el turno para cerrar la caja al terminarlo." });
      return;
    }
    if (autoCloseMode === "AT" && !autoCloseAt) {
      setMessage({ error: "Indica la fecha y hora del cierre automático." });
      return;
    }
    const formData = new FormData();
    formData.set("openingCUP", openingCUP || "0");
    formData.set("openingUSD", openingUSD || "0");
    formData.set("notes", openingNotes);
    formData.set("employeeId", employeeId === "none" ? "" : employeeId);
    formData.set("workShiftId", workShiftId === "none" ? "" : workShiftId);
    formData.set("autoCloseMode", autoCloseMode);
    formData.set("autoCloseAt", autoCloseAt);
    startTransition(async () => {
      const result = await openCashSession(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({});
      setOpeningCUP("");
      setOpeningUSD("");
      setOpeningNotes("");
      setEmployeeId("none");
      setWorkShiftId("none");
      setAutoCloseMode("NONE");
      setAutoCloseAt("");
      setNotice("Caja abierta. Ya puedes registrar ventas y gastos.");
      router.refresh();
    });
  }

  const denomKey = (currency: "CUP" | "USD", denomination: number) =>
    `${currency}:${denomination}`;

  function openCloseDialog() {
    if (!open) return;
    const initial: Record<string, string> = {};
    for (const row of [
      ...greedyDenominationCounts(open.summary.expected.CUP, "CUP"),
      ...greedyDenominationCounts(open.summary.expected.USD, "USD"),
    ]) {
      initial[denomKey(row.currency, row.denomination)] = String(row.quantity);
    }
    setDenomCounts(initial);
    setCloseNotes(open.notes ?? "");
    setMessage({});
    setClosing(true);
  }

  function closeSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open) return;
    const formData = new FormData();
    for (const currency of ["CUP", "USD"] as const) {
      for (const denomination of CASH_DENOMINATIONS[currency]) {
        const quantity = Math.max(
          0,
          Math.trunc(Number(denomCounts[denomKey(currency, denomination)]) || 0)
        );
        formData.set(
          denominationFieldName(currency, denomination),
          String(quantity)
        );
      }
    }
    formData.set("countedCUP", countedPreview.CUP.toFixed(2));
    formData.set("countedUSD", countedPreview.USD.toFixed(2));
    formData.set("notes", closeNotes);
    startTransition(async () => {
      const result = await closeCashSession(open.id, formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setClosing(false);
      setMessage({});
      setNotice("Caja cerrada y cuadre guardado.");
      router.refresh();
    });
  }

  const expected = open?.summary.expected ?? emptyMoney;
  const countedPreview: Money = {
    CUP: round2(
      CASH_DENOMINATIONS.CUP.reduce(
        (acc, denomination) =>
          acc +
          denomination *
            Math.max(
              0,
              Math.trunc(
                Number(denomCounts[denomKey("CUP", denomination)]) || 0
              )
            ),
        0
      )
    ),
    USD: round2(
      CASH_DENOMINATIONS.USD.reduce(
        (acc, denomination) =>
          acc +
          denomination *
            Math.max(
              0,
              Math.trunc(
                Number(denomCounts[denomKey("USD", denomination)]) || 0
              )
            ),
        0
      )
    ),
  };
  const differencePreview: Money = {
    CUP: round2(countedPreview.CUP - expected.CUP),
    USD: round2(countedPreview.USD - expected.USD),
  };

  const summary = open?.summary;
  const breakdown = summary
    ? [
        {
          label: "Fondo inicial",
          value: summary.opening,
          icon: Landmark,
          positive: true,
        },
        {
          label: "Ventas en efectivo",
          value: summary.salesCash,
          icon: Banknote,
          positive: true,
        },
        {
          label: "Adelantos de fiados",
          value: summary.creditDownpayments,
          icon: Wallet,
          positive: true,
        },
        {
          label: "Cobros de fiados",
          value: summary.collectionsCash,
          icon: ArrowDownLeft,
          positive: true,
        },
        {
          label: "Compras en efectivo",
          value: summary.purchasesCash,
          icon: ArrowUpRight,
          positive: false,
        },
        {
          label: "Gastos en efectivo",
          value: summary.expensesCash,
          icon: TriangleAlert,
          positive: false,
        },
      ]
    : [];

  const renderSession = (session: SessionRow) => {
    const difference = session.summary.difference;
    const balanced =
      difference &&
      Math.abs(difference.CUP) < 0.01 &&
      Math.abs(difference.USD) < 0.01;
    return (
      <div key={session.id} className="rounded-2xl transition-colors hover:bg-muted/25">
      <div className="flex flex-wrap items-center gap-3 px-3 py-3">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl",
            session.closedAt
              ? balanced
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-amber-500/12 text-amber-600 dark:text-amber-300"
              : "bg-primary/10 text-primary"
          )}
        >
          {session.closedAt ? (
            balanced ? (
              <CircleCheck className="size-4" />
            ) : (
              <TriangleAlert className="size-4" />
            )
          ) : (
            <Clock3 className="size-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {formatDateTime(session.openedAt)}
            <ToneBadge tone={session.closedAt ? "default" : "success"}>
              {session.closedAt
                ? `Cerrada ${formatTime(session.closedAt)}`
                : "Abierta"}
            </ToneBadge>
            {session.autoClosed && (
              <ToneBadge tone="info">Cierre automático</ToneBadge>
            )}
          </p>
          <p className="mt-0.5 text-[0.62rem] text-muted-foreground">
            {session.summary.salesCount} ventas ·{" "}
            {session.summary.expensesCount} gastos ·{" "}
            {session.summary.purchasesCount} compras
            {session.employeeName ? ` · ${session.employeeName}` : ""}
            {session.shiftLabel ? ` · turno ${session.shiftLabel}` : ""}
            {session.notes ? ` · ${session.notes}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-right">
          <div>
            <p className="text-[0.58rem] font-semibold tracking-wide text-muted-foreground uppercase">
              Esperado
            </p>
            <p className="text-xs font-semibold tabular-nums">
              {formatMoney(session.summary.expected.CUP, "CUP")}
            </p>
            <p className="text-[0.6rem] text-muted-foreground tabular-nums">
              {formatMoney(session.summary.expected.USD, "USD")}
            </p>
          </div>
          {session.closedAt && difference && (
            <div>
              <p className="text-[0.58rem] font-semibold tracking-wide text-muted-foreground uppercase">
                Diferencia
              </p>
              <p
                className={cn(
                  "text-xs font-bold tabular-nums",
                  Math.abs(difference.CUP) < 0.01
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-300"
                )}
              >
                {formatMoney(difference.CUP, "CUP")}
              </p>
              <p className="text-[0.6rem] text-muted-foreground tabular-nums">
                {formatMoney(difference.USD, "USD")}
              </p>
            </div>
          )}
        </div>
      </div>
      {session.closedAt && session.summary.denominations.length > 0 && (
        <details className="px-3 pb-3 pl-12 text-[0.62rem] text-muted-foreground">
          <summary className="cursor-pointer font-medium select-none">
            Conteo de billetes y monedas ({session.summary.denominations.length})
          </summary>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {session.summary.denominations.map((row) => (
              <span
                key={`${row.currency}:${row.denomination}`}
                className="rounded-lg bg-muted/50 px-2 py-1 tabular-nums"
              >
                {formatMoney(row.denomination, row.currency)} × {row.quantity} ={" "}
                {formatMoney(row.subtotal, row.currency)}
              </span>
            ))}
          </div>
        </details>
      )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CircleCheck className="size-4" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline-offset-2 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {open ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_370px]">
          <div className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#174f45,#246b5c_55%,#3a8772)] p-5 text-white shadow-[var(--shadow-soft-lg)] sm:p-6">
            <div className="grid-lines pointer-events-none absolute inset-0 opacity-20" />
            <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-amber-300/20 blur-3xl" />
            <div className="relative flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.65rem] font-semibold tracking-wide uppercase backdrop-blur">
                  <span className="size-1.5 animate-pulse rounded-full bg-emerald-300" />
                  Turno abierto
                </span>
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/60">
                  <span className="flex items-center gap-1.5">
                    <Clock3 className="size-3.5" />
                    Abierta {formatDateTime(open.openedAt)}
                  </span>
                  {open.employeeName && (
                    <span className="flex items-center gap-1.5">
                      <Wallet className="size-3.5" />
                      {open.employeeName}
                    </span>
                  )}
                  {open.shiftLabel && (
                    <span className="flex items-center gap-1.5">
                      <CalendarClock className="size-3.5" />
                      Turno {open.shiftLabel}
                    </span>
                  )}
                </p>
                {open.autoCloseAt && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-sky-200/25 bg-sky-300/15 px-3 py-1 text-[0.65rem] font-semibold text-sky-100">
                    <CalendarClock className="size-3.5" />
                    Cierre automático: {formatDateTime(open.autoCloseAt)}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-3">
                  <div>
                    <p className="text-[0.65rem] font-semibold tracking-[0.16em] text-white/50 uppercase">
                      Esperado CUP
                    </p>
                    <p className="mt-1 font-heading text-3xl font-bold tabular-nums">
                      {formatMoney(summary!.expected.CUP, "CUP")}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.65rem] font-semibold tracking-[0.16em] text-white/50 uppercase">
                      Esperado USD
                    </p>
                    <p className="mt-1 font-heading text-2xl font-bold text-amber-200 tabular-nums">
                      {formatMoney(summary!.expected.USD, "USD")}
                    </p>
                  </div>
                </div>
                <p className="mt-4 flex items-center gap-2 text-[0.7rem] text-white/55">
                  <NotebookPen className="size-3.5" />
                  {open.notes || "Sin notas de apertura"}
                </p>
              </div>
              <Button
                onClick={openCloseDialog}
                className="h-11 bg-white text-emerald-950 shadow-none hover:bg-white/90"
              >
                <LockKeyhole />
                Cerrar caja
              </Button>
            </div>
          </div>

          <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
            <div className="flex items-center justify-between gap-2">
              <p className="font-heading text-sm font-bold">Desglose del turno</p>
              <div className="soft-inset flex rounded-xl p-0.5">
                {(["CUP", "USD"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setCurrency(option)}
                    className={cn(
                      "rounded-[0.6rem] px-2.5 py-1 text-[0.65rem] font-semibold transition-all",
                      currency === option
                        ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 space-y-1">
              {breakdown.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-xs hover:bg-muted/35"
                >
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <item.icon className="size-3.5" />
                    {item.label}
                  </span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      item.positive
                        ? "text-foreground"
                        : "text-destructive"
                    )}
                  >
                    {item.positive ? "" : "−"}
                    {formatMoney(item.value[currency], currency)}
                  </span>
                </div>
              ))}
              <div className="mt-1 flex items-center justify-between border-t border-border/60 px-2 pt-2.5">
                <span className="text-xs font-semibold">Esperado en caja</span>
                <span className="font-heading text-base font-bold text-primary tabular-nums">
                  {formatMoney(summary!.expected[currency], currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_390px]">
          <div className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,var(--card),color-mix(in_oklch,var(--card)_88%,var(--primary)))] p-5 shadow-[var(--shadow-soft)] sm:p-6">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-card text-primary shadow-[var(--shadow-soft-sm)]">
              <Landmark className="size-5" />
            </span>
            <h2 className="mt-4 font-heading text-xl font-bold">
              La caja está cerrada
            </h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Abre un turno para controlar el efectivo inicial, las ventas, los
              cobros, las compras y los gastos del día.
            </p>
            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              {[
                { icon: Banknote, label: "Fondo inicial", text: "Registra lo que hay" },
                { icon: Wallet, label: "Movimientos", text: "Se suman solos" },
                { icon: ArrowUpRight, label: "Cierre", text: "Cuadra el efectivo" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl bg-card/60 p-3 backdrop-blur"
                >
                  <item.icon className="size-4 text-primary" />
                  <p className="mt-2 text-xs font-semibold">{item.label}</p>
                  <p className="text-[0.65rem] text-muted-foreground">
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
            <p className="font-heading text-sm font-bold">Abrir caja</p>
            <p className="text-[0.68rem] text-muted-foreground">
              Cuenta el efectivo que tienes como fondo.
            </p>
            <form onSubmit={openSession} className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="opening-cup" className="text-xs">
                    Fondo CUP
                  </Label>
                  <Input
                    id="opening-cup"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={openingCUP}
                    onChange={(event) => setOpeningCUP(event.target.value)}
                    placeholder="0.00"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="opening-usd" className="text-xs">
                    Fondo USD
                  </Label>
                  <Input
                    id="opening-usd"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={openingUSD}
                    onChange={(event) => setOpeningUSD(event.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="opening-notes" className="text-xs">
                  Nota
                </Label>
                <Textarea
                  id="opening-notes"
                  value={openingNotes}
                  onChange={(event) => setOpeningNotes(event.target.value)}
                  placeholder="Ej: turno de la mañana"
                  rows={2}
                />
              </div>

              <details className="rounded-2xl bg-muted/30 px-3 py-2.5">
                <summary className="cursor-pointer list-none text-[0.7rem] font-semibold text-muted-foreground">
                  Responsable, turno y cierre automático
                  <span className="ml-1 font-normal">(opcional)</span>
                </summary>
                <div className="mt-2.5 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[0.62rem] text-muted-foreground">
                        Responsable
                      </Label>
                      <Select
                        value={employeeId}
                        onValueChange={(value) => {
                          setEmployeeId(value);
                          setWorkShiftId("none");
                        }}
                      >
                        <SelectTrigger className="w-full" aria-label="Responsable de caja">
                          <SelectValue placeholder="Sin responsable" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin responsable</SelectItem>
                          {employees.map((employee) => (
                            <SelectItem key={employee.id} value={employee.id}>
                              {employee.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[0.62rem] text-muted-foreground">
                        Turno
                      </Label>
                      <Select
                        value={workShiftId}
                        onValueChange={(value) => {
                          setWorkShiftId(value);
                          const shift = shifts.find((item) => item.id === value);
                          if (shift) setEmployeeId(shift.employeeId);
                        }}
                      >
                        <SelectTrigger className="w-full" aria-label="Turno de caja">
                          <SelectValue placeholder="Sin turno" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin turno</SelectItem>
                          {shiftOptions.map((shift) => (
                            <SelectItem key={shift.id} value={shift.id}>
                              {shift.employeeName} · {formatTime(shift.startAt)}–
                              {formatTime(shift.endAt)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[0.62rem] text-muted-foreground">
                      Cierre automático
                    </Label>
                    <Select
                      value={autoCloseMode}
                      onValueChange={(value) =>
                        setAutoCloseMode(value as AutoCloseMode)
                      }
                    >
                      <SelectTrigger className="w-full" aria-label="Cierre automático">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">Solo cierre manual</SelectItem>
                        <SelectItem value="SHIFT">Al terminar el turno</SelectItem>
                        <SelectItem value="AT">A una hora específica</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {autoCloseMode === "SHIFT" && (
                    <p className="rounded-xl bg-card px-2.5 py-2 text-[0.62rem] text-muted-foreground">
                      {selectedShift
                        ? `Se cerrará a las ${formatTime(selectedShift.endAt)} (fin del turno).`
                        : "Selecciona un turno para usar su hora de fin."}
                    </p>
                  )}
                  {autoCloseMode === "AT" && (
                    <Input
                      type="datetime-local"
                      value={autoCloseAt}
                      onChange={(event) => setAutoCloseAt(event.target.value)}
                      aria-label="Fecha y hora del cierre automático"
                      className="bg-card"
                    />
                  )}
                </div>
              </details>

              <FormMessage error={message.error} />
              <Button
                type="submit"
                disabled={pending}
                className="w-full"
                size="lg"
              >
                {pending ? "Abriendo..." : "Abrir caja"}
              </Button>
            </form>
          </div>
        </div>
      )}

      <div className="rounded-3xl bg-card shadow-[var(--shadow-soft-sm)]">
        <div className="space-y-2 border-b border-border/50 px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <p className="font-heading text-sm font-bold">Historial de cierres</p>
              <p className="text-[0.68rem] text-muted-foreground">
                Cuadre de caja de los últimos turnos
              </p>
            </div>
            <ToneBadge tone="info">
              {sessions.filter((session) => session.closedAt).length} cierres
            </ToneBadge>
          </div>
          {sessions.length > 0 && (
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <RecordSearchInput
                value={historySearch}
                onChange={setHistorySearch}
                placeholder="Buscar por fecha, responsable o nota..."
                ariaLabel="Buscar cierres de caja"
              />
              <DayFilterControls
                day={historyDay}
                onDayChange={setHistoryDay}
                days={historyDays}
                grouped={historyGrouped}
                onGroupedChange={setHistoryGrouped}
              />
            </div>
          )}
        </div>
        {sessions.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<CalendarClock className="size-5" />}
              title="Sin turnos anteriores"
              text="Cuando cierres la caja, el cuadre aparecerá aquí."
            />
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<CalendarClock className="size-5" />}
              title="Sin resultados"
              text="Prueba con otro término o cambia el día seleccionado."
            />
          </div>
        ) : historyGrouped ? (
          <div className="space-y-3 p-3">
            {sessionGroups.map((group) => (
              <div key={group.key}>
                <DayGroupHeader
                  heading={group.heading}
                  count={group.items.length}
                  unit="cierre"
                />
                <div className="space-y-1">
                  {group.items.map((session) => renderSession(session))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-1 p-3">
            {filteredSessions.map((session) => renderSession(session))}
          </div>
        )}
      </div>

      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LockKeyhole className="size-4 text-primary" />
              Cerrar caja
            </DialogTitle>
            <DialogDescription>
              Registra cuántos billetes y monedas contaste de cada denominación para
              comparar con lo esperado por el sistema.
            </DialogDescription>
          </DialogHeader>
          {open && (
            <form onSubmit={closeSession} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-muted/35 px-3 py-2.5">
                  <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                    Esperado CUP
                  </p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">
                    {formatMoney(expected.CUP, "CUP")}
                  </p>
                </div>
                <div className="rounded-2xl bg-muted/35 px-3 py-2.5">
                  <p className="text-[0.6rem] font-semibold tracking-wide text-muted-foreground uppercase">
                    Esperado USD
                  </p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">
                    {formatMoney(expected.USD, "USD")}
                  </p>
                </div>
              </div>
              <div className="rounded-2xl bg-muted/35 px-3 py-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Contado CUP</span>
                  <span className="font-bold tabular-nums">
                    {formatMoney(countedPreview.CUP, "CUP")}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Contado USD</span>
                  <span className="font-bold tabular-nums">
                    {formatMoney(countedPreview.USD, "USD")}
                  </span>
                </div>
              </div>
              <div className="max-h-[46vh] space-y-3 overflow-y-auto pr-1">
                {(["CUP", "USD"] as const).map((currency) => (
                  <div key={currency} className="rounded-2xl bg-muted/25 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <p className="text-[0.65rem] font-semibold tracking-wide text-muted-foreground uppercase">
                        Billetes y monedas {currency}
                      </p>
                      <p className="text-[0.68rem] font-bold tabular-nums">
                        {formatMoney(countedPreview[currency], currency)}
                      </p>
                    </div>
                    <div className="space-y-1">
                      {CASH_DENOMINATIONS[currency].map((denomination) => {
                        const quantity = Math.max(
                          0,
                          Math.trunc(
                            Number(
                              denomCounts[denomKey(currency, denomination)]
                            ) || 0
                          )
                        );
                        return (
                          <div
                            key={denomination}
                            className="flex items-center gap-2"
                          >
                            <span className="w-20 shrink-0 text-[0.68rem] font-medium tabular-nums">
                              {formatMoney(denomination, currency)}
                            </span>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="1"
                              value={
                                denomCounts[denomKey(currency, denomination)] ??
                                ""
                              }
                              onChange={(event) =>
                                setDenomCounts((previous) => ({
                                  ...previous,
                                  [denomKey(currency, denomination)]:
                                    event.target.value,
                                }))
                              }
                              placeholder="0"
                              aria-label={`Cantidad de ${formatMoney(denomination, currency)}`}
                              className="h-7 flex-1 px-2 text-xs tabular-nums"
                            />
                            <span className="w-20 shrink-0 text-right text-[0.65rem] text-muted-foreground tabular-nums">
                              {formatMoney(denomination * quantity, currency)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl bg-muted/35 px-3 py-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Diferencia CUP</span>
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      Math.abs(differencePreview.CUP) < 0.01
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-300"
                    )}
                  >
                    {formatMoney(differencePreview.CUP, "CUP")}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Diferencia USD</span>
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      Math.abs(differencePreview.USD) < 0.01
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-300"
                    )}
                  >
                    {formatMoney(differencePreview.USD, "USD")}
                  </span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="close-notes" className="text-xs">
                  Nota de cierre
                </Label>
                <Textarea
                  id="close-notes"
                  value={closeNotes}
                  onChange={(event) => setCloseNotes(event.target.value)}
                  placeholder="Opcional: explica una diferencia"
                  rows={2}
                />
              </div>
              <FormMessage error={message.error} />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setClosing(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? "Cerrando..." : "Confirmar cierre"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
