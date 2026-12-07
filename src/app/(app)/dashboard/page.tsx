import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { PLAN_INTENT_COOKIE, isPaidInterval } from "@/lib/payments/plan-intent";
import Link from "next/link";
import { ChevronRight, Crown } from "lucide-react";

import { EnterStudentModeButton } from "@/components/student/student-mode-buttons";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/lib/auth";
import { getCareerProfileByUserId } from "@/lib/db/career-profile";
import { listCareerGoalsByUserId } from "@/lib/db/career-goals";
import { listOpportunitiesByUserId } from "@/lib/db/opportunities";
import { listApplicationsByUserId } from "@/lib/db/applications";
import { getFullCareerProfile } from "@/lib/career/get-full-profile";
import { calculateProfileCompleteness } from "@/lib/career/completeness";
import { getActiveFullPathway } from "@/lib/pathway/get-full-pathway";
import { summarize } from "@/lib/applications/analytics";
import { matchesLocationPreference } from "@/lib/jobs/location-match";
import { listDiscoveredJobsByUserId, getLatestRun } from "@/lib/db/discovery";
import { bucketJobs } from "@/lib/discovery/run";
import { listHiddenRoleKeys } from "@/lib/discovery/hidden-roles";
import { isHiddenRole } from "@/lib/discovery/hidden-roles-core";
import { listDreamJobsByUserId } from "@/lib/db/dream-jobs";
import { getJobById } from "@/lib/db/jobs";
import { nextUpFor } from "@/lib/pathway/get-full-pathway";
import { listMoves, quietApplications } from "@/lib/guidance/next-move";
import { getSavedOutput } from "@/lib/saved-outputs";
import type { HiringManagerNote } from "@/lib/opportunities/outreach-core";
import { buildBriefing } from "@/lib/guidance/briefing";
import { PAID_PLANS } from "@/lib/pricing";
import { displayJobTitle } from "@/lib/format";
import { MIN_COVERAGE_FOR_SCORE } from "@/lib/scoring/coverage";
import { CommandCenter, StatusLine } from "@/components/dashboard/command-center";
import { SavedWorkPanel } from "@/components/dashboard/saved-work-panel";
import { loadSavedWork } from "@/lib/saved-work";
import { foundingOfferLine } from "@/lib/payments/founding";
import { Progress } from "@/components/ui/progress";
import { GraderImportCard } from "@/components/onboarding/grader-import-card";
import { FirstSteps } from "@/components/dashboard/first-steps";
import { MoreWorkly } from "@/components/dashboard/more-workly";
import { MorningList, MorningPreview } from "@/components/dashboard/morning-list";
import { morningPreview, readMorning } from "@/lib/morning/morning";

export const metadata: Metadata = { title: "Dashboard" };
// "Pick up where you left off" builds a profile and a Fit report in one
// server action (two AI parses and a screen) - allow it the time.
export const maxDuration = 180;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Checkouts started before the success URL moved to Settings still land
  // here; send them on so the purchase is confirmed.
  const params = await searchParams;
  if (params.success === "true" || typeof params.checkout_id === "string") {
    const id = typeof params.checkout_id === "string" ? params.checkout_id : null;
    redirect(id ? `/settings?checkout_id=${encodeURIComponent(id)}` : "/settings?restore=1");
  }

  const user = await getCurrentUser();

  // Picked a plan on the Pricing page before signing up: take them to it.
  const planIntent = (await cookies()).get(PLAN_INTENT_COOKIE)?.value;
  if (user && isPaidInterval(planIntent)) {
    redirect(`/upgrade?plan=${planIntent}`);
  }

  const [profile, goals, opportunities, pathway, applications, fullProfile] = user
    ? await Promise.all([
        getCareerProfileByUserId(user.id),
        listCareerGoalsByUserId(user.id),
        listOpportunitiesByUserId(user.id),
        getActiveFullPathway(user.id),
        listApplicationsByUserId(user.id),
        getFullCareerProfile(user.id),
      ])
    : [null, [], [], null, [], { profile: null, educations: [], experiences: [], projects: [], skills: [], achievements: [], certifications: [], documents: [], workValues: [] }];

  if (profile?.isStudent) {
    redirect("/student");
  }

  const hasProfile = fullProfile.skills.length > 0 || fullProfile.experiences.length > 0;

  const profileCompleteness = calculateProfileCompleteness(fullProfile, goals);

  const applicationSummary = summarize(applications);

  const [rawDiscovered, latestRun, hiddenRoles] = user
    ? await Promise.all([listDiscoveredJobsByUserId(user.id), getLatestRun(user.id), listHiddenRoleKeys(user.id)])
    : [[], null, new Set<string>()];

  const discovered = rawDiscovered.filter(job => {
    // Roles already applied to or turned down never come back as "best matches".
    if (isHiddenRole(job, hiddenRoles)) return false;
    // Mirrors the strict Part-Time / Gig & Musician (Freelance) filtering on
    // the Discover page, so the dashboard's counts and top find agree with
    // what actually shows up there instead of counting jobs the mode would
    // then hide.
    if (fullProfile.profile?.isPartTimeMode && job.employmentType === "FULL_TIME") {
      return false;
    }
    if (
      fullProfile.profile?.isFreelanceMode &&
      job.employmentType !== "CONTRACT" &&
      job.employmentType !== "FREELANCE"
    ) {
      return false;
    }
    return matchesLocationPreference(job.location, job.workMode, {
      homeLocation: fullProfile.profile?.location ?? null,
      preferredLocations: fullProfile.profile?.preferredLocations ?? [],
      openToRemote: fullProfile.profile?.openToRemote ?? true
    });
  });
  const discoveryBuckets = bucketJobs(discovered);

  // Not yet applied to: "worth applying to now" used to count jobs you'd
  // already applied for.
  const notApplied = opportunities.filter((o) => o.status !== "APPLIED");
  const topPriority = [...notApplied].sort((a, b) => b.priorityScore - a.priorityScore)[0] ?? null;

  const [dreamJobs, topPriorityJob] = user
    ? await Promise.all([
        listDreamJobsByUserId(user.id),
        topPriority ? getJobById(user.id, topPriority.jobId) : null,
      ])
    : [[], null];
  const bestDiscovered = discoveryBuckets.applyNow[0] ?? discoveryBuckets.strong[0] ?? null;
  // Quiet applications whose follow-up was already written with the note
  // to the hiring manager: Home sends them straight to it.
  const writtenFollowUps = new Set<string>();
  if (user?.isPro) {
    await Promise.all(
      quietApplications(applications)
        .filter((a) => a.opportunityId)
        .map(async (a) => {
          const note = await getSavedOutput<HiringManagerNote>(user.id, "note", a.opportunityId as string).catch(() => null);
          if (note?.data?.followUp?.trim()) writtenFollowUps.add(a.opportunityId as string);
        }),
    );
  }
  const moves = listMoves({
    hasProfile,
    discoveredCount: discoveryBuckets.total,
    topDiscovered: bestDiscovered
      ? {
          title: bestDiscovered.title,
          company: bestDiscovered.company,
          // Same rule as Discover: too little to go on means no number shown.
          fitScore:
            bestDiscovered.fitCoverage != null && bestDiscovered.fitCoverage < MIN_COVERAGE_FOR_SCORE
              ? null
              : bestDiscovered.fitScore,
        }
      : null,
    topOpportunity: topPriority
      ? { id: topPriority.id, title: topPriorityJob?.title ? displayJobTitle(topPriorityJob.title) : null, company: topPriorityJob?.company ?? null, status: topPriority.status }
      : null,
    trackedCount: opportunities.length,
    applications,
    hasDreamJob: dreamJobs.length > 0,
    hasPathway: pathway != null,
    pathwayNext: pathway ? nextUpFor(pathway)?.label ?? null : null,
    writtenFollowUps,
  });
  const briefing = buildBriefing({ moves, jobs: discovered, latestRun, applications });
  const isPro = user?.isPro ?? false;
  const planName = user?.proPlan === "trial" ? "1-day trial" : (PAID_PLANS.find((p) => p.interval === user?.proPlan)?.name ?? null);

  // What Work-ly has already written for them (during a trial, for free accounts).
  const [savedWork, savedOffer] = user
    ? await Promise.all([loadSavedWork(user.id), isPro ? Promise.resolve(null) : foundingOfferLine().catch(() => null)])
    : [null, null];
  const hasSavedWork = Boolean(savedWork && (savedWork.items.length > 0 || savedWork.counts.linkedin > 0));

  // Ready to apply: what the night wrote for a member, or for a free
  // account, the jobs it would have written for.
  const [morning, preview] = user
    ? await Promise.all([isPro ? readMorning(user.id) : Promise.resolve(null), isPro ? Promise.resolve([]) : morningPreview(user.id)])
    : [null, []];
  const opportunityStatuses = Object.fromEntries(opportunities.map((o) => [o.id, o.status]));
  const morningItems = (morning?.items ?? []).filter((i) => i.opportunityId in opportunityStatuses);
  const morningCounts = {
    ready: morningItems.length,
    waiting: morningItems.filter((i) => opportunityStatuses[i.opportunityId] !== "APPLIED").length,
  };

  const firstName = user?.name ? user.name.split(" ")[0] : null;
  const topMissing = profileCompleteness.missing[0] ?? null;
  const target = goals.find((g) => g.status === "ACTIVE") ?? goals[0] ?? null;
  const targetRole = target?.primaryTargetRole || target?.targetRole || target?.title || null;
  // Nothing tracked yet: show the three first steps instead of empty panels and zeros.
  const isNew = opportunities.length === 0 && applicationSummary.applications === 0;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em] text-foreground">
            {isNew ? "Welcome" : "Welcome back"}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          {!isNew && <StatusLine briefing={briefing} isPro={isPro} morning={morningCounts} />}
        </div>
        {isPro && (
          <Badge variant="secondary" className="w-fit gap-1">
            <Crown className="size-3" aria-hidden />
            Pro{planName ? ` · ${planName}` : ""}
          </Badge>
        )}
      </header>

      <GraderImportCard hasProfile={hasProfile} />

      {isPro && hasProfile && <MorningList morning={morning} statuses={opportunityStatuses} targetRole={targetRole} />}
      {!isPro && hasProfile && preview.length > 0 && <MorningPreview items={preview} offerLine={hasSavedWork ? null : savedOffer} />}

      {/* After a trial, the saved work is the first thing on Home; for Pro it sits below the day's moves. */}
      {!isPro && savedWork && hasSavedWork && (
        <SavedWorkPanel counts={savedWork.counts} items={savedWork.items} isPro={false} linkedin={savedWork.counts.linkedin > 0} offerLine={savedOffer} />
      )}

      {isNew ? (
        <FirstSteps firstName={firstName} hasProfile={hasProfile} isPro={isPro} />
      ) : (
      <CommandCenter
        briefing={briefing}
        isPro={isPro}
        matchCount={discoveryBuckets.applyNow.length + discoveryBuckets.strong.length}
        kpis={{ tracked: opportunities.length, applications: applicationSummary.applications, interviews: applicationSummary.interviews }}
      />
      )}

      {isPro && savedWork && hasSavedWork && (
        <SavedWorkPanel counts={savedWork.counts} items={savedWork.items} isPro linkedin={savedWork.counts.linkedin > 0} />
      )}

      {/* What Work-ly works from: the profile and the target role, in one line each. */}
      {!isNew && (
      <section className="grid gap-4 two-up:grid-cols-2">
        <Link
          href="/career-profile"
          className="group flex min-w-0 flex-col gap-3 overflow-hidden rounded-xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/30"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-base font-semibold text-foreground">Your profile</span>
            <span className="text-sm font-semibold tabular-nums text-foreground">{profileCompleteness.percentage}%</span>
          </div>
          <Progress value={profileCompleteness.percentage} label="Profile completeness" />
          <span className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span className="truncate">{topMissing ? `Next: ${topMissing.hint}` : "Complete. Matches use all of it."}</span>
            <ChevronRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        <Link
          href="/career-goals"
          className="group flex min-w-0 flex-col gap-3 overflow-hidden rounded-xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/30"
        >
          <span className="text-base font-semibold text-foreground">Your target</span>
          <span className="truncate text-lg font-medium text-foreground">{targetRole ?? "Not set yet"}</span>
          <span className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>{targetRole ? "Discover searches for this role." : "Set the role you want so matches aim for it."}</span>
            <ChevronRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
      </section>
      )}

      <MoreWorkly />

      <div className="flex justify-center">
        <EnterStudentModeButton variant="ghost" label="I'm a student: switch to student mode" />
      </div>
    </div>
  );
}

