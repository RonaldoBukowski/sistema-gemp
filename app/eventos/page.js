"use client";
import { useEffect, useRef, useState } from "react";
import { fmtDate, fmtTime, fmtMoney } from "../../lib/format";
const CATS = ["Todas", "Trabalhos/Umbanda", "Junta Médica", "Eventos", "Reuniões", "Cursos/Escola"];
export default function Eventos() {
  const [events, setEvents] = useState(null);
  const [cat, setCat] = useState("Todas");
  const todayRef = useRef(null);
  useEffect(() => { fetch("/api/events").then((r) => r.json()).then((d) => setEvents(d.events || [])); }, []);
  useEffect(() => {
    if (events && todayRef.current) todayRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [events]);
  if (!events) return <p className="muted">Carregando calendário…</p>;
  const list = events.filter((e) => cat === "Todas" || e.category === cat);
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  let todayMarked = false;
  return (
    <>
      <h1>Calendário de eventos</h1>
      <div className="row" style={{ justifyContent: "flex-start" }}>
        {CATS.map((c) => <button key={c} className={`chip narrow ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      <div className="timeline">
        {list.map((ev) => {
          const isFirstToday = !todayMarked && new Date(ev.startsAt) >= todayStart;
          if (isFirstToday) todayMarked = true;
          return (
            <div className="tl-item" key={ev.id} ref={isFirstToday ? todayRef : null}>
              <div className="card" style={{ margin: 0, opacity: new Date(ev.startsAt) < todayStart ? 0.55 : 1 }}>
                <div className="tl-date">{fmtDate(ev.startsAt)} · {fmtTime(ev.startsAt)}</div>
                <h3 style={{ margin: "6px 0 4px" }}><a href={`/eventos/${ev.id}`}>{ev.title}</a></h3>
                <span className="chip">{ev.category}</span>
                <span className="muted small">📍 {ev.location}{ev.price > 0 ? ` · ${fmtMoney(ev.price)}` : ""}{ev.spotsLeft !== null ? ` · ${ev.spotsLeft} vagas restantes` : ""}</span>
              </div>
            </div>
          );
        })}
        {!list.length && <p className="muted">Nenhum evento nesta categoria.</p>}
      </div>
    </>
  );
}
