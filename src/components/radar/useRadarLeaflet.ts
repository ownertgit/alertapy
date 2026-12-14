import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import L from 'leaflet';
import type { DepartmentWeather, RainViewerData } from '../../services/weatherService';
import {
  NEIGHBOR_LABELS,
  PARAGUAY_BORDER,
  REGIONAL_BORDERS,
  RIO_PARANA,
  RIO_PARAGUAY,
} from '../../data/paraguayGeo';
import { createGoesRadarGridLayer } from './goesRadarGridLayer';
import type { GoesRadarFrame } from './goesRadarMath';
import { buildPopupHtml } from './radarMarkers';
import {
  TRANSPARENT_TILE,
  type SatelliteMetricFocus,
  type SatelliteProduct,
  type TimelineMode,
} from './radarTypes';

interface UseRadarLeafletParams {
  mapContainerRef: MutableRefObject<HTMLDivElement | null>;
  satelliteProduct: SatelliteProduct;
  metricFocus: SatelliteMetricFocus;
  satLayerTime: string | null;
  satCacheBucket: number;
  forecastHourOffset: number;
  timelineMode: TimelineMode;
  showRadarOverlay: boolean;
  goesFrames: GoesRadarFrame[];
  goesFrameIndex: number;
  radarData: RainViewerData | null;
  frameIndex: number;
  customPoint: DepartmentWeather | null;
  onInspectPointRef: MutableRefObject<(lat: number, lon: number) => void>;
  forecastHourOffsetRef: MutableRefObject<number>;
}

export function useRadarLeaflet({
  mapContainerRef,
  satelliteProduct,
  metricFocus,
  satLayerTime,
  satCacheBucket,
  forecastHourOffset,
  timelineMode,
  showRadarOverlay,
  goesFrames,
  goesFrameIndex,
  radarData,
  frameIndex,
  customPoint,
  onInspectPointRef,
  forecastHourOffsetRef,
}: UseRadarLeafletParams) {
  const fieldCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const windCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayersRef = useRef<L.LayerGroup | null>(null);
  const satelliteLayerRef = useRef<L.LayerGroup | null>(null);
  const bordersLayerRef = useRef<L.LayerGroup | null>(null);
  const goesRadarLayerRef = useRef<L.GridLayer | null>(null);
  const pendingGoesRadarLayerRef = useRef<L.GridLayer | null>(null);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const pendingRadarLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const customMarkerRef = useRef<L.CircleMarker | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const popupRef = useRef<L.Popup | null>(null);
  const lastCustomPointIdRef = useRef<string | null>(null);
  const [isPopupOpen, setIsPopupOpen] = useState<boolean>(false);
  const [goesRadarReady, setGoesRadarReady] = useState<boolean>(true);

  const openSafePopup = useCallback(
    (dw: DepartmentWeather, hourOffset: number, shouldPan = true) => {
      const map = mapRef.current;
      const popup = popupRef.current;
      if (!map || !popup || !map.getContainer()) return;
      popup.options.autoPan = shouldPan;
      popup
        .setLatLng([dw.department.lat, dw.department.lon])
        .setContent(buildPopupHtml(dw, hourOffset))
        .openOn(map);
    },
    []
  );

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [-23.5, -57.7],
      zoom: 6,
      minZoom: 5,
      maxZoom: 14,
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
    createPane('radarPane', '300');
    const windPane = createPane('windPane', '320');
    createPane('refPane', '350');
    createPane('bordersPane', '360');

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
      }
    ).addTo(baseLayersRef.current);

    satelliteLayerRef.current = L.layerGroup().addTo(map);
    const bordersGroup = L.layerGroup().addTo(map);
    bordersLayerRef.current = bordersGroup;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {
        pane: 'refPane',
        maxZoom: 16,
        opacity: 0.96,
        errorTileUrl: TRANSPARENT_TILE,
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
    popupRef.current = L.popup({ maxWidth: 280, autoPanPaddingTopLeft: [12, 12], autoPanPaddingBottomRight: [12, 16] });
    mapRef.current = map;
    map.on('popupopen', () => setIsPopupOpen(true));
    map.on('popupclose', () => setIsPopupOpen(false));
    map.on('click', (e: L.LeafletMouseEvent) => onInspectPointRef.current(e.latlng.lat, e.latlng.lng));

    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(mapContainerRef.current);

    return () => {
      observer.disconnect();
      map.closePopup();
      map.remove();
      mapRef.current = null;
      baseLayersRef.current = null;
      satelliteLayerRef.current = null;
      bordersLayerRef.current = null;
      goesRadarLayerRef.current = null;
      pendingGoesRadarLayerRef.current = null;
      radarLayerRef.current = null;
      pendingRadarLayerRef.current = null;
      markersLayerRef.current = null;
      popupRef.current = null;
      fieldCanvasRef.current = null;
      windCanvasRef.current = null;
    };
  }, [mapContainerRef, onInspectPointRef]);

  const isLiveSatellite = forecastHourOffset === 0;

  useEffect(() => {
    const map = mapRef.current;
    const satGroup = satelliteLayerRef.current;
    if (!map || !satGroup) return;
    satGroup.clearLayers();

    const satPane = map.getPane('satIrPane');
    if (satPane) satPane.style.mixBlendMode = satelliteProduct === 'geocolor' ? 'normal' : 'screen';

    if (isLiveSatellite) {
      const timeQuery = satLayerTime
        ? `time=${encodeURIComponent(satLayerTime)}`
        : `v=${satCacheBucket}`;
      const satUrl =
        satelliteProduct === 'infrared'
          ? `https://realearth.ssec.wisc.edu/tiles/G19-ABI-FD-BAND13/{z}/{x}/{y}.png?${timeQuery}`
          : satelliteProduct === 'infrared_color'
          ? `https://realearth.ssec.wisc.edu/tiles/G19-ABI-FD-BAND13-GRAD/{z}/{x}/{y}.png?${timeQuery}`
          : `https://realearth.ssec.wisc.edu/tiles/G19-ABI-FD-geo-color/{z}/{x}/{y}.png?${timeQuery}`;

      const satLayer = L.tileLayer(satUrl, {
        pane: 'satIrPane',
        maxNativeZoom: 7,
        maxZoom: 14,
        opacity: satelliteProduct === 'geocolor' ? 0.9 : 1,
        errorTileUrl: TRANSPARENT_TILE,
      }).addTo(satGroup);

      const container = satLayer.getContainer();
      if (container) {
        container.style.filter =
          satelliteProduct === 'infrared'
            ? 'brightness(1.16) contrast(2.35)'
            : satelliteProduct === 'infrared_color'
            ? 'brightness(0.78) contrast(2.15)'
            : 'none';
      }
    }
  }, [satelliteProduct, isLiveSatellite, satLayerTime, satCacheBucket]);

  // Mampara de Radar Real GOES-19 (NOAA-ERR + Banda 13 píxel a píxel)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const clearPendingGoes = () => {
      if (pendingGoesRadarLayerRef.current) {
        map.removeLayer(pendingGoesRadarLayerRef.current);
        pendingGoesRadarLayerRef.current = null;
      }
    };

    const shouldShowGoesRadar =
      timelineMode === 'en_vivo' &&
      forecastHourOffset === 0 &&
      showRadarOverlay &&
      metricFocus === 'resumen' &&
      goesFrames.length > 0;

    if (!shouldShowGoesRadar) {
      clearPendingGoes();
      if (goesRadarLayerRef.current) {
        map.removeLayer(goesRadarLayerRef.current);
        goesRadarLayerRef.current = null;
      }
      return;
    }

    const activeFrame = goesFrames[goesFrameIndex] ?? goesFrames[goesFrames.length - 1];
    if (!activeFrame) return;

    const handleGoesStatus = (hasData: boolean) => {
      setGoesRadarReady(hasData);
    };

    if (!goesRadarLayerRef.current) {
      goesRadarLayerRef.current = createGoesRadarGridLayer({
        pane: 'radarPane',
        opacity: 0.86,
        errTime: activeFrame.errTime,
        band13Time: activeFrame.band13Time,
        onStatus: handleGoesStatus,
      }).addTo(map);
      return;
    }

    clearPendingGoes();
    let cancelled = false;
    const nextLayer = createGoesRadarGridLayer({
      pane: 'radarPane',
      opacity: 0,
      errTime: activeFrame.errTime,
      band13Time: activeFrame.band13Time,
      onStatus: handleGoesStatus,
    });
    pendingGoesRadarLayerRef.current = nextLayer;

    const commitSwap = () => {
      if (cancelled || pendingGoesRadarLayerRef.current !== nextLayer) return;
      nextLayer.setOpacity(0.86);
      if (goesRadarLayerRef.current && goesRadarLayerRef.current !== nextLayer) {
        map.removeLayer(goesRadarLayerRef.current);
      }
      goesRadarLayerRef.current = nextLayer;
      pendingGoesRadarLayerRef.current = null;
    };

    nextLayer.once('load', commitSwap);
    const fallbackTimer = window.setTimeout(commitSwap, 1300);
    nextLayer.addTo(map);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      nextLayer.off('load', commitSwap);
      if (pendingGoesRadarLayerRef.current === nextLayer) {
        map.removeLayer(nextLayer);
        pendingGoesRadarLayerRef.current = null;
      }
    };
  }, [
    goesFrames,
    goesFrameIndex,
    showRadarOverlay,
    timelineMode,
    forecastHourOffset,
    metricFocus,
  ]);

  // Fallback Doppler RainViewer solo si la mampara GOES-19 no tiene frames disponibles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const clearPending = () => {
      if (pendingRadarLayerRef.current) {
        map.removeLayer(pendingRadarLayerRef.current);
        pendingRadarLayerRef.current = null;
      }
    };

    const usingGoesScreen = goesFrames.length > 0 && goesRadarReady;
    const shouldShow =
      !usingGoesScreen &&
      timelineMode === 'en_vivo' &&
      forecastHourOffset === 0 &&
      showRadarOverlay &&
      radarData &&
      radarData.frames.length > 0;

    if (!shouldShow) {
      clearPending();
      if (radarLayerRef.current) {
        map.removeLayer(radarLayerRef.current);
        radarLayerRef.current = null;
      }
      return;
    }

    const frame = radarData.frames[frameIndex] ?? radarData.frames[radarData.frames.length - 1];
    if (!frame) return;

    const url = `${radarData.host}${frame.path}/256/{z}/{x}/{y}/6/1_1.png`;
    if (!radarLayerRef.current) {
      radarLayerRef.current = L.tileLayer(url, {
        pane: 'radarPane',
        opacity: 0.68,
        maxNativeZoom: 7,
        maxZoom: 14,
        errorTileUrl: TRANSPARENT_TILE,
      }).addTo(map);
      return;
    }

    clearPending();
    let cancelled = false;
    const nextLayer = L.tileLayer(url, {
      pane: 'radarPane',
      opacity: 0,
      maxNativeZoom: 7,
      maxZoom: 14,
      errorTileUrl: TRANSPARENT_TILE,
    });
    pendingRadarLayerRef.current = nextLayer;

    const commitSwap = () => {
      if (cancelled || pendingRadarLayerRef.current !== nextLayer) return;
      nextLayer.setOpacity(0.68);
      if (radarLayerRef.current && radarLayerRef.current !== nextLayer) {
        map.removeLayer(radarLayerRef.current);
      }
      radarLayerRef.current = nextLayer;
      pendingRadarLayerRef.current = null;
    };

    nextLayer.once('load', commitSwap);
    const fallbackTimer = window.setTimeout(commitSwap, 850);
    nextLayer.addTo(map);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      nextLayer.off('load', commitSwap);
      if (pendingRadarLayerRef.current === nextLayer) {
        map.removeLayer(nextLayer);
        pendingRadarLayerRef.current = null;
      }
    };
  }, [
    goesFrames.length,
    goesRadarReady,
    radarData,
    frameIndex,
    showRadarOverlay,
    timelineMode,
    forecastHourOffset,
  ]);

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

  return {
    mapRef,
    fieldCanvasRef,
    windCanvasRef,
    markersLayerRef,
    userMarkerRef,
    isPopupOpen,
    openSafePopup,
    goesRadarReady,
  };
}
