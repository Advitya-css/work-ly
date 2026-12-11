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

const STANDING_TONE: Record<Standing, string> = {
  trial_ended: "bg-rose-500/15 text-rose-300",
  trial: "bg-amber-500/15 text-amber-300",
  free: "bg-zinc-700/60 text-zinc-300",
  pro: "bg-emerald-500/15 text-emerald-300",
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
  if (mins < 60) return `${Math.round(mins)} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 60 / 24)} d ago`;
}

function useLine(u: FeatureUse): string {
  const bits = [timeLabel(u.secs), `${u.visits} visit${u.visits === 1 ? "" : "s"}`];
  if (u.upgrades > 0) bits.push(`${u.upgrades} Pro click${u.upgrades === 1 ? "" : "s"}`);
  return `${FEATURES[u.key].label} · ${bits.join(" · ")}`;
}

function Row({ item, adminKey, present }: { item: InterestItem; adminKey: string; present: boolean }) {
  const [state, action, pending] = useActionState(sendOutreachAction, null);
  const [open, setOpen] = useState(false);
  const input = "w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white";
  const topThree = item.uses.filter((u) => u.key !== "home" && u.key !== "settings").slice(0, 3);
  const alreadySent = item.top != null && item.sentFor.includes(item.top);

  return (
    <li className="rounded-lg border border-zinc-800 bg-zinc-900/60">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full flex-col gap-1.5 px-4 py-3 text-left">
        <span className="flex items-center gap-3">
          <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${STANDING_TONE[item.standing]}`}>{STANDING_LABEL[item.standing]}</span>
          {item.checkoutOpen && <span className="shrink-0 rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-300">Opened checkout</span>}
          <span className="min-w-0 flex-1 truncate text-sm text-white">{item.email}</span>
          <span className="hidden shrink-0 text-xs text-zinc-500 sm:block">seen {ago(item.lastSeen)}</span>
          <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-xs tabular-nums text-zinc-300" title="Lead score">
            {item.score}
          </span>
          <span className="shrink-0 text-xs text-zinc-400">{open ? "Close" : "Review"}</span>
        </span>
        <span className="truncate text-xs text-zinc-400">{topThree.length ? topThree.map(useLine).join("   |   ") : "Only Home and Settings so far"}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-zinc-800 px-4 py-4">
          <table className="w-full text-xs">
            <thead className="text-zinc-500">
              <tr>
                <th className="py-1 text-left font-medium">Feature</th>
                <th className="py-1 text-right font-medium">Time</th>
                <th className="py-1 text-right font-medium">Visits</th>
                <th className="py-1 text-right font-medium">Pro clicks</th>
              </tr>
            </thead>
            <tbody className="text-zinc-300">
              {item.uses.map((u) => (
                <tr key={u.key} className="border-t border-zinc-800/60">
                  <td className="py-1">
                    {FEATURES[u.key].label}
                    {FEATURES[u.key].access !== "free" && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-amber-400/80">Pro</span>}
                  </td>
                  <td className="py-1 text-right tabular-nums">{timeLabel(u.secs)}</td>
                  <td className="py-1 text-right tabular-nums">{u.visits}</td>
                  <td className="py-1 text-right tabular-nums">{u.upgrades || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {item.optedOut ? (
            <p className="text-sm text-zinc-400">Unsubscribed from Work-ly emails. Don&apos;t email them.</p>
          ) : !item.draft || !item.top ? (
            <p className="text-sm text-zinc-400">Nothing to write about yet: they&apos;ve mostly used their profile, Home or Settings.</p>
          ) : present ? (
            <div className="flex flex-col gap-2 rounded-md border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-300">
              <p className="text-xs text-zinc-500">The email Work-ly would send, about {FEATURES[item.top].label}:</p>
              <p className="font-medium text-white">{item.draft.subject}</p>
              <p className="whitespace-pre-line leading-relaxed">{item.draft.body}</p>
            </div>
          ) : state?.sent ? (
            <p className="text-sm text-emerald-400">Sent to {item.email}.</p>
          ) : (
            <form action={action} className="flex flex-col gap-3">
              <p className="text-xs text-zinc-500">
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
                <span className="text-xs text-zinc-500">Edit anything first. It goes from advitya@work-ly.in with an unsubscribe link.</span>
              </div>
              {state?.error && (
                <p role="alert" className="text-sm text-amber-400">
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
    return <p className="text-sm text-zinc-400">No activity recorded yet. It starts filling in as people use Work-ly after this deploy.</p>;
  }
  const filtered = items.filter(FILTERS[filter].test);
  const shown = showAll ? filtered : filtered.slice(0, 25);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
        {(Object.keys(FILTERS) as Filter[]).map((f) => {
          const count = items.filter(FILTERS[f].test).length;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filter === f ? "bg-white text-zinc-900" : "bg-white/5 text-zinc-300 ring-1 ring-white/10 hover:bg-white/10"
              }`}
            >
              {FILTERS[f].label} <span className="tabular-nums opacity-60">{count}</span>
            </button>
          );
        })}
      </div>
      {filtered.length === 0 && <p className="text-sm text-zinc-500">Nobody here right now.</p>}
      <ul className="flex flex-col gap-2">
        {shown.map((item) => (
          <Row key={item.userId} item={item} adminKey={adminKey} present={present} />
        ))}
      </ul>
      {filtered.length > shown.length && (
        <button type="button" onClick={() => setShowAll(true)} className="self-start text-sm text-zinc-400 underline underline-offset-4">
          Show all {filtered.length}
        </button>
      )}
    </div>
  );
}
