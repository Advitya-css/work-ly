import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { adminCheck, logAdminRefusal } from "@/lib/admin-auth";
import { pool } from "@/lib/db/pool";
import { randomBytes } from "crypto";

export async function POST(req: Request) {
  const { searchParams } = new URL(req.url);
  const me = await getCurrentUser();
  const check = adminCheck(searchParams.get("key"), me ? me.email : null);
  if (check !== "ok") {
    logAdminRefusal("/api/admin/generate-codes", check);
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Generate 20 new codes
    for (let i = 0; i < 20; i++) {
      const code = "BETA-" + randomBytes(4).toString("hex").toUpperCase();
      await pool.query(
        `INSERT INTO beta_codes (id, code, "isUsed") VALUES (gen_random_uuid(), $1, false)`,
        [code]
      );
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Failed to generate codes" }, { status: 500 });
  }
}
