import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, Lock } from "lucide-react";

import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { Button } from "@/components/ui/button";
import { UpgradeModal } from "@/components/paywall/upgrade-modal";
import { FindJobsButton } from "@/components/student/find-jobs-button";
import { StudentRoleForm } from "@/components/student/student-role-form";
import { getCurrentUser } from "@/lib/auth";
import { titleMatchesRole } from "@/lib/discovery/sources/keyless-boards";
import { monthsUntil, termPlan, topAsks } from "@/lib/student/student-core";
import { loadStudentBoard } from "@/lib/student/student-board";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ready by graduation" };

/**
 * From where they are now to a job offer by graduation: what real postings
 * for the role they want ask for, which of that they already show, and a
 * plan term by term. The asks are free; the full plan is Pro.
 */
export default async function ReadyByGraduationPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const now = new Date();
  const board = await loadStudentBoard(user.id, now);
  const role = board.goal?.primaryTargetRole ?? board.goal?.targetRole ?? null;
  const isPro = Boolean(user.isPro);

  const pool = [...board.graduate, ...board.internships];
  const matching = role ? pool.filter((l) => titleMatchesRole(l.title, role.replace(/^(graduate|junior|entry[\s-]level|trainee)\s+/i, ""))) : [];
  const basis = matching.length >= 3 ? matching : pool;
  const asks = topAsks(basis, board.profile?.skills ?? [], 8);
  const missing = asks.filter((a) => !a.have).map((a) => a.skill);
  const steps = role && board.graduation ? termPlan({ role, graduation: board.graduation, missing, country: board.profile?.studentCountry ?? null, now }) : [];
  const months = board.graduation ? monthsUntil(board.graduation, now) : null;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Ready by graduation"
        description="What employers ask for in the job you want, what you already have, and what to do each term so you graduate with an offer."
      />

      <SectionTabs section="student" />

      <section className="feature-panel flex flex-col gap-4 p-5 sm:p-6">
        <StudentRoleForm role={role} />
        {months != null && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Image src="/workly-bot-face.png" alt="" width={24} height={24} className="size-6 shrink-0 object-contain" />
            {months > 0
              ? `${months} month${months === 1 ? "" : "s"} until you graduate. ${months > 9 ? "Plenty of time if you start now." : "Graduate schemes are open now, so start with those."}`
              : "You've graduated. Entry-level roles are where to look now."}
          </p>
        )}
        {!board.graduation && (
          <p className="text-sm text-muted-foreground">
            <Link href="/student#details" className="font-medium text-primary underline underline-offset-4">
              Add when you graduate
            </Link>{" "}
            and Work-ly will time the plan to it.
          </p>
        )}
      </section>

      {role && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
          <section className="feature-panel flex flex-col gap-4 p-5 sm:p-6">
            <div>
              <h2 className="font-display text-lg font-extrabold tracking-tight text-foreground">What {role} postings ask for</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {basis.length > 0
                  ? `From ${basis.length} graduate posting${basis.length === 1 ? "" : "s"} Work-ly found${matching.length >= 3 ? ` for ${role}` : ""}.`
                  : "Work-ly needs a few real postings to read first."}
              </p>
            </div>
            {asks.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {asks.map((a) => (
                  <li key={a.skill} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-2">
                      <span
                        className={cn(
                          "grid size-5 place-items-center rounded-full",
                          a.have ? "bg-success/15 text-success" : "border border-dashed border-muted-foreground/50",
                        )}
                      >
                        {a.have && <Check className="size-3" aria-hidden />}
                      </span>
                      <span className={a.have ? "text-foreground" : "font-medium text-foreground"}>{a.skill}</span>
                      <span className="sr-only">{a.have ? "(on your profile)" : "(not on your profile yet)"}</span>
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {a.count} of {basis.length}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <FindJobsButton kind="graduate" label="Read graduate postings" />
            )}
            {asks.length > 0 && matching.length < 3 && (
              <div className="flex flex-col gap-2 border-t border-border pt-4">
                <p className="text-sm text-muted-foreground">Fewer than three postings were for {role}, so this mixes in other graduate roles. A search makes it sharper.</p>
                <FindJobsButton kind="graduate" label={`Search ${role} roles`} variant="chunkyOutline" />
              </div>
            )}
          </section>

          {steps.length > 0 && (
            <section className="feature-panel flex flex-col gap-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-extrabold tracking-tight text-foreground">Your plan</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Built from your gaps and how graduate hiring is usually timed.</p>
                </div>
              </div>
              <ol className="flex flex-col">
                {steps.map((step, i) => {
                  const locked = !isPro && i > 0;
                  return (
                    <li key={step.title} className="relative flex gap-4 pb-5 last:pb-0">
                      {i < steps.length - 1 && <span aria-hidden className="absolute left-[11px] top-7 bottom-0 w-px bg-border" />}
                      <span
                        className={cn(
                          "relative mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold",
                          locked ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
                        )}
                      >
                        {locked ? <Lock className="size-3" aria-hidden /> : i + 1}
                      </span>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{step.when}</span>
                        <span className={cn("text-[15px] font-semibold", locked ? "text-muted-foreground" : "text-foreground")}>{step.title}</span>
                        {!locked && <p className="text-sm leading-relaxed text-muted-foreground">{step.detail}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
              {!isPro && (
                <div className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-muted-foreground">
                    Pro opens the whole plan, and writes your applications when the roles open.
                  </p>
                  <UpgradeModal title="Your full plan with Pro" description="The full plan to graduation, plus every application written for you." defaultPlan="quarterly">
                    <Button variant="chunky" size="sm" className="h-10 shrink-0 rounded-xl px-4">
                      See the full plan
                    </Button>
                  </UpgradeModal>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
