/**
 * STUDENT MODE: what a listing means for someone still at university.
 *
 * Three questions a student asks that a normal job board doesn't answer:
 *   - Part-time: how many hours a week does it want, next to what my visa
 *     and my timetable allow?
 *   - Graduate roles: when does it close, and is it open to people who
 *     graduate when I do?
 *   - The plan: what do the jobs I want after graduating ask for, and what
 *     should I do each term until then to have it?
 *
 * Everything here reads the posting's own text or the person's own profile.
 * When a posting doesn't say (no closing date, no graduation year), the
 * answer is "not stated", never a guess.
 */

import type { EmploymentType, SeniorityLevel } from "@/lib/db/types";

export interface StudentListing {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  description: string | null;
  employmentType: EmploymentType | null;
  seniority: SeniorityLevel | null;
  requiredSkills: string[];
  fitScore: number | null;
  recommendation: string | null;
  sourceUrl: string | null;
  postedAt: Date | string | null;
  discoveredAt: Date | string;
  convertedOpportunityId: string | null;
}

// ---------------------------------------------------------------------------
// Hours

/** The weekly hours a posting states ("16 hours per week", "10-20 hrs/week"), or null. */
export function hoursPerWeek(description: string | null | undefined): { min: number; max: number } | null {
  const t = (description ?? "").toLowerCase();
  const m = /\b(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s*(?:hours|hrs|hr|h)\b\s*(?:per|a|each|\/)\s*(?:week|wk)\b/.exec(t);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (!(a > 0 && b > 0 && a <= 60 && b <= 60)) return null;
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

export function hoursLabel(h: { min: number; max: number } | null): string | null {
  if (!h) return null;
  return h.min === h.max ? `${h.min} hrs a week` : `${h.min}-${h.max} hrs a week`;
}

// ---------------------------------------------------------------------------
// Which kind of listing

const SENIOR_TITLE = /\b(senior|sr\.?|lead|principal|head of|director|manager|staff|vp|chief)\b/i;
const INTERN = /\b(intern(ship)?s?|placement year|industrial placement|summer analyst|summer associate|co-?op|work placement)\b/i;
const GRADUATE_TITLE = /\b(graduate|grad scheme|new grad|entry[\s-]level|junior|trainee|apprentice(ship)?|early careers?|campus hire|rotational|associate programme|graduate programme|analyst programme)\b/i;
const GRADUATE_TEXT = /\b(graduate (scheme|programme|program|intake)|recent graduates?|new grads?|class of 20\d\d|20\d\d graduates?|final[- ]year students?|graduating in 20\d\d|early careers programme)\b/i;
const PART_TIME_TEXT = /\b(part[\s-]?time|weekend (work|shifts?|staff)|evening shifts?|casual (staff|work|role)|flexible hours|zero[\s-]hours?|hourly|student (job|worker|assistant|ambassador)|seasonal)\b/i;

export function isInternship(l: StudentListing): boolean {
  return l.employmentType === "INTERNSHIP" || INTERN.test(l.title);
}

/** A first job after university: graduate schemes, new-grad and entry-level roles. */
export function isGraduateRole(l: StudentListing): boolean {
  if (isInternship(l)) return false;
  if (SENIOR_TITLE.test(l.title) && !GRADUATE_TITLE.test(l.title)) return false;
  if (GRADUATE_TITLE.test(l.title)) return true;
  if (l.seniority === "ENTRY" || l.seniority === "JUNIOR") return true;
  return GRADUATE_TEXT.test(l.description ?? "");
}

/** Work that fits around a degree: part-time, weekends, casual, or a stated week under 25 hours. */
export function isPartTimeJob(l: StudentListing): boolean {
  if (isInternship(l)) return false;
  if (l.employmentType === "PART_TIME") return true;
  if (SENIOR_TITLE.test(l.title)) return false;
  if (PART_TIME_TEXT.test(l.title)) return true;
  const h = hoursPerWeek(l.description);
  if (h && h.max <= 25) return true;
  return PART_TIME_TEXT.test(l.description ?? "") && l.employmentType !== "FULL_TIME";
}

// ---------------------------------------------------------------------------
// Closing dates

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

function monthIndex(word: string): number {
  return MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().slice(0, 3)));
}

/**
 * The closing date a posting states ("Closing date: 15 January 2027",
 * "applications close on 3rd Nov", "apply by December 1, 2026",
 * "deadline 2027-01-31"), or null when it doesn't say. A date with no year
 * is taken as the next one to come.
 */
export function closingDate(description: string | null | undefined, now: Date = new Date()): Date | null {
  const t = (description ?? "").replace(/\s+/g, " ");
  const lead = "(?:closing date|closes|close on|applications? close(?:s)?(?: on)?|apply by|apply before|deadline(?: for applications)?|application deadline)\\s*(?:is|:|-|–|on)?\\s*";
  const patterns: RegExp[] = [
    new RegExp(`${lead}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE},?\\s*(\\d{4})?`, "i"),
    new RegExp(`${lead}${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(\\d{4})?`, "i"),
    new RegExp(`${lead}(\\d{4})-(\\d{2})-(\\d{2})`, "i"),
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = patterns[i].exec(t);
    if (!m) continue;
    let year: number | null;
    let month: number;
    let day: number;
    if (i === 0) {
      day = Number(m[1]);
      month = monthIndex(m[2]);
      year = m[3] ? Number(m[3]) : null;
    } else if (i === 1) {
      month = monthIndex(m[1]);
      day = Number(m[2]);
      year = m[3] ? Number(m[3]) : null;
    } else {
      year = Number(m[1]);
      month = Number(m[2]) - 1;
      day = Number(m[3]);
    }
    if (month < 0 || month > 11 || day < 1 || day > 31) continue;
    if (year == null) {
      year = now.getUTCFullYear();
      const candidate = Date.UTC(year, month, day, 23, 59);
      if (candidate < now.getTime() - 24 * 3600_000) year += 1;
    }
    const d = new Date(Date.UTC(year, month, day, 23, 59));
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

/** "Closes today" / "Closes in 6 days" / "Closes 15 Jan" / "Closed". */
export function closingLabel(date: Date | null, now: Date = new Date()): { text: string; urgent: boolean; closed: boolean } | null {
  if (!date) return null;
  // Calendar days, as a person counts them: on the 7th, the 10th is "in 3 days".
  const day = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const days = Math.round((day(date) - day(now)) / 86_400_000);
  if (days < 0) return { text: "Closed", urgent: false, closed: true };
  if (days === 0) return { text: "Closes today", urgent: true, closed: false };
  if (days <= 14) return { text: `Closes in ${days} day${days === 1 ? "" : "s"}`, urgent: days <= 7, closed: false };
  return { text: `Closes ${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`, urgent: false, closed: false };
}

// ---------------------------------------------------------------------------
// Graduation year

/** The year in "June 2027", "2027" or "Class of 2027", or null. */
export function graduationYear(expectedGraduation: string | null | undefined): number | null {
  const m = /\b(20\d\d)\b/.exec(expectedGraduation ?? "");
  return m ? Number(m[1]) : null;
}

export type Eligibility = "yes" | "no" | "unclear";

/**
 * Whether a graduate posting is open to someone graduating in `year`, from
 * the years it names ("2026 graduates", "graduating in 2027", "class of
 * 2027", "2025 or 2026 graduates", "graduated between 2024 and 2026").
 * A posting that names no year is "unclear", not "yes".
 */
export function graduateEligibility(description: string | null | undefined, year: number | null): Eligibility {
  if (!year) return "unclear";
  const t = (description ?? "").toLowerCase();
  const named = new Set<number>();
  const between = /graduat\w*\s+(?:between|from)\s+(20\d\d)\s+(?:and|to|-|–)\s+(20\d\d)/.exec(t);
  if (between) for (let y = Number(between[1]); y <= Number(between[2]); y++) named.add(y);
  const ctx = /(?:class of|graduating(?: in)?|graduate(?:s|d)? in|graduation(?: in)?|due to graduate(?: in)?)\s+(?:summer\s+|june\s+|may\s+)?(20\d\d)|(20\d\d)\s+(?:and\s+20\d\d\s+)?(?:graduates?|grads|graduation)|(20\d\d)\s+or\s+(20\d\d)\s+graduates?/g;
  let m: RegExpExecArray | null;
  while ((m = ctx.exec(t))) {
    for (const g of [m[1], m[2], m[3], m[4]]) if (g) named.add(Number(g));
    const both = /(20\d\d)\s+and\s+(20\d\d)\s+graduates?/.exec(m[0]);
    if (both) [both[1], both[2]].forEach((g) => named.add(Number(g)));
  }
  const andPair = /(20\d\d)\s+(?:and|or|&)\s+(20\d\d)\s+(?:graduates?|grads)/.exec(t);
  if (andPair) [andPair[1], andPair[2]].forEach((g) => named.add(Number(g)));
  if (named.size === 0) return "unclear";
  return named.has(year) ? "yes" : "no";
}

// ---------------------------------------------------------------------------
// What the jobs you want ask for

export interface Ask {
  skill: string;
  /** How many of the listings ask for it. */
  count: number;
  have: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();

/**
 * The skills real postings for the role ask for most, each with how many
 * asked and whether the profile already shows it.
 */
export function topAsks(listings: Pick<StudentListing, "requiredSkills">[], profileSkills: string[], limit = 8): Ask[] {
  const have = new Set(profileSkills.map(norm));
  const counts = new Map<string, { label: string; count: number }>();
  for (const l of listings) {
    const seen = new Set<string>();
    for (const raw of l.requiredSkills ?? []) {
      const key = norm(raw);
      if (!key || key.length > 40 || seen.has(key)) continue;
      seen.add(key);
      const entry = counts.get(key) ?? { label: raw.trim(), count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label))
    .slice(0, limit)
    .map(([key, v]) => ({ skill: v.label, count: v.count, have: have.has(key) }));
}

// ---------------------------------------------------------------------------
// Term by term

export interface PlanStep {
  when: string;
  title: string;
  detail: string;
}

/** Months from now to graduation (negative once it has passed). */
export function monthsUntil(graduation: Date, now: Date = new Date()): number {
  return (graduation.getUTCFullYear() - now.getUTCFullYear()) * 12 + (graduation.getUTCMonth() - now.getUTCMonth());
}

/** "June 2027" -> 1 June 2027 (summer if no month is given). */
export function graduationDate(expectedGraduation: string | null | undefined): Date | null {
  const year = graduationYear(expectedGraduation);
  if (!year) return null;
  const m = new RegExp(MONTH_RE, "i").exec(expectedGraduation ?? "");
  return new Date(Date.UTC(year, m ? monthIndex(m[1]) : 5, 1));
}

/**
 * The plan from now to graduation for one target role. Built from the
 * person's own gaps (the asks they don't show yet) and how graduate hiring
 * is usually timed; it never claims a specific employer's dates.
 */
const SOFT_SKILL = /^(communication|teamwork|team ?player|attention to detail|problem[- ]solving|leadership|time management|customer service|interpersonal|collaboration|organi[sz]ation|work ethic|adaptability|creativity|critical thinking|public speaking|presentation skills?|written communication|verbal communication)( skills)?$/i;

export function termPlan(input: {
  role: string;
  graduation: Date;
  missing: string[];
  country: string | null;
  now?: Date;
}): PlanStep[] {
  const now = input.now ?? new Date();
  const months = monthsUntil(input.graduation, now);
  // Soft skills are worth having but aren't something to "learn this term".
  const [first, second, third] = input.missing.filter((m) => !SOFT_SKILL.test(m));
  const steps: PlanStep[] = [];
  const india = input.country === "IN";

  if (first) {
    steps.push({
      when: "This term",
      title: `Learn ${first}`,
      detail: `${input.role} postings ask for it more than anything else you don't show yet. A short course is enough to start; add it to your profile once you've used it on something real.`,
    });
  }
  if (second || first) {
    const tools = [first, second].filter(Boolean).join(" and ");
    steps.push({
      when: months > 9 ? "Next term" : "Over the next few weeks",
      title: `Build one project with ${tools}`,
      detail: `One finished project you can describe in a line beats three half-done ones. It becomes the proof a graduate employer looks for, and Work-ly will quote it in your applications.`,
    });
  }
  steps.push({
    when: "Whenever it fits",
    title: "Turn your part-time job into proof",
    detail: "Customer handling, reliability, working to a rota, handling money: graduate employers value these. Add the job to your profile with one line on what you were trusted with.",
  });
  if (months > 12) {
    steps.push({
      when: india ? "Before your final year" : "From September, for next summer",
      title: "Apply for an internship",
      detail: india
        ? "A summer internship is what most final-year placements look at first. Ask your placement cell when applications open."
        : "Large employers open next summer's internships in the autumn and many fill them by January. A summer internship is often the easiest way into their graduate scheme.",
    });
  }
  if (months > 3) {
    steps.push({
      when: india ? "Your final year" : months > 9 ? "Start of your final year" : "Now",
      title: india ? "Register for campus placements and apply off campus too" : "Apply to graduate schemes",
      detail: india
        ? "Campus placement season usually runs through the final year. Apply to off-campus graduate roles alongside it, sorted by closing date in Graduate roles."
        : "Most graduate schemes open in September and many close by December or January, long before you graduate. Graduate roles shows them by closing date.",
    });
  }
  steps.push({
    when: months > 3 ? "Your last few months" : "Now",
    title: `Apply to entry-level ${input.role} roles`,
    detail: "Jobs that start straight away are usually posted one to three months before the start date, so this is when they appear. Work-ly checks each one against your profile.",
  });
  if (third) {
    steps.splice(Math.min(2, steps.length), 0, {
      when: months > 9 ? "Before the end of the year" : "Alongside",
      title: `Pick up ${third}`,
      detail: `The next most asked-for skill in these postings. Worth it once the first two are on your profile.`,
    });
  }
  // Close to graduation, what's open now comes before what can wait.
  return [...steps.filter((s) => s.when === "Now"), ...steps.filter((s) => s.when !== "Now")];
}

// ---------------------------------------------------------------------------
// University emails

const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|pm|zoho|gmx|mail|yandex|rediffmail|qq|163)\./i;

/**
 * Whether an email looks like a university one: an academic domain
 * (.edu, .ac.uk, .edu.au, .ac.in ...) or a host that names a university,
 * college or student mail. Generous on purpose: it gates a discount, and
 * the code still has to be read from that inbox.
 */
export function isUniversityEmail(email: string): boolean {
  const m = /^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(email.trim());
  if (!m) return false;
  const domain = m[1].toLowerCase();
  if (FREE_MAIL.test(domain)) return false;
  if (/\.edu$|\.edu\.[a-z]{2}$|\.ac\.[a-z]{2}$|\.uni\.[a-z]{2}$/.test(domain)) return true;
  const labels = domain.split(".");
  // "uni-heidelberg.de", "ucl-university.com", "tum.university": the name says so.
  if (labels.some((label) => /^uni-|^univ-|university$|^universit(at|e|y)|college$/.test(label))) return true;
  // "student.utoronto.ca": a student mail subdomain, never the domain itself
  // (student.com is a company, not a university).
  return labels.slice(0, -2).some((label) => /^(uni|univ|student|students|stud|alumni)$/.test(label));
}

// ---------------------------------------------------------------------------
// Student home

/** What the robot says at the top of student home. */
export function studentGreeting(input: { setUp: boolean; partTime: number; graduate: number; closingSoon: number }): string {
  const { setUp, partTime, graduate, closingSoon } = input;
  if (!setUp) return "Tell me where you study and when you graduate, and I'll find work that fits around your course.";
  if (closingSoon > 0) {
    return closingSoon === 1
      ? "A graduate role you could apply for closes this week. It's at the top of Graduate roles."
      : `${closingSoon} graduate roles you could apply for close this week. They're at the top of Graduate roles.`;
  }
  if (partTime + graduate === 0) return "Let's find your first jobs. Start with part-time work or graduate roles below.";
  const parts = [
    partTime > 0 ? `${partTime} part-time job${partTime === 1 ? "" : "s"}` : null,
    graduate > 0 ? `${graduate} graduate role${graduate === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  return `I've found ${parts.join(" and ")} for you.`;
}
