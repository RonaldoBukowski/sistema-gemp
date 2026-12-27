import { NextResponse } from "next/server";
import { readState, verifyMemberToken, safeMember } from "../../../../lib/store";
import { isRecessEvent, duplicateHiddenIds } from "../../../../lib/format";
export const dynamic = "force-dynamic";
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const s = await readState();
  const memberId = verifyMemberToken(body.token, s);
  if (!memberId) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const member = s.members.find((m) => m.id === memberId);
  if (!member) return NextResponse.json({ error: "Membro não encontrado." }, { status: 404 });
  const registrations = s.registrations.filter((r) => r.memberId === memberId)
    .map((r) => { const ev = s.events.find((e) => e.id === r.eventId); const { googleUid, ...safeEv } = ev || {}; return { ...r, event: ev ? safeEv : null }; })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const charges = s.charges.filter((c) => c.memberId === memberId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const notices = s.notices.filter((n) => n.active !== false)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 10);
  // escala confirmada do próprio membro + avisos individuais (só os dele)
  const myShifts = (s.shifts || []).filter((sh) => sh.status === "confirmada")
    .flatMap((sh) => (sh.assignments || [])
      .filter((a) => a.memberId === memberId)
      .map((a) => {
        const ev = s.events.find((e) => e.id === a.eventId);
        if (ev && (isRecessEvent(ev, s.settings.recessDates) || duplicateHiddenIds(s.events).has(ev.id))) return null;
        return ev ? { shiftId: sh.id, month: sh.month, workerType: a.workerType,
          event: { id: ev.id, title: ev.title, startsAt: ev.startsAt, endsAt: ev.endsAt || null, location: ev.location } } : null;
      }).filter(Boolean))
    .sort((a, b) => new Date(a.event.startsAt) - new Date(b.event.startsAt));
  const memberNotices = (s.memberNotices || []).filter((n) => n.memberId === memberId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 30);
  return NextResponse.json({ member: safeMember(member), registrations, charges, notices,
    myShifts, memberNotices,
    unreadMemberNotices: memberNotices.filter((n) => !n.readAt).length });
}
