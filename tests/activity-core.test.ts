import { describe, expect, it } from "vitest";

import {
  cleanBatch,
  featureForPath,
  interestEmail,
  leadScore,
  localSlot,
  maskEmail,
  parseDayRows,
  parseHourRows,
  parseActivityRows,
  pickRuleEmail,
  ruleTriggered,
  timeLabel,
  topInterest,
  type FeatureUse,
} from "@/lib/activity/activity-core";

const NOW = new Date("2026-12-11T12:00:00Z");
const nowSecs = NOW.getTime() / 1000;
const use = (over: Partial<FeatureUse> & Pick<FeatureUse, "key">): FeatureUse => ({ visits: 0, secs: 0, upgrades: 0, ...over });

describe("featureForPath", () => {
  it("knows the kit tools from the job page they sit under", () => {
    expect(featureForPath("/opportunities/abc/letter")).toBe("letter");
    expect(featureForPath("/opportunities/abc/resume?x=1")).toBe("resume");
    expect(featureForPath("/opportunities/abc")).toBe("jobs");
    expect(featureForPath("/applications/abc/interview")).toBe("practice");
    expect(featureForPath("/applications")).toBe("applications");
    expect(featureForPath("/career-goals")).toBe("plan");
    expect(featureForPath("/student/plan")).toBe("student");
    expect(featureForPath("/guide")).toBeNull();
    expect(featureForPath("/discovery")).toBeNull();
  });
});

describe("cleanBatch", () => {
  it("keeps known features and sane numbers only, capped", () => {
    const b = cleanBatch({ visits: { letter: 2, hacker: 5 }, secs: { letter: 99999, home: -3, dream: "12" }, upgrades: { letter: 1.7 }, extra: 1 });
    expect(b).toEqual({ visits: { letter: 2 }, secs: { letter: 600, dream: 12 }, upgrades: { letter: 1 } });
    expect(cleanBatch("nonsense")).toEqual({ visits: {}, secs: {}, upgrades: {} });
  });
});

describe("parseActivityRows", () => {
  it("adds each person's rows up by feature, best first", () => {
    const map = parseActivityRows([
      { key: "act:u1:letter:v", count: 3 },
      { key: "act:u1:letter:s", count: 600 },
      { key: "act:u1:letter:u", count: 2 },
      { key: "act:u1:home:s", count: 1200 },
      { key: "act:u1:seen", count: nowSecs },
      { key: "act:u1:bogus:s", count: 50 },
      { key: "act:u2:discover:s", count: 30 },
    ]);
    const u1 = map.get("u1")!;
    expect(u1.lastSeen).toBe(nowSecs);
    expect(u1.uses[0]).toEqual({ key: "letter", visits: 3, secs: 600, upgrades: 2 });
    expect(topInterest(u1.uses)?.key).toBe("letter");
    expect(map.get("u2")!.uses).toHaveLength(1);
  });
});

describe("leadScore", () => {
  it("ranks Pro clicks and checkout above browsing, and fades with time away", () => {
    const keen = leadScore({ uses: [use({ key: "letter", upgrades: 2, secs: 300, visits: 3 })], lastSeen: nowSecs, checkoutOpen: false, standing: "free", now: NOW });
    const browsing = leadScore({ uses: [use({ key: "jobs", secs: 900, visits: 5 })], lastSeen: nowSecs, checkoutOpen: false, standing: "free", now: NOW });
    const gone = leadScore({ uses: [use({ key: "letter", upgrades: 2, secs: 300, visits: 3 })], lastSeen: nowSecs - 20 * 86_400, checkoutOpen: false, standing: "free", now: NOW });
    expect(keen).toBeGreaterThan(browsing);
    expect(gone).toBeLessThan(keen);
    expect(leadScore({ uses: [use({ key: "letter", upgrades: 9 })], lastSeen: nowSecs, checkoutOpen: true, standing: "pro", now: NOW })).toBe(0);
  });
});

describe("interestEmail", () => {
  it("writes about the feature they used, in the founder's voice", () => {
    const d = interestEmail({ firstName: "Priya", feature: "letter", triedPro: true })!;
    expect(d.subject).toBe("Your cover letters");
    expect(d.body).toMatch(/^Hi Priya,/);
    expect(d.body).toContain("spending time on cover letters and tried to open the Pro part");
    expect(d.body).toContain("work-ly.in/pricing");
    expect(interestEmail({ firstName: null, feature: "check", triedPro: true })!.body).not.toContain("Pro part");
    expect(interestEmail({ firstName: null, feature: "settings", triedPro: false })).toBeNull();
  });
});

describe("automatic emails", () => {
  const keen = [use({ key: "letter", upgrades: 2, secs: 120, visits: 2 }), use({ key: "jobs", secs: 900, visits: 9 })];
  const base = { uses: keen, standing: "free" as const, optedOut: false, sentFor: new Set<never>(), lastSentAt: null, approved: new Set(["letter" as const]), now: NOW };

  it("fires on two Pro clicks, or on coming back for 5+ minutes; never on free features", () => {
    expect(ruleTriggered(use({ key: "letter", upgrades: 2 }))).toBe(true);
    expect(ruleTriggered(use({ key: "prep", visits: 3, secs: 300 }))).toBe(true);
    expect(ruleTriggered(use({ key: "prep", visits: 3, secs: 200 }))).toBe(false);
    expect(ruleTriggered(use({ key: "jobs", visits: 30, secs: 9000 }))).toBe(false);
  });
  it("sends only approved emails, once each, a week apart, never to Pro, trial or unsubscribed accounts", () => {
    expect(pickRuleEmail(base)).toBe("letter");
    expect(pickRuleEmail({ ...base, approved: new Set() })).toBeNull();
    expect(pickRuleEmail({ ...base, sentFor: new Set(["letter"]) as Set<never> })).toBeNull();
    expect(pickRuleEmail({ ...base, lastSentAt: nowSecs - 3 * 86_400 })).toBeNull();
    expect(pickRuleEmail({ ...base, lastSentAt: nowSecs - 8 * 86_400 })).toBe("letter");
    expect(pickRuleEmail({ ...base, standing: "trial" })).toBeNull();
    expect(pickRuleEmail({ ...base, standing: "pro" })).toBeNull();
    expect(pickRuleEmail({ ...base, optedOut: true })).toBeNull();
    expect(pickRuleEmail({ ...base, standing: "trial_ended" })).toBe("letter");
  });
});

describe("timeLabel", () => {
  it("reads like a person would say it", () => {
    expect(timeLabel(40)).toBe("40 sec");
    expect(timeLabel(720)).toBe("12 min");
    expect(timeLabel(3900)).toBe("1 h 5 min");
  });
});

describe("the admin charts' data", () => {
  it("fills every day, counts people once per day, and adds up time and Pro clicks", () => {
    const days = parseDayRows(
      [
        { key: "actday:2026-12-11:s", count: 600 },
        { key: "actday:2026-12-11:u", count: 2 },
        { key: "actday:2026-12-11:p:u1", count: 9 },
        { key: "actday:2026-12-11:p:u2", count: 1 },
        { key: "actday:2026-11-01:s", count: 999 },
      ],
      3,
      NOW,
    );
    expect(days.map((d) => d.day)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(days[2]).toEqual({ day: "2026-12-11", people: 2, secs: 600, upgrades: 2 });
    expect(days[0].secs).toBe(0);
  });
  it("puts time in the person's own weekday and hour", () => {
    // 12:00 UTC on Friday 11 Dec is 17:30 in India, 07:00 in New York.
    expect(localSlot(NOW, 330)).toEqual({ dow: 4, hour: 17 });
    expect(localSlot(NOW, -300)).toEqual({ dow: 4, hour: 7 });
    expect(localSlot(NOW, undefined)).toEqual({ dow: 4, hour: 12 });
    const grid = parseHourRows([{ key: "acthr:4:17", count: 120 }, { key: "acthr:9:1", count: 5 }]);
    expect(grid[4][17]).toBe(120);
    expect(grid.flat().reduce((a, b) => a + b, 0)).toBe(120);
  });
  it("keeps the browser's time zone only when it's a real one", () => {
    expect(cleanBatch({ secs: { home: 5 }, tz: 330 }).tz).toBe(330);
    expect(cleanBatch({ secs: { home: 5 }, tz: 99999 }).tz).toBeUndefined();
  });
  it("hides who someone is but keeps their email provider", () => {
    expect(maskEmail("priya.sharma@gmail.com")).toBe("p•••@gmail.com");
    expect(maskEmail("nonsense")).toBe("•••");
  });
});

describe("interest emails during a sale", () => {
  it("end with the live offer instead of the plain pricing link", () => {
    const line = "New Year: every Pro plan is 40% off until Fri 15 Jan, taken off automatically at checkout: work-ly.in/pricing";
    const d = interestEmail({ firstName: "Priya", feature: "letter", triedPro: false, offerLine: line })!;
    expect(d.body).toContain(line);
    expect(d.body).not.toContain("If you'd like to try Pro");
  });
});
