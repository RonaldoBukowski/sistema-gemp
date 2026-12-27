import { notFound } from "next/navigation";
import { readState, publicEvent } from "../../../lib/store";
import { fmtDateTime, fmtMoney, isPublicEvent } from "../../../lib/format";
import RegisterForm from "../../../components/RegisterForm";
export const dynamic = "force-dynamic";
export default async function EventoDetalhe({ params }) {
  const { id } = await params;
  const s = await readState();
  const found = s.events.find((e) => e.id === id && isPublicEvent(e, s.events, s.settings.recessDates));
  if (!found) notFound();
  const ev = publicEvent(found, s.registrations);
  return (
    <>
      <p><a href="/eventos">← Calendário</a></p>
      <span className="chip">{ev.category}</span>
      <h1>{ev.title}</h1>
      <div className="card">
        <p style={{ textTransform: "capitalize" }}>📅 {fmtDateTime(ev.startsAt)}{ev.endsAt ? ` até ${fmtDateTime(ev.endsAt)}` : ""}</p>
        <p>📍 {ev.location}</p>
        {(ev.price > 0 || ev.capacity > 0) && <p>{ev.price > 0 ? `💰 ${fmtMoney(ev.price)}` : ""}{ev.price > 0 && ev.capacity > 0 ? " · " : ""}{ev.capacity > 0 ? `${ev.spotsLeft} de ${ev.capacity} vagas restantes` : ""}</p>}
        {ev.description && <p className="muted">{ev.description}</p>}
      </div>
      <div className="card"><RegisterForm event={ev} /></div>
      <p className="muted small">Compartilhe este evento: copie o endereço desta página e envie pelo WhatsApp.</p>
    </>
  );
}
