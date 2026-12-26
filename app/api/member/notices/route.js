import { NextResponse } from "next/server";
import { mutateState, readState, verifyMemberToken } from "../../../../lib/store";
export const dynamic = "force-dynamic";
// marca um aviso individual como lido (só o do próprio membro)
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const s = await readState();
  const memberId = verifyMemberToken(body.token, s);
  if (!memberId) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
  const result = await mutateState((state) => {
    const notice = (state.memberNotices || []).find((n) => n.id === body.id && n.memberId === memberId);
    if (!notice) return null;
    notice.readAt = notice.readAt || new Date().toISOString();
    return notice;
  });
  if (!result) return NextResponse.json({ error: "Aviso não encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true, notice: result });
}
