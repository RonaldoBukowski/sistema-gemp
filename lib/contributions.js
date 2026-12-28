// Contribuições mensais dos membros: classificação, valor, status do
// botão do mês e fluxo de comprovante (app ou WhatsApp da secretaria).
// A baixa é manual pelo Admin; a estrutura já guarda método/provedor
// para uma futura baixa automática via gateway Pix.
import { currentMonthKey, monthLabel } from "./format.js";

export const CONTRIBUTION_TYPES = ["pagante", "nao_pagante", "especial"];
export const CONTRIBUTION_TYPE_LABEL = {
  pagante: "Pagante",
  nao_pagante: "Não pagante",
  especial: "Especial",
};
// classificação exibida na área do membro
export const MEMBER_CLASSIFICATION = {
  pagante: "MEMBRO OFICIAL",
  especial: "MEMBRO ESPECIAL",
  nao_pagante: "MEMBRO AUTORIZADO",
};

export function contributionTypeOf(member) {
  return CONTRIBUTION_TYPES.includes(member?.contributionType)
    ? member.contributionType : "pagante";
}
export function classificationOf(member) {
  return MEMBER_CLASSIFICATION[contributionTypeOf(member)];
}
// valor mensal do membro: pagante ou especial com valor próprio
// (specialAmount, campo "Valor (R$)" do Admin) paga esse valor;
// pagante em branco usa o valor padrão das Configurações, especial
// em branco fica sem valor, não pagante não gera contribuição.
export function monthlyAmountFor(member, settings) {
  const type = contributionTypeOf(member);
  if (type === "nao_pagante") return 0;
  if (member?.specialAmount != null && member.specialAmount !== "") {
    return Math.max(0, Number(member.specialAmount) || 0);
  }
  if (type === "especial") return 0;
  return Math.max(0, Number(settings?.defaultContributionAmount) || 0);
}

export function isValidMonthKey(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ""))) return false;
  return true;
}
// meses do ano letivo exibidos como botões (janeiro a dezembro do ano)
export function schoolYearMonths(year) {
  const y = Number(year) || Number(currentMonthKey().slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);
}

// status visual do botão do mês:
// verde = pago/confirmado; amarelo = comprovante enviado aguardando
// baixa; vermelho = em aberto vencido ou do mês atual; neutro
// tracejado = mês futuro ou sem lançamento.
export function contributionMonthStatus(charge, month, todayMonth = currentMonthKey()) {
  if (charge?.status === "paga") return "pago";
  if (charge?.status === "pendente") {
    if (charge.receipt?.status === "aguardando") return "aguardando";
    return month <= todayMonth ? "aberto" : "futuro";
  }
  return "sem-lancamento";
}

// visão segura da contribuição para o membro: nunca expõe o caminho
// privado do comprovante no Blob.
export function safeCharge(charge) {
  if (!charge) return charge;
  const { receipt, ...rest } = charge;
  const safeReceipt = receipt
    ? { status: receipt.status || null, channel: receipt.channel || null,
        fileName: receipt.fileName || null, uploadedAt: receipt.uploadedAt || null,
        reviewedAt: receipt.reviewedAt || null }
    : null;
  return { ...rest, receipt: safeReceipt };
}
// visão do Admin: idem, o arquivo só sai pela rota autenticada de
// comprovante; aqui vai só a existência dele.
export function adminCharge(charge) {
  const safe = safeCharge(charge);
  if (charge?.receipt?.path) safe.receipt = { ...safe.receipt, hasFile: true };
  return safe;
}

// link do WhatsApp da secretaria com mensagem pronta do comprovante
export function receiptWhatsAppUrl(secretaryWhatsapp, memberName, month, amountLabel) {
  const digits = String(secretaryWhatsapp || "").replace(/\D/g, "");
  if (!digits) return null;
  const number = digits.startsWith("55") ? digits : `55${digits}`;
  const text = `Olá, secretaria do GEMP! Sou ${memberName || "membro da casa"} e paguei a contribuição de ${monthLabel(month)}${amountLabel ? ` (${amountLabel})` : ""}. Segue o comprovante para a baixa. Obrigado(a)!`;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
