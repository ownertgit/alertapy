import React from 'react';
import { AlertTriangle, Clock, Pause, Play, RefreshCw, SkipForward } from 'lucide-react';
import type { DepartmentWeather, RainViewerData } from '../../services/weatherTypes';
import type { RadarLayerHealthSnapshot } from './RadarLayerManager';
import { PLAYBACK_SPEEDS, type DataAgeInfo } from './radarLayerState';
import type {
  PlaybackSpeed,
  PrecipitationSource,
  SatelliteMetricFocus,
  SatelliteProduct,
  TimelineMode,
} from './radarTypes';

interface RadarSummaryFooterProps {
  humanSummary: string;
  selectedDeptObj: DepartmentWeather | null;
  forecastHourOffset: number;
  futureHourLabel: string;
  timelineMode: TimelineMode;
  onSelectLiveMode: () => void;
  onSelectFutureMode: () => void;
  showRadarOverlay: boolean;
  precipSource: PrecipitationSource;
  onSelectPrecipSource: (source: PrecipitationSource) => void;
  metricFocus: SatelliteMetricFocus;
  isPlaying: boolean;
  onToggleRadarPlay: () => void;
  playbackSpeed: PlaybackSpeed;
  onCyclePlaybackSpeed: () => void;
  onJumpToLatestFrame: () => void;
  isFuturePlaying: boolean;
  onToggleFuturePlay: () => void;
  onForecastHourChange: (hour: number) => void;
  onPauseFutureAndSetHour: (hour: number) => void;
  goesFrameCount: number;
  goesFrameIndex: number;
  radarData: RainViewerData | null;
  radarError: string | null;
  radarLoading: boolean;
  realEarthError: string | null;
  realEarthLoading: boolean;
  layerHealth: RadarLayerHealthSnapshot;
  onRetryAllSources: () => void;
  frameIndex: number;
  frameTimeLabel: string;
  latestFrameAge: DataAgeInfo;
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
  precipSource,
  onSelectPrecipSource,
  metricFocus,
  isPlaying,
  onToggleRadarPlay,
  playbackSpeed,
  onCyclePlaybackSpeed,
  onJumpToLatestFrame,
  isFuturePlaying,
  onToggleFuturePlay,
  onPauseFutureAndSetHour,
  goesFrameCount,
  goesFrameIndex,
  radarData,
  radarError,
  radarLoading,
  realEarthError,
  realEarthLoading,
  layerHealth,
  onRetryAllSources,
  frameIndex,
  frameTimeLabel,
  latestFrameAge,
  onScrubRadarFrame,
  satelliteProduct,
  satTimestampLabel,
}) => {
  const usingRainViewerTimeline =
    precipSource === 'rainviewer' || (goesFrameCount === 0 && (radarData?.frames.length ?? 0) > 0);
  const liveTotalFrames = usingRainViewerTimeline
    ? radarData?.frames.length ?? 0
    : goesFrameCount;
  const activeLiveIndex = usingRainViewerTimeline ? frameIndex : goesFrameIndex;
  const isAtLatest = liveTotalFrames <= 1 || activeLiveIndex >= liveTotalFrames - 1;

  const activePrecipHealth = usingRainViewerTimeline
    ? layerHealth.rainviewer
    : layerHealth.goesRadar;

  const hasLayerError =
    Boolean(realEarthError) ||
    (usingRainViewerTimeline && Boolean(radarError)) ||
    activePrecipHealth === 'error' ||
    layerHealth.satellite === 'error';

  const isLoadingLayer =
    realEarthLoading ||
    (usingRainViewerTimeline && radarLoading) ||
    activePrecipHealth === 'loading' ||
    layerHealth.satellite === 'loading';

  const errorBannerText = usingRainViewerTimeline
    ? radarError ?? (activePrecipHealth === 'error' ? 'Error al cargar mosaico Doppler RainViewer.' : null)
    : realEarthError ?? (activePrecipHealth === 'error' ? 'Error al cargar tiles GOES-19 RealEarth.' : null);

  return (
    <>
      <div className="border-t border-slate-800/80 bg-[#070B12] px-4 py-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-200 font-medium">{humanSummary}</span>
          {forecastHourOffset > 0 ? (
            <span className="font-mono text-amber-300 font-semibold">
              Estimación interpolada Open-Meteo +{forecastHourOffset}h ({futureHourLabel} PYST)
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {latestFrameAge.ageMinutes !== null && (
                <span
                  data-testid="frame-age-badge"
                  className={`font-mono text-[11px] font-medium ${
                    latestFrameAge.isStale ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {latestFrameAge.isStale ? '⚠ Dato atrasado · ' : 'Último cuadro: '}
                  {latestFrameAge.label}
                </span>
              )}
              {usingRainViewerTimeline && activePrecipHealth === 'no_coverage' && (
                <span
                  data-testid="radar-no-coverage"
                  className="text-[11px] font-medium text-amber-300"
                >
                  Sin cobertura Doppler en {selectedDeptObj?.department.name ?? 'esta zona'}
                </span>
              )}
              {!hasLayerError && isLoadingLayer && (
                <span className="text-[11px] text-cyan-300">Cargando cuadros…</span>
              )}
            </div>
          )}
        </div>

        {hasLayerError && errorBannerText && (
          <div
            role="status"
            data-testid="radar-error-banner"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200"
          >
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
              {errorBannerText}
            </span>
            <button
              type="button"
              onClick={onRetryAllSources}
              className="inline-flex items-center gap-1 rounded-md border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Reintentar
            </button>
          </div>
        )}

        {selectedDeptObj && (
          <p className="text-xs text-slate-300 leading-relaxed">
            <strong className="text-cyan-300">{selectedDeptObj.department.name}:</strong>{' '}
            {selectedDeptObj.departmentDescription}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800 bg-[#0F172A]/90 px-3 sm:px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
            <>
              <button
                type="button"
                onClick={onToggleRadarPlay}
                disabled={liveTotalFrames <= 1}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-40"
                aria-label={isPlaying ? 'Pausar animación en vivo' : 'Reproducir animación en vivo'}
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={onCyclePlaybackSpeed}
                title={`Velocidad de animación (${PLAYBACK_SPEEDS.join('×, ')}×)`}
                aria-label={`Velocidad de animación ${playbackSpeed}x`}
                className="h-9 min-w-[44px] rounded-lg border border-slate-700 bg-[#070B12] px-2 font-mono text-xs font-semibold text-cyan-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {playbackSpeed}×
              </button>

              <button
                type="button"
                onClick={onJumpToLatestFrame}
                disabled={isAtLatest || liveTotalFrames === 0}
                title="Saltar al último cuadro disponible"
                aria-label="Saltar al último cuadro disponible"
                className="flex h-9 items-center gap-1 rounded-lg border border-slate-700 bg-[#070B12] px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Último</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggleFuturePlay}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
              aria-label={isFuturePlaying ? 'Pausar pronóstico infrarrojo +12h' : 'Reproducir pronóstico infrarrojo +12h'}
            >
              {isFuturePlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          )}

          {timelineMode === 'en_vivo' && showRadarOverlay && metricFocus === 'resumen' && (
            <div
              role="group"
              aria-label="Fuente de precipitación"
              className="flex items-center rounded-lg border border-slate-700 bg-[#070B12] p-0.5"
            >
              <button
                type="button"
                aria-pressed={precipSource === 'goes19'}
                onClick={() => onSelectPrecipSource('goes19')}
                className={`min-h-[30px] rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  precipSource === 'goes19'
                    ? 'bg-emerald-500/25 text-emerald-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                GOES-19
              </button>
              <button
                type="button"
                aria-pressed={precipSource === 'rainviewer'}
                onClick={() => onSelectPrecipSource('rainviewer')}
                className={`min-h-[30px] rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  precipSource === 'rainviewer'
                    ? 'bg-sky-500/25 text-sky-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Doppler RV
              </button>
            </div>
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
        ) : liveTotalFrames > 0 ? (
          <div className="flex w-full sm:w-auto sm:flex-1 items-center gap-2.5 sm:gap-3 max-w-md min-w-0">
            <span className="font-mono text-xs font-semibold text-slate-100 whitespace-nowrap shrink-0">
              {usingRainViewerTimeline
                ? `RV · ${frameTimeLabel}`
                : showRadarOverlay
                ? `GOES-19 · ${frameTimeLabel}`
                : `${satelliteProduct === 'geocolor' ? 'GeoColor' : 'GOES IR'} · ${frameTimeLabel}`}
            </span>
            <input
              type="range"
              min={0}
              max={liveTotalFrames - 1}
              value={activeLiveIndex}
              onChange={(e) => onScrubRadarFrame(Number(e.target.value))}
              aria-label="Línea de tiempo unificada de 2 horas"
              className="w-full min-w-0 accent-emerald-400 cursor-pointer"
            />
            <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">
              {activeLiveIndex + 1}/{liveTotalFrames}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">
            {satTimestampLabel
              ? `GOES-19 (${satTimestampLabel}) · Tocá Futuro +12h para proyectar`
              : 'Esperando línea de tiempo satelital…'}
          </span>
        )}
      </div>

      {/* Control de atribución legal visible en TODOS los tamaños (incluido 360 px móvil) */}
      <div
        data-testid="radar-attribution-bar"
        className="border-t border-slate-800/80 bg-[#060A10] px-3 sm:px-4 py-1.5 text-[10px] leading-relaxed text-slate-400"
      >
        <span>Fuentes: </span>
        <span>Satélite GOES-19 © SSEC RealEarth, UW-Madison</span>
        <span> · </span>
        <span>Radar RainViewer</span>
        <span> · </span>
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-slate-600 hover:text-slate-200"
        >
          Open-Meteo (CC BY 4.0)
        </a>
        <span> · </span>
        <span>Mapa Esri, HERE, Garmin, © OSM · Leaflet</span>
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
  precipSource: PrecipitationSource;
  goesRadarActive?: boolean;
  goesFrameTimeLabel?: string | null;
  radarHasFrames?: boolean;
  layerHealth: RadarLayerHealthSnapshot;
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
  precipSource,
  goesRadarActive = false,
  goesFrameTimeLabel = null,
  radarHasFrames = true,
  layerHealth,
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
        <span className="truncate sm:whitespace-normal">
          MODELO NUMÉRICO INTERPOLADO OPEN-METEO (+{forecastHourOffset}h) · NO ES OBSERVACIÓN DE RADAR
        </span>
      </div>
    )}

    {!hideBottomLegend && (
      <div className="pointer-events-none absolute bottom-3 left-3 right-14 sm:right-auto z-[800] flex flex-col gap-1 rounded-xl border border-slate-700/80 bg-[#070B12]/92 px-3 py-2 text-[11px] backdrop-blur-md max-w-[calc(100%-4.25rem)] sm:max-w-[360px]">
        <div className="text-[10px] font-semibold text-slate-100">
          {forecastHourOffset > 0
            ? `Modelo numérico Open-Meteo (+${forecastHourOffset}h, ${futureHourLabel})`
            : `Satélite GOES-19 (${
                satelliteProduct === 'infrared'
                  ? 'Infrarrojo B13'
                  : satelliteProduct === 'infrared_color'
                  ? 'IR Térmico'
                  : 'GeoColor'
              })${
                goesFrameTimeLabel
                  ? ` · Cuadro ${goesFrameTimeLabel}`
                  : satTimestampLabel
                  ? ` · Captura ${satTimestampLabel}`
                  : ' · En Vivo'
              }`}
        </div>

        {(showRadarOverlay || metricFocus !== 'resumen') && (
          <div className="space-y-1">
            {showRadarOverlay && forecastHourOffset === 0 && metricFocus === 'resumen' && (
              <div className="text-[9px] text-emerald-300/95 leading-tight">
                {precipSource === 'rainviewer' && radarHasFrames
                  ? `Doppler RainViewer (Universal Blue)${
                      layerHealth.rainviewer === 'no_coverage' ? ' · Zona sombreada = sin cobertura' : ''
                    }`
                  : goesRadarActive
                  ? 'Observación satelital GOES-19 (Lluvia NOAA-ERR + Núcleos IR B13)'
                  : radarHasFrames
                  ? 'Doppler RainViewer (bordes AR/BR, Universal Blue)'
                  : 'Campo convectivo Open-Meteo (modelo)'}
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
                  ? goesRadarActive && precipSource === 'goes19'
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
            ? 'Estimación de modelo numérico Open-Meteo · Tocá cualquier zona'
            : currentZoom <= 7
            ? 'Nubes y ecos en vivo · Tocá cualquier zona para inspeccionar'
            : 'Tocá cualquier ciudad o punto del mapa para ver sus datos'}
        </div>
      </div>
    )}
  </>
);
