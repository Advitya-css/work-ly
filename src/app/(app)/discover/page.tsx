import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Bookmark } from "lucide-react";

import { PageHeader } from "@/components/shared/page-header";
import { RobotTip } from "@/components/tour/robot-tip";
import { SectionTabs } from "@/components/shared/section-tabs";
import { IconDiscover } from "@/components/icons";
import { DiscoveryBoard, DiscoverySourcesCard } from "@/components/discovery/discovery-board";
import { getCurrentUser } from "@/lib/auth";
import { getFullCareerProfile } from "@/lib/career/get-full-profile";
import { getPrimaryCareerGoal } from "@/lib/db/career-goals";
import { matchesLocationPreference } from "@/lib/jobs/location-match";
import { listDiscoveredJobsByUserId, listSourcesByUserId, getLatestRun } from "@/lib/db/discovery";
import { listHiddenRoleKeys } from "@/lib/discovery/hidden-roles";
import { isHiddenRole } from "@/lib/discovery/hidden-roles-core";
import { fromOldField, isCareerChange } from "@/lib/discovery/pivot-core";
import { TargetRoleCard } from "@/components/discovery/target-role-card";
import { profileSearchText } from "@/lib/discovery/profile-text";
import { isStale } from "@/lib/discovery/sort";
import { buildMarketRadar } from "@/lib/discovery/market-radar";
import { MarketRadarCard } from "@/components/discovery/market-radar-card";
import { PersonalizeMatches } from "@/components/discovery/personalize-matches";
import { unscreenedTopCount } from "@/lib/discovery/deep-screen";
import { SOURCE_KIND_LABEL, SOURCE_STATUS_LABEL, sourceErrorHint } from "@/lib/discovery/labels";
import { embeddingProvider, profileEmbeddingText } from "@/lib/search/embeddings";
import { deriveCandidateSeniority, estimateYearsExperience } from "@/lib/scoring/shared";
import { isPlaceCovered } from "@/lib/places";
import type { SearchContext } from "@/lib/search/engine";

export const metadata: Metadata = { title: "Discover" };
// Discovery runs (a server action on this page) fetch every source and then
// run the grounded AI screen on the best candidates - give them room.
// Several AI calls in a row (parse, then screen) can pass 60s when the model is busy.
export const maxDuration = 180;

export default async function DiscoverPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, careerGoal, rawJobs, sources, latestRun, hiddenRoles] = await Promise.all([
    getFullCareerProfile(user.id),
    getPrimaryCareerGoal(user.id),
    listDiscoveredJobsByUserId(user.id),
    listSourcesByUserId(user.id),
    getLatestRun(user.id),
    listHiddenRoleKeys(user.id),
  ]);

  const targetRole = careerGoal?.primaryTargetRole || careerGoal?.targetRole || null;
  const pastTitles = [profile.profile?.currentRole, ...profile.experiences.slice(0, 3).map((e) => e.title)];
  const changingCareer = isCareerChange(targetRole, pastTitles);
  const targets = [targetRole, ...(careerGoal?.secondaryTargetRoles ?? [])];
  let oldFieldHidden = 0;

  const jobs = rawJobs.filter(job => {
    // Roles they've applied to or turned down, from any board.
    if (isHiddenRole(job, hiddenRoles)) return false;
    // Changing careers: listings from the field they're leaving, including
    // ones found before they changed their target role. One they've already
    // opened stays, so nothing they're working on disappears.
    if (changingCareer && !job.convertedOpportunityId && fromOldField(job.title, targets, pastTitles)) {
      oldFieldHidden++;
      return false;
    }
    // Old listings are almost always filled or zombie reposts. They stay in
    // the database (and come back if a source re-lists them with a fresh
    // date) but are not shown as opportunities.
    if (isStale(job)) return false;
    // Strict part-time filtering
    if (profile.profile?.isPartTimeMode && job.employmentType === "FULL_TIME") {
      return false;
    }
    // Strict Gig & Musician (Freelance) Mode filtering: this mode means
    // real freelance/contract and gig-economy work, not an ordinary
    // full-time role, so anything the classifier didn't actually read as
    // CONTRACT or FREELANCE is left out rather than shown as if it matched.
    if (
      profile.profile?.isFreelanceMode &&
      job.employmentType !== "CONTRACT" &&
      job.employmentType !== "FREELANCE"
    ) {
      return false;
    }
    return matchesLocationPreference(job.location, job.workMode, {
    homeLocation: profile.profile?.location ?? null,
    preferredLocations: profile.profile?.preferredLocations ?? [],
    openToRemote: profile.profile?.openToRemote ?? true
    });
  });

  const profileText = profileSearchText(profile);
  const candidateYears = estimateYearsExperience(profile);

  // The profile vector is the one embedding computed per request. It's the
  // local provider - pure arithmetic over a few hundred tokens, no network,
  // sub-millisecond - and it's a single vector, not one per listing. Job
  // embeddings were all computed during the discovery run and read straight
  // from the database.
  const profileEmbedding = await embeddingProvider.embed(
    profileEmbeddingText({
      headline: profile.profile?.headline ?? null,
      summary: profile.profile?.summary ?? null,
      currentRole: profile.profile?.currentRole ?? null,
      skills: profile.skills.map((skill) => skill.name),
      experienceTitles: profile.experiences.map((experience) => experience.title),
      projectNames: profile.projects.map((project) => project.name),
    }),
  );

  const context: SearchContext = {
    profileText,
    profileEmbedding,
    profileSkills: profile.skills.filter((s) => !s.isTransferable).map((s) => s.name),
    candidateSeniority: deriveCandidateSeniority(candidateYears, careerGoal),
    careerGoal,
    profileLocation: profile.profile?.location ?? null,
    availability: profile.profile?.availability ?? null,
    profileValues: profile.workValues.map((v) => ({ value: v.value, confidence: v.confidence })),
  };

  const evidenceText = [
    ...profile.experiences.map((e) => `${e.title} ${e.description ?? ""}`),
    ...profile.projects.map((p) => `${p.name} ${p.description ?? ""}`),
    ...profile.achievements.map((a) => `${a.title} ${a.description ?? ""}`),
  ].join("\n");
  const radar = buildMarketRadar({
    jobs: rawJobs,
    skills: profile.skills,
    targetRole,
    otherRoles: careerGoal?.secondaryTargetRoles ?? [],
    evidenceText,
  });

  const pendingScreens = await unscreenedTopCount(user.id, user.isPro ? 15 : 8);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Discover"
        description="Jobs from across the web, each scored against your profile."
      />

      <SectionTabs section="jobs" />

      {profile.profile?.location && !isPlaceCovered(profile.profile.location).covered && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
          Sorry, we don&apos;t cover <span className="font-medium">{profile.profile.location}</span> for local job discovery yet — coming soon. You can still browse remote matches or{" "}
          <Link href="/analyze-job" className="font-medium text-primary underline underline-offset-2">
            paste any job posting
          </Link>{" "}
          directly.
        </div>
      )}

      <RobotTip id="discover" title="Jobs I found for you">
        Each one is scored against your profile, best fits first. &ldquo;Analyze &amp; track&rdquo; opens the full answer
        for that job; &ldquo;Not for me&rdquo; hides it. Change the role I search for any time, just below.
      </RobotTip>

      <div className="-mt-1 flex flex-col gap-1.5">
        {!profile.profile?.isStudent && <TargetRoleCard targetRole={targetRole} changingCareer={changingCareer} />}
        {oldFieldHidden > 0 && (
          <p className="pl-6 text-xs text-muted-foreground">
            {oldFieldHidden === 1 ? "1 job" : `${oldFieldHidden} jobs`} from your old field, found before you changed roles, {oldFieldHidden === 1 ? "is" : "are"} hidden.
          </p>
        )}
        <PersonalizeMatches key={latestRun?.id ?? "none"} pending={pendingScreens} runKey={latestRun?.id ?? "none"} />
      </div>

      <DiscoveryBoard jobs={jobs} context={context} />

      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Bookmark className="size-4 shrink-0" />
        <span>
          Found a job on LinkedIn or Naukri?{" "}
          <Link href="/analyze-job" className="font-medium text-primary underline-offset-4 hover:underline">
            Add the Save to Work-ly button
          </Link>{" "}
          and analyze it in one click.
        </span>
      </p>

      <MarketRadarCard radar={radar} targetRole={targetRole} />

      <DiscoverySourcesCard
        sources={sources.map((source) => ({
          id: source.id,
          name: source.name,
          kind: SOURCE_KIND_LABEL[source.kind],
          status: SOURCE_STATUS_LABEL[source.status],
          legalBasis: source.legalBasis,
          lastRunFoundCount: source.lastRunFoundCount,
          errorHint: source.status === "ERROR" || source.status === "NEEDS_CREDENTIALS" ? sourceErrorHint(source.errorMessage) : null,
        }))}
      />
    </div>
  );
}
