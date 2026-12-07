import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { LegalNote, LegalDisclaimer } from "@/components/student/legal-note";
import { FindJobsButton } from "@/components/student/find-jobs-button";
import { StudentListing } from "@/components/student/student-listing";
import { getCurrentUser } from "@/lib/auth";
import { limitsFor, rulesForCountry } from "@/lib/student/legal-limits";
import { listingView, loadStudentBoard } from "@/lib/student/student-board";

export const metadata: Metadata = { title: "Part-time jobs" };

/**
 * Part-time work a student can take alongside their course: every listing
 * Work-ly has found that reads as part-time, best fit first, with the hours
 * it states and the work-hour rules for where they study above the list.
 */
export default async function StudentPartTimePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const now = new Date();
  const board = await loadStudentBoard(user.id, now);
  const country = board.profile?.studentCountry ?? null;
  const rules = rulesForCountry(country);
  const limits = [...limitsFor(country, "off-campus"), ...limitsFor(country, "on-campus")];
  const jobs = board.partTime.map((l) => listingView(l, board.gradYear, now));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Part-time jobs"
        description={
          board.profile?.location
            ? `Work you can do alongside your course, near ${board.profile.location} or remote.`
            : "Work you can do alongside your course."
        }
      />

      <SectionTabs section="student" />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <section className="feature-panel flex flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-extrabold tracking-tight text-foreground">
                {jobs.length === 0 ? "Let's find you some shifts" : `${jobs.length} part-time job${jobs.length === 1 ? "" : "s"}`}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {jobs.length === 0
                  ? "Search the job boards for part-time work near you. Each job is scored against your profile."
                  : "Best fit first. See my fit runs the full check on one job; Not for me hides it."}
              </p>
            </div>
            <FindJobsButton kind="part-time" label={jobs.length === 0 ? "Find part-time jobs" : "Find more"} variant={jobs.length === 0 ? "chunky" : "chunkyOutline"} />
          </div>
          {jobs.length > 0 && (
            <ul className="flex flex-col divide-y divide-border">
              {jobs.map((job) => (
                <StudentListing key={job.id} job={job} />
              ))}
            </ul>
          )}
        </section>

        <aside className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-foreground">How many hours you can work</h2>
          {!country ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              The rules depend on the country you study in, so Work-ly shows none until it knows it.{" "}
              <Link href="/student#details" className="font-medium text-primary underline underline-offset-4">
                Add where you study
              </Link>
            </p>
          ) : limits.length === 0 ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Work-ly doesn&apos;t have sourced rules for {rules?.label ?? "your country"} yet, so it won&apos;t guess. Your university&apos;s
              international or careers office can tell you.
            </p>
          ) : (
            <>
              {limits.map((limit) => (
                <LegalNote key={limit.headline} limit={limit} />
              ))}
              <LegalDisclaimer />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
