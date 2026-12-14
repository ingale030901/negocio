"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  Building2,
  CircleCheck,
  Filter,
  MapPin,
  PackageCheck,
  PackageOpen,
  Pencil,
  Plus,
  Search,
  Store,
  Warehouse,
  X,
} from "lucide-react";
import {
  adjustWarehouseStock,
  createLoss,
  createWarehouse,
  transferStock,
  updateWarehouse,
} from "@/lib/actions";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  LOSS_REASONS,
  STOCK_MOVEMENT_LABELS,
  WAREHOUSE_TYPE_LABELS,
} from "@/lib/types";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FormMessage } from "@/components/forms";
import { EmptyState } from "@/components/empty-state";
import { ToneBadge } from "@/components/tone-badge";
import { cn } from "@/lib/utils";

type WarehouseRow = {
  id: string;
  name: string;
  type: string;
  address: string | null;
  notes: string | null;
  active: boolean;
};

type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  unit: string | null;
  currency: string;
  costPrice: number;
  salePrice: number;
  minStock: number;
  category: string | null;
  stocks: Record<string, number>;
};

type LevelRow = {
  productId: string;
  warehouseId: string;
  quantity: number;
  productName: string;
  unit: string | null;
  currency: string;
  costPrice: number;
  minStock: number;
  category: string | null;
};

type MovementRow = {
  id: string;
  type: string;
  quantity: number;
  unitCost: number;
  notes: string | null;
  date: string;
  productName: string;
  unit: string | null;
  currency: string;
  fromWarehouse: string | null;
  toWarehouse: string | null;
  employeeName: string | null;
};

type EmployeeRow = { id: string; name: string };

type Tab = "ipv" | "warehouses" | "movements";
type StockAction = "ENTRY" | "LOSS" | "TRANSFER";

const stockTone = (quantity: number, minStock: number) =>
  quantity === 0
    ? ("danger" as const)
    : quantity <= minStock
      ? ("warning" as const)
      : ("success" as const);

const movementTone = (type: string) => {
  if (type === "ENTRY" || type === "RETURN") return "success" as const;
  if (type === "LOSS") return "danger" as const;
  if (type === "TRANSFER") return "info" as const;
  if (type === "SALE") return "warning" as const;
  return "default" as const;
};

const movementIcon = (type: string) => {
  if (type === "ENTRY" || type === "RETURN") return ArrowDownToLine;
  if (type === "EXIT" || type === "SALE" || type === "LOSS") return ArrowUpFromLine;
  return ArrowLeftRight;
};

function warehouseValue(levels: LevelRow[]) {
  const value = { CUP: 0, USD: 0 };
  for (const level of levels) {
    if (level.currency === "CUP" || level.currency === "USD") {
      value[level.currency] += level.quantity * level.costPrice;
    }
  }
  return value;
}

export function WarehousesClient({
  storeId,
  warehouses,
  products,
  levels,
  movements,
  employees,
}: {
  storeId: string;
  warehouses: WarehouseRow[];
  products: ProductRow[];
  levels: LevelRow[];
  movements: MovementRow[];
  employees: EmployeeRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("ipv");
  const [search, setSearch] = useState("");
  const [movementFilter, setMovementFilter] = useState("all");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );

  const [warehouseDialog, setWarehouseDialog] = useState(false);
  const [editingWarehouse, setEditingWarehouse] =
    useState<WarehouseRow | null>(null);
  const [warehouseType, setWarehouseType] = useState("WAREHOUSE");
  const [warehouseActive, setWarehouseActive] = useState(true);

  const [stockAction, setStockAction] = useState<StockAction | null>(null);
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [fromWarehouseId, setFromWarehouseId] = useState(
    warehouses.find((warehouse) => warehouse.type === "WAREHOUSE")?.id ??
      warehouses[0]?.id ??
      ""
  );
  const [toWarehouseId, setToWarehouseId] = useState(storeId);
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("");
  const [employeeId, setEmployeeId] = useState("none");
  const [notes, setNotes] = useState("");
  const [lossReason, setLossReason] = useState<string>(LOSS_REASONS[0]);
  const [detailWarehouseId, setDetailWarehouseId] = useState<string | null>(
    null
  );
  const [warehouseSearch, setWarehouseSearch] = useState("");

  const store = warehouses.find((warehouse) => warehouse.id === storeId);
  const ipvLevels = levels.filter((level) => level.warehouseId === storeId);
  const selectedProduct = products.find((product) => product.id === productId);
  const detailWarehouse =
    warehouses.find((warehouse) => warehouse.id === detailWarehouseId) ?? null;
  const detailLevels = levels.filter(
    (level) => level.warehouseId === detailWarehouseId
  );

  const filteredIpv = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return ipvLevels.filter((level) => {
      if (!needle) return true;
      return (
        level.productName.toLowerCase().includes(needle) ||
        (level.category ?? "").toLowerCase().includes(needle)
      );
    });
  }, [ipvLevels, search]);

  const filteredMovements = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return movements.filter((movement) => {
      if (movementFilter !== "all" && movement.type !== movementFilter)
        return false;
      if (!needle) return true;
      return (
        movement.productName.toLowerCase().includes(needle) ||
        (movement.notes ?? "").toLowerCase().includes(needle) ||
        (movement.employeeName ?? "").toLowerCase().includes(needle)
      );
    });
  }, [movements, movementFilter, search]);

  const filteredWarehouseLevels = useMemo(() => {
    const needle = warehouseSearch.trim().toLowerCase();
    return levels.filter((level) => {
      if (level.warehouseId !== detailWarehouseId) return false;
      if (level.quantity <= 0) return false;
      if (!needle) return true;
      return (
        level.productName.toLowerCase().includes(needle) ||
        (level.category ?? "").toLowerCase().includes(needle)
      );
    });
  }, [levels, detailWarehouseId, warehouseSearch]);

  const detailUnits = detailLevels.reduce(
    (acc, level) => acc + level.quantity,
    0
  );
  const detailValue = warehouseValue(detailLevels);

  const ipvUnits = ipvLevels.reduce((acc, level) => acc + level.quantity, 0);
  const ipvValue = warehouseValue(ipvLevels);
  const ipvLow = ipvLevels.filter(
    (level) => level.quantity <= level.minStock
  ).length;

  function openWarehouseDetail(warehouse: WarehouseRow) {
    setDetailWarehouseId(warehouse.id);
    setWarehouseSearch("");
    setMessage({});
    requestAnimationFrame(() => {
      document
        .getElementById("warehouse-detail")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function openWarehouseDialog(warehouse?: WarehouseRow) {
    setEditingWarehouse(warehouse ?? null);
    setWarehouseType(warehouse?.type ?? "WAREHOUSE");
    setWarehouseActive(warehouse?.active ?? true);
    setMessage({});
    setWarehouseDialog(true);
  }

  function submitWarehouse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("type", warehouseType);
    formData.set("active", warehouseActive ? "true" : "false");
    startTransition(async () => {
      const result = editingWarehouse
        ? await updateWarehouse(editingWarehouse.id, formData)
        : await createWarehouse(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setWarehouseDialog(false);
      setEditingWarehouse(null);
      setMessage({});
      router.refresh();
    });
  }

  function openStockAction(
    action: StockAction,
    product?: ProductRow,
    options?: {
      warehouseId?: string;
      fromWarehouseId?: string;
      toWarehouseId?: string;
    }
  ) {
    setStockAction(action);
    setProductId(product?.id ?? "");
    setQuantity("1");
    setUnitCost(product ? String(product.costPrice) : "");
    setNotes("");
    setLossReason(LOSS_REASONS[0]);
    setEmployeeId("none");
    setMessage({});
    if (action === "TRANSFER") {
      const source = options?.fromWarehouseId
        ? warehouses.find(
            (warehouse) => warehouse.id === options.fromWarehouseId
          )
        : warehouses.find(
            (warehouse) =>
              warehouse.type === "WAREHOUSE" &&
              (product?.stocks[warehouse.id] ?? 0) > 0
          ) ??
          warehouses.find((warehouse) => warehouse.type === "WAREHOUSE") ??
          warehouses[0];
      setFromWarehouseId(source?.id ?? "");
      setToWarehouseId(options?.toWarehouseId ?? storeId);
    } else {
      setWarehouseId(
        options?.warehouseId ??
          detailWarehouseId ??
          warehouses.find((warehouse) => warehouse.type === "WAREHOUSE")?.id ??
          warehouses[0]?.id ??
          ""
      );
    }
  }

  function submitStockAction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId) {
      setMessage({ error: "Selecciona un producto." });
      return;
    }

    startTransition(async () => {
      if (stockAction === "LOSS") {
        const product = products.find((item) => item.id === productId);
        if (!product) {
          setMessage({ error: "Producto no encontrado." });
          return;
        }
        const formData = new FormData();
        formData.append("productId", productId);
        formData.append("quantity", quantity);
        formData.append("unitPrice", String(product.costPrice));
        formData.set("currency", product.currency);
        formData.set("warehouseId", warehouseId);
        formData.set(
          "employeeId",
          employeeId === "none" ? "" : employeeId
        );
        formData.set(
          "notes",
          lossReason + (notes.trim() ? ` · ${notes.trim()}` : "")
        );
        const result = await createLoss(formData);
        if (result?.error) {
          setMessage({ error: result.error });
          return;
        }
        const warehouseName =
          warehouses.find((warehouse) => warehouse.id === warehouseId)?.name ??
          "el almacén";
        setStockAction(null);
        setMessage({
          success: `Baja registrada. ${quantity} ${
            product.unit ?? "uds"
          } de "${product.name}" salieron de ${warehouseName}.`,
        });
        setSearch("");
        setWarehouseSearch("");
        router.refresh();
        return;
      }

      const formData = new FormData();
      formData.set("productId", productId);
      formData.set("quantity", quantity);
      formData.set("notes", notes);
      formData.set("employeeId", employeeId === "none" ? "" : employeeId);

      const result =
        stockAction === "TRANSFER"
          ? await transferStock(
              (() => {
                formData.set("fromWarehouseId", fromWarehouseId);
                formData.set("toWarehouseId", toWarehouseId);
                return formData;
              })()
            )
          : await adjustWarehouseStock(
              (() => {
                formData.set("warehouseId", warehouseId);
                formData.set("kind", "ENTRY");
                formData.set("unitCost", unitCost);
                return formData;
              })()
            );
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setStockAction(null);
      setMessage({
        success:
          stockAction === "TRANSFER"
            ? "Transferencia registrada en el historial."
            : "Entrada registrada en el historial.",
      });
      setSearch("");
      setWarehouseSearch("");
      router.refresh();
    });
  }

  const availableAtSource = selectedProduct?.stocks[fromWarehouseId] ?? 0;
  const availableAtWarehouse = selectedProduct?.stocks[warehouseId] ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-[var(--shadow-soft-sm)] lg:flex-row lg:items-center lg:justify-between">
        <div className="soft-inset flex w-full rounded-2xl p-1 lg:w-auto">
          {[
            { value: "ipv", label: "Piso de venta", icon: Store },
            { value: "warehouses", label: "Almacenes", icon: Warehouse },
            { value: "movements", label: "Movimientos", icon: ArrowLeftRight },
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
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="destructive"
            onClick={() => openStockAction("LOSS")}
          >
            <ArrowUpFromLine />
            Baja
          </Button>
          <Button variant="outline" onClick={() => openStockAction("TRANSFER")}>
            <ArrowLeftRight />
            Transferir
          </Button>
          <Button onClick={() => openStockAction("ENTRY")}>
            <ArrowDownToLine />
            Entrada
          </Button>
        </div>
      </div>

      {message.error && <FormMessage error={message.error} />}
      {message.success && <FormMessage success={message.success} />}

      {tab === "ipv" && (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#174f45,#246b5c_55%,#3a8772)] p-5 text-white shadow-[var(--shadow-soft-lg)] sm:p-6">
              <div className="grid-lines pointer-events-none absolute inset-0 opacity-20" />
              <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-amber-300/20 blur-3xl" />
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.65rem] font-semibold tracking-wide uppercase backdrop-blur">
                    <Store className="size-3.5 text-amber-200" />
                    {store?.name ?? "Piso de venta"}
                  </span>
                  <p className="mt-4 text-xs text-white/60">
                    Inventario disponible para el punto de venta
                  </p>
                  <div className="mt-2 flex flex-wrap items-end gap-x-8 gap-y-2">
                    <div>
                      <p className="text-[0.65rem] font-semibold tracking-[0.16em] text-white/50 uppercase">
                        Valor del IPV
                      </p>
                      <p className="mt-1 font-heading text-3xl font-bold tabular-nums">
                        {formatMoney(ipvValue.CUP, "CUP")}
                      </p>
                      <p className="text-xs text-white/55">
                        {formatMoney(ipvValue.USD, "USD")}
                      </p>
                    </div>
                    <div className="h-10 w-px bg-white/15" />
                    <div>
                      <p className="text-[0.65rem] font-semibold tracking-[0.16em] text-white/50 uppercase">
                        Productos listos
                      </p>
                      <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
                        {ipvUnits} <span className="text-sm font-medium">uds</span>
                      </p>
                      <p className="text-xs text-white/55">
                        {ipvLevels.filter((level) => level.quantity > 0).length}{" "}
                        referencias activas
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {ipvLow > 0 && (
                    <ToneBadge
                      tone="warning"
                      className="bg-amber-300/15 text-amber-100"
                    >
                      {ipvLow} con stock bajo
                    </ToneBadge>
                  )}
                  <Button
                    onClick={() => openStockAction("TRANSFER")}
                    className="h-10 bg-white text-emerald-950 shadow-none hover:bg-white/90"
                  >
                    <Plus />
                    Reponer IPV
                  </Button>
                </div>
              </div>
            </div>

            <div className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]">
              <p className="flex items-center gap-2 font-heading text-sm font-bold">
                <PackageCheck className="size-4 text-primary" />
                Cómo se arma el IPV
              </p>
              <div className="mt-3 space-y-2.5">
                {[
                  {
                    step: "1",
                    title: "Recibe en un almacén",
                    text: "Las compras y entradas suman stock al almacén que elijas.",
                  },
                  {
                    step: "2",
                    title: "Transfiere al piso de venta",
                    text: "Solo lo que está en el IPV se puede vender en el POS.",
                  },
                  {
                    step: "3",
                    title: "Vende y repón",
                    text: "Cada venta descuenta del IPV y deja el historial.",
                  },
                ].map((item) => (
                  <div key={item.step} className="flex gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-[0.65rem] font-bold text-primary">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-xs font-semibold">{item.title}</p>
                      <p className="text-[0.65rem] leading-snug text-muted-foreground">
                        {item.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 p-4">
              <div>
                <p className="font-heading text-sm font-bold">
                  Existencias en el IPV
                </p>
                <p className="text-[0.68rem] text-muted-foreground">
                  {filteredIpv.length} productos · el POS descuenta de aquí
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar en el IPV..."
                  className="bg-muted/35 pl-9"
                />
              </div>
            </div>

            {filteredIpv.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<Boxes className="size-5" />}
                  title="El piso de venta está vacío"
                  text="Transfiere productos desde un almacén para empezar a vender."
                  action={
                    <Button
                      size="sm"
                      onClick={() => openStockAction("TRANSFER")}
                    >
                      <ArrowLeftRight />
                      Transferir al IPV
                    </Button>
                  }
                />
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table className="min-w-[760px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto</TableHead>
                        <TableHead>IPV</TableHead>
                        <TableHead className="text-right">Valor</TableHead>
                        <TableHead className="text-right">Total negocio</TableHead>
                        <TableHead className="w-28" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredIpv.map((level) => {
                        const product = products.find(
                          (item) => item.id === level.productId
                        );
                        const total = Object.values(product?.stocks ?? {}).reduce(
                          (acc, value) => acc + value,
                          0
                        );
                        return (
                          <TableRow key={`${level.productId}-${level.warehouseId}`}>
                            <TableCell>
                              <p className="text-xs font-semibold">
                                {level.productName}
                              </p>
                              <p className="text-[0.62rem] text-muted-foreground">
                                {level.category ?? "Sin categoría"}
                              </p>
                            </TableCell>
                            <TableCell>
                              <ToneBadge
                                tone={stockTone(level.quantity, level.minStock)}
                              >
                                {level.quantity} {level.unit ?? "uds"}
                              </ToneBadge>
                            </TableCell>
                            <TableCell className="text-right text-xs font-medium tabular-nums">
                              {formatMoney(
                                level.quantity * level.costPrice,
                                level.currency
                              )}
                            </TableCell>
                            <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                              {total} {level.unit ?? "uds"}
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-[0.68rem]"
                                onClick={() => {
                                  if (product) openStockAction("TRANSFER", product);
                                }}
                              >
                                <ArrowLeftRight />
                                Reponer
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <div className="grid gap-2.5 p-3 md:hidden">
                  {filteredIpv.map((level) => {
                    const product = products.find(
                      (item) => item.id === level.productId
                    );
                    return (
                      <div
                        key={`${level.productId}-${level.warehouseId}`}
                        className="rounded-2xl bg-muted/30 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">
                              {level.productName}
                            </p>
                            <p className="text-[0.62rem] text-muted-foreground">
                              {level.category ?? "Sin categoría"} ·{" "}
                              {formatMoney(level.costPrice, level.currency)}
                            </p>
                          </div>
                          <ToneBadge
                            tone={stockTone(level.quantity, level.minStock)}
                          >
                            {level.quantity} {level.unit ?? "uds"}
                          </ToneBadge>
                        </div>
                        <div className="mt-2 flex items-center justify-between">
                          <p className="text-[0.65rem] text-muted-foreground">
                            Total:{" "}
                            {Object.values(product?.stocks ?? {}).reduce(
                              (acc, value) => acc + value,
                              0
                            )}{" "}
                            {level.unit ?? "uds"}
                          </p>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              if (product) openStockAction("TRANSFER", product);
                            }}
                          >
                            Reponer
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {tab === "warehouses" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-heading text-base font-bold">
                Tus almacenes
              </p>
              <p className="text-xs text-muted-foreground">
                {warehouses.length} ubicaciones ·{" "}
                {warehouses.filter((warehouse) => warehouse.type === "WAREHOUSE")
                  .length}{" "}
                almacenes y {warehouses.filter((warehouse) => warehouse.type === "STORE").length}{" "}
                piso de venta
              </p>
            </div>
            <Button onClick={() => openWarehouseDialog()}>
              <Plus />
              Nuevo almacén
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {warehouses.map((warehouse) => {
              const warehouseLevels = levels.filter(
                (level) => level.warehouseId === warehouse.id
              );
              const value = warehouseValue(warehouseLevels);
              const units = warehouseLevels.reduce(
                (acc, level) => acc + level.quantity,
                0
              );
              const isStore = warehouse.type === "STORE";
              return (
                <div
                  key={warehouse.id}
                  className={cn(
                    "soft-hover flex flex-col rounded-3xl bg-card p-4 shadow-[var(--shadow-soft-sm)]",
                    detailWarehouseId === warehouse.id &&
                      "ring-2 ring-primary/25"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        "flex size-10 items-center justify-center rounded-2xl",
                        isStore
                          ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                          : "bg-primary/10 text-primary"
                      )}
                    >
                      {isStore ? (
                        <Store className="size-5" />
                      ) : (
                        <Building2 className="size-5" />
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <ToneBadge tone={warehouse.active ? "success" : "default"}>
                        {warehouse.active ? "Activo" : "Inactivo"}
                      </ToneBadge>
                      <ToneBadge tone={isStore ? "warning" : "info"}>
                        {WAREHOUSE_TYPE_LABELS[warehouse.type] ?? warehouse.type}
                      </ToneBadge>
                    </div>
                  </div>
                  <p className="mt-3 font-heading text-base font-bold">
                    {warehouse.name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[0.68rem] text-muted-foreground">
                    <MapPin className="size-3" />
                    {warehouse.address ?? "Sin dirección"}
                  </p>
                  {warehouse.notes && (
                    <p className="mt-1 line-clamp-2 text-[0.65rem] text-muted-foreground">
                      {warehouse.notes}
                    </p>
                  )}
                  <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-2xl bg-muted/30 p-2 text-center">
                    <div>
                      <p className="text-[0.55rem] font-semibold tracking-wide text-muted-foreground uppercase">
                        Productos
                      </p>
                      <p className="text-xs font-bold tabular-nums">
                        {warehouseLevels.filter((level) => level.quantity > 0).length}
                      </p>
                    </div>
                    <div>
                      <p className="text-[0.55rem] font-semibold tracking-wide text-muted-foreground uppercase">
                        Unidades
                      </p>
                      <p className="text-xs font-bold tabular-nums">{units}</p>
                    </div>
                    <div>
                      <p className="text-[0.55rem] font-semibold tracking-wide text-muted-foreground uppercase">
                        Valor
                      </p>
                      <p className="text-xs font-bold tabular-nums">
                        {formatMoney(value.CUP, "CUP")}
                      </p>
                      <p className="text-[0.55rem] text-muted-foreground tabular-nums">
                        {formatMoney(value.USD, "USD")}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => openWarehouseDetail(warehouse)}
                    >
                      <PackageOpen />
                      Productos
                    </Button>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => openWarehouseDialog(warehouse)}
                    >
                      <Pencil />
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        openStockAction("TRANSFER", undefined, {
                          fromWarehouseId: warehouse.id,
                          toWarehouseId: isStore
                            ? (warehouses.find(
                                (item) => item.type === "WAREHOUSE"
                              )?.id ?? storeId)
                            : storeId,
                        })
                      }
                    >
                      <ArrowLeftRight />
                      Transferir
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {detailWarehouse && (
            <div
              id="warehouse-detail"
              className="scroll-mt-24 overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]"
            >
              <div className="border-b border-border/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                        detailWarehouse.type === "STORE"
                          ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                          : "bg-primary/10 text-primary"
                      )}
                    >
                      {detailWarehouse.type === "STORE" ? (
                        <Store className="size-5" />
                      ) : (
                        <Building2 className="size-5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-heading text-sm font-bold">
                        {detailWarehouse.name}
                        <ToneBadge
                          tone={
                            detailWarehouse.type === "STORE"
                              ? "warning"
                              : "info"
                          }
                        >
                          {WAREHOUSE_TYPE_LABELS[detailWarehouse.type] ??
                            detailWarehouse.type}
                        </ToneBadge>
                      </p>
                      <p className="text-[0.68rem] text-muted-foreground">
                        {detailLevels.filter((level) => level.quantity > 0).length}{" "}
                        referencias · {detailUnits} unidades ·{" "}
                        {formatMoney(detailValue.CUP, "CUP")} ·{" "}
                        {formatMoney(detailValue.USD, "USD")}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {detailWarehouse.type === "WAREHOUSE" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          openStockAction("TRANSFER", undefined, {
                            fromWarehouseId: detailWarehouse.id,
                            toWarehouseId: storeId,
                          })
                        }
                      >
                        <ArrowLeftRight />
                        Al IPV
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        openStockAction("ENTRY", undefined, {
                          warehouseId: detailWarehouse.id,
                        })
                      }
                    >
                      <ArrowDownToLine />
                      Entrada
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() =>
                        openStockAction("LOSS", undefined, {
                          warehouseId: detailWarehouse.id,
                        })
                      }
                    >
                      <ArrowUpFromLine />
                      Baja
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Cerrar inventario del almacén"
                      onClick={() => {
                        setDetailWarehouseId(null);
                        setWarehouseSearch("");
                      }}
                    >
                      <X />
                    </Button>
                  </div>
                </div>
                <div className="relative mt-3">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={warehouseSearch}
                    onChange={(event) => setWarehouseSearch(event.target.value)}
                    placeholder={`Buscar en ${detailWarehouse.name}...`}
                    className="bg-muted/35 pl-9"
                  />
                </div>
              </div>

              {filteredWarehouseLevels.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon={<Boxes className="size-5" />}
                    title="Sin productos con stock"
                    text="Registra una entrada o transfiere mercancía a este almacén para verla aquí."
                  />
                </div>
              ) : (
                <div className="max-h-[min(58dvh,32rem)] overflow-auto overscroll-contain">
                  <div className="hidden md:block">
                    <Table className="min-w-[760px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Producto</TableHead>
                          <TableHead>En almacén</TableHead>
                          <TableHead className="text-right">Valor</TableHead>
                          <TableHead className="text-right">
                            Total negocio
                          </TableHead>
                          <TableHead className="w-48" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredWarehouseLevels.map((level) => {
                          const product = products.find(
                            (item) => item.id === level.productId
                          );
                          if (!product) return null;
                          const total = Object.values(
                            product.stocks
                          ).reduce((acc, value) => acc + value, 0);
                          return (
                            <TableRow
                              key={`${level.productId}-${level.warehouseId}`}
                            >
                              <TableCell>
                                <p className="text-xs font-semibold">
                                  {product.name}
                                </p>
                                <p className="text-[0.62rem] text-muted-foreground">
                                  {level.category ?? "Sin categoría"}
                                </p>
                              </TableCell>
                              <TableCell>
                                <ToneBadge
                                  tone={stockTone(
                                    level.quantity,
                                    level.minStock
                                  )}
                                >
                                  {level.quantity} {level.unit ?? "uds"}
                                </ToneBadge>
                              </TableCell>
                              <TableCell className="text-right text-xs font-medium tabular-nums">
                                {formatMoney(
                                  level.quantity * level.costPrice,
                                  level.currency
                                )}
                              </TableCell>
                              <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                                {total} {level.unit ?? "uds"}
                              </TableCell>
                              <TableCell>
                                <div className="flex justify-end gap-1">
                                  {detailWarehouse.type === "WAREHOUSE" && (
                                    <Button
                                      variant="outline"
                                      size="xs"
                                      onClick={() =>
                                        openStockAction("TRANSFER", product, {
                                          fromWarehouseId:
                                            detailWarehouse.id,
                                          toWarehouseId: storeId,
                                        })
                                      }
                                    >
                                      <ArrowLeftRight />
                                      Al IPV
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="xs"
                                    className="text-destructive hover:text-destructive"
                                    onClick={() =>
                                      openStockAction("LOSS", product, {
                                        warehouseId: detailWarehouse.id,
                                      })
                                    }
                                  >
                                    <ArrowUpFromLine />
                                    Baja
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="grid gap-2.5 p-3 md:hidden">
                    {filteredWarehouseLevels.map((level) => {
                      const product = products.find(
                        (item) => item.id === level.productId
                      );
                      if (!product) return null;
                      return (
                        <div
                          key={`${level.productId}-${level.warehouseId}`}
                          className="rounded-2xl bg-muted/30 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold">
                                {product.name}
                              </p>
                              <p className="text-[0.62rem] text-muted-foreground">
                                {level.category ?? "Sin categoría"} ·{" "}
                                {formatMoney(level.costPrice, level.currency)}
                              </p>
                            </div>
                            <ToneBadge
                              tone={stockTone(level.quantity, level.minStock)}
                            >
                              {level.quantity} {level.unit ?? "uds"}
                            </ToneBadge>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[0.65rem] text-muted-foreground">
                              Total:{" "}
                              {Object.values(product.stocks).reduce(
                                (acc, value) => acc + value,
                                0
                              )}{" "}
                              {level.unit ?? "uds"}
                            </p>
                            <div className="flex gap-1">
                              {detailWarehouse.type === "WAREHOUSE" && (
                                <Button
                                  variant="outline"
                                  size="xs"
                                  onClick={() =>
                                    openStockAction("TRANSFER", product, {
                                      fromWarehouseId: detailWarehouse.id,
                                      toWarehouseId: storeId,
                                    })
                                  }
                                >
                                  <ArrowLeftRight />
                                  Al IPV
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="xs"
                                className="text-destructive hover:text-destructive"
                                onClick={() =>
                                  openStockAction("LOSS", product, {
                                    warehouseId: detailWarehouse.id,
                                  })
                                }
                              >
                                <ArrowUpFromLine />
                                Baja
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card/50 px-4 py-3 text-[0.7rem] text-muted-foreground shadow-[var(--shadow-soft-sm)]">
            <span className="flex items-center gap-2">
              <PackageOpen className="size-4 text-primary" />
              Los productos del piso de venta son los únicos que el POS puede cobrar.
            </span>
            <span className="flex items-center gap-1 font-semibold text-primary">
              <CircleCheck className="size-3.5" />
              Stock sincronizado
            </span>
          </div>
        </div>
      )}

      {tab === "movements" && (
        <div className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
          <div className="flex flex-col gap-3 border-b border-border/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-heading text-sm font-bold">
                  Historial de almacén
                </p>
                <p className="text-[0.68rem] text-muted-foreground">
                  Entradas, salidas, transferencias, ventas y bajas
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openStockAction("ENTRY")}
                >
                  <ArrowDownToLine />
                  Entrada
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openStockAction("LOSS")}
                >
                  <ArrowUpFromLine />
                  Baja
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openStockAction("TRANSFER")}
                >
                  <ArrowLeftRight />
                  Transferencia
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por producto, nota o empleado..."
                  className="bg-muted/35 pl-9"
                />
              </div>
              <div className="no-scrollbar flex gap-1 overflow-x-auto">
                {[
                  { value: "all", label: "Todo" },
                  { value: "ENTRY", label: "Entradas" },
                  { value: "EXIT", label: "Salidas" },
                  { value: "TRANSFER", label: "Transfer." },
                  { value: "SALE", label: "Ventas" },
                  { value: "LOSS", label: "Bajas" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setMovementFilter(option.value)}
                    className={cn(
                      "shrink-0 rounded-lg px-2 py-1.5 text-[0.65rem] font-semibold transition-colors",
                      movementFilter === option.value
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/50 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredMovements.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Filter className="size-5" />}
                title="Sin movimientos"
                text="Registra una entrada, salida o transferencia para verla aquí."
              />
            </div>
          ) : (
            <div className="divide-y divide-border/40">
              {filteredMovements.map((movement) => {
                const Icon = movementIcon(movement.type);
                return (
                  <div
                    key={movement.id}
                    className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/25"
                  >
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-xl",
                        movement.type === "LOSS"
                          ? "bg-destructive/10 text-destructive"
                          : movement.type === "SALE"
                            ? "bg-amber-500/12 text-amber-600 dark:text-amber-300"
                            : movement.type === "TRANSFER"
                              ? "bg-sky-500/12 text-sky-600 dark:text-sky-300"
                              : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300"
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                        {movement.productName}
                        <ToneBadge tone={movementTone(movement.type)}>
                          {STOCK_MOVEMENT_LABELS[movement.type] ?? movement.type}
                        </ToneBadge>
                      </p>
                      <p className="mt-0.5 text-[0.62rem] text-muted-foreground">
                        {movement.fromWarehouse
                          ? `${movement.fromWarehouse} → `
                          : ""}
                        {movement.toWarehouse ?? ""}
                        {movement.employeeName ? ` · ${movement.employeeName}` : ""}
                        {movement.notes ? ` · ${movement.notes}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold tabular-nums">
                        {movement.type === "EXIT" ||
                        movement.type === "SALE" ||
                        movement.type === "LOSS"
                          ? "−"
                          : "+"}
                        {movement.quantity} {movement.unit ?? "uds"}
                      </p>
                      <p className="text-[0.6rem] text-muted-foreground">
                        {formatDateTime(movement.date)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <Dialog
        open={warehouseDialog}
        onOpenChange={(open) => {
          setWarehouseDialog(open);
          if (!open) setEditingWarehouse(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Warehouse className="size-4 text-primary" />
              {editingWarehouse ? "Editar almacén" : "Nuevo almacén"}
            </DialogTitle>
            <DialogDescription>
              Crea almacenes o define cuál es tu piso de venta.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitWarehouse} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-name" className="text-xs">
                Nombre
              </Label>
              <Input
                id="warehouse-name"
                name="name"
                defaultValue={editingWarehouse?.name ?? ""}
                placeholder="Ej: Almacén trasero"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Tipo</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(["WAREHOUSE", "STORE"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setWarehouseType(type)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all",
                      warehouseType === type
                        ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                        : "bg-muted/50 text-muted-foreground hover:bg-muted"
                    )}
                  >
                    {type === "STORE" ? (
                      <Store className="size-3.5" />
                    ) : (
                      <Building2 className="size-3.5" />
                    )}
                    {WAREHOUSE_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-address" className="text-xs">
                Dirección o referencia
              </Label>
              <Input
                id="warehouse-address"
                name="address"
                defaultValue={editingWarehouse?.address ?? ""}
                placeholder="Ej: Local principal"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="warehouse-notes" className="text-xs">
                Notas
              </Label>
              <Textarea
                id="warehouse-notes"
                name="notes"
                defaultValue={editingWarehouse?.notes ?? ""}
                rows={2}
                placeholder="Condiciones, responsable, horario..."
              />
            </div>
            {editingWarehouse && (
              <label className="flex items-center justify-between gap-2 rounded-xl bg-muted/35 px-3 py-2 text-xs">
                <span className="font-medium">Almacén activo</span>
                <input
                  type="checkbox"
                  checked={warehouseActive}
                  onChange={(event) => setWarehouseActive(event.target.checked)}
                  className="size-4 accent-[var(--primary)]"
                />
              </label>
            )}
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setWarehouseDialog(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando..." : "Guardar almacén"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={stockAction !== null}
        onOpenChange={(open) => {
          if (!open) setStockAction(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {stockAction === "TRANSFER" ? (
                <ArrowLeftRight className="size-4 text-primary" />
              ) : stockAction === "LOSS" ? (
                <ArrowUpFromLine className="size-4 text-destructive" />
              ) : (
                <ArrowDownToLine className="size-4 text-primary" />
              )}
              {stockAction === "TRANSFER"
                ? "Transferir stock"
                : stockAction === "LOSS"
                  ? "Dar de baja producto"
                  : "Registrar entrada"}
            </DialogTitle>
            <DialogDescription>
              {stockAction === "TRANSFER"
                ? "Mueve productos entre almacenes o hacia el piso de venta."
                : stockAction === "LOSS"
                  ? "Descuenta unidades del almacén y registra la pérdida en tu historial."
                  : "Ajusta el inventario de un almacén y deja el registro en el historial."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitStockAction} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Producto</Label>
              <Select
                value={productId}
                onValueChange={(value) => {
                  setProductId(value);
                  const product = products.find((item) => item.id === value);
                  setUnitCost(product ? String(product.costPrice) : "");
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Seleccionar producto..." />
                </SelectTrigger>
                <SelectContent>
                  {products.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name}
                      <span className="ml-2 text-xs text-muted-foreground">
                        {formatMoney(product.costPrice, product.currency)}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {stockAction === "TRANSFER" ? (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Desde</Label>
                  <Select
                    value={fromWarehouseId}
                    onValueChange={setFromWarehouseId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {warehouses.map((warehouse) => (
                        <SelectItem key={warehouse.id} value={warehouse.id}>
                          {warehouse.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Hacia</Label>
                  <Select value={toWarehouseId} onValueChange={setToWarehouseId}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {warehouses.map((warehouse) => (
                        <SelectItem key={warehouse.id} value={warehouse.id}>
                          {warehouse.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="col-span-2 rounded-xl bg-muted/35 px-3 py-2 text-[0.68rem] text-muted-foreground">
                  Disponible en origen:{" "}
                  <span className="font-semibold text-foreground">
                    {availableAtSource} {selectedProduct?.unit ?? "uds"}
                  </span>
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs">Almacén</Label>
                <Select value={warehouseId} onValueChange={setWarehouseId}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((warehouse) => (
                      <SelectItem key={warehouse.id} value={warehouse.id}>
                        {warehouse.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div
              className={cn(
                "grid gap-2",
                stockAction === "LOSS" ? "grid-cols-1" : "grid-cols-2"
              )}
            >
              <div className="space-y-1.5">
                <Label htmlFor="stock-quantity" className="text-xs">
                  Cantidad
                </Label>
                <Input
                  id="stock-quantity"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </div>
              {stockAction !== "LOSS" && (
                <div className="space-y-1.5">
                  <Label htmlFor="stock-cost" className="text-xs">
                    Costo unitario
                  </Label>
                  <Input
                    id="stock-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={unitCost}
                    onChange={(event) => setUnitCost(event.target.value)}
                    placeholder="0.00"
                    disabled={stockAction === "TRANSFER"}
                  />
                </div>
              )}
            </div>

            {stockAction === "LOSS" && (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs">Motivo de la baja</Label>
                  <Select value={lossReason} onValueChange={setLossReason}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LOSS_REASONS.map((reason) => (
                        <SelectItem key={reason} value={reason}>
                          {reason}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {selectedProduct && (
                  <p
                    className={cn(
                      "rounded-xl px-3 py-2 text-[0.68rem]",
                      Number(quantity) > availableAtWarehouse
                        ? "bg-destructive/10 font-medium text-destructive"
                        : "bg-muted/35 text-muted-foreground"
                    )}
                  >
                    Disponible en el almacén:{" "}
                    <span className="font-semibold text-foreground">
                      {availableAtWarehouse} {selectedProduct.unit ?? "uds"}
                    </span>
                  </p>
                )}
              </>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">Responsable (opcional)</Label>
              <Select value={employeeId} onValueChange={setEmployeeId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Sin empleado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin empleado</SelectItem>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={employee.id}>
                      {employee.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="stock-notes" className="text-xs">
                Nota
              </Label>
              <Textarea
                id="stock-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
                placeholder={
                  stockAction === "LOSS"
                    ? "Detalle de la baja: cómo ocurrió, dónde estaba..."
                    : "Ej: reposición semanal, conteo físico..."
                }
              />
            </div>

            {stockAction === "TRANSFER" &&
              quantity !== "" &&
              Number(quantity) > availableAtSource && (
                <p className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  No hay suficiente stock en el almacén de origen.
                </p>
              )}

            {stockAction === "LOSS" &&
              selectedProduct &&
              quantity !== "" &&
              Number(quantity) > availableAtWarehouse && (
                <p className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  No hay suficiente stock en el almacén seleccionado.
                </p>
              )}

            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStockAction(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant={stockAction === "LOSS" ? "destructive" : "default"}
                disabled={
                  pending ||
                  !productId ||
                  (stockAction === "LOSS" &&
                    (Number(quantity) <= 0 ||
                      Number(quantity) > availableAtWarehouse)) ||
                  (stockAction === "TRANSFER" &&
                    (!fromWarehouseId ||
                      !toWarehouseId ||
                      fromWarehouseId === toWarehouseId ||
                      Number(quantity) > availableAtSource))
                }
              >
                {pending
                  ? "Guardando..."
                  : stockAction === "LOSS"
                    ? "Registrar baja"
                    : "Confirmar movimiento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
