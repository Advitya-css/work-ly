"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UpgradeModal } from "@/components/paywall/upgrade-modal";
import { WorklyLoader } from "@/components/shared/workly-loader";
import { requestStudentCodeAction, verifyStudentCodeAction } from "@/lib/student/discount-actions";

/**
 * Half off Pro for students: a code to their university inbox, and the
 * discount is taken off at checkout from then on.
 */
export function StudentDiscountCard({
  percentOff,
  verified,
  isPro,
  suggestedEmail,
}: {
  percentOff: number;
  verified: boolean;
  isPro: boolean;
  suggestedEmail: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState(suggestedEmail ?? "");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(verified);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (isPro && !done) return null;

  if (done) {
    return (
      <section className="feature-panel flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <BadgeCheck className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
          <div>
            <h2 className="text-[15px] font-semibold text-foreground">Student discount on</h2>
            <p className="text-sm text-muted-foreground">
              {isPro ? "You're verified as a student." : `${percentOff}% off Pro, taken off at checkout.`}
            </p>
          </div>
        </div>
        {!isPro && (
          <UpgradeModal title="Pro, at the student price" description={`${percentOff}% off is taken off at checkout.`} defaultPlan="quarterly">
            <Button variant="chunky" className="h-11 rounded-2xl px-5">
              Get Pro for less
            </Button>
          </UpgradeModal>
        )}
      </section>
    );
  }

  function send(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await requestStudentCodeAction(email).catch(() => ({ error: "That didn't go through. Try again." }));
      if (result.error) setError(result.error);
      else setSent(true);
    });
  }

  function verify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await verifyStudentCodeAction(email, code).catch(() => ({ error: "That didn't go through. Try again." }));
      if (result.error) setError(result.error);
      else {
        setDone(true);
        router.refresh();
      }
    });
  }

  return (
    <section className="feature-panel flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <GraduationCap className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
        <div>
          <h2 className="text-[15px] font-semibold text-foreground">{percentOff}% off Pro for students</h2>
          <p className="text-sm text-muted-foreground">
            Confirm your university email and the discount is taken off when you upgrade. Pro writes your applications and opens your full plan.
          </p>
        </div>
      </div>
      {!sent ? (
        <form onSubmit={send} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="uni-email" className="sr-only">
            University email
          </label>
          <Input
            id="uni-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@university.ac.uk"
            className="h-11 sm:max-w-xs"
            disabled={pending}
          />
          <Button type="submit" variant="chunkyOutline" className="h-11 gap-2 rounded-2xl px-5" disabled={pending || !email.includes("@")}>
            {pending && <WorklyLoader className="size-4 animate-spin" />}
            Send me a code
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            We sent a six-digit code to <span className="font-medium text-foreground">{email}</span>. It lasts 15 minutes.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="uni-code" className="sr-only">
              Code
            </label>
            <Input
              id="uni-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              maxLength={7}
              className="h-11 tracking-[0.3em] sm:max-w-[10rem]"
              disabled={pending}
            />
            <Button type="submit" variant="chunky" className="h-11 gap-2 rounded-2xl px-5" disabled={pending || code.replace(/\D/g, "").length < 6}>
              {pending && <WorklyLoader className="size-4 animate-spin" />}
              Confirm
            </Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => { setSent(false); setCode(""); setError(null); }} disabled={pending}>
              Use another email
            </Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
