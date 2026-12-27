import { NextResponse } from "next/server";
import { readState, verifyMemberToken, safeMember, publicEvent } from "../../../../lib/store";
import { isRecessEvent, duplicateHiddenIds, isPublicEvent, currentMonthKey, monthKeyOf } from "../../../../lib/format";
import { classificationOf, contributionTypeOf, monthlyAmountFor, safeCharge } from "../../../../lib/contributions";
import { maybeSyncGoogleCalendar } from "../../../../lib/googleCalendar";
export const dynamic = "force-dynamic";
// Painel do membro: só dados do próprio membro + agenda pública do
// ano letivo (eventos sincronizados, sem recesso/duplicatas).
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  await maybeSyncGoogleCalendar().catch(() => {});
  const s = await readState();
  const memberId = verifyMemberToken(body.token, s);
  if (!memberId) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const member = s.members.find((m) => m.id === memberId);
  if (!member) return NextResponse.json({ error: "Membro não encontrado." }, { status: 404 });
  const registrations = s.registrations.filter((r) => r.memberId === memberId)
    .map((r) => { const ev = s.events.find((e) => e.id === r.eventId); const { googleUid, categoryManual, ...safeEv } = ev || {}; return { ...r, event: ev ? safeEv : null }; })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const charges = s.charges.filter((c) => c.memberId === memberId)
    .sort((a, b) => String(a.referenceMonth || a.createdAt).localeCompare(String(b.referenceMonth || b.createdAt)))
    .map(safeCharge);
  const notices = s.notices.filter((n) => n.active !== false)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 20);
  // agenda do ano letivo: eventos públicos do mês atual em diante
  const curMonth = currentMonthKey();
  const events = s.events
    .filter((e) => isPublicEvent(e, s.events, s.settings.recessDates) && monthKeyOf(e.startsAt) >= curMonth)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .map((e) => publicEvent(e, s.registrations));
  // escala confirmada do mês atual do próprio membro
  const myShifts = (s.shifts || []).filter((sh) => sh.status === "confirmada" && sh.month === curMonth)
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
  return NextResponse.json({
    member: safeMember(member),
    classification: classificationOf(member),
    contributionType: contributionTypeOf(member),
    monthlyAmount: monthlyAmountFor(member, s.settings),
    currentMonth: curMonth,
    events, registrations, charges, notices, myShifts, memberNotices,
    unreadMemberNotices: memberNotices.filter((n) => !n.readAt).length,
    settings: {
      pixConfigured: Boolean(s.settings.pixKey),
      secretaryWhatsapp: s.settings.secretaryWhatsapp || "",
      defaultContributionAmount: Number(s.settings.defaultContributionAmount) || 0,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
