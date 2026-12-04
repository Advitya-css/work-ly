import type { ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, Check, CheckCircle2, Mail, MessagesSquare, PenLine } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * WHAT HAPPENS AFTER THE VERDICT, shown rather than described: three
 * pictures of real output shapes (the same sample resume as the example
 * report in the hero), each with one sentence. It replaces two separate
 * step lists that said the same thing in different words.
 */

function Example({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <span className="absolute -top-3 left-5 z-10 rounded-full border border-border bg-card px-2.5 py-0.5 font-display text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
        Example
      </span>
      {children}
    </div>
  );
}

function ResumeRewrite() {
  return (
    <Example>
      <div className="rounded-3xl border border-b-[3px] border-[#e7e1dc] bg-white p-6 text-neutral-900 sm:p-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">The posting asks for</p>
        <p className="mt-1 text-[14px] font-medium">&ldquo;Proficiency in SQL, Python, data modeling and semantic layer&rdquo;</p>
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">Your line</p>
        <p className="mt-1 text-[14px] leading-relaxed text-neutral-400 line-through decoration-[#b3261e]/70 decoration-2">
          Built 40+ dbt models on BigQuery that power the delivery-ops dashboards used by 120 city managers.
        </p>
        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7a2e55]">Rewritten for this job</p>
        <p className="mt-1 text-[15px] font-medium leading-relaxed">
          Built <mark className="rounded-sm bg-[#f6d6e6] px-0.5 text-inherit">40+ dbt data models</mark> on BigQuery behind the
          delivery-ops dashboards that <mark className="rounded-sm bg-[#f6d6e6] px-0.5 text-inherit">120 city managers</mark> use.
        </p>
        <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-neutral-600">
          <CheckCircle2 className="size-3.5 text-[#116149]" aria-hidden />
          Same facts, the posting&apos;s words. Both numbers checked against your resume.
        </p>
      </div>
    </Example>
  );
}

function Kit() {
  const items = [
    {
      icon: PenLine,
      label: "Cover letter",
      text: "Your city teams open the same dashboards every morning. I built the 40+ data models behind dashboards like those for 120 city managers…",
    },
    {
      icon: Mail,
      label: "Note to the hiring manager",
      text: "I've just applied for the Data & Analytics Engineer role. One thing that may be relevant: I ran the checkout A/B test that lifted conversion 3.2%…",
    },
    {
      icon: MessagesSquare,
      label: "Interview prep",
      text: "Likely question: “Tell me about a model you had to redesign.” Your answer starts from the delivery-ops rebuild, with the numbers to mention.",
    },
  ];
  return (
    <Example>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-3xl border border-b-[3px] border-border bg-card">
        {items.map((it) => (
          <li key={it.label} className="flex gap-3.5 px-5 py-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <it.icon className="size-4" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="font-display text-[15px] font-extrabold text-foreground">{it.label}</span>
              <span className="text-[13.5px] leading-relaxed text-muted-foreground">{it.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </Example>
  );
}

function Morning() {
  const jobs = [
    { title: "Analytics Engineer", company: "a fintech startup", fit: 86 },
    { title: "Senior Data Analyst", company: "a delivery company", fit: 81 },
  ];
  return (
    <Example>
      <div className="flex flex-col gap-4 rounded-3xl border border-b-[3px] border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <Image src="/workly-bot-face.png" alt="" width={56} height={56} className="size-11 shrink-0 object-contain motion-safe:animate-[bob_3s_ease-in-out_infinite]" />
          <div className="flex min-w-0 flex-col">
            <span className="font-display text-[16px] font-extrabold text-foreground">2 jobs ready to apply</span>
            <span className="text-[12.5px] text-muted-foreground">Written overnight</span>
          </div>
        </div>
        <ul className="flex flex-col divide-y divide-border/70">
          {jobs.map((j) => (
            <li key={j.title} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[14px] font-semibold text-foreground">
                  {j.title} <span className="font-normal text-muted-foreground">at {j.company}</span>
                </span>
                <span className="shrink-0 text-[14px] font-semibold tabular-nums text-success">
                  {j.fit}
                  <span className="ml-1 text-[11px] font-normal text-muted-foreground">fit</span>
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                {["Resume", "Cover letter", "Note"].map((k) => (
                  <span key={k} className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11.5px] font-medium text-success">
                    <Check className="size-3" aria-hidden />
                    {k}
                  </span>
                ))}
                <span className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-primary">
                  Review it
                  <ArrowRight className="size-3.5" aria-hidden />
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Example>
  );
}

const ROWS = [
  {
    step: "When it's a yes",
    title: "Your resume, rewritten for that one job",
    body: "Work-ly picks the lines that prove what the posting asks for and rewrites them in its words. It never adds a skill, a title or a number you don't have.",
    visual: <ResumeRewrite />,
  },
  {
    step: "Then the rest of the application",
    title: "The cover letter, the note and the interview prep",
    body: "Each one written from your real experience for that job, saved with it, and yours to edit. An evening's work, done in a few minutes.",
    visual: <Kit />,
  },
  {
    step: "And every morning, with Pro",
    title: "Wake up to applications already written",
    body: "Every night Work-ly looks for new jobs that fit you, checks the best ones in full, and writes your resume, cover letter and note for those worth applying to. Up to three a night, only when the answer is apply.",
    visual: <Morning />,
  },
];

export function WhatYouGet() {
  return (
    <section id="how-it-works" aria-labelledby="what-heading" className="scroll-mt-20 px-4 py-20 sm:px-6 sm:py-24">
      <div className="mx-auto max-w-5xl">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="what-heading" className="text-balance font-display text-[32px] font-extrabold leading-tight tracking-[-0.015em] text-foreground sm:text-[42px]">
            If it&apos;s worth applying, Work-ly writes it
          </h2>
          <p className="mt-3 text-balance text-lg text-muted-foreground">
            The verdict is free. The application is what Pro is for.
          </p>
        </div>
        <div className="mt-14 flex flex-col gap-16 sm:gap-20">
          {ROWS.map((row, i) => (
            <div key={row.title} className="grid items-center gap-8 md:grid-cols-2 md:gap-16">
              <div className={cn("flex flex-col gap-3", i % 2 === 1 && "md:order-2")}>
                <p className="font-display text-[13px] font-extrabold uppercase tracking-wider text-primary">{row.step}</p>
                <h3 className="text-balance font-display text-[26px] font-extrabold leading-tight tracking-[-0.01em] text-foreground sm:text-[30px]">{row.title}</h3>
                <p className="text-pretty text-[16.5px] leading-relaxed text-muted-foreground">{row.body}</p>
              </div>
              <div className={cn(i % 2 === 1 && "md:order-1")}>{row.visual}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
