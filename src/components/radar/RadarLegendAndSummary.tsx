import React from 'react';
import { Clock, Pause, Play } from 'lucide-react';
import type { DepartmentWeather, RainViewerData } from '../../services/weatherService';
import type { SatelliteMetricFocus, SatelliteProduct, TimelineMode } from './radarTypes';

interface RadarSummaryFooterProps {
  humanSummary: string;
  selectedDeptObj: DepartmentWeather | null;
  forecastHourOffset: number;
  futureHourLabel: string;
  timelineMode: TimelineMode;
  onSelectLiveMode: () => void;
  onSelectFutureMode: () => void;
  showRadarOverlay: boolean;
  metricFocus: SatelliteMetricFocus;
  isPlaying: boolean;
  onToggleRadarPlay: () => void;
  isFuturePlaying: boolean;
  onToggleFuturePlay: () => void;
  onForecastHourChange: (hour: number) => void;
  onPauseFutureAndSetHour: (hour: number) => void;
  goesFrameCount: number;
  goesFrameIndex: number;
  radarData: RainViewerData | null;
  frameIndex: number;
  frameTimeLabel: string;
  onScrubRadarFrame: (idx: number) => void;
  satelliteProduct: SatelliteProduct;
  satTimestampLabel: string | null;
}

export const RadarSummaryFooter: React.FC<RadarSummaryFooterProps> = ({
  humanSummary,
  selectedDeptObj,
  forecastHourOffset,
  futureHourLabel,
  timelineMode,
  onSelectLiveMode,
  onSelectFutureMode,
  showRadarOverlay,
  metricFocus,
  isPlaying,
  onToggleRadarPlay,
  isFuturePlaying,
  onToggleFuturePlay,
  onPauseFutureAndSetHour,
  goesFrameCount,
  goesFrameIndex,
  radarData,
  frameIndex,
  frameTimeLabel,
  onScrubRadarFrame,
  satelliteProduct,
  satTimestampLabel,
}) => {
  const usingGoesTimeline = goesFrameCount > 0 && metricFocus === 'resumen';
  const liveTotalFrames = usingGoesTimeline
    ? goesFrameCount
    : radarData?.frames.length ?? 0;
  const activeLiveIndex = usingGoesTimeline ? goesFrameIndex : frameIndex;

  return (
    <>
      <div className="border-t border-slate-800/80 bg-[#070B12] px-4 py-2.5 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-200 font-medium">{humanSummary}</span>
          {forecastHourOffset > 0 && (
            <span className="font-mono text-amber-300 font-semibold">
              Estimación interpolada Open-Meteo +{forecastHourOffset}h ({futureHourLabel} PYST)
            </span>
          )}
        </div>
        {selectedDeptObj && (
          <p className="text-xs text-slate-300 leading-relaxed">
            <strong className="text-cyan-300">{selectedDeptObj.department.name}:</strong>{' '}
            {selectedDeptObj.departmentDescription}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#0F172A]/90 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#070B12] p-0.5">
            <button
              type="button"
              onClick={onSelectLiveMode}
              className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                timelineMode === 'en_vivo'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              En Vivo
            </button>
            <button
              type="button"
              onClick={onSelectFutureMode}
              className={`min-h-[36px] flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                timelineMode === 'futuro_12h'
                  ? 'bg-cyan-600/30 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Futuro +12h
            </button>
          </div>

          {timelineMode === 'en_vivo' ? (
            <button
              type="button"
              onClick={onToggleRadarPlay}
              disabled={liveTotalFrames === 0}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-40"
              aria-label={isPlaying && showRadarOverlay ? 'Pausar radar' : 'Reproducir radar'}
            >
              {isPlaying && showRadarOverlay ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleFuturePlay}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
              aria-label={isFuturePlaying ? 'Pausar pronóstico infrarrojo +12h' : 'Reproducir pronóstico infrarrojo +12h'}
            >
              {isFuturePlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          )}
        </div>

        {timelineMode === 'futuro_12h' ? (
          <div className="flex w-full sm:w-auto sm:flex-1 items-center gap-2.5 sm:gap-3 max-w-lg min-w-0">
            <span className="font-mono text-xs font-semibold text-cyan-300 whitespace-nowrap shrink-0">
              {forecastHourOffset === 0 ? 'Ahora' : `+${forecastHourOffset}h`} ({futureHourLabel})
            </span>
            <input
              type="range"
              min={0}
              max={12}
              step={1}
              value={forecastHourOffset}
              onChange={(e) => onPauseFutureAndSetHour(Number(e.target.value))}
              aria-label="Pronóstico infrarrojo futuro hasta 12 horas"
              className="w-full min-w-0 accent-cyan-400 cursor-pointer"
            />
            <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">+12h</span>
          </div>
        ) : !showRadarOverlay ? (
          <span className="text-xs text-slate-300 min-w-0 break-words">
            Satélite GOES-19{' '}
            {satelliteProduct === 'infrared'
              ? 'Infrarrojo'
              : satelliteProduct === 'infrared_color'
              ? 'IR Térmico'
              : 'Color Real'}{' '}
            en vivo
            {satTimestampLabel ? ` (${satTimestampLabel})` : ''} · Tocá Futuro +12h para proyectar
          </span>
        ) : liveTotalFrames > 0 ? (
          <div className="flex w-full sm:w-auto sm:flex-1 items-center gap-2.5 sm:gap-3 max-w-md min-w-0">
            <span className="font-mono text-xs font-semibold text-slate-100 whitespace-nowrap shrink-0">
              {usingGoesTimeline ? `GOES-19 · ${frameTimeLabel}` : `${frameTimeLabel} PYST`}
            </span>
            <input
              type="range"
              min={0}
              max={liveTotalFrames - 1}
              value={activeLiveIndex}
              onChange={(e) => onScrubRadarFrame(Number(e.target.value))}
              aria-label="Línea de tiempo del radar"
              className="w-full min-w-0 accent-emerald-400 cursor-pointer"
            />
            <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">
              {activeLiveIndex + 1}/{liveTotalFrames}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">
            Satélite en vivo activo (tocá Futuro +12h para proyectar)
          </span>
        )}
      </div>
    </>
  );
};

interface RadarMapOverlayProps {
  forecastHourOffset: number;
  futureHourLabel: string;
  satelliteProduct: SatelliteProduct;
  satTimestampLabel: string | null;
  showRadarOverlay: boolean;
  goesRadarActive?: boolean;
  goesFrameTimeLabel?: string | null;
  radarHasFrames?: boolean;
  metricFocus: SatelliteMetricFocus;
  loadingPoint: boolean;
  locationMsg: string | null;
  currentZoom: number;
  hideBottomLegend?: boolean;
}

export const RadarMapOverlay: React.FC<RadarMapOverlayProps> = ({
  forecastHourOffset,
  futureHourLabel,
  satelliteProduct,
  satTimestampLabel,
  showRadarOverlay,
  goesRadarActive = false,
  goesFrameTimeLabel = null,
  radarHasFrames = true,
  metricFocus,
  loadingPoint,
  locationMsg,
  currentZoom,
  hideBottomLegend = false,
}) => (
  <>
    {forecastHourOffset > 0 && (
      <div className="pointer-events-none absolute top-3 left-3 sm:left-auto right-3 z-[800] flex items-center gap-1.5 rounded-lg border border-dashed border-amber-400/80 bg-[#070B12]/92 px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-amber-300 backdrop-blur-md shadow-lg max-w-[calc(100%-1.5rem)]">
        <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0 animate-pulse motion-reduce:animate-none" />
        <span className="truncate sm:whitespace-normal">ESTIMACIÓN INTERPOLADA OPEN-METEO (+{forecastHourOffset}h) · NO ES SATÉLITE GOES</span>
      </div>
    )}

    {!hideBottomLegend && (
      <div className="pointer-events-none absolute bottom-3 left-3 right-14 sm:right-auto z-[800] flex flex-col gap-1 rounded-xl border border-slate-700/80 bg-[#070B12]/92 px-3 py-2 text-[11px] backdrop-blur-md max-w-[calc(100%-4.25rem)] sm:max-w-[360px]">
        <div className="text-[10px] font-semibold text-slate-100">
          {forecastHourOffset > 0
            ? `Estimación interpolada de Open-Meteo (+${forecastHourOffset}h, ${futureHourLabel} PYST)`
            : `Satélite GOES-19 (${
                satelliteProduct === 'infrared'
                  ? 'Infrarrojo'
                  : satelliteProduct === 'infrared_color'
                  ? 'IR Térmico'
                  : 'Color Real'
              })${
                goesRadarActive && showRadarOverlay && metricFocus === 'resumen' && goesFrameTimeLabel
                  ? ` · Cuadro ${goesFrameTimeLabel} PYST`
                  : satTimestampLabel
                  ? ` · Captura ${satTimestampLabel}`
                  : ' · En Vivo'
              }`}
        </div>

        {(showRadarOverlay || metricFocus !== 'resumen') && (
          <div className="space-y-1">
            {showRadarOverlay && forecastHourOffset === 0 && metricFocus === 'resumen' && (
              <div className="text-[9px] text-emerald-300/95 leading-tight">
                {goesRadarActive
                  ? 'Mampara Radar GOES-19 (Lluvia NOAA-ERR + Núcleos IR Banda 13)'
                  : radarHasFrames
                  ? 'Doppler RainViewer (bordes AR/BR) + Campo Multi-Modelo'
                  : 'Campo convectivo Open-Meteo (nacional)'}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium text-slate-200">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#22C55E]" />{' '}
                {metricFocus === 'resumen' || metricFocus === 'raudales' ? 'Verde: Débil' : 'Verde: Normal'}
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#FACC15]" />{' '}
                {metricFocus === 'resumen' || metricFocus === 'raudales' ? 'Amarillo: Moderada' : 'Amarillo: Fuerte'}
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#EF4444]" />{' '}
                {metricFocus === 'resumen'
                  ? goesRadarActive
                    ? 'Rojo/Mag: Núcleo IR'
                    : 'Rojo: Tormenta'
                  : metricFocus === 'raudales'
                  ? 'Rojo: Raudal'
                  : 'Rojo: Alerta'}
              </span>
            </div>
          </div>
        )}

        <div className="text-[10px] text-cyan-300/95 leading-snug">
          {loadingPoint
            ? 'Consultando clima exacto del punto...'
            : locationMsg
            ? locationMsg
            : forecastHourOffset > 0
            ? 'Estimación interpolada Open-Meteo (modelo numérico) · Tocá cualquier zona'
            : currentZoom <= 7
            ? 'Nubes y ecos GOES-19 en vivo · Tocá cualquier zona para inspeccionar'
            : 'Tocá cualquier ciudad o punto del mapa para ver sus datos'}
        </div>
      </div>
    )}
  </>
);
