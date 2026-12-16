"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  getOrCreateDefaultAccount,
  hashPassword,
  requireAdmin,
} from "@/lib/auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function str(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function revalidateAdmin() {
  revalidatePath("/admin");
  revalidatePath("/", "layout");
}

export async function createUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const name = str(formData.get("name"));
  const email = str(formData.get("email")).toLowerCase();
  const password = String(formData.get("password") ?? "");
  const roleRaw = str(formData.get("role"));
  const role = roleRaw === "ADMIN" ? "ADMIN" : "CASHIER";

  if (name.length < 2) return { error: "Escribe el nombre del usuario." };
  if (!EMAIL_RE.test(email)) return { error: "Escribe un correo válido." };
  if (password.length < 8) {
    return { error: "La contraseña debe tener al menos 8 caracteres." };
  }

  let accountId = admin.accountId;
  if (!accountId) {
    const account = await getOrCreateDefaultAccount();
    accountId = account.id;
    await prisma.user
      .update({ where: { id: admin.id }, data: { accountId } })
      .catch(() => undefined);
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return { error: "Ya existe un usuario con ese correo." };

  try {
    await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: hashPassword(password),
        role,
        active: true,
        accountId,
      },
    });
    revalidateAdmin();
    return { ok: true };
  } catch {
    return { error: "No se pudo crear el usuario." };
  }
}

export async function updateUserAction(id: string, formData: FormData) {
  const admin = await requireAdmin();
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return { error: "Usuario no encontrado." };
  if (admin.accountId && user.accountId !== admin.accountId) {
    return { error: "Ese usuario pertenece a otra cuenta." };
  }

  const name = str(formData.get("name"));
  const role = str(formData.get("role")) === "ADMIN" ? "ADMIN" : "CASHIER";
  const activeRaw = str(formData.get("active"));
  const active = activeRaw !== "false";
  const password = String(formData.get("password") ?? "");

  if (name.length < 2) return { error: "Escribe el nombre del usuario." };
  if (user.id === admin.id && (!active || role !== "ADMIN")) {
    return {
      error: "No puedes quitarte el acceso de administrador a ti mismo.",
    };
  }
  if (password && password.length < 8) {
    return { error: "La nueva contraseña debe tener al menos 8 caracteres." };
  }
  if (!active && user.role === "ADMIN") {
    const otherAdmins = await prisma.user.count({
      where: {
        role: "ADMIN",
        active: true,
        id: { not: user.id },
        ...(user.accountId ? { accountId: user.accountId } : {}),
      },
    });
    if (otherAdmins === 0) {
      return { error: "Debe quedar al menos un administrador activo." };
    }
  }

  try {
    await prisma.user.update({
      where: { id },
      data: {
        name,
        role,
        active,
        ...(password ? { passwordHash: hashPassword(password) } : {}),
      },
    });
    if (!active || password) {
      await prisma.session.deleteMany({ where: { userId: id } });
    }
    revalidateAdmin();
    return { ok: true };
  } catch {
    return { error: "No se pudo actualizar el usuario." };
  }
}

export async function deleteUserAction(id: string) {
  const admin = await requireAdmin();
  if (id === admin.id) {
    return { error: "No puedes eliminar tu propio usuario administrador." };
  }
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return { error: "Usuario no encontrado." };
  if (admin.accountId && user.accountId !== admin.accountId) {
    return { error: "Ese usuario pertenece a otra cuenta." };
  }
  if (user.role === "ADMIN") {
    const otherAdmins = await prisma.user.count({
      where: { role: "ADMIN", active: true, id: { not: user.id } },
    });
    if (otherAdmins === 0) {
      return { error: "Debe quedar al menos un administrador activo." };
    }
  }
  try {
    await prisma.user.delete({ where: { id } });
    revalidateAdmin();
    return { ok: true };
  } catch {
    return { error: "No se pudo eliminar el usuario." };
  }
}

export async function updateAccountSettingsAction(formData: FormData) {
  const admin = await requireAdmin();
  const name = str(formData.get("name"));
  const rate = Number(str(formData.get("usdToCupRate")).replace(",", "."));
  const phone = str(formData.get("phone")) || null;
  const address = str(formData.get("address")) || null;

  if (name.length < 2) return { error: "El nombre del negocio es obligatorio." };
  if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) {
    return { error: "La tasa USD→CUP debe ser un número mayor que cero." };
  }

  const account = admin.accountId
    ? await prisma.account.findUnique({ where: { id: admin.accountId } })
    : await getOrCreateDefaultAccount();
  const target =
    account ??
    (await getOrCreateDefaultAccount());

  try {
    await prisma.account.update({
      where: { id: target.id },
      data: { name, usdToCupRate: Math.round(rate * 100) / 100, phone, address },
    });
    if (!admin.accountId) {
      await prisma.user.update({
        where: { id: admin.id },
        data: { accountId: target.id },
      });
    }
    revalidateAdmin();
    return { ok: true };
  } catch {
    return { error: "No se pudo guardar la configuración de la cuenta." };
  }
}
