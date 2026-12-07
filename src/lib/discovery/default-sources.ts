import "server-only";

import { createSource, listSourcesByUserId } from "@/lib/db/discovery";
import { getAdapter } from "@/lib/discovery/registry";
import { syncCompanyBoards } from "@/lib/discovery/sync-company-boards";

/** Public boards that need no key. */
export const KEYLESS_SOURCE_IDS = ["remotive", "jobicy", "arbeitnow", "himalayas", "themuse", "remoteok", "workingnomads"] as const;

/**
 * Boards that need a key in the environment (Adzuna, Jooble, Reed and the
 * like). Added to everyone; a source without its key is marked as needing
 * credentials when a run reaches it, and costs nothing.
 */
export const KEYED_SOURCE_IDS = ["adzuna", "usajobs", "jooble", "reed", "findwork"] as const;

/**
 * Makes sure a person has every source Work-ly searches: the keyless
 * boards, the keyed ones, and the company career boards for their country.
 *
 * Before this, only pressing "Find matches" on Discover set these up. The
 * nightly checks ran on whatever a person already had, so a member who
 * never opened Discover had no sources at all, and the ones the daily
 * search added for free accounts (Arbeitnow, Remotive, Jobicy) are a German
 * board and two remote-only ones. That left most people's morning list
 * empty, which is the thing Pro is sold on. Idempotent; it only adds.
 */
export async function ensureDefaultSources(userId: string): Promise<void> {
  const existing = await listSourcesByUserId(userId);
  const have = new Set(existing.map((s) => (s.config?.adapterId as string | undefined) ?? ""));
  for (const id of [...KEYLESS_SOURCE_IDS, ...KEYED_SOURCE_IDS]) {
    if (have.has(id)) continue;
    const adapter = getAdapter(id);
    if (!adapter) continue;
    await createSource(userId, {
      kind: adapter.kind,
      name: adapter.name,
      config: { adapterId: adapter.id },
      legalBasis: adapter.legalBasis,
    });
  }
  // Verified company boards for their country - the main source of Indian
  // listings. A failure here must not stop the run that follows.
  await syncCompanyBoards(userId).catch((error) =>
    console.warn(`[workly:sources] company board sync failed for ${userId}:`, error instanceof Error ? error.message : error),
  );
}
