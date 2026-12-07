import { describe, expect, it } from "vitest";

import { SEARCH_WINDOW, WRITE_WINDOW, inLocalWindow, localHour, utcOffsetForPlace } from "@/lib/morning/time-zones";

/** The UTC times the crons run (vercel.json). */
const SEARCH_RUNS = [22, 4, 10, 16];
const WRITE_RUNS = [23.5, 5.5, 11.5, 17.5];

const at = (utcHours: number) => new Date(Date.UTC(2026, 11, 7, Math.floor(utcHours), (utcHours % 1) * 60));

describe("utcOffsetForPlace", () => {
  it("reads the country, and the cities that sit apart from it", () => {
    expect(utcOffsetForPlace("Bengaluru, India")).toBe(5.5);
    expect(utcOffsetForPlace("London, United Kingdom")).toBe(0);
    expect(utcOffsetForPlace("New York, United States")).toBe(-5);
    expect(utcOffsetForPlace("San Francisco, CA, United States")).toBe(-8);
    expect(utcOffsetForPlace("Austin, Texas, United States")).toBe(-6);
    expect(utcOffsetForPlace("Sydney, Australia")).toBe(10);
    expect(utcOffsetForPlace("Perth, Australia")).toBe(8);
  });
  it("falls back to when the list used to be written for everyone", () => {
    expect(utcOffsetForPlace(null)).toBe(5.5);
    expect(utcOffsetForPlace("Atlantis")).toBe(5.5);
  });
});

describe("the four runs a day", () => {
  const offsets = [-8, -7, -6, -5, -3, 0, 1, 2, 4, 5.5, 8, 9.5, 10, 12];

  it("search everyone once in their small hours, and write after it", () => {
    for (const offset of offsets) {
      const searched = SEARCH_RUNS.filter((h) => inLocalWindow(offset, SEARCH_WINDOW.from, SEARCH_WINDOW.to, at(h)));
      const written = WRITE_RUNS.filter((h) => inLocalWindow(offset, WRITE_WINDOW.from, WRITE_WINDOW.to, at(h)));
      expect(searched.length, `search for UTC${offset}`).toBeGreaterThan(0);
      expect(written.length, `write for UTC${offset}`).toBeGreaterThan(0);
      // Every write lands before seven in the morning, local time.
      for (const h of written) expect(localHour(offset, at(h)), `UTC${offset} at ${h}`).toBeLessThan(7.5);
      // And at least one write comes after a search the same night.
      const searchedLocal = searched.map((h) => (localHour(offset, at(h)) + 1) % 24);
      const writtenLocal = written.map((h) => (localHour(offset, at(h)) + 1) % 24);
      expect(writtenLocal.some((w) => searchedLocal.some((s) => s < w)), `order for UTC${offset}`).toBe(true);
    }
  });
});
