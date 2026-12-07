"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarClock, Clock, ExternalLink, GraduationCap, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { WorklyLoader } from "@/components/shared/workly-loader";
import { dismissDiscoveredJobAction, trackDiscoveredJobAction } from "@/lib/discovery/actions";
import { cn } from "@/lib/utils";

export interface StudentListingView {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  fitScore: number | null;
  url: string | null;
  opportunityId: string | null;
  hours: string | null;
  closing: { text: string; urgent: boolean } | null;
  /** Only for graduate roles. */
  eligibility?: { text: string; tone: "yes" | "unclear" } | null;
}

/**
 * One job in student mode: what it is, the three things a student needs to
 * know about it (hours, closing date, whether it's open to their year), and
 * the way in. "See my fit" runs the full check on just this one.
 */
export function StudentListing({ job }: { job: StudentListingView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);

  if (gone) return null;

  function seeFit() {
    setError(null);
    startTransition(async () => {
      const result = await trackDiscoveredJobAction(job.id).catch(() => ({ error: "Couldn't check that one just now. Try again." }));
      if ("opportunityId" in result && result.opportunityId) router.push(`/opportunities/${result.opportunityId}`);
      else setError(result.error ?? "Couldn't check that one just now. Try again.");
    });
  }

  function notForMe() {
    setGone(true);
    void dismissDiscoveredJobAction(job.id).catch(() => setGone(false));
  }

  const fitTone = job.fitScore == null ? "text-muted-foreground" : job.fitScore >= 75 ? "text-success" : job.fitScore >= 50 ? "text-warning" : "text-muted-foreground";

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px] font-semibold leading-snug text-foreground">{job.title}</span>
          <span className="truncate text-[13px] text-muted-foreground">{[job.company, job.location].filter(Boolean).join(" · ")}</span>
        </div>
        {job.fitScore != null && (
          <span className={cn("shrink-0 text-right text-[15px] font-semibold tabular-nums", fitTone)}>
            {Math.round(job.fitScore)}
            <span className="ml-1 text-[11px] font-normal text-muted-foreground">fit</span>
          </span>
        )}
      </div>
      {(job.hours || job.closing || job.eligibility) && (
        <ul className="flex flex-wrap gap-1.5 text-xs font-medium">
          {job.closing && (
            <li className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5", job.closing.urgent ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground")}>
              <CalendarClock className="size-3" aria-hidden />
              {job.closing.text}
            </li>
          )}
          {job.eligibility && (
            <li className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5", job.eligibility.tone === "yes" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
              <GraduationCap className="size-3" aria-hidden />
              {job.eligibility.text}
            </li>
          )}
          {job.hours && (
            <li className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
              <Clock className="size-3" aria-hidden />
              {job.hours}
            </li>
          )}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {job.opportunityId ? (
          <Button asChild variant="chunky" size="sm" className="h-9 gap-1.5 rounded-xl px-4">
            <Link href={`/opportunities/${job.opportunityId}`}>
              Open my check
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
        ) : (
          <Button variant="chunky" size="sm" className="h-9 gap-1.5 rounded-xl px-4" onClick={seeFit} disabled={pending}>
            {pending ? <WorklyLoader className="size-4 animate-spin" /> : null}
            {pending ? "Checking…" : "See my fit"}
            {!pending && <ArrowRight className="size-4" aria-hidden />}
          </Button>
        )}
        {job.url && (
          <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
            <a href={job.url} target="_blank" rel="noopener noreferrer">
              Open the posting
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </Button>
        )}
        <Button variant="ghost" size="sm" className="h-9 gap-1 text-muted-foreground" onClick={notForMe}>
          <X className="size-3.5" aria-hidden />
          Not for me
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </li>
  );
}
