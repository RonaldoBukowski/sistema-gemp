import { NextResponse } from "next/server";
import { readState, publicEvent } from "../../../../lib/store";
import { isPublicEvent } from "../../../../lib/format";
export const dynamic = "force-dynamic";
export async function GET(req, { params }) {
  const { id } = await params;
  const s = await readState();
  const ev = s.events.find((e) => e.id === id && isPublicEvent(e, s.events, s.settings.recessDates));
  if (!ev) return NextResponse.json({ error: "Evento não encontrado." }, { status: 404 });
  return NextResponse.json({ event: publicEvent(ev, s.registrations), pixConfigured: Boolean(s.settings.pixKey) });
}
