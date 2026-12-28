// Teste da persistência em Blob privado com mock fiel ao comportamento
// que quebrou em produção:
// - get() sem useCache:false devolve snapshot velho (cache da CDN);
// - get() devolve etag FRACO do header da CDN (W/"vN"): ifMatch com ele
//   nunca casa (comparação forte) — era o bug que travava todo salvamento;
// - head() devolve o etag forte da API ('"vN"'), que é o que ifMatch aceita;
// - put() IGNORA ifNoneMatch (não existe nas opções do put no SDK real);
//   create-only de verdade é allowOverwrite:false, que falha se já existe;
// - escrita concorrente (sync do Google) no meio da importação.
// Rode: node scripts/test-store-blob.mjs
process.env.BLOB_READ_WRITE_TOKEN = "mock-token";

const { __setBlobClientForTests, readState, mutateState, uid } =
  await import("../lib/store.js");
const { parseImportMembers, analyzeImport } = await import("../lib/importMembers.js");

let assertCount = 0;
function assert(cond, msg) {
  assertCount++;
  if (!cond) throw new Error("FALHOU: " + msg);
  console.log("ok -", msg);
}

// ---- mock do Blob ----
const blob = {
  body: null, etag: null, version: 0,
  cachedBody: null, cachedEtag: null, // snapshot do "CDN"
  onNextPut: null, failPuts: false, sawUseCacheFalse: false, putCount: 0,
  async head(path) {
    if (blob.body === null)
      throw Object.assign(new Error("The requested blob does not exist"), { name: "BlobNotFoundError" });
    return { etag: blob.etag, pathname: path, size: blob.body.length };
  },
  async get(path, opts = {}) {
    if (opts.useCache === false) blob.sawUseCacheFalse = true;
    const useCache = opts.useCache !== false;
    const body = useCache && blob.cachedBody !== null ? blob.cachedBody : blob.body;
    const etag = useCache && blob.cachedBody !== null ? blob.cachedEtag : blob.etag;
    if (body === null) return null;
    // header HTTP da CDN: etag fraco, como na resposta comprimida real
    return { stream: new Response(body).body, blob: { etag: `W/${etag}`, pathname: path } };
  },
  async put(path, body, opts = {}) {
    blob.putCount++;
    if (opts.cacheControlMaxAge !== undefined && opts.cacheControlMaxAge < 60)
      throw Object.assign(new Error("cacheControlMaxAge must be at least 60"), { status: 400 });
    if (blob.failPuts) throw Object.assign(new Error("blob indisponível"), { status: 500 });
    if (blob.onNextPut) { const hook = blob.onNextPut; blob.onNextPut = null; hook(); }
    // ifNoneMatch é ignorado pelo SDK real no put — não proteger nada aqui
    if (opts.allowOverwrite === false && blob.body !== null)
      throw Object.assign(new Error("Blob already exists"), { name: "BlobError" });
    if (opts.ifMatch && opts.ifMatch !== blob.etag)
      throw Object.assign(new Error("Precondition failed: ETag mismatch."),
        { name: "BlobPreconditionFailedError" });
    blob.version++;
    blob.body = String(body);
    blob.etag = `"v${blob.version}"`;
    // cache da CDN continua velho até "expirar" (não atualizamos aqui)
    return { etag: blob.etag, pathname: path };
  },
  // escrita externa (outra instância / sync do Google)
  externalWrite(mutate) {
    const state = JSON.parse(blob.body);
    mutate(state);
    blob.version++;
    blob.body = JSON.stringify(state);
    blob.etag = `"v${blob.version}"`;
  },
};
__setBlobClientForTests(blob);

// seed inicial (createOnly) + 1 membro existente, como em produção
let state = await readState();
assert(state.members.length === 0, "seed criado no Blob mockado");
await mutateState((s) => {
  s.members.push({ id: uid("mem_"), name: "Membro Existente", cpf: "11111111111",
    active: true, workerType: null, contributionType: "pagante", specialAmount: null });
});
state = await readState();
assert(state.members.length === 1, "1 membro persiste e é relido");
assert(blob.sawUseCacheFalse, "leituras usam useCache:false (sem snapshot velho)");

// congela o cache da CDN no estado de 1 membro: se alguma leitura
// usasse cache, a importação "sumiria" como em produção
blob.cachedBody = blob.body; blob.cachedEtag = blob.etag;

// importação de 44 com escrita concorrente do sync no meio:
// o primeiro put da importação sofre conflito (etag mudou), a mutação
// deve reler, reaplicar sobre o estado novo e persistir os 44
// SEM apagar o evento que o sync gravou.
const incoming = parseImportMembers({ membros: Array.from({ length: 44 }, (_, i) => ({
  nome: `Importado ${String(i + 1).padStart(2, "0")}`,
  cpf: i < 13 ? String(20000000000 + i) : null,
  classificacao: i % 2 ? "nao_pagante" : "pagante",
})) });
blob.onNextPut = () => blob.externalWrite((s) => {
  s.events.push({ id: "ev_sync", title: "Evento do sync", category: "Eventos",
    startsAt: new Date().toISOString(), active: true, source: "google" });
  s.settings.googleSync = { lastSyncAt: new Date().toISOString(), lastAttemptAt: null, lastError: null, count: 1 };
});
const importFn = (s) => {
  const a = analyzeImport(s.members, incoming);
  let imported = 0;
  for (const { inc, existing } of a.rows) {
    if (existing) continue;
    s.members.push({ id: uid("mem_"), createdAt: new Date().toISOString(),
      name: inc.nome, cpf: inc.cpf || "", whatsapp: "", email: "", group: "",
      active: true, workerType: null, contributionType: inc.classificacao,
      specialAmount: null, source: "importacao" });
    imported++;
  }
  return { imported, existentes: a.existentes };
};
const result = await mutateState(importFn);
assert(result.imported === 44, `importação retornou 44 (veio ${result.imported})`);

state = await readState();
assert(state.members.length === 45, `45 membros persistidos após conflito (veio ${state.members.length})`);
assert(state.events.some((e) => e.id === "ev_sync"), "evento do sync concorrente preservado (sem sobrescrita)");
const preview = analyzeImport(state.members, incoming);
assert(preview.novos === 0 && preview.existentes === 44, "prévia seguinte: 0 novos / 44 existentes");

// importar de novo não duplica
const again = await mutateState(importFn);
assert(again.imported === 0, "segunda importação importa 0");
assert((await readState()).members.length === 45, "continua 45 membros");

// prévia (skipWrite) não grava nem bumpa etag
const putsBefore = blob.putCount, etagBefore = blob.etag;
await mutateState((s) => analyzeImport(s.members, incoming), { skipWrite: true });
assert(blob.putCount === putsBefore && blob.etag === etagBefore, "skipWrite não grava");

// falha de gravação vira erro visível (502), nunca sucesso falso,
// e o estado gravado não muda
blob.failPuts = true;
let threw = null;
try {
  await mutateState((s) => { s.members.push({ id: uid("mem_"), name: "Não Deve Entrar" }); });
} catch (err) { threw = err; }
blob.failPuts = false;
assert(threw && threw.status === 502, `falha de gravação lança erro 502 (veio ${threw?.status})`);
assert(/\[código: [a-z0-9_]+\]/.test(threw.message) && threw.code,
  `erro traz código de diagnóstico visível (${threw.message})`);
state = await readState();
assert(state.members.length === 45 && !state.members.some((m) => m.name === "Não Deve Entrar"),
  "estado intacto após falha de gravação");

// conflito persistente (toda tentativa perde a corrida) também é erro
blob.onNextPut = null;
const realPut = blob.put.bind(blob);
let races = 0;
blob.put = async (path, body, opts) => {
  races++;
  blob.externalWrite((s) => { s.settings.googleSync = { count: races }; });
  return realPut(path, body, opts);
};
threw = null;
try { await mutateState((s) => { s.notices.push({ id: uid("av_"), title: "x" }); }); }
catch (err) { threw = err; }
blob.put = realPut;
assert(threw && threw.status === 502, "conflito persistente lança erro 502 em vez de sobrescrever");

// seed NUNCA sobrescreve estado existente, mesmo se uma leitura vier
// vazia: simula get/head dizendo "não existe" uma vez com estado real
// gravado — o createOnly (allowOverwrite:false) deve falhar e a leitura
// seguinte recuperar os 45 membros intactos.
const realHead = blob.head.bind(blob), realGet = blob.get.bind(blob);
let blindOnce = true;
blob.head = async (path) => {
  if (blindOnce) { blindOnce = false;
    throw Object.assign(new Error("The requested blob does not exist"), { name: "BlobNotFoundError" }); }
  return realHead(path);
};
state = await readState();
blob.head = realHead;
assert(state.members.length === 45,
  `leitura vazia transitória não semeia por cima do estado real (veio ${state.members.length})`);

console.log(`\nTODOS OS TESTES PASSARAM (${assertCount} verificações)`);
