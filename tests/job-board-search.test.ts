import { describe, expect, it } from "vitest";

import { himalayasUrl } from "@/lib/discovery/sources/keyless-boards";

describe("Himalayas search", () => {
  it("searches for the role, newest first, in the person's country", () => {
    const url = new URL(himalayasUrl("Data Analyst", "Bengaluru, Karnataka, India"));
    expect(url.pathname).toBe("/jobs/api/search");
    expect(url.searchParams.get("q")).toBe("Data Analyst");
    expect(url.searchParams.get("sort")).toBe("recent");
    expect(url.searchParams.get("country")).toBe("India");
  });

  it("leaves the country out when there isn't a real one", () => {
    expect(new URL(himalayasUrl("Designer", "Remote")).searchParams.has("country")).toBe(false);
    expect(new URL(himalayasUrl("Designer", null)).searchParams.has("country")).toBe(false);
  });

  it("browses the newest jobs when there's no role", () => {
    expect(himalayasUrl("", "London, UK")).toBe("https://himalayas.app/jobs/api?limit=20");
  });
});

import { jobicyUrl, titleMatchesRole } from "@/lib/discovery/sources/keyless-boards";

describe("Jobicy search", () => {
  it("asks for the role and the country", () => {
    const url = new URL(jobicyUrl("Data Analyst", "London, United Kingdom"));
    expect(url.searchParams.get("tag")).toBe("Data Analyst");
    expect(url.searchParams.get("geo")).toBe("uk");
    expect(new URL(jobicyUrl("Data Analyst", "Austin, Texas, United States")).searchParams.get("geo")).toBe("usa");
  });
  it("leaves the country out where Jobicy has no filter for it", () => {
    expect(new URL(jobicyUrl("Data Analyst", "Bengaluru, India")).searchParams.has("geo")).toBe(false);
  });
  it("keeps titles that are the role, in any order", () => {
    expect(titleMatchesRole("Senior Data Analyst", "Data Analyst")).toBe(true);
    expect(titleMatchesRole("Data Analyst, Senior", "Senior Data Analyst")).toBe(true);
    expect(titleMatchesRole("Software Engineer (AWS / Python)", "Data Analyst")).toBe(false);
  });
});
