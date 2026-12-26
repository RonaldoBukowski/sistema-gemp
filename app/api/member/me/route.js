import { NextResponse } from "next/server";
import { readState, verifyMemberToken, safeMember } from "../../../../lib/store";
export const dynamic = "force-dynamic";
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const s = await readState();
  const memberId = verifyMemberToken(body.token, s);
  if (!memberId) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const member = s.members.find((m) => m.id === memberId);
  if (!member) return NextResponse.json({ error: "Membro não encontrado." }, { status: 404 });
  const registrations = s.registrations.filter((r) => r.memberId === memberId)
    .map((r) => ({ ...r, event: s.events.find((e) => e.id === r.eventId) || null }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const charges = s.charges.filter((c) => c.memberId === memberId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const notices = s.notices.filter((n) => n.active !== false)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 10);
  return NextResponse.json({ member: safeMember(member), registrations, charges, notices });
}
