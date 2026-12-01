import {
  db,
  getTelegramConfig,
  listAppointments,
  listPrescriptions,
  listSymptoms,
} from './db.ts';
import type {
  BotButton,
  BotReplyMessage,
  SymptomCategory,
  SymptomLog,
} from '../src/types.ts';
import { SYMPTOM_CATEGORIES } from '../src/types.ts';

interface TelegramSession {
  chat_id: string;
  step: string;
  draft_category: string | null;
  draft_symptom: string | null;
  draft_severity: number | null;
}

const CATEGORY_LABELS: Record<SymptomCategory, string> = {
  Neurological: 'Neurológico',
  Respiratory: 'Respiratorio',
  Digestive: 'Digestivo',
  Musculoskeletal: 'Musculoesquelético',
  Cardiovascular: 'Cardiovascular',
  General: 'General',
};

const COMMON_SYMPTOMS_BY_CATEGORY: Record<SymptomCategory, string[]> = {
  Neurological: ['Dolor de cabeza', 'Migraña', 'Mareo', 'Niebla mental'],
  Respiratory: ['Congestión nasal', 'Tos seca', 'Falta de aire', 'Dolor de garganta'],
  Digestive: ['Reflujo ácido', 'Náuseas', 'Distensión abdominal', 'Cólico estomacal'],
  Musculoskeletal: ['Rigidez de cuello', 'Dolor lumbar', 'Dolor articular', 'Dolor muscular'],
  Cardiovascular: ['Palpitaciones', 'Pulso acelerado', 'Opresión en el pecho', 'Aturdimiento'],
  General: ['Fatiga', 'Febrícula', 'Insomnio', 'Escalofríos'],
};

const QUICK_TRIGGERS = [
  'Mal sueño',
  'Estrés',
  'Pantallas',
  'Cambio de clima',
  'Ayuno prolongado',
  'Deshidratación',
];

function isValidCategory(value: string): value is SymptomCategory {
  return (SYMPTOM_CATEGORIES as string[]).includes(value);
}

function getSession(chatId: string): TelegramSession | null {
  const row = db.prepare('SELECT * FROM telegram_sessions WHERE chat_id = ?').get(chatId) as
    | TelegramSession
    | undefined;
  return row || null;
}

function upsertSession(
  chatId: string,
  step: string,
  draftCategory: string | null,
  draftSymptom: string | null,
  draftSeverity: number | null
): void {
  db.prepare(
    `INSERT INTO telegram_sessions (chat_id, step, draft_category, draft_symptom, draft_severity, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(chat_id) DO UPDATE SET
       step = excluded.step,
       draft_category = excluded.draft_category,
       draft_symptom = excluded.draft_symptom,
       draft_severity = excluded.draft_severity,
       updated_at = datetime('now')`
  ).run(chatId, step, draftCategory, draftSymptom, draftSeverity);
}

function clearSession(chatId: string): void {
  db.prepare('DELETE FROM telegram_sessions WHERE chat_id = ?').run(chatId);
}

function insertTelegramSymptom(
  chatId: string,
  symptomName: string,
  category: SymptomCategory,
  severity: number,
  triggers: string | null,
  notes: string | null
): SymptomLog {
  const cleanName = symptomName.trim().slice(0, 80);
  const clampedSeverity = Math.min(10, Math.max(1, Math.round(severity)));
  const loggedAt = new Date().toISOString();

  const result = db
    .prepare(
      `INSERT INTO symptom_logs (
        symptom_name, category, severity, duration_minutes, triggers, notes, source, telegram_chat_id, logged_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'telegram', ?, ?)`
    )
    .run(cleanName, category, clampedSeverity, null, triggers, notes, chatId, loggedAt);

  return db.prepare('SELECT * FROM symptom_logs WHERE id = ?').get(result.lastInsertRowid) as unknown as SymptomLog;
}

function guessCategoryForSymptom(name: string): SymptomCategory {
  const lower = name.toLowerCase();
  if (/head|migraine|migrañ|cabeza|mareo|dizz|vertig|fog|niebla|aura|vision/.test(lower)) {
    return 'Neurological';
  }
  if (/cough|tos|sinus|congest|breath|aire|asthma|asma|throat|garganta/.test(lower)) {
    return 'Respiratory';
  }
  if (/stomach|estómago|estomago|nausea|náusea|reflux|reflujo|bloat|disten|acid|cramp|cólico/.test(lower)) {
    return 'Digestive';
  }
  if (/back|espalda|lumbar|neck|cuello|joint|articul|muscle|muscul|stiff|rigidez/.test(lower)) {
    return 'Musculoskeletal';
  }
  if (/heart|coraz|palpit|chest|pecho|pulse|pulso|pressure|presi/.test(lower)) {
    return 'Cardiovascular';
  }
  return 'General';
}

function categoryKeyboard(): BotButton[][] {
  return [
    [
      { text: 'Neurológico', callback_data: 'cat:Neurological' },
      { text: 'Respiratorio', callback_data: 'cat:Respiratory' },
    ],
    [
      { text: 'Digestivo', callback_data: 'cat:Digestive' },
      { text: 'Musculoesquelético', callback_data: 'cat:Musculoskeletal' },
    ],
    [
      { text: 'Cardiovascular', callback_data: 'cat:Cardiovascular' },
      { text: 'General', callback_data: 'cat:General' },
    ],
    [{ text: 'Cancelar', callback_data: 'cancel' }],
  ];
}

function symptomSuggestionsKeyboard(category: SymptomCategory): BotButton[][] {
  const items = COMMON_SYMPTOMS_BY_CATEGORY[category] || COMMON_SYMPTOMS_BY_CATEGORY.General;
  return [
    items.slice(0, 2).map((s) => ({ text: s, callback_data: `sym:${s}` })),
    items.slice(2, 4).map((s) => ({ text: s, callback_data: `sym:${s}` })),
    [{ text: 'Cancelar', callback_data: 'cancel' }],
  ];
}

function severityKeyboard(): BotButton[][] {
  return [
    [1, 2, 3, 4, 5].map((n) => ({ text: `${n}`, callback_data: `sev:${n}` })),
    [6, 7, 8, 9, 10].map((n) => ({ text: `${n}`, callback_data: `sev:${n}` })),
    [{ text: 'Cancelar', callback_data: 'cancel' }],
  ];
}

function triggersKeyboard(): BotButton[][] {
  return [
    QUICK_TRIGGERS.slice(0, 3).map((t) => ({ text: t, callback_data: `trig:${t}` })),
    QUICK_TRIGGERS.slice(3, 6).map((t) => ({ text: t, callback_data: `trig:${t}` })),
    [{ text: 'Omitir y Guardar', callback_data: 'trig:none' }],
  ];
}

export function buildRefillsReportText(): string {
  const prescriptions = listPrescriptions();
  if (prescriptions.length === 0) {
    return 'No hay recetas activas registradas.';
  }

  const urgent = prescriptions.filter((p) => p.refill_status !== 'nominal');
  const lines: string[] = [];
  if (urgent.length > 0) {
    lines.push(`Alertas de Reposición (${urgent.length} requieren atención):`);
    for (const rx of urgent) {
      const tag = rx.refill_status === 'overdue' ? 'VENCIDA' : 'REPONER PRONTO';
      lines.push(
        `• [${tag}] ${rx.medication_name} ${rx.dosage} — quedan ${rx.pills_remaining} (~${rx.days_remaining}d) · Próx: ${rx.next_refill_date}`
      );
    }
    lines.push('');
  }

  const nominal = prescriptions.filter((p) => p.refill_status === 'nominal');
  if (nominal.length > 0) {
    lines.push('Recetas al Día:');
    for (const rx of nominal) {
      lines.push(
        `• ${rx.medication_name} ${rx.dosage} — quedan ${rx.pills_remaining} (~${rx.days_remaining}d)`
      );
    }
  }

  return lines.join('\n');
}

function buildAppointmentsReportText(): string {
  const upcoming = listAppointments().filter((a) => a.status === 'upcoming');
  if (upcoming.length === 0) {
    return 'No hay citas médicas próximas programadas.';
  }
  const lines = [`Próximas Citas Médicas (${upcoming.length}):`];
  for (const appt of upcoming.slice(0, 5)) {
    const dt = new Date(appt.scheduled_at);
    const formatted = dt.toLocaleString('es-ES', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    lines.push(`• ${formatted} — ${appt.title} (${appt.doctor_name}, ${appt.specialty})`);
  }
  return lines.join('\n');
}

function buildSummaryReportText(): string {
  const logs = listSymptoms(7);
  const prescriptions = listPrescriptions();
  const urgentCount = prescriptions.filter((p) => p.refill_status !== 'nominal').length;

  if (logs.length === 0) {
    return `Resumen de Salud (7 días):\n• Síntomas registrados: 0\n• Recetas por reponer: ${urgentCount}\n\nEnvía /log para registrar un síntoma.`;
  }

  const avg = logs.reduce((acc, item) => acc + item.severity, 0) / logs.length;
  const peak = logs.reduce((max, item) => (item.severity > max.severity ? item : max), logs[0]);

  return [
    'Resumen de Salud (7 días):',
    `• Síntomas registrados: ${logs.length}`,
    `• Severidad promedio: ${avg.toFixed(1)} / 10`,
    `• Episodio pico: ${peak.symptom_name} (${peak.severity}/10)`,
    `• Recordatorios de reposición activos: ${urgentCount}`,
  ].join('\n');
}

export function processBotInput(
  chatId: string,
  textInput?: string,
  callbackData?: string,
  isSimulation = false
): BotReplyMessage {
  const config = getTelegramConfig();

  if (
    !isSimulation &&
    config.allowed_chat_id &&
    config.allowed_chat_id !== chatId &&
    textInput?.trim() !== '/pair'
  ) {
    return {
      text: 'Acceso restringido. Este bot de Historia Médica está vinculado a otro Chat ID de Telegram. Envía /pair para ver tu ID.',
    };
  }

  if (callbackData) {
    if (callbackData === 'cancel') {
      clearSession(chatId);
      return { text: 'Registro de síntoma cancelado. Envía /log cuando quieras iniciar de nuevo.' };
    }

    if (callbackData.startsWith('cat:')) {
      const category = callbackData.slice(4);
      if (!isValidCategory(category)) {
        return {
          text: 'Categoría no válida. Elige una opción del menú:',
          inline_keyboard: categoryKeyboard(),
        };
      }
      upsertSession(chatId, 'awaiting_symptom', category, null, null);
      return {
        text: `Categoría: ${CATEGORY_LABELS[category]}\nPaso 2/4 — Selecciona un síntoma frecuente o escribe el tuyo:`,
        inline_keyboard: symptomSuggestionsKeyboard(category),
      };
    }

    if (callbackData.startsWith('sym:')) {
      const session = getSession(chatId);
      const category =
        session?.draft_category && isValidCategory(session.draft_category)
          ? session.draft_category
          : 'General';
      const symptom = callbackData.slice(4).trim();
      upsertSession(chatId, 'awaiting_severity', category, symptom, null);
      return {
        text: `Síntoma: ${symptom} (${CATEGORY_LABELS[category]})\nPaso 3/4 — Califica la severidad de 1 (leve) a 10 (severo):`,
        inline_keyboard: severityKeyboard(),
      };
    }

    if (callbackData.startsWith('sev:')) {
      const session = getSession(chatId);
      const severity = Number.parseInt(callbackData.slice(4), 10);
      if (!session?.draft_symptom || Number.isNaN(severity) || severity < 1 || severity > 10) {
        clearSession(chatId);
        return { text: 'Sesión expirada. Envía /log para iniciar un nuevo registro.' };
      }
      upsertSession(chatId, 'awaiting_notes', session.draft_category, session.draft_symptom, severity);
      return {
        text: `Severidad: ${severity}/10\nPaso 4/4 — Elige un posible detonante, escribe una nota o pulsa Omitir y Guardar:`,
        inline_keyboard: triggersKeyboard(),
      };
    }

    if (callbackData.startsWith('trig:')) {
      const session = getSession(chatId);
      if (!session?.draft_symptom || !session.draft_severity) {
        clearSession(chatId);
        return { text: 'Sesión expirada. Envía /log para iniciar un nuevo registro.' };
      }
      const rawTrig = callbackData.slice(5);
      const trigger = rawTrig === 'none' ? null : rawTrig;
      const category =
        session.draft_category && isValidCategory(session.draft_category)
          ? session.draft_category
          : 'General';

      const saved = insertTelegramSymptom(
        chatId,
        session.draft_symptom,
        category,
        session.draft_severity,
        trigger,
        null
      );
      clearSession(chatId);

      return {
        text: `Guardado en SQLite (#${saved.id}):\n• ${saved.symptom_name} (${CATEGORY_LABELS[category]})\n• Severidad: ${saved.severity}/10${saved.triggers ? `\n• Detonante: ${saved.triggers}` : ''}`,
        loggedSymptom: saved,
      };
    }
  }

  const text = (textInput || '').trim();
  if (!text) {
    return { text: 'Envía /log para registrar un síntoma, o /help para ver todos los comandos.' };
  }

  const lower = text.toLowerCase();

  if (lower === '/start' || lower === '/help') {
    clearSession(chatId);
    return {
      text: [
        'Bot de Historia Médica — Síntomas y Cuidado',
        '',
        'Comandos disponibles:',
        '/log — Registro guiado de síntoma en 4 pasos',
        '/quick <síntoma> <1-10> — Registro rápido en una línea (ej. /quick Migraña 7)',
        '/refills — Consultar recetas y días restantes',
        '/appointments — Ver próximas citas médicas',
        '/summary — Resumen de tendencias de los últimos 7 días',
        '/pair — Mostrar tu Chat ID de Telegram para restringir acceso',
        '/cancel — Cancelar registro actual',
      ].join('\n'),
    };
  }

  if (lower === '/pair') {
    return {
      text: `Tu Chat ID de Telegram es: ${chatId}\nPégalo en Historia Médica → Telegram y Servidor → Chat ID Permitido para vincular tu cuenta.`,
    };
  }

  if (lower === '/cancel') {
    clearSession(chatId);
    return { text: 'Registro actual cancelado.' };
  }

  if (lower === '/refills') {
    return { text: buildRefillsReportText() };
  }

  if (lower === '/appointments') {
    return { text: buildAppointmentsReportText() };
  }

  if (lower === '/summary') {
    return { text: buildSummaryReportText() };
  }

  if (lower === '/log') {
    upsertSession(chatId, 'awaiting_category', null, null, null);
    return {
      text: 'Paso 1/4 — Elige una categoría de síntoma:',
      inline_keyboard: categoryKeyboard(),
    };
  }

  // Quick syntax: "/quick Migraña 7" or "Dolor de cabeza 6/10 tras pantallas"
  const quickMatch = text.match(/^(?:\/quick\s+)?([\p{L}\s-]{2,50}?)\s+(10|[1-9])(?:\/10)?(?:\s+(.+))?$/u);
  if (quickMatch && (lower.startsWith('/quick') || !getSession(chatId))) {
    const symptomName = quickMatch[1].trim();
    const severity = Number.parseInt(quickMatch[2], 10);
    const notes = quickMatch[3]?.trim() || null;
    const category = guessCategoryForSymptom(symptomName);
    const saved = insertTelegramSymptom(chatId, symptomName, category, severity, null, notes);
    clearSession(chatId);
    return {
      text: `Registro rápido guardado en SQLite (#${saved.id}):\n• ${saved.symptom_name} (${CATEGORY_LABELS[category]})\n• Severidad: ${saved.severity}/10${saved.notes ? `\n• Nota: ${saved.notes}` : ''}`,
      loggedSymptom: saved,
    };
  }

  const session = getSession(chatId);
  if (session) {
    if (session.step === 'awaiting_symptom') {
      const category =
        session.draft_category && isValidCategory(session.draft_category)
          ? session.draft_category
          : 'General';
      const customSymptom = text.slice(0, 80);
      upsertSession(chatId, 'awaiting_severity', category, customSymptom, null);
      return {
        text: `Síntoma: ${customSymptom} (${CATEGORY_LABELS[category]})\nPaso 3/4 — Califica la severidad de 1 a 10:`,
        inline_keyboard: severityKeyboard(),
      };
    }

    if (session.step === 'awaiting_severity') {
      const num = Number.parseInt(text, 10);
      if (Number.isNaN(num) || num < 1 || num > 10) {
        return {
          text: 'Por favor pulsa un botón de severidad o escribe un número del 1 al 10:',
          inline_keyboard: severityKeyboard(),
        };
      }
      upsertSession(chatId, 'awaiting_notes', session.draft_category, session.draft_symptom, num);
      return {
        text: `Severidad: ${num}/10\nPaso 4/4 — Elige un detonante, escribe una nota o pulsa Omitir y Guardar:`,
        inline_keyboard: triggersKeyboard(),
      };
    }

    if (session.step === 'awaiting_notes') {
      if (!session.draft_symptom || !session.draft_severity) {
        clearSession(chatId);
        return { text: 'Sesión expirada. Envía /log para empezar de nuevo.' };
      }
      const category =
        session.draft_category && isValidCategory(session.draft_category)
          ? session.draft_category
          : 'General';
      const saved = insertTelegramSymptom(
        chatId,
        session.draft_symptom,
        category,
        session.draft_severity,
        null,
        text.slice(0, 280)
      );
      clearSession(chatId);
      return {
        text: `Guardado en SQLite (#${saved.id}):\n• ${saved.symptom_name} (${CATEGORY_LABELS[category]})\n• Severidad: ${saved.severity}/10\n• Nota: ${saved.notes}`,
        loggedSymptom: saved,
      };
    }
  }

  return {
    text: 'No reconocí ese formato. Envía /log para registro guiado, o escribe "Dolor de cabeza 6" para registro rápido.',
  };
}

export async function sendTelegramMessage(chatId: string, reply: BotReplyMessage): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return false;

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text: reply.text,
  };

  if (reply.inline_keyboard && reply.inline_keyboard.length > 0) {
    payload.reply_markup = { inline_keyboard: reply.inline_keyboard };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function handleTelegramUpdate(update: Record<string, unknown>): Promise<BotReplyMessage | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

  if (update.callback_query && typeof update.callback_query === 'object') {
    const cq = update.callback_query as Record<string, unknown>;
    const msg = cq.message as Record<string, unknown> | undefined;
    const chat = msg?.chat as Record<string, unknown> | undefined;
    const chatId = chat?.id ? String(chat.id) : null;
    const data = typeof cq.data === 'string' ? cq.data : undefined;

    if (token && typeof cq.id === 'string') {
      fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: cq.id }),
      }).catch(() => {});
    }

    if (!chatId || !data) return null;
    const reply = processBotInput(chatId, undefined, data, false);
    await sendTelegramMessage(chatId, reply);
    return reply;
  }

  if (update.message && typeof update.message === 'object') {
    const msg = update.message as Record<string, unknown>;
    const chat = msg.chat as Record<string, unknown> | undefined;
    const chatId = chat?.id ? String(chat.id) : null;
    const text = typeof msg.text === 'string' ? msg.text : undefined;
    if (!chatId || !text) return null;

    const reply = processBotInput(chatId, text, undefined, false);
    await sendTelegramMessage(chatId, reply);
    return reply;
  }

  return null;
}

let pollingTimer: ReturnType<typeof setTimeout> | null = null;
let isPollingActive = false;

async function pollOnce(): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const config = getTelegramConfig();

  if (!token || config.polling_enabled !== 1) {
    isPollingActive = false;
    return;
  }

  try {
    const controller = new AbortController();
    const abortTimeout = setTimeout(() => controller.abort(), 15000);
    const offset = (config.last_update_id || 0) + 1;

    const response = await fetch(
      `https://api.telegram.org/bot${token}/getUpdates?offset=${offset}&timeout=10`,
      { signal: controller.signal }
    );
    clearTimeout(abortTimeout);

    if (response.ok) {
      const json = (await response.json()) as { ok: boolean; result?: Array<Record<string, unknown>> };
      let maxUpdateId = config.last_update_id || 0;
      if (json.ok && Array.isArray(json.result)) {
        for (const update of json.result) {
          const uid = typeof update.update_id === 'number' ? update.update_id : 0;
          if (uid > maxUpdateId) maxUpdateId = uid;
          await handleTelegramUpdate(update);
        }
      }
      db.prepare(
        `UPDATE telegram_config SET last_update_id = ?, last_poll_at = datetime('now'), updated_at = datetime('now') WHERE id = 1`
      ).run(maxUpdateId);
    }
  } catch {
    // Silent backoff on transient network issues
  }

  if (isPollingActive) {
    pollingTimer = setTimeout(() => {
      void pollOnce();
    }, 2500);
  }
}

export function syncPollingWorker(): void {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const config = getTelegramConfig();

  if (token && config.polling_enabled === 1) {
    if (!isPollingActive) {
      isPollingActive = true;
      void pollOnce();
    }
  } else {
    isPollingActive = false;
    if (pollingTimer) {
      clearTimeout(pollingTimer);
      pollingTimer = null;
    }
  }
}
