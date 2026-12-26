"use client";
import { useEffect, useMemo, useState } from "react";
import { fmtDateTime, fmtMoney, fmtDate, toLocalInputValue } from "../../lib/format";
const CATS = ["Trabalhos/Umbanda", "Junta Médica", "Eventos", "Reuniões", "Cursos/Escola"];
const SECTORS = ["Secretaria", "Tesouraria", "Coordenação"];
const TABS = ["Resumo", "Eventos", "Inscrições", "Membros", "Cobranças", "Avisos", "Configurações"];

export default function Admin() {
  const [password, setPassword] = useState("");
  const [authed, setAuthed] = useState(false);
  const [state, setState] = useState(null);
  const [tab, setTab] = useState("Resumo");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [evForm, setEvForm] = useState({ title: "", category: "Eventos", startsAt: "", endsAt: "", location: "GEMP — Alvorada/RS", description: "", capacity: 0, price: 0 });
  const [memForm, setMemForm] = useState({ name: "", cpf: "", whatsapp: "", email: "", group: "", password: "" });
  const [chargeForm, setChargeForm] = useState({ description: "Mensalidade", amount: "", dueDate: "", memberId: "", allMembers: false });
  const [noticeForm, setNoticeForm] = useState({ sector: "Secretaria", title: "", body: "" });
  const [settingsForm, setSettingsForm] = useState(null);
  const [googleForm, setGoogleForm] = useState({ url: "", category: "Trabalhos/Umbanda" });
  const [syncing, setSyncing] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [setupForm, setSetupForm] = useState({ password: "", confirm: "" });

  async function load(pw) {
    const res = await fetch("/api/admin/state", { headers: { "x-admin-password": pw } });
    if (!res.ok) return false;
    const d = await res.json();
    setState(d); setSettingsForm(d.settings); setAuthed(true);
    setGoogleForm((f) => ({ ...f, category: d.settings.googleCalendarCategory || "Trabalhos/Umbanda" }));
    return true;
  }
  useEffect(() => {
    const saved = sessionStorage.getItem("gemp-admin-password");
    if (saved) { setPassword(saved); load(saved); }
    fetch("/api/admin/login").then((r) => r.json()).then((d) => setNeedsSetup(Boolean(d.needsSetup))).catch(() => {});
  }, []);
  async function setup(e) {
    e.preventDefault(); setError("");
    if (setupForm.password.length < 8) { setError("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (setupForm.password !== setupForm.confirm) { setError("A confirmação não confere com a senha."); return; }
    const res = await fetch("/api/admin/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(setupForm) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error || "Erro ao definir a senha."); return; }
    setNeedsSetup(false); setPassword(setupForm.password);
    sessionStorage.setItem("gemp-admin-password", setupForm.password);
    setSetupForm({ password: "", confirm: "" });
    load(setupForm.password);
  }
  async function login(e) {
    e.preventDefault(); setError("");
    const res = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error || "Erro ao entrar."); return; }
    sessionStorage.setItem("gemp-admin-password", password);
    load(password);
  }
  async function action(name, data, okMsg) {
    setError(""); setMsg("");
    const res = await fetch("/api/admin/action", { method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-password": password },
      body: JSON.stringify({ action: name, data }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error || "Erro."); return null; }
    if (okMsg) setMsg(okMsg);
    await load(password);
    return d;
  }
  function downloadCsv(filename, rows) {
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  const report = useMemo(() => {
    if (!state) return null;
    const paidRegs = state.registrations.filter((r) => r.status === "confirmada");
    const paidCharges = state.charges.filter((c) => c.status === "paga");
    const byEvent = {};
    paidRegs.forEach((r) => { byEvent[r.eventId] = (byEvent[r.eventId] || 0) + r.amount; });
    const byMonth = {};
    [...paidRegs.map((r) => ({ d: r.paidAt || r.createdAt, v: r.amount })),
     ...paidCharges.map((c) => ({ d: c.paidAt || c.createdAt, v: c.amount }))]
      .forEach(({ d, v }) => { const k = String(d).slice(0, 7); byMonth[k] = (byMonth[k] || 0) + v; });
    return {
      totalEvents: paidRegs.reduce((a, r) => a + r.amount, 0),
      totalCharges: paidCharges.reduce((a, c) => a + c.amount, 0),
      pendingRegs: state.registrations.filter((r) => r.status === "pendente"),
      pendingCharges: state.charges.filter((c) => c.status === "pendente"),
      byEvent, byMonth,
    };
  }, [state]);

  if (!authed) return (
    <>
      <h1>Painel administrativo</h1>
      <div className="card" style={{ maxWidth: 420 }}>
        {error && <div className="error">{error}</div>}
        {needsSetup ? (
          <form onSubmit={setup}>
            <h2>Definir senha do Admin</h2>
            <p className="muted small">Primeiro acesso: crie a senha do painel (mínimo 8 caracteres). Ela fica guardada de forma protegida e será pedida nos próximos acessos.</p>
            <label>Nova senha<input type="password" required minLength={8} autoComplete="new-password" value={setupForm.password} onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })} /></label>
            <label>Confirmar senha<input type="password" required minLength={8} autoComplete="new-password" value={setupForm.confirm} onChange={(e) => setSetupForm({ ...setupForm, confirm: e.target.value })} /></label>
            <button className="btn">Definir senha e entrar</button>
          </form>
        ) : (
          <form onSubmit={login}>
            <label>Senha do admin<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <button className="btn">Entrar</button>
          </form>
        )}
      </div>
    </>
  );
  if (!state) return <p className="muted">Carregando…</p>;
  const eventTitle = (id) => state.events.find((e) => e.id === id)?.title || "(evento removido)";
  const memberName = (id) => state.members.find((m) => m.id === id)?.name || "(membro removido)";

  return (
    <>
      <h1>Painel administrativo</h1>
      {!state.blobConfigured && <div className="error">⚠️ Vercel Blob não configurado: os dados estão só em memória e serão perdidos ao reiniciar. Conecte um Blob store privado ao projeto (veja o README).</div>}
      {!state.settings.pixKey && <div className="error">⚠️ Chave Pix não cadastrada: os links de pagamento mostram instrução de pagar na secretaria. Cadastre em Configurações.</div>}
      {error && <div className="error">{error}</div>}
      {msg && <div className="success">{msg}</div>}
      <div className="tabs">{TABS.map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === "Resumo" && report && (
        <>
          <div className="grid">
            <div className="card"><b>Arrecadação em eventos</b><h2>{fmtMoney(report.totalEvents)}</h2></div>
            <div className="card"><b>Mensalidades/cobranças pagas</b><h2>{fmtMoney(report.totalCharges)}</h2></div>
            <div className="card"><b>Pendências</b><h2>{fmtMoney(report.pendingRegs.reduce((a, r) => a + r.amount, 0) + report.pendingCharges.reduce((a, c) => a + c.amount, 0))}</h2>
              <p className="muted small">{report.pendingRegs.length} inscrições · {report.pendingCharges.length} cobranças</p></div>
            <div className="card"><b>Membros ativos</b><h2>{state.members.filter((m) => m.active !== false).length}</h2></div>
          </div>
          <h3>Arrecadação por mês</h3>
          <table><tbody>{Object.entries(report.byMonth).sort().map(([m, v]) => <tr key={m}><td>{m}</td><td>{fmtMoney(v)}</td></tr>)}</tbody></table>
          <h3>Arrecadação por evento</h3>
          <table><tbody>{Object.entries(report.byEvent).map(([id, v]) => <tr key={id}><td>{eventTitle(id)}</td><td>{fmtMoney(v)}</td></tr>)}</tbody></table>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost narrow" onClick={() => downloadCsv("inscricoes.csv",
              [["Código", "Evento", "Nome", "WhatsApp", "E-mail", "Valor", "Forma", "Status", "Data"],
               ...state.registrations.map((r) => [r.code, eventTitle(r.eventId), r.name, r.whatsapp, r.email, r.amount, r.paymentMethod, r.status, r.createdAt])])}>
              ⬇ CSV de inscrições</button>
            <button className="btn ghost narrow" onClick={() => downloadCsv("cobrancas.csv",
              [["Membro", "Descrição", "Valor", "Vencimento", "Status", "Criada em", "Paga em"],
               ...state.charges.map((c) => [memberName(c.memberId), c.description, c.amount, c.dueDate || "", c.status, c.createdAt, c.paidAt || ""])])}>
              ⬇ CSV de cobranças</button>
          </div>
        </>
      )}

      {tab === "Eventos" && (
        <>
          <div className="card">
            <h3>{evForm.id ? "Editar evento" : "Novo evento"}</h3>
            <label>Título<input value={evForm.title} onChange={(e) => setEvForm({ ...evForm, title: e.target.value })} /></label>
            <div className="row">
              <label>Categoria<select value={evForm.category} onChange={(e) => setEvForm({ ...evForm, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>Início<input type="datetime-local" value={evForm.startsAt} onChange={(e) => setEvForm({ ...evForm, startsAt: e.target.value })} /></label>
              <label>Término (opcional)<input type="datetime-local" value={evForm.endsAt} onChange={(e) => setEvForm({ ...evForm, endsAt: e.target.value })} /></label>
            </div>
            <div className="row">
              <label>Local<input value={evForm.location} onChange={(e) => setEvForm({ ...evForm, location: e.target.value })} /></label>
              <label>Vagas (0 = ilimitado)<input type="number" min="0" value={evForm.capacity} onChange={(e) => setEvForm({ ...evForm, capacity: e.target.value })} /></label>
              <label>Preço R$ (0 = gratuito)<input type="number" min="0" step="0.01" value={evForm.price} onChange={(e) => setEvForm({ ...evForm, price: e.target.value })} /></label>
            </div>
            <label>Descrição<textarea rows={3} value={evForm.description} onChange={(e) => setEvForm({ ...evForm, description: e.target.value })} /></label>
            <div className="row">
              <button className="btn narrow" onClick={async () => {
                const d = await action("saveEvent", { ...evForm, startsAt: evForm.startsAt && new Date(evForm.startsAt).toISOString(), endsAt: evForm.endsAt && new Date(evForm.endsAt).toISOString() }, "Evento salvo.");
                if (d) setEvForm({ title: "", category: "Eventos", startsAt: "", endsAt: "", location: "GEMP — Alvorada/RS", description: "", capacity: 0, price: 0 });
              }}>Salvar evento</button>
              {evForm.id && <button className="btn ghost narrow" onClick={() => setEvForm({ title: "", category: "Eventos", startsAt: "", endsAt: "", location: "GEMP — Alvorada/RS", description: "", capacity: 0, price: 0 })}>Cancelar edição</button>}
            </div>
          </div>
          {state.events.map((ev) => (
            <div className="card" key={ev.id}>
              <b>{ev.title}</b> <span className="chip">{ev.category}</span>{ev.source === "google" && <span className="chip">Google Agenda</span>}
              <span className="muted small" style={{ textTransform: "capitalize" }}>{fmtDateTime(ev.startsAt)} · {ev.price > 0 ? fmtMoney(ev.price) : "Gratuito"}{ev.capacity > 0 ? ` · ${ev.capacity} vagas` : ""}{ev.active === false ? " · INATIVO" : ""}</span>
              <div className="row" style={{ marginTop: 8 }}>
                <a className="btn ghost small narrow" href={`/eventos/${ev.id}`} target="_blank" rel="noreferrer">Link do evento</a>
                <button className="btn ghost small narrow" onClick={() => setEvForm({ ...ev, startsAt: toLocalInputValue(ev.startsAt), endsAt: toLocalInputValue(ev.endsAt) })}>Editar</button>
                <button className="btn danger small narrow" onClick={() => confirm("Excluir este evento?") && action("deleteEvent", { id: ev.id }, "Evento excluído.")}>Excluir</button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "Inscrições" && (
        <table><thead><tr><th>Código</th><th>Evento</th><th>Nome</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead>
          <tbody>{state.registrations.map((r) => (
            <tr key={r.id}><td>{r.code}</td><td>{eventTitle(r.eventId)}<br /><span className="muted small">{r.name} · {r.whatsapp}</span></td>
              <td>{r.name}</td><td>{fmtMoney(r.amount)}</td>
              <td><span className={`badge ${r.status}`}>{r.status}</span></td>
              <td><div className="row">
                {r.status !== "confirmada" && <button className="btn small narrow" onClick={() => action("setRegistrationStatus", { id: r.id, status: "confirmada" }, "Baixa realizada.")}>Confirmar pgto</button>}
                {r.status !== "cancelada" && <button className="btn danger small narrow" onClick={() => action("setRegistrationStatus", { id: r.id, status: "cancelada" })}>Cancelar</button>}
              </div></td></tr>
          ))}</tbody></table>
      )}

      {tab === "Membros" && (
        <>
          <div className="card">
            <h3>{memForm.id ? "Editar membro" : "Novo membro"}</h3>
            <div className="row">
              <label>Nome<input value={memForm.name} onChange={(e) => setMemForm({ ...memForm, name: e.target.value })} /></label>
              <label>CPF<input value={memForm.cpf} onChange={(e) => setMemForm({ ...memForm, cpf: e.target.value })} placeholder="000.000.000-00" /></label>
            </div>
            <div className="row">
              <label>WhatsApp<input value={memForm.whatsapp} onChange={(e) => setMemForm({ ...memForm, whatsapp: e.target.value })} /></label>
              <label>E-mail<input value={memForm.email} onChange={(e) => setMemForm({ ...memForm, email: e.target.value })} /></label>
              <label>Grupo/turma<input value={memForm.group} onChange={(e) => setMemForm({ ...memForm, group: e.target.value })} /></label>
            </div>
            <label>{memForm.id ? "Nova senha (deixe vazio para manter)" : "Senha inicial"}<input type="text" value={memForm.password} onChange={(e) => setMemForm({ ...memForm, password: e.target.value })} /></label>
            <button className="btn" onClick={async () => {
              const d = await action("saveMember", memForm, "Membro salvo.");
              if (d) setMemForm({ name: "", cpf: "", whatsapp: "", email: "", group: "", password: "" });
            }}>Salvar membro</button>
          </div>
          {state.members.map((m) => (
            <div className="card" key={m.id}><b>{m.name}</b> <span className="muted small">CPF {m.cpf}{m.group ? ` · ${m.group}` : ""}{m.active === false ? " · INATIVO" : ""}</span>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn ghost small narrow" onClick={() => setMemForm({ ...m, password: "" })}>Editar</button>
                <button className="btn danger small narrow" onClick={() => confirm("Excluir este membro?") && action("deleteMember", { id: m.id }, "Membro excluído.")}>Excluir</button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "Cobranças" && (
        <>
          <div className="card">
            <h3>Nova cobrança / mensalidade</h3>
            <div className="row">
              <label>Descrição<input value={chargeForm.description} onChange={(e) => setChargeForm({ ...chargeForm, description: e.target.value })} /></label>
              <label>Valor R$<input type="number" min="0" step="0.01" value={chargeForm.amount} onChange={(e) => setChargeForm({ ...chargeForm, amount: e.target.value })} /></label>
              <label>Vencimento<input type="date" value={chargeForm.dueDate} onChange={(e) => setChargeForm({ ...chargeForm, dueDate: e.target.value })} /></label>
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={chargeForm.allMembers} onChange={(e) => setChargeForm({ ...chargeForm, allMembers: e.target.checked })} />
              Gerar para todos os membros ativos
            </label>
            {!chargeForm.allMembers && (
              <label>Membro<select value={chargeForm.memberId} onChange={(e) => setChargeForm({ ...chargeForm, memberId: e.target.value })}>
                <option value="">Selecione…</option>
                {state.members.filter((m) => m.active !== false).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></label>
            )}
            <button className="btn" onClick={() => action("createCharge", chargeForm, "Cobrança(s) criada(s).")}>Gerar cobrança</button>
          </div>
          <table><thead><tr><th>Membro</th><th>Descrição</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead>
            <tbody>{state.charges.map((c) => (
              <tr key={c.id}><td>{memberName(c.memberId)}</td><td>{c.description}{c.dueDate ? <><br /><span className="muted small">vence {fmtDate(c.dueDate)}</span></> : ""}</td>
                <td>{fmtMoney(c.amount)}</td><td><span className={`badge ${c.status}`}>{c.status}</span></td>
                <td><div className="row">
                  <a className="btn ghost small narrow" href={`/cobranca/${c.id}`} target="_blank" rel="noreferrer">Link pgto</a>
                  {c.status !== "paga" && <button className="btn small narrow" onClick={() => action("setChargeStatus", { id: c.id, status: "paga" }, "Baixa realizada.")}>Confirmar pgto</button>}
                  {c.status !== "cancelada" && <button className="btn danger small narrow" onClick={() => action("setChargeStatus", { id: c.id, status: "cancelada" })}>Cancelar</button>}
                </div></td></tr>
            ))}</tbody></table>
        </>
      )}

      {tab === "Avisos" && (
        <>
          <div className="card">
            <h3>Novo aviso</h3>
            <label>Setor<select value={noticeForm.sector} onChange={(e) => setNoticeForm({ ...noticeForm, sector: e.target.value })}>{SECTORS.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label>Título<input value={noticeForm.title} onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} /></label>
            <label>Texto<textarea rows={4} value={noticeForm.body} onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })} /></label>
            <button className="btn" onClick={async () => {
              const d = await action("saveNotice", noticeForm, "Aviso publicado.");
              if (d) setNoticeForm({ sector: "Secretaria", title: "", body: "" });
            }}>Publicar aviso</button>
          </div>
          {state.notices.map((n) => (
            <div className="card" key={n.id}><span className="chip">{n.sector}</span><b>{n.title}</b>
              <p className="muted">{n.body}</p>
              <button className="btn danger small" onClick={() => confirm("Excluir aviso?") && action("deleteNotice", { id: n.id }, "Aviso excluído.")}>Excluir</button>
            </div>
          ))}
        </>
      )}

      {tab === "Configurações" && settingsForm && (
        <>
        <div className="card">
          <h3>Agenda do Google (sincronização automática)</h3>
          <p className="muted small">Cole o <b>endereço secreto em formato iCal</b> da agenda de trabalhos (Google Agenda → Configurações da agenda → Integrar agenda → Endereço secreto). O sistema atualiza os eventos sozinho a cada poucos minutos; a agenda continua privada e o link nunca é exibido.</p>
          {state.settings.googleCalendarConfigured
            ? <p className="small">✅ Agenda conectada{state.settings.googleCalendarSource === "env"
                ? " (configurada no servidor). Cole um link abaixo para usar outro."
                : ` (link terminado em ${state.settings.googleCalendarHint}). Cole um novo link abaixo para trocar.`}</p>
            : <p className="small">Nenhuma agenda conectada ainda.</p>}
          <label>Agenda do Google (link secreto)<input type="password" autoComplete="off" value={googleForm.url}
            onChange={(e) => setGoogleForm({ ...googleForm, url: e.target.value })}
            placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" /></label>
          <label>Categoria dos eventos sincronizados
            <select value={googleForm.category} onChange={(e) => setGoogleForm({ ...googleForm, category: e.target.value })}>
              {CATS.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <div className="row">
            <button className="btn narrow" onClick={async () => {
              const d = await action("saveGoogleCalendar", googleForm, "Agenda do Google salva. Sincronizando…");
              if (d) { setGoogleForm({ ...googleForm, url: "" }); setSyncing(true);
                await action("syncGoogleCalendar", {}, "Agenda sincronizada."); setSyncing(false); }
            }}>Salvar agenda</button>
            {state.settings.googleCalendarConfigured && <>
              <button className="btn ghost narrow" disabled={syncing} onClick={async () => {
                setSyncing(true); await action("syncGoogleCalendar", {}, "Agenda sincronizada."); setSyncing(false);
              }}>{syncing ? "Sincronizando…" : "Sincronizar agora"}</button>
              <button className="btn danger narrow" onClick={() => confirm("Desconectar a agenda do Google? Os eventos sincronizados serão removidos.") && action("removeGoogleCalendar", {}, "Agenda desconectada.")}>Remover</button>
            </>}
          </div>
          {state.settings.googleSync?.lastSyncAt && (
            <p className="muted small">Última sincronização: {fmtDateTime(state.settings.googleSync.lastSyncAt)} · {state.settings.googleSync.count} eventos da agenda.</p>
          )}
          {state.settings.googleSync?.lastError && (
            <p className="error">Erro na última sincronização: {state.settings.googleSync.lastError}</p>
          )}
        </div>
        <div className="card">
          <h3>Recebimento via Pix</h3>
          <p className="muted small">A chave Pix é usada para gerar o QR Code e o copia-e-cola nos links de pagamento de eventos e mensalidades. A baixa é manual, após conferir o comprovante.</p>
          <label>Chave Pix<input value={settingsForm.pixKey} onChange={(e) => setSettingsForm({ ...settingsForm, pixKey: e.target.value })} placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" /></label>
          <label>Nome do recebedor<input value={settingsForm.pixName} onChange={(e) => setSettingsForm({ ...settingsForm, pixName: e.target.value })} /></label>
          <label>Cidade<input value={settingsForm.pixCity} onChange={(e) => setSettingsForm({ ...settingsForm, pixCity: e.target.value })} /></label>
          <button className="btn" onClick={() => action("saveSettings", settingsForm, "Configurações salvas.")}>Salvar configurações</button>
        </div>
        </>
      )}
    </>
  );
}
