import { NextResponse } from "next/server";
import { mutateState, checkAdmin, uid, hashPassword, onlyDigits, safeSettings, CATEGORIES, SECTORS } from "../../../../lib/store";
import { validateGoogleCalendarUrl, syncGoogleCalendar } from "../../../../lib/googleCalendar";
import { WORKER_TYPES, WORKER_LABEL, shiftEventsForMonth, generateRotation, shiftWhatsAppText, shiftCsvRows } from "../../../../lib/shifts";
import { monthLabel, fmtDateTime, normalizeRecessDates, isRecessEvent, duplicateHiddenIds } from "../../../../lib/format";
import { CONTRIBUTION_TYPES, contributionTypeOf, monthlyAmountFor, isValidMonthKey, adminCharge } from "../../../../lib/contributions";
import { parseImportMembers, analyzeImport } from "../../../../lib/importMembers";
import crypto from "crypto";
export const dynamic = "force-dynamic";

function fail(msg, status = 400) { throw Object.assign(new Error(msg), { status }); }

// aviso no aplicativo quando a contribuição é confirmada (baixa)
function notifyContributionPaid(s, c) {
  s.memberNotices.push({ id: uid("avn_"), memberId: c.memberId,
    kind: "contribuicao", title: "Contribuição confirmada ✓",
    body: `Sua contribuição${c.referenceMonth ? ` de ${monthLabel(c.referenceMonth)}` : ""} foi confirmada pela secretaria. Obrigado(a)!`,
    dedupeKey: `contribuicao-paga:${c.id}:${c.paidAt || ""}`,
    createdAt: new Date().toISOString(), readAt: null });
}

export async function POST(req) {
  if (!(await checkAdmin(req))) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const { action, data = {} } = body;
  if (action === "syncGoogleCalendar") {
    const result = await syncGoogleCalendar();
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
    return NextResponse.json({ ok: true, sync: result });
  }
  try {
    // prévia/exportação não alteram o estado: não gravar (nem bump de etag)
    const readOnly = action === "previewImportMembers" || action === "exportShift";
    const result = await mutateState((s) => {
      switch (action) {
        case "saveSettings": {
          s.settings = { ...s.settings,
            pixKey: String(data.pixKey || "").trim(),
            pixName: String(data.pixName || "").trim().slice(0, 60),
            pixCity: String(data.pixCity || "").trim().slice(0, 40),
            houseName: String(data.houseName || s.settings.houseName).trim().slice(0, 80),
            defaultContributionAmount: Math.max(0, Number(data.defaultContributionAmount) || 0),
            secretaryWhatsapp: onlyDigits(data.secretaryWhatsapp) };
          return { settings: safeSettings(s.settings) };
        }
        case "saveRecessDates": {
          if (!Array.isArray(data.dates)) fail("Informe a lista de datas de recesso.");
          const dates = normalizeRecessDates(data.dates);
          if (dates.length !== new Set(data.dates).size) fail("Data de recesso inválida.");
          s.settings.recessDates = dates;
          return { settings: safeSettings(s.settings) };
        }
        case "saveGoogleCalendar": {
          const category = CATEGORIES.includes(data.category) ? data.category : "Trabalhos/Umbanda";
          if (data.url) {
            const url = validateGoogleCalendarUrl(data.url);
            if (!url) fail("Link inválido: cole o endereço secreto iCal do Google Agenda (https://calendar.google.com/calendar/ical/…).");
            s.settings.googleCalendarUrl = url;
            // força a próxima carga de eventos a sincronizar já
            s.settings.googleSync = { ...(s.settings.googleSync || {}), lastAttemptAt: null };
          }
          s.settings.googleCalendarCategory = category;
          return { settings: safeSettings(s.settings) };
        }
        case "removeGoogleCalendar": {
          s.settings.googleCalendarUrl = "";
          s.settings.googleSync = { lastSyncAt: null, lastAttemptAt: null, lastError: null, count: 0 };
          const registered = new Set(s.registrations.map((r) => r.eventId));
          s.events = s.events
            .filter((e) => e.source !== "google" || registered.has(e.id))
            .map((e) => (e.source === "google" ? { ...e, active: false } : e));
          return { settings: safeSettings(s.settings) };
        }
        case "saveEvent": {
          if (!data.title || !data.startsAt) fail("Informe título e data/hora do evento.");
          const ev = {
            id: data.id || uid("ev_"),
            title: String(data.title).trim().slice(0, 120),
            category: CATEGORIES.includes(data.category) ? data.category : "Eventos",
            startsAt: new Date(data.startsAt).toISOString(),
            endsAt: data.endsAt ? new Date(data.endsAt).toISOString() : null,
            location: String(data.location || "GEMP — Alvorada/RS").slice(0, 120),
            description: String(data.description || "").slice(0, 2000),
            capacity: Math.max(0, Number(data.capacity) || 0),
            price: Math.max(0, Number(data.price) || 0),
            active: data.active !== false,
          };
          const i = s.events.findIndex((e) => e.id === ev.id);
          if (i >= 0) {
            // evento sincronizado editado no painel continua sincronizado
            if (s.events[i].source === "google") { ev.source = "google"; ev.googleUid = s.events[i].googleUid;
              // categoria definida no painel é ajuste manual: a
              // sincronização seguinte não sobrescreve
              ev.categoryManual = true; }
            else if (s.events[i].source) ev.source = s.events[i].source;
            s.events[i] = ev;
          } else s.events.push(ev);
          return { event: ev };
        }
        case "deleteEvent": {
          s.events = s.events.filter((e) => e.id !== data.id);
          return { ok: true };
        }
        case "setRegistrationStatus": {
          const r = s.registrations.find((x) => x.id === data.id);
          if (!r) fail("Inscrição não encontrada.", 404);
          if (!["pendente", "confirmada", "cancelada"].includes(data.status)) fail("Status inválido.");
          r.status = data.status;
          r.paidAt = data.status === "confirmada" ? (r.paidAt || new Date().toISOString()) : null;
          return { registration: r };
        }
        case "saveMember": {
          if (!data.name || onlyDigits(data.cpf).length !== 11) fail("Informe nome e CPF válido (11 dígitos).");
          const cpf = onlyDigits(data.cpf);
          const dup = s.members.find((m) => onlyDigits(m.cpf) === cpf && m.id !== data.id);
          if (dup) fail("Já existe membro com este CPF.", 409);
          let member = s.members.find((m) => m.id === data.id);
          if (!member) {
            if (!data.password || String(data.password).length < 4) fail("Defina uma senha inicial (mín. 4 caracteres).");
            member = { id: uid("mem_"), createdAt: new Date().toISOString() };
            s.members.push(member);
          }
          Object.assign(member, {
            name: String(data.name).trim().slice(0, 120), cpf,
            whatsapp: onlyDigits(data.whatsapp), email: String(data.email || "").trim(),
            group: String(data.group || "").slice(0, 60), active: data.active !== false,
            workerType: WORKER_TYPES.includes(data.workerType) ? data.workerType : null,
            contributionType: CONTRIBUTION_TYPES.includes(data.contributionType) ? data.contributionType : "pagante",
            specialAmount: data.specialAmount === "" || data.specialAmount == null
              ? null : Math.max(0, Number(data.specialAmount) || 0),
          });
          if (data.password) member.passwordHash = hashPassword(data.password);
          const { passwordHash, ...safe } = member;
          return { member: safe };
        }
        case "previewImportMembers": {
          let incoming;
          try { incoming = parseImportMembers(data.file); }
          catch (e) { fail(e.message); }
          const a = analyzeImport(s.members, incoming);
          return { preview: { total: a.total, novos: a.novos, existentes: a.existentes,
            semCpf: a.semCpf, novosSemCpf: a.novosSemCpf,
            pagantes: a.pagantes, naoPagantes: a.naoPagantes,
            existentesNomes: a.rows.filter((r) => r.existing).map((r) => r.inc.nome).slice(0, 20) } };
        }
        case "importMembers": {
          let incoming;
          try { incoming = parseImportMembers(data.file); }
          catch (e) { fail(e.message); }
          const a = analyzeImport(s.members, incoming);
          let imported = 0;
          for (const { inc, existing } of a.rows) {
            if (existing) continue;
            // importado sem senha: login só depois que o Admin completar
            // CPF (se faltar) e definir a senha na edição do membro
            s.members.push({ id: uid("mem_"), createdAt: new Date().toISOString(),
              name: inc.nome, cpf: inc.cpf || "", whatsapp: inc.telefone || "",
              email: inc.email || "", group: "", active: true,
              workerType: null, contributionType: inc.classificacao,
              specialAmount: null, address: inc.endereco, birthDate: inc.nascimento,
              role: inc.funcao, notes: inc.observacoes, source: "importacao" });
            imported++;
          }
          return { imported, skippedExisting: a.existentes, semCpf: a.novosSemCpf };
        }
        case "deleteMember": {
          s.members = s.members.filter((m) => m.id !== data.id);
          return { ok: true };
        }
        case "createCharge": {
          const formAmount = Number(data.amount) || 0;
          if (!data.description) fail("Informe a descrição da contribuição.");
          const referenceMonth = isValidMonthKey(data.referenceMonth) ? data.referenceMonth : null;
          // grupos de geração: pagantes (valor próprio ou padrão) e/ou
          // especiais (valor estipulado no formulário; em branco, o
          // valor fixado no cadastro de cada especial). Sem grupo,
          // lança para o membro selecionado pelo valor do formulário.
          // allMembers (versões antigas) equivale a pagantes.
          const forPagantes = Boolean(data.forPagantes || data.allMembers);
          const forEspeciais = Boolean(data.forEspeciais);
          const active = s.members.filter((m) => m.active !== false);
          const groups = [];
          if (forPagantes) groups.push({ key: "pagantes",
            members: active.filter((m) => contributionTypeOf(m) === "pagante"),
            amountFor: (m) => monthlyAmountFor(m, s.settings) });
          if (forEspeciais) groups.push({ key: "especiais",
            members: active.filter((m) => contributionTypeOf(m) === "especial"),
            amountFor: (m) => formAmount > 0 ? formAmount : monthlyAmountFor(m, s.settings) });
          if (!groups.length) {
            if (!(formAmount > 0)) fail("Informe o valor da contribuição.");
            groups.push({ key: "membro",
              members: active.filter((m) => m.id === data.memberId),
              amountFor: () => formAmount });
          }
          if (!groups.some((g) => g.members.length))
            fail("Nenhum membro selecionado (cadastre membros ativos primeiro).");
          const created = [];
          let skipped = 0, skippedNoAmount = 0;
          const createdByGroup = {};
          for (const g of groups) {
            createdByGroup[g.key] = 0;
            for (const m of g.members) {
              const amount = g.amountFor(m);
              if (!(amount > 0)) { skippedNoAmount++; continue; }
              // mês de referência não duplica para o mesmo membro
              if (referenceMonth && s.charges.some((c) => c.memberId === m.id &&
                  c.referenceMonth === referenceMonth && c.status !== "cancelada")) { skipped++; continue; }
              const charge = { id: uid("cob_"), memberId: m.id, description: String(data.description).slice(0, 140),
                amount, dueDate: data.dueDate || null, status: "pendente",
                referenceMonth, receipt: null, confirmationMethod: null,
                createdAt: new Date().toISOString(), paidAt: null };
              s.charges.push(charge);
              created.push(charge);
              createdByGroup[g.key]++;
            }
          }
          return { created: created.length, skipped, skippedNoAmount,
            createdByGroup, charges: created.map(adminCharge) };
        }
        case "setChargeStatus": {
          const c = s.charges.find((x) => x.id === data.id);
          if (!c) fail("Contribuição não encontrada.", 404);
          if (!["pendente", "paga", "cancelada"].includes(data.status)) fail("Status inválido.");
          const wasPaid = c.status === "paga";
          c.status = data.status;
          c.paidAt = data.status === "paga" ? (c.paidAt || new Date().toISOString()) : null;
          if (data.status === "cancelada" && c.receipt?.status === "aguardando") {
            c.receipt = { ...c.receipt, status: "recusado", reviewedAt: new Date().toISOString() };
          }
          if (data.status === "paga") {
            c.confirmationMethod = c.confirmationMethod || "manual";
            if (c.receipt?.status === "aguardando") {
              c.receipt = { ...c.receipt, status: "confirmado", reviewedAt: new Date().toISOString() };
            }
            if (!wasPaid) notifyContributionPaid(s, c);
          }
          return { charge: adminCharge(c) };
        }
        case "setContributionType": {
          const m = s.members.find((x) => x.id === data.id);
          if (!m) fail("Membro não encontrado.", 404);
          if (!CONTRIBUTION_TYPES.includes(data.contributionType)) fail("Classificação inválida.");
          m.contributionType = data.contributionType;
          if ("specialAmount" in data) {
            m.specialAmount = data.specialAmount === "" || data.specialAmount == null
              ? null : Math.max(0, Number(data.specialAmount) || 0);
          }
          const { passwordHash, ...safe } = m;
          return { member: safe };
        }
        case "generateContributions": {
          const month = String(data.month || "");
          if (!isValidMonthKey(month)) fail("Informe o mês de referência das contribuições.");
          const created = [];
          let skippedExisting = 0, skippedNonPayer = 0, skippedNoAmount = 0;
          for (const m of s.members.filter((x) => x.active !== false)) {
            if (contributionTypeOf(m) === "nao_pagante") { skippedNonPayer++; continue; }
            const amount = monthlyAmountFor(m, s.settings);
            if (!(amount > 0)) { skippedNoAmount++; continue; }
            if (s.charges.some((c) => c.memberId === m.id && c.referenceMonth === month &&
                c.status !== "cancelada")) { skippedExisting++; continue; }
            const charge = { id: uid("cob_"), memberId: m.id,
              description: `Contribuição — ${monthLabel(month)}`,
              amount, dueDate: `${month}-10`, status: "pendente",
              referenceMonth: month, receipt: null, confirmationMethod: null,
              createdAt: new Date().toISOString(), paidAt: null };
            s.charges.push(charge);
            created.push(charge);
          }
          return { month, created: created.length, skippedExisting,
            skippedNonPayer, skippedNoAmount, charges: created.map(adminCharge) };
        }
        case "cancelMonthCharges": {
          const month = String(data.month || "");
          if (!isValidMonthKey(month)) fail("Informe o mês dos lançamentos a excluir.");
          let cancelled = 0, cancelledPaid = 0, total = 0;
          for (const c of s.charges) {
            if (c.referenceMonth !== month || c.status === "cancelada") continue;
            if (c.status === "paga") cancelledPaid++;
            total += c.amount || 0;
            c.status = "cancelada";
            c.paidAt = null;
            if (c.receipt?.status === "aguardando") {
              c.receipt = { ...c.receipt, status: "recusado", reviewedAt: new Date().toISOString() };
            }
            cancelled++;
          }
          return { month, cancelled, cancelledPaid, total };
        }
        case "reviewReceipt": {
          const c = s.charges.find((x) => x.id === data.id);
          if (!c) fail("Contribuição não encontrada.", 404);
          if (!c.receipt || c.receipt.status !== "aguardando")
            fail("Não há comprovante aguardando conferência nesta contribuição.", 409);
          if (!["aprovar", "recusar"].includes(data.decision)) fail("Decisão inválida.");
          const now = new Date().toISOString();
          if (data.decision === "aprovar") {
            c.receipt = { ...c.receipt, status: "confirmado", reviewedAt: now };
            c.status = "paga";
            c.paidAt = c.paidAt || now;
            c.confirmationMethod = "manual";
            notifyContributionPaid(s, c);
          } else {
            c.receipt = { ...c.receipt, status: "recusado", reviewedAt: now };
            c.status = "pendente";
            s.memberNotices.push({ id: uid("avn_"), memberId: c.memberId,
              kind: "contribuicao", title: "Comprovante não confirmado",
              body: `O comprovante da contribuição${c.referenceMonth ? ` de ${monthLabel(c.referenceMonth)}` : ""} não foi confirmado pela secretaria e o mês voltou a ficar em aberto. Confira o pagamento e envie o comprovante novamente, por favor.`,
              dedupeKey: `comprovante-recusado:${c.id}:${now}`,
              createdAt: now, readAt: null });
          }
          return { charge: adminCharge(c) };
        }
        // estrutura para baixa automática futura via gateway Pix:
        // o provedor confirma por id externo, sem comprovante manual
        case "confirmChargeByProvider": {
          const c = s.charges.find((x) => x.id === data.id);
          if (!c) fail("Contribuição não encontrada.", 404);
          if (!data.provider) fail("Informe o provedor de pagamento.");
          const wasPaid = c.status === "paga";
          c.status = "paga";
          c.paidAt = c.paidAt || new Date().toISOString();
          c.confirmationMethod = "gateway";
          c.paymentProvider = String(data.provider).slice(0, 60);
          c.providerPaymentId = data.providerPaymentId ? String(data.providerPaymentId).slice(0, 120) : null;
          if (!wasPaid) notifyContributionPaid(s, c);
          return { charge: adminCharge(c) };
        }
        case "saveNotice": {
          if (!data.title || !data.body) fail("Informe título e texto do aviso.");
          let notice = s.notices.find((n) => n.id === data.id);
          if (!notice) { notice = { id: uid("av_"), createdAt: new Date().toISOString() }; s.notices.push(notice); }
          Object.assign(notice, { sector: SECTORS.includes(data.sector) ? data.sector : "Secretaria",
            title: String(data.title).slice(0, 140), body: String(data.body).slice(0, 3000), active: data.active !== false });
          return { notice };
        }
        case "deleteNotice": {
          s.notices = s.notices.filter((n) => n.id !== data.id);
          return { ok: true };
        }

        case "setWorkerType": {
          const m = s.members.find((x) => x.id === data.id);
          if (!m) fail("Membro não encontrado.", 404);
          m.workerType = WORKER_TYPES.includes(data.workerType) ? data.workerType : null;
          const { passwordHash, ...safe } = m;
          return { member: safe };
        }
        case "generateShift": {
          const month = String(data.month || "");
          if (!/^\d{4}-\d{2}$/.test(month)) fail("Informe o mês da escala.");
          const events = shiftEventsForMonth(s.events, month, s.settings.recessDates);
          if (!events.length) fail(`Nenhum trabalho de Umbanda em ${monthLabel(month)}.`);
          const workers = s.members.filter((m) => m.active !== false && WORKER_TYPES.includes(m.workerType));
          if (!workers.length) fail("Marque trabalhadores como Entidade ou Cambão na aba Membros primeiro.");
          let shift = s.shifts.find((x) => x.month === month);
          if (shift?.status === "confirmada") fail("A escala deste mês já está confirmada. Ajuste manualmente ou exclua para gerar de novo.", 409);
          const assignments = generateRotation(events, workers, {
            entidade: Number(data.perEntidade) || 0, cambao: Number(data.perCambao) || 0,
          });
          if (!shift) {
            shift = { id: uid("esc_"), month, createdAt: new Date().toISOString() };
            s.shifts.push(shift);
          }
          Object.assign(shift, { status: "rascunho", assignments,
            confirmedAt: null, notifiedAt: null, updatedAt: new Date().toISOString() });
          return { shift };
        }
        case "saveShiftAssignments": {
          const shift = s.shifts.find((x) => x.id === data.id || x.month === data.month);
          if (!shift) fail("Escala não encontrada. Gere a sugestão primeiro.", 404);
          const events = shiftEventsForMonth(s.events, shift.month, s.settings.recessDates);
          const eventIds = new Set(events.map((e) => e.id));
          const seen = new Set();
          const next = [];
          for (const a of Array.isArray(data.assignments) ? data.assignments : []) {
            const member = s.members.find((m) => m.id === a.memberId);
            if (!member || !eventIds.has(a.eventId)) continue;
            const key = `${a.eventId}:${a.memberId}`;
            if (seen.has(key)) continue;
            seen.add(key);
            next.push({ eventId: a.eventId, memberId: a.memberId,
              workerType: WORKER_TYPES.includes(member.workerType) ? member.workerType
                : (WORKER_TYPES.includes(a.workerType) ? a.workerType : "entidade") });
          }
          // remoção depois de avisar -> aviso de alteração para o membro
          if (shift.status === "confirmada" && shift.notifiedAt) {
            const removed = (shift.assignments || []).filter((a) => !seen.has(`${a.eventId}:${a.memberId}`));
            for (const a of removed) {
              const ev = s.events.find((e) => e.id === a.eventId);
              s.memberNotices.push({ id: uid("avn_"), memberId: a.memberId, shiftId: shift.id,
                kind: "alteracao", title: "Alteração na escala",
                body: `Você saiu da escala do trabalho ${ev?.title || ""} de ${ev ? fmtDateTime(ev.startsAt) : ""}. Qualquer dúvida, fale com a coordenação.`,
                dedupeKey: `remocao:${shift.id}:${a.eventId}:${a.memberId}:${Date.now()}`,
                createdAt: new Date().toISOString(), readAt: null });
            }
          }
          shift.assignments = next;
          shift.updatedAt = new Date().toISOString();
          return { shift };
        }
        case "confirmShift": {
          const shift = s.shifts.find((x) => x.id === data.id || x.month === data.month);
          if (!shift) fail("Escala não encontrada.", 404);
          if (!shift.assignments?.length) fail("A escala está vazia.");
          shift.status = "confirmada";
          shift.confirmedAt = shift.confirmedAt || new Date().toISOString();
          shift.updatedAt = new Date().toISOString();
          return { shift };
        }
        case "deleteShift": {
          s.shifts = s.shifts.filter((x) => x.id !== data.id && x.month !== data.month);
          return { ok: true };
        }
        case "dispatchShiftNotices": {
          const shift = s.shifts.find((x) => x.id === data.id || x.month === data.month);
          if (!shift) fail("Escala não encontrada.", 404);
          if (shift.status !== "confirmada") fail("Confirme a escala antes de disparar os avisos.");
          const hiddenDup = duplicateHiddenIds(s.events);
          const byMember = new Map();
          for (const a of shift.assignments) {
            const evA = s.events.find((e) => e.id === a.eventId);
            if (!evA || isRecessEvent(evA, s.settings.recessDates) || hiddenDup.has(evA.id)) continue;
            if (!byMember.has(a.memberId)) byMember.set(a.memberId, []);
            byMember.get(a.memberId).push(a);
          }
          let created = 0, skipped = 0;
          for (const [memberId, list] of byMember) {
            const member = s.members.find((m) => m.id === memberId);
            if (!member) continue;
            const evs = list.map((a) => s.events.find((e) => e.id === a.eventId))
              .filter(Boolean).sort((x, y) => new Date(x.startsAt) - new Date(y.startsAt));
            const signature = crypto.createHash("sha256")
              .update(evs.map((e) => e.id).join(",")).digest("hex").slice(0, 16);
            const dedupeKey = `escala:${shift.id}:${memberId}:${signature}`;
            if (s.memberNotices.some((n) => n.dedupeKey === dedupeKey)) { skipped++; continue; }
            const typeLabel = WORKER_LABEL[list[0].workerType] || "";
            s.memberNotices.push({ id: uid("avn_"), memberId, shiftId: shift.id,
              kind: "escala", title: `Sua escala de ${monthLabel(shift.month)}`,
              body: `Você está escalado(a)${typeLabel ? ` como ${typeLabel}` : ""} nos trabalhos: ` +
                evs.map((e) => `${e.title} (${fmtDateTime(e.startsAt)})`).join("; ") + ".",
              dedupeKey, createdAt: new Date().toISOString(), readAt: null });
            created++;
          }
          shift.notifiedAt = new Date().toISOString();
          shift.updatedAt = new Date().toISOString();
          return { shift, noticesCreated: created, noticesSkipped: skipped };
        }
        case "exportShift": {
          const shift = s.shifts.find((x) => x.id === data.id || x.month === data.month);
          if (!shift) fail("Escala não encontrada.", 404);
          if (shift.status !== "confirmada") fail("Confirme a escala antes de exportar.");
          if (data.format === "whatsapp") return { text: shiftWhatsAppText(shift, s.events, s.members, s.settings.recessDates) };
          return { rows: shiftCsvRows(shift, s.events, s.members, s.settings.recessDates) };
        }
        default: fail("Ação desconhecida.");
      }
    }, { skipWrite: readOnly });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err.message, ...(err.code ? { code: err.code } : {}) },
      { status: err.status || 500 });
  }
}
