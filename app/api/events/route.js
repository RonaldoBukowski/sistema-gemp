import { NextResponse } from "next/server";
import { readState, publicEvent } from "../../../lib/store";
import { maybeSyncGoogleCalendar } from "../../../lib/googleCalendar";
export const dynamic = "force-dynamic";
export async function GET() {
  await maybeSyncGoogleCalendar();
  const s = await readState();
  const events = s.events.filter((e) => e.active !== false)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .map((e) => publicEvent(e, s.registrations));
  return NextResponse.json({ events }, { headers: { "Cache-Control": "no-store" } });
}
