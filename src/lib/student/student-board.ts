import "server-only";

import { getCareerProfileByUserId } from "@/lib/db/career-profile";
import { getPrimaryCareerGoal } from "@/lib/db/career-goals";
import { listDiscoveredJobsByUserId } from "@/lib/db/discovery";
import { listHiddenRoleKeys } from "@/lib/discovery/hidden-roles";
import { isHiddenRole } from "@/lib/discovery/hidden-roles-core";
import { postingUrl } from "@/lib/morning/morning-core";
import type { StudentListingView } from "@/components/student/student-listing";
import {
  closingDate,
  closingLabel,
  hoursLabel,
  graduateEligibility,
  graduationDate,
  graduationYear,
  hoursPerWeek,
  isGraduateRole,
  isInternship,
  isPartTimeJob,
  type Eligibility,
  type StudentListing,
} from "@/lib/student/student-core";
import type { CareerProfile, CareerGoal } from "@/lib/db/types";

/**
 * Everything student mode shows, straight from the jobs Work-ly has found
 * for this person. The old screens listed only jobs someone had already
 * tracked, so they stayed empty until a search auto-tracked a few (five
 * full AI analyses per press). Here every listing is shown as found, and
 * the full check runs when they ask for it on one.
 */

export interface BoardListing extends StudentListing {
  hours: { min: number; max: number } | null;
  closes: Date | null;
  eligibility: Eligibility;
}

export interface StudentBoard {
  profile: CareerProfile | null;
  goal: CareerGoal | null;
  gradYear: number | null;
  graduation: Date | null;
  partTime: BoardListing[];
  graduate: BoardListing[];
  internships: BoardListing[];
}

const FRESH_DAYS = 60;

export async function loadStudentBoard(userId: string, now: Date = new Date()): Promise<StudentBoard> {
  const [profile, goal, jobs, hidden] = await Promise.all([
    getCareerProfileByUserId(userId),
    getPrimaryCareerGoal(userId).catch(() => null),
    listDiscoveredJobsByUserId(userId),
    listHiddenRoleKeys(userId).catch(() => new Set<string>()),
  ]);
  const gradYear = graduationYear(profile?.expectedGraduation);
  const since = now.getTime() - FRESH_DAYS * 86_400_000;

  const listings: BoardListing[] = jobs
    .filter((j) => !j.isDismissed && !j.duplicateOfId && !isHiddenRole(j, hidden))
    .filter((j) => new Date(j.discoveredAt).getTime() >= since)
    .map((j) => ({
      id: j.id,
      title: j.title,
      company: j.company,
      location: j.location,
      description: j.description,
      employmentType: j.employmentType,
      seniority: j.seniority,
      requiredSkills: j.requiredSkills ?? [],
      fitScore: j.fitCoverage != null && j.fitCoverage < 0.4 ? null : j.fitScore,
      recommendation: j.recommendation,
      sourceUrl: j.sourceUrl,
      postedAt: j.postedAt,
      discoveredAt: j.discoveredAt,
      convertedOpportunityId: j.convertedOpportunityId,
      hours: hoursPerWeek(j.description),
      closes: closingDate(j.description, now),
      eligibility: graduateEligibility(j.description, gradYear),
    }));

  const byFit = (a: BoardListing, b: BoardListing) => (b.fitScore ?? -1) - (a.fitScore ?? -1);
  // Soonest closing first, because that's what a student misses. Postings
  // that don't say come after, best fit first. Closed ones are gone.
  const byClosing = (a: BoardListing, b: BoardListing) => {
    if (a.closes && b.closes) return a.closes.getTime() - b.closes.getTime();
    if (a.closes) return -1;
    if (b.closes) return 1;
    return byFit(a, b);
  };
  const open = (l: BoardListing) => !l.closes || l.closes.getTime() >= now.getTime() - 86_400_000;
  // A posting clearly for another graduation year is not one of theirs.
  const forThem = (l: BoardListing) => l.eligibility !== "no";

  return {
    profile,
    goal,
    gradYear,
    graduation: graduationDate(profile?.expectedGraduation),
    partTime: listings.filter(isPartTimeJob).sort(byFit),
    graduate: listings.filter((l) => isGraduateRole(l) && open(l) && forThem(l)).sort(byClosing),
    internships: listings.filter((l) => isInternship(l) && open(l)).sort(byClosing),
  };
}

/** What a listing card shows, worked out on the server. */
export function listingView(l: BoardListing, gradYear: number | null, now: Date = new Date(), withEligibility = false): StudentListingView {
  const closing = closingLabel(l.closes, now);
  return {
    id: l.id,
    title: l.title,
    company: l.company,
    location: l.location,
    fitScore: l.fitScore,
    url: postingUrl(l.sourceUrl),
    opportunityId: l.convertedOpportunityId,
    hours: hoursLabel(l.hours),
    closing: closing && !closing.closed ? { text: closing.text, urgent: closing.urgent } : null,
    eligibility:
      withEligibility && gradYear
        ? l.eligibility === "yes"
          ? { text: `Open to ${gradYear} graduates`, tone: "yes" }
          : { text: "Graduation year not stated", tone: "unclear" }
        : null,
  };
}

/** Closing within a week: what the home page warns about. */
export function closingThisWeek(listings: BoardListing[], now: Date = new Date()): number {
  const week = now.getTime() + 7 * 86_400_000;
  return listings.filter((l) => l.closes && l.closes.getTime() >= now.getTime() - 86_400_000 && l.closes.getTime() <= week).length;
}
