import { useCallback, useEffect, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { api } from '../lib/api.ts';
import { formatDateTime, translateCategory } from '../lib/i18n.ts';
import { SYMPTOM_CATEGORIES, type SymptomLog } from '../types.ts';

interface SymptomsViewProps {
  refreshNonce: number;
  onDataChanged: () => void;
  onOpenLogSymptom: () => void;
}

export function SymptomsView({
  refreshNonce,
  onDataChanged,
  onOpenLogSymptom,
}: SymptomsViewProps) {
  const [logs, setLogs] = useState<SymptomLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'telegram' | 'web'>('all');
  const [days, setDays] = useState<number>(30);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await api.listSymptoms({ days, category, search });
      setLogs(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el historial de síntomas.');
    } finally {
      setLoading(false);
    }
  }, [days, category, search]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  async function handleDelete(id: number) {
    try {
      await api.deleteSymptom(id);
      setConfirmDeleteId(null);
      onDataChanged();
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el registro.');
    }
  }

  const filteredLogs = logs.filter((l) =>
    sourceFilter === 'all' ? true : l.source === sourceFilter
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Bitácora de Síntomas
          </h1>
          <p className="text-xs text-slate-500">
            Historial filtrable de episodios registrados por Bot de Telegram o Interfaz Web.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenLogSymptom}
          className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          + Registrar Síntoma
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar síntoma, detonante o notas..."
            className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filtrar por categoría"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="All">Todas las Categorías</option>
            {SYMPTOM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {translateCategory(cat)}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['all', 'Todos'],
                ['telegram', 'Telegram'],
                ['web', 'Web'],
              ] as const
            ).map(([src, label]) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  sourceFilter === src
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {[7, 30, 90, 365].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  days === d
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d === 365 ? '1A' : `${d}D`}
              </button>
            ))}
          </div>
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
            {[1, 2, 3, 4, 5].map((r) => (
              <div key={r} className="h-9 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="py-14 text-center">
            <p className="text-sm font-medium text-slate-800">
              No hay registros que coincidan con tu filtro
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Agrega un síntoma aquí o envía /log a tu bot de Telegram.
            </p>
            <button
              type="button"
              onClick={onOpenLogSymptom}
              className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              Registrar Primer Síntoma
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="px-4 py-3 font-medium">Fecha y Hora</th>
                  <th className="px-4 py-3 font-medium">Síntoma y Origen</th>
                  <th className="px-4 py-3 font-medium">Detonante y Notas</th>
                  <th className="px-4 py-3 text-right font-medium">Duración</th>
                  <th className="px-4 py-3 text-right font-medium">Severidad</th>
                  <th className="px-4 py-3 text-right font-medium">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((log) => {
                  const sevLabel =
                    log.severity >= 7 ? 'Severo' : log.severity >= 4 ? 'Moderado' : 'Leve';
                  const sevColor =
                    log.severity >= 7
                      ? 'text-red-700'
                      : log.severity >= 4
                        ? 'text-amber-700'
                        : 'text-emerald-700';

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTime(log.logged_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{log.symptom_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {log.source === 'telegram' ? 'Telegram' : 'Web'} ·{' '}
                          {translateCategory(log.category)}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-slate-600">
                        <div className="truncate font-medium text-slate-700">
                          {log.triggers || 'Sin detonante indicado'}
                        </div>
                        {log.notes ? (
                          <div className="truncate text-[11px] text-slate-500">{log.notes}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {log.duration_minutes ? `${log.duration_minutes} min` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={`font-semibold ${sevColor}`}>
                          {log.severity}/10 · {sevLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {confirmDeleteId === log.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDelete(log.id)}
                              className="rounded px-2 py-1 text-[11px] font-medium bg-red-600 text-white hover:bg-red-700"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded px-2 py-1 text-[11px] font-medium border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              Mantener
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(log.id)}
                            aria-label={`Eliminar ${log.symptom_name}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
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
