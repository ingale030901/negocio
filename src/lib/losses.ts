import { LOSS_REASONS } from "@/lib/types";

export function reasonOf(notes: string | null) {
  if (!notes) return "Otro";
  const first = notes.split(" · ")[0];
  return (LOSS_REASONS as readonly string[]).includes(first) ? first : "Otro";
}
