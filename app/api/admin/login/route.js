import { NextResponse } from "next/server";
import { readState, checkAdmin, adminPasswordConfigured } from "../../../../lib/store";
export const dynamic = "force-dynamic";
export async function GET() {
  const s = await readState();
  return NextResponse.json({ needsSetup: !adminPasswordConfigured(s) }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const s = await readState();
  if (!adminPasswordConfigured(s))
    return NextResponse.json({ error: "Defina a senha do Admin para ativar o painel.", needsSetup: true }, { status: 409 });
  const fake = { headers: { get: (h) => (h === "x-admin-password" ? body.password : null) } };
  if (!(await checkAdmin(fake, s))) return NextResponse.json({ error: "Senha incorreta." }, { status: 401 });
  return NextResponse.json({ ok: true });
}
