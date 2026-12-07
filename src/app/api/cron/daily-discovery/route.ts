import { NextResponse } from "next/server";
import { ensureDefaultSources } from "@/lib/discovery/default-sources";
import { pool } from "@/lib/db/pool";
import { runDiscovery } from "@/lib/discovery/run";
import { newStrongMatches } from "@/lib/discovery/digest";
import { sendJobAlertEmail } from "@/lib/email";
import { spendFreeAi } from "@/lib/ai/allowance";

export const maxDuration = 300; 
export const dynamic = "force-dynamic";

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

  try {
    // Feature 1: The silent background scraper.
    // Constantly hunts for jobs for active users (up to 20 a run to stay within Vercel limits).
    // It silently drops matches into the database so the "Top Picks" feed is always fresh.
    //
    // Shares "lastAlertSentAt" with /api/cron/job-alerts (the existing,
    // Pro-only, high-priority-gated alert cron) rather than keeping its own
    // cooldown column. That's deliberate: this cron is the broader, lower
    // bar "wake everyone up" version, and without a shared cooldown the two
    // crons could both email the same person on the same day. A 3-day gate
    // here keeps it frequent enough to be a real retention hook without
    // being the second email of the day for someone job-alerts already
    // reached this week.
    const { rows } = await pool.query(`
      SELECT u.id, u.email, cg."primaryTargetRole",
             (u."isPro" = true AND (u."proUntil" IS NULL OR u."proUntil" > now()) AND COALESCE(u."proPlan", '') <> 'trial') AS "isPro"
      FROM users u
      JOIN career_goals cg ON cg."userId" = u.id
      WHERE cg.status = 'ACTIVE'
        AND cg."primaryTargetRole" IS NOT NULL
        AND (u."lastAlertSentAt" IS NULL OR u."lastAlertSentAt" < NOW() - INTERVAL '3 days')
      ORDER BY RANDOM()
      LIMIT 20
    `);

    let usersProcessed = 0;
    let totalNewJobs = 0;

    for (const row of rows) {
      const userId = row.id as string;
      const targetRole = row.primaryTargetRole as string;
      const email = row.email as string;

      try {
        let userNewJobs = 0;
        let userHighPriority = 0;
        // Every board Work-ly searches, and the company boards for their
        // country (lib/discovery/default-sources). This used to add only
        // Arbeitnow, Remotive and Jobicy: a German board and two remote ones.
        await ensureDefaultSources(userId);

        // One smart run per user. With no query, runDiscovery searches the
        // user's own target role first.
        // Free accounts rely on the instant, rule-based scoring engine (0 tokens, $0.00 cost)
        // in background crons so inactive users don't burn AI spend.
        // Active Pro users get background AI screening, capped at 2 to preserve tokens.
        const isProUser = Boolean(row.isPro);
        const aiAllowed = isProUser && (await spendFreeAi({ id: userId, isPro: true }));
        const result = await runDiscovery(userId, { limitPerSource: 10, aiScreenLimit: aiAllowed ? 2 : 0, timeBudgetMs: 40_000 });
        totalNewJobs += result.newJobs;
        userNewJobs += result.newJobs;
        userHighPriority += result.newHighPriority;

        if (userNewJobs > 0 && email) {
          const matches = await newStrongMatches(userId, result.startedAt).catch(() => []);
          await sendJobAlertEmail(email, targetRole, userNewJobs, userHighPriority, matches);
          // Same column job-alerts uses, so whichever cron reaches this user
          // first starts both crons' cooldowns - see the comment above.
          await pool.query(`UPDATE users SET "lastAlertSentAt" = NOW() WHERE id = $1`, [userId]);
        }

        usersProcessed++;
      } catch (err) {
        console.error(`[workly:cron] Failed daily discovery for user ${userId}:`, err);
      }
    }

    return NextResponse.json({ success: true, usersProcessed, totalNewJobs });
  } catch (error) {
    console.error("[workly:cron] Daily discovery cron failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
