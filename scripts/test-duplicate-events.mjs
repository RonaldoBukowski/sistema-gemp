// Teste das regras de duplicata da agenda (lib/format.js).
// Uso: node scripts/test-duplicate-events.mjs
import assert from "assert";
import { duplicateHiddenIds, isPublicEvent } from "../lib/format.js";

const ev = (id, title, startsAt, extra = {}) => ({
  id, title, startsAt, endsAt: null, category: "Eventos",
  price: 0, capacity: 0, active: true, ...extra,
});

// Caso real: Google "ABERTURA UMBANDA" sex 05/03–dom 07/03/2027
// (dia inteiro, fim exclusivo 08/03 00h SP) x manual oficial
// sábado 06/03 19h30 SP (22h30 UTC), R$ 350, 44 vagas.
const googleAbertura = ev("g-abertura", "ABERTURA UMBANDA", "2027-03-05T03:00:00.000Z",
  { endsAt: "2027-03-08T03:00:00.000Z", source: "google" });
const manualAbertura = ev("m-abertura", "Abertura Umbanda", "2027-03-06T22:30:00.000Z",
  { endsAt: "2027-03-07T01:30:00.000Z", price: 350, capacity: 44 });
let hidden = duplicateHiddenIds([googleAbertura, manualAbertura]);
assert(hidden.has("g-abertura"), "Google duplicado deveria sumir do público");
assert(!hidden.has("m-abertura"), "manual oficial deveria continuar visível");
assert.equal(isPublicEvent(googleAbertura, [googleAbertura, manualAbertura], []), false);
assert.equal(isPublicEvent(manualAbertura, [googleAbertura, manualAbertura], []), true);

// mesmo dia e mesmo título, manual com preço: some o Google,
// nunca os dois
const g2 = ev("g2", "Retiro", "2027-04-10T12:00:00.000Z", { source: "google" });
const m2 = ev("m2", "RETIRO", "2027-04-10T22:00:00.000Z", { price: 100 });
hidden = duplicateHiddenIds([g2, m2]);
assert(hidden.has("g2") && !hidden.has("m2"), "manual pago no mesmo dia prevalece");

// manual só com vagas (sem preço) também é o oficial; título
// normalizado ignora acento/caixa
const g3 = ev("g3", "Curso de Cambão", "2027-05-01T12:00:00.000Z", { source: "google" });
const m3 = ev("m3", "CURSO DE CAMBAO", "2027-05-03T12:00:00.000Z", { capacity: 20 });
hidden = duplicateHiddenIds([g3, m3]);
assert(hidden.has("g3") && !hidden.has("m3"), "manual com vagas a 2 dias esconde o Google");

// manual sem preço nem vagas NÃO esconde o Google; no mesmo dia
// vale a regra antiga (some o manual)
const g4 = ev("g4", "Palestra", "2027-05-08T22:00:00.000Z", { source: "google" });
const m4 = ev("m4", "Palestra", "2027-05-08T22:00:00.000Z");
hidden = duplicateHiddenIds([g4, m4]);
assert(!hidden.has("g4") && hidden.has("m4"), "manual gratuito segue a regra antiga");

// manual pago longe (> 3 dias) não esconde o Google
const g5 = ev("g5", "Retiro", "2027-04-10T12:00:00.000Z", { source: "google" });
const m5 = ev("m5", "Retiro", "2027-04-20T12:00:00.000Z", { price: 100 });
hidden = duplicateHiddenIds([g5, m5]);
assert(!hidden.has("g5") && !hidden.has("m5"), "10 dias de distância não é duplicata");

// fronteira: exatamente 3 dias esconde; 3 dias + 1h, não
const g6 = ev("g6", "Encontro", "2027-06-01T12:00:00.000Z", { source: "google" });
const m6a = ev("m6a", "Encontro", "2027-06-04T12:00:00.000Z", { price: 50 });
const m6b = ev("m6b", "Encontro", "2027-06-04T13:00:00.000Z", { price: 50 });
assert(duplicateHiddenIds([g6, m6a]).has("g6"), "3 dias exatos ainda é duplicata");
assert(!duplicateHiddenIds([g6, m6b]).has("g6"), "mais de 3 dias não é duplicata");

// Junta Médica fora da regra nova: manual pago perto não esconde
// o Google (tratamento existente preservado)
const g7 = ev("g7", "JUNTA MÉDICA", "2027-01-06T17:00:00.000Z",
  { source: "google", category: "Junta Médica" });
const m7 = ev("m7", "Junta Médica", "2027-01-07T17:00:00.000Z",
  { price: 40, category: "Junta Médica" });
hidden = duplicateHiddenIds([g7, m7]);
assert(!hidden.has("g7"), "Junta Médica do Google não some pela regra nova");

// manual inativo não esconde o Google
const g8 = ev("g8", "Retiro", "2027-04-10T12:00:00.000Z", { source: "google" });
const m8 = ev("m8", "Retiro", "2027-04-10T22:00:00.000Z", { price: 100, active: false });
assert(!duplicateHiddenIds([g8, m8]).has("g8"), "manual inativo não é oficial");

// regra antiga preservada: seed "Trabalho de Sábado" some quando
// o Google tem trabalho de Umbanda no mesmo dia
const seed = ev("seed1", "Trabalho de Sábado", "2027-01-09T22:00:00.000Z",
  { source: "seed", category: "Trabalhos/Umbanda" });
const g9 = ev("g9", "Gira de Caboclos", "2027-01-09T22:00:00.000Z",
  { source: "google", category: "Trabalhos/Umbanda" });
hidden = duplicateHiddenIds([seed, g9]);
assert(hidden.has("seed1") && !hidden.has("g9"), "placeholder do seed continua oculto");

// título diferente perto não esconde nada
const g10 = ev("g10", "Abertura Umbanda", "2027-03-05T03:00:00.000Z", { source: "google" });
const m10 = ev("m10", "Encerramento Umbanda", "2027-03-06T22:30:00.000Z", { price: 350 });
hidden = duplicateHiddenIds([g10, m10]);
assert(!hidden.has("g10") && !hidden.has("m10"), "títulos diferentes não são duplicata");

console.log("test-duplicate-events: OK (11 cenários)");
