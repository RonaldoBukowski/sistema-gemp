import { NextResponse } from "next/server";
import { mutateState, readState, verifyMemberToken } from "../../../../lib/store";
import { safeCharge } from "../../../../lib/contributions";
import { saveReceipt, deleteReceipt, detectReceiptType, MAX_RECEIPT_BYTES } from "../../../../lib/receipts";
export const dynamic = "force-dynamic";

// Envio de comprovante da contribuição pelo próprio membro.
// - multipart: token, chargeId, file (imagem/PDF até 5 MB) -> guardado
//   de forma privada, entra na fila de conferência do Admin.
// - JSON {token, chargeId, channel:"whatsapp"}: membro avisa que já
//   pagou e enviou o comprovante pelo WhatsApp da secretaria.
// Nos dois casos a contribuição fica "aguardando baixa" (amarelo).
export async function POST(req) {
  const contentType = req.headers.get("content-type") || "";
  let token, chargeId, channel = "app", file = null;
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Envio inválido." }, { status: 400 });
    token = form.get("token");
    chargeId = form.get("chargeId");
    file = form.get("file");
  } else {
    const body = await req.json().catch(() => ({}));
    token = body.token;
    chargeId = body.chargeId;
    channel = body.channel === "whatsapp" ? "whatsapp" : "app";
    if (channel !== "whatsapp")
      return NextResponse.json({ error: "Anexe o comprovante (imagem ou PDF)." }, { status: 400 });
  }
  const s = await readState();
  const memberId = verifyMemberToken(token, s);
  if (!memberId) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const charge = s.charges.find((c) => c.id === chargeId && c.memberId === memberId);
  if (!charge) return NextResponse.json({ error: "Contribuição não encontrada." }, { status: 404 });
  if (charge.status === "paga")
    return NextResponse.json({ error: "Esta contribuição já está confirmada." }, { status: 409 });
  if (charge.status !== "pendente")
    return NextResponse.json({ error: "Esta contribuição não está em aberto." }, { status: 409 });

  let saved = null;
  if (file) {
    if (typeof file.arrayBuffer !== "function" || !file.size)
      return NextResponse.json({ error: "Anexe o comprovante (imagem ou PDF)." }, { status: 400 });
    if (file.size > MAX_RECEIPT_BYTES)
      return NextResponse.json({ error: "Comprovante muito grande (máximo 5 MB)." }, { status: 413 });
    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectReceiptType(buffer);
    if (!detected)
      return NextResponse.json({ error: "Formato não aceito: envie imagem (JPG, PNG, WebP) ou PDF." }, { status: 415 });
    const path = await saveReceipt(charge.id, buffer, detected);
    saved = { path, contentType: detected, size: buffer.length,
      fileName: String(file.name || "comprovante").slice(0, 120) };
  }

  const previousPath = charge.receipt?.path || null;
  const result = await mutateState((state) => {
    const c = state.charges.find((x) => x.id === chargeId && x.memberId === memberId);
    if (!c || c.status !== "pendente") return null;
    c.receipt = {
      status: "aguardando",
      channel,
      path: saved?.path || null,
      contentType: saved?.contentType || null,
      size: saved?.size || null,
      fileName: saved?.fileName || null,
      uploadedAt: new Date().toISOString(),
      reviewedAt: null,
    };
    return safeCharge(c);
  });
  if (!result) {
    if (saved) await deleteReceipt(saved.path);
    return NextResponse.json({ error: "Contribuição não está mais em aberto." }, { status: 409 });
  }
  if (previousPath && previousPath !== saved?.path) await deleteReceipt(previousPath);
  return NextResponse.json({ ok: true, charge: result });
}
