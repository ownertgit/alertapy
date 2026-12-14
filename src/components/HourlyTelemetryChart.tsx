import React, { useState } from 'react';
import { decodeWmoWeather, type DailyForecastPoint, type HourlyPoint } from '../services/weatherService';
import { SEVERITY_TEXT, SEVERITY_TEXT_COLOR, type HazardSeverity } from '../lib/severity';
import { DailyForecastGrid } from './DailyForecastGrid';
import { SeverityIcon } from './SeverityBadge';

interface HourlyTelemetryChartProps {
  hourly: HourlyPoint[];
  daily?: DailyForecastPoint[];
  windThreshold: number;
  rainThreshold: number;
  departmentName: string;
  selectedHourOffset: number;
  onSelectHourOffset: (offset: number) => void;
}

export const HourlyTelemetryChart: React.FC<HourlyTelemetryChartProps> = ({
  hourly,
  daily = [],
  windThreshold,
  rainThreshold,
  departmentName,
  selectedHourOffset,
  onSelectHourOffset,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!hourly || hourly.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 text-sm text-slate-400">
        Sin datos horarios disponibles para {departmentName}.
      </div>
    );
  }

  const visibleHourly = hourly.slice(0, 13);

  const width = 680;
  const height = 200;
  const padLeft = 40;
  const padRight = 40;
  const padTop = 18;
  const padBottom = 28;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxWind = Math.max(100, windThreshold + 20, ...visibleHourly.map((h) => h.windGusts ?? 0));
  const maxRain = Math.max(30, rainThreshold + 10, ...visibleHourly.map((h) => h.precipitation ?? 0));

  const xStep = visibleHourly.length > 1 ? innerW / (visibleHourly.length - 1) : innerW;

  const windPoints = visibleHourly
    .map((pt, i) => {
      const x = padLeft + i * xStep;
      const y = padTop + innerH - ((pt.windGusts ?? 0) / maxWind) * innerH;
      return `${x},${y}`;
    })
    .join(' ');

  const thresholdWindY = padTop + innerH - (windThreshold / maxWind) * innerH;
  const activePoint =
    hoverIdx !== null ? visibleHourly[hoverIdx] : visibleHourly[selectedHourOffset] ?? visibleHourly[0];

  return (
    <div className="relative rounded-xl border border-slate-800 bg-[#0B111C] p-3.5 sm:p-5 space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Pronóstico a 12 Horas · {departmentName}
          </h3>
          <p className="text-xs text-slate-400">
            Tocá cualquier hora para proyectar el radar y ver evolución de lluvia, nubes y ráfagas
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-amber-400 inline-block" />
            Ráfagas km/h
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-cyan-500/70 inline-block" />
            Lluvia mm/h
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t border-dashed border-rose-400 inline-block" />
            Umbral ({windThreshold} km/h)
          </span>
        </div>
      </div>

      {/* Interactive SVG Curve */}
      <div className="relative w-full min-w-0 overflow-x-auto">
        <svg
          role="img"
          aria-labelledby="hourly-chart-title hourly-chart-desc"
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-0 select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <title id="hourly-chart-title">
            Pronóstico horario de ráfagas de viento y lluvia para {departmentName}
          </title>
          <desc id="hourly-chart-desc">
            {`Serie de ${visibleHourly.length} horas. Ráfaga máxima prevista ${Math.round(Math.max(...visibleHourly.map((h) => h.windGusts ?? 0)))} km/h (umbral ${windThreshold} km/h). Lluvia máxima prevista ${Math.max(...visibleHourly.map((h) => h.precipitation ?? 0)).toFixed(1)} mm/h.`}
          </desc>
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padTop + innerH - ratio * innerH;
            const windLabel = Math.round(ratio * maxWind);
            const rainLabel = Math.round(ratio * maxRain);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#1E293B"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {windLabel}
                </text>
                <text
                  x={width - padRight + 6}
                  y={y + 3}
                  textAnchor="start"
                  className="fill-cyan-500/80 text-[10px] font-mono"
                >
                  {rainLabel}mm
                </text>
              </g>
            );
          })}

          {visibleHourly.map((pt, i) => {
            const precip = pt.precipitation ?? 0;
            const barWidth = Math.max(10, Math.min(24, xStep * 0.45));
            const barHeight = (precip / maxRain) * innerH;
            const x = padLeft + i * xStep - barWidth / 2;
            const y = padTop + innerH - barHeight;
            const isHeavy = precip >= rainThreshold;
            const isModerate = precip >= 5;
            return (
              <rect
                key={pt.fullTime || pt.time}
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(0, barHeight)}
                rx={2}
                fill={isHeavy ? '#EF4444' : isModerate ? '#FACC15' : '#22C55E'}
                fillOpacity={0.62}
              />
            );
          })}

          <line
            x1={padLeft}
            y1={thresholdWindY}
            x2={width - padRight}
            y2={thresholdWindY}
            stroke="#FB7185"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          <polyline
            fill="none"
            stroke="#FBBF24"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={windPoints}
          />

          {visibleHourly.map((pt, i) => {
            const gusts = pt.windGusts ?? 0;
            const x = padLeft + i * xStep;
            const yWind = padTop + innerH - (gusts / maxWind) * innerH;
            const isSelected = selectedHourOffset === i;
            const isHovered = hoverIdx === i;
            return (
              <g key={pt.time}>
                {(isHovered || isSelected) && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + innerH}
                    stroke={isSelected ? '#38BDF8' : '#64748B'}
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={x}
                  cy={yWind}
                  r={isSelected || isHovered ? 5 : 3}
                  fill={gusts >= windThreshold ? '#EF4444' : isSelected ? '#38BDF8' : '#FBBF24'}
                  stroke="#070B12"
                  strokeWidth="1.5"
                />
                <text
                  x={x}
                  y={height - 8}
                  textAnchor="middle"
                  className={`text-[10px] font-mono ${isSelected ? 'fill-cyan-300 font-bold' : 'fill-slate-400'} ${i % 2 === 1 ? 'hidden sm:inline' : ''}`}
                >
                  {pt.time}
                </text>
                <rect
                  x={x - xStep / 2}
                  y={padTop}
                  width={xStep}
                  height={innerH + 22}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(i)}
                  onClick={() => onSelectHourOffset(i)}
                />
              </g>
            );
          })}
        </svg>

        {activePoint && (
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-xs font-mono text-slate-200">
            <span className="text-cyan-300">{activePoint.time} PYST</span>
            <span>
              {activePoint.temperature !== null ? `${activePoint.temperature.toFixed(1)}°C` : 'S/D'} (ST{' '}
              {activePoint.apparentTemperature !== null ? `${activePoint.apparentTemperature.toFixed(1)}°C` : 'S/D'})
            </span>
            <span>Hum {activePoint.relativeHumidity !== null ? `${Math.round(activePoint.relativeHumidity)}%` : 'S/D'}</span>
            <span>UV {activePoint.uvIndex !== null ? activePoint.uvIndex.toFixed(1) : 'S/D'}</span>
            <span>Vis {activePoint.visibilityKm !== null ? `${activePoint.visibilityKm.toFixed(1)} km` : 'S/D'}</span>
            <span>Nubes {activePoint.cloudCover !== null ? `${Math.round(activePoint.cloudCover)}%` : 'S/D'}</span>
            <span>Ráfagas {activePoint.windGusts !== null ? `${Math.round(activePoint.windGusts)} km/h` : 'S/D'}</span>
            <span>
              Lluvia {activePoint.precipitation !== null ? `${activePoint.precipitation.toFixed(1)} mm/h` : 'S/D'} (
              {activePoint.precipProb !== null ? `${activePoint.precipProb}%` : 'S/D'})
            </span>
            <span>{activePoint.pressureMsl !== null ? `${Math.round(activePoint.pressureMsl)} hPa` : 'S/D'}</span>
            <span>CAPE {activePoint.cape !== null ? Math.round(activePoint.cape) : 'S/D'}</span>
          </div>
        )}
      </div>

      {/* Accessible telemetry table for screen readers */}
      <table className="sr-only">
        <caption>Pronóstico horario detallado para {departmentName}</caption>
        <thead>
          <tr>
            <th>Hora PYST</th>
            <th>Temperatura</th>
            <th>Sensación térmica</th>
            <th>Ráfagas</th>
            <th>Lluvia</th>
            <th>Humedad</th>
          </tr>
        </thead>
        <tbody>
          {visibleHourly.map((pt, idx) => (
            <tr key={pt.fullTime || idx}>
              <td>{pt.time}</td>
              <td>{pt.temperature !== null ? `${pt.temperature.toFixed(1)} °C` : 'Sin datos'}</td>
              <td>{pt.apparentTemperature !== null ? `${pt.apparentTemperature.toFixed(1)} °C` : 'Sin datos'}</td>
              <td>{pt.windGusts !== null ? `${Math.round(pt.windGusts)} km/h` : 'Sin datos'}</td>
              <td>{pt.precipitation !== null ? `${pt.precipitation.toFixed(1)} mm/h` : 'Sin datos'}</td>
              <td>{pt.relativeHumidity !== null ? `${Math.round(pt.relativeHumidity)}%` : 'Sin datos'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Clickable 12-Hour Future Forecast Strip */}
      <div className="flex items-stretch gap-2 overflow-x-auto max-w-full min-w-0 pb-1">
        {visibleHourly.map((pt, idx) => {
          const active = selectedHourOffset === idx;
          const wmo = decodeWmoWeather(pt.weatherCode);
          const precip = pt.precipitation ?? 0;
          const gusts = pt.windGusts ?? 0;
          const appTemp = pt.apparentTemperature ?? 0;
          const uv = pt.uvIndex ?? 0;

          const isAlert =
            precip >= rainThreshold ||
            gusts >= windThreshold ||
            appTemp >= 42 ||
            uv >= 11 ||
            wmo.isStorm;
          const isStrong =
            !isAlert &&
            (precip >= 5 ||
              gusts >= 45 ||
              appTemp >= 38 ||
              uv >= 8);
          const stripSeverity: HazardSeverity = isAlert ? 'extremo' : isStrong ? 'precaucion' : 'normal';

          return (
            <button
              key={pt.fullTime || idx}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectHourOffset(idx)}
              className={`relative flex-1 min-w-[72px] rounded-xl border p-2 text-left transition-all cursor-pointer flex flex-col justify-between ${
                active
                  ? 'border-cyan-400 bg-cyan-500/15 shadow-md shadow-cyan-950/40 text-slate-50'
                  : 'border-slate-800/90 bg-[#070B12] hover:border-slate-700 text-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-bold text-cyan-300">{pt.time}</span>
                <span className={SEVERITY_TEXT_COLOR[stripSeverity]}>
                  <SeverityIcon severity={stripSeverity} className="h-3 w-3 shrink-0" />
                  <span className="sr-only">{SEVERITY_TEXT[stripSeverity]}</span>
                </span>
              </div>

              <div className="my-1.5 font-mono text-sm font-bold text-slate-100">
                {pt.temperature !== null ? `${Math.round(pt.temperature)}°` : 'S/D'}
              </div>

              <div className="space-y-0.5 text-[10px] font-mono text-slate-400">
                <div>💧 {precip.toFixed(1)} mm</div>
                <div>💨 {Math.round(gusts)} km/h</div>
              </div>
            </button>
          );
        })}
      </div>

      <DailyForecastGrid daily={daily} windThreshold={windThreshold} />
    </div>
  );
};
