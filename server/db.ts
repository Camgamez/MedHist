import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Appointment,
  Prescription,
  SymptomCategory,
  SymptomLog,
  TelegramConfig,
} from '../src/types.ts';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'medical_history.db');
const rawDbPath = process.env.SQLITE_DB_PATH?.trim() || DEFAULT_DB_PATH;
export const DB_FILE_PATH = path.resolve(rawDbPath);

fs.mkdirSync(path.dirname(DB_FILE_PATH), { recursive: true });

export const db = new DatabaseSync(DB_FILE_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    doctor_name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    location TEXT,
    scheduled_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'cancelled')),
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS prescriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    medication_name TEXT NOT NULL,
    dosage TEXT NOT NULL,
    frequency TEXT NOT NULL,
    prescriber TEXT,
    pharmacy TEXT,
    pills_remaining INTEGER NOT NULL DEFAULT 30,
    pack_size INTEGER NOT NULL DEFAULT 30,
    daily_dose_count REAL NOT NULL DEFAULT 1,
    refill_threshold_days INTEGER NOT NULL DEFAULT 7,
    last_filled_at TEXT NOT NULL,
    next_refill_date TEXT NOT NULL,
    auto_remind INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS symptom_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    symptom_name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Neurological', 'Respiratory', 'Digestive', 'Musculoskeletal', 'Cardiovascular', 'General')),
    severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 10),
    duration_minutes INTEGER,
    triggers TEXT,
    notes TEXT,
    source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('telegram', 'web')),
    telegram_chat_id TEXT,
    logged_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS telegram_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    allowed_chat_id TEXT,
    bot_username TEXT,
    polling_enabled INTEGER NOT NULL DEFAULT 0,
    reminder_hour INTEGER NOT NULL DEFAULT 9,
    last_update_id INTEGER NOT NULL DEFAULT 0,
    last_poll_at TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS telegram_sessions (
    chat_id TEXT PRIMARY KEY,
    step TEXT NOT NULL,
    draft_category TEXT,
    draft_symptom TEXT,
    draft_severity INTEGER,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_symptom_logs_logged_at ON symptom_logs(logged_at);
  CREATE INDEX IF NOT EXISTS idx_symptom_logs_category ON symptom_logs(category);
  CREATE INDEX IF NOT EXISTS idx_appointments_scheduled_at ON appointments(scheduled_at);
`);

db.prepare(
  `INSERT OR IGNORE INTO telegram_config (id, allowed_chat_id, bot_username, polling_enabled, reminder_hour, last_update_id)
   VALUES (1, ?, ?, 0, 9, 0)`
).run(process.env.TELEGRAM_ALLOWED_CHAT_ID?.trim() || null, null);

function daysOffsetIso(offsetDays: number, hour = 9, minute = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function dateOnlyOffset(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function seedInitialDataIfEmpty(): void {
  const symptomCount = db.prepare('SELECT COUNT(*) AS count FROM symptom_logs').get() as { count: number };
  const rxCount = db.prepare('SELECT COUNT(*) AS count FROM prescriptions').get() as { count: number };
  const apptCount = db.prepare('SELECT COUNT(*) AS count FROM appointments').get() as { count: number };

  if (symptomCount.count > 0 || rxCount.count > 0 || apptCount.count > 0) {
    return;
  }

  const insertAppt = db.prepare(
    `INSERT INTO appointments (title, doctor_name, specialty, location, scheduled_at, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  insertAppt.run(
    'Control Neurológico de Migraña',
    'Dra. Elena Morales',
    'Neurología',
    'Pabellón Médico Central, Cons. 410',
    daysOffsetIso(4, 10, 30),
    'upcoming',
    'Llevar reporte de frecuencia de síntomas de 30 días y revisar eficacia de Sumatriptán.'
  );
  insertAppt.run(
    'Panel Trimestral de Lípidos y Tiroides',
    'Dr. Marcus Chen',
    'Medicina Interna',
    'Laboratorio Diagnóstico Norte',
    daysOffsetIso(11, 8, 15),
    'upcoming',
    'Ayuno de 10 horas previo a la toma de muestra.'
  );
  insertAppt.run(
    'Control de Función Pulmonar',
    'Dra. Priya Nair',
    'Neumología',
    'Centro Respiratorio, Piso 2',
    daysOffsetIso(22, 14, 0),
    'upcoming',
    'Revisar frecuencia de uso del inhalador estacional.'
  );
  insertAppt.run(
    'Examen Preventivo Anual',
    'Dr. Marcus Chen',
    'Medicina Interna',
    'Laboratorio Diagnóstico Norte',
    daysOffsetIso(-26, 9, 30),
    'completed',
    'Signos vitales normales. Se recomendó mantener hidratación y magnesio.'
  );

  const insertRx = db.prepare(
    `INSERT INTO prescriptions (
      medication_name, dosage, frequency, prescriber, pharmacy,
      pills_remaining, pack_size, daily_dose_count, refill_threshold_days,
      last_filled_at, next_refill_date, auto_remind, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertRx.run(
    'Levotiroxina',
    '50 mcg',
    '1 tableta cada mañana',
    'Dr. Marcus Chen',
    'Farmacia Central #14',
    4,
    30,
    1,
    7,
    dateOnlyOffset(-26),
    dateOnlyOffset(4),
    1,
    'Tomar en ayunas 30 min antes del desayuno.'
  );
  insertRx.run(
    'Sumatriptán',
    '50 mg',
    'Según necesidad al inicio de migraña',
    'Dra. Elena Morales',
    'Farmacia Central #14',
    3,
    9,
    0.3,
    10,
    dateOnlyOffset(-20),
    dateOnlyOffset(10),
    1,
    'Máximo 2 tabletas en 24 horas. Reponer cuando queden 2 dosis.'
  );
  insertRx.run(
    'Cetirizina',
    '10 mg',
    '1 tableta cada noche',
    'Dra. Priya Nair',
    'MedCare Express',
    19,
    30,
    1,
    7,
    dateOnlyOffset(-11),
    dateOnlyOffset(19),
    1,
    'Control de alergia estacional.'
  );
  insertRx.run(
    'Glicinato de Magnesio',
    '200 mg',
    '1 cápsula en la noche',
    'Dra. Elena Morales',
    'MedCare Express',
    42,
    60,
    1,
    7,
    dateOnlyOffset(-18),
    dateOnlyOffset(42),
    0,
    'Apoyo preventivo para cefaleas tensionales.'
  );

  const insertSymptom = db.prepare(
    `INSERT INTO symptom_logs (
      symptom_name, category, severity, duration_minutes, triggers, notes, source, telegram_chat_id, logged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const sampleSymptoms: Array<[string, SymptomCategory, number, number, string, string, 'telegram' | 'web', number, number]> = [
    ['Cefalea Tensional', 'Neurological', 5, 90, 'Pantallas', 'Trabajo prolongado en escritorio sin pausas', 'telegram', -27, 17],
    ['Congestión Nasal', 'Respiratory', 4, 180, 'Polen', 'Congestión leve en la mañana, mejoró con hidratación', 'telegram', -25, 8],
    ['Fatiga', 'General', 4, 240, 'Mal sueño', 'Dormí 5.5 horas, cansancio a media tarde', 'web', -23, 14],
    ['Aura de Migraña', 'Neurological', 7, 140, 'Mal sueño', 'Tomé Sumatriptán 50 mg a los 20 min; buena respuesta', 'telegram', -20, 11],
    ['Rigidez Lumbar', 'Musculoskeletal', 3, 60, 'Postura prolongada', 'Alivio tras caminata de 15 min y estiramientos', 'web', -18, 19],
    ['Reflujo Ácido', 'Digestive', 5, 75, 'Cena tardía', 'Cena condimentada alrededor de las 9:30 PM', 'telegram', -16, 22],
    ['Cefalea Tensional', 'Neurological', 4, 60, 'Deshidratación', 'Mejoró tras 500 ml de agua con electrolitos', 'telegram', -14, 15],
    ['Tos Seca', 'Respiratory', 3, 45, 'Aire frío', 'Episodio breve en la mañana durante trayecto', 'telegram', -12, 9],
    ['Rigidez de Cuello', 'Musculoskeletal', 6, 120, 'Estrés', 'Jornada intensa; apliqué compresa tibia', 'telegram', -10, 18],
    ['Palpitaciones', 'Cardiovascular', 5, 15, 'Cafeína', 'Espresso doble en ayunas', 'web', -8, 10],
    ['Migraña', 'Neurological', 8, 180, 'Cambio de clima', 'Baja presión antes de tormenta; descanso en cuarto oscuro', 'telegram', -6, 13],
    ['Mareo Leve', 'Neurological', 3, 25, 'Deshidratación', 'Al incorporarme rápido tras siesta', 'telegram', -4, 16],
    ['Distensión Abdominal', 'Digestive', 4, 90, 'Lácteos', 'Molestia leve después del almuerzo', 'web', -3, 13],
    ['Presión Sinusal', 'Respiratory', 5, 110, 'Polen', 'Lavado nasal salino antes de dormir', 'telegram', -1, 21],
    ['Fatiga Matutina', 'General', 3, 60, 'Mal sueño', 'Cansancio leve, mejorando tras caminar', 'telegram', 0, 7],
  ];

  for (const [name, cat, sev, dur, trig, notes, src, dayOff, hr] of sampleSymptoms) {
    insertSymptom.run(
      name,
      cat,
      sev,
      dur,
      trig,
      notes,
      src,
      src === 'telegram' ? 'demo-owner' : null,
      daysOffsetIso(dayOff, hr, 15)
    );
  }
}

seedInitialDataIfEmpty();

export function computePrescriptionFields(rx: Prescription): Prescription {
  const dailyDose = rx.daily_dose_count > 0 ? rx.daily_dose_count : 1;
  const daysRemaining = Math.max(0, Math.floor(rx.pills_remaining / dailyDose));
  const refillDateMs = new Date(`${rx.next_refill_date}T23:59:59`).getTime();
  const nowMs = Date.now();

  let refillStatus: 'nominal' | 'due_soon' | 'overdue' = 'nominal';
  if (rx.pills_remaining <= 0 || refillDateMs < nowMs) {
    refillStatus = 'overdue';
  } else if (daysRemaining <= rx.refill_threshold_days) {
    refillStatus = 'due_soon';
  }

  return {
    ...rx,
    days_remaining: daysRemaining,
    refill_status: refillStatus,
  };
}

export function getTelegramConfig(): TelegramConfig {
  return db.prepare('SELECT * FROM telegram_config WHERE id = 1').get() as unknown as TelegramConfig;
}

export function listSymptoms(days?: number, category?: string, search?: string): SymptomLog[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (days && days > 0) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    conditions.push('logged_at >= ?');
    params.push(cutoff.toISOString());
  }

  if (category && category !== 'All') {
    conditions.push('category = ?');
    params.push(category);
  }

  if (search && search.trim()) {
    const pattern = `%${search.trim()}%`;
    conditions.push('(symptom_name LIKE ? OR triggers LIKE ? OR notes LIKE ?)');
    params.push(pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `SELECT * FROM symptom_logs ${whereClause} ORDER BY logged_at DESC, id DESC`;
  return db.prepare(sql).all(...params) as unknown as SymptomLog[];
}

export function listPrescriptions(): Prescription[] {
  const rows = db
    .prepare('SELECT * FROM prescriptions ORDER BY next_refill_date ASC, id ASC')
    .all() as unknown as Prescription[];
  return rows.map(computePrescriptionFields);
}

export function listAppointments(): Appointment[] {
  return db
    .prepare('SELECT * FROM appointments ORDER BY scheduled_at ASC, id ASC')
    .all() as unknown as Appointment[];
}
