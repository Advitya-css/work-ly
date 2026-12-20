import "server-only";

import { pool } from "@/lib/db/pool";
import { BUSINESS } from "@/lib/business";
import { isDisposableEmail } from "@/lib/disposable-email";
import { firstName } from "@/lib/founding-ten-core";
import { sendOutreachEmail } from "@/lib/outreach";
import { getSale } from "@/lib/payments/sale";
import { saleEmailLine } from "@/lib/payments/sale-core";
import { PAID_PLANS } from "@/lib/pricing";
import {
  FEATURE_KEYS,
  RULE_DAILY_CAP,
  dayKey,
  localSlot,
  parseDayRows,
  parseHourRows,
  type DayStat,
  interestEmail,
  isFeatureKey,
  leadScore,
  parseActivityRows,
  pickRuleEmail,
  topInterest,
  type ActivityBatch,
  type FeatureKey,
  type FeatureUse,
  type InterestDraft,
  type Standing,
} from "@/lib/activity/activity-core";

/**
 * WHAT PEOPLE USE - storage and the admin views.
 *
 * Kept in rate_limits like Work-ly's other per-account markers, so it needs
 * no new table:
 *   act:<userId>:<feature>:v      visits
 *   act:<userId>:<feature>:s      active seconds
 *   act:<userId>:<feature>:u      locked Pro buttons clicked there
 *   act:<userId>:seen             last active (epoch seconds)
 *   actday:<day>:s / :u           that day's active seconds / Pro clicks, everyone
 *   actday:<day>:p:<userId>       they were active that day (counted for daily people)
 *   acthr:<dow>:<hour>            active seconds by weekday and hour, in each person's own time
 *   interest_sent:<userId>:<feature>  an interest email went out about it (epoch seconds)
 *   interest_rule:<feature>       the automatic email for it is approved and on
 * Activity is kept for 180 days after it was last added to.
 */

const KEEP_DAYS = 180;

const DAY_KEEP_DAYS = 100;

async function bump(key: string, by: number, keepDays: number = KEEP_DAYS): Promise<void> {
  await pool.query(
    `INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))
     ON CONFLICT (key) DO UPDATE SET count = LEAST(rate_limits.count + EXCLUDED.count, 2000000000), expires_at = EXCLUDED.expires_at`,
    [key, by, keepDays],
  );
}

/** Daily active people, minutes and Pro clicks, and the hour-of-week grid. */
export async function loadEngagement(days = 30, now: Date = new Date()): Promise<{ daily: DayStat[]; hours: number[][] }> {
  const since = dayKey(new Date(now.getTime() - (days - 1) * 86_400_000));
  const [{ rows: dayRows }, { rows: hourRows }] = await Promise.all([
    pool.query<{ key: string; count: number }>(`SELECT key, count FROM rate_limits WHERE key LIKE 'actday:%' AND substr(key, 8, 10) >= $1`, [since]),
    pool.query<{ key: string; count: number }>(`SELECT key, count FROM rate_limits WHERE key LIKE 'acthr:%' AND expires_at > now()`),
  ]);
  return { daily: parseDayRows(dayRows, days, now), hours: parseHourRows(hourRows) };
}

export async function recordActivity(userId: string, batch: ActivityBatch, now: Date = new Date()): Promise<void> {
  const writes: Promise<void>[] = [];
  // The day's totals and the hour-of-week grid, for the admin charts.
  const day = dayKey(now);
  const secs = Object.values(batch.secs).reduce((a, b) => a + (b ?? 0), 0);
  const ups = Object.values(batch.upgrades).reduce((a, b) => a + (b ?? 0), 0);
  if (secs > 0) {
    writes.push(bump(`actday:${day}:s`, secs, DAY_KEEP_DAYS));
    const { dow, hour } = localSlot(now, batch.tz);
    writes.push(bump(`acthr:${dow}:${hour}`, secs));
  }
  if (ups > 0) writes.push(bump(`actday:${day}:u`, ups, DAY_KEEP_DAYS));
  writes.push(bump(`actday:${day}:p:${userId}`, 1, DAY_KEEP_DAYS));
  for (const [feature, n] of Object.entries(batch.visits)) writes.push(bump(`act:${userId}:${feature}:v`, n));
  for (const [feature, n] of Object.entries(batch.secs)) writes.push(bump(`act:${userId}:${feature}:s`, n));
  for (const [feature, n] of Object.entries(batch.upgrades)) writes.push(bump(`act:${userId}:${feature}:u`, n));
  writes.push(
    pool
      .query(
        `INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))
         ON CONFLICT (key) DO UPDATE SET count = EXCLUDED.count, expires_at = EXCLUDED.expires_at`,
        [`act:${userId}:seen`, Math.floor(now.getTime() / 1000), KEEP_DAYS],
      )
      .then(() => undefined),
  );
  await Promise.all(writes);
}

// ---------------------------------------------------------------------------
// The admin view

export interface Lead {
  userId: string;
  email: string;
  name: string | null;
  standing: Standing;
  score: number;
  lastSeen: number | null;
  checkoutOpen: boolean;
  uses: FeatureUse[];
  top: FeatureUse | null;
  draft: InterestDraft | null;
  /** Features they've already had an interest email about. */
  sentFor: FeatureKey[];
  /** When they last got one (epoch seconds), or null. */
  lastInterestAt: number | null;
  optedOut: boolean;
}

export interface FeatureTotals {
  key: FeatureKey;
  people: number;
  secs: number;
  upgrades: number;
}

function standingOf(r: { isPro: boolean; proPlan: string | null; proUntil: Date | null; trial_ended: boolean }, now: Date): Standing {
  const active = r.isPro && (!r.proUntil || new Date(r.proUntil).getTime() > now.getTime());
  if (active && (r.proPlan === "trial" || r.proPlan === "referral")) return "trial";
  if (active) return "pro";
  if (r.proPlan === "trial" || r.trial_ended) return "trial_ended";
  return "free";
}

/** Everyone with recorded activity, ranked by how close they are to paying, plus totals per feature. */
export async function loadInterest(
  now: Date = new Date(),
): Promise<{ leads: Lead[]; totals: FeatureTotals[]; approved: Set<FeatureKey>; offerLine: string | null }> {
  const [{ rows: actRows }, { rows: sentRows }, approved, offerLine] = await Promise.all([
    pool.query<{ key: string; count: number }>(`SELECT key, count FROM rate_limits WHERE key LIKE 'act:%' AND expires_at > now()`),
    pool.query<{ key: string; count: number }>(`SELECT key, count FROM rate_limits WHERE key LIKE 'interest_sent:%'`),
    approvedRules(),
    liveOfferLine(),
  ]);
  const activity = parseActivityRows(actRows);
  const sent = new Map<string, Set<FeatureKey>>();
  const lastSent = new Map<string, number>();
  for (const r of sentRows) {
    const [, id, feature] = r.key.split(":");
    lastSent.set(id, Math.max(lastSent.get(id) ?? 0, Number(r.count)));
    if (!isFeatureKey(feature)) continue;
    if (!sent.has(id)) sent.set(id, new Set());
    sent.get(id)!.add(feature);
  }

  const ids = [...activity.keys()];
  const totals = new Map<FeatureKey, FeatureTotals>(FEATURE_KEYS.map((k) => [k, { key: k, people: 0, secs: 0, upgrades: 0 }]));
  const leads: Lead[] = [];
  if (ids.length === 0) return { leads, totals: [], approved, offerLine };

  const { rows: users } = await pool.query(
    `SELECT u.id, u.email, u.name, u."isPro", u."proPlan", u."proUntil",
       EXISTS (SELECT 1 FROM rate_limits r WHERE r.key = 'lifecycle:checkout:' || u.id AND r.expires_at > now()) AS checkout_open,
       EXISTS (SELECT 1 FROM rate_limits r WHERE r.key = 'lifecycle:sent:trial_ended:' || u.id) AS trial_ended,
       EXISTS (SELECT 1 FROM rate_limits r WHERE r.key = 'email_optout:' || u.id) AS opted_out
     FROM users u WHERE u.id = ANY($1::text[])`,
    [ids],
  );

  for (const u of users) {
    const email = String(u.email ?? "");
    if (!email || email.toLowerCase() === BUSINESS.supportEmail.toLowerCase()) continue;
    const act = activity.get(String(u.id));
    if (!act) continue;
    const standing = standingOf(u, now);
    for (const use of act.uses) {
      const t = totals.get(use.key)!;
      t.people++;
      t.secs += use.secs;
      t.upgrades += use.upgrades;
    }
    const top = topInterest(act.uses);
    leads.push({
      userId: String(u.id),
      email,
      name: (u.name as string | null) ?? null,
      standing,
      score: leadScore({ uses: act.uses, lastSeen: act.lastSeen, checkoutOpen: Boolean(u.checkout_open), standing, now }),
      lastSeen: act.lastSeen,
      checkoutOpen: Boolean(u.checkout_open),
      uses: act.uses,
      top,
      draft: top ? interestEmail({ firstName: firstName((u.name as string | null) ?? null), feature: top.key, triedPro: top.upgrades > 0, offerLine }) : null,
      sentFor: [...(sent.get(String(u.id)) ?? [])],
      lastInterestAt: lastSent.get(String(u.id)) ?? null,
      optedOut: Boolean(u.opted_out),
    });
  }
  leads.sort((a, b) => b.score - a.score || (b.lastSeen ?? 0) - (a.lastSeen ?? 0));
  return {
    leads,
    totals: [...totals.values()].filter((t) => t.people > 0).sort((a, b) => b.secs - a.secs),
    approved,
    offerLine,
  };
}

// ---------------------------------------------------------------------------
// Interest emails

/** The live sale as a sentence for the interest emails, or null when there's none. */
async function liveOfferLine(): Promise<string | null> {
  const sale = await getSale().catch(() => null);
  if (!sale) return null;
  const plan = sale.plan !== "all" ? PAID_PLANS.find((p) => p.interval === sale.plan) : null;
  return saleEmailLine(sale, plan);
}

export async function markInterestSent(userId: string, feature: FeatureKey, now: Date = new Date()): Promise<void> {
  await pool.query(
    `INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, $2, now() + interval '365 days')
     ON CONFLICT (key) DO UPDATE SET count = EXCLUDED.count, expires_at = EXCLUDED.expires_at`,
    [`interest_sent:${userId}:${feature}`, Math.floor(now.getTime() / 1000)],
  );
}

export async function approvedRules(): Promise<Set<FeatureKey>> {
  const { rows } = await pool
    .query<{ key: string }>(`SELECT key FROM rate_limits WHERE key LIKE 'interest_rule:%' AND expires_at > now()`)
    .catch(() => ({ rows: [] as { key: string }[] }));
  return new Set(rows.map((r) => r.key.slice("interest_rule:".length)).filter(isFeatureKey));
}

export async function setRuleApproved(feature: FeatureKey, on: boolean): Promise<void> {
  if (on) {
    await pool.query(
      `INSERT INTO rate_limits (key, count, expires_at) VALUES ($1, 1, now() + interval '100 years') ON CONFLICT (key) DO NOTHING`,
      [`interest_rule:${feature}`],
    );
  } else {
    await pool.query(`DELETE FROM rate_limits WHERE key = $1`, [`interest_rule:${feature}`]);
  }
}

/**
 * The automatic emails, run once a day from the lifecycle cron. Sends only
 * for features whose email the founder approved on the admin page, to free
 * and trial-ended accounts the rule picks, one email per person a week at
 * most, never the same feature twice, through the same sender (daily cap,
 * unsubscribes) as the hand-sent ones.
 */
export async function runInterestEmails(now: Date = new Date()): Promise<{ sent: number; skipped: number }> {
  const interest = await loadInterest(now);
  const { leads, approved } = interest;
  if (approved.size === 0) return { sent: 0, skipped: 0 };
  let sent = 0;
  let skipped = 0;
  for (const lead of leads) {
    if (sent >= RULE_DAILY_CAP) break;
    if (isDisposableEmail(lead.email) || /@example\.|\.test$/i.test(lead.email)) continue;
    const feature = pickRuleEmail({
      uses: lead.uses,
      standing: lead.standing,
      optedOut: lead.optedOut,
      sentFor: new Set(lead.sentFor),
      lastSentAt: lead.lastInterestAt,
      approved,
      now,
    });
    if (!feature) continue;
    const draft = interestEmail({
      firstName: firstName(lead.name),
      feature,
      triedPro: (lead.uses.find((u) => u.key === feature)?.upgrades ?? 0) > 0,
      offerLine: interest.offerLine,
    });
    if (!draft) continue;
    const result = await sendOutreachEmail({ to: lead.email, subject: draft.subject, body: draft.body, kind: "user" });
    if (result.ok) {
      await markInterestSent(lead.userId, feature, now);
      sent++;
    } else {
      skipped++;
      console.warn(`[workly:interest] skipped ${lead.userId}: ${result.error}`);
      if (/daily limit|RESEND_API_KEY/.test(result.error)) break;
    }
  }
  return { sent, skipped };
}
