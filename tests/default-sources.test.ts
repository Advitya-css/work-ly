import { afterAll, describe, expect, it } from "vitest";

/**
 * The nightly checks only search the sources a person has. These used to
 * be created only by pressing "Find matches" on Discover, so a member who
 * never did had nothing to search and an empty morning list.
 */
const RUN_DB = process.env.WORKLY_TEST_DB === "1";
const dbDescribe = RUN_DB ? describe : describe.skip;

dbDescribe("ensureDefaultSources (database)", () => {
  const made: string[] = [];

  afterAll(async () => {
    const { pool } = await import("@/lib/db/pool");
    if (made.length) await pool.query(`DELETE FROM users WHERE id = ANY($1)`, [made]);
  });

  it("gives someone with no sources every board, and adds nothing twice", async () => {
    const { createUser } = await import("@/lib/db/users");
    const { listSourcesByUserId } = await import("@/lib/db/discovery");
    const { ensureDefaultSources, KEYLESS_SOURCE_IDS } = await import("@/lib/discovery/default-sources");
    const user = await createUser({ email: `sources-${Date.now()}@example.test`, passwordHash: "x" });
    made.push(user.id);

    expect(await listSourcesByUserId(user.id)).toHaveLength(0);
    await ensureDefaultSources(user.id);
    const first = await listSourcesByUserId(user.id);
    const ids = new Set(first.map((s) => s.config?.adapterId));
    for (const id of KEYLESS_SOURCE_IDS) expect(ids.has(id), id).toBe(true);
    for (const id of ["adzuna", "jooble", "reed"]) expect(ids.has(id), id).toBe(true);

    await ensureDefaultSources(user.id);
    expect(await listSourcesByUserId(user.id)).toHaveLength(first.length);
  });
});
