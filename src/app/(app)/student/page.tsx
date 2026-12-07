import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Briefcase, CalendarClock, type LucideIcon } from "lucide-react";

import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { StudentSetupForm } from "@/components/student/student-setup-form";
import { StudentDiscountCard } from "@/components/student/student-discount-card";
import { AddUniversityFeedForm } from "@/components/student/add-university-feed-form";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { IconDream, IconPathway } from "@/components/icons";
import { getCurrentUser } from "@/lib/auth";
import { listSupportedStudentCountries } from "@/lib/student/country-rules-db";
import { closingThisWeek, loadStudentBoard } from "@/lib/student/student-board";
import { isStudentVerified, studentDiscountConfig } from "@/lib/student/discount";
import { isUniversityEmail, monthsUntil, studentGreeting } from "@/lib/student/student-core";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Student home" };

/**
 * Student home: the three things Work-ly does for someone at university.
 * Part-time work now, a graduate job when they finish, and a plan that
 * gets them from one to the other.
 */
export default async function StudentHomePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const now = new Date();
  const [board, countries, verified] = await Promise.all([
    loadStudentBoard(user.id, now),
    listSupportedStudentCountries(),
    isStudentVerified(user.id),
  ]);
  const { profile } = board;
  const isPro = Boolean(user.isPro);
  const discount = studentDiscountConfig();

  const setUp = Boolean(profile?.university && profile?.studentCountry && profile?.expectedGraduation);
  const soon = closingThisWeek(board.graduate, now);
  const role = board.goal?.primaryTargetRole ?? board.goal?.targetRole ?? null;
  const months = board.graduation ? monthsUntil(board.graduation, now) : null;
  const studentLine = [profile?.major, profile?.university, profile?.expectedGraduation ? `graduating ${profile.expectedGraduation}` : null]
    .filter(Boolean)
    .join(" · ");
  const bestPartTime = board.partTime[0];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Student home" description={studentLine || "Part-time work now, a graduate job when you finish."} />

      <SectionTabs section="student" />

      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Image src="/workly-bot-face.png" alt="" width={24} height={24} className="size-6 shrink-0 object-contain" />
        <span>{studentGreeting({ setUp, partTime: board.partTime.length, graduate: board.graduate.length, closingSoon: soon })}</span>
      </p>

      {!setUp && (
        <Card id="details">
          <CardHeader>
            <CardTitle>Start here</CardTitle>
            <CardDescription>
              Where you study decides the work-hour rules Work-ly shows. When you graduate decides which graduate roles are open to you.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <StudentSetupForm profile={profile} countries={countries} />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 two-up:grid-cols-3">
        <Track
          href="/student/jobs"
          icon={Briefcase}
          title="Part-time jobs"
          big={board.partTime.length > 0 ? String(board.partTime.length) : null}
          line={
            bestPartTime
              ? `Best fit: ${bestPartTime.title}${bestPartTime.company ? ` at ${bestPartTime.company}` : ""}`
              : "Shifts that fit around lectures, with the hours you're allowed to work."
          }
          cta={board.partTime.length > 0 ? "See them" : "Find part-time jobs"}
        />
        <Track
          href="/student/new-grad"
          icon={IconDream}
          title="Graduate roles"
          big={board.graduate.length > 0 ? String(board.graduate.length) : null}
          line={
            board.graduate.length > 0
              ? board.gradYear
                ? `Open to ${board.gradYear} graduates, closing soonest first.`
                : "Closing soonest first."
              : "Most graduate schemes close by January. Find yours before they do."
          }
          alert={soon > 0 ? `${soon} close${soon === 1 ? "s" : ""} this week` : null}
          cta={board.graduate.length > 0 ? "See them" : "Find graduate roles"}
        />
        <Track
          href="/student/plan"
          icon={IconPathway}
          title="Ready by graduation"
          big={months != null && months > 0 ? `${months} mo` : null}
          line={
            role
              ? `Your plan to become a ${role}, term by term.`
              : "Pick the job you want and see what employers ask for, and what to do each term."
          }
          cta={role ? "Open my plan" : "Build my plan"}
        />
      </div>

      {discount && <StudentDiscountCard percentOff={discount.percentOff} verified={verified} isPro={isPro} suggestedEmail={isUniversityEmail(user.email) ? user.email : null} />}

      {setUp && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card id="details">
            <CardHeader>
              <CardTitle>Your details</CardTitle>
              <CardDescription>Where you study and when you graduate. Change them here.</CardDescription>
            </CardHeader>
            <CardContent>
              <StudentSetupForm profile={profile} countries={countries} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Your university&apos;s job feed</CardTitle>
              <CardDescription>
                Many universities publish their student and on-campus vacancies as a feed. Add yours and its jobs show up in Part-time jobs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AddUniversityFeedForm />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function Track({
  href,
  icon: Icon,
  title,
  big,
  line,
  alert,
  cta,
}: {
  href: string;
  icon: LucideIcon | ((props: { className?: string }) => React.ReactNode);
  title: string;
  big: string | null;
  line: string;
  alert?: string | null;
  cta: string;
}) {
  return (
    <Link
      href={href}
      className="feature-panel group flex flex-col gap-3 p-5 transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="size-5 text-primary" />
        {title}
      </span>
      {big && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-display text-3xl font-extrabold tabular-nums text-foreground">{big}</span>
          {alert && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">
              <CalendarClock className="size-3" aria-hidden />
              {alert}
            </span>
          )}
        </span>
      )}
      <span className={cn("text-sm leading-relaxed text-muted-foreground", !big && "min-h-[2.5rem]")}>{line}</span>
      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-primary">
        {cta}
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  );
}
