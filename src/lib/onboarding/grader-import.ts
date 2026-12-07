"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth";
import { buildProfileFromResumeText } from "@/lib/career/parse-document";
import { getFullCareerProfile } from "@/lib/career/get-full-profile";
import { analyzeSubmittedJob, submitAndParseJob } from "@/lib/jobs/analyze-job";
import { markUserOnboarded } from "@/lib/db/users";
import { createCareerGoal, getPrimaryCareerGoal } from "@/lib/db/career-goals";
import { getJobById } from "@/lib/db/jobs";
import { checkRateLimit } from "@/lib/rate-limit";
import { FREE_AI_LIMIT_MESSAGE, spendFreeAi } from "@/lib/ai/allowance";
import { safeMessage } from "@/lib/errors";
import { stripPromptInjectionMarkers } from "@/lib/ai/prompt-injection-guard";

/**
 * FROM THE FREE GRADER INTO AN ACCOUNT.
 *
 * Someone who just checked their resume against a job on /free-grader and
 * then signs up shouldn't have to paste both again. The grader keeps the
 * two texts in their browser; this turns them into a career profile (only
 * when the account has none yet - an existing profile is never duplicated
 * or overwritten) and a tracked job with the full Fit report, and returns
 * where to send them.
 */
export async function importFromGraderAction(input: {
  resumeText: string;
  jobText: string;
}): Promise<{ opportunityId?: string; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in first." };

  const resumeText = stripPromptInjectionMarkers(String(input.resumeText ?? "").slice(0, 20_000)).trim();
  const jobText = stripPromptInjectionMarkers(String(input.jobText ?? "").slice(0, 20_000)).trim();
  if (resumeText.length < 200 || jobText.length < 120) {
    return { error: "That saved resume or job is too short to use. Add your resume another way instead." };
  }

  // Same cap as uploading a resume: each import is a full AI parse.
  if (!(await checkRateLimit(`resume_parse_${user.id}`, 10, 600))) {
    return { error: "Too many attempts recently. Please try again in a few minutes." };
  }

  try {
    const existing = await getFullCareerProfile(user.id);
    const hasProfile = existing.experiences.length > 0 || existing.skills.length > 0;
    if (!(await spendFreeAi(user))) return { error: FREE_AI_LIMIT_MESSAGE };

    // Reading the resume and reading the job don't depend on each other,
    // so they run at the same time; only the screen needs both. This used
    // to be three model calls one after another, a minute of waiting
    // between signing up and seeing the first report.
    const [, submitted] = await Promise.all([
      hasProfile ? Promise.resolve(null) : buildProfileFromResumeText(user.id, resumeText),
      submitAndParseJob(user.id, { inputMethod: "PASTED_TEXT", text: jobText }),
    ]);
    if ("error" in submitted) return { error: submitted.error };
    await markUserOnboarded(user.id);
    const result = await analyzeSubmittedJob(user.id, submitted.jobId);
    if ("error" in result) return { error: result.error };

    // The role they just checked is the best guess at the role they want.
    // Without a target role the nightly search (and so the morning list)
    // never runs for them. Only when they have no goal yet, and marked as a
    // guess, so My career shows it as something to confirm or change.
    try {
      if (!(await getPrimaryCareerGoal(user.id))) {
        const job = await getJobById(user.id, submitted.jobId);
        const role = job?.title?.replace(/\s+/g, " ").trim().slice(0, 100);
        if (role && role.length >= 2) {
          await createCareerGoal(user.id, { title: `Move into ${role}`, targetRole: role, primaryTargetRole: role, isUncertain: true });
        }
      }
    } catch (error) {
      console.warn("[workly:onboarding] couldn't set a target role from the check:", error instanceof Error ? error.message : error);
    }

    revalidatePath("/opportunities");
    revalidatePath("/dashboard");
    return { opportunityId: result.opportunityId };
  } catch (error) {
    return { error: safeMessage(error, "importFromGraderAction", "We couldn't use that resume. Please add it below instead.") };
  }
}
