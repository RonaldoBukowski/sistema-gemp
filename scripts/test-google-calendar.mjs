// Teste do parser iCal + aplicação da sincronização com agenda de exemplo.
// Uso: node scripts/test-google-calendar.mjs
import assert from "assert";
import { icalToEvents, applyGoogleEvents, validateGoogleCalendarUrl } from "../lib/ical.js";

// "hoje" fixo: quarta-feira 2026-12-23 12:00 em São Paulo (15:00 UTC)
const now = new Date("2026-12-23T15:00:00Z");

const ics = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Google Inc//Google Calendar 70.9054//EN",
  // trabalho semanal de sábado 19h (SP), com uma exceção (EXDATE 02/01)
  "BEGIN:VEVENT",
  "UID:trabalho-sabado@google.com",
  "DTSTART;TZID=America/Sao_Paulo:20261226T190000",
  "DTEND;TZID=America/Sao_Paulo:20261226T220000",
  "RRULE:FREQ=WEEKLY;BYDAY=SA",
  "EXDATE;TZID=America/Sao_Paulo:20270102T190000",
  "SUMMARY:Trabalho de Sábado",
  "LOCATION:GEMP — Alvorada/RS",
  "DESCRIPTION:Trabalho espiritual\\, aberto à assistência.",
  "END:VEVENT",
  // ocorrência alterada: 09/01 começa às 18h
  "BEGIN:VEVENT",
  "UID:trabalho-sabado@google.com",
  "RECURRENCE-ID;TZID=America/Sao_Paulo:20270109T190000",
  "DTSTART;TZID=America/Sao_Paulo:20270109T180000",
  "DTEND;TZID=America/Sao_Paulo:20270109T210000",
  "SUMMARY:Trabalho de Sábado (horário especial)",
  "END:VEVENT",
  // junta médica mensal, primeira quarta 19h
  "BEGIN:VEVENT",
  "UID:junta-mensal@google.com",
  "DTSTART;TZID=America/Sao_Paulo:20270106T190000",
  "DTEND;TZID=America/Sao_Paulo:20270106T210000",
  "RRULE:FREQ=MONTHLY;BYDAY=1WE;COUNT=3",
  "SUMMARY:Junta Médica mensal",
  "END:VEVENT",
  // evento único em UTC
  "BEGIN:VEVENT",
  "UID:unico@google.com",
  "DTSTART:20261231T230000Z",
  "DTEND:20270101T010000Z",
  "SUMMARY:Virada de Ano",
  "END:VEVENT",
  // dia inteiro
  "BEGIN:VEVENT",
  "UID:feriado@google.com",
  "DTSTART;VALUE=DATE:20270101",
  "DTEND;VALUE=DATE:20270102",
  "SUMMARY:Recesso de Ano Novo",
  "END:VEVENT",
  // cancelado: não entra
  "BEGIN:VEVENT",
  "UID:cancelado@google.com",
  "DTSTART;TZID=America/Sao_Paulo:20261227T100000",
  "DTEND;TZID=America/Sao_Paulo:20261227T120000",
  "STATUS:CANCELLED",
  "SUMMARY:Não vai acontecer",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

const events = icalToEvents(ics, { now, category: "Trabalhos/Umbanda" });
const byTitle = (t) => events.filter((e) => e.title.startsWith(t));

// semanal: sábados de 26/12 a ~abril, sem 02/01 (EXDATE)
const sabados = byTitle("Trabalho de Sábado");
assert(sabados.length >= 14, `esperava >=14 sábados, veio ${sabados.length}`);
assert(!sabados.some((e) => e.startsAt.startsWith("2027-01-02")), "EXDATE 02/01 deveria sair");
const primeiro = sabados[0];
assert.equal(primeiro.startsAt, "2026-12-26T22:00:00.000Z", "19h SP = 22h UTC");
assert.equal(primeiro.endsAt, "2026-12-27T01:00:00.000Z");
assert.equal(primeiro.source, "google");
assert.equal(primeiro.price, 0);
assert(primeiro.description.includes("espiritual, aberto"), "unescape de vírgula");

// ocorrência alterada mantém ID estável da ocorrência original
const especial = events.find((e) => e.title.includes("horário especial"));
assert(especial, "ocorrência alterada presente");
assert.equal(especial.startsAt, "2027-01-09T21:00:00.000Z", "18h SP = 21h UTC");
const idOriginal = icalToEvents(ics.replace("RECURRENCE-ID", "X-RECURRENCE-ID"), { now })
  .find((e) => e.startsAt === "2027-01-09T22:00:00.000Z");
assert.equal(especial.id, idOriginal.id, "ID estável mesmo com horário alterado");

// mensal 1ª quarta, COUNT=3
const juntas = byTitle("Junta Médica mensal");
assert.equal(juntas.length, 3);
assert.equal(juntas[0].startsAt, "2027-01-06T22:00:00.000Z");
assert.equal(juntas[1].startsAt, "2027-02-03T22:00:00.000Z");

// UTC e dia inteiro
assert.equal(byTitle("Virada")[0].startsAt, "2026-12-31T23:00:00.000Z");
assert.equal(byTitle("Recesso")[0].startsAt, "2027-01-01T03:00:00.000Z", "dia inteiro começa 00h SP");
assert.equal(byTitle("Não vai").length, 0, "cancelado fora");

// aplicação no estado: preserva manual, remove sumido, mantém inscrito inativo
const state = {
  events: [
    { id: "ev_manual", title: "Manual", category: "Eventos", startsAt: "2027-01-10T22:00:00.000Z", active: true },
    { id: "ev_g_sumiu", title: "Sumiu", source: "google", startsAt: "2027-01-10T22:00:00.000Z", active: true },
    { id: "ev_g_inscrito", title: "Cancelado com inscrição", source: "google", startsAt: "2027-01-10T22:00:00.000Z", active: true },
    { ...primeiro, capacity: 30, price: 10 },
  ],
  registrations: [{ id: "r1", eventId: "ev_g_inscrito", status: "confirmada" }],
};
const r = applyGoogleEvents(state, events);
assert(state.events.some((e) => e.id === "ev_manual"), "manual preservado");
assert(!state.events.some((e) => e.id === "ev_g_sumiu"), "sumido removido");
const inscrito = state.events.find((e) => e.id === "ev_g_inscrito");
assert(inscrito && inscrito.active === false, "com inscrição vira inativo, não some");
const atualizado = state.events.find((e) => e.id === primeiro.id);
assert.equal(atualizado.capacity, 30, "vagas do painel preservadas");
assert.equal(atualizado.price, 10, "preço do painel preservado");
assert(r.created > 0 && r.updated === 1 && r.removed === 1, JSON.stringify(r));

// validação de URL
assert(validateGoogleCalendarUrl("https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/private-xyz/basic.ics"));
assert(!validateGoogleCalendarUrl("http://calendar.google.com/calendar/ical/x/basic.ics"), "http recusado");
assert(!validateGoogleCalendarUrl("https://evil.example.com/calendar/ical/x/basic.ics"), "domínio estranho recusado");
assert(!validateGoogleCalendarUrl("https://calendar.google.com/outro/x.ics"), "fora de /calendar/ recusado");

console.log(`OK: ${events.length} eventos gerados; sync criou ${r.created}, atualizou ${r.updated}, removeu ${r.removed}.`);
