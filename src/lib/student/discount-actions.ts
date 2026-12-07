"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { sendStudentCodeEmail } from "@/lib/email";
import { checkRateLimit } from "@/lib/rate-limit";
import { isUniversityEmail } from "@/lib/student/student-core";
import { checkStudentCode, emailUsedByAnother, markStudentVerified, saveStudentCode, studentDiscountConfig } from "@/lib/student/discount";

export interface StudentCodeResult {
  ok?: boolean;
  error?: string;
}

/** Sends a six-digit code to a university address. */
export async function requestStudentCodeAction(rawEmail: string): Promise<StudentCodeResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!studentDiscountConfig()) return { error: "The student discount isn't open yet. Check back soon." };
  const email = rawEmail.trim().toLowerCase();
  if (!isUniversityEmail(email)) {
    return { error: "That doesn't look like a university address. Use the one your university gave you, like name@leeds.ac.uk or name@stanford.edu." };
  }
  if (!(await checkRateLimit(`student_send:${user.id}`, 5, 60 * 60))) {
    return { error: "That's a few codes in a row. Wait an hour, then try again." };
  }
  if (await emailUsedByAnother(user.id, email)) {
    return { error: "That address has already been used for another Work-ly account." };
  }
  const code = randomInt(100000, 1000000);
  await saveStudentCode(user.id, email, code);
  const sent = await sendStudentCodeEmail(email, String(code));
  if (!sent && process.env.NODE_ENV === "production") {
    return { error: "The email didn't send. Try again in a minute." };
  }
  return { ok: true };
}

/** Checks the code; on a match, checkout gives this account the student discount. */
export async function verifyStudentCodeAction(rawEmail: string, rawCode: string): Promise<StudentCodeResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const email = rawEmail.trim().toLowerCase();
  const code = Number(rawCode.replace(/\D/g, ""));
  if (!Number.isInteger(code) || code < 100000) return { error: "Type the six-digit code from the email." };
  if (!(await checkRateLimit(`student_verify:${user.id}`, 8, 15 * 60))) {
    return { error: "Too many tries. Ask for a new code in 15 minutes." };
  }
  if (!(await checkStudentCode(user.id, email, code))) {
    return { error: "That code doesn't match, or it's more than 15 minutes old. Check the email or send a new one." };
  }
  await markStudentVerified(user.id, email);
  revalidatePath("/student");
  return { ok: true };
}
