import "server-only";

import { pool } from "@/lib/db/pool";
import { BUSINESS } from "@/lib/business";
import { dayKey } from "@/lib/activity/activity-core";

/**
 * The admin overview's numbers that come straight from Work-ly's own
 * tables, so they have history from day one: sign-ups and job checks per
 * day, and how far people get, from signing up to paying.
 */

export interface DailyCount {
  day: string;
  count: number;
}

export interface Funnel {
  signedUp: number;
  addedResume: number;
  checkedJob: number;
  triedPro: number;
  paid: number;
}

function fill(rows: { day: string; n: number }[], days: number, now: Date): DailyCount[] {
  const map = new Map(rows.map((r) => [r.day, Number(r.n)]));
  return Array.from({ length: days }, (_, i) => {
    const day = dayKey(new Date(now.getTime() - (days - 1 - i) * 86_400_000));
    return { day, count: map.get(day) ?? 0 };
  });
}

export async function loadOverview(days = 30, now: Date = new Date()): Promise<{ signups: DailyCount[]; checks: DailyCount[]; funnel: Funnel }> {
  const admin = BUSINESS.supportEmail.toLowerCase();
  const [signups, checks, funnel] = await Promise.all([
    pool.query<{ day: string; n: number }>(
      `SELECT to_char("createdAt", 'YYYY-MM-DD') AS day, COUNT(*)::int AS n FROM users
        WHERE "createdAt" >= now() - make_interval(days => $1) AND lower(email) <> $2 GROUP BY 1`,
      [days, admin],
    ),
    pool.query<{ day: string; n: number }>(
      `SELECT to_char(j."createdAt", 'YYYY-MM-DD') AS day, COUNT(*)::int AS n FROM jobs j JOIN users u ON u.id = j."userId"
        WHERE j."createdAt" >= now() - make_interval(days => $1) AND lower(u.email) <> $2 GROUP BY 1`,
      [days, admin],
    ),
    pool.query(
      `SELECT
         COUNT(*)::int AS signed_up,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM documents d WHERE d."userId" = u.id))::int AS added_resume,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM jobs j WHERE j."userId" = u.id))::int AS checked_job,
         COUNT(*) FILTER (WHERE u."proPlan" IN ('trial', 'referral', 'monthly', 'quarterly', 'yearly')
           OR EXISTS (SELECT 1 FROM rate_limits r WHERE r.key IN ('lifecycle:sent:trial_ended:' || u.id, 'refund_first_' || u.id)))::int AS tried_pro,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM rate_limits r WHERE r.key = 'refund_first_' || u.id)
           OR (u."isPro" AND u."proPlan" IN ('monthly', 'quarterly', 'yearly')))::int AS paid
       FROM users u WHERE lower(u.email) <> $1`,
      [admin],
    ),
  ]);
  const f = funnel.rows[0] ?? {};
  return {
    signups: fill(signups.rows, days, now),
    checks: fill(checks.rows, days, now),
    funnel: {
      signedUp: Number(f.signed_up) || 0,
      addedResume: Number(f.added_resume) || 0,
      checkedJob: Number(f.checked_job) || 0,
      triedPro: Number(f.tried_pro) || 0,
      paid: Number(f.paid) || 0,
    },
  };
}
