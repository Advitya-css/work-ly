import "server-only";

import { pool } from "@/lib/db/pool";

/**
 * THE STUDENT DISCOUNT.
 *
 * A student proves they read a university inbox (a code sent there), and
 * from then on checkout takes the student discount off, unless a sale or a
 * bigger regional discount does better (pickBestDiscount). The discount
 * itself is created in Polar; POLAR_STUDENT_DISCOUNT_ID points at it, and
 * nothing is offered until it's set.
 *
 * Markers live in rate_limits, like the other per-account flags:
 *   student_code:<userId>:<email>    the code sent, for 15 minutes
 *   student_verified:<userId>        verified, for a year
 *   student_email:<email>:<userId>   which account an address verified
 */

const YEAR_DAYS = 365;

export function studentDiscountConfig(): { discountId: string; percentOff: number } | null {
  const discountId = process.env.POLAR_STUDENT_DISCOUNT_ID?.trim();
  if (!discountId) return null;
  const pct = Number(process.env.STUDENT_DISCOUNT_PERCENT);
  return { discountId, percentOff: Number.isFinite(pct) && pct > 0 && pct < 100 ? pct : 50 };
}

export async function isStudentVerified(userId: string): Promise<boolean> {
  const { rows } = await pool
    .query(`SELECT 1 FROM rate_limits WHERE key = $1 AND expires_at > now()`, [`student_verified:${userId}`])
    .catch(() => ({ rows: [] as unknown[] }));
  return rows.length > 0;
}

/** The discount to offer this account at checkout, or null. */
export async function studentDiscountFor(userId: string): Promise<{ discountId: string; percentOff: number } | null> {
  const config = studentDiscountConfig();
  if (!config) return null;
  return (await isStudentVerified(userId)) ? config : null;
}

export async function saveStudentCode(userId: string, email: string, code: number): Promise<void> {
  // One live code per account: a new request replaces the old one.
  await pool.query(`DELETE FROM rate_limits WHERE key LIKE $1`, [`student_code:${userId}:%`]);
  await pool.query(`INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, $2, now() + interval '15 minutes')`, [
    `student_code:${userId}:${email}`,
    code,
  ]);
}

export async function checkStudentCode(userId: string, email: string, code: number): Promise<boolean> {
  const { rows } = await pool.query<{ count: number }>(`SELECT count FROM rate_limits WHERE key = $1 AND expires_at > now()`, [
    `student_code:${userId}:${email}`,
  ]);
  return rows.length > 0 && Number(rows[0].count) === code;
}

/** True when another account has already verified with this address. */
export async function emailUsedByAnother(userId: string, email: string): Promise<boolean> {
  const { rows } = await pool.query<{ key: string }>(`SELECT key FROM rate_limits WHERE key LIKE $1 AND expires_at > now()`, [
    `student_email:${email.replace(/[%_]/g, "\\$&")}:%`,
  ]);
  return rows.some((r) => r.key !== `student_email:${email}:${userId}`);
}

export async function markStudentVerified(userId: string, email: string): Promise<void> {
  await pool.query(`DELETE FROM rate_limits WHERE key LIKE $1`, [`student_code:${userId}:%`]);
  for (const key of [`student_verified:${userId}`, `student_email:${email}:${userId}`]) {
    await pool.query(
      `INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, 1, now() + make_interval(days => $2))
       ON CONFLICT (key) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
      [key, YEAR_DAYS],
    );
  }
}
