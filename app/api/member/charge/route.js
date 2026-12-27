import { NextResponse } from "next/server";
import { readState, verifyMemberToken } from "../../../../lib/store";
import { safeCharge, receiptWhatsAppUrl } from "../../../../lib/contributions";
import { pixFor } from "../../../../lib/payment";
import { fmtMoney } from "../../../../lib/format";
export const dynamic = "force-dynamic";
// Pix (copia-e-cola + QR) de uma contribuição do próprio membro,
// gerado sob demanda ao tocar no botão vermelho do mês.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const s = await readState();
  const memberId = verifyMemberToken(body.token, s);
  if (!memberId) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const charge = s.charges.find((c) => c.id === body.id && c.memberId === memberId);
  if (!charge) return NextResponse.json({ error: "Contribuição não encontrada." }, { status: 404 });
  const member = s.members.find((m) => m.id === memberId);
  const pix = charge.status === "pendente"
    ? await pixFor(s.settings, charge.amount, charge.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 25))
    : null;
  return NextResponse.json({
    charge: safeCharge(charge),
    pix,
    pixConfigured: Boolean(s.settings.pixKey),
    whatsappUrl: charge.referenceMonth
      ? receiptWhatsAppUrl(s.settings.secretaryWhatsapp, member?.name, charge.referenceMonth, fmtMoney(charge.amount))
      : null,
  }, { headers: { "Cache-Control": "no-store" } });
}
