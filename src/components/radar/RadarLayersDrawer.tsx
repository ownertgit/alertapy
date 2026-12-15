import React from 'react';
import { Eye, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { DEFAULT_LAYER_OPACITIES, type LayerOpacities } from './radarTools';

interface RadarLayersDrawerProps {
  open: boolean;
  onClose: () => void;
  opacities: LayerOpacities;
  onChangeOpacity: (layer: keyof LayerOpacities, value: number) => void;
  onResetOpacities: () => void;
  showRadarOverlay: boolean;
  onToggleRadar: () => void;
  showLightningOverlay: boolean;
  onToggleLightning: () => void;
  showWindOverlay: boolean;
  onToggleWind: () => void;
  colorblindSafe: boolean;
  onToggleColorblind: () => void;
  isModelOverlayActive: boolean;
}

export const RadarLayersDrawer: React.FC<RadarLayersDrawerProps> = ({
  open,
  onClose,
  opacities,
  onChangeOpacity,
  onResetOpacities,
  showRadarOverlay,
  onToggleRadar,
  showLightningOverlay,
  onToggleLightning,
  showWindOverlay,
  onToggleWind,
  colorblindSafe,
  onToggleColorblind,
  isModelOverlayActive,
}) => {
  if (!open) return null;

  const rows: Array<{
    key: keyof LayerOpacities;
    label: string;
    active: boolean;
    onToggle?: () => void;
  }> = [
    { key: 'satellite', label: 'Satélite GOES-19', active: true },
    { key: 'precip', label: 'Lluvia / Radar', active: showRadarOverlay, onToggle: onToggleRadar },
    { key: 'lightning', label: 'Rayos GLM', active: showLightningOverlay, onToggle: onToggleLightning },
    { key: 'wind', label: 'Viento 10 m', active: showWindOverlay, onToggle: onToggleWind },
    { key: 'model', label: 'Zonas modelo', active: isModelOverlayActive },
  ];

  return (
    <div
      role="dialog"
      aria-label="Panel de capas y accesibilidad visual"
      data-testid="layers-drawer"
      className="pointer-events-auto absolute top-12 right-2.5 z-[850] w-[264px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700 bg-[#070B12]/96 p-3 text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
          <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
          <span>Opacidad y Paleta</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onResetOpacities}
            title="Restablecer opacidades"
            aria-label="Restablecer opacidades"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de capas"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {rows.map((row) => {
          const pct = Math.round(opacities[row.key] * 100);
          const inputId = `layer-opacity-${row.key}`;
          return (
            <div key={row.key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5">
                  {row.onToggle ? (
                    <input
                      type="checkbox"
                      checked={row.active}
                      onChange={row.onToggle}
                      aria-label={`Activar capa ${row.label}`}
                      className="h-3.5 w-3.5 accent-cyan-400 cursor-pointer"
                    />
                  ) : (
                    <span
                      className={`h-2 w-2 rounded-full ${
                        row.active ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                  )}
                  <label htmlFor={inputId} className="font-medium text-slate-200 cursor-pointer">
                    {row.label}
                  </label>
                </div>
                <span className="font-mono text-[10.5px] text-cyan-300">{pct}%</span>
              </div>
              <input
                id={inputId}
                type="range"
                min={0}
                max={100}
                step={5}
                value={pct}
                disabled={!row.active && row.key !== 'model'}
                onChange={(e) => onChangeOpacity(row.key, Number(e.target.value) / 100)}
                aria-label={`Opacidad de ${row.label}`}
                className="w-full accent-cyan-400 cursor-pointer disabled:opacity-40"
              />
            </div>
          );
        })}
      </div>

      <div className="mt-3 border-t border-slate-800 pt-2.5">
        <button
          type="button"
          role="switch"
          aria-checked={colorblindSafe}
          data-testid="colorblind-toggle"
          onClick={onToggleColorblind}
          className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium transition-colors cursor-pointer ${
            colorblindSafe
              ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
              : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-cyan-300" />
            Paleta apta daltonismo
          </span>
          <span className="font-mono text-[10px] font-bold">
            {colorblindSafe ? 'ACTIVA' : 'ESTÁNDAR'}
          </span>
        </button>
        <p className="mt-1 text-[10px] text-slate-300 leading-snug">
          Usa escala Okabe-Ito / Plasma de luminancia continua para dBZ y tope °C.
        </p>
      </div>
    </div>
  );
};

export { DEFAULT_LAYER_OPACITIES };
