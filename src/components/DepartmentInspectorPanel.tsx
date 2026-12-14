import React from 'react';
import {
  CloudFog,
  CloudRain,
  Gauge,
  MapPin,
  Radio,
  Sun,
  Thermometer,
  Tornado,
  Wind,
  Zap,
} from 'lucide-react';
import {
  windDirectionToCompass,
  windFlowToCompass,
  type AdvanceWarningSummary,
  type DepartmentWeather,
  type UserAlertPreferences,
} from '../services/weatherService';
import { SEVERITY_TEXT_COLOR } from '../lib/severity';
import { SeverityBadge } from './SeverityBadge';

interface DepartmentInspectorPanelProps {
  selectedDept: DepartmentWeather;
  departments: DepartmentWeather[];
  sortedDepartments: DepartmentWeather[];
  selectedDeptId: string;
  customPoint: DepartmentWeather | null;
  forecastHourOffset: number;
  prefs: UserAlertPreferences;
  upcomingWarning?: AdvanceWarningSummary | null;
  onJumpToForecastHour?: (hour: number) => void;
  onSelectDepartment: (id: string) => void;
  onClearCustomPoint: () => void;
  onOpenAlarmDispatch: (deptId: string) => void;
}

export const DepartmentInspectorPanel: React.FC<DepartmentInspectorPanelProps> = ({
  selectedDept,
  departments,
  sortedDepartments,
  selectedDeptId,
  customPoint,
  forecastHourOffset,
  prefs,
  upcomingWarning,
  onJumpToForecastHour,
  onSelectDepartment,
  onClearCustomPoint,
  onOpenAlarmDispatch,
}) => {
  return (
    <aside className="lg:col-span-4 min-w-0 space-y-5">
      <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>
                {selectedDept.department.region} · {selectedDept.department.capital}
              </span>
              {forecastHourOffset > 0 && (
                <span className="text-cyan-300 font-mono">
                  · +{forecastHourOffset}h ({selectedDept.hourly[forecastHourOffset]?.time})
                </span>
              )}
            </div>
            <h2 className="mt-0.5 font-display text-xl font-bold text-slate-50 flex items-center gap-2">
              {selectedDept.isCustomPoint && (
                <MapPin className="h-4 w-4 text-cyan-400 shrink-0" />
              )}
              {selectedDept.department.name}
            </h2>
            <div className="mt-1 text-xs text-slate-300">
              {selectedDept.weatherLabel} ·{' '}
              <span className="font-mono">
                {selectedDept.temperature !== null ? `${selectedDept.temperature.toFixed(1)}°C` : 'Sin datos'}
              </span>{' '}
              ·{' '}
              <span className="font-mono">
                {selectedDept.cloudCover !== null ? `Nubes ${Math.round(selectedDept.cloudCover)}%` : 'Nubes S/D'}
              </span>
              {selectedDept.daily?.[0] && (
                <span className="font-mono text-slate-400">
                  {' '}· Hoy {selectedDept.daily[0].tempMax !== null ? Math.round(selectedDept.daily[0].tempMax) : 'S/D'}°/
                  {selectedDept.daily[0].tempMin !== null ? Math.round(selectedDept.daily[0].tempMin) : 'S/D'}°
                </span>
              )}
            </div>
          </div>
          <SeverityBadge severity={selectedDept.overallSeverity} />
        </div>

        {selectedDept.isCustomPoint && (
          <button
            type="button"
            onClick={onClearCustomPoint}
            className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
          >
            Volver a vista departamental ({selectedDept.department.capital})
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenAlarmDispatch(selectedDept.department.id)}
          className="w-full min-h-[40px] flex items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/25 py-2 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-900/40 transition-colors cursor-pointer"
        >
          <Radio className="h-3.5 w-3.5 text-rose-400" />
          Probar Alarma para {selectedDept.department.name}
        </button>

        {upcomingWarning && forecastHourOffset === 0 && (
          <div className="rounded-lg border border-amber-500/45 bg-amber-950/25 p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-200">
                Aviso anticipado · en +{upcomingWarning.leadHours}h ({upcomingWarning.arrivalTime} PYST)
              </span>
              <SeverityBadge severity={upcomingWarning.severity} />
            </div>
            <p className="text-amber-100/90 leading-snug">
              {upcomingWarning.matchedHazards.join(' · ')}
            </p>
            {onJumpToForecastHour && upcomingWarning.leadHours <= 12 && (
              <button
                type="button"
                onClick={() => onJumpToForecastHour(upcomingWarning.leadHours)}
                className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                Proyectar +{upcomingWarning.leadHours}h en el mapa →
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5 sm:gap-3">
          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Calor / Sens. Térmica</span>
              <Thermometer
                className={`h-3.5 w-3.5 ${
                  (selectedDept.apparentTemperature ?? 0) >= prefs.heatThresholdC
                    ? 'text-orange-400'
                    : 'text-slate-400'
                }`}
              />
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-100">
              {selectedDept.temperature !== null ? `${selectedDept.temperature.toFixed(1)}°` : 'Sin datos'}
              <span className="ml-1.5 text-xs font-normal text-orange-300">
                ST {selectedDept.apparentTemperature !== null ? `${selectedDept.apparentTemperature.toFixed(1)}°` : 'no disp.'}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              Hum {selectedDept.relativeHumidity !== null ? `${Math.round(selectedDept.relativeHumidity)}%` : 'S/D'} · Calor {selectedDept.heatRiskLabel}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Rayos UV y Visibilidad</span>
              <Sun
                className={`h-3.5 w-3.5 shrink-0 ${
                  (selectedDept.uvIndex ?? 0) >= prefs.uvThreshold
                    ? 'text-fuchsia-400'
                    : 'text-amber-300'
                }`}
              />
            </div>
            <div className="mt-1 font-mono text-base sm:text-xl font-bold text-slate-100 break-words">
              {selectedDept.uvIndex !== null ? `UV ${selectedDept.uvIndex.toFixed(1)}` : 'UV Sin datos'}
              <span className="ml-1.5 text-xs font-normal text-slate-400">
                ({selectedDept.uvRiskLabel})
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              Visib {selectedDept.visibilityKm !== null ? `${selectedDept.visibilityKm.toFixed(1)} km` : 'S/D'} · Nubes {selectedDept.cloudCover !== null ? `${Math.round(selectedDept.cloudCover)}%` : 'S/D'}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Viento y Dirección</span>
              <Wind className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            </div>
            <div className="mt-1 font-mono text-base sm:text-xl font-bold text-slate-100">
              {selectedDept.windSpeed !== null ? Math.round(selectedDept.windSpeed) : 'S/D'}
              <span className="ml-1 text-xs font-normal text-slate-400">
                km/h → {windFlowToCompass(selectedDept.windDirection)}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              Ráfagas {selectedDept.windGusts !== null ? `${Math.round(selectedDept.windGusts)} km/h` : 'S/D'} (desde {windDirectionToCompass(selectedDept.windDirection)})
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Riesgo estimado electrocución</span>
              <Zap
                className={`h-3.5 w-3.5 shrink-0 ${
                  (selectedDept.electrocutionRiskScore ?? 0) >= 50
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }`}
              />
            </div>
            <div
              className={`mt-1 font-display text-base sm:text-xl font-bold ${
                (selectedDept.electrocutionRiskScore ?? 0) >= 75
                  ? 'text-rose-400'
                  : (selectedDept.electrocutionRiskScore ?? 0) >= 50
                  ? 'text-orange-400'
                  : (selectedDept.electrocutionRiskScore ?? 0) >= 25
                  ? 'text-yellow-400'
                  : 'text-emerald-400'
              }`}
            >
              {selectedDept.electrocutionRiskLabel}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              Índice estimado {selectedDept.electrocutionRiskScore !== null ? `${selectedDept.electrocutionRiskScore}/100` : 'Sin datos'}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Lluvia / Raudales</span>
              <CloudRain className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            </div>
            <div className="mt-1 font-mono text-base sm:text-xl font-bold text-slate-100">
              {selectedDept.precipitation !== null ? `${selectedDept.precipitation.toFixed(1)}` : 'Sin datos'}
              <span className="ml-1 text-xs font-normal text-slate-400">mm/h</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              Lluvia próx. 6h: {selectedDept.rain6hAccumulated !== null ? `${selectedDept.rain6hAccumulated.toFixed(1)} mm` : 'S/D'}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Calidad Aire / Humo</span>
              <CloudFog
                className={`h-3.5 w-3.5 shrink-0 ${
                  (selectedDept.usAqi ?? 0) >= prefs.aqiThreshold
                    ? 'text-orange-400'
                    : 'text-emerald-400'
                }`}
              />
            </div>
            <div className="mt-1 font-mono text-base sm:text-xl font-bold text-slate-100 break-words">
              {selectedDept.airQualityAvailable && selectedDept.usAqi !== null
                ? `AQI ${Math.round(selectedDept.usAqi)}`
                : 'No disponible'}
              <span className="ml-1.5 text-xs font-normal text-slate-400">
                ({selectedDept.airQualityLabel})
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              {selectedDept.pm25 !== null && selectedDept.pm10 !== null
                ? `PM2.5 ${selectedDept.pm25.toFixed(0)} µg/m³ · PM10 ${selectedDept.pm10.toFixed(0)}`
                : 'CAMS Copernicus no disponible'}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Presión / Tend. 3h</span>
              <Gauge className="h-3.5 w-3.5 text-sky-400" />
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-100">
              {selectedDept.pressureMsl !== null ? Math.round(selectedDept.pressureMsl) : 'S/D'}
              <span className="ml-1 text-xs font-normal text-slate-400">hPa</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              {selectedDept.pressureTrendLabel}
              {selectedDept.pressureTrend3h !== null
                ? ` (${selectedDept.pressureTrend3h > 0 ? '+' : ''}${selectedDept.pressureTrend3h.toFixed(1)} hPa)`
                : ''}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-slate-800 bg-[#070B12] p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Riesgo estimado ciclón / tornado</span>
              <Tornado className="h-3.5 w-3.5 text-orange-400" />
            </div>
            <div
              className={`mt-1 font-display text-base font-bold ${
                (selectedDept.cycloneRiskScore ?? 0) >= 75 ||
                selectedDept.tornadoPotentialLabel === 'Extremo'
                  ? 'text-rose-400'
                  : (selectedDept.cycloneRiskScore ?? 0) >= 50 ||
                    selectedDept.tornadoPotentialLabel === 'Elevado'
                  ? 'text-yellow-400'
                  : 'text-emerald-400'
              }`}
            >
              {selectedDept.cyclonePotentialLabel !== 'Nulo'
                ? selectedDept.cyclonePotentialLabel
                : selectedDept.tornadoPotentialLabel === 'Nulo'
                ? 'Estable'
                : `Riesgo est. tornado: ${selectedDept.tornadoPotentialLabel}`}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
              CAPE {selectedDept.cape !== null ? `${Math.round(selectedDept.cape)} J/kg` : 'S/D'} · P. Rocío {selectedDept.dewPoint !== null ? `${selectedDept.dewPoint.toFixed(0)}°` : 'S/D'}
            </div>
          </div>
        </div>

        <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
          <h3 className="text-xs font-semibold text-slate-300">
            Descripción Calculada y Diagnóstico Local
          </h3>

          <p className="rounded-lg border border-slate-800 bg-[#070B12] p-3 text-xs text-slate-200 leading-relaxed">
            {selectedDept.departmentDescription}
          </p>

          {selectedDept.hazards.length === 0 ? (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Sin alertas severas activas en este horario. Vigilancia preventiva sobre{' '}
              {selectedDept.department.raudalHotspots[0]}.
            </p>
          ) : (
            <div className="space-y-2">
              {selectedDept.hazards.map((h, i) => (
                <div
                  key={`${h.type}-${i}`}
                  className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${SEVERITY_TEXT_COLOR[h.severity]}`}>
                      {h.label}
                    </span>
                    <span className="font-mono text-slate-400">{h.metricValue}</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{h.summary}</p>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-lg border border-slate-800/80 bg-[#070B12] p-3 text-[11px] text-slate-400 space-y-1">
            <div>
              <strong className="text-slate-300">Riesgo eléctrico local:</strong>{' '}
              {selectedDept.department.electricalVulnerability}
            </div>
            <div>
              <strong className="text-slate-300">Puntos de raudal:</strong>{' '}
              {selectedDept.department.raudalHotspots.join(' · ')}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">
            Nodos de Paraguay ({departments.length})
          </h3>
          <span className="text-[11px] text-slate-500">Ordenado por severidad</span>
        </div>
        <div className="max-h-[300px] overflow-y-auto divide-y divide-slate-800/70 pr-1">
          {sortedDepartments.map((dw) => {
            const active = dw.department.id === selectedDeptId && !customPoint;
            return (
              <button
                key={dw.department.id}
                type="button"
                onClick={() => onSelectDepartment(dw.department.id)}
                className={`min-h-[44px] flex w-full items-start justify-between gap-2 px-2.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  active ? 'bg-cyan-500/10 text-slate-50' : 'hover:bg-slate-800/50 text-slate-300'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium truncate">{dw.department.name}</div>
                  <div className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                    {dw.departmentDescription}
                  </div>
                </div>
                <span className="shrink-0 mt-0.5">
                  <SeverityBadge severity={dw.overallSeverity} />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </aside>
  );
};
