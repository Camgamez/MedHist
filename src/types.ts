export type SymptomCategory =
  | 'Neurological'
  | 'Respiratory'
  | 'Digestive'
  | 'Musculoskeletal'
  | 'Cardiovascular'
  | 'General';

export const SYMPTOM_CATEGORIES: SymptomCategory[] = [
  'Neurological',
  'Respiratory',
  'Digestive',
  'Musculoskeletal',
  'Cardiovascular',
  'General',
];

export type AppointmentStatus = 'upcoming' | 'completed' | 'cancelled';

export interface SymptomLog {
  id: number;
  symptom_name: string;
  category: SymptomCategory;
  severity: number;
  duration_minutes: number | null;
  triggers: string | null;
  notes: string | null;
  source: 'telegram' | 'web';
  telegram_chat_id: string | null;
  logged_at: string;
  created_at: string;
}

export interface Prescription {
  id: number;
  medication_name: string;
  dosage: string;
  frequency: string;
  prescriber: string | null;
  pharmacy: string | null;
  pills_remaining: number;
  pack_size: number;
  daily_dose_count: number;
  refill_threshold_days: number;
  last_filled_at: string;
  next_refill_date: string;
  auto_remind: number;
  notes: string | null;
  created_at: string;
  days_remaining?: number;
  refill_status?: 'nominal' | 'due_soon' | 'overdue';
}

export interface Appointment {
  id: number;
  title: string;
  doctor_name: string;
  specialty: string;
  location: string | null;
  scheduled_at: string;
  status: AppointmentStatus;
  notes: string | null;
  created_at: string;
}

export interface TelegramConfig {
  id: number;
  allowed_chat_id: string | null;
  bot_username: string | null;
  polling_enabled: number;
  reminder_hour: number;
  last_update_id: number;
  last_poll_at: string | null;
  updated_at: string;
}

export interface TelegramStatusResponse {
  tokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  config: TelegramConfig;
  recentTelegramLogsCount: number;
}

export interface TrendPoint {
  date: string;
  count: number;
  avgSeverity: number | null;
  maxSeverity: number | null;
  symptoms: string[];
}

export interface CategoryBreakdownItem {
  category: SymptomCategory;
  count: number;
  avgSeverity: number;
}

export interface TriggerBreakdownItem {
  trigger: string;
  count: number;
  avgSeverity: number;
}

export interface DashboardPayload {
  days: number;
  kpis: {
    totalSymptoms: number;
    avgSeverity: number;
    telegramLogShare: number;
    refillsDueCount: number;
    upcomingAppointmentsCount: number;
  };
  trendSeries: TrendPoint[];
  categoryBreakdown: CategoryBreakdownItem[];
  triggerBreakdown: TriggerBreakdownItem[];
  recentSymptoms: SymptomLog[];
  prescriptions: Prescription[];
  upcomingAppointments: Appointment[];
}

export interface BotButton {
  text: string;
  callback_data: string;
}

export interface BotReplyMessage {
  text: string;
  inline_keyboard?: BotButton[][];
  loggedSymptom?: SymptomLog;
}

export interface ClinicalSummaryReport {
  generatedAt: string;
  periodDays: number;
  periodStart: string;
  periodEnd: string;
  symptomSummary: {
    totalLogs: number;
    telegramLogs: number;
    webLogs: number;
    averageSeverity: number;
    peakSeverity: number;
    mostFrequentSymptom: string | null;
    mostAffectedCategory: string | null;
    topTriggers: TriggerBreakdownItem[];
  };
  prescriptionsSummary: {
    activeCount: number;
    dueSoonCount: number;
    overdueCount: number;
    items: Prescription[];
  };
  appointmentsSummary: {
    upcomingCount: number;
    completedCount: number;
    items: Appointment[];
  };
  recentLogs: SymptomLog[];
}
