import { NextResponse } from "next/server";

import { runLifecycleEmails } from "@/lib/lifecycle";
import { runInterestEmails } from "@/lib/activity/activity";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Daily follow-up emails: day 0/2/5 and unpaid checkouts (lib/lifecycle-core.ts),
 * then the interest emails switched on from the admin page (lib/activity).
 */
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
    const result = await runLifecycleEmails();
    // Its own catch: a problem here never undoes the follow-ups already sent.
    const interest = await runInterestEmails().catch((e) => {
      console.error("[workly:interest] run failed:", e);
      return null;
    });
    return NextResponse.json({ success: true, ...result, interest });
  } catch (error) {
    console.error("[workly:lifecycle] cron failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
