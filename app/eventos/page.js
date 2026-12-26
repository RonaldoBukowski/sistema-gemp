"use client";
import { useEffect, useRef, useState } from "react";
import { fmtDate, fmtTime, fmtMoney, groupEventsByMonth, dayKeyOf } from "../../lib/format";
const CATS = ["Todas", "Trabalhos/Umbanda", "Junta Médica", "Eventos", "Reuniões", "Cursos/Escola"];
export default function Eventos() {
  const [events, setEvents] = useState(null);
  const [cat, setCat] = useState("Todas");
  const [search, setSearch] = useState("");
  const todayRef = useRef(null);
  useEffect(() => { fetch("/api/events").then((r) => r.json()).then((d) => setEvents(d.events || [])); }, []);
  useEffect(() => {
    if (events && todayRef.current) todayRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [events]);
  if (!events) return <p className="muted">Carregando calendário…</p>;
  const q = search.trim().toLowerCase();
  const list = events.filter((e) =>
    (cat === "Todas" || e.category === cat) &&
    (!q || `${e.title} ${e.location || ""} ${e.description || ""}`.toLowerCase().includes(q)));
  const groups = groupEventsByMonth(list);
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  let todayMarked = false;
  return (
    <>
      <h1>Calendário de eventos</h1>
      <label>Buscar<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por título, local…" /></label>
      <div className="row" style={{ justifyContent: "flex-start" }}>
        {CATS.map((c) => <button key={c} className={`chip narrow ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      {groups.length > 1 && (
        <div className="month-shortcuts">
          <span className="muted small">Meses:</span>
          {groups.map((g) => (
            <button key={g.key} className="chip narrow"
              onClick={() => document.getElementById(`mes-${g.key}`)?.scrollIntoView({ behavior: "smooth" })}>
              {g.label}
            </button>
          ))}
        </div>
      )}
      {groups.map((g) => {
        let lastDay = "";
        return (
          <section key={g.key} id={`mes-${g.key}`} className="month-section">
            <div className="month-head">
              <h2>{g.label}</h2>
              {g.isCurrent && <span className="badge atual">Mês atual</span>}
              <span className="count">{g.events.length} {g.events.length === 1 ? "evento" : "eventos"}</span>
            </div>
            <div className="timeline">
              {g.events.map((ev) => {
                const isFirstToday = !todayMarked && new Date(ev.startsAt) >= todayStart;
                if (isFirstToday) todayMarked = true;
                const day = dayKeyOf(ev.startsAt);
                const showDay = day !== lastDay;
                lastDay = day;
                return (
                  <div key={ev.id}>
                    {showDay && <div className="day-head">{fmtDate(ev.startsAt)}</div>}
                    <div className="tl-item" ref={isFirstToday ? todayRef : null}>
                      <div className="card" style={{ margin: 0, opacity: new Date(ev.startsAt) < todayStart ? 0.55 : 1 }}>
                        <div className="tl-date">{fmtDate(ev.startsAt)} · {fmtTime(ev.startsAt)}</div>
                        <h3 style={{ margin: "6px 0 4px" }}><a href={`/eventos/${ev.id}`}>{ev.title}</a></h3>
                        <span className="chip">{ev.category}</span>
                        <span className="muted small">📍 {ev.location}{ev.price > 0 ? ` · ${fmtMoney(ev.price)}` : ""}{ev.spotsLeft !== null ? ` · ${ev.spotsLeft} vagas restantes` : ""}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {!list.length && <p className="muted">Nenhum evento encontrado.</p>}
    </>
  );
}
