import crypto from "crypto";
import { get, put } from "@vercel/blob";
import { DEFAULT_RECESS_DATES, normalizeRecessDates } from "./format.js";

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
let memoryState = null;
let memoryEtag = null;

async function readBlobState() {
  const result = await get(STATE_PATH, { access: "private" });
  if (!result || !result.stream) return null;
  const text = await new Response(result.stream).text();
  if (!text) return null;
  return { state: JSON.parse(text), etag: result.blob?.etag || null };
}

export async function readState() {
  if (!blobConfigured()) {
    if (!memoryState) memoryState = seedState();
    migrateState(memoryState);
    return structuredClone(memoryState);
  }
  try {
    const found = await readBlobState();
    if (found?.state) {
      memoryEtag = found.etag;
      if (migrateState(found.state)) await writeState(found.state);
      return found.state;
    }
  } catch (err) {
    // blob ainda não existe -> seed abaixo
    if (!/not.?found|404/i.test(String(err?.message || err))) throw err;
  }
  const seeded = seedState();
  await writeState(seeded);
  return seeded;
}

export async function writeState(state) {
  if (!blobConfigured()) { memoryState = structuredClone(state); return; }
  const options = { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 0 };
  try {
    const res = await put(STATE_PATH, JSON.stringify(state), memoryEtag ? { ...options, ifMatch: memoryEtag } : options);
    memoryEtag = res.etag || null;
  } catch (err) {
    // conflito de concorrência: relê o etag e tenta uma vez sem condição
    const res = await put(STATE_PATH, JSON.stringify(state), options);
    memoryEtag = res.etag || null;
  }
}

// lê, muta e grava; fn pode lançar {status,error} para abortar sem gravar
export async function mutateState(fn) {
  const state = await readState();
  const result = await fn(state);
  await writeState(state);
  return result;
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
