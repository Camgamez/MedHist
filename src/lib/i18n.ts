import type { AppointmentStatus, SymptomCategory } from '../types.ts';

export const CATEGORY_LABELS_ES: Record<SymptomCategory, string> = {
  Neurological: 'Neurológico',
  Respiratory: 'Respiratorio',
  Digestive: 'Digestivo',
  Musculoskeletal: 'Musculoesquelético',
  Cardiovascular: 'Cardiovascular',
  General: 'General',
};

export function translateCategory(cat: SymptomCategory | string): string {
  return (CATEGORY_LABELS_ES as Record<string, string>)[cat] || cat;
}

export const APPOINTMENT_STATUS_ES: Record<AppointmentStatus, string> = {
  upcoming: 'Próxima',
  completed: 'Completada',
  cancelled: 'Cancelada',
};

export function translateAppointmentStatus(status: AppointmentStatus): string {
  return APPOINTMENT_STATUS_ES[status] || status;
}

export function formatDateShort(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatDateFull(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
