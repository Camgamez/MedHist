import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { api } from '../lib/api.ts';
import { formatDateShort, translateCategory } from '../lib/i18n.ts';
import type { DashboardPayload } from '../types.ts';
import {
  CategoryBreakdownChart,
  RefillRunwayChart,
  SymptomTrendChart,
} from './Charts.tsx';

export type NavTab =
  | 'overview'
  | 'symptoms'
  | 'prescriptions'
  | 'appointments'
  | 'reports'
  | 'telegram';

interface OverviewViewProps {
  refreshNonce: number;
  onNavigate: (tab: NavTab) => void;
  onOpenLogSymptom: () => void;
}

export function OverviewView({
  refreshNonce,
  onNavigate,
  onOpenLogSymptom,
}: OverviewViewProps) {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await api.getDashboard(days);
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el resumen.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        <p className="font-medium">No se pudo cargar el resumen de salud</p>
        <p className="mt-1 text-xs text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Tendencias de Salud y Seguimiento
          </h1>
          <p className="text-xs text-slate-500">
            Datos unificados de tu bot de síntomas en Telegram y tu base SQLite local.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {[7, 14, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                days === d
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {d}D
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Síntomas Registrados ({days}d)</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.kpis.totalSymptoms}
            </span>
            <span className="font-mono text-xs text-teal-700 tabular-nums">
              {data.kpis.telegramLogShare}% vía Telegram
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Severidad Promedio</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.kpis.avgSeverity.toFixed(1)}
              <span className="text-sm font-normal text-slate-400"> / 10</span>
            </span>
            <span className="text-xs font-medium text-slate-600">
              {data.kpis.avgSeverity >= 7
                ? 'Intensidad Alta'
                : data.kpis.avgSeverity >= 4
                  ? 'Moderada'
                  : 'Rango Leve'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Recetas por Reponer</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.kpis.refillsDueCount}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('prescriptions')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Ver Recetas
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Citas Próximas</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {data.kpis.upcomingAppointmentsCount}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Ver Agenda
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
          <SymptomTrendChart data={data.trendSeries} days={days} />
        </div>

        <div className="flex flex-col justify-between gap-6 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Desglose por Categoría</h3>
            <p className="mt-0.5 mb-4 text-xs text-slate-500">
              Distribución por sistema clínico
            </p>
            <CategoryBreakdownChart items={data.categoryBreakdown} />
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h4 className="text-xs font-semibold text-slate-800">Detonantes Frecuentes</h4>
            {data.triggerBreakdown.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Sin detonantes registrados en este periodo.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-slate-100">
                {data.triggerBreakdown.slice(0, 4).map((t) => (
                  <div
                    key={t.trigger}
                    className="flex items-center justify-between py-1.5 text-xs"
                  >
                    <span className="text-slate-700">{t.trigger}</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {t.count}x · prom. {t.avgSeverity}/10
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Cobertura de Recetas
              </h3>
              <p className="text-xs text-slate-500">Días estimados de suministro restante</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('prescriptions')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Todas
            </button>
          </div>
          <RefillRunwayChart prescriptions={data.prescriptions} />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Síntomas Recientes</h3>
              <p className="text-xs text-slate-500">
                Últimos registros recibidos por Telegram o interfaz web
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenLogSymptom}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
              >
                + Registrar
              </button>
              <button
                type="button"
                onClick={() => onNavigate('symptoms')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Ver Todos
              </button>
            </div>
          </div>

          {data.recentSymptoms.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600">
                No hay síntomas registrados en este rango de fechas.
              </p>
              <button
                type="button"
                onClick={onOpenLogSymptom}
                className="mt-3 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                Registrar Primer Síntoma
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="pb-2.5 font-medium">Síntoma y Origen</th>
                    <th className="pb-2.5 font-medium">Detonante</th>
                    <th className="pb-2.5 text-right font-medium">Severidad</th>
                    <th className="pb-2.5 text-right font-medium">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentSymptoms.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900">{log.symptom_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {log.source === 'telegram' ? 'Bot de Telegram' : 'Web'} ·{' '}
                          {translateCategory(log.category)}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {log.triggers || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            log.severity >= 7
                              ? 'font-semibold text-red-700'
                              : log.severity >= 4
                                ? 'font-semibold text-amber-700'
                                : 'font-medium text-emerald-700'
                          }
                        >
                          {log.severity}/10
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateShort(log.logged_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
