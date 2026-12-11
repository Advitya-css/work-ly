"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";

import { PRESENT_COOKIE } from "@/lib/admin/present";


export interface AdminTab {
  id: string;
  label: string;
  /** A small number beside the label. */
  badge?: number | null;
  /** Section ids inside this tab, so a link to #sprints opens the right tab. */
  anchors?: string[];
  content: ReactNode;
}

/**
 * The tabs along the top of admin. The tab follows the link's #anchor, so
 * the forms that send you back to "#seat-codes" land on the right one.
 */
export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);

  useEffect(() => {
    const pick = () => {
      const hash = window.location.hash.slice(1);
      if (!hash) return;
      const tab = tabs.find((t) => t.id === hash || t.anchors?.includes(hash));
      if (tab) {
        setActive(tab.id);
        if (tab.id !== hash) requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: "start" }));
      }
    };
    pick();
    window.addEventListener("hashchange", pick);
    return () => window.removeEventListener("hashchange", pick);
  }, [tabs]);

  return (
    <div className="flex flex-col gap-6">
      <nav className="sticky top-0 z-20 -mx-4 border-b border-white/5 bg-zinc-950/85 px-4 backdrop-blur md:-mx-10 md:px-10" aria-label="Admin sections">
        <ul className="flex gap-1 overflow-x-auto py-2" role="tablist">
          {tabs.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                role="tab"
                aria-selected={active === t.id}
                onClick={() => {
                  setActive(t.id);
                  history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${t.id}`);
                }}
                className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-zinc-400 ${
                  active === t.id ? "bg-white/10 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                }`}
              >
                {t.label}
                {t.badge ? <span className="rounded-full bg-white/10 px-1.5 text-[11px] tabular-nums text-zinc-300">{t.badge}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" hidden={active !== t.id} className="flex flex-col gap-6">
          {t.content}
        </div>
      ))}
    </div>
  );
}

/** Hides every email and name on the page while you show it to someone. Remembered in this browser. */
export function PresentToggle({ on }: { on: boolean }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        document.cookie = `${PRESENT_COOKIE}=${on ? "" : "1"}; path=/admin; max-age=${on ? 0 : 60 * 60 * 12}; samesite=strict; secure`;
        router.refresh();
      }}
      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
        on ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30" : "bg-white/5 text-zinc-300 ring-1 ring-white/10 hover:bg-white/10"
      }`}
      title={on ? "Emails and names are hidden. Click to show them again." : "Hide every email and name, for showing this page to someone."}
    >
      {on ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      {on ? "Presenting: details hidden" : "Present"}
    </button>
  );
}
