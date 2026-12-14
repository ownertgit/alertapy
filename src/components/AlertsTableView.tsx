import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  windFlowToCompass,
  type AdvanceWarningSummary,
  type DepartmentWeather,
} from '../services/weatherService';
import { SeverityBadge } from './SeverityBadge';

export type SeverityFilterMode = 'all' | 'active' | 'critical';

interface AlertsTableViewProps {
  departments: DepartmentWeather[];
  sortedDepartments: DepartmentWeather[];
  upcomingRiskByDept?: Record<string, AdvanceWarningSummary>;
  onSelectDepartmentAndViewRadar: (id: string) => void;
}

export const AlertsTableView: React.FC<AlertsTableViewProps> = ({
  departments,
  sortedDepartments,
  upcomingRiskByDept = {},
  onSelectDepartmentAndViewRadar,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilterMode>('all');

  const filteredTableDepts = useMemo(() => {
    return sortedDepartments.filter((dw) => {
      if (
        severityFilter === 'active' &&
        (dw.overallSeverity === 'normal' || dw.overallSeverity === 'sin_datos')
      ) {
        return false;
      }
      if (
        severityFilter === 'critical' &&
        dw.overallSeverity !== 'peligro' &&
        dw.overallSeverity !== 'extremo'
      ) {
        return false;
      }
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        return (
          dw.department.name.toLowerCase().includes(q) ||
          dw.department.capital.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sortedDepartments, severityFilter, searchQuery]);

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0B111C] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b border-slate-800 px-3.5 sm:px-5 py-4 min-w-0">
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            aria-label="Buscar departamento o ciudad"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar departamento o ciudad..."
            className="w-full min-h-[44px] rounded-lg border border-slate-800 bg-[#070B12] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filtrar departamentos por severidad"
          className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#070B12] p-1 max-w-full overflow-x-auto"
        >
          {([
            { id: 'all', label: `Todos (${departments.length})` },
            { id: 'active', label: 'Con Avisos' },
            { id: 'critical', label: 'Peligro / Extremo' },
          ] as const).map((tab, idx, arr) => {
            const selected = severityFilter === tab.id;
            return (
              <button
                key={tab.id}
                id={`filter-tab-${tab.id}`}
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                type="button"
                onClick={() => setSeverityFilter(tab.id)}
                onKeyDown={(e) => {
                  let nextIdx = -1;
                  if (e.key === 'ArrowRight') nextIdx = (idx + 1) % arr.length;
                  else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + arr.length) % arr.length;
                  else if (e.key === 'Home') nextIdx = 0;
                  else if (e.key === 'End') nextIdx = arr.length - 1;
                  if (nextIdx !== -1) {
                    e.preventDefault();
                    const next = arr[nextIdx];
                    setSeverityFilter(next.id);
                    document.getElementById(`filter-tab-${next.id}`)?.focus();
                  }
                }}
                className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selected
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {filteredTableDepts.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-400">
          No hay departamentos que coincidan con el filtro actual.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#070B12] text-[11px] font-semibold text-slate-400">
                <th className="px-5 py-3">Departamento / Capital</th>
                <th className="px-4 py-3">Temp / ST · UV / Hum</th>
                <th className="px-4 py-3 text-right">Viento → Dir (Ráf.)</th>
                <th className="px-4 py-3 text-right">Lluvia</th>
                <th className="px-4 py-3">Riesgo Estimado Electrocución</th>
                <th className="px-4 py-3">Riesgo Estimado Ciclón / Tornado</th>
                <th className="px-5 py-3 text-right">Nivel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {filteredTableDepts.map((dw) => {
                const upcoming = upcomingRiskByDept[dw.department.id];
                return (
                <tr
                  key={dw.department.id}
                  onClick={() => onSelectDepartmentAndViewRadar(dw.department.id)}
                  className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <td className="px-5 py-3">
                    <div className="font-semibold text-slate-100">{dw.department.name}</div>
                    <div className="text-[11px] text-slate-500">{dw.department.capital}</div>
                    {upcoming && (
                      <div className="mt-1 inline-block rounded border border-amber-500/40 bg-amber-950/35 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                        Próx. +{upcoming.leadHours}h ({upcoming.arrivalTime} PYST)
                      </div>
                    )}
                    <div className="mt-1 text-[11px] text-slate-400 leading-snug max-w-xs">
                      {dw.departmentDescription}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    <div className="font-mono font-semibold text-slate-100">
                      {dw.temperature !== null ? `${dw.temperature.toFixed(1)}°C` : 'Sin datos'}{' '}
                      <span className="text-orange-300">
                        {dw.apparentTemperature !== null ? `(ST ${dw.apparentTemperature.toFixed(1)}°)` : '(ST no disp.)'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {dw.uvIndex !== null ? `UV ${dw.uvIndex.toFixed(1)} (${dw.uvRiskLabel})` : 'UV Sin datos'} ·{' '}
                      {dw.relativeHumidity !== null ? `Hum ${Math.round(dw.relativeHumidity)}%` : 'Hum S/D'}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {dw.visibilityKm !== null ? `Vis ${dw.visibilityKm.toFixed(1)} km` : 'Vis S/D'} ·{' '}
                      {dw.airQualityAvailable && dw.usAqi !== null
                        ? `AQI ${Math.round(dw.usAqi)} (${dw.airQualityLabel})`
                        : 'Aire no disp.'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-100">
                    <div>
                      {dw.windSpeed !== null
                        ? `${Math.round(dw.windSpeed)} km/h → ${windFlowToCompass(dw.windDirection)}`
                        : 'Sin datos'}
                    </div>
                    <div className="text-[11px] text-amber-300">
                      {dw.windGusts !== null ? `Ráf. ${Math.round(dw.windGusts)} km/h` : 'Ráf. S/D'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-100">
                    {dw.precipitation !== null ? `${dw.precipitation.toFixed(1)} mm/h` : 'Sin datos'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-medium ${
                        (dw.electrocutionRiskScore ?? 0) >= 75
                          ? 'text-rose-400'
                          : (dw.electrocutionRiskScore ?? 0) >= 50
                          ? 'text-orange-400'
                          : (dw.electrocutionRiskScore ?? 0) >= 25
                          ? 'text-yellow-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {dw.electrocutionRiskLabel}
                    </span>
                    <span className="ml-1.5 font-mono text-slate-500">
                      ({dw.electrocutionRiskScore !== null ? dw.electrocutionRiskScore : 'S/D'})
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    <div>
                      {dw.cyclonePotentialLabel !== 'Nulo'
                        ? dw.cyclonePotentialLabel
                        : dw.tornadoPotentialLabel}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {dw.pressureMsl !== null ? `${Math.round(dw.pressureMsl)} hPa` : 'S/D'}
                      {dw.pressureTrend3h !== null
                        ? ` (${dw.pressureTrend3h > 0 ? '+' : ''}${dw.pressureTrend3h.toFixed(1)})`
                        : ''}{' '}
                      · CAPE {dw.cape !== null ? Math.round(dw.cape) : 'S/D'}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <SeverityBadge severity={dw.overallSeverity} />
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
