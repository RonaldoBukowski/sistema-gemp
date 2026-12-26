// Sincronização com a agenda privada do Google Agenda via endereço
// secreto iCal. O link fica só no estado (Blob privado) e nunca é
// retornado ao cliente nem registrado em logs.
import { readState, mutateState, CATEGORIES } from "./store";
import { icalToEvents, applyGoogleEvents } from "./ical";
export { validateGoogleCalendarUrl } from "./ical";

const SYNC_INTERVAL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_ICAL_BYTES = 2 * 1024 * 1024;

async function fetchICalendar(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: "text/calendar" }, cache: "no-store" });
    if (!res.ok) throw new Error(`Google Agenda respondeu ${res.status}. Confira o link secreto.`);
    const reader = res.body?.getReader();
    if (!reader) {
      const text = await res.text();
      if (text.length > MAX_ICAL_BYTES) throw new Error("Agenda muito grande para sincronizar.");
      return text;
    }
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_ICAL_BYTES) { controller.abort(); throw new Error("Agenda muito grande para sincronizar."); }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    clearTimeout(timer);
  }
}

function syncSettings(state) {
  state.settings = state.settings || {};
  if (!state.settings.googleSync) {
    state.settings.googleSync = { lastSyncAt: null, lastAttemptAt: null, lastError: null, count: 0 };
  }
  return state.settings;
}

// link secreto: campo do admin tem prioridade; senão, variável de
// ambiente do servidor. O valor nunca sai do servidor.
function calendarUrl(state) {
  return state.settings?.googleCalendarUrl || process.env.GOOGLE_CALENDAR_ICS_URL || "";
}

export async function syncGoogleCalendar() {
  const state = await readState();
  const url = calendarUrl(state);
  if (!url) return { ok: false, error: "Agenda do Google não configurada." };
  const category = CATEGORIES.includes(state.settings.googleCalendarCategory)
    ? state.settings.googleCalendarCategory : "Trabalhos/Umbanda";
  try {
    const text = await fetchICalendar(url);
    if (!/BEGIN:VCALENDAR/.test(text)) throw new Error("O link não retornou uma agenda válida. Confira o endereço secreto iCal.");
    const events = icalToEvents(text, { category });
    const result = await mutateState((s) => {
      const r = applyGoogleEvents(s, events);
      const settings = syncSettings(s);
      settings.googleSync = {
        lastSyncAt: new Date().toISOString(),
        lastAttemptAt: new Date().toISOString(),
        lastError: null,
        count: r.total,
      };
      return r;
    });
    return { ok: true, ...result };
  } catch (err) {
    const message = err?.name === "AbortError"
      ? "Tempo esgotado ao buscar a agenda do Google."
      : String(err?.message || "Erro ao sincronizar com o Google Agenda.").slice(0, 200);
    await mutateState((s) => {
      const settings = syncSettings(s);
      settings.googleSync = { ...settings.googleSync, lastAttemptAt: new Date().toISOString(), lastError: message };
    }).catch(() => {});
    return { ok: false, error: message };
  }
}

// Chamado ao carregar eventos: sincroniza se passou do intervalo,
// sem travar a resposta em caso de erro.
export async function maybeSyncGoogleCalendar() {
  try {
    const state = await readState();
    if (!calendarUrl(state)) return;
    const last = state.settings.googleSync?.lastAttemptAt;
    if (last && Date.now() - new Date(last).getTime() < SYNC_INTERVAL_MS) return;
    await syncGoogleCalendar();
  } catch {
    // erro de sincronização nunca derruba a página
  }
}
