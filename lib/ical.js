// Parser iCal (RFC 5545) enxuto para o feed secreto do Google Agenda.
// Suporta VEVENT, DTSTART/DTEND (UTC, TZID e dia inteiro), RRULE
// (DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY),
// EXDATE, RECURRENCE-ID (ocorrência alterada) e STATUS:CANCELLED.
import crypto from "crypto";
import { isJuntaMedicaTitle } from "./format.js";

const DAY = 86400000;

// ---------- fuso horário ----------
function tzOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUTC - Math.floor(date.getTime() / 1000) * 1000;
}
// horário de parede (componentes locais) num fuso -> instante UTC
export function wallToUtc({ y, mo, d, h = 0, mi = 0, s = 0 }, timeZone) {
  if (!timeZone || timeZone === "UTC") return new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  let guess = Date.UTC(y, mo - 1, d, h, mi, s);
  for (let i = 0; i < 2; i++) guess = Date.UTC(y, mo - 1, d, h, mi, s) - tzOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}
function utcToWall(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || "UTC", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute, s: p.second };
}

// ---------- parsing bruto ----------
function unfold(text) {
  return String(text || "").replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
}
function unescapeText(v) {
  return String(v || "")
    .replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\").trim();
}
function parseLine(line) {
  const idx = line.indexOf(":");
  if (idx < 0) return null;
  const [namePart, ...params] = line.slice(0, idx).split(";");
  const paramMap = {};
  for (const p of params) {
    const eq = p.indexOf("=");
    if (eq > 0) paramMap[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: namePart.toUpperCase(), params: paramMap, value: line.slice(idx + 1) };
}
// "20261223T190000", "20261223T220000Z" ou "20261223" (dia inteiro)
function parseDateValue(value, params = {}) {
  const v = String(value || "").trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return { allDay: true, wall: { y: +m[1], mo: +m[2], d: +m[3], h: 0, mi: 0, s: 0 }, timeZone: params.TZID || "America/Sao_Paulo" };
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!m) return null;
  const wall = { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +m[6] };
  const timeZone = m[7] ? "UTC" : (params.TZID || "America/Sao_Paulo");
  return { allDay: false, wall, timeZone };
}
function toInstant(parsed) {
  return wallToUtc(parsed.wall, parsed.timeZone);
}

export function parseICalendar(text) {
  const events = [];
  let cur = null;
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") { cur = { exdates: [] }; continue; }
    if (line === "END:VEVENT") { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const p = parseLine(line);
    if (!p) continue;
    switch (p.name) {
      case "UID": cur.uid = p.value.trim(); break;
      case "SUMMARY": cur.title = unescapeText(p.value); break;
      case "LOCATION": cur.location = unescapeText(p.value); break;
      case "DESCRIPTION": cur.description = unescapeText(p.value); break;
      case "STATUS": cur.status = p.value.trim().toUpperCase(); break;
      case "DTSTART": cur.start = parseDateValue(p.value, p.params); break;
      case "DTEND": cur.end = parseDateValue(p.value, p.params); break;
      case "RECURRENCE-ID": cur.recurrenceId = parseDateValue(p.value, p.params); break;
      case "RRULE": cur.rrule = p.value.trim(); break;
      case "EXDATE":
        for (const v of p.value.split(",")) {
          const d = parseDateValue(v, p.params);
          if (d) cur.exdates.push(d);
        }
        break;
    }
  }
  return events.filter((e) => e.uid && e.start);
}

// ---------- expansão de recorrência ----------
const WEEKDAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
function parseRRule(rrule) {
  const out = {};
  for (const part of String(rrule).split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) out[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1);
  }
  return out;
}
function wallDate(w) { return new Date(Date.UTC(w.y, w.mo - 1, w.d)); }
function addDaysWall(w, days) {
  const d = new Date(Date.UTC(w.y, w.mo - 1, w.d + days));
  return { ...w, y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate() };
}
// gera os inícios (wall) das ocorrências dentro da janela
function expandOccurrences(ev, windowStart, windowEnd) {
  const startWall = ev.start.wall;
  const tz = ev.start.timeZone;
  const startInstant = toInstant(ev.start);
  if (!ev.rrule) return [startWall];
  const rule = parseRRule(ev.rrule);
  const freq = (rule.FREQ || "").toUpperCase();
  const interval = Math.max(1, Number(rule.INTERVAL) || 1);
  const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  let until = null;
  if (rule.UNTIL) {
    const u = parseDateValue(rule.UNTIL, {});
    if (u) until = toInstant(u).getTime() + (u.allDay ? DAY - 1 : 0);
  }
  const byDay = rule.BYDAY ? rule.BYDAY.split(",").map((x) => x.trim()) : null;
  const byMonthDay = rule.BYMONTHDAY ? rule.BYMONTHDAY.split(",").map(Number) : null;
  const out = [];
  let produced = 0;
  const hardCap = 1000;
  const consider = (wall) => {
    const t = wallToUtc(wall, tz).getTime();
    if (t < startInstant.getTime()) return true; // antes do DTSTART: não conta
    if (until !== null && t > until) return false;
    produced++;
    if (produced > count) return false;
    if (t >= windowStart.getTime() - DAY && t <= windowEnd.getTime()) out.push(wall);
    return produced < count && t <= windowEnd.getTime();
  };
  if (freq === "DAILY") {
    for (let i = 0; i < hardCap; i++) if (!consider(addDaysWall(startWall, i * interval))) break;
  } else if (freq === "WEEKLY") {
    const days = byDay ? byDay.map((d) => WEEKDAYS[d.replace(/^[+-]?\d+/, "")]).filter((d) => d !== undefined)
      : [wallDate(startWall).getUTCDay()];
    const weekStart = addDaysWall(startWall, -wallDate(startWall).getUTCDay());
    outer: for (let w = 0; w < hardCap; w++) {
      for (const dow of [...days].sort((a, b) => a - b)) {
        if (!consider(addDaysWall(weekStart, w * 7 * interval + dow))) break outer;
      }
      if (wallToUtc(addDaysWall(weekStart, w * 7 * interval), tz).getTime() > windowEnd.getTime() + 7 * DAY) break;
    }
  } else if (freq === "MONTHLY" || freq === "YEARLY") {
    const stepMonths = freq === "YEARLY" ? 12 * interval : interval;
    outer2: for (let i = 0; i < hardCap; i++) {
      const base = new Date(Date.UTC(startWall.y, startWall.mo - 1 + i * stepMonths, 1));
      const y = base.getUTCFullYear(), mo = base.getUTCMonth() + 1;
      const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      let monthDays = [];
      if (byDay) {
        for (const spec of byDay) {
          const m = spec.match(/^([+-]?\d+)?([A-Z]{2})$/);
          if (!m) continue;
          const dow = WEEKDAYS[m[2]];
          const matches = [];
          for (let d = 1; d <= daysInMonth; d++) if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() === dow) matches.push(d);
          if (m[1]) {
            const n = Number(m[1]);
            const d = n > 0 ? matches[n - 1] : matches[matches.length + n];
            if (d) monthDays.push(d);
          } else monthDays.push(...matches);
        }
      } else if (byMonthDay) {
        monthDays = byMonthDay.map((d) => (d > 0 ? d : daysInMonth + d + 1)).filter((d) => d >= 1 && d <= daysInMonth);
      } else if (startWall.d <= daysInMonth) monthDays = [startWall.d];
      for (const d of [...new Set(monthDays)].sort((a, b) => a - b)) {
        if (!consider({ ...startWall, y, mo, d })) break outer2;
      }
      if (Date.UTC(y, mo - 1, 1) > windowEnd.getTime() + 32 * DAY) break;
    }
  } else {
    return [startWall];
  }
  return out;
}

export function googleEventId(uid, occurrenceStartIso) {
  const hash = crypto.createHash("sha256").update(`${uid}|${occurrenceStartIso}`).digest("hex").slice(0, 16);
  return `ev_g_${hash}`;
}

// Classificação pelo título: Junta Médica entra na categoria dela
// (fora da escala de médiuns); demais títulos usam a categoria padrão
// configurada no Admin.
export function googleCategoryForTitle(title, defaultCategory = "Trabalhos/Umbanda") {
  return isJuntaMedicaTitle(title) ? "Junta Médica" : defaultCategory;
}

// Converte o iCal em eventos do sistema dentro da janela
// (padrão: de ontem até ~4 meses à frente).
export function icalToEvents(text, { now = new Date(), category = "Trabalhos/Umbanda" } = {}) {
  const windowStart = new Date(now.getTime() - DAY);
  const windowEnd = new Date(now.getTime() + 122 * DAY);
  const raw = parseICalendar(text);
  const masters = raw.filter((e) => !e.recurrenceId);
  const overrides = new Map(); // uid|instante original -> evento
  for (const e of raw.filter((x) => x.recurrenceId)) {
    overrides.set(`${e.uid}|${toInstant(e.recurrenceId).toISOString()}`, e);
  }
  const out = [];
  const pushEvent = (ev, startInstant, occurrenceKeyIso) => {
    const durationMs = ev.end ? toInstant(ev.end).getTime() - toInstant(ev.start).getTime()
      : (ev.start.allDay ? DAY : 3600000);
    out.push({
      id: googleEventId(ev.uid, occurrenceKeyIso),
      title: (ev.title || "(sem título)").slice(0, 120),
      category: googleCategoryForTitle(ev.title, category),
      startsAt: startInstant.toISOString(),
      endsAt: new Date(startInstant.getTime() + Math.max(durationMs, 0)).toISOString(),
      location: (ev.location || "GEMP — Alvorada/RS").slice(0, 120),
      description: (ev.description || "").slice(0, 2000),
      capacity: 0,
      price: 0,
      active: true,
      source: "google",
      googleUid: ev.uid,
    });
  };
  for (const ev of masters) {
    if (ev.status === "CANCELLED") continue;
    const exdateKeys = new Set(ev.exdates.map((d) => toInstant(d).toISOString()));
    for (const wall of expandOccurrences(ev, windowStart, windowEnd)) {
      const startInstant = wallToUtc(wall, ev.start.timeZone);
      if (startInstant < windowStart || startInstant > windowEnd) continue;
      const key = startInstant.toISOString();
      if (exdateKeys.has(key)) continue;
      const override = overrides.get(`${ev.uid}|${key}`);
      if (override) {
        overrides.delete(`${ev.uid}|${key}`);
        if (override.status === "CANCELLED") continue;
        // ocorrência alterada: mantém o ID da ocorrência original
        pushEvent({ ...ev, ...override, uid: ev.uid }, toInstant(override.start), key);
      } else {
        pushEvent(ev, startInstant, key);
      }
    }
  }
  // overrides cuja ocorrência original ficou fora da expansão (ex.: série antiga)
  for (const ev of overrides.values()) {
    if (ev.status === "CANCELLED") continue;
    const startInstant = toInstant(ev.start);
    if (startInstant < windowStart || startInstant > windowEnd) continue;
    pushEvent(ev, startInstant, toInstant(ev.recurrenceId).toISOString());
  }
  return out.sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
}

export function validateGoogleCalendarUrl(raw) {
  let url;
  try { url = new URL(String(raw || "").trim()); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  const okHost = host === "calendar.google.com" || host === "www.google.com" || host === "google.com";
  if (!okHost || !url.pathname.startsWith("/calendar/")) return null;
  return url.toString();
}

// Aplica os eventos vindos do Google no estado: cria/atualiza os
// sincronizados, remove os que sumiram/cancelaram (com inscrições viram
// inativos para não quebrar o histórico) e preserva os manuais.
export function applyGoogleEvents(state, googleEvents) {
  const incoming = new Map(googleEvents.map((e) => [e.id, e]));
  const registeredEventIds = new Set((state.registrations || []).map((r) => r.eventId));
  let created = 0, updated = 0, removed = 0;
  const kept = [];
  for (const ev of state.events || []) {
    if (ev.source !== "google") { kept.push(ev); continue; }
    const next = incoming.get(ev.id);
    if (next) {
      incoming.delete(ev.id);
      // preserva vagas/preço e ajuste manual de categoria do painel;
      // categoria antiga diferente da sincronizada e do padrão antigo
      // ("Trabalhos/Umbanda") também é tratada como ajuste manual
      const manualCategory = ev.categoryManual ||
        (ev.category && ev.category !== next.category && ev.category !== "Trabalhos/Umbanda");
      kept.push({ ...next, capacity: ev.capacity || 0, price: ev.price || 0,
        ...(manualCategory ? { category: ev.category, categoryManual: true } : {}) });
      updated++;
    } else if (registeredEventIds.has(ev.id)) {
      kept.push({ ...ev, active: false });
    } else {
      removed++;
    }
  }
  for (const ev of incoming.values()) { kept.push(ev); created++; }
  state.events = kept;
  return { created, updated, removed, total: googleEvents.length };
}

