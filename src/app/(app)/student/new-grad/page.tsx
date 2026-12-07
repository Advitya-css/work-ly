import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { FindJobsButton } from "@/components/student/find-jobs-button";
import { StudentListing } from "@/components/student/student-listing";
import { getCurrentUser } from "@/lib/auth";
import { listingView, loadStudentBoard } from "@/lib/student/student-board";

export const metadata: Metadata = { title: "Graduate roles" };

/**
 * Graduate jobs, schemes and internships, soonest closing date first,
 * because the deadline is what students miss: most schemes close months
 * before graduation. Postings clearly for another graduation year are left
 * out; ones that don't say are marked as such.
 */
export default async function GraduateRolesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const now = new Date();
  const board = await loadStudentBoard(user.id, now);
  const role = board.goal?.primaryTargetRole ?? board.goal?.targetRole ?? null;
  const graduate = board.graduate.map((l) => listingView(l, board.gradYear, now, true));
  const internships = board.internships.map((l) => listingView(l, board.gradYear, now));
  const nothing = graduate.length + internships.length === 0;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Graduate roles"
        description={
          board.gradYear
            ? `${role ? `${role} roles` : "Jobs"} and schemes for ${board.gradYear} graduates, closing soonest first.`
            : "Graduate jobs and schemes, closing soonest first."
        }
      />

      <SectionTabs section="student" />

      {!board.gradYear && (
        <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
          Add when you graduate and Work-ly will mark which roles are open to your year and hide the ones that aren&apos;t.{" "}
          <Link href="/student#details" className="font-medium text-primary underline underline-offset-4">
            Add your graduation date
          </Link>
        </p>
      )}

      <section className="feature-panel flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-extrabold tracking-tight text-foreground">Graduate jobs &amp; schemes</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              {nothing
                ? `Search the job boards for graduate ${role ? `${role} roles` : "roles"}. Many schemes close by December or January, so it pays to look early.`
                : "Closing soonest first. Postings that don't give a date come after, best fit first."}
            </p>
            {!role && (
              <p className="mt-2 text-sm text-muted-foreground">
                <Link href="/student/plan" className="font-medium text-primary underline underline-offset-4">
                  Tell Work-ly the role you want
                </Link>{" "}
                to search for it rather than every graduate scheme.
              </p>
            )}
          </div>
          <FindJobsButton kind="graduate" label={nothing ? "Find graduate roles" : "Find more"} variant={nothing ? "chunky" : "chunkyOutline"} />
        </div>
        {graduate.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border">
            {graduate.map((job) => (
              <StudentListing key={job.id} job={job} />
            ))}
          </ul>
        ) : (
          !nothing && <p className="text-sm text-muted-foreground">No graduate jobs yet, only internships. Try Find more.</p>
        )}
      </section>

      {internships.length > 0 && (
        <section className="feature-panel flex flex-col gap-5 p-5 sm:p-6">
          <div>
            <h2 className="font-display text-xl font-extrabold tracking-tight text-foreground">Internships &amp; placements</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              A summer internship is often the easiest way into an employer&apos;s graduate scheme.
            </p>
          </div>
          <ul className="flex flex-col divide-y divide-border">
            {internships.map((job) => (
              <StudentListing key={job.id} job={job} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
