import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { drawRadarFieldCanvas } from './radar/radarFieldCanvas';
import { renderDepartmentMarkers } from './radar/radarMarkers';
import { computeHumanSummary, getPrimaryStormCenters } from './radar/radarSummaryHelpers';
import { RadarMapOverlay, RadarSummaryFooter } from './radar/RadarLegendAndSummary';
import { RadarToolbar } from './radar/RadarToolbar';
import { useRadarLeaflet } from './radar/useRadarLeaflet';
import { useRadarTimestamps } from './radar/useRadarTimestamps';
import { useWindCanvas } from './radar/useWindCanvas';
import type {
  ParaguayRadarMapProps,
  SatelliteMetricFocus,
  SatelliteProduct,
  TimelineMode,
} from './radar/radarTypes';

export type { SatelliteProduct, SatelliteMetricFocus, TimelineMode };

export const ParaguayRadarMap: React.FC<ParaguayRadarMapProps> = ({
  departments,
  selectedDeptId,
  onSelectDept,
  customPoint,
  onInspectPoint,
  loadingPoint,
  radarData,
  windThreshold,
  rainThreshold,
  heatThreshold,
  uvThreshold,
  aqiThreshold = 120,
  forecastHourOffset,
  onForecastHourChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [satelliteProduct, setSatelliteProduct] = useState<SatelliteProduct>('infrared');
  const [metricFocus, setMetricFocus] = useState<SatelliteMetricFocus>('resumen');
  const [showRadarOverlay, setShowRadarOverlay] = useState<boolean>(true);
  const [showWindOverlay, setShowWindOverlay] = useState<boolean>(false);
  const [timelineMode, setTimelineMode] = useState<TimelineMode>('en_vivo');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isFuturePlaying, setIsFuturePlaying] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);
  const [locationMsg, setLocationMsg] = useState<string | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(6);

  const departmentsRef = useRef(departments);
  const satelliteProductRef = useRef(satelliteProduct);
  const metricFocusRef = useRef(metricFocus);
  const showRadarOverlayRef = useRef(showRadarOverlay);
  const showWindOverlayRef = useRef(showWindOverlay);
  const rainThresholdRef = useRef(rainThreshold);
  const windThresholdRef = useRef(windThreshold);
  const heatThresholdRef = useRef(heatThreshold);
  const uvThresholdRef = useRef(uvThreshold);
  const aqiThresholdRef = useRef(aqiThreshold);
  const forecastHourOffsetRef = useRef(forecastHourOffset);
  const onInspectPointRef = useRef(onInspectPoint);
  const onSelectDeptRef = useRef(onSelectDept);
  const suppressLiveRainWashRef = useRef<boolean>(false);

  useEffect(() => {
    departmentsRef.current = departments;
    satelliteProductRef.current = satelliteProduct;
    metricFocusRef.current = metricFocus;
    showRadarOverlayRef.current = showRadarOverlay;
    showWindOverlayRef.current = showWindOverlay;
    rainThresholdRef.current = rainThreshold;
    windThresholdRef.current = windThreshold;
    heatThresholdRef.current = heatThreshold;
    uvThresholdRef.current = uvThreshold;
    aqiThresholdRef.current = aqiThreshold;
    forecastHourOffsetRef.current = forecastHourOffset;
    onInspectPointRef.current = onInspectPoint;
    onSelectDeptRef.current = onSelectDept;
  }, [
    departments,
    satelliteProduct,
    metricFocus,
    showRadarOverlay,
    showWindOverlay,
    rainThreshold,
    windThreshold,
    heatThreshold,
    uvThreshold,
    aqiThreshold,
    forecastHourOffset,
    onInspectPoint,
    onSelectDept,
  ]);

  const effectiveTimelineMode: TimelineMode = forecastHourOffset > 0 ? 'futuro_12h' : timelineMode;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const {
    satTimestampLabel,
    satLayerTime,
    satCacheBucket,
    goesFrames,
    goesFrameIndex,
    setGoesFrameIndex,
    frameIndex,
    setFrameIndex,
  } = useRadarTimestamps({
    satelliteProduct,
    metricFocus,
    forecastHourOffset,
    timelineMode: effectiveTimelineMode,
    showRadarOverlay,
    isPlaying,
    isFuturePlaying,
    radarData,
    onForecastHourChange,
  });

  const {
    mapRef,
    fieldCanvasRef,
    windCanvasRef,
    markersLayerRef,
    userMarkerRef,
    isPopupOpen,
    openSafePopup,
    goesRadarReady,
  } = useRadarLeaflet({
    mapContainerRef,
    satelliteProduct,
    metricFocus,
    satLayerTime,
    satCacheBucket,
    forecastHourOffset,
    timelineMode: effectiveTimelineMode,
    showRadarOverlay,
    goesFrames,
    goesFrameIndex,
    radarData,
    frameIndex,
    customPoint,
    onInspectPointRef,
    forecastHourOffsetRef,
  });

  const goesRadarActive = goesFrames.length > 0 && goesRadarReady;

  useEffect(() => {
    suppressLiveRainWashRef.current =
      forecastHourOffset === 0 && metricFocus === 'resumen' && showRadarOverlay && goesRadarActive;
  }, [forecastHourOffset, metricFocus, showRadarOverlay, goesRadarActive]);

  const primaryStormCenters = useMemo(() => getPrimaryStormCenters(departments), [departments]);
  const selectedDeptObj = useMemo(() => {
    if (customPoint) return customPoint;
    return departments.find((d) => d.department.id === selectedDeptId) ?? departments[0] ?? null;
  }, [customPoint, departments, selectedDeptId]);

  const humanSummary = useMemo(
    () => computeHumanSummary(departments, primaryStormCenters),
    [departments, primaryStormCenters]
  );

  const drawFieldCanvas = useCallback(() => {
    const map = mapRef.current;
    const canvas = fieldCanvasRef.current;
    if (!map || !canvas) return;
    if (!offscreenCanvasRef.current) offscreenCanvasRef.current = document.createElement('canvas');
    drawRadarFieldCanvas({
      map,
      canvas,
      offscreen: offscreenCanvasRef.current,
      depts: departmentsRef.current,
      hourOffset: forecastHourOffsetRef.current,
      focus: metricFocusRef.current,
      radarOn: showRadarOverlayRef.current,
      satelliteProduct: satelliteProductRef.current,
      rainThreshold: rainThresholdRef.current,
      windThreshold: windThresholdRef.current,
      heatThreshold: heatThresholdRef.current,
      uvThreshold: uvThresholdRef.current,
      aqiThreshold: aqiThresholdRef.current,
      suppressLiveRainWash: suppressLiveRainWashRef.current,
    });
  }, [mapRef, fieldCanvasRef]);

  const renderMarkersAndLabels = useCallback(() => {
    const map = mapRef.current;
    const group = markersLayerRef.current;
    if (!map || !group) return;
    renderDepartmentMarkers({
      map,
      group,
      departments,
      selectedDeptId,
      customPoint,
      metricFocus,
      primaryStormCenters,
      windThreshold: windThresholdRef.current,
      hourOffset: forecastHourOffsetRef.current,
      onSelectDept: (id) => onSelectDeptRef.current(id),
      openPopup: openSafePopup,
    });
  }, [mapRef, markersLayerRef, departments, selectedDeptId, customPoint, metricFocus, primaryStormCenters, openSafePopup]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleZoomOrMoveEnd = () => {
      setCurrentZoom(map.getZoom());
      drawFieldCanvas();
      renderMarkersAndLabels();
    };

    drawFieldCanvas();
    renderMarkersAndLabels();

    map.on('moveend', handleZoomOrMoveEnd);
    map.on('zoomend', handleZoomOrMoveEnd);
    window.addEventListener('resize', handleZoomOrMoveEnd);

    return () => {
      map.off('moveend', handleZoomOrMoveEnd);
      map.off('zoomend', handleZoomOrMoveEnd);
      window.removeEventListener('resize', handleZoomOrMoveEnd);
    };
  }, [
    mapRef,
    drawFieldCanvas,
    renderMarkersAndLabels,
    departments,
    satelliteProduct,
    metricFocus,
    showRadarOverlay,
    goesRadarActive,
    windThreshold,
    rainThreshold,
    heatThreshold,
    uvThreshold,
    aqiThreshold,
    forecastHourOffset,
  ]);

  useWindCanvas({
    mapRef,
    windCanvasRef,
    departmentsRef,
    metricFocusRef,
    showWindOverlayRef,
    rainThresholdRef,
    windThresholdRef,
    prefersReducedMotion,
    showWindOverlay,
    metricFocus,
  });

  const locateUser = () => {
    if (!navigator.geolocation) {
      setLocationMsg('Geolocalización no disponible.');
      return;
    }
    setLocating(true);
    setLocationMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        const map = mapRef.current;
        if (map) {
          if (userMarkerRef.current) map.removeLayer(userMarkerRef.current);
          userMarkerRef.current = L.circleMarker([latitude, longitude], {
            radius: 7,
            color: '#FFFFFF',
            weight: 2.5,
            fillColor: '#06B6D4',
            fillOpacity: 1,
          }).addTo(map);
          map.setView([latitude, longitude], 9, { animate: !prefersReducedMotion });
        }
        onInspectPoint(latitude, longitude);
        setLocationMsg(`GPS (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`);
      },
      () => {
        setLocating(false);
        setLocationMsg('Ubicación GPS denegada.');
      },
      { timeout: 8000 }
    );
  };

  const activeGoesFrame = goesFrames[goesFrameIndex];
  const currentFrame = radarData?.frames[frameIndex];
  const frameTimeLabel =
    goesRadarActive && activeGoesFrame
      ? activeGoesFrame.label
      : currentFrame
      ? new Date(currentFrame.time * 1000).toLocaleTimeString('es-PY', {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'America/Asuncion',
        })
      : '--:--';
  const futureHourLabel = departments[0]?.hourly[forecastHourOffset]?.time ?? `+${forecastHourOffset}h`;

  return (
    <div className="flex flex-col w-full min-w-0 rounded-xl border border-slate-800 bg-[#0B111C] overflow-hidden">
      <RadarToolbar
        satelliteProduct={satelliteProduct}
        onSelectProduct={(prod) => {
          setSatelliteProduct(prod);
          if (prod === 'geocolor' && forecastHourOffset > 0) {
            setTimelineMode('en_vivo');
            setIsFuturePlaying(false);
            onForecastHourChange(0);
          }
        }}
        metricFocus={metricFocus}
        onSelectFocus={setMetricFocus}
        showRadarOverlay={showRadarOverlay}
        onToggleRadar={() => setShowRadarOverlay((v) => !v)}
        showWindOverlay={showWindOverlay}
        onToggleWind={() => setShowWindOverlay((v) => !v)}
        departments={departments}
        selectedDeptId={selectedDeptId}
        customPoint={customPoint}
        onJumpToDept={(id) => {
          onSelectDept(id);
          const target = departments.find((d) => d.department.id === id);
          if (target && mapRef.current) {
            mapRef.current.setView([target.department.lat, target.department.lon], 8, { animate: false });
            openSafePopup(target, forecastHourOffsetRef.current, true);
          }
        }}
        locating={locating}
        onLocateUser={locateUser}
        onCenterParaguay={() => mapRef.current?.setView([-23.5, -57.7], 6, { animate: !prefersReducedMotion })}
      />

      <div
        className={`relative h-[380px] sm:h-[520px] lg:h-[580px] w-full bg-[#06090F] transition-all ${
          forecastHourOffset > 0 ? 'ring-2 ring-dashed ring-amber-400/70 border border-amber-500/30' : ''
        }`}
      >
        <div ref={mapContainerRef} className="h-full w-full" />
        <RadarMapOverlay
          forecastHourOffset={forecastHourOffset}
          futureHourLabel={futureHourLabel}
          satelliteProduct={satelliteProduct}
          satTimestampLabel={satTimestampLabel}
          showRadarOverlay={showRadarOverlay}
          goesRadarActive={goesRadarActive}
          goesFrameTimeLabel={activeGoesFrame?.label ?? null}
          radarHasFrames={Boolean(radarData && radarData.frames.length > 0)}
          metricFocus={metricFocus}
          loadingPoint={loadingPoint}
          locationMsg={locationMsg}
          currentZoom={currentZoom}
          hideBottomLegend={isPopupOpen}
        />
      </div>

      <RadarSummaryFooter
        humanSummary={humanSummary}
        selectedDeptObj={selectedDeptObj}
        forecastHourOffset={forecastHourOffset}
        futureHourLabel={futureHourLabel}
        timelineMode={effectiveTimelineMode}
        onSelectLiveMode={() => {
          setTimelineMode('en_vivo');
          setIsFuturePlaying(false);
          onForecastHourChange(0);
        }}
        onSelectFutureMode={() => {
          setTimelineMode('futuro_12h');
          setIsPlaying(false);
          setSatelliteProduct('infrared');
          if (forecastHourOffset === 0) onForecastHourChange(1);
        }}
        showRadarOverlay={showRadarOverlay}
        metricFocus={metricFocus}
        isPlaying={isPlaying}
        onToggleRadarPlay={() => {
          if (!showRadarOverlay) {
            setShowRadarOverlay(true);
            setIsPlaying(true);
          } else {
            setIsPlaying((p) => !p);
          }
        }}
        isFuturePlaying={isFuturePlaying}
        onToggleFuturePlay={() => setIsFuturePlaying((p) => !p)}
        onForecastHourChange={onForecastHourChange}
        onPauseFutureAndSetHour={(h) => {
          setIsFuturePlaying(false);
          onForecastHourChange(h);
        }}
        goesFrameCount={goesRadarActive ? goesFrames.length : 0}
        goesFrameIndex={goesFrameIndex}
        radarData={radarData}
        frameIndex={frameIndex}
        frameTimeLabel={frameTimeLabel}
        onScrubRadarFrame={(idx) => {
          setIsPlaying(false);
          if (goesRadarActive && metricFocus === 'resumen') {
            setGoesFrameIndex(idx);
          } else {
            setFrameIndex(idx);
          }
        }}
        satelliteProduct={satelliteProduct}
        satTimestampLabel={satTimestampLabel}
      />
    </div>
  );
};

export default ParaguayRadarMap;
