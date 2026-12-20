/**
 * WHAT PEOPLE USE - the pure half.
 *
 * Signed-in pages report which Work-ly feature is open, for how many active
 * seconds (paused when the tab is hidden or nobody has touched it for a
 * minute), and how often a locked Pro button opened the upgrade window
 * there. Admin turns that into a list of people ranked by how close they
 * are to paying, each with the features they spend time on, and an email
 * about the one they use most.
 *
 * Only features, time and Pro clicks are recorded: never what anyone types,
 * reads or uploads. Kept free of the database so it can be tested.
 */

export type FeatureKey =
  | "home"
  | "discover"
  | "check"
  | "jobs"
  | "resume"
  | "letter"
  | "note"
  | "prep"
  | "applications"
  | "practice"
  | "dream"
  | "plan"
  | "pivot"
  | "linkedin"
  | "profile"
  | "insights"
  | "mypro"
  | "student"
  | "settings";

/** "pro": a Pro tool. "limited": free with a cap. "free": everyone. */
export type FeatureAccess = "pro" | "limited" | "free";

export interface Feature {
  label: string;
  access: FeatureAccess;
}

export const FEATURES: Record<FeatureKey, Feature> = {
  home: { label: "Home", access: "free" },
  discover: { label: "Job search", access: "limited" },
  check: { label: "Job checks", access: "free" },
  jobs: { label: "Job reports", access: "free" },
  resume: { label: "Resume for a job", access: "pro" },
  letter: { label: "Cover letters", access: "pro" },
  note: { label: "Hiring manager notes", access: "pro" },
  prep: { label: "Interview prep", access: "pro" },
  applications: { label: "Application tracker", access: "free" },
  practice: { label: "Mock interviews & challenges", access: "pro" },
  dream: { label: "Dream job", access: "limited" },
  plan: { label: "Career plan", access: "pro" },
  pivot: { label: "Career change", access: "pro" },
  linkedin: { label: "LinkedIn rewrite", access: "pro" },
  profile: { label: "Profile & resume", access: "free" },
  insights: { label: "Insights", access: "free" },
  mypro: { label: "My Pro", access: "pro" },
  student: { label: "Student mode", access: "free" },
  settings: { label: "Settings", access: "free" },
};

export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(FEATURES, value);
}

/** Most specific first. */
const ROUTES: [RegExp, FeatureKey][] = [
  [/^\/opportunities\/[^/]+\/resume\b/, "resume"],
  [/^\/opportunities\/[^/]+\/letter\b/, "letter"],
  [/^\/opportunities\/[^/]+\/note\b/, "note"],
  [/^\/opportunities\/[^/]+\/prep\b/, "prep"],
  [/^\/opportunities\b/, "jobs"],
  [/^\/applications\/[^/]+\/(interview|challenge)\b/, "practice"],
  [/^\/applications\b/, "applications"],
  [/^\/analyze-job\b/, "check"],
  [/^\/discover\b/, "discover"],
  [/^\/dashboard\b/, "home"],
  [/^\/dream-job\b/, "dream"],
  [/^\/(career-path|career-goals)\b/, "plan"],
  [/^\/career-pivot\b/, "pivot"],
  [/^\/linkedin\b/, "linkedin"],
  [/^\/career-profile\b/, "profile"],
  [/^\/insights\b/, "insights"],
  [/^\/my-pro\b/, "mypro"],
  [/^\/student\b/, "student"],
  [/^\/settings\b/, "settings"],
];

/** The feature a page belongs to, or null for pages that aren't one (the guide, redeem). */
export function featureForPath(pathname: string | null | undefined): FeatureKey | null {
  const path = (pathname ?? "").split(/[?#]/)[0];
  for (const [re, key] of ROUTES) if (re.test(path)) return key;
  return null;
}

// ---------------------------------------------------------------------------
// What the browser sends

export interface ActivityBatch {
  visits: Partial<Record<FeatureKey, number>>;
  secs: Partial<Record<FeatureKey, number>>;
  upgrades: Partial<Record<FeatureKey, number>>;
  /** The browser's minutes ahead of UTC, so "when people use it" is in their own day. */
  tz?: number;
}

/** Per flush, per feature. The tracker flushes every 30 seconds, so these leave room and stop abuse. */
const CAP = { visits: 20, secs: 600, upgrades: 10 } as const;

/** Keeps only known features and sane whole numbers; anything else is dropped. */
export function cleanBatch(input: unknown): ActivityBatch {
  const out: ActivityBatch = { visits: {}, secs: {}, upgrades: {} };
  if (!input || typeof input !== "object") return out;
  for (const field of ["visits", "secs", "upgrades"] as const) {
    const part = (input as Record<string, unknown>)[field];
    if (!part || typeof part !== "object") continue;
    for (const [key, value] of Object.entries(part as Record<string, unknown>)) {
      if (!isFeatureKey(key)) continue;
      const n = Math.floor(Number(value));
      if (Number.isFinite(n) && n > 0) out[field][key] = Math.min(n, CAP[field]);
    }
  }
  const tz = Math.round(Number((input as Record<string, unknown>).tz));
  if (Number.isFinite(tz) && Math.abs(tz) <= 14 * 60) out.tz = tz;
  return out;
}

/** "2026-12-11" in UTC: the key for a day's totals. */
export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Day of week (0 = Monday) and hour where the person is, from their offset; UTC when unknown. */
export function localSlot(now: Date, tzMinutes: number | undefined): { dow: number; hour: number } {
  const local = new Date(now.getTime() + (tzMinutes ?? 0) * 60_000);
  return { dow: (local.getUTCDay() + 6) % 7, hour: local.getUTCHours() };
}

export interface DayStat {
  day: string;
  people: number;
  secs: number;
  upgrades: number;
}

/** rate_limits rows actday:<day>:<s|u|p:<id>> -> one entry per day, oldest first, gaps filled. */
export function parseDayRows(rows: { key: string; count: number }[], days: number, now: Date = new Date()): DayStat[] {
  const map = new Map<string, DayStat>();
  for (let i = days - 1; i >= 0; i--) {
    const day = dayKey(new Date(now.getTime() - i * 86_400_000));
    map.set(day, { day, people: 0, secs: 0, upgrades: 0 });
  }
  for (const r of rows) {
    const [kind, day, what] = r.key.split(":");
    if (kind !== "actday") continue;
    const stat = map.get(day);
    if (!stat) continue;
    if (what === "s") stat.secs += Number(r.count);
    else if (what === "u") stat.upgrades += Number(r.count);
    else if (what === "p") stat.people += 1;
  }
  return [...map.values()];
}

/** rate_limits rows acthr:<dow>:<hour> -> 7 x 24 seconds grid, Monday first. */
export function parseHourRows(rows: { key: string; count: number }[]): number[][] {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of rows) {
    const [kind, dow, hour] = r.key.split(":");
    const d = Number(dow);
    const h = Number(hour);
    if (kind === "acthr" && d >= 0 && d < 7 && h >= 0 && h < 24) grid[d][h] += Number(r.count);
  }
  return grid;
}

/** "p•••@gmail.com" - for showing the page to someone who mustn't see who's who. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "•••";
  return `${user.slice(0, 1)}•••@${domain}`;
}

export function batchIsEmpty(b: ActivityBatch): boolean {
  return Object.keys(b.visits).length + Object.keys(b.secs).length + Object.keys(b.upgrades).length === 0;
}

// ---------------------------------------------------------------------------
// One person's interests

export interface FeatureUse {
  key: FeatureKey;
  visits: number;
  secs: number;
  /** Times a locked Pro button there opened the upgrade window. */
  upgrades: number;
}

/** rate_limits rows act:<userId>:<feature>:<v|s|u> -> uses, per user. */
export function parseActivityRows(rows: { key: string; count: number }[]): Map<string, { uses: FeatureUse[]; lastSeen: number | null }> {
  const byUser = new Map<string, { uses: Map<FeatureKey, FeatureUse>; lastSeen: number | null }>();
  const get = (id: string) => {
    let u = byUser.get(id);
    if (!u) byUser.set(id, (u = { uses: new Map(), lastSeen: null }));
    return u;
  };
  for (const row of rows) {
    const parts = row.key.split(":");
    if (parts[0] !== "act" || parts.length < 3) continue;
    const user = get(parts[1]);
    if (parts[2] === "seen") {
      user.lastSeen = Number(row.count);
      continue;
    }
    const [, , feature, kind] = parts;
    if (!isFeatureKey(feature) || !["v", "s", "u"].includes(kind)) continue;
    const use = user.uses.get(feature) ?? { key: feature, visits: 0, secs: 0, upgrades: 0 };
    if (kind === "v") use.visits += Number(row.count);
    else if (kind === "s") use.secs += Number(row.count);
    else use.upgrades += Number(row.count);
    user.uses.set(feature, use);
  }
  const out = new Map<string, { uses: FeatureUse[]; lastSeen: number | null }>();
  for (const [id, u] of byUser) out.set(id, { uses: rankUses([...u.uses.values()]), lastSeen: u.lastSeen });
  return out;
}

/**
 * How much a feature says about what someone wants: a Pro click counts for
 * most (they reached for it), then minutes, then visits. Home and Settings
 * are where everyone lands, so they say little.
 */
export function useScore(u: FeatureUse): number {
  const weight = u.key === "home" || u.key === "settings" ? 0.3 : 1;
  return weight * (u.upgrades * 10 + u.secs / 60 + u.visits);
}

export function rankUses(uses: FeatureUse[]): FeatureUse[] {
  return [...uses].sort((a, b) => useScore(b) - useScore(a) || b.secs - a.secs);
}

/** The feature to write to them about: the top one that isn't Home or Settings. */
export function topInterest(uses: FeatureUse[]): FeatureUse | null {
  return rankUses(uses).find((u) => u.key !== "home" && u.key !== "settings" && useScore(u) > 0) ?? null;
}

export type Standing = "pro" | "trial" | "trial_ended" | "free";

export const STANDING_LABEL: Record<Standing, string> = {
  pro: "Pro",
  trial: "On trial",
  trial_ended: "Trial ended",
  free: "Free",
};

/**
 * How close someone is to paying, for sorting the list. Pro clicks and an
 * unfinished checkout count most; minutes in Pro tools next; plain activity
 * least. Fades over a fortnight of not coming back.
 */
export function leadScore(input: { uses: FeatureUse[]; lastSeen: number | null; checkoutOpen: boolean; standing: Standing; now?: Date }): number {
  if (input.standing === "pro") return 0;
  let score = input.checkoutOpen ? 60 : 0;
  for (const u of input.uses) {
    const paid = FEATURES[u.key].access !== "free";
    score += u.upgrades * 12 + (u.secs / 60) * (paid ? 1.5 : 0.5) + u.visits * (paid ? 1 : 0.3);
  }
  if (input.standing === "trial_ended") score *= 1.3;
  const now = (input.now ?? new Date()).getTime() / 1000;
  const days = input.lastSeen ? Math.max(0, (now - input.lastSeen) / 86_400) : 30;
  return Math.round(score * Math.max(0.2, 1 - days / 14) * 10) / 10;
}

/** "12 min", "40 sec", "1 h 5 min". */
export function timeLabel(secs: number): string {
  if (secs < 60) return `${Math.round(secs)} sec`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

// ---------------------------------------------------------------------------
// The email about what they used most

export interface InterestDraft {
  subject: string;
  body: string;
}

/**
 * What each feature's email says. Founder's voice, short, one true line
 * about what they did, what Pro adds there, and a question to reply to.
 * Says only what the numbers show (they spent time there, or tried to open
 * the Pro part), never more.
 */
const PITCH: Record<FeatureKey, { subject: string; did: string; pro: string } | null> = {
  resume: {
    subject: "The resume Work-ly writes for one job",
    did: "you've been looking at the resume Work-ly writes for a specific job",
    pro: "With Pro it rewrites your resume for each job you add: your own lines, put in the posting's words, nothing invented.",
  },
  letter: {
    subject: "Your cover letters",
    did: "you've been spending time on cover letters",
    pro: "With Pro, Work-ly writes the letter for any job you add: their need first, then your proof, from your real experience.",
  },
  note: {
    subject: "Getting past the application form",
    did: "you've been looking at the note to the hiring manager",
    pro: "With Pro it writes the email, a LinkedIn connection request and a follow-up for each job, so you reach a person, not just a form.",
  },
  prep: {
    subject: "Before the interview",
    did: "you've been looking at interview prep",
    pro: "With Pro you get the questions that job is likely to ask, answered from your own history.",
  },
  practice: {
    subject: "Practising for the interview",
    did: "you've been looking at mock interviews and practice challenges",
    pro: "With Pro you can answer out loud or in text and get every answer scored, with what to add.",
  },
  discover: {
    subject: "The jobs Work-ly finds for you",
    did: "you've been using job search a fair bit",
    pro: "Pro gives you thirty searches a day instead of five, and every night it looks for new jobs that fit and writes the resume, cover letter and note for the best ones, ready when you wake up.",
  },
  dream: {
    subject: "The job you're aiming for",
    did: "you've been using the dream job page",
    pro: "Pro lets you track more than one dream job and turns the gaps into a weekly plan you can actually finish.",
  },
  plan: {
    subject: "Your plan to get there",
    did: "you've been looking at your career plan",
    pro: "With Pro the gaps become weekly steps, each one small enough to finish.",
  },
  pivot: {
    subject: "Changing careers",
    did: "you've been looking at the career change tool",
    pro: "With Pro it rewrites your past work in the new field's words, so a recruiter there sees the fit.",
  },
  linkedin: {
    subject: "Your LinkedIn",
    did: "you've been looking at the LinkedIn rewrite",
    pro: "With Pro it writes headlines, an About section and the skills to pin, from your real experience.",
  },
  mypro: {
    subject: "What Pro would do for you",
    did: "you've been looking at what Pro does",
    pro: "The short version: it writes the whole application for any job you add, and every night it finds new jobs that fit and writes those too.",
  },
  check: {
    subject: "The jobs you've been checking",
    did: "you've been checking jobs with Work-ly",
    pro: "When one is worth applying to, Pro writes the whole application for it from your real experience: the resume, a cover letter, a note to the hiring manager and interview prep.",
  },
  jobs: {
    subject: "The jobs you've been checking",
    did: "you've been going through your job reports",
    pro: "For any job worth applying to, Pro writes the whole application from your real experience: the resume, a cover letter, a note to the hiring manager and interview prep.",
  },
  applications: {
    subject: "Your applications",
    did: "you've been keeping your applications in Work-ly's tracker",
    pro: "Once you've applied, Pro adds a mock interview and a practice challenge for each one, scored, with what to fix.",
  },
  student: {
    subject: "Student mode",
    did: "you've been using student mode",
    pro: "Pro writes the applications for the graduate roles and part-time jobs it finds, and opens your full plan to graduation.",
  },
  profile: null,
  insights: null,
  home: null,
  settings: null,
};

/** True when there's an email to write about this feature. */
export function hasPitch(key: FeatureKey): boolean {
  return PITCH[key] != null;
}

export function interestEmail(input: {
  firstName: string | null;
  feature: FeatureKey;
  triedPro: boolean;
  /** A live offer's sentence, ending with where to buy (sale-core saleEmailLine). */
  offerLine?: string | null;
}): InterestDraft | null {
  const pitch = PITCH[input.feature];
  if (!pitch) return null;
  const hi = `Hi ${input.firstName ?? "there"},`;
  const tried = input.triedPro && FEATURES[input.feature].access !== "free" ? " and tried to open the Pro part" : "";
  const body =
    `${hi}\n\nI'm Advitya, I built Work-ly. I noticed ${pitch.did}${tried}, so I wanted to write to you directly.\n\n` +
    `${pitch.pro}\n\n` +
    `Is there something that would make it more useful for you? Just hit reply, I read every one.\n\n` +
    `${input.offerLine?.trim() || "If you'd like to try Pro: work-ly.in/pricing"}\n\nAdvitya\nFounder, Work-ly`;
  return { subject: pitch.subject, body };
}

// ---------------------------------------------------------------------------
// Automatic emails

/** No more than one interest email to the same person in this many days. */
export const RULE_GAP_DAYS = 7;
/** At most this many automatic emails a day, whatever the rules match. */
export const RULE_DAILY_CAP = 20;

/** When a feature has earned an automatic email: they reached for the Pro part twice, or came back to it. */
export function ruleTriggered(u: FeatureUse): boolean {
  if (!hasPitch(u.key) || FEATURES[u.key].access === "free") return false;
  return u.upgrades >= 2 || (u.visits >= 3 && u.secs >= 300);
}

export const RULE_TRIGGER_TEXT = "Free or trial-ended accounts that clicked its locked Pro button twice, or opened it 3+ times for 5+ minutes in all";

/** The one feature to email someone about today, or null. */
export function pickRuleEmail(input: {
  uses: FeatureUse[];
  standing: Standing;
  optedOut: boolean;
  /** Features this person has had an interest email about. */
  sentFor: Set<FeatureKey>;
  /** When they last got any interest email (epoch seconds), or null. */
  lastSentAt: number | null;
  /** Features whose email the founder has approved. */
  approved: Set<FeatureKey>;
  now?: Date;
}): FeatureKey | null {
  if (input.optedOut || input.standing === "pro" || input.standing === "trial") return null;
  const now = (input.now ?? new Date()).getTime() / 1000;
  if (input.lastSentAt && now - input.lastSentAt < RULE_GAP_DAYS * 86_400) return null;
  const pick = rankUses(input.uses).find((u) => input.approved.has(u.key) && !input.sentFor.has(u.key) && ruleTriggered(u));
  return pick?.key ?? null;
}
