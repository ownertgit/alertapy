import React from 'react';
import {
  CloudFog,
  CloudRain,
  Crosshair,
  Droplets,
  Flame,
  RotateCcw,
  Satellite,
  Wind,
  Zap,
} from 'lucide-react';
import type { DepartmentWeather } from '../../services/weatherService';
import type { SatelliteMetricFocus, SatelliteProduct } from './radarTypes';

interface RadarToolbarProps {
  satelliteProduct: SatelliteProduct;
  onSelectProduct: (prod: SatelliteProduct) => void;
  metricFocus: SatelliteMetricFocus;
  onSelectFocus: (focus: SatelliteMetricFocus) => void;
  showRadarOverlay: boolean;
  onToggleRadar: () => void;
  showLightningOverlay: boolean;
  onToggleLightning: () => void;
  showWindOverlay: boolean;
  onToggleWind: () => void;
  departments: DepartmentWeather[];
  selectedDeptId: string;
  customPoint: DepartmentWeather | null;
  onJumpToDept: (deptId: string) => void;
  locating: boolean;
  onLocateUser: () => void;
  onCenterParaguay: () => void;
}

export const RadarToolbar: React.FC<RadarToolbarProps> = ({
  satelliteProduct,
  onSelectProduct,
  metricFocus,
  onSelectFocus,
  showRadarOverlay,
  onToggleRadar,
  showLightningOverlay,
  onToggleLightning,
  showWindOverlay,
  onToggleWind,
  departments,
  selectedDeptId,
  customPoint,
  onJumpToDept,
  locating,
  onLocateUser,
  onCenterParaguay,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A]/85 px-3 py-2.5 min-w-0">
      <div className="flex items-center gap-1.5 overflow-x-auto w-full xl:w-auto max-w-full min-w-0 pb-0.5 sm:pb-0">
        <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-[#070B12] p-0.5 shrink-0">
          <button
            type="button"
            aria-pressed={satelliteProduct === 'infrared'}
            onClick={() => onSelectProduct('infrared')}
            className={`min-h-[36px] flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              satelliteProduct === 'infrared'
                ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Satellite className="h-3.5 w-3.5" />
            Infrarrojo
          </button>
          <button
            type="button"
            aria-pressed={satelliteProduct === 'cloud_top'}
            onClick={() => onSelectProduct('cloud_top')}
            className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              satelliteProduct === 'cloud_top'
                ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Tope °C
          </button>
          <button
            type="button"
            aria-pressed={satelliteProduct === 'infrared_color'}
            onClick={() => onSelectProduct('infrared_color')}
            className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              satelliteProduct === 'infrared_color'
                ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            IR Térmico
          </button>
          <button
            type="button"
            aria-pressed={satelliteProduct === 'geocolor'}
            onClick={() => onSelectProduct('geocolor')}
            className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              satelliteProduct === 'geocolor'
                ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Color Real
          </button>
        </div>

        <button
          type="button"
          aria-pressed={showRadarOverlay}
          onClick={onToggleRadar}
          className={`min-h-[36px] flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            showRadarOverlay
              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-100'
              : 'border-slate-700 bg-[#070B12] text-slate-300 hover:text-slate-100'
          }`}
        >
          <CloudRain className="h-3.5 w-3.5" />
          Radar Lluvia
        </button>

        <button
          type="button"
          aria-pressed={showLightningOverlay}
          onClick={onToggleLightning}
          className={`min-h-[36px] flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            showLightningOverlay
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
              : 'border-slate-700 bg-[#070B12] text-slate-300 hover:text-slate-100'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          Rayos GLM
        </button>

        <button
          type="button"
          aria-pressed={showWindOverlay}
          onClick={onToggleWind}
          className={`min-h-[36px] flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            showWindOverlay
              ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
              : 'border-slate-700 bg-[#070B12] text-slate-300 hover:text-slate-100'
          }`}
        >
          <Wind className="h-3.5 w-3.5" />
          Viento
        </button>

        <div className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-[#070B12] p-0.5 shrink-0">
          {[
            { id: 'resumen' as const, label: 'General', icon: null },
            { id: 'calor_uv' as const, label: 'Calor / UV', icon: Flame },
            { id: 'aire_humo' as const, label: 'Aire / Humo', icon: CloudFog },
            { id: 'electrocucion' as const, label: 'Electrocución', icon: Zap },
            { id: 'ciclones_tornados' as const, label: 'Ciclón', icon: Wind },
            { id: 'raudales' as const, label: 'Raudales', icon: Droplets },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={metricFocus === item.id}
                onClick={() => onSelectFocus(item.id)}
                className={`min-h-[36px] flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  metricFocus === item.id
                    ? 'bg-slate-700 text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {Icon && <Icon className="h-3 w-3" />}
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
        {departments.length > 0 && (
          <select
            aria-label="Ir rápido a departamento o ciudad"
            value={customPoint ? '' : selectedDeptId}
            onChange={(e) => {
              if (e.target.value) onJumpToDept(e.target.value);
            }}
            className="min-h-[36px] max-w-[148px] min-w-0 rounded-lg border border-slate-700 bg-[#070B12] px-2 py-1 text-xs text-slate-200 hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 cursor-pointer"
          >
            {customPoint && <option value="">Punto GPS</option>}
            {departments.map((d) => (
              <option key={d.department.id} value={d.department.id}>
                {d.department.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={onLocateUser}
          disabled={locating}
          title="Centrar en mi ubicación GPS"
          className="min-h-[36px] flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070B12] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Crosshair className="h-3.5 w-3.5 text-cyan-400" />
          <span className="hidden sm:inline">{locating ? 'GPS...' : 'Mi Ubicación'}</span>
        </button>

        <button
          type="button"
          onClick={onCenterParaguay}
          title="Centrar vista en todo Paraguay"
          aria-label="Centrar vista en todo Paraguay"
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-700 bg-[#070B12] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="w-full text-left sm:text-right text-[10px] text-slate-400 leading-tight">
        Privacidad GPS: al usar «Mi Ubicación», tus coordenadas (lat/lon) se envían a Open-Meteo para consultar el clima local.
      </p>
    </div>
  );
};
