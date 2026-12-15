import type { ReactNode } from "react";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";

export const instant = false;

export default async function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  await connection();
  await requireUser();
  return children;
}
