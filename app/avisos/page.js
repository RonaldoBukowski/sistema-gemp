"use client";
import { useEffect, useState } from "react";
import { fmtDate } from "../../lib/format";
const SECTORS = ["Todos", "Secretaria", "Tesouraria", "Coordenação"];
export default function Avisos() {
  const [notices, setNotices] = useState(null);
  const [sector, setSector] = useState("Todos");
  useEffect(() => { fetch("/api/notices").then((r) => r.json()).then((d) => setNotices(d.notices || [])); }, []);
  if (!notices) return <p className="muted">Carregando avisos…</p>;
  const list = notices.filter((n) => sector === "Todos" || n.sector === sector);
  return (
    <>
      <h1>Mural de avisos</h1>
      <div className="row" style={{ justifyContent: "flex-start" }}>
        {SECTORS.map((s) => <button key={s} className={`chip narrow ${sector === s ? "on" : ""}`} onClick={() => setSector(s)}>{s}</button>)}
      </div>
      {list.map((n) => (
        <div className="card" key={n.id}>
          <span className="chip">{n.sector}</span><span className="muted small">{fmtDate(n.createdAt)}</span>
          <h3 style={{ margin: "8px 0 4px" }}>{n.title}</h3>
          <p className="muted" style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>
        </div>
      ))}
      {!list.length && <p className="muted">Nenhum aviso neste setor.</p>}
    </>
  );
}
