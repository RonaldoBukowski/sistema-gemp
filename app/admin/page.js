"use client";
import { useEffect, useMemo, useState } from "react";
import { fmtDateTime, fmtMoney, fmtDate, toLocalInputValue, groupEventsByMonth, monthKeyOf, monthLabel, currentMonthKey, isRecessEvent, duplicateHiddenIds } from "../../lib/format";
import { shiftEventsForMonth } from "../../lib/shifts";
const CATS = ["Trabalhos/Umbanda", "Junta Médica", "Eventos", "Reuniões", "Cursos/Escola"];
const SECTORS = ["Secretaria", "Tesouraria", "Coordenação"];
const TABS = ["Resumo", "Eventos", "Escalas", "Inscrições", "Membros", "Contribuições", "Avisos", "Configurações"];
const CONTRIBUTION_TYPES = [["pagante", "Pagante"], ["nao_pagante", "Não pagante"], ["especial", "Especial"]];
const CLASSIFICATION = { pagante: "MEMBRO OFICIAL", especial: "MEMBRO ESPECIAL", nao_pagante: "MEMBRO AUTORIZADO" };

export default function Admin() {
  const [password, setPassword] = useState("");
  const [authed, setAuthed] = useState(false);
  const [state, setState] = useState(null);
  const [tab, setTab] = useState("Resumo");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [evForm, setEvForm] = useState({ title: "", category: "Eventos", startsAt: "", endsAt: "", location: "GEMP — Alvorada/RS", description: "", capacity: 0, price: 0 });
  const [memForm, setMemForm] = useState({ name: "", cpf: "", whatsapp: "", email: "", group: "", password: "", workerType: null, contributionType: "pagante", specialAmount: "" });
  const [memberFilter, setMemberFilter] = useState("todos");
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [shiftMonth, setShiftMonth] = useState(currentMonthKey());
  const [shiftPer, setShiftPer] = useState({ perEntidade: "", perCambao: "" });
  const [chargeForm, setChargeForm] = useState({ description: "Contribuição", amount: "", dueDate: "", memberId: "", forPagantes: false, forEspeciais: false, referenceMonth: currentMonthKey() });
  const [genMonth, setGenMonth] = useState(currentMonthKey());
  const [delMonth, setDelMonth] = useState(currentMonthKey());
  const [specialInputs, setSpecialInputs] = useState({});
  const [noticeForm, setNoticeForm] = useState({ sector: "Secretaria", title: "", body: "" });
  const [settingsForm, setSettingsForm] = useState(null);
  const [googleForm, setGoogleForm] = useState({ url: "", category: "Trabalhos/Umbanda" });
  const [syncing, setSyncing] = useState(false);
  const [recessInput, setRecessInput] = useState("");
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
    const validCharges = state.charges.filter((c) => c.status !== "cancelada");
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
      pendingCharges: validCharges.filter((c) => c.status === "pendente"),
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
  const validCharges = state.charges.filter((c) => c.status !== "cancelada");
  const memberType = (id) => state.members.find((m) => m.id === id)?.contributionType || "pagante";

  return (
    <>
      <div className="admin-sticky">
        <h1>Painel administrativo</h1>
        {!state.blobConfigured && <div className="error">⚠️ Vercel Blob não configurado: os dados estão só em memória e serão perdidos ao reiniciar. Conecte um Blob store privado ao projeto (veja o README).</div>}
        {!state.settings.pixKey && <div className="error">⚠️ Chave Pix não cadastrada: os links de pagamento mostram instrução de pagar na secretaria. Cadastre em Configurações.</div>}
        {error && <div className="error">{error}</div>}
        {msg && <div className="success">{msg}</div>}
        <div className="tabs">{TABS.map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => { setTab(t); window.scrollTo({ top: 0 }); }}>
          {t}{t === "Contribuições" && validCharges.some((c) => c.receipt?.status === "aguardando")
            ? ` (${validCharges.filter((c) => c.receipt?.status === "aguardando").length})` : ""}</button>)}</div>
      </div>

      {tab === "Resumo" && report && (
        <>
          <div className="grid">
            <div className="card"><b>Arrecadação em eventos</b><h2>{fmtMoney(report.totalEvents)}</h2></div>
            <div className="card"><b>Contribuições pagas</b><h2>{fmtMoney(report.totalCharges)}</h2></div>
            <div className="card"><b>Pendências</b><h2>{fmtMoney(report.pendingRegs.reduce((a, r) => a + r.amount, 0) + report.pendingCharges.reduce((a, c) => a + c.amount, 0))}</h2>
              <p className="muted small">{report.pendingRegs.length} inscrições · {report.pendingCharges.length} contribuições</p></div>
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
            <button className="btn ghost narrow" onClick={() => downloadCsv("contribuicoes.csv",
              [["Membro", "Descrição", "Valor", "Vencimento", "Status", "Criada em", "Paga em"],
               ...validCharges.map((c) => [memberName(c.memberId), c.description, c.amount, c.dueDate || "", c.status, c.createdAt, c.paidAt || ""])])}>
              ⬇ CSV de contribuições</button>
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
          {groupEventsByMonth(state.events).map((g) => (
            <section key={g.key} className="month-section">
              <div className="month-head"><h2 style={{ fontSize: 20 }}>{g.label}</h2>
                {g.isCurrent && <span className="badge atual">Mês atual</span>}
                <span className="count">{g.events.length} {g.events.length === 1 ? "evento" : "eventos"}</span></div>
              {g.events.map((ev) => {
                const recess = isRecessEvent(ev, state.settings.recessDates);
                const dupHidden = duplicateHiddenIds(state.events).has(ev.id);
                return (
            <div className="card" key={ev.id}>
              <b>{ev.title}</b> <span className="chip">{ev.category}</span>{ev.source === "google" && <span className="chip">Google Agenda</span>}
              {recess && <span className="badge recesso">Recesso</span>}
              {dupHidden && <span className="badge duplicata">Duplicata oculta</span>}
              <span className="muted small" style={{ textTransform: "capitalize" }}>{fmtDateTime(ev.startsAt)} · {ev.price > 0 ? fmtMoney(ev.price) : "Gratuito"}{ev.capacity > 0 ? ` · ${ev.capacity} vagas` : ""}{ev.active === false ? " · INATIVO" : ""}</span>
              <div className="row" style={{ marginTop: 8 }}>
                {!recess && !dupHidden && ev.active !== false && <a className="btn ghost small narrow" href={`/eventos/${ev.id}`} target="_blank" rel="noreferrer">Link do evento</a>}
                <button className="btn ghost small narrow" onClick={() => setEvForm({ ...ev, startsAt: toLocalInputValue(ev.startsAt), endsAt: toLocalInputValue(ev.endsAt) })}>Editar</button>
                <button className="btn danger small narrow" onClick={() => confirm("Excluir este evento?") && action("deleteEvent", { id: ev.id }, "Evento excluído.")}>Excluir</button>
              </div>
            </div>
                );
              })}
            </section>
          ))}
        </>
      )}


      {tab === "Escalas" && (() => {
        const shift = (state.shifts || []).find((x) => x.month === shiftMonth);
        const evs = shiftEventsForMonth(state.events, shiftMonth, state.settings.recessDates);
        const workers = state.members.filter((m) => m.active !== false && m.workerType);
        const entidades = workers.filter((m) => m.workerType === "entidade");
        const camboes = workers.filter((m) => m.workerType === "cambao");
        const assignments = shift?.assignments || [];
        async function setAssignments(next, okMsg) {
          await action("saveShiftAssignments", { id: shift.id, assignments: next }, okMsg);
        }
        return (
          <>
            <div className="card">
              <h3>Escala de médiuns — trabalhos de Umbanda</h3>
              <p className="muted small">O sistema sugere o rodízio (trabalha um, folga no próximo, equilibrando as quantidades) entre os trabalhadores marcados como Entidade/Cambão na aba Membros. A sugestão é rascunho: ajuste, confirme, exporte e dispare o aviso para cada membro no aplicativo.</p>
              <div className="row">
                <label>Mês<input type="month" value={shiftMonth} onChange={(e) => setShiftMonth(e.target.value)} /></label>
                <label>Entidades por trabalho<input type="number" min="1" placeholder={entidades.length ? String(Math.ceil(entidades.length / 2)) : "—"}
                  value={shiftPer.perEntidade} onChange={(e) => setShiftPer({ ...shiftPer, perEntidade: e.target.value })} /></label>
                <label>Cambões por trabalho<input type="number" min="1" placeholder={camboes.length ? String(Math.ceil(camboes.length / 2)) : "—"}
                  value={shiftPer.perCambao} onChange={(e) => setShiftPer({ ...shiftPer, perCambao: e.target.value })} /></label>
              </div>
              <p className="muted small">{evs.length} trabalho(s) de Umbanda em {monthLabel(shiftMonth)} · {entidades.length} entidade(s) · {camboes.length} cambão(ões) marcados.</p>
              <div className="row">
                <button className="btn narrow" onClick={() => action("generateShift",
                  { month: shiftMonth, perEntidade: shiftPer.perEntidade, perCambao: shiftPer.perCambao },
                  "Sugestão de rodízio gerada (rascunho).")}>Gerar sugestão de rodízio</button>
                {shift && shift.status !== "confirmada" && (
                  <button className="btn narrow" onClick={() => action("confirmShift", { id: shift.id }, "Escala confirmada.")}>Confirmar escala</button>
                )}
                {shift?.status === "confirmada" && <>
                  <button className="btn narrow" onClick={async () => {
                    const d = await action("dispatchShiftNotices", { id: shift.id });
                    if (d) setMsg(`Avisos disparados: ${d.noticesCreated} novo(s), ${d.noticesSkipped} já avisado(s).`);
                  }}>Disparar avisos no aplicativo</button>
                  <button className="btn ghost narrow" onClick={async () => {
                    const d = await action("exportShift", { id: shift.id, format: "csv" });
                    if (d?.rows) downloadCsv(`escala-${shiftMonth}.csv`, d.rows);
                  }}>⬇ Exportar CSV</button>
                  <button className="btn ghost narrow" onClick={async () => {
                    const d = await action("exportShift", { id: shift.id, format: "whatsapp" });
                    if (d?.text) { await navigator.clipboard.writeText(d.text).catch(() => {}); setMsg("Lista copiada — é só colar no WhatsApp."); }
                  }}>Copiar lista p/ WhatsApp</button>
                </>}
                {shift && <button className="btn danger narrow" onClick={() => confirm("Excluir a escala deste mês?") && action("deleteShift", { id: shift.id }, "Escala excluída.")}>Excluir escala</button>}
              </div>
              {shift && <p className="small">Status: <span className={`badge ${shift.status === "confirmada" ? "confirmada-escala" : "rascunho"}`}>{shift.status}</span>
                {shift.notifiedAt ? ` · avisos disparados em ${fmtDateTime(shift.notifiedAt)}` : ""}</p>}
            </div>
            {!evs.length && <p className="muted">Nenhum trabalho de Umbanda neste mês.</p>}
            {evs.map((ev) => {
              const assigned = assignments.filter((a) => a.eventId === ev.id);
              const available = workers.filter((m) => !assigned.some((a) => a.memberId === m.id));
              return (
                <div className="card" key={ev.id}>
                  <b>{ev.title}</b> <span className="muted small" style={{ textTransform: "capitalize" }}>{fmtDateTime(ev.startsAt)}</span>
                  {["entidade", "cambao"].map((type) => (
                    <div key={type} style={{ marginTop: 8 }}>
                      <span className="chip">{type === "entidade" ? "Entidades" : "Cambões"}</span>
                      {assigned.filter((a) => a.workerType === type).map((a) => (
                        <span className="shift-assign" key={a.memberId}>{memberName(a.memberId)}
                          <button title="Remover da escala" onClick={() => setAssignments(
                            assignments.filter((x) => !(x.eventId === ev.id && x.memberId === a.memberId)),
                            "Trabalhador removido da escala.")}>×</button>
                        </span>
                      ))}
                      {!assigned.some((a) => a.workerType === type) && <span className="muted small">ninguém escalado</span>}
                    </div>
                  ))}
                  {shift && available.length > 0 && (
                    <label style={{ marginTop: 10 }}>Adicionar trabalhador
                      <select value="" onChange={(e) => {
                        const m = workers.find((x) => x.id === e.target.value);
                        if (m) setAssignments([...assignments, { eventId: ev.id, memberId: m.id, workerType: m.workerType }], "Trabalhador adicionado.");
                      }}>
                        <option value="">Selecione…</option>
                        {available.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.workerType === "entidade" ? "Entidade" : "Cambão"})</option>)}
                      </select></label>
                  )}
                </div>
              );
            })}
          </>
        );
      })()}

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
            <h3>Importar membros</h3>
            <p className="muted small">Arquivo JSON de migração (ex.: SISCOM). A prévia mostra quantos são novos e quantos já existem (por CPF ou nome); a importação não duplica. Importados entram sem senha e sem Entidade/Cambão — complete o CPF e defina a senha na edição de cada um para liberar o login.</p>
            <input type="file" accept=".json,application/json" onChange={async (e) => {
              const f = e.target.files?.[0];
              setImportPreview(null); setImportFile(null); setError(""); setMsg("");
              if (!f) return;
              if (f.size > 1024 * 1024) { setError("Arquivo maior que 1 MB."); return; }
              try {
                const parsed = JSON.parse(await f.text());
                setImportFile(parsed);
                const d = await action("previewImportMembers", { file: parsed });
                if (d) setImportPreview(d.preview);
              } catch { setError("Não consegui ler o arquivo: precisa ser um JSON válido."); }
            }} />
            {importPreview && (
              <>
                <p><b>{importPreview.total}</b> no arquivo · <b>{importPreview.novos}</b> novos
                  ({importPreview.pagantes} pagantes, {importPreview.naoPagantes} não pagantes) ·{" "}
                  <b>{importPreview.existentes}</b> já existem · <b>{importPreview.semCpf}</b> sem CPF
                  ({importPreview.novosSemCpf} dos novos).</p>
                {importPreview.existentesNomes?.length > 0 && (
                  <p className="muted small">Já existem e serão pulados: {importPreview.existentesNomes.join(", ")}</p>)}
                <button className="btn" disabled={!importPreview.novos} onClick={async () => {
                  const d = await action("importMembers", { file: importFile },
                    "Membros importados.");
                  if (d) { setImportPreview(null); setImportFile(null);
                    setMsg(`${d.imported} membro(s) importado(s), ${d.skippedExisting} já existia(m) e foi(ram) pulado(s).`); }
                }}>Confirmar importação de {importPreview.novos} membro(s)</button>
              </>
            )}
          </div>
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
            <label>Tipo de trabalhador (escala de médiuns)</label>
            <div className="worker-btns" style={{ marginBottom: 12 }}>
              <button type="button" className={`chip narrow ${memForm.workerType === "entidade" ? "on-entidade" : ""}`}
                onClick={() => setMemForm({ ...memForm, workerType: memForm.workerType === "entidade" ? null : "entidade" })}>Entidade</button>
              <button type="button" className={`chip narrow ${memForm.workerType === "cambao" ? "on-cambao" : ""}`}
                onClick={() => setMemForm({ ...memForm, workerType: memForm.workerType === "cambao" ? null : "cambao" })}>Cambão</button>
              {!memForm.workerType && <span className="muted small">nenhum</span>}
            </div>
            <label>Classificação da contribuição</label>
            <div className="worker-btns" style={{ marginBottom: 12, alignItems: "center" }}>
              {CONTRIBUTION_TYPES.map(([v, label]) => (
                <button key={v} type="button" className={`chip narrow ${memForm.contributionType === v ? "on" : ""}`}
                  onClick={() => setMemForm({ ...memForm, contributionType: v })}>{label}</button>
              ))}
              <input type="number" min="0" step="0.01" placeholder="Valor (R$)"
                style={{ width: 170, margin: 0 }} value={memForm.specialAmount ?? ""}
                onChange={(e) => setMemForm({ ...memForm, specialAmount: e.target.value })} />
              <span className="muted small">{CLASSIFICATION[memForm.contributionType] || ""}</span>
              <span className="muted small">{memForm.contributionType === "pagante" ? "em branco = valor padrão das Configurações" : memForm.contributionType === "especial" ? "valor fixado deste membro" : "sem contribuição mensal"}</span>
            </div>
            <label>{memForm.id ? "Nova senha (deixe vazio para manter)" : "Senha inicial"}<input type="text" value={memForm.password} onChange={(e) => setMemForm({ ...memForm, password: e.target.value })} /></label>
            <button className="btn" onClick={async () => {
              const d = await action("saveMember", memForm, "Membro salvo.");
              if (d) setMemForm({ name: "", cpf: "", whatsapp: "", email: "", group: "", password: "", workerType: null, contributionType: "pagante", specialAmount: "" });
            }}>Salvar membro</button>
          </div>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            {[["todos", "Todos"], ["entidade", "Entidades"], ["cambao", "Cambões"], ["nenhum", "Sem tipo"]].map(([v, label]) => (
              <button key={v} className={`chip narrow ${memberFilter === v ? "on" : ""}`} onClick={() => setMemberFilter(v)}>{label}</button>
            ))}
          </div>
          {state.members
            .filter((m) => memberFilter === "todos" || (memberFilter === "nenhum" ? !m.workerType : m.workerType === memberFilter))
            .map((m) => (
            <div className="card" key={m.id}><b>{m.name}</b> <span className="muted small">{m.cpf ? `CPF ${m.cpf}` : "sem CPF"}{m.group ? ` · ${m.group}` : ""}{m.role ? ` · ${m.role}` : ""}{m.active === false ? " · INATIVO" : ""}</span>
              {m.notes && <div className="muted small">{m.notes}</div>}
              <div className="worker-btns" style={{ marginTop: 8 }}>
                <button className={`chip narrow ${m.workerType === "entidade" ? "on-entidade" : ""}`}
                  onClick={() => action("setWorkerType", { id: m.id, workerType: m.workerType === "entidade" ? null : "entidade" }, "Tipo de trabalhador atualizado.")}>Entidade</button>
                <button className={`chip narrow ${m.workerType === "cambao" ? "on-cambao" : ""}`}
                  onClick={() => action("setWorkerType", { id: m.id, workerType: m.workerType === "cambao" ? null : "cambao" }, "Tipo de trabalhador atualizado.")}>Cambão</button>
              </div>
              <div className="worker-btns" style={{ marginTop: 8, alignItems: "center" }}>
                {CONTRIBUTION_TYPES.map(([v, label]) => (
                  <button key={v} className={`chip narrow ${(m.contributionType || "pagante") === v ? "on" : ""}`}
                    onClick={() => action("setContributionType", { id: m.id, contributionType: v }, "Classificação atualizada.")}>{label}</button>
                ))}
                <input type="number" min="0" step="0.01" placeholder="Valor (R$)"
                  style={{ width: 150, margin: 0 }}
                  value={specialInputs[m.id] ?? (m.specialAmount ?? "")}
                  onChange={(e) => setSpecialInputs({ ...specialInputs, [m.id]: e.target.value })} />
                <button className="btn ghost small narrow"
                  onClick={() => action("setContributionType",
                    { id: m.id, contributionType: m.contributionType || "pagante", specialAmount: specialInputs[m.id] ?? m.specialAmount ?? "" },
                    "Valor salvo.")}>Salvar valor</button>
                <span className="muted small">{CLASSIFICATION[m.contributionType || "pagante"]}
                  {((m.contributionType || "pagante") !== "nao_pagante" && m.specialAmount != null) ? ` · ${fmtMoney(m.specialAmount)}/mês` : ""}</span>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn ghost small narrow" onClick={() => setMemForm({ ...m, password: "", specialAmount: m.specialAmount ?? "" })}>Editar</button>
                <button className="btn danger small narrow" onClick={() => confirm("Excluir este membro?") && action("deleteMember", { id: m.id }, "Membro excluído.")}>Excluir</button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "Contribuições" && (
        <>
          <div className="card">
            <h3>Nova contribuição</h3>
            <div className="row">
              <label>Descrição<input value={chargeForm.description} onChange={(e) => setChargeForm({ ...chargeForm, description: e.target.value })} /></label>
              <label>Valor R$<input type="number" min="0" step="0.01" value={chargeForm.amount} onChange={(e) => setChargeForm({ ...chargeForm, amount: e.target.value })} /></label>
              <label>Vencimento<input type="date" value={chargeForm.dueDate} onChange={(e) => setChargeForm({ ...chargeForm, dueDate: e.target.value })} /></label>
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={chargeForm.forPagantes} onChange={(e) => setChargeForm({ ...chargeForm, forPagantes: e.target.checked })} />
              Gerar para membros pagantes
            </label>
            <p className="muted small" style={{ marginTop: -6 }}>Lança somente para quem está como <b>Pagante</b> no cadastro, pelo valor próprio de cada um ou, em branco, pelo valor padrão das Configurações.</p>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={chargeForm.forEspeciais} onChange={(e) => setChargeForm({ ...chargeForm, forEspeciais: e.target.checked })} />
              Gerar para membros especiais
            </label>
            <p className="muted small" style={{ marginTop: -6 }}>Lança o valor estipulado acima somente para quem está como <b>Especial</b> no cadastro; com o valor em branco, usa o valor fixado de cada especial.</p>
            {!chargeForm.forPagantes && !chargeForm.forEspeciais && (
              <label>Membro<select value={chargeForm.memberId} onChange={(e) => setChargeForm({ ...chargeForm, memberId: e.target.value })}>
                <option value="">Selecione…</option>
                {state.members.filter((m) => m.active !== false).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></label>
            )}
            <label>Mês de referência (opcional)<input type="month" value={chargeForm.referenceMonth}
              onChange={(e) => setChargeForm({ ...chargeForm, referenceMonth: e.target.value })} /></label>
            <button className="btn" onClick={async () => {
              const d = await action("createCharge", chargeForm);
              if (d) setMsg(`Contribuição(ões) criada(s): ${d.created}` +
                (d.createdByGroup?.pagantes ? ` · ${d.createdByGroup.pagantes} pagante(s)` : "") +
                (d.createdByGroup?.especiais ? ` · ${d.createdByGroup.especiais} especial(is)` : "") +
                (d.skipped ? ` · ${d.skipped} já existia(m) no mês` : "") +
                (d.skippedNoAmount ? ` · ${d.skippedNoAmount} sem valor definido` : "") + ".");
            }}>Gerar contribuição</button>
          </div>
          {[["pagante", "MEMBROS PAGANTES"], ["especial", "MEMBROS ESPECIAIS"]].map(([type, title]) => {
            const rows = validCharges.filter((c) => memberType(c.memberId) === type);
            return (
              <div className="card" key={type}>
                <h3>{title}</h3>
                {rows.length ? (
                  <table><thead><tr><th>Nome</th><th>Mês</th><th>Valor</th><th>Status</th></tr></thead>
                    <tbody>{rows.map((c) => (
                      <tr key={c.id}><td>{memberName(c.memberId)}<br /><span className="muted small">{c.description}</span></td>
                        <td>{c.referenceMonth ? monthLabel(c.referenceMonth) : "—"}</td>
                        <td>{fmtMoney(c.amount)}</td>
                        <td><span className={`badge ${c.receipt?.status === "aguardando" ? "aguardando" : c.status}`}>
                          {c.receipt?.status === "aguardando" ? "aguardando baixa" : c.status}</span></td></tr>
                    ))}</tbody></table>
                ) : <p className="muted small">Nenhum lançamento válido para este grupo.</p>}
                <p className="muted small">{rows.length} lançamento(s) válido(s) · total {fmtMoney(rows.reduce((a, c) => a + (c.amount || 0), 0))} · em aberto {fmtMoney(rows.filter((c) => c.status === "pendente").reduce((a, c) => a + (c.amount || 0), 0))} · pago {fmtMoney(rows.filter((c) => c.status === "paga").reduce((a, c) => a + (c.amount || 0), 0))}.</p>
              </div>
            );
          })}
          <div className="card">
            <h3>Gerar contribuições do mês</h3>
            <p className="muted small">Gera a contribuição mensal de todos os membros ativos conforme a classificação:
              pagantes pelo valor próprio (campo “Valor (R$)” em Membros) ou, em branco, pelo valor padrão de Configurações; especiais pelo valor fixado; não pagantes são pulados.
              Mês já lançado não duplica.</p>
            <div className="row">
              <label>Mês de referência<input type="month" value={genMonth} onChange={(e) => setGenMonth(e.target.value)} /></label>
              <button className="btn narrow" onClick={async () => {
                const d = await action("generateContributions", { month: genMonth });
                if (d) setMsg(`Contribuições de ${monthLabel(genMonth)}: ${d.created} criada(s), ${d.skippedExisting} já existia(m), ${d.skippedNonPayer} não pagante(s) pulado(s)${d.skippedNoAmount ? `, ${d.skippedNoAmount} sem valor definido` : ""}.`);
              }}>Gerar contribuições do mês</button>
            </div>
          </div>
          {(() => {
            const monthCharges = validCharges.filter((c) => c.referenceMonth === delMonth && c.status !== "cancelada");
            const open = monthCharges.filter((c) => c.status !== "paga");
            const paid = monthCharges.filter((c) => c.status === "paga");
            const total = monthCharges.reduce((a, c) => a + (c.amount || 0), 0);
            return (
              <div className="card">
                <h3>Excluir lançamentos do mês</h3>
                <p className="muted small">Cancela de uma vez todos os lançamentos do mês escolhido — inclusive os já pagos, que deixam de contar como recebidos. Depois, o mês pode ser gerado novamente em “Gerar contribuições do mês”.</p>
                <div className="row">
                  <label>Mês de referência<input type="month" value={delMonth} onChange={(e) => setDelMonth(e.target.value)} /></label>
                  <button className="btn danger narrow" disabled={!monthCharges.length} onClick={async () => {
                    if (!confirm(`Excluir os lançamentos de ${monthLabel(delMonth)}?\n\n${monthCharges.length} lançamento(s) serão cancelados (${open.length} em aberto e ${paid.length} já pago(s), total ${fmtMoney(total)}).\nOs pagos deixam de contar como recebidos. O mês poderá ser gerado novamente.`)) return;
                    const d = await action("cancelMonthCharges", { month: delMonth });
                    if (d) setMsg(`Lançamentos de ${monthLabel(delMonth)} excluídos: ${d.cancelled} cancelado(s)${d.cancelledPaid ? `, sendo ${d.cancelledPaid} já pago(s)` : ""}.`);
                  }}>Excluir lançamentos mês</button>
                </div>
                <p className="muted small">{monthLabel(delMonth)}: {monthCharges.length} lançamento(s) · {open.length} em aberto · {paid.length} pago(s) · total {fmtMoney(total)}.</p>
              </div>
            );
          })()}
          {validCharges.some((c) => c.receipt?.status === "aguardando") && (
            <div className="error">🧾 {validCharges.filter((c) => c.receipt?.status === "aguardando").length} comprovante(s) aguardando conferência abaixo.</div>
          )}
          <table><thead><tr><th>Membro</th><th>Descrição</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead>
            <tbody>{validCharges.map((c) => (
              <tr key={c.id}><td>{memberName(c.memberId)}</td><td>{c.description}{c.dueDate ? <><br /><span className="muted small">vence {fmtDate(c.dueDate)}</span></> : ""}</td>
                <td>{fmtMoney(c.amount)}</td>
                <td><span className={`badge ${c.receipt?.status === "aguardando" ? "aguardando" : c.status}`}>
                  {c.receipt?.status === "aguardando" ? "aguardando baixa" : c.status}</span>
                  {c.referenceMonth && <><br /><span className="muted small">{monthLabel(c.referenceMonth)}</span></>}
                  {c.receipt?.status === "aguardando" && <><br /><span className="muted small">
                    comprovante {c.receipt.channel === "whatsapp" ? "pelo WhatsApp" : "pelo aplicativo"}</span></>}
                </td>
                <td><div className="row">
                  <a className="btn ghost small narrow" href={`/cobranca/${c.id}`} target="_blank" rel="noreferrer">Link pgto</a>
                  {c.receipt?.hasFile && (
                    <button className="btn ghost small narrow" onClick={async () => {
                      const res = await fetch(`/api/admin/receipt/${c.id}`, { headers: { "x-admin-password": password } });
                      if (!res.ok) { setError("Erro ao abrir o comprovante."); return; }
                      const url = URL.createObjectURL(await res.blob());
                      window.open(url, "_blank");
                    }}>Ver comprovante</button>
                  )}
                  {c.receipt?.status === "aguardando" && <>
                    <button className="btn small narrow" onClick={() => action("reviewReceipt", { id: c.id, decision: "aprovar" }, "Comprovante aprovado e baixa realizada.")}>Aprovar e dar baixa</button>
                    <button className="btn danger small narrow" onClick={() => confirm("Recusar este comprovante? O mês volta a ficar em aberto e o membro é avisado.") && action("reviewReceipt", { id: c.id, decision: "recusar" }, "Comprovante recusado; membro avisado.")}>Recusar</button>
                  </>}
                  {c.status !== "paga" && c.receipt?.status !== "aguardando" && <button className="btn small narrow" onClick={() => action("setChargeStatus", { id: c.id, status: "paga" }, "Baixa realizada.")}>Confirmar pgto</button>}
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
          <h3>Datas de recesso</h3>
          <p className="muted small">Nos dias de recesso, os eventos (inclusive os sincronizados do Google Agenda) somem da agenda pública e da geração de escalas, sem apagar nada: continuam visíveis aqui no Admin marcados como “Recesso”. A agenda do Google não é alterada.</p>
          {(state.settings.recessDates || []).length ? (
            <div className="row" style={{ justifyContent: "flex-start" }}>
              {(state.settings.recessDates || []).map((d) => (
                <span className="shift-assign" key={d} style={{ textTransform: "capitalize" }}>
                  {fmtDate(`${d}T12:00:00-03:00`)}
                  <button title="Remover data de recesso" onClick={() => action("saveRecessDates",
                    { dates: (state.settings.recessDates || []).filter((x) => x !== d) },
                    "Data de recesso removida.")}>×</button>
                </span>
              ))}
            </div>
          ) : <p className="muted small">Nenhuma data de recesso cadastrada.</p>}
          <div className="row">
            <label>Nova data de recesso<input type="date" value={recessInput} onChange={(e) => setRecessInput(e.target.value)} /></label>
            <button className="btn narrow" disabled={!recessInput} onClick={async () => {
              const d = await action("saveRecessDates",
                { dates: [...(state.settings.recessDates || []), recessInput] },
                "Data de recesso adicionada.");
              if (d) setRecessInput("");
            }}>Adicionar recesso</button>
          </div>
        </div>
        <div className="card">
          <h3>Recebimento via Pix</h3>
          <p className="muted small">A chave Pix é usada para gerar o QR Code e o copia-e-cola nos links de pagamento de eventos e contribuições. A baixa é manual, após conferir o comprovante.</p>
          <label>Chave Pix<input value={settingsForm.pixKey} onChange={(e) => setSettingsForm({ ...settingsForm, pixKey: e.target.value })} placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" /></label>
          <label>Nome do recebedor<input value={settingsForm.pixName} onChange={(e) => setSettingsForm({ ...settingsForm, pixName: e.target.value })} /></label>
          <label>Cidade<input value={settingsForm.pixCity} onChange={(e) => setSettingsForm({ ...settingsForm, pixCity: e.target.value })} /></label>
          <label>Valor padrão da contribuição mensal (R$, para pagantes sem valor próprio)
            <input type="number" min="0" step="0.01" value={settingsForm.defaultContributionAmount ?? ""}
              onChange={(e) => setSettingsForm({ ...settingsForm, defaultContributionAmount: e.target.value })} /></label>
          <label>WhatsApp da secretaria (recebe os comprovantes)
            <input value={settingsForm.secretaryWhatsapp || ""} placeholder="51 99999-9999"
              onChange={(e) => setSettingsForm({ ...settingsForm, secretaryWhatsapp: e.target.value })} /></label>
          <button className="btn" onClick={() => action("saveSettings", settingsForm, "Configurações salvas.")}>Salvar configurações</button>
        </div>
        </>
      )}
    </>
  );
}
