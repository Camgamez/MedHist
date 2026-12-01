import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DB_FILE_PATH,
  computePrescriptionFields,
  db,
  getTelegramConfig,
  listAppointments,
  listPrescriptions,
  listSymptoms,
} from './server/db.ts';
import {
  buildRefillsReportText,
  handleTelegramUpdate,
  processBotInput,
  sendTelegramMessage,
  syncPollingWorker,
} from './server/telegram.ts';
import type {
  Appointment,
  AppointmentStatus,
  CategoryBreakdownItem,
  ClinicalSummaryReport,
  DashboardPayload,
  SymptomCategory,
  SymptomLog,
  TrendPoint,
  TriggerBreakdownItem,
} from './src/types.ts';
import { SYMPTOM_CATEGORIES } from './src/types.ts';

const PORT = 3000;
const app = express();

app.use(express.json({ limit: '256kb' }));

function isValidCategory(val: unknown): val is SymptomCategory {
  return typeof val === 'string' && (SYMPTOM_CATEGORIES as string[]).includes(val);
}

function isValidStatus(val: unknown): val is AppointmentStatus {
  return val === 'upcoming' || val === 'completed' || val === 'cancelled';
}

function sanitizeText(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildDashboardPayload(daysInput: number): DashboardPayload {
  const days = [7, 14, 30, 90].includes(daysInput) ? daysInput : 30;
  const logs = listSymptoms(days);
  const prescriptions = listPrescriptions();
  const appointments = listAppointments();

  const totalSymptoms = logs.length;
  const avgSeverity =
    totalSymptoms > 0
      ? Number((logs.reduce((sum, l) => sum + l.severity, 0) / totalSymptoms).toFixed(1))
      : 0;
  const telegramLogsCount = logs.filter((l) => l.source === 'telegram').length;
  const telegramLogShare =
    totalSymptoms > 0 ? Math.round((telegramLogsCount / totalSymptoms) * 100) : 0;

  const refillsDueCount = prescriptions.filter((p) => p.refill_status !== 'nominal').length;
  const upcomingAppointments = appointments.filter((a) => a.status === 'upcoming');

  // Build continuous daily series for the requested window
  const dayMap = new Map<string, SymptomLog[]>();
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dayMap.set(key, []);
  }

  for (const log of logs) {
    const dayKey = log.logged_at.slice(0, 10);
    if (dayMap.has(dayKey)) {
      dayMap.get(dayKey)!.push(log);
    }
  }

  const trendSeries: TrendPoint[] = Array.from(dayMap.entries()).map(([date, dayLogs]) => {
    if (dayLogs.length === 0) {
      return { date, count: 0, avgSeverity: null, maxSeverity: null, symptoms: [] };
    }
    const avg = dayLogs.reduce((s, item) => s + item.severity, 0) / dayLogs.length;
    const max = Math.max(...dayLogs.map((item) => item.severity));
    return {
      date,
      count: dayLogs.length,
      avgSeverity: Number(avg.toFixed(1)),
      maxSeverity: max,
      symptoms: dayLogs.map((item) => item.symptom_name),
    };
  });

  const catTotals = new Map<SymptomCategory, { count: number; sumSev: number }>();
  for (const log of logs) {
    const prev = catTotals.get(log.category) || { count: 0, sumSev: 0 };
    catTotals.set(log.category, { count: prev.count + 1, sumSev: prev.sumSev + log.severity });
  }
  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(catTotals.entries())
    .map(([category, stats]) => ({
      category,
      count: stats.count,
      avgSeverity: Number((stats.sumSev / stats.count).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count);

  const trigTotals = new Map<string, { count: number; sumSev: number }>();
  for (const log of logs) {
    if (log.triggers) {
      const prev = trigTotals.get(log.triggers) || { count: 0, sumSev: 0 };
      trigTotals.set(log.triggers, { count: prev.count + 1, sumSev: prev.sumSev + log.severity });
    }
  }
  const triggerBreakdown: TriggerBreakdownItem[] = Array.from(trigTotals.entries())
    .map(([trigger, stats]) => ({
      trigger,
      count: stats.count,
      avgSeverity: Number((stats.sumSev / stats.count).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    days,
    kpis: {
      totalSymptoms,
      avgSeverity,
      telegramLogShare,
      refillsDueCount,
      upcomingAppointmentsCount: upcomingAppointments.length,
    },
    trendSeries,
    categoryBreakdown,
    triggerBreakdown,
    recentSymptoms: logs.slice(0, 8),
    prescriptions,
    upcomingAppointments,
  };
}

function buildSummaryReport(daysInput: number): ClinicalSummaryReport {
  const days = [7, 14, 30, 90].includes(daysInput) ? daysInput : 30;
  const dashboard = buildDashboardPayload(days);
  const allLogs = listSymptoms(days);
  const prescriptions = listPrescriptions();
  const appointments = listAppointments();

  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const symptomCounts = new Map<string, number>();
  for (const l of allLogs) {
    symptomCounts.set(l.symptom_name, (symptomCounts.get(l.symptom_name) || 0) + 1);
  }
  let mostFrequentSymptom: string | null = null;
  let maxFreq = 0;
  for (const [name, cnt] of symptomCounts.entries()) {
    if (cnt > maxFreq) {
      maxFreq = cnt;
      mostFrequentSymptom = name;
    }
  }

  const peakSeverity = allLogs.length > 0 ? Math.max(...allLogs.map((l) => l.severity)) : 0;

  return {
    generatedAt: endDate.toISOString(),
    periodDays: days,
    periodStart: startDate.toISOString().slice(0, 10),
    periodEnd: endDate.toISOString().slice(0, 10),
    symptomSummary: {
      totalLogs: allLogs.length,
      telegramLogs: allLogs.filter((l) => l.source === 'telegram').length,
      webLogs: allLogs.filter((l) => l.source === 'web').length,
      averageSeverity: dashboard.kpis.avgSeverity,
      peakSeverity,
      mostFrequentSymptom,
      mostAffectedCategory: dashboard.categoryBreakdown[0]?.category || null,
      topTriggers: dashboard.triggerBreakdown,
    },
    prescriptionsSummary: {
      activeCount: prescriptions.length,
      dueSoonCount: prescriptions.filter((p) => p.refill_status === 'due_soon').length,
      overdueCount: prescriptions.filter((p) => p.refill_status === 'overdue').length,
      items: prescriptions,
    },
    appointmentsSummary: {
      upcomingCount: appointments.filter((a) => a.status === 'upcoming').length,
      completedCount: appointments.filter((a) => a.status === 'completed').length,
      items: appointments,
    },
    recentLogs: allLogs.slice(0, 30),
  };
}

// Health & SQLite footprint endpoint
app.get('/api/health', (_req, res) => {
  const mem = process.memoryUsage();
  const symCount = (db.prepare('SELECT COUNT(*) AS count FROM symptom_logs').get() as { count: number }).count;
  const rxCount = (db.prepare('SELECT COUNT(*) AS count FROM prescriptions').get() as { count: number }).count;
  const apptCount = (db.prepare('SELECT COUNT(*) AS count FROM appointments').get() as { count: number }).count;
  let dbSizeBytes = 0;
  try {
    dbSizeBytes = fs.statSync(DB_FILE_PATH).size;
  } catch {
    dbSizeBytes = 0;
  }

  res.json({
    ok: true,
    engine: 'node:sqlite',
    dbFile: path.basename(DB_FILE_PATH),
    dbSizeKb: Number((dbSizeBytes / 1024).toFixed(1)),
    rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
    counts: {
      symptoms: symCount,
      prescriptions: rxCount,
      appointments: apptCount,
    },
  });
});

// Dashboard analytics endpoint
app.get('/api/dashboard', (req, res) => {
  const days = Number.parseInt(String(req.query.days || '30'), 10);
  res.json(buildDashboardPayload(days));
});

// Symptom Logs CRUD
app.get('/api/symptoms', (req, res) => {
  const days = req.query.days ? Number.parseInt(String(req.query.days), 10) : undefined;
  const category = req.query.category ? String(req.query.category) : undefined;
  const search = req.query.search ? String(req.query.search) : undefined;
  res.json(listSymptoms(days, category, search));
});

app.post('/api/symptoms', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const symptomName = sanitizeText(body.symptom_name, 100);
  const category = body.category;
  const severity = Number(body.severity);
  const durationMinutes =
    body.duration_minutes !== undefined && body.duration_minutes !== null && body.duration_minutes !== ''
      ? Number(body.duration_minutes)
      : null;
  const triggers = sanitizeText(body.triggers, 120);
  const notes = sanitizeText(body.notes, 500);
  const loggedAtRaw = sanitizeText(body.logged_at, 40);

  if (!symptomName) {
    res.status(400).json({ error: 'Symptom name is required.' });
    return;
  }
  if (!isValidCategory(category)) {
    res.status(400).json({ error: 'Valid symptom category is required.' });
    return;
  }
  if (!Number.isInteger(severity) || severity < 1 || severity > 10) {
    res.status(400).json({ error: 'Severity must be an integer between 1 and 10.' });
    return;
  }
  if (durationMinutes !== null && (Number.isNaN(durationMinutes) || durationMinutes < 0 || durationMinutes > 10080)) {
    res.status(400).json({ error: 'Duration must be between 0 and 10080 minutes.' });
    return;
  }

  let loggedAt = new Date().toISOString();
  if (loggedAtRaw) {
    const parsed = new Date(loggedAtRaw);
    if (Number.isNaN(parsed.getTime())) {
      res.status(400).json({ error: 'Invalid logged_at timestamp.' });
      return;
    }
    loggedAt = parsed.toISOString();
  }

  const result = db
    .prepare(
      `INSERT INTO symptom_logs (
        symptom_name, category, severity, duration_minutes, triggers, notes, source, telegram_chat_id, logged_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'web', NULL, ?)`
    )
    .run(symptomName, category, severity, durationMinutes, triggers, notes, loggedAt);

  const created = db.prepare('SELECT * FROM symptom_logs WHERE id = ?').get(result.lastInsertRowid) as unknown as SymptomLog;
  res.status(201).json(created);
});

app.delete('/api/symptoms/:id', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid symptom log ID.' });
    return;
  }
  const result = db.prepare('DELETE FROM symptom_logs WHERE id = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Symptom log not found.' });
    return;
  }
  res.json({ deleted: true, id });
});

// Prescriptions CRUD + Refill Action
app.get('/api/prescriptions', (_req, res) => {
  res.json(listPrescriptions());
});

app.post('/api/prescriptions', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const medicationName = sanitizeText(body.medication_name, 100);
  const dosage = sanitizeText(body.dosage, 60);
  const frequency = sanitizeText(body.frequency, 120);
  const prescriber = sanitizeText(body.prescriber, 100);
  const pharmacy = sanitizeText(body.pharmacy, 120);
  const pillsRemaining = Number(body.pills_remaining);
  const packSize = Number(body.pack_size || body.pills_remaining || 30);
  const dailyDoseCount = Number(body.daily_dose_count || 1);
  const refillThresholdDays = Number(body.refill_threshold_days || 7);
  const lastFilledAt = sanitizeText(body.last_filled_at, 20) || new Date().toISOString().slice(0, 10);
  const nextRefillDate = sanitizeText(body.next_refill_date, 20);
  const autoRemind = body.auto_remind === false || body.auto_remind === 0 ? 0 : 1;
  const notes = sanitizeText(body.notes, 300);

  if (!medicationName || !dosage || !frequency) {
    res.status(400).json({ error: 'Medication name, dosage, and frequency are required.' });
    return;
  }
  if (!Number.isFinite(pillsRemaining) || pillsRemaining < 0 || pillsRemaining > 1000) {
    res.status(400).json({ error: 'Pills remaining must be between 0 and 1000.' });
    return;
  }
  if (!Number.isFinite(dailyDoseCount) || dailyDoseCount <= 0 || dailyDoseCount > 24) {
    res.status(400).json({ error: 'Daily dose count must be greater than 0.' });
    return;
  }

  const computedDays = Math.floor(pillsRemaining / dailyDoseCount);
  const fallbackRefill = new Date();
  fallbackRefill.setDate(fallbackRefill.getDate() + computedDays);
  const resolvedRefillDate = nextRefillDate || fallbackRefill.toISOString().slice(0, 10);

  const result = db
    .prepare(
      `INSERT INTO prescriptions (
        medication_name, dosage, frequency, prescriber, pharmacy,
        pills_remaining, pack_size, daily_dose_count, refill_threshold_days,
        last_filled_at, next_refill_date, auto_remind, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      medicationName,
      dosage,
      frequency,
      prescriber,
      pharmacy,
      Math.round(pillsRemaining),
      Math.max(1, Math.round(packSize)),
      dailyDoseCount,
      Math.max(1, Math.round(refillThresholdDays)),
      lastFilledAt,
      resolvedRefillDate,
      autoRemind,
      notes
    );

  const created = db
    .prepare('SELECT * FROM prescriptions WHERE id = ?')
    .get(result.lastInsertRowid) as unknown as ReturnType<typeof computePrescriptionFields>;
  res.status(201).json(computePrescriptionFields(created));
});

app.post('/api/prescriptions/:id/refill', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid prescription ID.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id) as
    | ReturnType<typeof computePrescriptionFields>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Prescription not found.' });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const newPills = existing.pack_size > 0 ? existing.pack_size : 30;
  const daily = existing.daily_dose_count > 0 ? existing.daily_dose_count : 1;
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + Math.floor(newPills / daily));

  db.prepare(
    `UPDATE prescriptions SET pills_remaining = ?, last_filled_at = ?, next_refill_date = ? WHERE id = ?`
  ).run(newPills, today, nextDate.toISOString().slice(0, 10), id);

  const updated = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id) as unknown as ReturnType<
    typeof computePrescriptionFields
  >;
  res.json(computePrescriptionFields(updated));
});

app.patch('/api/prescriptions/:id', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid prescription ID.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id) as
    | ReturnType<typeof computePrescriptionFields>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Prescription not found.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const pillsRemaining =
    body.pills_remaining !== undefined ? Math.max(0, Math.round(Number(body.pills_remaining))) : existing.pills_remaining;
  const autoRemind =
    body.auto_remind !== undefined ? (body.auto_remind ? 1 : 0) : existing.auto_remind;

  db.prepare('UPDATE prescriptions SET pills_remaining = ?, auto_remind = ? WHERE id = ?').run(
    pillsRemaining,
    autoRemind,
    id
  );
  const updated = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id) as unknown as ReturnType<
    typeof computePrescriptionFields
  >;
  res.json(computePrescriptionFields(updated));
});

app.delete('/api/prescriptions/:id', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid prescription ID.' });
    return;
  }
  const result = db.prepare('DELETE FROM prescriptions WHERE id = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Prescription not found.' });
    return;
  }
  res.json({ deleted: true, id });
});

// Appointments CRUD
app.get('/api/appointments', (_req, res) => {
  res.json(listAppointments());
});

app.post('/api/appointments', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const title = sanitizeText(body.title, 120);
  const doctorName = sanitizeText(body.doctor_name, 100);
  const specialty = sanitizeText(body.specialty, 80);
  const location = sanitizeText(body.location, 160);
  const scheduledAtRaw = sanitizeText(body.scheduled_at, 40);
  const notes = sanitizeText(body.notes, 400);

  if (!title || !doctorName || !specialty || !scheduledAtRaw) {
    res.status(400).json({ error: 'Title, doctor name, specialty, and scheduled date/time are required.' });
    return;
  }
  const parsedDate = new Date(scheduledAtRaw);
  if (Number.isNaN(parsedDate.getTime())) {
    res.status(400).json({ error: 'Invalid appointment date/time.' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO appointments (title, doctor_name, specialty, location, scheduled_at, status, notes)
       VALUES (?, ?, ?, ?, ?, 'upcoming', ?)`
    )
    .run(title, doctorName, specialty, location, parsedDate.toISOString(), notes);

  const created = db.prepare('SELECT * FROM appointments WHERE id = ?').get(result.lastInsertRowid) as unknown as Appointment;
  res.status(201).json(created);
});

app.patch('/api/appointments/:id', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid appointment ID.' });
    return;
  }
  const body = req.body as Record<string, unknown>;
  if (!isValidStatus(body.status)) {
    res.status(400).json({ error: 'Invalid status value.' });
    return;
  }
  const result = db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(body.status, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as unknown as Appointment;
  res.json(updated);
});

app.delete('/api/appointments/:id', (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid appointment ID.' });
    return;
  }
  const result = db.prepare('DELETE FROM appointments WHERE id = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  res.json({ deleted: true, id });
});

// Clinical Summary Reports & Export
app.get('/api/reports/summary', (req, res) => {
  const days = Number.parseInt(String(req.query.days || '30'), 10);
  res.json(buildSummaryReport(days));
});

app.get('/api/reports/export', (req, res) => {
  const days = Number.parseInt(String(req.query.days || '30'), 10);
  const format = String(req.query.format || 'csv').toLowerCase();
  const report = buildSummaryReport(days);

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="historia-medica-reporte-${report.periodDays}d.json"`);
    res.send(JSON.stringify(report, null, 2));
    return;
  }

  const headers = [
    'ID',
    'Fecha de Registro',
    'Síntoma',
    'Categoría',
    'Severidad (1-10)',
    'Duración (min)',
    'Detonante',
    'Origen',
    'Notas',
  ];
  const rows = report.recentLogs.map((log) =>
    [
      log.id,
      log.logged_at,
      log.symptom_name,
      log.category,
      log.severity,
      log.duration_minutes ?? '',
      log.triggers ?? '',
      log.source,
      log.notes ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="historia-medica-sintomas-${report.periodDays}d.csv"`);
  res.send(csvContent);
});

// Telegram Configuration, Webhook & Simulator
app.get('/api/telegram/status', (_req, res) => {
  const config = getTelegramConfig();
  const recentTelegramLogsCount = (
    db.prepare(`SELECT COUNT(*) AS count FROM symptom_logs WHERE source = 'telegram'`).get() as { count: number }
  ).count;

  res.json({
    tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    webhookSecretConfigured: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim()),
    config,
    recentTelegramLogsCount,
  });
});

app.patch('/api/telegram/config', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const current = getTelegramConfig();

  const allowedChatId =
    body.allowed_chat_id !== undefined
      ? sanitizeText(body.allowed_chat_id, 64)
      : current.allowed_chat_id;
  const botUsername =
    body.bot_username !== undefined
      ? sanitizeText(body.bot_username, 64)
      : current.bot_username;
  const pollingEnabled =
    body.polling_enabled !== undefined ? (body.polling_enabled ? 1 : 0) : current.polling_enabled;
  const reminderHour =
    body.reminder_hour !== undefined
      ? Math.min(23, Math.max(0, Math.round(Number(body.reminder_hour))))
      : current.reminder_hour;

  db.prepare(
    `UPDATE telegram_config
     SET allowed_chat_id = ?, bot_username = ?, polling_enabled = ?, reminder_hour = ?, updated_at = datetime('now')
     WHERE id = 1`
  ).run(allowedChatId, botUsername, pollingEnabled, reminderHour);

  syncPollingWorker();
  res.json(getTelegramConfig());
});

app.post('/api/telegram/webhook', async (req, res) => {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) {
    res.status(403).json({ error: 'TELEGRAM_WEBHOOK_SECRET is not configured on the server.' });
    return;
  }

  const providedSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  const providedBuf = Buffer.from(providedSecret, 'utf8');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    res.status(401).json({ error: 'Invalid Telegram webhook secret.' });
    return;
  }

  const update = req.body as Record<string, unknown>;
  await handleTelegramUpdate(update);
  res.json({ ok: true });
});

app.post('/api/telegram/simulate', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const chatId = sanitizeText(body.chat_id, 64) || 'simulator-owner';
  const text = sanitizeText(body.text, 280) || undefined;
  const callbackData = sanitizeText(body.callback_data, 120) || undefined;

  if (!text && !callbackData) {
    res.status(400).json({ error: 'Provide either text or callback_data.' });
    return;
  }

  const reply = processBotInput(chatId, text, callbackData, true);
  res.json(reply);
});

app.post('/api/telegram/test-reminder', async (_req, res) => {
  const reportText = buildRefillsReportText();
  const config = getTelegramConfig();
  const tokenConfigured = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());

  let delivered = false;
  if (tokenConfigured && config.allowed_chat_id) {
    delivered = await sendTelegramMessage(config.allowed_chat_id, { text: reportText });
  }

  res.json({
    delivered,
    preview: reportText,
    reason: !tokenConfigured
      ? 'Vista previa generada localmente (configura TELEGRAM_BOT_TOKEN en el servidor para enviar mensajes reales).'
      : !config.allowed_chat_id
        ? 'Vista previa generada localmente (configura el Chat ID permitido para enviar a Telegram).'
        : delivered
          ? 'Enviado a tu chat de Telegram.'
          : 'La API de Telegram devolvió un error al enviar.',
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  syncPollingWorker();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Historia Médica server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
