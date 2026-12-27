import { NextResponse } from "next/server";
import { readState, checkAdmin } from "../../../../../lib/store";
import { readReceipt } from "../../../../../lib/receipts";
export const dynamic = "force-dynamic";
// Arquivo do comprovante: só o Admin autenticado acessa. O caminho
// privado no Blob nunca é exposto ao cliente.
export async function GET(req, { params }) {
  if (!(await checkAdmin(req))) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const { id } = await params;
  const s = await readState();
  const charge = s.charges.find((c) => c.id === id);
  if (!charge?.receipt?.path)
    return NextResponse.json({ error: "Comprovante não encontrado." }, { status: 404 });
  const file = await readReceipt(charge.receipt.path);
  if (!file) return NextResponse.json({ error: "Comprovante não encontrado." }, { status: 404 });
  const disposition = file.contentType === "application/pdf" ? "inline" : "inline";
  return new NextResponse(file.buffer, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `${disposition}; filename="comprovante-${charge.id}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
