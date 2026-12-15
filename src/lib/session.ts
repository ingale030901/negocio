export const SESSION_COOKIE = "negocio_session";
export const SESSION_TTL_DAYS = 30;
export const SESSION_SECRET =
  process.env.SESSION_SECRET ?? "negocio-erp-dev-secret-2026";

export function sessionPayload(expiresAt: number, token: string) {
  return `${expiresAt}.${token}`;
}
