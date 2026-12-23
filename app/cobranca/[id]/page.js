import { notFound } from "next/navigation";
import { readState } from "../../../lib/store";
import { pixFor } from "../../../lib/payment";
import { fmtMoney, fmtDate } from "../../../lib/format";
import PixBox from "../../../components/PixBox";
export const dynamic = "force-dynamic";
export default async function Cobranca({ params }) {
  const { id } = await params;
  const s = await readState();
  const charge = s.charges.find((c) => c.id === id);
  if (!charge) notFound();
  const member = s.members.find((m) => m.id === charge.memberId);
  const pix = charge.status === "pendente"
    ? await pixFor(s.settings, charge.amount, charge.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) : null;
  return (
    <>
      <h1>{charge.description}</h1>
      <div className="card">
        <p>{member?.name || ""}</p>
        <p>Valor: <b>{fmtMoney(charge.amount)}</b>{charge.dueDate ? ` · Vencimento: ${fmtDate(charge.dueDate)}` : ""}</p>
        <p>Situação: <span className={`badge ${charge.status}`}>{charge.status}</span></p>
        {charge.status === "paga" && <div className="success">✓ Pagamento confirmado. Obrigado!</div>}
        {charge.status === "pendente" && !pix && <div className="success">A chave Pix da casa ainda não foi configurada neste sistema — pague na secretaria/tesouraria.</div>}
      </div>
      {pix && <PixBox pix={pix} amountLabel={fmtMoney(charge.amount)} />}
    </>
  );
}
