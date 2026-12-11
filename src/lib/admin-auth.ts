import "server-only";

import { timingSafeEqual } from "node:crypto";

import { BUSINESS } from "@/lib/business";

/**
 * THE TWO ADMIN LOCKS: the secret key in the link, and the founder's own
 * account. Both were compared with a bare `===`, so a key pasted into
 * Vercel with a trailing space or newline, or in quotes, never matched,
 * and a "+" in the key arrived as a space. Every check said "not found"
 * with no clue which lock had failed.
 */

/** ADMIN_SECRET as meant: trimmed, without quotes pasted around it. */
function secret(): string {
  return (process.env.ADMIN_SECRET ?? "").trim().replace(/^(["'])(.*)\1$/, "$2").trim();
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** True when the key from a link or form is the admin secret. */
export function adminKeyOk(given: string | string[] | null | undefined): boolean {
  const s = secret();
  if (!s) return false;
  const raw = (Array.isArray(given) ? given[0] : given) ?? "";
  const key = raw.trim();
  // A "+" in a query string is read as a space.
  return key.length > 0 && (same(key, s) || same(key.replace(/ /g, "+"), s));
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === BUSINESS.supportEmail.toLowerCase();
}

export type AdminCheck = "ok" | "no-secret" | "bad-key" | "signed-out" | "wrong-account";

/** Which lock failed, for the server log. Never includes the key. */
export function adminCheck(key: string | string[] | null | undefined, email: string | null | undefined): AdminCheck {
  if (!secret()) return "no-secret";
  if (!adminKeyOk(key)) return "bad-key";
  if (email == null) return "signed-out";
  return isAdminEmail(email) ? "ok" : "wrong-account";
}

const WHY: Record<Exclude<AdminCheck, "ok">, string> = {
  "no-secret": "ADMIN_SECRET isn't set on this deployment",
  "bad-key": "the key in the link doesn't match ADMIN_SECRET",
  "signed-out": "nobody is signed in",
  "wrong-account": "signed in, but not as the admin account",
};

export function logAdminRefusal(where: string, check: Exclude<AdminCheck, "ok">): void {
  console.warn(`[workly:admin] ${where} refused: ${WHY[check]}.`);
}
