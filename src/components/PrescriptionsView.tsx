import { useCallback, useEffect, useState } from 'react';
import { Minus, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { Prescription } from '../types.ts';

interface PrescriptionsViewProps {
  refreshNonce: number;
  onDataChanged: () => void;
  onOpenAddPrescription: () => void;
}

export function PrescriptionsView({
  refreshNonce,
  onDataChanged,
  onOpenAddPrescription,
}: PrescriptionsViewProps) {
  const [items, setItems] = useState<Prescription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [digestBanner, setDigestBanner] = useState<{ text: string; reason: string } | null>(null);
  const [sendingDigest, setSendingDigest] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await api.listPrescriptions();
      setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las recetas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  async function handleRefill(id: number) {
    try {
      await api.refillPrescription(id);
      onDataChanged();
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la reposición.');
    }
  }

  async function handleAdjustCount(rx: Prescription, delta: number) {
    const nextQty = Math.max(0, rx.pills_remaining + delta);
    try {
      await api.updatePrescription(rx.id, { pills_remaining: nextQty });
      onDataChanged();
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo ajustar la cantidad.');
    }
  }

  async function handleToggleAutoRemind(rx: Prescription) {
    try {
      await api.updatePrescription(rx.id, { auto_remind: rx.auto_remind === 0 });
      onDataChanged();
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el recordatorio.');
    }
  }

  async function handleDelete(id: number) {
    try {
      await api.deletePrescription(id);
      onDataChanged();
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la receta.');
    }
  }

  async function handleSendRefillDigest() {
    setSendingDigest(true);
    try {
      const res = await api.testTelegramReminder();
      setDigestBanner({ text: res.preview, reason: res.reason });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el resumen de reposición.');
    } finally {
      setSendingDigest(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Recetas y Recordatorios de Reposición
          </h1>
          <p className="text-xs text-slate-500">
            Controla el suministro restante, próximas fechas de reposición y alertas automáticas por Telegram.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={sendingDigest}
            onClick={() => void handleSendRefillDigest()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            {sendingDigest ? 'Enviando...' : 'Enviar Resumen a Telegram'}
          </button>
          <button
            type="button"
            onClick={onOpenAddPrescription}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            + Agregar Receta
          </button>
        </div>
      </div>

      {digestBanner ? (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-slate-800">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-teal-900">{digestBanner.reason}</span>
            <button
              type="button"
              onClick={() => setDigestBanner(null)}
              className="text-xs font-medium text-teal-800 hover:underline"
            >
              Cerrar
            </button>
          </div>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-teal-200/80 bg-white p-3 font-mono text-[11px] text-slate-700">
            {digestBanner.text}
          </pre>
        </div>
      ) : null}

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
        ) : items.length === 0 ? (
          <div className="py-14 text-center">
            <p className="text-sm font-medium text-slate-800">No hay recetas registradas</p>
            <p className="mt-1 text-xs text-slate-500">
              Agrega tus medicamentos para calcular fechas de reposición y recibir alertas por Telegram.
            </p>
            <button
              type="button"
              onClick={onOpenAddPrescription}
              className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              Agregar Primera Receta
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="px-4 py-3 font-medium">Medicamento e Indicaciones</th>
                  <th className="px-4 py-3 font-medium">Médico y Farmacia</th>
                  <th className="px-4 py-3 text-right font-medium">Suministro</th>
                  <th className="px-4 py-3 font-medium">Estado de Reposición</th>
                  <th className="px-4 py-3 text-center font-medium">Alerta Telegram</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((rx) => {
                  const statusLabel =
                    rx.refill_status === 'overdue'
                      ? 'Vencida'
                      : rx.refill_status === 'due_soon'
                        ? 'Reponer Pronto'
                        : 'Normal';
                  const statusClass =
                    rx.refill_status === 'overdue'
                      ? 'font-semibold text-red-700'
                      : rx.refill_status === 'due_soon'
                        ? 'font-semibold text-amber-700'
                        : 'font-medium text-emerald-700';

                  return (
                    <tr key={rx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {rx.medication_name}{' '}
                          <span className="font-mono font-normal text-slate-600">
                            {rx.dosage}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">{rx.frequency}</div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        <div>{rx.prescriber || '—'}</div>
                        <div className="text-[11px] text-slate-500">{rx.pharmacy || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleAdjustCount(rx, -1)}
                            aria-label={`Disminuir cantidad de ${rx.medication_name}`}
                            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="min-w-12 text-center font-mono font-semibold text-slate-900 tabular-nums">
                            {rx.pills_remaining}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleAdjustCount(rx, 1)}
                            aria-label={`Aumentar cantidad de ${rx.medication_name}`}
                            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                          ~{rx.days_remaining} días rest.
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className={statusClass}>{statusLabel}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          Próx. {rx.next_refill_date}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleAutoRemind(rx)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            rx.auto_remind === 1
                              ? 'border-teal-200 bg-teal-50 text-teal-800'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                          }`}
                        >
                          {rx.auto_remind === 1 ? 'Activa' : 'Pausada'}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleRefill(rx.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Marcar Repuesta
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(rx.id)}
                            aria-label={`Eliminar ${rx.medication_name}`}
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
