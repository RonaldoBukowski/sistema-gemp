import { NextResponse } from "next/server";
import { readState, safeMember } from "../../../../lib/store";
import { pixFor } from "../../../../lib/payment";
import { safeCharge } from "../../../../lib/contributions";
export const dynamic = "force-dynamic";
export async function GET(req, { params }) {
  const { id } = await params;
  const s = await readState();
  const charge = s.charges.find((c) => c.id === id);
  if (!charge) return NextResponse.json({ error: "Contribuição não encontrada." }, { status: 404 });
  const member = s.members.find((m) => m.id === charge.memberId);
  const pix = charge.status === "pendente" ? await pixFor(s.settings, charge.amount, charge.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) : null;
  return NextResponse.json({ charge: safeCharge(charge), memberName: member?.name || "", pix, pixConfigured: Boolean(s.settings.pixKey) });
}
