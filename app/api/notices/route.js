import { NextResponse } from "next/server";
import { readState } from "../../../lib/store";
export const dynamic = "force-dynamic";
export async function GET() {
  const s = await readState();
  const notices = s.notices.filter((n) => n.active !== false)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return NextResponse.json({ notices });
}
