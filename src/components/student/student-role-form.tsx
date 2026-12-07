"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WorklyLoader } from "@/components/shared/workly-loader";
import { setTargetRoleAction } from "@/lib/discovery/actions";
import { findStudentJobsAction } from "@/lib/student/find-actions";

/** The job they want after graduating. Saving it searches for graduate roles in it. */
export function StudentRoleForm({ role }: { role: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!role);
  const [value, setValue] = useState(role ?? "");
  const [stage, setStage] = useState<"idle" | "saving" | "searching">("idle");
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (!editing && role) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <span>
          Aiming for <span className="font-semibold text-foreground">{role}</span>
        </span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex items-center gap-1 rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Pencil className="size-3.5" aria-hidden />
          Change
        </button>
      </p>
    );
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setStage("saving");
    startTransition(async () => {
      const saved = await setTargetRoleAction(value).catch(() => ({ error: "Couldn't save that just now. Try again." }));
      if (saved.error) {
        setError(saved.error);
        setStage("idle");
        return;
      }
      setStage("searching");
      await findStudentJobsAction("graduate").catch(() => null);
      setStage("idle");
      setEditing(false);
      router.refresh();
    });
  }

  const busy = stage !== "idle";
  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <label htmlFor="student-role" className="text-sm font-semibold text-foreground">
        What job do you want after you graduate?
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="student-role"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="e.g. Data Analyst, Marketing Executive, Software Engineer"
          className="h-11 sm:max-w-sm"
          disabled={busy}
        />
        <Button type="submit" variant="chunky" className="h-11 gap-2 rounded-2xl px-5" disabled={busy || value.trim().length < 2}>
          {busy && <WorklyLoader className="size-4 animate-spin" />}
          {stage === "saving" ? "Saving…" : stage === "searching" ? "Reading graduate postings…" : "Build my plan"}
        </Button>
      </div>
      {stage === "searching" && <p className="text-xs text-muted-foreground">Looking at real graduate postings for this role to see what they ask for. Usually 20-40 seconds.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
