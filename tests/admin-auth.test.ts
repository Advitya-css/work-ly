import { afterEach, describe, expect, it } from "vitest";

import { adminCheck, adminKeyOk, isAdminEmail } from "@/lib/admin-auth";

const before = process.env.ADMIN_SECRET;
afterEach(() => {
  process.env.ADMIN_SECRET = before;
});

describe("the admin key", () => {
  it("matches a secret pasted with spaces, a newline or quotes around it", () => {
    for (const pasted of ["abc123", " abc123", "abc123\n", '"abc123"', "'abc123' "]) {
      process.env.ADMIN_SECRET = pasted;
      expect(adminKeyOk("abc123"), JSON.stringify(pasted)).toBe(true);
    }
  });
  it("accepts a + that arrived in the link as a space", () => {
    process.env.ADMIN_SECRET = "ab+c/12=";
    expect(adminKeyOk("ab c/12=")).toBe(true);
    expect(adminKeyOk("ab+c/12=")).toBe(true);
  });
  it("refuses a wrong or missing key, and everything when no secret is set", () => {
    process.env.ADMIN_SECRET = "abc123";
    expect(adminKeyOk("abc124")).toBe(false);
    expect(adminKeyOk("")).toBe(false);
    expect(adminKeyOk(undefined)).toBe(false);
    process.env.ADMIN_SECRET = "  ";
    expect(adminKeyOk("")).toBe(false);
  });
});

describe("adminCheck", () => {
  it("says which lock failed", () => {
    process.env.ADMIN_SECRET = "abc123";
    expect(adminCheck("abc123", "advitya@work-ly.in")).toBe("ok");
    expect(adminCheck("abc123", " Advitya@Work-ly.in ")).toBe("ok");
    expect(adminCheck("nope", "advitya@work-ly.in")).toBe("bad-key");
    expect(adminCheck("abc123", null)).toBe("signed-out");
    expect(adminCheck("abc123", "someone@gmail.com")).toBe("wrong-account");
    process.env.ADMIN_SECRET = "";
    expect(adminCheck("abc123", "advitya@work-ly.in")).toBe("no-secret");
  });
  it("knows the admin email in any case", () => {
    expect(isAdminEmail("ADVITYA@work-ly.in")).toBe(true);
    expect(isAdminEmail("advitya@work-ly.com")).toBe(false);
  });
});
