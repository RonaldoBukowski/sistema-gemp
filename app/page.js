import { readState, publicEvent } from "../lib/store";
import { maybeSyncGoogleCalendar } from "../lib/googleCalendar";
import { fmtDateTime, fmtMoney, groupEventsByMonth, isPublicEvent } from "../lib/format";
export const dynamic = "force-dynamic";
export default async function Home() {
  await maybeSyncGoogleCalendar();
  const s = await readState();
  const upcoming = s.events.filter((e) => isPublicEvent(e, s.events, s.settings.recessDates) && new Date(e.startsAt) >= new Date(Date.now() - 86400000))
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)).slice(0, 6)
    .map((e) => publicEvent(e, s.registrations));
  const notices = s.notices.filter((n) => n.active !== false)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 3);
  return (
    <>
      <section className="hero">
        <h1 className="sr-only">Grupo Espírita Mensageiros da Paz</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hero-logo" src="/logo-gemp.png" alt="Grupo Espírita Mensageiros da Paz" width={1100} height={602} />
        <p className="hero-meta">Alvorada/RS · desde 2001</p>
        <p>Acompanhe os eventos e contribuições como membro de nossa casa.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <a className="btn narrow" href="/eventos">📅 Calendário de eventos</a>
          <a className="btn ghost narrow" href="/membro">Área do membro</a>
        </div>
      </section>
      <h2>Próximos eventos</h2>
      {groupEventsByMonth(upcoming).map((g) => (
        <section key={g.key} className="month-section">
          <div className="month-head">
            <h2 style={{ fontSize: 20 }}>{g.label}</h2>
            {g.isCurrent && <span className="badge atual">Mês atual</span>}
            <span className="count">{g.events.length} {g.events.length === 1 ? "evento" : "eventos"}</span>
          </div>
          <div className="grid">
            {g.events.map((ev) => (
          <div className="card" key={ev.id}>
            <span className="chip">{ev.category}</span>
            <h3 style={{ margin: "8px 0 4px" }}>{ev.title}</h3>
            <p className="muted small" style={{ textTransform: "capitalize" }}>{fmtDateTime(ev.startsAt)}<br />📍 {ev.location}</p>
            {(ev.price > 0 || ev.spotsLeft !== null) && <p>{ev.price > 0 ? fmtMoney(ev.price) : ""}{ev.price > 0 && ev.spotsLeft !== null ? " · " : ""}{ev.spotsLeft !== null ? `${ev.spotsLeft} vagas` : ""}</p>}
            <a className="btn small" href={`/eventos/${ev.id}`}>Ver</a>
          </div>
            ))}
          </div>
        </section>
      ))}
      {!upcoming.length && <p className="muted">Nenhum evento próximo no momento.</p>}
      <h2>Avisos recentes</h2>
      {notices.map((n) => (
        <div className="card" key={n.id}>
          <span className="chip">{n.sector}</span><b>{n.title}</b>
          <p className="muted">{n.body}</p>
        </div>
      ))}
      <p><a href="/avisos">Ver todos os avisos →</a></p>
    </>
  );
}
