"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth";
import { getCareerProfileByUserId } from "@/lib/db/career-profile";
import { getPrimaryCareerGoal } from "@/lib/db/career-goals";
import { runDiscoveryAction } from "@/lib/discovery/actions";

export type StudentSearch = "part-time" | "graduate";

/**
 * One search for student mode, through the same discovery every other part
 * of Work-ly uses (scoring, de-duplication, the daily limits). It no longer
 * tracks the results itself: student mode lists what was found, and the
 * full check runs on the one a student picks, so a search costs one run
 * instead of five full analyses.
 */
export async function findStudentJobsAction(kind: StudentSearch): Promise<{ found?: number; rawFound?: number; error?: string; upgradeRequired?: boolean }> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const [profile, goal] = await Promise.all([getCareerProfileByUserId(user.id), getPrimaryCareerGoal(user.id).catch(() => null)]);
  const role = goal?.primaryTargetRole?.trim() || goal?.targetRole?.trim() || null;
  const subject = profile?.major?.trim() || null;
  const query =
    kind === "part-time"
      ? "part time"
      : role
        ? `graduate ${role.replace(/^(graduate|junior|entry[\s-]level)\s+/i, "")}`
        : subject
          ? `graduate ${subject}`
          : "graduate scheme";
  const result = await runDiscoveryAction(query);
  revalidatePath("/student");
  revalidatePath("/student/jobs");
  revalidatePath("/student/new-grad");
  revalidatePath("/student/plan");
  return { found: result.found, rawFound: result.rawFound, error: result.error, upgradeRequired: result.upgradeRequired };
}
