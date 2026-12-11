import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin-auth";
import { recordActivity } from "@/lib/activity/activity";
import { batchIsEmpty, cleanBatch } from "@/lib/activity/activity-core";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Where the activity tracker reports (components/activity/activity-tracker):
 * which features a signed-in person used, for how long, and the Pro
 * buttons they clicked. Sent with sendBeacon, so it answers 204 and never
 * an error a page would notice.
 */
export async function POST(req: Request) {
  const done = new NextResponse(null, { status: 204 });
  try {
    const user = await getCurrentUser();
    // The founder's own clicking around would fill the lead list with himself.
    if (!user || isAdminEmail(user.email)) return done;
    const text = (await req.text()).slice(0, 4000);
    const batch = cleanBatch(JSON.parse(text || "{}"));
    if (batchIsEmpty(batch)) return done;
    // A flush every 30 seconds is 120 an hour; anything far beyond is not a person.
    if (!(await checkRateLimit(`act_rl:${user.id}`, 240, 60 * 60))) return done;
    await recordActivity(user.id, batch);
  } catch (e) {
    console.warn("[workly:activity] not recorded:", e instanceof Error ? e.message : e);
  }
  return done;
}
