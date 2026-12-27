export function fmtDateTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" });
}
export function fmtDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long", year: "numeric" });
}
export function fmtTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}
// Valor para <input type="datetime-local"> no fuso da casa (America/Sao_Paulo),
// para editar um evento não deslocar o horário ao salvar.
export function toLocalInputValue(iso) {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function fmtMoney(v) {
  return Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// ---------- agrupamento por mês (fuso America/Sao_Paulo) ----------
const MONTH_NAMES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
export function spParts(iso) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(iso));
  return Object.fromEntries(parts.map((x) => [x.type, x.value]));
}
export function monthKeyOf(iso) { const p = spParts(iso); return `${p.year}-${p.month}`; }
export function dayKeyOf(iso) { const p = spParts(iso); return `${p.year}-${p.month}-${p.day}`; }
export function monthLabel(key) {
  const [y, m] = String(key).split("-").map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} de ${y}`;
}
export function currentMonthKey() { return monthKeyOf(new Date().toISOString()); }

// ---------- recesso e duplicatas da agenda inicial ----------
// Datas (YYYY-MM-DD, dia em America/Sao_Paulo) em que a casa está de
// recesso: eventos nesses dias somem do público e da escala, mas
// continuam no estado e visíveis no Admin. Editável em Configurações.
export const DEFAULT_RECESS_DATES = ["2026-12-30", "2027-01-02"];
export function normalizeRecessDates(value) {
  if (!Array.isArray(value)) return [...DEFAULT_RECESS_DATES];
  const valid = value.filter((d) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) return false;
    const date = new Date(`${d}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === d;
  });
  return [...new Set(valid)].sort();
}
export function isRecessEvent(ev, recessDates) {
  if (!ev?.startsAt) return false;
  return normalizeRecessDates(recessDates).includes(dayKeyOf(ev.startsAt));
}
// título sem acento/caixa, para comparar "Junta Médica" x "JUNTA MÉDICA"
export function normalizeTitle(title) {
  return String(title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}
export function isJuntaMedicaTitle(title) {
  return normalizeTitle(title).includes("junta medica");
}
// IDs dos eventos da agenda inicial/manuais escondidos por duplicata:
// quando o Google já cobre o mesmo tipo de evento no mesmo dia
// (America/Sao_Paulo), mostra só o do Google no público. O evento
// continua no estado e aparece no Admin como "Duplicata oculta".
export function duplicateHiddenIds(events) {
  const list = (events || []).filter((e) => e.active !== false && e.startsAt);
  const google = list.filter((e) => e.source === "google");
  const hidden = new Set();
  if (!google.length) return hidden;
  for (const ev of list) {
    if (ev.source === "google") continue;
    const day = dayKeyOf(ev.startsAt);
    const covered = google.some((g) => dayKeyOf(g.startsAt) === day && (
      normalizeTitle(g.title) === normalizeTitle(ev.title) ||
      (isJuntaMedicaTitle(g.title) && isJuntaMedicaTitle(ev.title)) ||
      // placeholder do seed: trabalho genérico de sábado; se o Google
      // tem trabalho de Umbanda no dia, é ele que vale
      (ev.source === "seed" && normalizeTitle(ev.title) === "trabalho de sabado" &&
        g.category === "Trabalhos/Umbanda")
    ));
    if (covered) hidden.add(ev.id);
  }
  return hidden;
}
// evento pode aparecer no público (home, calendário, página, inscrição)?
export function isPublicEvent(ev, events, recessDates) {
  if (!ev || ev.active === false) return false;
  if (isRecessEvent(ev, recessDates)) return false;
  return !duplicateHiddenIds(events || [ev]).has(ev.id);
}
// eventos ordenados -> [{key,label,isCurrent,events}] em ordem cronológica
export function groupEventsByMonth(events) {
  const sorted = [...events].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const groups = [];
  const cur = currentMonthKey();
  for (const ev of sorted) {
    const key = monthKeyOf(ev.startsAt);
    let g = groups.find((x) => x.key === key);
    if (!g) { g = { key, label: monthLabel(key), isCurrent: key === cur, events: [] }; groups.push(g); }
    g.events.push(ev);
  }
  return groups;
}
