import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { decodeWmoWeather, type DailyForecastPoint } from '../services/weatherService';
import { SeverityIcon } from './SeverityBadge';

interface DailyForecastGridProps {
  daily: DailyForecastPoint[];
  windThreshold: number;
}

export const DailyForecastGrid: React.FC<DailyForecastGridProps> = ({ daily, windThreshold }) => {
  if (!daily || daily.length === 0) return null;

  return (
    <div className="space-y-2 pt-2 border-t border-slate-800">
      <h4 className="text-xs font-semibold text-slate-300">
        Pronóstico Extendido a 7 Días (Open-Meteo)
      </h4>
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7 gap-2.5">
        {daily.map((day) => {
          const wmo = decodeWmoWeather(day.weatherCode);
          const isExtrem = day.severity === 'extremo';
          const isDang = day.severity === 'peligro';
          const isPrec = day.severity === 'precaucion';

          const cardBorder = isExtrem
            ? 'border-rose-500/50 bg-rose-950/20'
            : isDang
            ? 'border-orange-500/40 bg-orange-950/15'
            : isPrec
            ? 'border-amber-500/30 bg-amber-950/10'
            : 'border-slate-800 bg-[#070B12]';

          const badgeColor = isExtrem
            ? 'border-rose-500/50 bg-rose-500/20 text-rose-300'
            : isDang
            ? 'border-orange-500/50 bg-orange-500/20 text-orange-300'
            : isPrec
            ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
            : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';

          const badgeLabel = isExtrem
            ? 'Severo'
            : isDang
            ? 'Alerta'
            : isPrec
            ? 'Precaución'
            : 'Estable';

          const uvMaxVal = day.uvMax ?? 0;
          const precipSum = day.precipitationSum ?? 0;
          const windGustMax = day.windGustsMax ?? 0;

          return (
            <div
              key={day.date}
              className={`min-w-0 rounded-xl border p-3 flex flex-col justify-between transition-colors ${cardBorder}`}
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-slate-100 text-xs">{day.dayLabel}</span>
                  <span className="font-mono text-[10px] text-slate-400">{day.date.slice(5)}</span>
                </div>

                <div className="mt-1.5 flex items-center justify-between">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold tracking-wider ${badgeColor}`}
                  >
                    <SeverityIcon severity={day.severity} className="h-2.5 w-2.5 shrink-0" />
                    {badgeLabel}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    UV {uvMaxVal.toFixed(0)}
                  </span>
                </div>

                <div className="mt-2 font-mono text-base font-bold text-slate-100">
                  {day.tempMax !== null ? `${Math.round(day.tempMax)}°` : 'S/D'}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    / {day.tempMin !== null ? `${Math.round(day.tempMin)}°` : 'S/D'}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-orange-300">
                  ST máx {Math.round(day.apparentTempMax ?? day.tempMax ?? 0)}°C
                </div>

                <div
                  className="mt-1 text-[11px] text-slate-300 leading-tight line-clamp-1"
                  title={day.weatherLabel || wmo.label}
                >
                  {day.weatherLabel || wmo.label}
                </div>

                {day.alertSummary && (
                  <div className="mt-2 flex items-start gap-1 rounded-md bg-black/50 border border-slate-700/60 p-1.5 text-[10px] text-amber-300 leading-tight font-mono">
                    <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400 mt-0.5" />
                    <span>{day.alertSummary}</span>
                  </div>
                )}
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-800/80 space-y-0.5 font-mono text-[10px] text-slate-400">
                <div className="flex justify-between gap-2">
                  <span>Lluvia:</span>
                  <span className={precipSum >= 15 ? 'text-cyan-300 font-bold' : 'text-slate-300'}>
                    {precipSum.toFixed(1)} mm ({day.precipProbMax ?? 0}%)
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Ráfagas:</span>
                  <span className={windGustMax >= windThreshold ? 'text-amber-300 font-bold' : 'text-slate-300'}>
                    {Math.round(windGustMax)} km/h
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
