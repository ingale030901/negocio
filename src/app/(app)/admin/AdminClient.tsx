"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CircleCheck,
  Coins,
  KeyRound,
  Pencil,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import {
  createUserAction,
  deleteUserAction,
  updateAccountSettingsAction,
  updateUserAction,
} from "@/lib/admin-actions";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DeleteButton, FormMessage } from "@/components/forms";

export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  accountName: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  sessions: number;
};

export type AdminAccountRow = {
  id: string;
  name: string;
  slug: string;
  usdToCupRate: number;
  phone: string | null;
  address: string | null;
};

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  CASHIER: "Cajero",
};

export function AdminClient({
  currentUserId,
  account,
  users,
}: {
  currentUserId: string;
  account: AdminAccountRow | null;
  users: AdminUserRow[];
}) {
  const router = useRouter();
  const createRef = useRef<HTMLFormElement | null>(null);
  const accountRef = useRef<HTMLFormElement | null>(null);
  const [message, setMessage] = useState<{ error?: string; success?: string }>(
    {}
  );
  const [pending, startTransition] = useTransition();

  const [editing, setEditing] = useState<AdminUserRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("CASHIER");
  const [editActive, setEditActive] = useState("true");
  const [editPassword, setEditPassword] = useState("");

  function openEdit(user: AdminUserRow) {
    setEditing(user);
    setEditName(user.name);
    setEditRole(user.role === "ADMIN" ? "ADMIN" : "CASHIER");
    setEditActive(user.active ? "true" : "false");
    setEditPassword("");
    setMessage({});
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await createUserAction(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      form.reset();
      createRef.current?.reset();
      setMessage({ success: "Usuario creado y listo para iniciar sesión." });
      router.refresh();
    });
  }

  function handleUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const formData = new FormData(event.currentTarget);
    formData.set("name", editName);
    formData.set("role", editRole);
    formData.set("active", editActive);
    formData.set("password", editPassword);
    startTransition(async () => {
      const result = await updateUserAction(editing.id, formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setEditing(null);
      setMessage({ success: "Usuario actualizado correctamente." });
      router.refresh();
    });
  }

  function handleAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateAccountSettingsAction(formData);
      if (result?.error) {
        setMessage({ error: result.error });
        return;
      }
      setMessage({
        success: "Configuración del negocio y tasa de cambio actualizadas.",
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {message.error || message.success ? (
        <FormMessage error={message.error} success={message.success} />
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_370px]">
        <section className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 p-4">
            <div>
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <Users className="size-4 text-primary" />
                Usuarios del sistema
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {users.length} cuenta{users.length === 1 ? "" : "s"} ·{" "}
                {users.filter((user) => user.active).length} activa
                {users.filter((user) => user.active).length === 1 ? "" : "s"}
              </p>
            </div>
            <span className="rounded-xl bg-primary/10 px-2.5 py-1 text-[0.65rem] font-semibold text-primary">
              Control de acceso
            </span>
          </div>

          <div className="divide-y divide-border/50">
            {users.map((user) => (
              <div
                key={user.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-2xl font-heading text-xs font-bold",
                    user.role === "ADMIN"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {user.name
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join("")
                    .toUpperCase() || "US"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    {user.name}
                    {user.id === currentUserId && (
                      <span className="rounded-lg bg-primary/10 px-1.5 py-0.5 text-[0.58rem] font-bold text-primary uppercase">
                        Tú
                      </span>
                    )}
                    <span
                      className={cn(
                        "rounded-lg px-1.5 py-0.5 text-[0.58rem] font-bold uppercase",
                        user.role === "ADMIN"
                          ? "bg-violet-500/12 text-violet-700 dark:text-violet-300"
                          : "bg-sky-500/12 text-sky-700 dark:text-sky-300"
                      )}
                    >
                      {ROLE_LABELS[user.role] ?? user.role}
                    </span>
                    <span
                      className={cn(
                        "rounded-lg px-1.5 py-0.5 text-[0.58rem] font-bold uppercase",
                        user.active
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "bg-destructive/10 text-destructive"
                      )}
                    >
                      {user.active ? "Activo" : "Inactivo"}
                    </span>
                  </p>
                  <p className="truncate text-[0.68rem] text-muted-foreground">
                    {user.email}
                    {user.accountName ? ` · ${user.accountName}` : ""}
                  </p>
                  <p className="text-[0.62rem] text-muted-foreground">
                    Último acceso:{" "}
                    {user.lastLoginAt
                      ? formatDateTime(user.lastLoginAt)
                      : "sin iniciar sesión"}{" "}
                    · {user.sessions} sesión{user.sessions === 1 ? "" : "es"}{" "}
                    registrada{user.sessions === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(user)}
                  >
                    <Pencil />
                    Editar
                  </Button>
                  {user.id !== currentUserId && (
                    <DeleteButton
                      action={deleteUserAction}
                      id={user.id}
                      label="Eliminar"
                      confirmText="¿Eliminar este usuario? Sus sesiones activas se cerrarán y no podrá volver a entrar."
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="space-y-4">
          <section className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
            <h2 className="flex items-center gap-2 font-heading text-base font-bold">
              <UserPlus className="size-4 text-primary" />
              Nuevo usuario
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Cada persona entra con su propio correo y contraseña.
            </p>
            <form
              ref={createRef}
              onSubmit={handleCreate}
              className="mt-3 space-y-3"
            >
              <div className="space-y-1.5">
                <Label htmlFor="new-user-name" className="text-xs">
                  Nombre completo
                </Label>
                <Input
                  id="new-user-name"
                  name="name"
                  placeholder="Ej. María Pérez"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-user-email" className="text-xs">
                  Correo
                </Label>
                <Input
                  id="new-user-email"
                  name="email"
                  type="email"
                  placeholder="maria@negocio.cu"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-user-password" className="text-xs">
                  Contraseña (mínimo 8 caracteres)
                </Label>
                <Input
                  id="new-user-password"
                  name="password"
                  type="password"
                  minLength={8}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Rol</Label>
                <Select name="role" defaultValue="CASHIER">
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASHIER">Cajero</SelectItem>
                    <SelectItem value="ADMIN">Administrador</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="w-full" disabled={pending}>
                <ShieldCheck />
                {pending ? "Guardando..." : "Crear usuario"}
              </Button>
            </form>
          </section>

          <section className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
            <h2 className="flex items-center gap-2 font-heading text-base font-bold">
              <Building2 className="size-4 text-primary" />
              Cuenta del negocio
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Identidad y tasa de cambio para pagos en doble moneda.
            </p>
            <form
              ref={accountRef}
              onSubmit={handleAccount}
              className="mt-3 space-y-3"
            >
              <div className="space-y-1.5">
                <Label htmlFor="account-name" className="text-xs">
                  Nombre del negocio
                </Label>
                <Input
                  id="account-name"
                  name="name"
                  defaultValue={account?.name ?? "Kchiin"}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="account-rate" className="text-xs">
                  Tasa de toque USD → CUP
                </Label>
                <div className="relative">
                  <Coins className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="account-rate"
                    name="usdToCupRate"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={account?.usdToCupRate ?? 320}
                    className="pl-9"
                    required
                  />
                </div>
                <p className="text-[0.62rem] text-muted-foreground">
                  Se usa para calcular la parte en USD de las ventas con pago en
                  doble moneda.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="account-phone" className="text-xs">
                    Teléfono
                  </Label>
                  <Input
                    id="account-phone"
                    name="phone"
                    defaultValue={account?.phone ?? ""}
                    placeholder="Opcional"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="account-address" className="text-xs">
                    Dirección
                  </Label>
                  <Input
                    id="account-address"
                    name="address"
                    defaultValue={account?.address ?? ""}
                    placeholder="Opcional"
                  />
                </div>
              </div>
              {account && (
                <p className="rounded-xl bg-muted/35 px-2.5 py-2 text-[0.62rem] text-muted-foreground">
                  <CircleCheck className="mr-1 inline size-3" />
                  Cuenta activa: <span className="font-semibold">{account.slug}</span>
                </p>
              )}
              <Button type="submit" variant="outline" className="w-full" disabled={pending}>
                <KeyRound />
                {pending ? "Guardando..." : "Guardar configuración"}
              </Button>
            </form>
          </section>
        </div>
      </div>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4 text-primary" />
              Editar usuario
            </DialogTitle>
            <DialogDescription>
              {editing?.email} · actualiza datos, rol, estado o contraseña.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdate} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-user-name" className="text-xs">
                Nombre completo
              </Label>
              <Input
                id="edit-user-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Rol</Label>
                <Select value={editRole} onValueChange={setEditRole}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CASHIER">Cajero</SelectItem>
                    <SelectItem value="ADMIN">Administrador</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Estado</Label>
                <Select value={editActive} onValueChange={setEditActive}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Activo</SelectItem>
                    <SelectItem value="false">Inactivo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-user-password" className="text-xs">
                Nueva contraseña (opcional)
              </Label>
              <Input
                id="edit-user-password"
                type="password"
                minLength={8}
                value={editPassword}
                onChange={(event) => setEditPassword(event.target.value)}
                placeholder="Déjala vacía para mantener la actual"
              />
            </div>
            <FormMessage error={message.error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Guardando..." : "Guardar cambios"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
