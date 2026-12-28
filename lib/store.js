import crypto from "crypto";
import { DEFAULT_RECESS_DATES, normalizeRecessDates } from "./format.js";

// Cliente Blob carregado sob demanda (e injetável em teste): importar
// este módulo não exige o pacote instalado nem token configurado.
let blobClient = null;
export function __setBlobClientForTests(client) { blobClient = client; }
async function getBlobClient() {
  if (blobClient) return blobClient;
  const m = await import("@vercel/blob");
  blobClient = { get: m.get, put: m.put, head: m.head };
  return blobClient;
}

const STATE_PATH = "sistema-gemp/state.json";
export const CATEGORIES = ["Trabalhos/Umbanda", "Junta Médica", "Eventos", "Reuniões", "Cursos/Escola"];
// nomes antigos -> novos (migração de estados já salvos)
const CATEGORY_RENAMES = { "Trabalhos": "Trabalhos/Umbanda", "Atendimentos": "Junta Médica" };
export const SECTORS = ["Secretaria", "Tesouraria", "Coordenação"];

export function blobConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}
export function uid(prefix = "") {
  return prefix + crypto.randomBytes(6).toString("hex");
}
export function confirmationCode() {
  return "GEMP-" + crypto.randomBytes(3).toString("hex").toUpperCase();
}

// ---------- senhas ----------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith("scrypt:")) return false;
  const [, salt, hash] = stored.split(":");
  const test = crypto.scryptSync(String(password), salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, "hex"));
}
export function adminPasswordConfigured(state) {
  return Boolean(process.env.ADMIN_PASSWORD || state?.settings?.adminPasswordHash);
}
export async function checkAdmin(req, state) {
  const given =
    req.headers.get("x-admin-password") ||
    (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!given) return false;
  const expected = process.env.ADMIN_PASSWORD;
  if (expected) {
    if (given.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  }
  const s = state || (await readState());
  return verifyPassword(given, s.settings?.adminPasswordHash);
}
// token de sessão do membro (HMAC); sem env, a chave deriva de forma
// estável do hash da senha do admin salva (sobrevive a reinícios).
function sessionSecret(state) {
  if (process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD)
    return process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD;
  const hash = state?.settings?.adminPasswordHash;
  if (hash) return crypto.createHash("sha256").update(`gemp-session:${hash}`).digest("hex");
  return "gemp-dev-secret";
}
export function memberToken(memberId, state) {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 30;
  const body = `${memberId}.${exp}`;
  const sig = crypto.createHmac("sha256", sessionSecret(state)).update(body).digest("hex");
  return `${body}.${sig}`;
}
export function verifyMemberToken(token, state) {
  if (!token) return null;
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  const [memberId, exp, sig] = parts;
  if (Number(exp) < Date.now()) return null;
  const expected = crypto.createHmac("sha256", sessionSecret(state)).update(`${memberId}.${exp}`).digest("hex");
  if (sig.length !== expected.length) return null;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? memberId : null;
}

// ---------- seed ----------
// Horários da casa são America/Sao_Paulo (UTC-3, sem horário de verão).
// O servidor roda em UTC: gerar com setHours() deslocava tudo em 3h.
function spTodayParts() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
  return p;
}
function seedState() {
  const events = [];
  const { year, month, day } = spTodayParts();
  for (let d = 0; d < 28; d++) {
    const date = new Date(Date.UTC(year, month - 1, day + d));
    const dow = date.getUTCDay();
    const ymd = date.toISOString().slice(0, 10);
    const iso = (h, m = 0) =>
      new Date(`${ymd}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-03:00`).toISOString();
    if (dow === 3) events.push({ id: uid("ev_"), title: "Junta Médica", category: "Junta Médica", startsAt: iso(19), endsAt: iso(21), location: "GEMP — Alvorada/RS", description: "Atendimento da Junta Médica. Chegar com antecedência e procurar a recepção.", capacity: 0, price: 0, active: true, source: "seed" });
    if (dow === 6) {
      events.push({ id: uid("ev_"), title: "Junta Médica", category: "Junta Médica", startsAt: iso(14), endsAt: iso(17), location: "GEMP — Alvorada/RS", description: "Atendimento da Junta Médica. Chegar com antecedência e procurar a recepção.", capacity: 0, price: 0, active: true, source: "seed" });
      events.push({ id: uid("ev_"), title: "Trabalho de Sábado", category: "Trabalhos/Umbanda", startsAt: iso(19), endsAt: iso(22), location: "GEMP — Alvorada/RS", description: "Trabalho espiritual de sábado, aberto à assistência.", capacity: 0, price: 0, active: true, source: "seed" });
    }
  }
  return {
    version: 7,
    seededAt: new Date().toISOString(),
    settings: { pixKey: "", pixName: "GEMP Grupo Espírita Mensageiros da Paz", pixCity: "Alvorada", houseName: "GEMP — Grupo Espírita Mensageiros da Paz",
      adminPasswordHash: "", googleCalendarUrl: "", googleCalendarCategory: "Trabalhos/Umbanda",
      googleSync: { lastSyncAt: null, lastAttemptAt: null, lastError: null, count: 0 },
      recessDates: [...DEFAULT_RECESS_DATES],
      defaultContributionAmount: 0, secretaryWhatsapp: "" },
    events,
    members: [],
    shifts: [],
    memberNotices: [],
    charges: [],
    registrations: [],
    notices: [
      { id: uid("av_"), sector: "Secretaria", title: "Bem-vindo ao Sistema GEMP", body: "Aqui você acompanha o calendário de trabalhos, cursos e atendimentos, faz sua inscrição nos eventos e consulta suas contribuições na área do membro. Dúvidas, fale com a secretaria.", createdAt: new Date().toISOString(), active: true },
      { id: uid("av_"), sector: "Coordenação", title: "25 anos de Mensageiros da Paz", body: "Desde 2001 a casa acolhe quem busca amparo e orientação. Fique de olho no calendário para os trabalhos e eventos comemorativos.", createdAt: new Date().toISOString(), active: true },
    ],
  };
}

// Migração v1 -> v2: a agenda inicial foi semeada em UTC e aparecia 3h mais
// cedo (Junta Médica 16h/11h, Trabalho 16h). Corrige só os eventos do seed
// ainda com o horário errado; evento já ajustado na mão não casa o padrão.
// v5: escala de médiuns — tipo de trabalhador no membro, escalas e
// avisos individuais. Migração suave: só garante os campos novos.
export function ensureStateShape(state) {
  let changed = false;
  state.settings = state.settings || {};
  // v6: datas de recesso editáveis; estados antigos ganham o padrão
  // (30/12/2026 e 02/01/2027). Lista vazia salva pelo Admin é respeitada.
  if (!Array.isArray(state.settings.recessDates)) {
    state.settings.recessDates = [...DEFAULT_RECESS_DATES]; changed = true;
  } else {
    const normalized = normalizeRecessDates(state.settings.recessDates);
    if (JSON.stringify(normalized) !== JSON.stringify(state.settings.recessDates)) {
      state.settings.recessDates = normalized; changed = true;
    }
  }
  // marca os placeholders da agenda inicial já salvos (sem apagar nada),
  // para esconder duplicatas quando o Google cobre o mesmo dia/tipo
  const SEED_DESCRIPTIONS = new Set([
    "Atendimento da Junta Médica. Chegar com antecedência e procurar a recepção.",
    "Trabalho espiritual de sábado, aberto à assistência.",
  ]);
  for (const ev of state.events || []) {
    if (!ev.source && ["Junta Médica", "Trabalho de Sábado"].includes(ev.title) &&
        SEED_DESCRIPTIONS.has(ev.description)) { ev.source = "seed"; changed = true; }
  }
  if (!Array.isArray(state.shifts)) { state.shifts = []; changed = true; }
  if (!Array.isArray(state.memberNotices)) { state.memberNotices = []; changed = true; }
  for (const m of state.members || []) {
    if (!("workerType" in m)) { m.workerType = null; changed = true; }
    if (m.workerType && !["entidade", "cambao"].includes(m.workerType)) { m.workerType = null; changed = true; }
    // v7: classificação de contribuição (membros antigos = pagantes)
    if (!["pagante", "nao_pagante", "especial"].includes(m.contributionType)) {
      m.contributionType = "pagante"; changed = true;
    }
    if (!("specialAmount" in m)) { m.specialAmount = null; changed = true; }
  }
  // v7: valor padrão único + WhatsApp da secretaria (comprovantes)
  if (!("defaultContributionAmount" in state.settings)) {
    state.settings.defaultContributionAmount = 0; changed = true;
  }
  if (!("secretaryWhatsapp" in state.settings)) {
    state.settings.secretaryWhatsapp = ""; changed = true;
  }
  // v7: contribuições ganham mês de referência e fluxo de comprovante
  for (const c of state.charges || []) {
    if (!("referenceMonth" in c)) { c.referenceMonth = null; changed = true; }
    if (!("receipt" in c)) { c.receipt = null; changed = true; }
    if (!("confirmationMethod" in c)) {
      c.confirmationMethod = c.status === "paga" ? "manual" : null; changed = true;
    }
  }
  return changed;
}
function migrateState(state) {
  let changed = ensureStateShape(state);
  // v2 -> v3: categorias renomeadas (Trabalhos -> Trabalhos/Umbanda,
  // Atendimentos -> Junta Médica) nos eventos já salvos.
  for (const ev of state.events || []) {
    if (CATEGORY_RENAMES[ev.category]) { ev.category = CATEGORY_RENAMES[ev.category]; changed = true; }
  }
  // v3 -> v4: no aviso de boas-vindas já salvo, "mensalidades" vira
  // "contribuições" (só nesse aviso; demais avisos/dados intactos).
  for (const n of state.notices || []) {
    if (n.title === "Bem-vindo ao Sistema GEMP" && typeof n.body === "string" && n.body.includes("mensalidades")) {
      n.body = n.body.replaceAll("mensalidades", "contribuições");
      changed = true;
    }
  }
  if ((state.version || 1) >= 7) return changed;
  if ((state.version || 1) >= 2) { state.version = 7; return true; }
  const wrongStartHour = { "Junta Médica": [11, 16], "Trabalho de Sábado": [16] };
  for (const ev of state.events || []) {
    const hours = wrongStartHour[ev.title];
    if (!hours || !ev.startsAt) continue;
    const spHour = Number(new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23",
    }).format(new Date(ev.startsAt)));
    if (!hours.includes(spHour)) continue;
    ev.startsAt = new Date(new Date(ev.startsAt).getTime() + 3 * 3600000).toISOString();
    if (ev.endsAt) ev.endsAt = new Date(new Date(ev.endsAt).getTime() + 3 * 3600000).toISOString();
  }
  state.version = 7;
  return true;
}

// ---------- persistência (Blob privado) ----------
// O estado inteiro vive num único JSON. Duas armadilhas já causaram
// "salvou mas não persistiu" em produção:
// 1) get() do Blob pode responder do cache da CDN: depois de gravar,
//    a leitura seguinte devolvia o estado antigo (lista sem os
//    importados, prévia repetindo os mesmos "novos") e qualquer
//    gravação seguinte a partir dessa leitura velha apagava a anterior.
//    => toda leitura usa useCache:false.
// 2) etag global compartilhado entre requisições da mesma instância +
//    retry incondicional no conflito: uma escrita concorrente (ex.:
//    sincronização do Google) era sobrescrita, ou sobrescrevia.
//    => concorrência otimista de verdade: cada mutação relê o estado
//    fresco com o seu etag, grava com ifMatch e, em conflito, relê e
//    REAPLICA a mutação sobre o estado novo. Nunca grava sem condição
//    sobre um estado existente; se não conseguir, lança erro visível.
// 3) etag do get() vem do header da CDN e pode ser fraco (W/"..."):
//    ifMatch nunca casa e NENHUMA gravação passa. => etag vem do
//    head() (API, forte), lido antes do conteúdo.
// 4) put() ignora ifNoneMatch: seed com allowOverwrite:true podia
//    sobrescrever o estado real se uma leitura viesse vazia.
//    => createOnly usa allowOverwrite:false.
let memoryState = null;

function isConflict(err) {
  return err?.status === 412 || err?.statusCode === 412 ||
    err?.name === "BlobPreconditionFailedError" ||
    /precondition|if-?match|if-?none-?match|etag mismatch|conflict/i.test(String(err?.message || err));
}
// código curto e seguro da causa, para aparecer na tela do Admin e
// identificar a falha sem expor segredo nem detalhe interno.
function diagnosticCode(err) {
  const name = String(err?.name || "");
  const msg = String(err?.message || err || "");
  if (name === "BlobPreconditionFailedError" || /precondition|etag mismatch/i.test(msg)) return "precondition_failed";
  if (/writeState sem etag/i.test(msg)) return "sem_etag";
  if (/conflito de escrita persistente/i.test(msg)) return "conflito_persistente";
  if (name === "BlobAccessError" || /access denied|valid token/i.test(msg)) return "acesso_negado";
  if (name === "BlobStoreNotFoundError") return "store_nao_encontrada";
  if (name === "BlobStoreSuspendedError") return "store_suspensa";
  if (name === "BlobServiceRateLimited" || /rate limit|too many requests/i.test(msg)) return "rate_limit";
  if (name === "BlobServiceNotAvailable") return "blob_indisponivel";
  if (name === "BlobNotFoundError") return "nao_encontrado";
  if (err?.status || err?.statusCode) return `http_${err.status || err.statusCode}`;
  if (name && name !== "Error") return name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "desconhecido";
  return "desconhecido";
}
function saveError(err) {
  const code = diagnosticCode(err);
  console.error("[store] falha ao gravar estado:", code, err?.name, err?.message);
  return Object.assign(
    new Error(`Não foi possível salvar no servidor. Nada foi alterado; tente de novo em instantes. [código: ${code}]`),
    { status: 502, code, cause: err });
}
// O etag que o get() devolve vem do header HTTP servido pela CDN e pode
// vir FRACO (W/"..."), por exemplo quando a resposta é comprimida na
// borda. ifMatch usa comparação forte: etag fraco NUNCA casa, e toda
// gravação falha com precondition_failed mesmo sem concorrência — foi
// o que quebrou o salvamento em produção. O etag confiável é o do
// head() (API do Blob, forte e com aspas, ex.: '"abc123"').
function strongEtag(etag) {
  if (!etag) return null;
  const clean = String(etag).trim().replace(/^W\//i, "");
  return clean || null;
}

async function readBlobState() {
  const client = await getBlobClient();
  // head ANTES do get: se uma escrita concorrente cair entre os dois, o
  // conteúdo lido é mais novo que o etag e o ifMatch falha (retry
  // reaplica) — nunca o contrário, que sobrescreveria a escrita nova.
  let headEtag = null;
  if (typeof client.head === "function") {
    try {
      const meta = await client.head(STATE_PATH);
      headEtag = strongEtag(meta?.etag);
    } catch (err) {
      if (err?.name !== "BlobNotFoundError" && !/not.?found|404|does not exist/i.test(String(err?.message || err)))
        throw err;
      return null; // ainda não existe: quem chama semeia com createOnly
    }
  }
  const result = await client.get(STATE_PATH, { access: "private", useCache: false });
  if (!result || !result.stream) return null;
  const text = await new Response(result.stream).text();
  if (!text) return null;
  return { state: JSON.parse(text), etag: headEtag || strongEtag(result.blob?.etag) };
}

// leitura interna com etag (o etag pertence a ESTA leitura)
async function readStateWithEtag() {
  if (!blobConfigured()) {
    if (!memoryState) memoryState = seedState();
    migrateState(memoryState);
    return { state: structuredClone(memoryState), etag: null };
  }
  let found = null;
  try {
    found = await readBlobState();
  } catch (err) {
    // blob ainda não existe -> seed abaixo
    if (!/not.?found|404/i.test(String(err?.message || err))) throw err;
  }
  if (found?.state) {
    if (migrateState(found.state)) {
      // grava a migração sem atropelar escrita concorrente: em
      // conflito, devolve a leitura fresca (a migração reaplica depois)
      try {
        const etag = await writeState(found.state, found.etag);
        return { state: found.state, etag };
      } catch (err) {
        if (!isConflict(err)) throw err;
        const fresh = await readBlobState();
        if (fresh?.state) { migrateState(fresh.state); return fresh; }
      }
    }
    return found;
  }
  const seeded = seedState();
  try {
    const etag = await writeState(seeded, null, { createOnly: true });
    return { state: seeded, etag };
  } catch (err) {
    // createOnly falhou: se já existe estado (outra instância semeou, ou
    // a leitura anterior veio vazia por instabilidade), usa o existente
    // — NUNCA sobrescreve com o seed. Só propaga se nada existir mesmo.
    const fresh = await readBlobState().catch(() => null);
    if (fresh?.state) { migrateState(fresh.state); return fresh; }
    throw err;
  }
}

export async function readState() {
  return (await readStateWithEtag()).state;
}

// grava condicionado ao etag lido (ou só se ainda não existir, no seed).
// Retorna o novo etag. Erro de gravação NUNCA é engolido nem vira
// sobrescrita incondicional.
export async function writeState(state, etag = null, { createOnly = false } = {}) {
  if (!blobConfigured()) { memoryState = structuredClone(state); return null; }
  const { put } = await getBlobClient();
  const options = { access: "private", addRandomSuffix: false, allowOverwrite: true,
    contentType: "application/json", cacheControlMaxAge: 60 };
  // ATENÇÃO: put() do @vercel/blob NÃO aceita ifNoneMatch (só get aceita;
  // a opção é ignorada em silêncio). Create-only de verdade é
  // allowOverwrite:false — se o blob já existe, o put falha em vez de
  // sobrescrever o estado real com o seed.
  if (createOnly) options.allowOverwrite = false;
  else if (etag) options.ifMatch = strongEtag(etag);
  else throw saveError(new Error("writeState sem etag sobre estado existente"));
  const res = await put(STATE_PATH, JSON.stringify(state), options);
  return res?.etag || null;
}

// lê, muta e grava; fn pode lançar {status,error} para abortar sem gravar.
// Em conflito de escrita concorrente, relê o estado fresco e reaplica fn
// (as ações são reaplicáveis: importação deduplica, sync reaplica eventos,
// etc.). opts.skipWrite para ações só de leitura (prévia, exportação):
// não grava nada, nem bump de etag. Falha final de gravação lança erro
// com status 502 — a rota responde erro, nunca sucesso falso.
export async function mutateState(fn, { skipWrite = false, maxAttempts = 6 } = {}) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const { state, etag } = await readStateWithEtag();
    const result = await fn(state);
    if (skipWrite) return result;
    if (!blobConfigured()) { memoryState = structuredClone(state); return result; }
    try {
      await writeState(state, etag);
      return result;
    } catch (err) {
      if (!isConflict(err)) throw saveError(err);
      lastErr = err;
      // espera curta com jitter antes de reler e reaplicar
      await new Promise((r) => setTimeout(r, 40 * attempt + Math.random() * 60));
    }
  }
  throw saveError(lastErr || new Error("conflito de escrita persistente"));
}

// ---------- visões seguras ----------
export function publicEvent(ev, registrations = []) {
  const taken = registrations.filter((r) => r.eventId === ev.id && r.status !== "cancelada").length;
  const { googleUid, categoryManual, ...rest } = ev;
  return { ...rest, registered: taken, spotsLeft: ev.capacity > 0 ? Math.max(0, ev.capacity - taken) : null };
}
export function safeMember(m) {
  const { passwordHash, ...rest } = m;
  return rest;
}
export function onlyDigits(s) { return String(s || "").replace(/\D/g, ""); }
// configurações seguras para o cliente: o link secreto da agenda do Google
// nunca volta completo, só se está configurado + últimos caracteres.
export function safeSettings(settings = {}) {
  const { googleCalendarUrl, adminPasswordHash, ...rest } = settings;
  return {
    ...rest,
    googleCalendarCategory: rest.googleCalendarCategory || "Trabalhos/Umbanda",
    recessDates: normalizeRecessDates(rest.recessDates),
    googleSync: rest.googleSync || { lastSyncAt: null, lastAttemptAt: null, lastError: null, count: 0 },
    googleCalendarConfigured: Boolean(googleCalendarUrl || process.env.GOOGLE_CALENDAR_ICS_URL),
    googleCalendarSource: googleCalendarUrl ? "admin" : (process.env.GOOGLE_CALENDAR_ICS_URL ? "env" : null),
    googleCalendarHint: googleCalendarUrl ? `…${String(googleCalendarUrl).slice(-6)}` : "",
  };
}
