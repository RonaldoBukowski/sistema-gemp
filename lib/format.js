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
