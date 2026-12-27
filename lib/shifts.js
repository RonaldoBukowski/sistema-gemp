// Escala de médiuns: rodízio sugestivo dos trabalhos de Umbanda.
// Entidades e cambões rodam separadamente: quem trabalhou num trabalho
// folga no próximo (quando há gente suficiente) e as quantidades ficam
// equilibradas ao longo do mês.
import { monthKeyOf, monthLabel, isRecessEvent, duplicateHiddenIds } from "./format.js";

export const WORKER_TYPES = ["entidade", "cambao"];
export const WORKER_LABEL = { entidade: "Entidade", cambao: "Cambão" };

// trabalhos que entram na escala: Umbanda, fora de datas de recesso
// e sem duplicatas ocultas da agenda inicial
export function shiftEventsForMonth(events, month, recessDates) {
  const hidden = duplicateHiddenIds(events);
  return events
    .filter((e) => e.active !== false && e.category === "Trabalhos/Umbanda" &&
      monthKeyOf(e.startsAt) === month && !isRecessEvent(e, recessDates) && !hidden.has(e.id))
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
}

// Greedy equilibrado: a cada trabalho escolhe `perEvent` trabalhadores,
// preferindo quem folgou no trabalho anterior e quem tem menos escalas.
export function generateRotation(events, workers, perEventByType = {}) {
  const assignments = [];
  for (const type of WORKER_TYPES) {
    const pool = workers.filter((w) => w.workerType === type && w.active !== false)
      .sort((a, b) => String(a.name).localeCompare(String(b.name), "pt-BR"));
    if (!pool.length) continue;
    const per = Math.max(1, Math.min(pool.length,
      Number(perEventByType[type]) || Math.ceil(pool.length / 2)));
    const counts = new Map(pool.map((w) => [w.id, 0]));
    let previous = new Set();
    for (const ev of events) {
      const ranked = [...pool].sort((a, b) =>
        (previous.has(a.id) - previous.has(b.id)) ||
        (counts.get(a.id) - counts.get(b.id)) ||
        String(a.name).localeCompare(String(b.name), "pt-BR"));
      const chosen = ranked.slice(0, per);
      for (const w of chosen) {
        counts.set(w.id, counts.get(w.id) + 1);
        assignments.push({ eventId: ev.id, memberId: w.id, workerType: type });
      }
      previous = new Set(chosen.map((w) => w.id));
    }
  }
  const order = new Map(events.map((e, i) => [e.id, i]));
  return assignments.sort((a, b) =>
    (order.get(a.eventId) - order.get(b.eventId)) ||
    (a.workerType < b.workerType ? -1 : 1));
}

function fmtDayTime(iso) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
}

// Lista formatada para colar no WhatsApp (escala confirmada).
export function shiftWhatsAppText(shift, events, members, recessDates) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const lines = [`*Escala de trabalhos — ${monthLabel(shift.month)}*`, ""];
  const evs = shiftEventsForMonth(events, shift.month, recessDates);
  for (const ev of evs) {
    const assigned = shift.assignments.filter((a) => a.eventId === ev.id);
    if (!assigned.length) continue;
    lines.push(`*${ev.title}* — ${fmtDayTime(ev.startsAt)}`);
    for (const type of WORKER_TYPES) {
      const names = assigned.filter((a) => a.workerType === type)
        .map((a) => byId.get(a.memberId)?.name).filter(Boolean);
      if (names.length) lines.push(`${type === "entidade" ? "Entidades" : "Cambões"}: ${names.join(", ")}`);
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

export function shiftCsvRows(shift, events, members, recessDates) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const evById = new Map(events.map((e) => [e.id, e]));
  const rows = [["Mês", "Trabalho", "Data/hora", "Trabalhador", "Tipo"]];
  const allowed = new Set(shiftEventsForMonth(events, shift.month, recessDates).map((e) => e.id));
  const sorted = [...shift.assignments].filter((a) => allowed.has(a.eventId)).sort((a, b) =>
    new Date(evById.get(a.eventId)?.startsAt || 0) - new Date(evById.get(b.eventId)?.startsAt || 0));
  for (const a of sorted) {
    const ev = evById.get(a.eventId);
    rows.push([monthLabel(shift.month), ev?.title || "", ev ? fmtDayTime(ev.startsAt) : "",
      byId.get(a.memberId)?.name || "", WORKER_LABEL[a.workerType] || a.workerType]);
  }
  return rows;
}
