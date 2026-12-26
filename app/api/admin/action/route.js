import { NextResponse } from "next/server";
import { mutateState, checkAdmin, uid, hashPassword, onlyDigits, safeSettings, CATEGORIES, SECTORS } from "../../../../lib/store";
import { validateGoogleCalendarUrl, syncGoogleCalendar } from "../../../../lib/googleCalendar";
export const dynamic = "force-dynamic";

function fail(msg, status = 400) { throw Object.assign(new Error(msg), { status }); }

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
    const result = await mutateState((s) => {
      switch (action) {
        case "saveSettings": {
          s.settings = { ...s.settings,
            pixKey: String(data.pixKey || "").trim(),
            pixName: String(data.pixName || "").trim().slice(0, 60),
            pixCity: String(data.pixCity || "").trim().slice(0, 40),
            houseName: String(data.houseName || s.settings.houseName).trim().slice(0, 80) };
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
            if (s.events[i].source === "google") { ev.source = "google"; ev.googleUid = s.events[i].googleUid; }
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
          });
          if (data.password) member.passwordHash = hashPassword(data.password);
          const { passwordHash, ...safe } = member;
          return { member: safe };
        }
        case "deleteMember": {
          s.members = s.members.filter((m) => m.id !== data.id);
          return { ok: true };
        }
        case "createCharge": {
          const amount = Number(data.amount);
          if (!data.description || !(amount > 0)) fail("Informe descrição e valor da cobrança.");
          const targets = data.allMembers
            ? s.members.filter((m) => m.active !== false)
            : s.members.filter((m) => m.id === data.memberId);
          if (!targets.length) fail("Nenhum membro selecionado (cadastre membros ativos primeiro).");
          const created = targets.map((m) => {
            const charge = { id: uid("cob_"), memberId: m.id, description: String(data.description).slice(0, 140),
              amount, dueDate: data.dueDate || null, status: "pendente",
              createdAt: new Date().toISOString(), paidAt: null };
            s.charges.push(charge);
            return charge;
          });
          return { created: created.length, charges: created };
        }
        case "setChargeStatus": {
          const c = s.charges.find((x) => x.id === data.id);
          if (!c) fail("Cobrança não encontrada.", 404);
          if (!["pendente", "paga", "cancelada"].includes(data.status)) fail("Status inválido.");
          c.status = data.status;
          c.paidAt = data.status === "paga" ? (c.paidAt || new Date().toISOString()) : null;
          return { charge: c };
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
        default: fail("Ação desconhecida.");
      }
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
