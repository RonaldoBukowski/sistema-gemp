"use client";
import { useEffect, useMemo, useState } from "react";
import { fmtDateTime, fmtMoney, fmtDate, fmtTime, groupEventsByMonth, monthLabel, currentMonthKey } from "../../lib/format";
import { contributionMonthStatus, schoolYearMonths } from "../../lib/contributions";
import PixBox from "../../components/PixBox";

const CATS = ["Todas", "Trabalhos/Umbanda", "Junta Médica", "Eventos", "Reuniões", "Cursos/Escola"];
const TABS = ["Resumo", "Eventos", "Escalas", "Contribuições", "Avisos", "Inscrições"];
const MONTH_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const STATUS_LABEL = {
  pago: "pago ✓",
  aguardando: "aguardando baixa",
  aberto: "em aberto",
  futuro: "a vencer",
  "sem-lancamento": "sem lançamento",
};

export default function Membro() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ cpf: "", password: "" });
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("Resumo");
  const [cat, setCat] = useState("Todas");
  const [year, setYear] = useState(Number(currentMonthKey().slice(0, 4)));
  const [openMonth, setOpenMonth] = useState(null); // mês aberto no detalhe Pix
  const [pixData, setPixData] = useState(null);
  const [sending, setSending] = useState(false);

  const token = () => localStorage.getItem("gemp-member-token");
  async function loadMe(tk) {
    const res = await fetch("/api/member/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: tk }) });
    if (res.ok) setData(await res.json());
    else localStorage.removeItem("gemp-member-token");
    setLoading(false);
  }
  useEffect(() => {
    const tk = token();
    if (tk) loadMe(tk); else setLoading(false);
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

  const chargesByMonth = useMemo(() => {
    const map = {};
    for (const c of data?.charges || []) {
      if (c.referenceMonth && c.status !== "cancelada") map[c.referenceMonth] = c;
    }
    return map;
  }, [data]);

  if (loading) return <p className="muted">Carregando…</p>;
  if (!data) return (
    <>
      <h1>Painel do membro</h1>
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

  const curMonth = data.currentMonth || currentMonthKey();
  const monthEvents = (data.events || []).filter((e) => e.startsAt && monthKey(e.startsAt) === curMonth);
  const openCharges = data.charges.filter((c) => c.status === "pendente" &&
    c.receipt?.status !== "aguardando" &&
    (!c.referenceMonth || c.referenceMonth <= curMonth));
  const awaiting = data.charges.filter((c) => c.status === "pendente" && c.receipt?.status === "aguardando");
  const otherCharges = data.charges.filter((c) => !c.referenceMonth && c.status !== "cancelada");

  function monthKey(iso) {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" })
      .formatToParts(new Date(iso));
    const o = Object.fromEntries(p.map((x) => [x.type, x.value]));
    return `${o.year}-${o.month}`;
  }

  async function openCharge(month, charge) {
    setError(""); setMsg("");
    if (openMonth === month) { setOpenMonth(null); setPixData(null); return; }
    setOpenMonth(month); setPixData(null);
    if (!charge || charge.status !== "pendente") return;
    const res = await fetch("/api/member/charge", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token(), id: charge.id }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error || "Erro ao gerar o Pix."); return; }
    setPixData(d);
  }
  async function uploadReceipt(charge, file) {
    if (!file) return;
    setSending(true); setError(""); setMsg("");
    const fd = new FormData();
    fd.append("token", token());
    fd.append("chargeId", charge.id);
    fd.append("file", file);
    const res = await fetch("/api/member/receipt", { method: "POST", body: fd });
    const d = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) { setError(d.error || "Erro ao enviar o comprovante."); return; }
    setMsg("Comprovante enviado! Aguardando a baixa da secretaria.");
    setOpenMonth(null); setPixData(null);
    loadMe(token());
  }
  async function markWhatsappSent(charge) {
    setSending(true); setError(""); setMsg("");
    const res = await fetch("/api/member/receipt", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token(), chargeId: charge.id, channel: "whatsapp" }) });
    const d = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) { setError(d.error || "Erro ao registrar."); return; }
    setMsg("Registrado! Aguardando a baixa da secretaria.");
    setOpenMonth(null); setPixData(null);
    loadMe(token());
  }
  async function markNoticeRead(n) {
    await fetch("/api/member/notices", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token(), id: n.id }) });
    loadMe(token());
  }

  const eventGroups = groupEventsByMonth((data.events || [])
    .filter((e) => cat === "Todas" || e.category === cat));

  return (
    <>
      <div className="row"><h1 className="narrow">Painel do membro</h1>
        <button className="btn ghost small narrow" onClick={logout}>Sair</button></div>
      <div className="card member-classification">
        <b>Olá, {data.member.name.split(" ")[0]} 🙏</b>
        <span className="classification-badge">{data.classification}</span>
        {data.monthlyAmount > 0 && <span className="muted small">contribuição mensal de {fmtMoney(data.monthlyAmount)}</span>}
        {data.member.workerType && (
          <span className="chip">{data.member.workerType === "entidade" ? "Entidade" : "Cambão"}</span>
        )}
      </div>
      {error && <div className="error">{error}</div>}
      {msg && <div className="success">{msg}</div>}
      <div className="tabs">{TABS.map((t) => (
        <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
          {t}{t === "Avisos" && data.unreadMemberNotices ? ` (${data.unreadMemberNotices})` : ""}
        </button>
      ))}</div>

      {tab === "Resumo" && (
        <>
          <h2>{monthLabel(curMonth)}</h2>
          {openCharges.length ? (
            <div className="error">Você tem {openCharges.length} contribuição(ões) em aberto,
              totalizando {fmtMoney(openCharges.reduce((a, c) => a + c.amount, 0))}.{" "}
              <button className="btn small" onClick={() => setTab("Contribuições")}>Ver contribuições</button></div>
          ) : awaiting.length ? (
            <div className="success">Comprovante enviado — aguardando a baixa da secretaria. Sem outras pendências.</div>
          ) : (
            <div className="success">Sem pendências ✓ Suas contribuições estão em dia.</div>
          )}
          <h3>Eventos do mês atual</h3>
          {monthEvents.map((ev) => (
            <div className="card" key={ev.id}>
              <b><a href={`/eventos/${ev.id}`}>{ev.title}</a></b> <span className="chip">{ev.category}</span>
              <br /><span className="muted small" style={{ textTransform: "capitalize" }}>
                {fmtDate(ev.startsAt)} · {fmtTime(ev.startsAt)} · 📍 {ev.location}</span>
            </div>
          ))}
          {!monthEvents.length && <p className="muted">Nenhum evento neste mês.</p>}
        </>
      )}

      {tab === "Eventos" && (
        <>
          <p className="muted small">Agenda do ano letivo, sincronizada com a agenda da casa.</p>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            {CATS.map((c) => <button key={c} className={`chip narrow ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
          </div>
          {eventGroups.map((g) => (
            <section key={g.key} className="month-section">
              <div className="month-head"><h2>{g.label}</h2>
                {g.isCurrent && <span className="badge atual">Mês atual</span>}
                <span className="count">{g.events.length} {g.events.length === 1 ? "evento" : "eventos"}</span></div>
              {g.events.map((ev) => (
                <div className="card" key={ev.id}>
                  <b><a href={`/eventos/${ev.id}`}>{ev.title}</a></b> <span className="chip">{ev.category}</span>
                  {ev.source === "google" && <span className="chip">Google Agenda</span>}
                  <br /><span className="muted small" style={{ textTransform: "capitalize" }}>
                    {fmtDate(ev.startsAt)} · {fmtTime(ev.startsAt)} · 📍 {ev.location}</span>
                </div>
              ))}
            </section>
          ))}
          {!eventGroups.length && <p className="muted">Nenhum evento encontrado.</p>}
        </>
      )}

      {tab === "Escalas" && (
        <>
          <h2>Minha escala — {monthLabel(curMonth)}</h2>
          {(data.myShifts || []).map((sh, i) => (
            <div className="card" key={`${sh.shiftId}-${sh.event.id}-${i}`}>
              <b>{sh.event.title}</b>
              <span className="chip" style={{ marginLeft: 8 }}>{sh.workerType === "entidade" ? "Entidade" : "Cambão"}</span>
              <br /><span className="muted small" style={{ textTransform: "capitalize" }}>
                {fmtDateTime(sh.event.startsAt)} · 📍 {sh.event.location}</span>
            </div>
          ))}
          {!(data.myShifts || []).length && (
            <p className="muted">Você não está escalado(a) neste mês, ou a escala ainda não foi confirmada pela coordenação.</p>
          )}
        </>
      )}

      {tab === "Contribuições" && (
        <>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button className="chip narrow" onClick={() => setYear(year - 1)}>← {year - 1}</button>
            <b className="narrow">Ano letivo {year}</b>
            <button className="chip narrow" onClick={() => setYear(year + 1)}>{year + 1} →</button>
          </div>
          {data.contributionType === "nao_pagante" && (
            <p className="muted">Sua classificação é {data.classification}: não há contribuição mensal para você.</p>
          )}
          <div className="contribution-grid">
            {schoolYearMonths(year).map((month) => {
              const charge = chargesByMonth[month];
              const status = contributionMonthStatus(charge, month, curMonth);
              const amount = charge?.amount ?? (status === "sem-lancamento" ? data.monthlyAmount : 0);
              return (
                <button key={month} type="button"
                  className={`contribution-month ${status} ${openMonth === month ? "open" : ""}`}
                  onClick={() => charge && openCharge(month, charge)}
                  disabled={!charge}>
                  <span className="cm-month">{MONTH_SHORT[Number(month.slice(5)) - 1]}</span>
                  <span className="cm-year">{month.slice(0, 4)}</span>
                  <span className="cm-amount">{amount > 0 ? fmtMoney(amount) : "—"}</span>
                  <span className="cm-status">{STATUS_LABEL[status]}</span>
                </button>
              );
            })}
          </div>
          <p className="muted small">
            <span className="legend-dot pago" /> pago · <span className="legend-dot aberto" /> em aberto (toque para pagar no Pix) ·{" "}
            <span className="legend-dot aguardando" /> aguardando baixa · <span className="legend-dot futuro" /> a vencer/sem lançamento
          </p>

          {openMonth && chargesByMonth[openMonth] && (() => {
            const charge = chargesByMonth[openMonth];
            const status = contributionMonthStatus(charge, openMonth, curMonth);
            return (
              <div className="card">
                <h3>Contribuição de {monthLabel(openMonth)} — {fmtMoney(charge.amount)}</h3>
                <p className="muted small">Situação: {STATUS_LABEL[status]}
                  {charge.dueDate ? ` · vencimento ${fmtDate(charge.dueDate)}` : ""}</p>
                {status === "pago" && <div className="success">✓ Pagamento confirmado. Obrigado!</div>}
                {status === "aguardando" && (
                  <div className="success">Comprovante enviado
                    {charge.receipt?.channel === "whatsapp" ? " pelo WhatsApp" : " pelo aplicativo"} —
                    aguardando a baixa da secretaria. Você recebe um aviso aqui quando confirmar.</div>
                )}
                {(status === "aberto" || status === "futuro") && (
                  <>
                    {pixData?.pix
                      ? <PixBox pix={pixData.pix} amountLabel={fmtMoney(charge.amount)} />
                      : pixData && !pixData.pixConfigured
                        ? <div className="success">A chave Pix da casa ainda não foi configurada neste sistema — pague na secretaria/tesouraria.</div>
                        : <p className="muted">Gerando Pix…</p>}
                    <h4>Já pagou? Envie o comprovante</h4>
                    <label>Enviar comprovante pelo aplicativo (imagem ou PDF, até 5 MB)
                      <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
                        disabled={sending}
                        onChange={(e) => uploadReceipt(charge, e.target.files?.[0])} /></label>
                    {pixData?.whatsappUrl && (
                      <div className="row">
                        <a className="btn ghost narrow" href={pixData.whatsappUrl} target="_blank" rel="noreferrer">
                          Enviar comprovante pelo WhatsApp</a>
                        <button className="btn narrow" disabled={sending}
                          onClick={() => markWhatsappSent(charge)}>
                          Já paguei e enviei o comprovante</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {otherCharges.length > 0 && (
            <>
              <h3>Outras contribuições</h3>
              {otherCharges.map((c) => (
                <div className="card" key={c.id}>
                  <b>{c.description}</b> · {fmtMoney(c.amount)}
                  {c.dueDate ? ` · vence ${fmtDate(c.dueDate)}` : ""}{" "}
                  <span className={`badge ${c.status}`}>{c.status}</span>
                  {c.status === "pendente" && <> · <a href={`/cobranca/${c.id}`}>Pagar via Pix →</a></>}
                </div>
              ))}
            </>
          )}
        </>
      )}

      {tab === "Avisos" && (
        <>
          {(data.memberNotices || []).map((n) => (
            <div className={`card ${n.readAt ? "" : "notice-unread"}`} key={n.id}>
              <b>{n.title}</b>{!n.readAt && <span className="badge atual" style={{ marginLeft: 8 }}>novo</span>}
              <p className="muted">{n.body}</p>
              <p className="muted small">{fmtDateTime(n.createdAt)}</p>
              {!n.readAt && <button className="btn ghost small" onClick={() => markNoticeRead(n)}>Marcar como lido</button>}
            </div>
          ))}
          <h3>Avisos internos</h3>
          {data.notices.map((n) => (
            <div className="card" key={n.id}><span className="chip">{n.sector}</span><b>{n.title}</b>
              <p className="muted">{n.body}</p></div>
          ))}
          {!data.notices.length && !(data.memberNotices || []).length && <p className="muted">Nenhum aviso.</p>}
        </>
      )}

      {tab === "Inscrições" && (
        <>
          {data.registrations.map((r) => (
            <div className="card" key={r.id}>
              <b>{r.event?.title || "Evento"}</b>
              {r.event && <span className="muted small" style={{ textTransform: "capitalize" }}> · {fmtDateTime(r.event.startsAt)}</span>}
              <br />Código {r.code} · {r.amount > 0 ? fmtMoney(r.amount) : "Gratuito"} · <span className={`badge ${r.status}`}>{r.status}</span>{" "}
              <a href={`/inscricao/${r.code}`}>Detalhes →</a>
            </div>
          ))}
          {!data.registrations.length && <p className="muted">Nenhuma inscrição ainda. Veja a aba Eventos.</p>}
        </>
      )}
    </>
  );
}
