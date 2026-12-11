"use client";

import { useActionState, useState } from "react";

import { sendOutreachAction } from "./actions";
import { FEATURES, STANDING_LABEL, timeLabel, type FeatureKey, type FeatureUse, type InterestDraft, type Standing } from "@/lib/activity/activity-core";

export interface InterestItem {
  userId: string;
  email: string;
  standing: Standing;
  score: number;
  lastSeen: number | null;
  checkoutOpen: boolean;
  uses: FeatureUse[];
  top: FeatureKey | null;
  draft: InterestDraft | null;
  sentFor: FeatureKey[];
  optedOut: boolean;
}

const GRID = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 md:grid-cols-[minmax(0,1.6fr)_7rem_minmax(0,1.3fr)_4.5rem_4.5rem_5.5rem_3rem]";

const STANDING_TONE: Record<Standing, string> = {
  trial_ended: "bg-accent text-accent-foreground",
  trial: "bg-warning/10 text-warning",
  free: "bg-muted text-muted-foreground",
  pro: "bg-success/10 text-success",
};

type Filter = "all" | "warm" | "checkout" | "trial_ended" | "trial" | "free";

const FILTERS: Record<Filter, { label: string; test: (i: InterestItem) => boolean }> = {
  all: { label: "Everyone", test: () => true },
  warm: { label: "Warm", test: (i) => i.score >= 15 },
  checkout: { label: "Opened checkout", test: (i) => i.checkoutOpen },
  trial_ended: { label: "Trial ended", test: (i) => i.standing === "trial_ended" },
  trial: { label: "On trial", test: (i) => i.standing === "trial" },
  free: { label: "Free", test: (i) => i.standing === "free" },
};

function ago(epochSecs: number | null): string {
  if (!epochSecs) return "never";
  const mins = Math.max(0, (Date.now() / 1000 - epochSecs) / 60);
  if (mins < 60) return `${Math.max(1, Math.round(mins))} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  const days = Math.round(mins / 60 / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

function Row({ item, adminKey, present }: { item: InterestItem; adminKey: string; present: boolean }) {
  const [state, action, pending] = useActionState(sendOutreachAction, null);
  const [open, setOpen] = useState(false);
  const input = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground";
  const top = item.uses.find((u) => u.key !== "home" && u.key !== "settings") ?? null;
  const totalSecs = item.uses.reduce((a, u) => a + u.secs, 0);
  const proClicks = item.uses.reduce((a, u) => a + u.upgrades, 0);
  const alreadySent = item.top != null && item.sentFor.includes(item.top);

  return (
    <li className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`${GRID} w-full px-1 py-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring`}
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium text-foreground">{item.email}</span>
          <span className="truncate text-xs text-muted-foreground md:hidden">
            {STANDING_LABEL[item.standing]} · {top ? FEATURES[top.key].label : "Home and Settings only"} · {ago(item.lastSeen)}
          </span>
        </span>
        <span className="hidden md:block">
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STANDING_TONE[item.standing]}`}>
            {item.checkoutOpen ? "At checkout" : STANDING_LABEL[item.standing]}
          </span>
        </span>
        <span className="hidden truncate text-foreground/80 md:block">{top ? FEATURES[top.key].label : <span className="text-muted-foreground">Home only</span>}</span>
        <span className="hidden text-right tabular-nums text-foreground/80 md:block">{timeLabel(totalSecs)}</span>
        <span className="hidden text-right tabular-nums md:block">{proClicks > 0 ? <span className="font-medium text-[color:var(--chart-2)]">{proClicks}</span> : <span className="text-muted-foreground">-</span>}</span>
        <span className="hidden text-right text-muted-foreground md:block">{ago(item.lastSeen)}</span>
        <span className="text-right font-display text-base font-bold tabular-nums text-foreground" title="Lead score: how close they look to paying">
          {Math.round(item.score)}
        </span>
      </button>
      {open && (
        <div className="mb-3 flex flex-col gap-4 rounded-lg bg-muted/50 px-4 py-4">
          <table className="w-full text-xs">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">Feature</th>
                <th className="py-1 text-right font-medium">Time</th>
                <th className="py-1 text-right font-medium">Visits</th>
                <th className="py-1 text-right font-medium">Pro clicks</th>
              </tr>
            </thead>
            <tbody className="text-foreground/80">
              {item.uses.map((u) => (
                <tr key={u.key} className="border-t border-border">
                  <td className="py-1">
                    {FEATURES[u.key].label}
                    {FEATURES[u.key].access !== "free" && <span className="ml-1.5 text-xs text-primary">Pro</span>}
                  </td>
                  <td className="py-1 text-right tabular-nums">{timeLabel(u.secs)}</td>
                  <td className="py-1 text-right tabular-nums">{u.visits}</td>
                  <td className="py-1 text-right tabular-nums">{u.upgrades || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {item.optedOut ? (
            <p className="text-sm text-muted-foreground">Unsubscribed from Work-ly emails. Don&apos;t email them.</p>
          ) : !item.draft || !item.top ? (
            <p className="text-sm text-muted-foreground">Nothing to write about yet: they&apos;ve mostly used their profile, Home or Settings.</p>
          ) : present ? (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-background p-3 text-sm text-foreground/80">
              <p className="text-xs text-muted-foreground">The email Work-ly would send, about {FEATURES[item.top].label}:</p>
              <p className="font-medium text-foreground">{item.draft.subject}</p>
              <p className="whitespace-pre-line leading-relaxed">{item.draft.body}</p>
            </div>
          ) : state?.sent ? (
            <p className="text-sm text-success">Sent to {item.email}.</p>
          ) : (
            <form action={action} className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground">
                About {FEATURES[item.top].label}, the feature they use most.
                {alreadySent ? " They've already had an email about it." : ""}
              </p>
              <input type="hidden" name="key" value={adminKey} />
              <input type="hidden" name="kind" value="user" />
              <input type="hidden" name="to" value={item.email} />
              <input type="hidden" name="userId" value={item.userId} />
              <input type="hidden" name="feature" value={item.top} />
              <input name="subject" required maxLength={150} defaultValue={item.draft.subject} className={input} aria-label="Subject" />
              <textarea name="body" required rows={10} maxLength={5000} defaultValue={item.draft.body} className={`${input} leading-relaxed`} aria-label="Message" />
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={pending} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
                  {pending ? "Sending…" : "Send"}
                </button>
                <span className="text-xs text-muted-foreground">Edit anything first. It goes from advitya@work-ly.in with an unsubscribe link.</span>
              </div>
              {state?.error && (
                <p role="alert" className="text-sm text-warning">
                  {state.error}
                </p>
              )}
            </form>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * LEADS BY INTEREST: everyone not yet paying, ranked by how close they
 * look to it, with what they spend their time on and an email about the
 * feature they use most. Nothing goes out without pressing Send.
 */
export function InterestLeads({ items, adminKey, present = false }: { items: InterestItem[]; adminKey: string; present?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No activity recorded yet. It starts filling in as people use Work-ly after this deploy.</p>;
  }
  const filtered = items.filter(FILTERS[filter].test);
  const shown = showAll ? filtered : filtered.slice(0, 25);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex w-fit flex-wrap gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Show">
        {(Object.keys(FILTERS) as Filter[]).map((f) => {
          const count = items.filter(FILTERS[f].test).length;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`rounded-md px-2.5 py-1 text-[13px] transition-colors ${
                filter === f ? "bg-card font-medium text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {FILTERS[f].label} <span className="tabular-nums text-muted-foreground">{count}</span>
            </button>
          );
        })}
      </div>
      {filtered.length === 0 && <p className="text-sm text-muted-foreground">Nobody here right now.</p>}
      <div className={`${GRID} hidden border-b border-border px-1 pb-2 text-xs text-muted-foreground md:grid`} aria-hidden>
        <span>Person</span>
        <span>Status</span>
        <span>Uses most</span>
        <span className="text-right">Time</span>
        <span className="text-right">Pro clicks</span>
        <span className="text-right">Last seen</span>
        <span className="text-right">Score</span>
      </div>
      <ul className="flex flex-col">
        {shown.map((item) => (
          <Row key={item.userId} item={item} adminKey={adminKey} present={present} />
        ))}
      </ul>
      {filtered.length > shown.length && (
        <button type="button" onClick={() => setShowAll(true)} className="self-start text-sm text-muted-foreground underline underline-offset-4">
          Show all {filtered.length}
        </button>
      )}
    </div>
  );
}
