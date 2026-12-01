import type {
  Appointment,
  AppointmentStatus,
  BotReplyMessage,
  ClinicalSummaryReport,
  DashboardPayload,
  Prescription,
  SymptomCategory,
  SymptomLog,
  TelegramConfig,
  TelegramStatusResponse,
} from '../types.ts';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export interface HealthStats {
  ok: boolean;
  engine: string;
  dbFile: string;
  dbSizeKb: number;
  rssMb: number;
  counts: {
    symptoms: number;
    prescriptions: number;
    appointments: number;
  };
}

export const api = {
  getHealth: () => request<HealthStats>('/api/health'),

  getDashboard: (days: number) => request<DashboardPayload>(`/api/dashboard?days=${days}`),

  listSymptoms: (params?: { days?: number; category?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.days) qs.set('days', String(params.days));
    if (params?.category && params.category !== 'All') qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<SymptomLog[]>(`/api/symptoms${suffix}`);
  },

  createSymptom: (payload: {
    symptom_name: string;
    category: SymptomCategory;
    severity: number;
    duration_minutes?: number | null;
    triggers?: string | null;
    notes?: string | null;
    logged_at?: string;
  }) =>
    request<SymptomLog>('/api/symptoms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteSymptom: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/symptoms/${id}`, {
      method: 'DELETE',
    }),

  listPrescriptions: () => request<Prescription[]>('/api/prescriptions'),

  createPrescription: (payload: {
    medication_name: string;
    dosage: string;
    frequency: string;
    prescriber?: string | null;
    pharmacy?: string | null;
    pills_remaining: number;
    pack_size: number;
    daily_dose_count: number;
    refill_threshold_days: number;
    notes?: string | null;
  }) =>
    request<Prescription>('/api/prescriptions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  refillPrescription: (id: number) =>
    request<Prescription>(`/api/prescriptions/${id}/refill`, {
      method: 'POST',
    }),

  updatePrescription: (id: number, payload: { pills_remaining?: number; auto_remind?: boolean }) =>
    request<Prescription>(`/api/prescriptions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deletePrescription: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/prescriptions/${id}`, {
      method: 'DELETE',
    }),

  listAppointments: () => request<Appointment[]>('/api/appointments'),

  createAppointment: (payload: {
    title: string;
    doctor_name: string;
    specialty: string;
    location?: string | null;
    scheduled_at: string;
    notes?: string | null;
  }) =>
    request<Appointment>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAppointmentStatus: (id: number, status: AppointmentStatus) =>
    request<Appointment>(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  deleteAppointment: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/appointments/${id}`, {
      method: 'DELETE',
    }),

  getSummaryReport: (days: number) =>
    request<ClinicalSummaryReport>(`/api/reports/summary?days=${days}`),

  getTelegramStatus: () => request<TelegramStatusResponse>('/api/telegram/status'),

  updateTelegramConfig: (payload: {
    allowed_chat_id?: string | null;
    bot_username?: string | null;
    polling_enabled?: boolean;
    reminder_hour?: number;
  }) =>
    request<TelegramConfig>('/api/telegram/config', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  simulateTelegram: (payload: { chat_id?: string; text?: string; callback_data?: string }) =>
    request<BotReplyMessage>('/api/telegram/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testTelegramReminder: () =>
    request<{ delivered: boolean; preview: string; reason: string }>('/api/telegram/test-reminder', {
      method: 'POST',
    }),
};
