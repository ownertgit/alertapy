import React from 'react';
import type { UserAlertPreferences } from '../services/weatherService';

interface AlertThresholdsSectionProps {
  prefs: UserAlertPreferences;
  onUpdatePrefs: (next: UserAlertPreferences) => void;
}

export const AlertThresholdsSection: React.FC<AlertThresholdsSectionProps> = ({
  prefs,
  onUpdatePrefs,
}) => {
  const toggles = [
    { key: 'alertElectrocution' as const, label: 'Riesgo estimado de electrocución' },
    { key: 'alertTornado' as const, label: 'Riesgo estimado de tornado / ciclón' },
    { key: 'alertWind' as const, label: 'Ráfagas fuertes de viento' },
    { key: 'alertFlood' as const, label: 'Raudales e inundación' },
    { key: 'alertHeat' as const, label: 'Ola de calor / golpe de calor' },
    { key: 'alertUv' as const, label: 'Radiación solar UV alta' },
    { key: 'alertAirQuality' as const, label: 'Humo / calidad de aire insalubre' },
  ];

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6 space-y-5">
      <div>
        <h3 className="text-base font-semibold text-slate-100">
          Umbrales y Riesgos Específicos
        </h3>
        <p className="text-xs text-slate-400">
          Ajuste la sensibilidad para ráfagas, raudales, calor excesivo, rayos UV y humo.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="wind-slider" className="font-medium text-slate-200">Ráfagas de viento</label>
            <span className="font-mono font-semibold text-amber-400">≥ {prefs.windGustThresholdKmh} km/h</span>
          </div>
          <input
            id="wind-slider"
            type="range"
            min={40}
            max={105}
            step={5}
            value={prefs.windGustThresholdKmh}
            onChange={(e) => onUpdatePrefs({ ...prefs, windGustThresholdKmh: Number(e.target.value) })}
            className="w-full accent-amber-400 cursor-pointer"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="rain-slider" className="font-medium text-slate-200">Lluvia / raudales</label>
            <span className="font-mono font-semibold text-cyan-400">≥ {prefs.rainThresholdMmh} mm/h</span>
          </div>
          <input
            id="rain-slider"
            type="range"
            min={5}
            max={50}
            step={5}
            value={prefs.rainThresholdMmh}
            onChange={(e) => onUpdatePrefs({ ...prefs, rainThresholdMmh: Number(e.target.value) })}
            className="w-full accent-cyan-400 cursor-pointer"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="heat-slider" className="font-medium text-slate-200">Sensación térmica (calor)</label>
            <span className="font-mono font-semibold text-orange-400">≥ {prefs.heatThresholdC} °C</span>
          </div>
          <input
            id="heat-slider"
            type="range"
            min={32}
            max={46}
            step={1}
            value={prefs.heatThresholdC}
            onChange={(e) => onUpdatePrefs({ ...prefs, heatThresholdC: Number(e.target.value) })}
            className="w-full accent-orange-400 cursor-pointer"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="uv-slider" className="font-medium text-slate-200">Índice UV solar</label>
            <span className="font-mono font-semibold text-fuchsia-400">≥ {prefs.uvThreshold} UV</span>
          </div>
          <input
            id="uv-slider"
            type="range"
            min={5}
            max={12}
            step={1}
            value={prefs.uvThreshold}
            onChange={(e) => onUpdatePrefs({ ...prefs, uvThreshold: Number(e.target.value) })}
            className="w-full accent-fuchsia-400 cursor-pointer"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="aqi-slider" className="font-medium text-slate-200">Calidad del aire / humo (US AQI)</label>
            <span className="font-mono font-semibold text-emerald-400">≥ {prefs.aqiThreshold} AQI</span>
          </div>
          <input
            id="aqi-slider"
            type="range"
            min={70}
            max={220}
            step={10}
            value={prefs.aqiThreshold}
            onChange={(e) => onUpdatePrefs({ ...prefs, aqiThreshold: Number(e.target.value) })}
            className="w-full accent-emerald-400 cursor-pointer"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
        {toggles.map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-xs text-slate-200 cursor-pointer"
          >
            <span>{item.label}</span>
            <input
              type="checkbox"
              checked={prefs[item.key]}
              onChange={(e) => onUpdatePrefs({ ...prefs, [item.key]: e.target.checked })}
              className="h-4 w-4 accent-cyan-500 cursor-pointer"
            />
          </label>
        ))}
      </div>

      <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-950/15 p-3.5">
        <label className="flex items-center justify-between gap-3 text-xs font-semibold text-amber-200 cursor-pointer">
          <span>Aviso anticipado obligatorio (horas antes del evento)</span>
          <input
            type="checkbox"
            checked={prefs.advanceAlertsEnabled}
            onChange={(e) => onUpdatePrefs({ ...prefs, advanceAlertsEnabled: e.target.checked })}
            className="h-4 w-4 accent-amber-400 cursor-pointer"
          />
        </label>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="advance-lead-slider" className="font-medium text-slate-200">
              Ventana de vigilancia anticipada (mín. 2 h antes)
            </label>
            <span className="font-mono font-semibold text-amber-300">
              2h – {prefs.advanceLeadHours}h antes
            </span>
          </div>
          <input
            id="advance-lead-slider"
            type="range"
            min={2}
            max={24}
            step={1}
            disabled={!prefs.advanceAlertsEnabled}
            value={prefs.advanceLeadHours}
            onChange={(e) => onUpdatePrefs({ ...prefs, advanceLeadHours: Number(e.target.value) })}
            className="w-full accent-amber-400 cursor-pointer disabled:opacity-50"
          />
          <p className="text-[11px] text-slate-400 leading-snug">
            Emite avisos preventivos en pantalla y notificaciones cuando el pronóstico detecte amenazas entre 2 y {prefs.advanceLeadHours} horas antes de llegar (sin activar la sirena de forma prematura).
          </p>
        </div>
      </div>
    </section>
  );
};
