"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { UpgradeModal } from "@/components/paywall/upgrade-modal";
import { WorklyLoader } from "@/components/shared/workly-loader";
import { findStudentJobsAction, type StudentSearch } from "@/lib/student/find-actions";

/** Searches the job boards for part-time or graduate roles, then shows what's new. */
export function FindJobsButton({ kind, label, variant = "chunky" }: { kind: StudentSearch; label: string; variant?: "chunky" | "chunkyOutline" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);

  function run() {
    setMessage(null);
    setUpgrade(false);
    startTransition(async () => {
      const result = await findStudentJobsAction(kind).catch(() => ({ error: "That search took longer than expected. Anything it found is saved; refresh the page to see it." }) as { error: string; upgradeRequired?: boolean; found?: number; rawFound?: number });
      if ("upgradeRequired" in result && result.upgradeRequired) setUpgrade(true);
      if (result.error) setMessage(result.error);
      else if (!result.found)
        setMessage(
          result.rawFound === 0
            ? "The job boards didn't return anything just now. Try again in a few minutes."
            : "Nothing new since your last search.",
        );
      else setMessage(`Found ${result.found} new listing${result.found === 1 ? "" : "s"}.`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant={variant} className="h-11 gap-2 rounded-2xl px-5" onClick={run} disabled={pending}>
        {pending ? <WorklyLoader className="size-4 animate-spin" /> : <Search className="size-4" aria-hidden />}
        {pending ? "Searching the job boards…" : label}
      </Button>
      {pending && <p className="text-xs text-muted-foreground">Usually 20-40 seconds. Each job is scored against your profile as it comes in.</p>}
      {message && !pending && <p className="text-sm text-muted-foreground">{message}</p>}
      {upgrade && (
        <UpgradeModal title="More searches with Pro" defaultPlan="quarterly">
          <Button size="sm" variant="outline">
            See Pro plans
          </Button>
        </UpgradeModal>
      )}
    </div>
  );
}
