import { NextResponse } from "next/server";
import { readState, onlyDigits, verifyPassword, memberToken, safeMember } from "../../../../lib/store";
export const dynamic = "force-dynamic";
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const cpf = onlyDigits(body.cpf);
  const s = await readState();
  const member = s.members.find((m) => onlyDigits(m.cpf) === cpf && m.active !== false);
  if (!member || !verifyPassword(body.password || "", member.passwordHash))
    return NextResponse.json({ error: "CPF ou senha incorretos." }, { status: 401 });
  return NextResponse.json({ ok: true, token: memberToken(member.id, s), member: safeMember(member) });
}
