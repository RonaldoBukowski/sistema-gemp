import { notFound } from "next/navigation";
import { readState } from "../../../lib/store";
import { pixFor } from "../../../lib/payment";
import { fmtDateTime, fmtMoney } from "../../../lib/format";
import PixBox from "../../../components/PixBox";
export const dynamic = "force-dynamic";
export default async function Inscricao({ params }) {
  const { codigo } = await params;
  const s = await readState();
  const reg = s.registrations.find((r) => r.code.toUpperCase() === String(codigo).toUpperCase());
  if (!reg) notFound();
  const ev = s.events.find((e) => e.id === reg.eventId);
  const pix = reg.status === "pendente" && reg.paymentMethod === "pix"
    ? await pixFor(s.settings, reg.amount, reg.code.replace(/[^A-Za-z0-9]/g, "")) : null;
  return (
    <>
      <h1>Inscrição {reg.code}</h1>
      <div className="card">
        <p><b>{ev?.title || "Evento"}</b></p>
        {ev && <p className="muted" style={{ textTransform: "capitalize" }}>{fmtDateTime(ev.startsAt)} · 📍 {ev.location}</p>}
        <p>Inscrito: {reg.name}</p>
        <p>Valor: {reg.amount > 0 ? fmtMoney(reg.amount) : "Gratuito"} · Situação: <span className={`badge ${reg.status}`}>{reg.status}</span></p>
        {reg.status === "confirmada" && <div className="success">✓ Inscrição confirmada. Guarde este código: <b>{reg.code}</b></div>}
        {reg.status === "cancelada" && <div className="error">Esta inscrição foi cancelada. Procure a secretaria se precisar de ajuda.</div>}
        {reg.status === "pendente" && reg.paymentMethod === "local" && (
          <div className="success">Inscrição registrada! Pague {fmtMoney(reg.amount)} na secretaria/recepção para confirmar. Código: <b>{reg.code}</b></div>
        )}
        {reg.status === "pendente" && reg.paymentMethod === "pix" && !pix && (
          <div className="success">Inscrição registrada! A chave Pix da casa ainda não foi configurada neste sistema — pague {fmtMoney(reg.amount)} na secretaria para confirmar. Código: <b>{reg.code}</b></div>
        )}
      </div>
      {pix && <PixBox pix={pix} amountLabel={fmtMoney(reg.amount)} />}
      <p className="muted small">Guarde o link desta página para acompanhar a confirmação.</p>
    </>
  );
}
