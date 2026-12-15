import React from 'react';
import { AlertTriangle, Clock, Crosshair, Pause, Play, RefreshCw, Ruler, SkipForward, X } from 'lucide-react';
import type { DepartmentWeather, RainViewerData } from '../../services/weatherTypes';
import type { RadarLayerHealthSnapshot } from './RadarLayerManager';
import { getCloudTopLegendStops, getPrecipLegendStops } from './radarColorScales';
import { PLAYBACK_SPEEDS, type DataAgeInfo } from './radarLayerState';
import type { CursorPixelReadout } from './radarTools';
import type {
  LayerProvenanceTag,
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
  cursorReadout: CursorPixelReadout | null;
  rulerMode: boolean;
  rulerPointsCount: number;
  rulerTotalKm: number;
  onClearRuler: () => void;
  regionalAriaSummary: string;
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
  cursorReadout,
  rulerMode,
  rulerPointsCount,
  rulerTotalKm,
  onClearRuler,
  regionalAriaSummary,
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

  const errorBannerText =
    (usingRainViewerTimeline && radarError)
      ? radarError
      : realEarthError
      ? realEarthError
      : activePrecipHealth === 'error'
      ? (usingRainViewerTimeline
          ? 'Error al cargar mosaico Doppler RainViewer.'
          : 'Error al cargar observación de lluvia GOES-19.')
      : layerHealth.satellite === 'error'
      ? 'Error al cargar tiles satelitales GOES-19 RealEarth.'
      : radarError ?? null;

  return (
    <>
      <div role="status" aria-live="polite" data-testid="radar-aria-live" className="sr-only">
        {regionalAriaSummary}
      </div>

      {/* Lectura puntual bajo cursor/toque y estado de regla de medición */}
      <div
        data-testid="cursor-readout"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#080E18] px-3 sm:px-4 py-1.5 text-[11px] font-mono text-slate-200 min-h-[30px]"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
          <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold">
            <Crosshair className="h-3 w-3 shrink-0" />
            {cursorReadout
              ? `${cursorReadout.lat.toFixed(2)}, ${cursorReadout.lon.toFixed(2)}`
              : 'Mové el cursor o tocá el mapa'}
          </span>
          {cursorReadout?.satCloudTopC !== null && cursorReadout?.satCloudTopC !== undefined && (
            <span className="text-sky-200">
              Tope IR: <strong>{cursorReadout.satCloudTopC}°C</strong>
            </span>
          )}
          {cursorReadout?.observedRainMmh !== null && cursorReadout?.observedRainMmh !== undefined && (
            <span className="text-emerald-300">
              Lluvia GOES: <strong>{cursorReadout.observedRainMmh.toFixed(1)} mm/h</strong> (~{cursorReadout.observedDbz} dBZ)
            </span>
          )}
          {cursorReadout && cursorReadout.modelTempC !== null && (
            <span className="text-slate-300">
              Modelo: {cursorReadout.modelTempC.toFixed(0)}°C · Viento {cursorReadout.modelWindKmh ?? 0} km/h
              {cursorReadout.modelGustKmh !== null && cursorReadout.modelGustKmh >= 35
                ? ` (Ráf ${cursorReadout.modelGustKmh})`
                : ''}
            </span>
          )}
        </div>

        {(rulerMode || rulerPointsCount > 0) && (
          <div className="flex items-center gap-2 text-cyan-200 shrink-0" data-testid="ruler-readout">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Ruler className="h-3 w-3 text-cyan-300" />
              {rulerPointsCount === 0
                ? 'Regla activa: tocá origen y destino'
                : rulerPointsCount === 1
                ? 'Regla: 1 punto marcado · tocá el segundo'
                : `${rulerTotalKm.toFixed(1)} km (${rulerPointsCount} pts)`}
            </span>
            {rulerPointsCount > 0 && (
              <button
                type="button"
                onClick={onClearRuler}
                aria-label="Limpiar medición de regla"
                className="inline-flex items-center gap-0.5 rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
              >
                <X className="h-2.5 w-2.5" /> Limpiar
              </button>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-slate-800/80 bg-[#070B12] px-4 py-2.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-100 font-medium">{humanSummary}</span>
          {forecastHourOffset > 0 ? (
            <span className="font-mono text-amber-300 font-semibold">
              Modelo numérico Open-Meteo +{forecastHourOffset}h ({futureHourLabel} PYT)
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
  showLightningOverlay?: boolean;
  precipSource: PrecipitationSource;
  goesRadarActive?: boolean;
  goesFrameTimeLabel?: string | null;
  radarHasFrames?: boolean;
  layerHealth: RadarLayerHealthSnapshot;
  activeLayerTags: LayerProvenanceTag[];
  metricFocus: SatelliteMetricFocus;
  loadingPoint: boolean;
  locationMsg: string | null;
  currentZoom: number;
  hideBottomLegend?: boolean;
  colorblindSafe?: boolean;
}

export const RadarMapOverlay: React.FC<RadarMapOverlayProps> = ({
  forecastHourOffset,
  futureHourLabel,
  satelliteProduct,
  satTimestampLabel,
  showRadarOverlay,
  showLightningOverlay = false,
  precipSource,
  goesRadarActive = false,
  goesFrameTimeLabel = null,
  radarHasFrames = true,
  layerHealth,
  activeLayerTags,
  metricFocus,
  loadingPoint,
  locationMsg,
  currentZoom,
  hideBottomLegend = false,
  colorblindSafe = false,
}) => {
  const isModelOverlayActive = forecastHourOffset > 0 || metricFocus !== 'resumen';
  const precipStops = getPrecipLegendStops(metricFocus, forecastHourOffset, colorblindSafe);
  const cloudTopStops = getCloudTopLegendStops(colorblindSafe);

  return (
    <>
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-32 sm:right-36 z-[800] flex flex-col gap-1.5 items-start">
        {forecastHourOffset > 0 && (
          <div className="flex items-center gap-1.5 rounded-lg border border-dashed border-amber-400/80 bg-[#070B12]/92 px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-amber-300 backdrop-blur-md shadow-lg max-w-full">
            <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0 animate-pulse motion-reduce:animate-none" />
            <span className="truncate sm:whitespace-normal">
              MODO MODELO NUMÉRICO OPEN-METEO (+{forecastHourOffset}h · {futureHourLabel} PYT) · ZONAS ESTIMADAS, NO ES OBSERVACIÓN
            </span>
          </div>
        )}

        {activeLayerTags.length > 0 && (
          <div
            data-testid="active-layer-tags"
            className="pointer-events-auto flex flex-nowrap sm:flex-wrap items-center gap-1 max-w-full overflow-x-auto no-scrollbar"
          >
            {activeLayerTags.map((tag) => {
              const isModel = tag.nature === 'model';
              return (
                <div
                  key={tag.id}
                  data-layer-nature={tag.nature}
                  className={`flex shrink-0 items-center gap-1 rounded-md px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] leading-tight backdrop-blur-md shadow-sm ${
                    isModel
                      ? 'border border-dashed border-amber-400/70 bg-amber-950/75 text-amber-100'
                      : 'border border-emerald-500/45 bg-[#070B12]/88 text-slate-100'
                  }`}
                >
                  <span
                    className={`font-mono font-bold uppercase tracking-wider ${
                      isModel ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {isModel ? 'MODELO' : 'OBS'}
                  </span>
                  <span className="font-semibold whitespace-nowrap">{tag.layerName}</span>
                  <span className="hidden sm:inline text-slate-300 whitespace-nowrap">· {tag.sourceName}</span>
                  <span className="font-mono text-cyan-300 whitespace-nowrap">· {tag.validityLabel}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!hideBottomLegend && (
        <div
          className={`pointer-events-none absolute bottom-2 left-2 right-12 sm:bottom-3 sm:left-3 sm:right-auto z-[800] flex flex-col gap-0.5 sm:gap-1 rounded-xl px-2 py-1.5 sm:px-3 sm:py-2 text-[9.5px] sm:text-[11px] backdrop-blur-md max-w-[calc(100%-3.5rem)] sm:max-w-[385px] max-h-[45%] sm:max-h-none overflow-y-auto ${
            isModelOverlayActive
              ? 'border border-dashed border-amber-400/75 bg-[#070B12]/94'
              : 'border border-slate-700/80 bg-[#070B12]/92'
          }`}
        >
          <div className="text-[9.5px] sm:text-[10px] font-semibold text-slate-100 leading-tight">
            {forecastHourOffset > 0
              ? `Zonas estimadas Open-Meteo (+${forecastHourOffset}h, ${futureHourLabel} PYT)`
              : `Satélite GOES-19 (${
                  satelliteProduct === 'infrared'
                    ? 'Infrarrojo B13'
                    : satelliteProduct === 'cloud_top'
                    ? 'Tope de Nube °C (B13)'
                    : satelliteProduct === 'infrared_color'
                    ? 'IR Térmico'
                    : 'GeoColor'
                })${
                  goesFrameTimeLabel
                    ? ` · ${goesFrameTimeLabel} PYT`
                    : satTimestampLabel
                    ? ` · ${satTimestampLabel}`
                    : ' · En Vivo'
                }`}
          </div>

          {forecastHourOffset === 0 && satelliteProduct === 'cloud_top' && (
            <div data-testid="cloud-top-scale" className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[9px] sm:text-[9.5px] font-mono text-slate-100">
              <span className="text-slate-300 font-sans font-semibold">Tope °C:</span>
              {cloudTopStops.map((stop) => (
                <span key={stop.label} className="flex items-center gap-1" aria-label={stop.ariaLabel}>
                  <span className={`h-2 w-2.5 rounded-xs ${stop.bgClass}`} /> {stop.label}
                </span>
              ))}
            </div>
          )}

          {(showRadarOverlay || showLightningOverlay || metricFocus !== 'resumen' || forecastHourOffset > 0) && (
            <div className="space-y-0.5 sm:space-y-1">
              {showRadarOverlay && forecastHourOffset === 0 && metricFocus === 'resumen' && (
                <div className="text-[9px] sm:text-[9.5px] text-emerald-300 leading-tight">
                  {precipSource === 'rainviewer' && radarHasFrames
                    ? `Doppler RainViewer (Universal Blue)${
                        layerHealth.rainviewer === 'no_coverage' ? ' · Zona sombreada = sin cobertura' : ''
                      }`
                    : goesRadarActive
                    ? 'Observación satelital GOES-19 (Lluvia NOAA-ERR + Núcleos IR B13)'
                    : radarHasFrames
                    ? 'Doppler RainViewer (bordes AR/BR, Universal Blue)'
                    : 'Sin observación satelital/radar disponible'}
                </div>
              )}

              {isModelOverlayActive && (
                <div data-testid="model-hatch-legend" className="flex items-center gap-1.5 text-[9px] sm:text-[9.5px] text-amber-200 leading-tight">
                  <span className="inline-block h-2.5 w-4 shrink-0 rounded-xs border border-amber-400/80 bg-[repeating-linear-gradient(-45deg,rgba(250,204,21,0.55)_0_2px,rgba(7,11,18,0.85)_2px_5px)]" />
                  <span>Trama diagonal = Zona estimada Open-Meteo (19 nodos, modelo)</span>
                </div>
              )}

              <div data-testid="quantitative-legend-stops" className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 sm:gap-y-1 text-[9px] sm:text-[9.5px] font-mono text-slate-100">
                {precipStops.map((stop) => (
                  <span key={stop.label} className="flex items-center gap-1" aria-label={stop.ariaLabel}>
                    <span className={`h-2 w-2 rounded-full ${stop.bgClass}`} /> {stop.label}
                  </span>
                ))}
                {showLightningOverlay && forecastHourOffset === 0 && (
                  <span className="flex items-center gap-1 text-amber-200">
                    <span className="h-2 w-2 rounded-full bg-[#FDE047] ring-1 ring-orange-400" /> GLM: Rayos
                  </span>
                )}
                {colorblindSafe && (
                  <span data-testid="colorblind-badge" className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[8.5px] sm:text-[9px] font-sans font-semibold text-cyan-200 border border-cyan-400/40">
                    Paleta accesible
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="text-[9.5px] sm:text-[10px] text-cyan-300/95 leading-snug">
            {loadingPoint
              ? 'Consultando telemetría del punto...'
              : locationMsg
              ? locationMsg
              : forecastHourOffset > 0
              ? 'Proyección de modelo numérico Open-Meteo · Tocá cualquier zona'
              : currentZoom <= 7
              ? 'Observación en vivo · Tocá cualquier zona para inspeccionar'
              : 'Tocá cualquier ciudad o punto del mapa para ver sus datos'}
          </div>
        </div>
      )}
    </>
  );
};
