import { NextResponse } from "next/server";
import { readState, publicEvent } from "../../../lib/store";
import { maybeSyncGoogleCalendar } from "../../../lib/googleCalendar";
import { isPublicEvent } from "../../../lib/format";
export const dynamic = "force-dynamic";
export async function GET() {
  await maybeSyncGoogleCalendar();
  const s = await readState();
  const events = s.events.filter((e) => isPublicEvent(e, s.events, s.settings.recessDates))
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .map((e) => publicEvent(e, s.registrations));
  return NextResponse.json({ events }, { headers: { "Cache-Control": "no-store" } });
}
