import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import L from 'leaflet';
import type { DepartmentWeather, RainViewerData } from '../../services/weatherTypes';
import {
  NEIGHBOR_LABELS,
  PARAGUAY_BORDER,
  REGIONAL_BORDERS,
  RIO_PARANA,
  RIO_PARAGUAY,
} from '../../data/paraguayGeo';
import { RadarLayerManager, type RadarLayerHealthSnapshot } from './RadarLayerManager';
import {
  buildPopupHtml,
  createDepartmentMarkersCache,
  type DepartmentMarkersCache,
} from './radarMarkers';
import { resolveOpenPopupUpdate } from './radarMarkerRegistry';
import {
  bearingCompass,
  calculatePolylineKm,
  PARAGUAY_MAX_BOUNDS,
  type LayerOpacities,
  type RulerPoint,
} from './radarTools';
import {
  TRANSPARENT_TILE,
  type PrecipitationSource,
  type SatelliteMetricFocus,
  type SatelliteProduct,
  type TimelineMode,
  type UnifiedTimelineFrame,
} from './radarTypes';

interface UseRadarLeafletParams {
  mapContainerRef: MutableRefObject<HTMLDivElement | null>;
  satelliteProduct: SatelliteProduct;
  metricFocus: SatelliteMetricFocus;
  precipSource: PrecipitationSource;
  satCacheBucket: number;
  forecastHourOffset: number;
  timelineMode: TimelineMode;
  showRadarOverlay: boolean;
  showLightningOverlay: boolean;
  goesFrames: UnifiedTimelineFrame[];
  hasNoaaErr: boolean;
  goesFrameIndex: number;
  latestGlmTime: string | null;
  radarData: RainViewerData | null;
  radarError: string | null;
  frameIndex: number;
  focusLat: number;
  focusLon: number;
  customPoint: DepartmentWeather | null;
  onInspectPointRef: MutableRefObject<(lat: number, lon: number) => void>;
  forecastHourOffsetRef: MutableRefObject<number>;
  initialCenter: [number, number];
  initialZoom: number;
  opacities: LayerOpacities;
  colorblindSafe: boolean;
  rulerModeRef: MutableRefObject<boolean>;
  rulerPoints: RulerPoint[];
  onAddRulerPointRef: MutableRefObject<(lat: number, lon: number) => void>;
  onMapViewportChangeRef: MutableRefObject<(lat: number, lon: number, zoom: number) => void>;
  onCursorProbeRef: MutableRefObject<(lat: number, lon: number, containerX: number, containerY: number) => void>;
}

export function useRadarLeaflet({
  mapContainerRef,
  satelliteProduct,
  metricFocus,
  precipSource,
  satCacheBucket,
  forecastHourOffset,
  timelineMode,
  showRadarOverlay,
  showLightningOverlay,
  goesFrames,
  hasNoaaErr,
  goesFrameIndex,
  latestGlmTime,
  radarData,
  radarError,
  frameIndex,
  focusLat,
  focusLon,
  customPoint,
  onInspectPointRef,
  forecastHourOffsetRef,
  initialCenter,
  initialZoom,
  opacities,
  colorblindSafe,
  rulerModeRef,
  rulerPoints,
  onAddRulerPointRef,
  onMapViewportChangeRef,
  onCursorProbeRef,
}: UseRadarLeafletParams) {
  const fieldCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const windCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerManagerRef = useRef<RadarLayerManager | null>(null);
  const baseLayersRef = useRef<L.LayerGroup | null>(null);
  const bordersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersCacheRef = useRef<DepartmentMarkersCache>(createDepartmentMarkersCache());
  const rulerLayerRef = useRef<L.LayerGroup | null>(null);
  const customMarkerRef = useRef<L.CircleMarker | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const popupRef = useRef<L.Popup | null>(null);
  const popupDeptIdRef = useRef<string | null>(null);
  const lastCustomPointIdRef = useRef<string | null>(null);
  const initialCenterRef = useRef(initialCenter);
  const initialZoomRef = useRef(initialZoom);
  const [isPopupOpen, setIsPopupOpen] = useState<boolean>(false);
  const [layerHealth, setLayerHealth] = useState<RadarLayerHealthSnapshot>({
    satellite: 'loading',
    goesRadar: 'idle',
    rainviewer: 'idle',
    lightning: 'idle',
  });

  const openSafePopup = useCallback(
    (dw: DepartmentWeather, hourOffset: number, shouldPan = true) => {
      const map = mapRef.current;
      const popup = popupRef.current;
      if (!map || !popup || !map.getContainer()) return;
      popupDeptIdRef.current = dw.department.id;
      popup.options.autoPan = shouldPan;
      popup
        .setLatLng([dw.department.lat, dw.department.lon])
        .setContent(buildPopupHtml(dw, hourOffset))
        .openOn(map);
    },
    []
  );

  const refreshOpenPopup = useCallback(
    (departments: readonly DepartmentWeather[], activeCustomPoint: DepartmentWeather | null, hourOffset: number) => {
      const popup = popupRef.current;
      if (!popup) return;
      const target = resolveOpenPopupUpdate(
        popup.isOpen(),
        popupDeptIdRef.current,
        departments,
        activeCustomPoint
      );
      if (target) {
        popup.setContent(buildPopupHtml(target, hourOffset));
      }
    },
    []
  );

  // Efecto aislado de inicialización del mapa base (no se recrea al cambiar +12h ni al animar)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const [[south, west], [north, east]] = PARAGUAY_MAX_BOUNDS;
    const map = L.map(mapContainerRef.current, {
      center: initialCenterRef.current,
      zoom: initialZoomRef.current,
      minZoom: 5,
      maxZoom: 14,
      maxBounds: L.latLngBounds([south, west], [north, east]),
      maxBoundsViscosity: 0.85,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const createPane = (name: string, z: string) => {
      const p = map.createPane(name);
      p.style.zIndex = z;
      p.style.pointerEvents = 'none';
      return p;
    };
    createPane('satIrPane', '250');
    const forecastPane = createPane('forecastIrPane', '260');
    createPane('radarMaskPane', '290');
    createPane('radarPane', '300');
    createPane('lightningPane', '310');
    const windPane = createPane('windPane', '320');
    createPane('refPane', '350');
    createPane('bordersPane', '360');
    createPane('rulerPane', '380');

    const attachCanvas = (pane: HTMLElement) => {
      const c = document.createElement('canvas');
      c.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;';
      pane.appendChild(c);
      return c;
    };
    fieldCanvasRef.current = attachCanvas(forecastPane);
    windCanvasRef.current = attachCanvas(windPane);

    baseLayersRef.current = L.layerGroup().addTo(map);
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 16,
        zIndex: 1,
        errorTileUrl: TRANSPARENT_TILE,
        crossOrigin: 'anonymous',
      }
    ).addTo(baseLayersRef.current);

    const bordersGroup = L.layerGroup().addTo(map);
    bordersLayerRef.current = bordersGroup;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {
        pane: 'refPane',
        maxZoom: 16,
        opacity: 0.96,
        errorTileUrl: TRANSPARENT_TILE,
        crossOrigin: 'anonymous',
      }
    ).addTo(bordersGroup);

    REGIONAL_BORDERS.forEach((line) => {
      L.polyline(line, { pane: 'bordersPane', color: '#020617', weight: 2.6, opacity: 0.55, interactive: false }).addTo(bordersGroup);
      L.polyline(line, { pane: 'bordersPane', color: '#94A3B8', weight: 1.2, dashArray: '5 4', opacity: 0.72, interactive: false }).addTo(bordersGroup);
    });
    L.polyline(RIO_PARAGUAY, { pane: 'bordersPane', color: '#38BDF8', weight: 1.2, opacity: 0.45, interactive: false }).addTo(bordersGroup);
    L.polyline(RIO_PARANA, { pane: 'bordersPane', color: '#38BDF8', weight: 1.2, opacity: 0.45, interactive: false }).addTo(bordersGroup);
    L.polygon(PARAGUAY_BORDER, { pane: 'bordersPane', color: '#020617', weight: 3.6, opacity: 0.65, fill: false, interactive: false }).addTo(bordersGroup);
    L.polygon(PARAGUAY_BORDER, { pane: 'bordersPane', color: '#E2E8F0', weight: 1.75, opacity: 0.88, fill: false, interactive: false }).addTo(bordersGroup);

    NEIGHBOR_LABELS.forEach((n) => {
      L.marker(n.pos, {
        pane: 'bordersPane',
        interactive: false,
        icon: L.divIcon({
          className: 'bg-transparent border-0',
          iconSize: [110, 18],
          iconAnchor: [55, 9],
          html: `<div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.2em;color:rgba(226,232,240,0.68);text-shadow:0 1px 4px rgba(2,6,23,0.95);text-align:center;pointer-events:none;">${n.name}</div>`,
        }),
      }).addTo(bordersGroup);
    });

    markersLayerRef.current = L.layerGroup().addTo(map);
    rulerLayerRef.current = L.layerGroup().addTo(map);
    popupRef.current = L.popup({ maxWidth: 280, autoPanPaddingTopLeft: [12, 12], autoPanPaddingBottomRight: [12, 16] });
    layerManagerRef.current = new RadarLayerManager(map, setLayerHealth);
    mapRef.current = map;
    map.on('popupopen', () => setIsPopupOpen(true));
    map.on('popupclose', () => {
      popupDeptIdRef.current = null;
      setIsPopupOpen(false);
    });
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (rulerModeRef.current) {
        onAddRulerPointRef.current(e.latlng.lat, e.latlng.lng);
      } else {
        onCursorProbeRef.current(e.latlng.lat, e.latlng.lng, e.containerPoint.x, e.containerPoint.y);
        onInspectPointRef.current(e.latlng.lat, e.latlng.lng);
      }
    });

    let probeRaf = 0;
    let latestMouse: { lat: number; lon: number; x: number; y: number } | null = null;
    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      latestMouse = {
        lat: e.latlng.lat,
        lon: e.latlng.lng,
        x: e.containerPoint.x,
        y: e.containerPoint.y,
      };
      if (probeRaf) return;
      probeRaf = window.requestAnimationFrame(() => {
        probeRaf = 0;
        if (latestMouse) {
          onCursorProbeRef.current(latestMouse.lat, latestMouse.lon, latestMouse.x, latestMouse.y);
        }
      });
    });

    const emitViewport = () => {
      const c = map.getCenter();
      onMapViewportChangeRef.current(c.lat, c.lng, map.getZoom());
    };
    map.on('moveend', emitViewport);
    map.on('zoomend', emitViewport);

    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(mapContainerRef.current);

    return () => {
      if (probeRaf) window.cancelAnimationFrame(probeRaf);
      observer.disconnect();
      layerManagerRef.current?.destroy();
      layerManagerRef.current = null;
      map.closePopup();
      map.remove();
      mapRef.current = null;
      baseLayersRef.current = null;
      bordersLayerRef.current = null;
      markersLayerRef.current = null;
      markersCacheRef.current = createDepartmentMarkersCache();
      rulerLayerRef.current = null;
      popupRef.current = null;
      popupDeptIdRef.current = null;
      fieldCanvasRef.current = null;
      windCanvasRef.current = null;
    };
  }, [mapContainerRef, onInspectPointRef, rulerModeRef, onAddRulerPointRef, onMapViewportChangeRef, onCursorProbeRef]);

  // Dibujo de regla de medición sobre rulerPane
  useEffect(() => {
    const group = rulerLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (rulerPoints.length === 0) return;

    const latLngs = rulerPoints.map((p) => [p.lat, p.lon] as [number, number]);
    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        pane: 'rulerPane',
        color: '#22D3EE',
        weight: 2.5,
        dashArray: '6 4',
        opacity: 0.95,
        interactive: false,
      }).addTo(group);
    }

    rulerPoints.forEach((pt, idx) => {
      const marker = L.circleMarker([pt.lat, pt.lon], {
        pane: 'rulerPane',
        radius: 5,
        color: '#070B12',
        weight: 2,
        fillColor: '#22D3EE',
        fillOpacity: 1,
        interactive: false,
      }).addTo(group);

      if (idx === rulerPoints.length - 1 && rulerPoints.length >= 2) {
        const totalKm = calculatePolylineKm(rulerPoints);
        const prev = rulerPoints[idx - 1];
        const compass = bearingCompass(prev.lat, prev.lon, pt.lat, pt.lon);
        marker.bindTooltip(`${totalKm.toFixed(1)} km · Rumbo ${compass}`, {
          permanent: true,
          direction: 'top',
          offset: [0, -8],
          className: 'bg-[#070B12] text-cyan-200 border border-cyan-400/60 font-mono text-[11px] font-semibold px-2 py-0.5 rounded shadow',
        });
      }
    });
  }, [rulerPoints]);

  const isLiveMode = timelineMode === 'en_vivo' && forecastHourOffset === 0;

  // Efecto independiente 1: pool precargado de Satélite GOES-19 (solo alterna opacidad; oculta en +12h sin destruir)
  useEffect(() => {
    layerManagerRef.current?.syncSatellitePool({
      product: satelliteProduct,
      frames: goesFrames,
      activeIndex: goesFrameIndex,
      cacheBucket: satCacheBucket,
      visible: isLiveMode,
      opacity: opacities.satellite,
      colorblindSafe,
    });
  }, [satelliteProduct, goesFrames, goesFrameIndex, satCacheBucket, isLiveMode, opacities.satellite, colorblindSafe]);

  // Efecto independiente 2: pool precargado de precipitación satelital GOES-19 NOAA-ERR + Banda 13
  const showGoesRadar =
    isLiveMode &&
    showRadarOverlay &&
    metricFocus === 'resumen' &&
    precipSource === 'goes19' &&
    hasNoaaErr &&
    goesFrames.length > 0;

  useEffect(() => {
    layerManagerRef.current?.syncGoesRadarPool({
      frames: goesFrames,
      activeIndex: goesFrameIndex,
      visible: showGoesRadar,
      opacity: opacities.precip,
      colorblindSafe,
    });
  }, [goesFrames, goesFrameIndex, showGoesRadar, opacities.precip, colorblindSafe]);

  // Efecto independiente 3: pool precargado de RainViewer Doppler (esquema 2 Universal Blue + máscara cobertura)
  const showRainViewer =
    isLiveMode &&
    showRadarOverlay &&
    metricFocus === 'resumen' &&
    (precipSource === 'rainviewer' || (!hasNoaaErr && goesFrames.length === 0));

  useEffect(() => {
    layerManagerRef.current?.syncRainViewerPool({
      radarData,
      activeIndex: frameIndex,
      visible: showRainViewer,
      focusLat,
      focusLon,
      fetchError: radarError,
      opacity: opacities.precip * 0.84,
    });
  }, [radarData, frameIndex, showRainViewer, focusLat, focusLon, radarError, opacities.precip]);

  // Efecto independiente 4: pool precargado de Rayos GLM (GOES-19 RealEarth)
  const showGlmLightning = isLiveMode && showLightningOverlay;

  useEffect(() => {
    layerManagerRef.current?.syncGlmLightningPool({
      frames: goesFrames,
      activeIndex: goesFrameIndex,
      latestGlmTime,
      cacheBucket: satCacheBucket,
      visible: showGlmLightning,
      opacity: opacities.lightning,
    });
  }, [goesFrames, goesFrameIndex, latestGlmTime, satCacheBucket, showGlmLightning, opacities.lightning]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (customMarkerRef.current) {
      map.removeLayer(customMarkerRef.current);
      customMarkerRef.current = null;
    }
    if (customPoint) {
      const marker = L.circleMarker([customPoint.department.lat, customPoint.department.lon], {
        radius: 8,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#06B6D4',
        fillOpacity: 1,
      }).addTo(map);
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        openSafePopup(customPoint, forecastHourOffsetRef.current, true);
      });
      customMarkerRef.current = marker;
      const isNewPoint = lastCustomPointIdRef.current !== customPoint.department.id;
      lastCustomPointIdRef.current = customPoint.department.id;
      if (isNewPoint || popupRef.current?.isOpen()) openSafePopup(customPoint, forecastHourOffset, isNewPoint);
    } else if (lastCustomPointIdRef.current !== null) {
      lastCustomPointIdRef.current = null;
      if (popupRef.current?.isOpen()) map.closePopup(popupRef.current);
    }
  }, [customPoint, forecastHourOffset, openSafePopup, forecastHourOffsetRef]);

  const retryLayers = useCallback((target: 'all' | 'satellite' | 'goesRadar' | 'rainviewer' | 'lightning' = 'all') => {
    layerManagerRef.current?.retry(target);
  }, []);

  const goesRadarReady = layerHealth.goesRadar !== 'error';

  return {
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
  };
}
