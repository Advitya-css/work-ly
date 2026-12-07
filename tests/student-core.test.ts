import { describe, expect, it } from "vitest";

import {
  closingDate,
  closingLabel,
  graduateEligibility,
  graduationDate,
  graduationYear,
  hoursPerWeek,
  isGraduateRole,
  isInternship,
  isPartTimeJob,
  isUniversityEmail,
  studentGreeting,
  termPlan,
  topAsks,
  type StudentListing,
} from "@/lib/student/student-core";

const NOW = new Date("2026-12-07T10:00:00Z");

function listing(over: Partial<StudentListing>): StudentListing {
  return {
    id: "d1",
    title: "Data Analyst",
    company: "Acme",
    location: "London",
    description: "",
    employmentType: null,
    seniority: null,
    requiredSkills: [],
    fitScore: 70,
    recommendation: "APPLY",
    sourceUrl: null,
    postedAt: null,
    discoveredAt: NOW,
    convertedOpportunityId: null,
    ...over,
  };
}

describe("hours", () => {
  it("reads the hours a posting states", () => {
    expect(hoursPerWeek("We need someone for 16 hours per week, mostly weekends.")).toEqual({ min: 16, max: 16 });
    expect(hoursPerWeek("Flexible: 10-20 hrs/week around your studies")).toEqual({ min: 10, max: 20 });
    expect(hoursPerWeek("A full-time role.")).toBeNull();
  });
});

describe("what kind of job", () => {
  it("knows a part-time job", () => {
    expect(isPartTimeJob(listing({ title: "Part-time Barista" }))).toBe(true);
    expect(isPartTimeJob(listing({ title: "Retail Assistant", description: "12 hours per week" }))).toBe(true);
    expect(isPartTimeJob(listing({ title: "Store Manager", employmentType: "FULL_TIME" }))).toBe(false);
  });
  it("knows a graduate role and keeps senior ones out", () => {
    expect(isGraduateRole(listing({ title: "Graduate Data Analyst" }))).toBe(true);
    expect(isGraduateRole(listing({ title: "Analyst", description: "Our 2027 graduate programme ..." }))).toBe(true);
    expect(isGraduateRole(listing({ title: "Junior Software Engineer" }))).toBe(true);
    expect(isGraduateRole(listing({ title: "Senior Data Analyst" }))).toBe(false);
    expect(isGraduateRole(listing({ title: "Summer Internship 2027" }))).toBe(false);
  });
  it("knows an internship", () => {
    expect(isInternship(listing({ title: "Summer Analyst" }))).toBe(true);
    expect(isInternship(listing({ title: "Industrial Placement Year - Engineering" }))).toBe(true);
  });
});

describe("closing dates", () => {
  it("reads the common ways postings put it", () => {
    expect(closingDate("Closing date: 15 January 2027", NOW)?.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(closingDate("Applications close on 3rd December 2026.", NOW)?.toISOString().slice(0, 10)).toBe("2026-12-03");
    expect(closingDate("Please apply by December 20, 2026", NOW)?.toISOString().slice(0, 10)).toBe("2026-12-20");
    expect(closingDate("Deadline: 2027-02-01", NOW)?.toISOString().slice(0, 10)).toBe("2027-02-01");
  });
  it("takes a date with no year as the next one to come", () => {
    expect(closingDate("Closing date: 10 January", NOW)?.toISOString().slice(0, 10)).toBe("2027-01-10");
    expect(closingDate("Closing date: 20 December", NOW)?.toISOString().slice(0, 10)).toBe("2026-12-20");
  });
  it("says nothing when the posting doesn't", () => {
    expect(closingDate("Join our friendly team in January", NOW)).toBeNull();
  });
  it("labels how soon", () => {
    expect(closingLabel(new Date("2026-12-10T23:59:00Z"), NOW)).toMatchObject({ text: "Closes in 3 days", urgent: true });
    expect(closingLabel(new Date("2027-01-15T23:59:00Z"), NOW)).toMatchObject({ text: "Closes 15 Jan", urgent: false });
    expect(closingLabel(new Date("2026-12-01T23:59:00Z"), NOW)).toMatchObject({ closed: true });
  });
});

describe("graduation year", () => {
  it("reads the year a student graduates", () => {
    expect(graduationYear("June 2027")).toBe(2027);
    expect(graduationDate("June 2027")?.toISOString().slice(0, 7)).toBe("2027-06");
    expect(graduationYear("next year")).toBeNull();
  });
  it("checks a posting is open to that year, and admits when it doesn't say", () => {
    expect(graduateEligibility("Open to 2027 graduates.", 2027)).toBe("yes");
    expect(graduateEligibility("For students graduating in 2026", 2027)).toBe("no");
    expect(graduateEligibility("2026 or 2027 graduates welcome", 2027)).toBe("yes");
    expect(graduateEligibility("Must have graduated between 2024 and 2026", 2027)).toBe("no");
    expect(graduateEligibility("Class of 2027", 2027)).toBe("yes");
    expect(graduateEligibility("A great graduate scheme.", 2027)).toBe("unclear");
    expect(graduateEligibility("Open to 2027 graduates.", null)).toBe("unclear");
  });
});

describe("what the jobs ask for", () => {
  it("counts each skill once per posting and marks what the profile has", () => {
    const asks = topAsks(
      [{ requiredSkills: ["SQL", "Excel", "sql"] }, { requiredSkills: ["SQL", "Python"] }, { requiredSkills: ["Python", "Tableau"] }],
      ["Excel", "sql"],
    );
    expect(asks.find((a) => a.skill === "SQL")).toEqual({ skill: "SQL", count: 2, have: true });
    expect(asks.find((a) => a.skill === "Python")).toEqual({ skill: "Python", count: 2, have: false });
    expect(asks.find((a) => a.skill === "Excel")?.have).toBe(true);
  });
});

describe("termPlan", () => {
  it("starts from the person's own gaps and ends with applying", () => {
    const steps = termPlan({ role: "Data Analyst", graduation: new Date("2028-06-01"), missing: ["SQL", "Python", "Tableau"], country: "GB", now: NOW });
    expect(steps[0].title).toBe("Learn SQL");
    expect(steps.some((s) => s.title === "Build one project with SQL and Python")).toBe(true);
    expect(steps.some((s) => s.title === "Apply for an internship")).toBe(true);
    expect(steps.some((s) => s.title === "Apply to graduate schemes")).toBe(true);
    expect(steps.at(-1)?.title).toBe("Apply to entry-level Data Analyst roles");
  });
  it("skips the internship when graduation is close, and speaks to campus placements in India", () => {
    const soon = termPlan({ role: "Analyst", graduation: new Date("2027-06-01"), missing: [], country: "IN", now: NOW });
    expect(soon.some((s) => s.title === "Apply for an internship")).toBe(false);
    expect(soon.some((s) => /campus placements/.test(s.title))).toBe(true);
  });
  it("leaves soft skills out of what to learn, and puts what's open now first when graduation is close", () => {
    const steps = termPlan({ role: "Data Analyst", graduation: new Date("2027-06-01"), missing: ["SQL", "Communication", "Tableau"], country: "GB", now: NOW });
    expect(steps.some((s) => /Communication/.test(s.title))).toBe(false);
    expect(steps[0].title).toBe("Apply to graduate schemes");
  });
});

describe("isUniversityEmail", () => {
  it("accepts university addresses", () => {
    for (const e of ["a@leeds.ac.uk", "b@stanford.edu", "c@student.unimelb.edu.au", "d@iitd.ac.in", "e@mail.utoronto.ca".replace("mail", "student"), "f@uni-heidelberg.de", "g@tum.university"]) {
      expect(isUniversityEmail(e), e).toBe(true);
    }
  });
  it("refuses personal mail", () => {
    for (const e of ["a@gmail.com", "b@outlook.com", "c@yahoo.co.uk", "not-an-email", "d@acme.com", "e@student.test", "f@student.com"]) {
      expect(isUniversityEmail(e), e).toBe(false);
    }
  });
});

describe("studentGreeting", () => {
  it("asks for details first, then warns about deadlines, then counts", () => {
    expect(studentGreeting({ setUp: false, partTime: 3, graduate: 2, closingSoon: 1 })).toMatch(/^Tell me where you study/);
    expect(studentGreeting({ setUp: true, partTime: 3, graduate: 2, closingSoon: 2 })).toBe("2 graduate roles you could apply for close this week. They're at the top of Graduate roles.");
    expect(studentGreeting({ setUp: true, partTime: 0, graduate: 0, closingSoon: 0 })).toMatch(/^Let's find your first jobs/);
    expect(studentGreeting({ setUp: true, partTime: 1, graduate: 4, closingSoon: 0 })).toBe("I've found 1 part-time job and 4 graduate roles for you.");
    expect(studentGreeting({ setUp: true, partTime: 0, graduate: 1, closingSoon: 0 })).toBe("I've found 1 graduate role for you.");
  });
});
