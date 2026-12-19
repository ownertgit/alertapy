import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, Maximize2, Minimize2, Ruler } from 'lucide-react';
import { drawRadarFieldCanvas, interpolateFieldAtLatLon } from './radar/radarFieldCanvas';
import { renderDepartmentMarkers } from './radar/radarMarkers';
import { computeHumanSummary, getPrimaryStormCenters } from './radar/radarSummaryHelpers';
import { RadarLayersDrawer } from './radar/RadarLayersDrawer';
import { RadarMapOverlay, RadarSummaryFooter } from './radar/RadarLegendAndSummary';
import { RadarToolbar } from './radar/RadarToolbar';
import { formatParaguayTime } from '../lib/paraguayTime';
import { estimateCloudTopCelsiusFromRgba, estimateRainFromRgba } from './radar/radarColorScales';
import { buildActiveLayerTags, PLAYBACK_SPEEDS, selectRainViewerWindow } from './radar/radarLayerState';
import {
  buildRegionalAriaSummary,
  calculatePolylineKm,
  DEFAULT_LAYER_OPACITIES,
  parseRadarUrlState,
  serializeRadarUrlState,
  type CursorPixelReadout,
  type LayerOpacities,
  type RulerPoint,
} from './radar/radarTools';
import { useRadarLeaflet } from './radar/useRadarLeaflet';
import { useRadarTimestamps } from './radar/useRadarTimestamps';
import { useWindCanvas } from './radar/useWindCanvas';
import type {
  ParaguayRadarMapProps,
  PlaybackSpeed,
  PrecipitationSource,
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
  radarError = null,
  radarLoading = false,
  onRetryRadar,
  windThreshold,
  rainThreshold,
  heatThreshold,
  uvThreshold,
  aqiThreshold = 120,
  forecastHourOffset,
  onForecastHourChange,
  isVisible = true,
}) => {
  const radarWrapperRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const probeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const initialUrlState = useMemo(
    () => (typeof window !== 'undefined' ? parseRadarUrlState(window.location.search) : {}),
    []
  );

  const [satelliteProduct, setSatelliteProduct] = useState<SatelliteProduct>(
    initialUrlState.satelliteProduct ?? 'infrared'
  );
  const [metricFocus, setMetricFocus] = useState<SatelliteMetricFocus>('resumen');
  const [precipSource, setPrecipSource] = useState<PrecipitationSource>(
    initialUrlState.precipSource ?? 'goes19'
  );
  const [showRadarOverlay, setShowRadarOverlay] = useState<boolean>(
    initialUrlState.showRadarOverlay ?? true
  );
  const [showLightningOverlay, setShowLightningOverlay] = useState<boolean>(
    initialUrlState.showLightningOverlay ?? false
  );
  const [showWindOverlay, setShowWindOverlay] = useState<boolean>(
    initialUrlState.showWindOverlay ?? false
  );
  const [colorblindSafe, setColorblindSafe] = useState<boolean>(
    initialUrlState.colorblindSafe ?? false
  );
  const [opacities, setOpacities] = useState<LayerOpacities>(DEFAULT_LAYER_OPACITIES);
  const [layersOpen, setLayersOpen] = useState<boolean>(false);
  const [rulerMode, setRulerMode] = useState<boolean>(false);
  const [rulerPoints, setRulerPoints] = useState<RulerPoint[]>([]);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [cursorReadout, setCursorReadout] = useState<CursorPixelReadout | null>(null);
  const [timelineMode, setTimelineMode] = useState<TimelineMode>(
    (initialUrlState.forecastHourOffset ?? 0) > 0 ? 'futuro_12h' : 'en_vivo'
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(() => !prefersReducedMotion);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [isFuturePlaying, setIsFuturePlaying] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);
  const [locationMsg, setLocationMsg] = useState<string | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(initialUrlState.z ?? 6);
  const [viewportCoords, setViewportCoords] = useState<{ lat: number; lon: number; z: number }>({
    lat: initialUrlState.lat ?? -23.5,
    lon: initialUrlState.lon ?? -57.7,
    z: initialUrlState.z ?? 6,
  });

  useEffect(() => {
    if (initialUrlState.forecastHourOffset && initialUrlState.forecastHourOffset > 0) {
      onForecastHourChange(initialUrlState.forecastHourOffset);
    }
    // Solo al montar desde la URL inicial
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
      if (e.matches) {
        setIsPlaying(false);
        setIsFuturePlaying(false);
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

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
  const colorblindSafeRef = useRef(colorblindSafe);
  const opacitiesRef = useRef(opacities);
  const rulerModeRef = useRef(rulerMode);

  const onAddRulerPointRef = useRef((lat: number, lon: number) => {
    setRulerPoints((prev) => [...prev, { lat, lon }]);
  });

  const onMapViewportChangeRef = useRef((lat: number, lon: number, zoom: number) => {
    setCurrentZoom(zoom);
    setViewportCoords({ lat, lon, z: zoom });
  });

  const samplePaneRgbaAtPoint = (paneSelector: string, containerX: number, containerY: number): [number, number, number, number] | null => {
    const container = mapContainerRef.current;
    if (!container) return null;
    const mapRect = container.getBoundingClientRect();
    const clientX = mapRect.left + containerX;
    const clientY = mapRect.top + containerY;
    const canvases = container.querySelectorAll<HTMLCanvasElement>(`${paneSelector} canvas`);
    if (canvases.length === 0) return null;

    if (!probeCanvasRef.current) {
      probeCanvasRef.current = document.createElement('canvas');
      probeCanvasRef.current.width = 1;
      probeCanvasRef.current.height = 1;
    }
    const probeCtx = probeCanvasRef.current.getContext('2d', { willReadFrequently: true });
    if (!probeCtx) return null;

    for (let i = canvases.length - 1; i >= 0; i--) {
      const cv = canvases[i];
      const layerOpacity = Number(window.getComputedStyle(cv.parentElement || cv).opacity || '1');
      if (layerOpacity <= 0.05) continue;
      const r = cv.getBoundingClientRect();
      if (clientX < r.left || clientX >= r.right || clientY < r.top || clientY >= r.bottom) continue;
      const sx = Math.floor(((clientX - r.left) / Math.max(1, r.width)) * cv.width);
      const sy = Math.floor(((clientY - r.top) / Math.max(1, r.height)) * cv.height);
      if (sx < 0 || sy < 0 || sx >= cv.width || sy >= cv.height) continue;
      try {
        probeCtx.clearRect(0, 0, 1, 1);
        probeCtx.drawImage(cv, sx, sy, 1, 1, 0, 0, 1, 1);
        const d = probeCtx.getImageData(0, 0, 1, 1).data;
        if (d[3] >= 32) return [d[0], d[1], d[2], d[3]];
      } catch {
        // Canvas taint fallback ignored
      }
    }
    return null;
  };

  const onCursorProbeRef = useRef((lat: number, lon: number, containerX: number, containerY: number) => {
    const depts = departmentsRef.current;
    const field = interpolateFieldAtLatLon(
      lat,
      lon,
      depts,
      metricFocusRef.current,
      rainThresholdRef.current,
      windThresholdRef.current,
      heatThresholdRef.current,
      uvThresholdRef.current,
      aqiThresholdRef.current
    );

    let nearestTemp: number | null = null;
    let nearestRain: number | null = null;
    if (depts.length > 0 && field.fade > 0.05) {
      let wSum = 0;
      let tSum = 0;
      let rSum = 0;
      for (const dw of depts) {
        const d2 = (lat - dw.department.lat) ** 2 + (lon - dw.department.lon) ** 2;
        const w = 1 / (d2 + 0.04);
        wSum += w;
        if (dw.temperature !== null) tSum += dw.temperature * w;
        if (dw.precipitation !== null) rSum += dw.precipitation * w;
      }
      if (wSum > 0) {
        nearestTemp = Math.round((tSum / wSum) * 10) / 10;
        nearestRain = Math.round((rSum / wSum) * 10) / 10;
      }
    }

    let satCloudTopC: number | null = null;
    if (forecastHourOffsetRef.current === 0 && satelliteProductRef.current === 'cloud_top') {
      const px = samplePaneRgbaAtPoint('.leaflet-satIr-pane', containerX, containerY);
      if (px) {
        satCloudTopC = estimateCloudTopCelsiusFromRgba(px[0], px[1], px[2], px[3], colorblindSafeRef.current);
      }
    }

    let observedRainMmh: number | null = null;
    let observedDbz: number | null = null;
    if (forecastHourOffsetRef.current === 0 && showRadarOverlayRef.current && metricFocusRef.current === 'resumen') {
      const px = samplePaneRgbaAtPoint('.leaflet-radar-pane', containerX, containerY);
      if (px) {
        const rainMetrics = estimateRainFromRgba(px[0], px[1], px[2], px[3], colorblindSafeRef.current);
        if (rainMetrics) {
          observedRainMmh = rainMetrics.mmh;
          observedDbz = rainMetrics.dbz;
        }
      }
    }

    const windSpeed = field.fade > 0.05 ? Math.round(Math.hypot(field.u, field.v)) : null;
    const windGust = field.fade > 0.05 ? Math.round(field.gusts) : null;

    setCursorReadout({
      lat,
      lon,
      modelTempC: nearestTemp,
      modelWindKmh: windSpeed,
      modelGustKmh: windGust,
      modelRainMmh: nearestRain,
      satCloudTopC,
      observedRainMmh,
      observedDbz,
    });
  });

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
    colorblindSafeRef.current = colorblindSafe;
    opacitiesRef.current = opacities;
    rulerModeRef.current = rulerMode;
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
    colorblindSafe,
    opacities,
    rulerMode,
  ]);

  const effectiveTimelineMode: TimelineMode = forecastHourOffset > 0 ? 'futuro_12h' : timelineMode;

  const primaryStormCenters = useMemo(() => getPrimaryStormCenters(departments), [departments]);
  const selectedDeptObj = useMemo(() => {
    if (customPoint) return customPoint;
    return departments.find((d) => d.department.id === selectedDeptId) ?? departments[0] ?? null;
  }, [customPoint, departments, selectedDeptId]);

  const focusLat = selectedDeptObj?.department.lat ?? -23.5;
  const focusLon = selectedDeptObj?.department.lon ?? -57.7;

  const effectiveRadarData = useMemo(
    () =>
      radarData
        ? {
            ...radarData,
            frames: selectRainViewerWindow(radarData.frames),
          }
        : null,
    [radarData]
  );

  const {
    satTimestampLabel,
    glmTimestampLabel,
    latestGlmTime,
    satCacheBucket,
    goesFrames,
    hasNoaaErr,
    goesFrameIndex,
    setGoesFrameIndex,
    frameIndex,
    setFrameIndex,
    latestFrameAge,
    jumpToLatestFrame,
    realEarthLoading,
    realEarthError,
    retryRealEarth,
  } = useRadarTimestamps({
    satelliteProduct,
    metricFocus,
    precipSource,
    forecastHourOffset,
    timelineMode: effectiveTimelineMode,
    showRadarOverlay,
    isPlaying,
    playbackSpeed,
    isFuturePlaying,
    radarData: effectiveRadarData,
    onForecastHourChange,
  });

  const {
    mapRef,
    fieldCanvasRef,
    windCanvasRef,
    markersLayerRef,
    markersCacheRef,
    userMarkerRef,
    isPopupOpen,
    openSafePopup,
    refreshOpenPopup,
    layerHealth,
    goesRadarReady,
    retryLayers,
  } = useRadarLeaflet({
    mapContainerRef,
    satelliteProduct,
    metricFocus,
    precipSource,
    satCacheBucket,
    forecastHourOffset,
    timelineMode: effectiveTimelineMode,
    showRadarOverlay,
    showLightningOverlay,
    goesFrames,
    hasNoaaErr,
    goesFrameIndex,
    latestGlmTime,
    radarData: effectiveRadarData,
    radarError,
    frameIndex,
    focusLat,
    focusLon,
    customPoint,
    onInspectPointRef,
    forecastHourOffsetRef,
    initialCenter: [viewportCoords.lat, viewportCoords.lon],
    initialZoom: viewportCoords.z,
    opacities,
    colorblindSafe,
    rulerModeRef,
    rulerPoints,
    onAddRulerPointRef,
    onMapViewportChangeRef,
    onCursorProbeRef,
  });

  useEffect(() => {
    const onFsChange = () => {
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen((prev) => (prev && !fsActive ? false : fsActive || prev));
      window.setTimeout(() => mapRef.current?.invalidateSize({ animate: false }), 120);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [mapRef]);

  // Al volver a la pestaña del radar tras estar oculto, recalcula tamaño del contenedor Leaflet (P2)
  useEffect(() => {
    if (!isVisible) return;
    const timer = window.setTimeout(() => {
      mapRef.current?.invalidateSize({ animate: false });
      const canvas = fieldCanvasRef.current;
      if (canvas && mapRef.current && offscreenCanvasRef.current) {
        drawRadarFieldCanvas({
          map: mapRef.current,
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
          colorblindSafe: colorblindSafeRef.current,
          modelOpacity: opacitiesRef.current.model,
        });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isVisible, mapRef, fieldCanvasRef]);

  // Sincroniza estado de vista y capas en URL (?lat=&lon=&z=&layer=&t=)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextSearch = serializeRadarUrlState(window.location.search, {
        lat: viewportCoords.lat,
        lon: viewportCoords.lon,
        z: viewportCoords.z,
        satelliteProduct,
        showRadarOverlay,
        showLightningOverlay,
        showWindOverlay,
        precipSource,
        colorblindSafe,
        forecastHourOffset,
      });
      if (nextSearch !== window.location.search) {
        window.history.replaceState(null, '', `${window.location.pathname}${nextSearch}${window.location.hash}`);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    viewportCoords,
    satelliteProduct,
    showRadarOverlay,
    showLightningOverlay,
    showWindOverlay,
    precipSource,
    colorblindSafe,
    forecastHourOffset,
  ]);

  const goesRadarActive = hasNoaaErr && goesFrames.length > 0 && goesRadarReady;

  const humanSummary = useMemo(
    () => computeHumanSummary(departments, primaryStormCenters),
    [departments, primaryStormCenters]
  );

  const regionalAriaSummary = useMemo(
    () => buildRegionalAriaSummary(departments, metricFocus, forecastHourOffset),
    [departments, metricFocus, forecastHourOffset]
  );

  const rulerTotalKm = useMemo(() => calculatePolylineKm(rulerPoints), [rulerPoints]);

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
      colorblindSafe: colorblindSafeRef.current,
      modelOpacity: opacitiesRef.current.model,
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
      cache: markersCacheRef.current,
    });
    refreshOpenPopup(departments, customPoint, forecastHourOffsetRef.current);
  }, [mapRef, markersLayerRef, markersCacheRef, departments, selectedDeptId, customPoint, metricFocus, primaryStormCenters, openSafePopup, refreshOpenPopup]);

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
    colorblindSafe,
    opacities.model,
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
    windOpacity: opacities.wind,
    departments,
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
  const currentFrame = effectiveRadarData?.frames[frameIndex];
  const usingRainViewerTimeline =
    precipSource === 'rainviewer' || (!hasNoaaErr && Boolean(effectiveRadarData?.frames.length));
  const rvTimeWithZone = currentFrame ? formatParaguayTime(currentFrame.time * 1000, { withZone: true }) : null;
  const frameTimeLabel = usingRainViewerTimeline
    ? currentFrame
      ? formatParaguayTime(currentFrame.time * 1000, { withZone: false })
      : '--:--'
    : activeGoesFrame?.label ?? '--:--';
  const futureHourLabel = departments[0]?.hourly[forecastHourOffset]?.time ?? `+${forecastHourOffset}h`;

  const goesValidityWithZone = activeGoesFrame ? `${activeGoesFrame.label} PYT` : satTimestampLabel;
  const modelRunValidityLabel = departments[0]?.hourly[0]?.time
    ? `${departments[0].hourly[0].time} PYT`
    : null;

  const activeLayerTags = useMemo(
    () =>
      buildActiveLayerTags({
        forecastHourOffset,
        futureHourLabel,
        satelliteProduct,
        satValidityLabel: goesValidityWithZone,
        showRadarOverlay,
        precipSource,
        goesRadarActive,
        radarHasFrames: Boolean(effectiveRadarData && effectiveRadarData.frames.length > 0),
        radarValidityLabel: rvTimeWithZone,
        showLightningOverlay,
        glmValidityLabel: glmTimestampLabel,
        showWindOverlay,
        metricFocus,
        modelRunValidityLabel,
      }),
    [
      forecastHourOffset,
      futureHourLabel,
      satelliteProduct,
      goesValidityWithZone,
      showRadarOverlay,
      precipSource,
      goesRadarActive,
      effectiveRadarData,
      rvTimeWithZone,
      showLightningOverlay,
      glmTimestampLabel,
      showWindOverlay,
      metricFocus,
      modelRunValidityLabel,
    ]
  );

  const cyclePlaybackSpeed = () => {
    setPlaybackSpeed((curr) => {
      const idx = PLAYBACK_SPEEDS.indexOf(curr);
      return PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    });
  };

  const handleRetryAllSources = () => {
    retryRealEarth();
    onRetryRadar?.();
    retryLayers('all');
  };

  const toggleRulerMode = useCallback(() => {
    setRulerMode((prev) => {
      const next = !prev;
      if (next) {
        setLayersOpen(false);
      } else {
        setRulerPoints([]);
      }
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = radarWrapperRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (el && typeof el.requestFullscreen === 'function') {
        try {
          await el.requestFullscreen();
        } catch {
          // Fallback CSS fullscreen cuando fullscreen API nativo no está disponible
        }
      }
      window.setTimeout(() => mapRef.current?.invalidateSize({ animate: false }), 120);
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignorar
        }
      }
      window.setTimeout(() => mapRef.current?.invalidateSize({ animate: false }), 120);
    }
  }, [isFullscreen, mapRef]);

  useEffect(() => {
    if (!layersOpen && !rulerMode && !isFullscreen) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (layersOpen) {
        setLayersOpen(false);
      } else if (rulerMode) {
        setRulerMode(false);
        setRulerPoints([]);
      } else if (isFullscreen) {
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [layersOpen, rulerMode, isFullscreen, toggleFullscreen]);

  const handleRadarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const map = mapRef.current;

    if (e.key === 'Escape') {
      return;
    }

    if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      setLayersOpen((o) => !o);
      return;
    }
    if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      toggleRulerMode();
      return;
    }
    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      void toggleFullscreen();
      return;
    }

    if (!map) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      map.zoomIn();
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      map.zoomOut();
    }
  };

  return (
    <div
      ref={radarWrapperRef}
      onKeyDown={handleRadarKeyDown}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[1200] flex flex-col bg-[#0B111C] overflow-y-auto'
          : 'flex flex-col w-full min-w-0 rounded-xl border border-slate-800 bg-[#0B111C] overflow-hidden'
      }
    >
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
        showLightningOverlay={showLightningOverlay}
        onToggleLightning={() => setShowLightningOverlay((v) => !v)}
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
        role="region"
        aria-label="Mapa radar meteorológico interactivo de Paraguay. Usá las flechas para desplazarte, + o - para zoom, L para capas, M para regla de distancia y F para pantalla completa."
        className={`relative w-full bg-[#06090F] transition-all ${
          isFullscreen ? 'flex-1 min-h-[380px]' : 'h-[380px] sm:h-[520px] lg:h-[580px]'
        } ${rulerMode ? 'cursor-crosshair' : ''} ${
          forecastHourOffset > 0 ? 'ring-2 ring-dashed ring-amber-400/70 border border-amber-500/30' : ''
        }`}
      >
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* Botones flotantes arriba-derecha: Panel de capas/opacidad, Regla km y Pantalla completa */}
        <div className="pointer-events-auto absolute top-2.5 right-2.5 z-[820] flex items-center gap-1">
          <button
            type="button"
            data-testid="layers-toggle-btn"
            aria-expanded={layersOpen}
            aria-label="Abrir panel de capas, opacidad y paleta"
            title="Capas y opacidad (atajo L)"
            onClick={() => setLayersOpen((o) => !o)}
            className={`flex min-h-[40px] min-w-[40px] sm:min-h-[38px] sm:min-w-0 sm:px-2.5 items-center justify-center gap-1 rounded-lg border text-xs font-medium backdrop-blur-md shadow transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              layersOpen || colorblindSafe
                ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-100'
                : 'border-slate-700 bg-[#070B12]/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Capas</span>
          </button>

          <button
            type="button"
            data-testid="ruler-toggle-btn"
            aria-pressed={rulerMode}
            aria-label={rulerMode ? 'Desactivar regla de distancia' : 'Activar regla de distancia en km'}
            title="Regla de distancia en km (atajo M)"
            onClick={toggleRulerMode}
            className={`flex min-h-[40px] min-w-[40px] sm:min-h-[38px] sm:min-w-0 sm:px-2.5 items-center justify-center gap-1 rounded-lg border text-xs font-medium backdrop-blur-md shadow transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              rulerMode
                ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-100'
                : 'border-slate-700 bg-[#070B12]/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Regla</span>
          </button>

          <button
            type="button"
            data-testid="fullscreen-toggle-btn"
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Ver mapa en pantalla completa'}
            title="Pantalla completa (atajo F)"
            onClick={() => void toggleFullscreen()}
            className="flex min-h-[40px] min-w-[40px] sm:min-h-[38px] sm:min-w-[38px] items-center justify-center rounded-lg border border-slate-700 bg-[#070B12]/90 text-slate-200 backdrop-blur-md shadow hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        <RadarLayersDrawer
          open={layersOpen}
          onClose={() => setLayersOpen(false)}
          opacities={opacities}
          onChangeOpacity={(layer, value) =>
            setOpacities((prev) => ({
              ...prev,
              [layer]: value,
            }))
          }
          onResetOpacities={() => setOpacities(DEFAULT_LAYER_OPACITIES)}
          showRadarOverlay={showRadarOverlay}
          onToggleRadar={() => setShowRadarOverlay((v) => !v)}
          showLightningOverlay={showLightningOverlay}
          onToggleLightning={() => setShowLightningOverlay((v) => !v)}
          showWindOverlay={showWindOverlay}
          onToggleWind={() => setShowWindOverlay((v) => !v)}
          colorblindSafe={colorblindSafe}
          onToggleColorblind={() => setColorblindSafe((v) => !v)}
          isModelOverlayActive={forecastHourOffset > 0 || metricFocus !== 'resumen'}
        />

        <RadarMapOverlay
          forecastHourOffset={forecastHourOffset}
          futureHourLabel={futureHourLabel}
          satelliteProduct={satelliteProduct}
          satTimestampLabel={satTimestampLabel}
          showRadarOverlay={showRadarOverlay}
          showLightningOverlay={showLightningOverlay}
          precipSource={precipSource}
          goesRadarActive={goesRadarActive}
          goesFrameTimeLabel={activeGoesFrame?.label ?? null}
          radarHasFrames={Boolean(effectiveRadarData && effectiveRadarData.frames.length > 0)}
          layerHealth={layerHealth}
          activeLayerTags={activeLayerTags}
          metricFocus={metricFocus}
          loadingPoint={loadingPoint}
          locationMsg={locationMsg}
          currentZoom={currentZoom}
          hideBottomLegend={isPopupOpen}
          colorblindSafe={colorblindSafe}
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
        precipSource={precipSource}
        onSelectPrecipSource={setPrecipSource}
        metricFocus={metricFocus}
        isPlaying={isPlaying}
        onToggleRadarPlay={() => setIsPlaying((p) => !p)}
        playbackSpeed={playbackSpeed}
        onCyclePlaybackSpeed={cyclePlaybackSpeed}
        onJumpToLatestFrame={() => {
          setIsPlaying(false);
          jumpToLatestFrame();
        }}
        isFuturePlaying={isFuturePlaying}
        onToggleFuturePlay={() => setIsFuturePlaying((p) => !p)}
        onForecastHourChange={onForecastHourChange}
        onPauseFutureAndSetHour={(h) => {
          setIsFuturePlaying(false);
          onForecastHourChange(h);
        }}
        goesFrameCount={goesFrames.length}
        goesFrameIndex={goesFrameIndex}
        radarData={effectiveRadarData}
        radarError={radarError}
        radarLoading={radarLoading}
        realEarthError={realEarthError}
        realEarthLoading={realEarthLoading}
        layerHealth={layerHealth}
        onRetryAllSources={handleRetryAllSources}
        frameIndex={frameIndex}
        frameTimeLabel={frameTimeLabel}
        latestFrameAge={latestFrameAge}
        onScrubRadarFrame={(idx) => {
          setIsPlaying(false);
          if (usingRainViewerTimeline) {
            setFrameIndex(idx);
          } else {
            setGoesFrameIndex(idx);
          }
        }}
        satelliteProduct={satelliteProduct}
        satTimestampLabel={satTimestampLabel}
        cursorReadout={cursorReadout}
        rulerMode={rulerMode}
        rulerPointsCount={rulerPoints.length}
        rulerTotalKm={rulerTotalKm}
        onClearRuler={() => setRulerPoints([])}
        regionalAriaSummary={regionalAriaSummary}
      />
    </div>
  );
};

export default ParaguayRadarMap;
