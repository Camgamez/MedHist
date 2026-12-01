import { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  formatDateFull,
  translateAppointmentStatus,
  translateCategory,
} from '../lib/i18n.ts';
import type { ClinicalSummaryReport } from '../types.ts';

export function ReportsView({ refreshNonce }: { refreshNonce: number }) {
  const [days, setDays] = useState<number>(30);
  const [report, setReport] = useState<ClinicalSummaryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSummaryReport(days);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el reporte clínico.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Reportes Clínicos de Resumen
          </h1>
          <p className="text-xs text-slate-500">
            Informes listos para consulta médica, hojas CSV y respaldos JSON desde SQLite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            {[7, 30, 90].map((d) => (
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

          <a
            href={`/api/reports/export?format=csv&days=${days}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </a>

          <a
            href={`/api/reports/export?format=json&days=${days}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar JSON
          </a>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir Reporte
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      ) : null}

      {loading && !report ? (
        <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : report ? (
        <article className="space-y-8 rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Historia Médica — Resumen Clínico ({report.periodDays} Días)
              </h2>
              <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                Cobertura: {report.periodStart} a {report.periodEnd} · Generado{' '}
                {new Date(report.generatedAt).toLocaleString('es-ES')}
              </p>
            </div>
            <div className="text-right font-mono text-xs text-slate-500 tabular-nums">
              <div>Origen: Base de Datos SQLite</div>
              <div>
                Telegram: {report.symptomSummary.telegramLogs} · Web:{' '}
                {report.symptomSummary.webLogs}
              </div>
            </div>
          </div>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              01. Actividad de Síntomas
            </h3>
            <div className="grid grid-cols-2 gap-4 border-y border-slate-100 py-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Total Episodios</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                  {report.symptomSummary.totalLogs}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Severidad Promedio</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                  {report.symptomSummary.averageSeverity.toFixed(1)} / 10
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Episodio Pico</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                  {report.symptomSummary.peakSeverity} / 10
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Más Frecuente</div>
                <div className="mt-1 truncate text-sm font-semibold text-slate-900">
                  {report.symptomSummary.mostFrequentSymptom || 'Sin registros'}
                </div>
              </div>
            </div>

            {report.symptomSummary.topTriggers.length > 0 ? (
              <div className="pt-2 text-xs text-slate-600">
                <span className="font-medium text-slate-800">Detonantes Recurrentes: </span>
                {report.symptomSummary.topTriggers
                  .map((t) => `${t.trigger} (${t.count}x, prom. ${t.avgSeverity}/10)`)
                  .join(' · ')}
              </div>
            ) : null}
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              02. Recetas Activas y Suministro
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 font-medium">Medicamento</th>
                    <th className="py-2 font-medium">Dosis e Indicaciones</th>
                    <th className="py-2 font-medium">Médico</th>
                    <th className="py-2 text-right font-medium">Restante</th>
                    <th className="py-2 text-right font-medium">Próx. Reposición</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.prescriptionsSummary.items.map((rx) => (
                    <tr key={rx.id}>
                      <td className="py-2.5 font-medium text-slate-900">{rx.medication_name}</td>
                      <td className="py-2.5 text-slate-600">
                        {rx.dosage} · {rx.frequency}
                      </td>
                      <td className="py-2.5 text-slate-600">{rx.prescriber || '—'}</td>
                      <td className="py-2.5 text-right font-mono text-slate-700 tabular-nums">
                        {rx.pills_remaining} (~{rx.days_remaining}d)
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-700 tabular-nums">
                        {rx.next_refill_date}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              03. Citas Programadas y Recientes
            </h3>
            <div className="divide-y divide-slate-100 border-t border-slate-200 text-xs">
              {report.appointmentsSummary.items.map((appt) => (
                <div key={appt.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-medium text-slate-900">{appt.title}</span>
                    <span className="text-slate-500">
                      {' '}
                      · {appt.doctor_name} ({appt.specialty})
                    </span>
                  </div>
                  <div className="font-mono text-slate-600 tabular-nums">
                    {formatDateFull(appt.scheduled_at)} ·{' '}
                    <span>{translateAppointmentStatus(appt.status)}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              04. Bitácora Cronológica de Síntomas (Últimos 30)
            </h3>
            {report.recentLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No hay registros en este periodo.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 font-medium">Fecha</th>
                      <th className="py-2 font-medium">Síntoma</th>
                      <th className="py-2 font-medium">Categoría</th>
                      <th className="py-2 font-medium">Detonante / Notas</th>
                      <th className="py-2 text-right font-medium">Severidad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.recentLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateFull(log.logged_at)}
                        </td>
                        <td className="py-2 font-medium text-slate-900">{log.symptom_name}</td>
                        <td className="py-2 text-slate-600">{translateCategory(log.category)}</td>
                        <td className="py-2 text-slate-600">
                          {[log.triggers, log.notes].filter(Boolean).join(' — ') || '—'}
                        </td>
                        <td className="py-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {log.severity}/10
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </article>
      ) : null}
    </div>
  );
}
