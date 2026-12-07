/**
 * WHEN IT'S NIGHT FOR SOMEONE.
 *
 * The morning list is meant to be waiting when a person wakes up. Written
 * once a day at one hour for everyone, it landed at dawn in India and in
 * the afternoon in New York. So the nightly search and the writing run four
 * times a day, and each run takes only the people for whom it is the small
 * hours where they live.
 *
 * Where they live comes from their profile location, so this is an
 * approximate offset, not a time zone database: one offset per country,
 * a few large countries split by their best-known cities, and no daylight
 * saving. An hour out either way still lands in the night.
 */

import { countryCodeForPlace } from "@/lib/places";

/** Standard UTC offsets, in hours, for the countries Work-ly covers. */
const COUNTRY_OFFSET: Record<string, number> = {
  IN: 5.5,
  US: -5,
  GB: 0,
  CA: -5,
  AU: 10,
  NZ: 12,
  SG: 8,
  DE: 1,
  FR: 1,
  NL: 1,
  IE: 0,
  ES: 1,
  IT: 1,
  PL: 1,
  CH: 1,
  AT: 1,
  BE: 1,
  PT: 0,
  SE: 1,
  DK: 1,
  AE: 4,
  ZA: 2,
  BR: -3,
  MX: -6,
};

/** Cities that sit well away from their country's usual offset. */
const CITY_OFFSET: [RegExp, number][] = [
  [/\b(san francisco|los angeles|seattle|portland|san diego|san jose|oakland|sacramento|las vegas|bay area|silicon valley|vancouver|california|washington state|oregon)\b/i, -8],
  [/\b(denver|phoenix|salt lake|boulder|calgary|edmonton|colorado|arizona|utah)\b/i, -7],
  [/\b(chicago|dallas|austin|houston|minneapolis|st\.? louis|kansas city|nashville|new orleans|winnipeg|texas|illinois)\b/i, -6],
  [/\b(perth)\b/i, 8],
  [/\b(adelaide|darwin)\b/i, 9.5],
];

/**
 * Hours ahead of UTC for a profile location. Unknown places get India's
 * offset, which is when the list used to be written for everyone.
 */
export function utcOffsetForPlace(location: string | null | undefined): number {
  const text = (location ?? "").trim();
  if (text) {
    for (const [pattern, offset] of CITY_OFFSET) if (pattern.test(text)) return offset;
    const code = countryCodeForPlace(text);
    if (code && code in COUNTRY_OFFSET) return COUNTRY_OFFSET[code];
  }
  return 5.5;
}

/** The hour of day (0-24, fractional) where someone with this offset is. */
export function localHour(offsetHours: number, now: Date = new Date()): number {
  const utc = now.getUTCHours() + now.getUTCMinutes() / 60;
  return (((utc + offsetHours) % 24) + 24) % 24;
}

/**
 * True when local time is inside [from, to), wrapping past midnight when
 * `from` is later than `to` (e.g. 23 to 6).
 */
export function inLocalWindow(offsetHours: number, from: number, to: number, now: Date = new Date()): boolean {
  const h = localHour(offsetHours, now);
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

/**
 * The two windows. The crons run every six hours, so each window is seven
 * hours wide: everyone falls in exactly one run a day, with an hour to
 * spare for a cron that starts late. Someone caught twice is harmless, as
 * both jobs skip work already done.
 */
export const SEARCH_WINDOW = { from: 23, to: 6 } as const;
export const WRITE_WINDOW = { from: 0.5, to: 7.5 } as const;
