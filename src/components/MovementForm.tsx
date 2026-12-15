"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { createPurchase, createLoss, createSale } from "@/lib/actions";
import { FormMessage, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney } from "@/lib/format";
import {
  LOSS_REASONS,
  PAYMENT_METHOD_SHORT,
  type Currency,
  type MovementType,
  type PaymentMethod,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import type { Product } from "@prisma/client";

type Row = { key: number; productId: string; quantity: string; unitPrice: string };

type FormProduct = Product & {
  stockLevels?: { warehouseId: string; quantity: number }[];
};

type WarehouseOption = { id: string; name: string; type: string };
type EmployeeOption = { id: string; name: string };

const actions = {
  SALE: createSale,
  PURCHASE: createPurchase,
  LOSS: createLoss,
} as const;

let rowKey = 1;

function blankRow(): Row {
  return { key: rowKey++, productId: "", quantity: "1", unitPrice: "" };
}

export function MovementForm({
  type,
  products,
  suppliers = [],
  warehouses = [],
  employees = [],
  defaultCurrency = "CUP",
  today,
}: {
  type: MovementType;
  products: FormProduct[];
  suppliers?: { id: string; name: string }[];
  warehouses?: WarehouseOption[];
  employees?: EmployeeOption[];
  defaultCurrency?: Currency;
  today: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([blankRow()]);
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);
  const [supplierId, setSupplierId] = useState("none");
  const [warehouseId, setWarehouseId] = useState(
    warehouses.find((warehouse) => warehouse.type === "WAREHOUSE")?.id ??
      warehouses[0]?.id ??
      ""
  );
  const [employeeId, setEmployeeId] = useState("none");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [reason, setReason] = useState<string>(LOSS_REASONS[0]);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(today);
  const [attachment, setAttachment] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState("");
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  function availableOf(product: FormProduct) {
    if (warehouses.length === 0) return product.quantity;
    return (
      product.stockLevels?.find((level) => level.warehouseId === warehouseId)
        ?.quantity ?? 0
    );
  }

  const labels =
    type === "SALE"
      ? { submit: "Registrar venta", price: "Precio de venta" }
      : type === "PURCHASE"
        ? { submit: "Registrar compra", price: "Costo unitario" }
        : { submit: "Registrar pérdida", price: "Valor unitario" };

  const currencyProducts = useMemo(
    () => products.filter((product) => product.currency === currency),
    [products, currency]
  );

  function updateRow(key: number, patch: Partial<Row>) {
    setRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  function removeRow(key: number) {
    setRows((previous) =>
      previous.length === 1
        ? previous
        : previous.filter((row) => row.key !== key)
    );
  }

  const detailed = rows.map((row) => {
    const product = currencyProducts.find((item) => item.id === row.productId);
    const quantity = parseFloat(row.quantity) || 0;
    const fallback =
      type === "SALE"
        ? Number(product?.salePrice ?? 0)
        : Number(product?.costPrice ?? 0);
    const price = row.unitPrice !== "" ? parseFloat(row.unitPrice) || 0 : fallback;
    return { row, product, quantity, price, total: quantity * price };
  });

  const total = detailed.reduce((acc, item) => acc + item.total, 0);

  function switchCurrency(next: Currency) {
    setCurrency(next);
    setRows([blankRow()]);
    setMessage({});
  }

  function handleAttachmentChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setMessage({ error: "Selecciona una imagen válida." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachment(String(reader.result));
      setAttachmentName(file.name);
    };
    reader.readAsDataURL(file);
  }

  function clearAttachment() {
    setAttachment(null);
    setAttachmentName("");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rows.some((row) => !row.productId)) {
      setMessage({ error: "Selecciona un producto en todas las filas." });
      return;
    }
    if (rows.some((row) => (parseFloat(row.quantity) || 0) <= 0)) {
      setMessage({ error: "Las cantidades deben ser mayores que cero." });
      return;
    }
    if (type === "LOSS") {
      for (const row of rows) {
        const product = products.find((item) => item.id === row.productId);
        if (product && availableOf(product) < (parseFloat(row.quantity) || 0)) {
          setMessage({
            error: `No hay suficiente "${product.name}" en el almacén seleccionado.`,
          });
          return;
        }
      }
    }

    const formData = new FormData();
    formData.set("currency", currency);
    formData.set("date", date);
    formData.set(
      "notes",
      type === "LOSS"
        ? [reason, notes.trim()].filter(Boolean).join(" · ")
        : notes
    );
    if (warehouses.length > 0) formData.set("warehouseId", warehouseId);
    formData.set("employeeId", employeeId === "none" ? "" : employeeId);
    if (type === "PURCHASE") {
      formData.set("paymentMethod", paymentMethod);
      formData.set("supplierId", supplierId === "none" ? "" : supplierId);
    }
    if (type === "PURCHASE" && attachment) {
      formData.set("attachment", attachment);
      formData.set("attachmentName", attachmentName);
    }
    for (const item of rows) {
      formData.append("productId", item.productId);
      formData.append("quantity", item.quantity);
      formData.append("unitPrice", item.unitPrice);
    }

  startTransition(async () => {
      const result = await actions[type](formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({
        success:
          type === "PURCHASE"
            ? "Compra registrada y stock actualizado."
            : "Pérdida registrada y stock ajustado.",
      });
      setRows([blankRow()]);
      setNotes("");
      setPaymentMethod("CASH");
      setSupplierId("none");
      setEmployeeId("none");
      setAttachment(null);
      setAttachmentName("");
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 xl:h-full xl:min-h-0 xl:gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="soft-inset flex rounded-xl p-1">
          {(["CUP", "USD"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => switchCurrency(option)}
              className={cn(
                "rounded-[0.65rem] px-3 py-1 text-[0.68rem] font-bold transition-all",
                currency === option
                  ? "bg-card text-foreground shadow-[var(--shadow-soft-sm)]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option}
            </button>
          ))}
        </div>
        <p className="text-[0.68rem] text-muted-foreground">
          {currencyProducts.length} productos disponibles en {currency}
        </p>
      </div>

      <div className="max-h-[min(40dvh,17rem)] shrink-0 space-y-2.5 overflow-y-auto overscroll-contain pr-1 xl:max-h-none xl:min-h-[4.5rem] xl:flex-1 xl:shrink">
        {detailed.map(({ row, product }) => (
          <div
            key={row.key}
            className="rounded-2xl bg-muted/30 p-2.5 transition-colors focus-within:bg-muted/45"
          >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 sm:items-center">
              <div className="col-span-2 sm:col-span-6">
                <Select
                  value={row.productId}
                  onValueChange={(value) => {
                    const next = currencyProducts.find(
                      (item) => item.id === value
                    );
                    updateRow(row.key, {
                      productId: value,
                      unitPrice: next
                        ? String(
                            type === "SALE"
                              ? Number(next.salePrice)
                              : Number(next.costPrice)
                          )
                        : "",
                    });
                  }}
                >
                  <SelectTrigger
                    className="w-full bg-card"
                    aria-label="Seleccionar producto"
                  >
                    <SelectValue placeholder="Seleccionar producto..." />
                  </SelectTrigger>
                  <SelectContent>
                    {currencyProducts.map((item) => {
                      const available = availableOf(item);
                      return (
                        <SelectItem
                          key={item.id}
                          value={item.id}
                          disabled={
                            (available === 0 && type !== "PURCHASE") ||
                            (type === "LOSS" &&
                              available < (parseFloat(row.quantity) || 1))
                          }
                        >
                          {item.name}
                          <span className="ml-2 text-xs text-muted-foreground">
                            {type === "PURCHASE"
                              ? `hay ${available}`
                              : `${available} ${item.unit ?? "uds"}`}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-1 sm:col-span-2">
                <Input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max={
                    type === "PURCHASE" || !product
                      ? undefined
                      : availableOf(product)
                  }
                  aria-label="Cantidad"
                  value={row.quantity}
                  onChange={(event) =>
                    updateRow(row.key, { quantity: event.target.value })
                  }
                  className="bg-card"
                />
              </div>
              <div className="col-span-1 sm:col-span-2">
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  aria-label={labels.price}
                  value={row.unitPrice}
                  onChange={(event) =>
                    updateRow(row.key, { unitPrice: event.target.value })
                  }
                  placeholder={product ? String(product.costPrice) : "0.00"}
                  className="bg-card"
                />
              </div>
              <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-2 sm:justify-end">
                <span className="text-xs font-semibold tabular-nums">
                  {formatMoney(
                    (parseFloat(row.quantity) || 0) *
                      (row.unitPrice !== ""
                        ? parseFloat(row.unitPrice) || 0
                        : Number(product?.costPrice ?? 0)),
                    currency
                  )}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => removeRow(row.key)}
                  disabled={rows.length === 1}
                  aria-label="Quitar producto"
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Button
        type="button"
        variant="outline"
        onClick={() => setRows((previous) => [...previous, blankRow()])}
        className="w-full border-dashed"
      >
        <Plus />
        Agregar otro producto
      </Button>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="movement-date" className="text-xs">
            Fecha
          </Label>
          <Input
            id="movement-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        {type === "PURCHASE" ? (
          <div className="space-y-1.5">
            <Label htmlFor="movement-supplier" className="text-xs">
              Proveedor
            </Label>
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger id="movement-supplier" className="w-full">
                <SelectValue placeholder="Sin proveedor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin proveedor</SelectItem>
                {suppliers.map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : type === "LOSS" ? (
          <div className="space-y-1.5">
            <Label htmlFor="movement-reason" className="text-xs">
              Motivo
            </Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="movement-reason" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOSS_REASONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {type !== "SALE" && (warehouses.length > 0 || employees.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {warehouses.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="movement-warehouse" className="text-xs">
                {type === "PURCHASE" ? "Almacén destino" : "Almacén de origen"}
              </Label>
              <Select value={warehouseId} onValueChange={setWarehouseId}>
                <SelectTrigger id="movement-warehouse" className="w-full">
                  <SelectValue placeholder="Seleccionar almacén" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((warehouse) => (
                    <SelectItem key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                      {warehouse.type === "STORE" ? " · IPV" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[0.62rem] text-muted-foreground xl:hidden">
                {type === "PURCHASE"
                  ? "El stock entrará a este almacén."
                  : "El stock se descontará de este almacén."}
              </p>
            </div>
          )}
          {employees.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="movement-employee" className="text-xs">
                Responsable (opcional)
              </Label>
              <Select value={employeeId} onValueChange={setEmployeeId}>
                <SelectTrigger id="movement-employee" className="w-full">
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
          )}
        </div>
      )}

      {type === "PURCHASE" && (
        <div className="space-y-1.5">
          <Label className="text-xs">Forma de pago</Label>
          <div className="grid grid-cols-2 gap-1.5">
            {(["CASH", "TRANSFER"] as PaymentMethod[]).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={cn(
                  "rounded-xl px-3 py-2 text-xs font-semibold transition-all",
                  paymentMethod === method
                    ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted"
                )}
              >
                {PAYMENT_METHOD_SHORT[method]}
              </button>
            ))}
          </div>
        </div>
      )}

      {type === "PURCHASE" && (
        <div className="space-y-1.5">
          <Label htmlFor="movement-attachment" className="text-xs">
            Comprobante (foto del vale o factura)
          </Label>
          <div className="flex items-center gap-2">
            <input
              id="movement-attachment"
              type="file"
              accept="image/*"
              className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90"
              onChange={handleAttachmentChange}
            />
            {attachment && (
              <div className="flex flex-col items-center gap-1">
                <img
                  src={attachment}
                  alt="Comprobante"
                  className="max-w-[160px] max-h-[120px] rounded-xl border border-border/60 object-cover"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearAttachment}
                >
                  Quitar
                </Button>
              </div>
            )}
          </div>
          <p className="text-[0.62rem] text-muted-foreground">
            Adjunta la foto del vale o factura de esta entrada.
          </p>
        </div>
      )}

      <div className="shrink-0 space-y-1.5">
        <Label htmlFor="movement-notes" className="text-xs">
          {type === "LOSS" ? "Detalle (opcional)" : "Nota (opcional)"}
        </Label>
        <Textarea
          id="movement-notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder={
            type === "LOSS"
              ? "Ej: se rompió al mover la caja"
              : "Ej: factura #123"
          }
          rows={1}
          className="min-h-12"
        />
      </div>

      <FormMessage error={message.error} success={message.success} />

      <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center justify-between rounded-2xl bg-muted/40 px-4 py-2.5">
          <span className="text-xs font-medium text-muted-foreground">
            Total del movimiento
          </span>
          <span className="font-heading text-xl font-bold tabular-nums">
            {formatMoney(total, currency)}
          </span>
        </div>
        <SubmitButton
          pending={pending}
          pendingText="Registrando..."
          className="w-full sm:w-auto"
        >
          {labels.submit}
        </SubmitButton>
      </div>
    </form>
  );
}
