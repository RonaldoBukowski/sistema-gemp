import { NextResponse } from "next/server";
import { mutateState, uid, confirmationCode, onlyDigits, verifyMemberToken } from "../../../lib/store";
import { isPublicEvent } from "../../../lib/format";
export const dynamic = "force-dynamic";
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  const whatsapp = onlyDigits(body.whatsapp);
  const email = String(body.email || "").trim();
  const paymentMethod = body.paymentMethod === "local" ? "local" : "pix";
  if (!body.eventId || name.length < 3 || whatsapp.length < 10)
    return NextResponse.json({ error: "Informe nome e WhatsApp válidos." }, { status: 400 });
  try {
    const reg = await mutateState((s) => {
      const memberId = verifyMemberToken(body.memberToken, s);
      const ev = s.events.find((e) => e.id === body.eventId && isPublicEvent(e, s.events, s.settings.recessDates));
      if (!ev) throw Object.assign(new Error("Evento não encontrado."), { status: 404 });
      const taken = s.registrations.filter((r) => r.eventId === ev.id && r.status !== "cancelada").length;
      if (ev.capacity > 0 && taken >= ev.capacity)
        throw Object.assign(new Error("Vagas esgotadas para este evento."), { status: 409 });
      const dup = s.registrations.find((r) => r.eventId === ev.id && r.status !== "cancelada" && onlyDigits(r.whatsapp) === whatsapp);
      if (dup) return { ...dup, duplicated: true };
      const free = !ev.price || Number(ev.price) <= 0;
      const registration = {
        id: uid("ins_"), code: confirmationCode(), eventId: ev.id,
        memberId: memberId || null, name, whatsapp, email,
        paymentMethod: free ? "gratuito" : paymentMethod,
        amount: free ? 0 : Number(ev.price),
        status: free ? "confirmada" : "pendente",
        createdAt: new Date().toISOString(), paidAt: null,
      };
      s.registrations.push(registration);
      return registration;
    });
    return NextResponse.json({ ok: true, code: reg.code, duplicated: Boolean(reg.duplicated) });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
