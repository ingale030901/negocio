"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  createSessionForUser,
  destroyCurrentSession,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";

export type AuthState = { error?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanEmail(value: FormDataEntryValue | null) {
  return String(value ?? "").trim().toLowerCase();
}

function safeNext(value: FormDataEntryValue | null) {
  const next = String(value ?? "").trim();
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function signUp(
  _prev: AuthState,
  formData: FormData
): Promise<AuthState> {
  const name = String(formData.get("name") ?? "").trim();
  const businessInput = String(formData.get("businessName") ?? "").trim();
  const email = cleanEmail(formData.get("email"));
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  if (name.length < 2) return { error: "Escribe tu nombre completo." };
  if (!EMAIL_RE.test(email)) return { error: "Escribe un correo válido." };
  if (password.length < 8) {
    return { error: "La contraseña debe tener al menos 8 caracteres." };
  }
  if (password !== confirm) {
    return { error: "Las contraseñas no coinciden." };
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return { error: "Ya existe una cuenta con ese correo." };
  }

  const baseSlug =
    (businessInput || name)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "kchiin";
  let slug = baseSlug;
  let suffix = 2;
  while (await prisma.account.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${suffix++}`;
  }

  const account = await prisma.account.create({
    data: {
      name: businessInput || `${name} · Kchiin`,
      slug,
      usdToCupRate: 320,
    },
  });

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: hashPassword(password),
      role: "ADMIN",
      accountId: account.id,
      lastLoginAt: new Date(),
    },
  });

  await createSessionForUser(user.id);
  revalidatePath("/", "layout");
  redirect("/");
}

export async function signIn(
  _prev: AuthState,
  formData: FormData
): Promise<AuthState> {
  const email = cleanEmail(formData.get("email"));
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!email || !password) {
    return { error: "Completa tu correo y contraseña." };
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { error: "Correo o contraseña incorrectos." };
  }
  if (!user.active) {
    return { error: "Esta cuenta está desactivada. Contacta al administrador." };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  await createSessionForUser(user.id);
  revalidatePath("/", "layout");
  redirect(next);
}

export async function signOut() {
  await destroyCurrentSession();
  revalidatePath("/", "layout");
  redirect("/login");
}
