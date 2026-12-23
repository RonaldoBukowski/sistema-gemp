import { NextResponse } from "next/server";
import { readState } from "../../../../lib/store";
import { pixFor } from "../../../../lib/payment";
export const dynamic = "force-dynamic";
export async function GET(req, { params }) {
  const { codigo } = await params;
  const s = await readState();
  const reg = s.registrations.find((r) => r.code.toUpperCase() === String(codigo).toUpperCase());
  if (!reg) return NextResponse.json({ error: "Inscrição não encontrada." }, { status: 404 });
  const ev = s.events.find((e) => e.id === reg.eventId) || null;
  const pix = reg.status === "pendente" && reg.paymentMethod === "pix"
    ? await pixFor(s.settings, reg.amount, reg.code.replace(/[^A-Za-z0-9]/g, "")) : null;
  return NextResponse.json({ registration: reg, event: ev, pix, pixConfigured: Boolean(s.settings.pixKey) });
}
