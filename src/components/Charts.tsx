import { useMemo, useState } from 'react';
import { translateCategory } from '../lib/i18n.ts';
import type {
  CategoryBreakdownItem,
  Prescription,
  TrendPoint,
} from '../types.ts';

interface SymptomTrendChartProps {
  data: TrendPoint[];
  days: number;
}

export function SymptomTrendChart({ data, days }: SymptomTrendChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [metricMode, setMetricMode] = useState<'avg' | 'max'>('avg');

  const chartWidth = 760;
  const chartHeight = 250;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const innerWidth = chartWidth - padLeft - padRight;
  const innerHeight = chartHeight - padTop - padBottom;

  const maxDailyCount = useMemo(
    () => Math.max(2, ...data.map((d) => d.count)),
    [data]
  );

  const points = useMemo(() => {
    const stepX = data.length > 1 ? innerWidth / (data.length - 1) : innerWidth / 2;
    return data.map((item, idx) => {
      const x = data.length > 1 ? padLeft + idx * stepX : padLeft + innerWidth / 2;
      const sevValue = metricMode === 'avg' ? item.avgSeverity : item.maxSeverity;
      const y =
        sevValue !== null
          ? padTop + innerHeight - (sevValue / 10) * innerHeight
          : null;
      const barHeight =
        item.count > 0 ? Math.max(4, (item.count / maxDailyCount) * (innerHeight * 0.45)) : 0;
      const barY = padTop + innerHeight - barHeight;
      return {
        ...item,
        idx,
        x,
        y,
        sevValue,
        barHeight,
        barY,
      };
    });
  }, [data, innerWidth, innerHeight, maxDailyCount, metricMode]);

  const activeSegments = useMemo(() => {
    const valid = points.filter((p) => p.y !== null);
    if (valid.length === 0) return '';
    return valid
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${(p.y as number).toFixed(1)}`)
      .join(' ');
  }, [points]);

  const areaPath = useMemo(() => {
    const valid = points.filter((p) => p.y !== null);
    if (valid.length < 2) return '';
    const baselineY = padTop + innerHeight;
    const first = valid[0];
    const last = valid[valid.length - 1];
    const linePart = valid
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${(p.y as number).toFixed(1)}`)
      .join(' ');
    return `${linePart} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
  }, [points, innerHeight]);

  const xTickIndices = useMemo(() => {
    if (data.length <= 7) return data.map((_, i) => i);
    const step = Math.ceil(data.length / 6);
    const idxs: number[] = [];
    for (let i = 0; i < data.length; i += step) idxs.push(i);
    if (idxs[idxs.length - 1] !== data.length - 1) idxs.push(data.length - 1);
    return idxs;
  }, [data]);

  const hoveredPoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const barWidth = Math.max(4, Math.min(18, (innerWidth / Math.max(1, data.length)) * 0.48));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Tendencia de Severidad y Frecuencia ({days} Días)
          </h3>
          <p className="text-xs text-slate-500">
            Pasa el cursor sobre las fechas para ver calificaciones (1–10) y volumen diario.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMetricMode('avg')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              metricMode === 'avg'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Severidad Media
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('max')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              metricMode === 'max'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Severidad Pico
          </button>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-64 w-full overflow-visible select-none"
          role="img"
          aria-label="Gráfico de tendencia de severidad y frecuencia de síntomas"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="severityAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f766e" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 2, 4, 6, 8, 10].map((val) => {
            const y = padTop + innerHeight - (val / 10) * innerHeight;
            return (
              <g key={val}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={val === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px] tabular-nums"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {points.map((p) =>
            p.barHeight > 0 ? (
              <rect
                key={`bar-${p.date}`}
                x={p.x - barWidth / 2}
                y={p.barY}
                width={barWidth}
                height={p.barHeight}
                rx={2}
                className={
                  hoveredIdx === p.idx
                    ? 'fill-teal-600/35 transition-colors'
                    : 'fill-slate-200/90 transition-colors'
                }
              />
            ) : null
          )}

          {areaPath ? <path d={areaPath} fill="url(#severityAreaFill)" /> : null}

          {activeSegments ? (
            <path
              d={activeSegments}
              fill="none"
              stroke="#0f766e"
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {points.map((p) =>
            p.y !== null ? (
              <circle
                key={`node-${p.date}`}
                cx={p.x}
                cy={p.y}
                r={hoveredIdx === p.idx ? 5.5 : 3.5}
                fill={
                  (p.sevValue || 0) >= 7
                    ? '#dc2626'
                    : (p.sevValue || 0) >= 4
                      ? '#d97706'
                      : '#0f766e'
                }
                stroke="#ffffff"
                strokeWidth={1.75}
              />
            ) : null
          )}

          {hoveredPoint ? (
            <line
              x1={hoveredPoint.x}
              y1={padTop}
              x2={hoveredPoint.x}
              y2={padTop + innerHeight}
              stroke="#94a3b8"
              strokeDasharray="2 2"
              strokeWidth={1}
            />
          ) : null}

          {xTickIndices.map((idx) => {
            const p = points[idx];
            if (!p) return null;
            const shortDate = p.date.slice(5);
            return (
              <text
                key={`xlabel-${p.date}`}
                x={p.x}
                y={chartHeight - 10}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[10px] tabular-nums"
              >
                {shortDate}
              </text>
            );
          })}

          {points.map((p) => {
            const hitW = Math.max(10, innerWidth / Math.max(1, data.length));
            return (
              <rect
                key={`hit-${p.date}`}
                x={p.x - hitW / 2}
                y={padTop}
                width={hitW}
                height={innerHeight}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoveredIdx(p.idx)}
              />
            );
          })}
        </svg>

        {hoveredPoint ? (
          <div
            className="pointer-events-none absolute top-2 z-10 w-56 rounded-lg border border-slate-200 bg-white p-3 shadow-md"
            style={{
              left:
                hoveredPoint.x > chartWidth * 0.65
                  ? `calc(${(hoveredPoint.x / chartWidth) * 100}% - 14.5rem)`
                  : `calc(${(hoveredPoint.x / chartWidth) * 100}% + 0.75rem)`,
            }}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                {hoveredPoint.date}
              </span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {hoveredPoint.count} {hoveredPoint.count === 1 ? 'registro' : 'registros'}
              </span>
            </div>
            {hoveredPoint.count > 0 ? (
              <div className="mt-2 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Severidad Media</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {hoveredPoint.avgSeverity}/10
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Severidad Pico</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {hoveredPoint.maxSeverity}/10
                  </span>
                </div>
                <div className="pt-1 text-[11px] text-slate-600 truncate">
                  {hoveredPoint.symptoms.join(', ')}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">Sin síntomas registrados este día.</p>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-6 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span className="flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 bg-teal-700" />
          Tendencia de Severidad (1–10)
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-200" />
          Volumen Diario
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-red-600" />
          Severo (7–10)
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-amber-600" />
          Moderado (4–6)
        </span>
      </div>
    </div>
  );
}

export function CategoryBreakdownChart({ items }: { items: CategoryBreakdownItem[] }) {
  const maxCount = Math.max(1, ...items.map((i) => i.count));

  if (items.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-slate-500">
        No hay datos por categoría en este periodo.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const widthPct = Math.round((item.count / maxCount) * 100);
        return (
          <div key={item.category} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800">
                {translateCategory(item.category)}
              </span>
              <span className="font-mono text-slate-500 tabular-nums">
                {item.count} reg. · prom. {item.avgSeverity}/10
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-teal-700 transition-all duration-300"
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function RefillRunwayChart({ prescriptions }: { prescriptions: Prescription[] }) {
  if (prescriptions.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-slate-500">
        No hay recetas activas registradas.
      </div>
    );
  }

  const maxDays = Math.max(30, ...prescriptions.map((p) => p.days_remaining || 0));

  return (
    <div className="space-y-4">
      {prescriptions.map((rx) => {
        const daysLeft = rx.days_remaining ?? 0;
        const pct = Math.min(100, Math.max(4, Math.round((daysLeft / maxDays) * 100)));
        const thresholdPct = Math.min(
          100,
          Math.round((rx.refill_threshold_days / maxDays) * 100)
        );
        const statusText =
          rx.refill_status === 'overdue'
            ? 'Vencida'
            : rx.refill_status === 'due_soon'
              ? 'Reponer Pronto'
              : 'Normal';
        const barColor =
          rx.refill_status === 'overdue'
            ? 'bg-red-600'
            : rx.refill_status === 'due_soon'
              ? 'bg-amber-600'
              : 'bg-emerald-600';
        const textTone =
          rx.refill_status === 'overdue'
            ? 'text-red-700'
            : rx.refill_status === 'due_soon'
              ? 'text-amber-700'
              : 'text-emerald-700';

        return (
          <div key={rx.id} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0 truncate text-xs font-medium text-slate-900">
                {rx.medication_name}{' '}
                <span className="font-normal text-slate-500">{rx.dosage}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-xs">
                <span className={`font-medium ${textTone}`}>{statusText}</span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-slate-600 tabular-nums">
                  {daysLeft}d rest. ({rx.pills_remaining} uds)
                </span>
              </div>
            </div>
            <div className="relative h-2.5 w-full rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${barColor} transition-all duration-300`}
                style={{ width: `${pct}%` }}
              />
              <div
                title={`Umbral de alerta: ${rx.refill_threshold_days} días`}
                className="absolute top-0 bottom-0 w-0.5 bg-slate-700/70"
                style={{ left: `${thresholdPct}%` }}
              />
            </div>
          </div>
        );
      })}
      <p className="text-[11px] text-slate-500">
        La marca vertical indica el umbral configurado para alertas de reposición.
      </p>
    </div>
  );
}
