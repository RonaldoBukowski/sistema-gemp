// Importação de membros (ex.: migração do SISCOM) — só via Admin.
// Formato aceito: { membros: [{ nome, cpf, telefone, endereco,
// nascimento, email, classificacao, funcao, observacoes }] }
// ou a lista direta. Prévia e importação usam a mesma análise, para
// o que o Admin confirma ser exatamente o que entra, sem duplicar.
import { onlyDigits } from "./store.js";

export const MAX_IMPORT_MEMBERS = 500;

export function normalizeName(name) {
  return String(name || "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

function cleanStr(v, max) {
  const s = String(v ?? "").trim().slice(0, max);
  return s || null;
}

// Valida e normaliza o arquivo; lança Error com mensagem amigável.
export function parseImportMembers(data) {
  const list = Array.isArray(data) ? data : data?.membros;
  if (!Array.isArray(list)) throw new Error("Arquivo inválido: esperado JSON com a lista \"membros\".");
  if (!list.length) throw new Error("Arquivo sem membros para importar.");
  if (list.length > MAX_IMPORT_MEMBERS)
    throw new Error(`Arquivo com ${list.length} membros; o limite é ${MAX_IMPORT_MEMBERS} por importação.`);
  return list.map((raw, i) => {
    if (!raw || typeof raw !== "object") throw new Error(`Registro ${i + 1} inválido.`);
    const nome = cleanStr(raw.nome ?? raw.name, 120);
    if (!nome) throw new Error(`Registro ${i + 1} sem nome.`);
    const cpf = onlyDigits(raw.cpf);
    if (cpf && cpf.length !== 11) throw new Error(`CPF inválido no registro de ${nome}.`);
    const classificacao = ["pagante", "nao_pagante", "especial"].includes(raw.classificacao)
      ? raw.classificacao : "pagante";
    const nascimento = cleanStr(raw.nascimento, 10);
    return {
      nome,
      cpf: cpf || null,
      telefone: onlyDigits(raw.telefone ?? raw.whatsapp) || null,
      endereco: cleanStr(raw.endereco, 240),
      nascimento: nascimento && /^\d{4}-\d{2}-\d{2}$/.test(nascimento) ? nascimento : null,
      email: cleanStr(raw.email, 120),
      classificacao,
      funcao: cleanStr(raw.funcao, 60),
      observacoes: cleanStr(raw.observacoes, 500),
    };
  });
}

// Classifica cada registro contra os membros existentes (e contra a
// própria lista): novo, já existe (CPF ou nome normalizado) e sem CPF.
export function analyzeImport(members, incoming) {
  const byCpf = new Map();
  const byName = new Map();
  for (const m of members) {
    const cpf = onlyDigits(m.cpf);
    if (cpf) byCpf.set(cpf, m);
    byName.set(normalizeName(m.name), m);
  }
  const seenCpf = new Set();
  const seenName = new Set();
  const rows = incoming.map((inc) => {
    const nameKey = normalizeName(inc.nome);
    const existing = (inc.cpf && byCpf.get(inc.cpf)) || byName.get(nameKey) || null;
    const dupInFile = (inc.cpf && seenCpf.has(inc.cpf)) || seenName.has(nameKey);
    if (inc.cpf) seenCpf.add(inc.cpf);
    seenName.add(nameKey);
    return { inc, existing: existing || (dupInFile ? { name: inc.nome } : null), dupInFile };
  });
  const novos = rows.filter((r) => !r.existing);
  return {
    rows,
    total: incoming.length,
    novos: novos.length,
    existentes: rows.length - novos.length,
    semCpf: incoming.filter((i) => !i.cpf).length,
    novosSemCpf: novos.filter((r) => !r.inc.cpf).length,
    pagantes: novos.filter((r) => r.inc.classificacao === "pagante").length,
    naoPagantes: novos.filter((r) => r.inc.classificacao === "nao_pagante").length,
  };
}
