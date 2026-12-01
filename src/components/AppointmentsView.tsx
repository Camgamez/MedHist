import { useCallback, useEffect, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.ts';
import { translateAppointmentStatus } from '../lib/i18n.ts';
import type { Appointment, AppointmentStatus } from '../types.ts';

interface AppointmentsViewProps {
  refreshNonce: number;
  onDataChanged: () => void;
  onOpenAddAppointment: () => void;
}

const FILTER_LABELS: Record<'upcoming' | 'completed' | 'all', string> = {
  upcoming: 'Próximas',
  completed: 'Completadas',
  all: 'Todas',
};

export function AppointmentsView({
  refreshNonce,
  onDataChanged,
  onOpenAddAppointment,
}: AppointmentsViewProps) {
  const [items, setItems] = useState<Appointment[]>([]);
  const [filter, setFilter] = useState<'upcoming' | 'completed' | 'all'>('upcoming');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await api.listAppointments();
      setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las citas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  async function handleStatusChange(id: number, status: AppointmentStatus) {
    try {
      await api.updateAppointmentStatus(id, status);
      onDataChanged();
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  }

  async function handleDelete(id: number) {
    try {
      await api.deleteAppointment(id);
      onDataChanged();
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la cita.');
    }
  }

  const visible = items.filter((a) => (filter === 'all' ? true : a.status === filter));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Citas Médicas
          </h1>
          <p className="text-xs text-slate-500">
            Organiza tus próximas consultas con especialistas, horarios y notas de preparación.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {(['upcoming', 'completed', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  filter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {FILTER_LABELS[tab]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenAddAppointment}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            + Agendar Cita
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="py-14 text-center">
            <p className="text-sm font-medium text-slate-800">
              No hay citas en la categoría &ldquo;{FILTER_LABELS[filter]}&rdquo;
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Agenda una consulta para tener a mano los datos del especialista y notas previas.
            </p>
            <button
              type="button"
              onClick={onOpenAddAppointment}
              className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              Agendar Cita
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="px-4 py-3 font-medium">Fecha y Hora</th>
                  <th className="px-4 py-3 font-medium">Consulta y Especialidad</th>
                  <th className="px-4 py-3 font-medium">Médico y Lugar</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((appt) => {
                  const dt = new Date(appt.scheduled_at);
                  const statusTone =
                    appt.status === 'upcoming'
                      ? 'font-semibold text-teal-700'
                      : appt.status === 'completed'
                        ? 'font-medium text-emerald-700'
                        : 'font-medium text-slate-500';

                  return (
                    <tr key={appt.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        <div>
                          {dt.toLocaleDateString('es-ES', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {dt.toLocaleTimeString('es-ES', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3.5">
                        <div className="font-semibold text-slate-900">{appt.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {appt.specialty}
                          {appt.notes ? ` · ${appt.notes}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        <div>{appt.doctor_name}</div>
                        <div className="text-[11px] text-slate-500">{appt.location || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className={statusTone}>
                          {translateAppointmentStatus(appt.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {appt.status === 'upcoming' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleStatusChange(appt.id, 'completed')}
                                title="Marcar completada"
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Check className="h-3 w-3 text-emerald-700" />
                                Completar
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleStatusChange(appt.id, 'cancelled')}
                                title="Cancelar cita"
                                className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-amber-700"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleDelete(appt.id)}
                            aria-label={`Eliminar ${appt.title}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
