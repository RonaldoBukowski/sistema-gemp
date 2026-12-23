import { NextResponse } from "next/server";
import { checkAdmin } from "../../../../lib/store";
export const dynamic = "force-dynamic";
export async function POST(req) {
  if (!process.env.ADMIN_PASSWORD)
    return NextResponse.json({ error: "ADMIN_PASSWORD não configurada no servidor (variável de ambiente na Vercel)." }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const fake = { headers: { get: (h) => (h === "x-admin-password" ? body.password : null) } };
  if (!checkAdmin(fake)) return NextResponse.json({ error: "Senha incorreta." }, { status: 401 });
  return NextResponse.json({ ok: true });
}
