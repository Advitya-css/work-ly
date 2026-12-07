import { redirect } from "next/navigation";

/** Internships now sit with graduate roles, sorted by closing date. */
export default function InternshipsPage() {
  redirect("/student/new-grad");
}
