import { NextResponse } from "next/server";
import { readState, checkAdmin, safeMember, safeSettings, blobConfigured } from "../../../../lib/store";
import { adminCharge } from "../../../../lib/contributions";
export const dynamic = "force-dynamic";
export async function GET(req) {
  if (!(await checkAdmin(req))) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const s = await readState();
  return NextResponse.json({
    blobConfigured: blobConfigured(),
    settings: safeSettings(s.settings),
    events: [...s.events].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)),
    members: s.members.map(safeMember),
    // cancelados ficam no estado, mas invisíveis no Admin
    charges: s.charges.filter((c) => c.status !== "cancelada")
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(adminCharge),
    registrations: [...s.registrations].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    notices: [...s.notices].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    shifts: [...(s.shifts || [])].sort((a, b) => String(b.month).localeCompare(String(a.month))),
    memberNotices: [...(s.memberNotices || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
  }, { headers: { "Cache-Control": "no-store" } });
}
