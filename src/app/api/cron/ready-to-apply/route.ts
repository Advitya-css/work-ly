import { NextResponse } from "next/server";

import { pool } from "@/lib/db/pool";
import { prepareMorning } from "@/lib/morning/morning";
import { MORNING_LOOKBACK_DAYS, MORNING_MIN_FIT, morningEmailSubject } from "@/lib/morning/morning-core";
import { sendMorningEmail } from "@/lib/email";
import { unsubscribePath } from "@/lib/lifecycle";
import { WRITE_WINDOW, inLocalWindow, utcOffsetForPlace } from "@/lib/morning/time-zones";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * READY TO APPLY, EVERY MORNING.
 *
 * Runs after the nightly Pro check (cron/pro-briefing) has found and read
 * the night's listings. For each paying member with a listing that came
 * out as an "apply", it runs the full check and writes the resume, cover
 * letter and hiring-manager note, so Home opens on applications ready to
 * send. See lib/morning.
 *
 * Trial members are included, unlike the nightly check: waking up to
 * three applications already written is the clearest case for Pro there
 * is, and if the trial has ended by then the work waits for them, locked,
 * in their saved work.
 *
 * Only members with something worth writing for are picked, a few at a
 * time inside one 5-minute function. While Pro is small that covers
 * everyone each night; past about ten members with matches, run it more
 * often - a member whose listings were written for is not picked again,
 * because those listings are no longer unconverted.
 */

const USERS_PER_RUN = 12;
const CONCURRENCY = 3;
const BUDGET_MS = 280_000;
const PER_USER_MS = 80_000;

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  let members = 0;
  let written = 0;
  let skipped = 0;
  let emailed = 0;

  try {
    const { rows } = await pool.query(
      `SELECT DISTINCT u.id, u.email, u.name,
              EXISTS (SELECT 1 FROM rate_limits r WHERE r.key = 'email_optout:' || u.id) AS "optedOut",
              (SELECT cp.location FROM career_profiles cp WHERE cp."userId" = u.id LIMIT 1) AS location
         FROM users u
         JOIN discovered_jobs d ON d."userId" = u.id
        WHERE u."isPro" = true
          AND (u."proUntil" IS NULL OR u."proUntil" > now())
          AND d."discoveredAt" >= now() - make_interval(days => $1)
          AND d."duplicateOfId" IS NULL
          AND d."isDismissed" = false
          AND d."convertedOpportunityId" IS NULL
          AND d.recommendation IN ('APPLY_NOW', 'APPLY')
          AND d."fitScore" >= $2`,
      [MORNING_LOOKBACK_DAYS, MORNING_MIN_FIT],
    );
    // Written in each person's own small hours, so it's waiting when they
    // wake (lib/morning/time-zones). ?all=1 skips that, for running by hand.
    const everyone = new URL(req.url).searchParams.get("all") === "1";
    const candidates = (rows as { id: string; email: string | null; name: string | null; optedOut: boolean; location: string | null }[])
      .filter((r) => everyone || inLocalWindow(utcOffsetForPlace(r.location), WRITE_WINDOW.from, WRITE_WINDOW.to))
      .slice(0, USERS_PER_RUN);
    const userIds = candidates.map((r) => r.id);

    for (let i = 0; i < userIds.length; i += CONCURRENCY) {
      // Leave room for the last batch to finish inside the function limit.
      if (Date.now() - started > BUDGET_MS - PER_USER_MS) break;
      await Promise.all(
        userIds.slice(i, i + CONCURRENCY).map(async (userId) => {
          try {
            const result = await prepareMorning(userId, { budgetMs: PER_USER_MS - 20_000 });
            written += result.written;
            // One email a night at most, only when something new was
            // written, and never to someone who unsubscribed.
            const member = candidates.find((m) => m.id === userId);
            if (result.items.length > 0 && member?.email && !member.optedOut) {
              const sent = await sendMorningEmail(member.email, {
                firstName: member.name?.trim().split(/\s+/)[0] ?? null,
                subject: morningEmailSubject(result.items),
                items: result.items,
                unsubscribePath: unsubscribePath(userId),
              }).catch(() => false);
              if (sent) emailed++;
            }
            skipped += result.skipped;
            members++;
          } catch (error) {
            console.error(`[workly:morning] failed for ${userId}:`, error);
          }
        }),
      );
    }

    return NextResponse.json({ success: true, due: userIds.length, members, written, skipped, emailed });
  } catch (error) {
    console.error("[workly:morning] cron failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
