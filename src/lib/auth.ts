import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE,
  SESSION_SECRET,
  SESSION_TTL_DAYS,
  sessionPayload,
} from "@/lib/session";

const KEY_LENGTH = 64;

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  accountId: string | null;
  accountName: string | null;
  usdToCupRate: number;
};

export async function getOrCreateDefaultAccount() {
  const existing = await prisma.account.findFirst({
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing;
  return prisma.account.create({
    data: { name: "Kchiin", slug: "kchiin", usdToCupRate: 320 },
  });
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, KEY_LENGTH).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expected] = parts;
  const expectedBuffer = Buffer.from(expected, "hex");
  if (expectedBuffer.length !== KEY_LENGTH) return false;
  const actualBuffer = scryptSync(password, salt, KEY_LENGTH);
  return timingSafeEqual(actualBuffer, expectedBuffer);
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function signSession(expiresAt: number, token: string) {
  return createHmac("sha256", SESSION_SECRET)
    .update(sessionPayload(expiresAt, token))
    .digest("hex");
}

function readSessionToken(value: string | undefined): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [expiresAtRaw, token, signature] = parts;
  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
  if (!token || !signature) return null;

  const expected = Buffer.from(signSession(expiresAt, token), "hex");
  const actual = Buffer.from(signature, "hex");
  if (expected.length !== actual.length) return null;
  return timingSafeEqual(expected, actual) ? token : null;
}

export async function createSessionForUser(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAtMs = Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(expiresAtMs);

  await prisma.$transaction([
    prisma.session.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    }),
    prisma.session.create({
      data: {
        tokenHash: hashToken(token),
        userId,
        expiresAt,
      },
    }),
  ]);

  const store = await cookies();
  store.set(
    SESSION_COOKIE,
    `${expiresAtMs}.${token}.${signSession(expiresAtMs, token)}`,
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    }
  );
}

export async function destroyCurrentSession() {
  const store = await cookies();
  const token = readSessionToken(store.get(SESSION_COOKIE)?.value);
  if (token) {
    await prisma.session
      .deleteMany({ where: { tokenHash: hashToken(token) } })
      .catch(() => undefined);
  }
  store.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const token = readSessionToken(store.get(SESSION_COOKIE)?.value);
    if (!token) return null;

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            active: true,
            accountId: true,
            account: { select: { name: true, usdToCupRate: true } },
          },
        },
      },
    });

    if (!session) return null;
    if (session.expiresAt.getTime() <= Date.now()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }
    if (!session.user.active) return null;

    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
      accountId: session.user.accountId,
      accountName: session.user.account?.name ?? null,
      usdToCupRate: session.user.account?.usdToCupRate ?? 320,
    };
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  return user;
}

export async function currentUsdToCupRate(): Promise<number> {
  try {
    const user = await getCurrentUser();
    if (user?.usdToCupRate && user.usdToCupRate > 0) {
      return user.usdToCupRate;
    }
    const account = await getOrCreateDefaultAccount();
    return account.usdToCupRate > 0 ? account.usdToCupRate : 320;
  } catch {
    return 320;
  }
}
