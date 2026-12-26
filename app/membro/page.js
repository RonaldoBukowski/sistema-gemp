"use client";
import { useEffect, useState } from "react";
import { fmtDateTime, fmtMoney, fmtDate } from "../../lib/format";
export default function Membro() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ cpf: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  async function loadMe(token) {
    const res = await fetch("/api/member/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    if (res.ok) setData(await res.json());
    else localStorage.removeItem("gemp-member-token");
    setLoading(false);
  }
  useEffect(() => {
    const token = localStorage.getItem("gemp-member-token");
    if (token) loadMe(token); else setLoading(false);
  }, []);
  async function login(e) {
    e.preventDefault(); setError("");
    const res = await fetch("/api/member/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error || "Erro ao entrar."); return; }
    localStorage.setItem("gemp-member-token", d.token);
    loadMe(d.token);
  }
  function logout() { localStorage.removeItem("gemp-member-token"); setData(null); }
  if (loading) return <p className="muted">Carregando…</p>;
  if (!data) return (
    <>
      <h1>Área do membro</h1>
      <div className="card" style={{ maxWidth: 440 }}>
        <p className="muted">Entre com o CPF e a senha cadastrados pela secretaria.</p>
        {error && <div className="error">{error}</div>}
        <form onSubmit={login}>
          <label>CPF<input required inputMode="numeric" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} placeholder="000.000.000-00" /></label>
          <label>Senha<input required type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          <button className="btn">Entrar</button>
        </form>
      </div>
    </>
  );
  const pending = data.charges.filter((c) => c.status === "pendente");
  return (
    <>
      <div className="row"><h1 className="narrow">Olá, {data.member.name.split(" ")[0]} 🙏</h1>
        <button className="btn ghost small narrow" onClick={logout}>Sair</button></div>
      {data.member.workerType && (
        <p><span className="chip">{data.member.workerType === "entidade" ? "Entidade" : "Cambão"}</span>
        <span className="muted small">tipo de trabalhador</span></p>
      )}
      {(data.memberNotices || []).length > 0 && (
        <>
          <h2>Meus avisos{data.unreadMemberNotices ? ` (${data.unreadMemberNotices} novo(s))` : ""}</h2>
          {data.memberNotices.map((n) => (
            <div className={`card ${n.readAt ? "" : "notice-unread"}`} key={n.id}>
              <b>{n.title}</b>{!n.readAt && <span className="badge atual" style={{ marginLeft: 8 }}>novo</span>}
              <p className="muted">{n.body}</p>
              <p className="muted small">{fmtDateTime(n.createdAt)}</p>
              {!n.readAt && <button className="btn ghost small" onClick={async () => {
                await fetch("/api/member/notices", { method: "POST", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ token: localStorage.getItem("gemp-member-token"), id: n.id }) });
                loadMe(localStorage.getItem("gemp-member-token"));
              }}>Marcar como lido</button>}
            </div>
          ))}
        </>
      )}
      {(data.myShifts || []).length > 0 && (
        <>
          <h2>Minha escala de trabalhos</h2>
          {data.myShifts.map((sh, i) => (
            <div className="card" key={`${sh.shiftId}-${sh.event.id}-${i}`}>
              <b>{sh.event.title}</b>
              <span className="chip" style={{ marginLeft: 8 }}>{sh.workerType === "entidade" ? "Entidade" : "Cambão"}</span>
              <br /><span className="muted small" style={{ textTransform: "capitalize" }}>{fmtDateTime(sh.event.startsAt)} · 📍 {sh.event.location}</span>
            </div>
          ))}
        </>
      )}
      {pending.length > 0 && <div className="error">Você tem {pending.length} cobrança(s) pendente(s), totalizando {fmtMoney(pending.reduce((a, c) => a + c.amount, 0))}.</div>}
      <h2>Minhas mensalidades e cobranças</h2>
      {data.charges.map((c) => (
        <div className="card" key={c.id}>
          <b>{c.description}</b> · {fmtMoney(c.amount)}{c.dueDate ? ` · vence ${fmtDate(c.dueDate)}` : ""}{" "}
          <span className={`badge ${c.status}`}>{c.status}</span>
          {c.status === "pendente" && <> · <a href={`/cobranca/${c.id}`}>Pagar via Pix →</a></>}
        </div>
      ))}
      {!data.charges.length && <p className="muted">Nenhuma cobrança registrada.</p>}
      <h2>Minhas inscrições</h2>
      {data.registrations.map((r) => (
        <div className="card" key={r.id}>
          <b>{r.event?.title || "Evento"}</b>
          {r.event && <span className="muted small" style={{ textTransform: "capitalize" }}> · {fmtDateTime(r.event.startsAt)}</span>}
          <br />Código {r.code} · {r.amount > 0 ? fmtMoney(r.amount) : "Gratuito"} · <span className={`badge ${r.status}`}>{r.status}</span>{" "}
          <a href={`/inscricao/${r.code}`}>Detalhes →</a>
        </div>
      ))}
      {!data.registrations.length && <p className="muted">Nenhuma inscrição ainda. Veja o <a href="/eventos">calendário</a>.</p>}
      <h2>Avisos</h2>
      {data.notices.map((n) => (
        <div className="card" key={n.id}><span className="chip">{n.sector}</span><b>{n.title}</b><p className="muted">{n.body}</p></div>
      ))}
    </>
  );
}
