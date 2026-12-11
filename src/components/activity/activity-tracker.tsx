"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { featureForPath, type FeatureKey } from "@/lib/activity/activity-core";

/** Fired by UpgradeModal when a locked Pro button opens it. */
export const UPGRADE_OPEN_EVENT = "workly:upgrade-open";

const FLUSH_MS = 30_000;
/** No touch, key or scroll for this long and the time stops counting. */
const IDLE_MS = 60_000;

type Counts = Partial<Record<FeatureKey, number>>;

/**
 * Counts which Work-ly feature is open and for how many active seconds,
 * and which feature a locked Pro button was clicked on. Time only counts
 * while the tab is visible and someone has touched the page in the last
 * minute. Nothing about what's on the page or what anyone types is read.
 * Reports every 30 seconds, and when the tab is hidden or closed.
 */
export function ActivityTracker() {
  const pathname = usePathname();
  const feature = useRef<FeatureKey | null>(null);
  const pending = useRef<{ visits: Counts; secs: Counts; upgrades: Counts }>({ visits: {}, secs: {}, upgrades: {} });
  const lastInput = useRef(0);

  // A new page is a visit to its feature.
  useEffect(() => {
    const next = featureForPath(pathname);
    if (next && next !== feature.current) {
      pending.current.visits[next] = (pending.current.visits[next] ?? 0) + 1;
    }
    feature.current = next;
    lastInput.current = Date.now();
  }, [pathname]);

  useEffect(() => {
    const add = (bucket: "visits" | "secs" | "upgrades", key: FeatureKey, n = 1) => {
      pending.current[bucket][key] = (pending.current[bucket][key] ?? 0) + n;
    };

    const flush = () => {
      const p = pending.current;
      if (Object.keys(p.visits).length + Object.keys(p.secs).length + Object.keys(p.upgrades).length === 0) return;
      pending.current = { visits: {}, secs: {}, upgrades: {} };
      const body = JSON.stringify({ ...p, tz: -new Date().getTimezoneOffset() });
      try {
        if (navigator.sendBeacon?.("/api/activity", new Blob([body], { type: "text/plain" }))) return;
      } catch {
        // fall through to fetch
      }
      void fetch("/api/activity", { method: "POST", body, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
    };

    const tick = window.setInterval(() => {
      const key = feature.current;
      if (key && document.visibilityState === "visible" && Date.now() - lastInput.current < IDLE_MS) add("secs", key);
    }, 1000);
    const flusher = window.setInterval(flush, FLUSH_MS);

    let lastMove = 0;
    const touched = () => {
      lastInput.current = Date.now();
    };
    const moved = () => {
      const now = Date.now();
      if (now - lastMove > 5000) {
        lastMove = now;
        lastInput.current = now;
      }
    };
    const onUpgrade = () => {
      if (feature.current) add("upgrades", feature.current);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };

    window.addEventListener("pointerdown", touched, { passive: true });
    window.addEventListener("keydown", touched, { passive: true });
    window.addEventListener("scroll", touched, { passive: true, capture: true });
    window.addEventListener("mousemove", moved, { passive: true });
    window.addEventListener(UPGRADE_OPEN_EVENT, onUpgrade);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(flusher);
      window.removeEventListener("pointerdown", touched);
      window.removeEventListener("keydown", touched);
      window.removeEventListener("scroll", touched, { capture: true });
      window.removeEventListener("mousemove", moved);
      window.removeEventListener(UPGRADE_OPEN_EVENT, onUpgrade);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  return null;
}
