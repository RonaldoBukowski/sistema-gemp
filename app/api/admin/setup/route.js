import { NextResponse } from "next/server";
import { mutateState, hashPassword, adminPasswordConfigured } from "../../../../lib/store";
export const dynamic = "force-dynamic";
// Define a senha do Admin uma única vez, só quando nenhuma existe
// (nem ADMIN_PASSWORD no servidor, nem hash salvo). Guarda só o hash.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const password = String(body.password || "");
  if (password.length < 8)
    return NextResponse.json({ error: "A senha precisa ter pelo menos 8 caracteres." }, { status: 400 });
  if (password !== String(body.confirm || ""))
    return NextResponse.json({ error: "A confirmação não confere com a senha." }, { status: 400 });
  try {
    await mutateState((s) => {
      if (adminPasswordConfigured(s))
        throw Object.assign(new Error("A senha do Admin já foi definida."), { status: 409 });
      s.settings = { ...s.settings, adminPasswordHash: hashPassword(password) };
    });
  } catch (err) {
    return NextResponse.json({ error: err.message || "Erro ao definir a senha." }, { status: err.status || 500 });
  }
  return NextResponse.json({ ok: true });
}
