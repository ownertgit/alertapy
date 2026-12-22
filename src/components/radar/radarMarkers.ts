import L from 'leaflet';
import { windFlowToCompass, type DepartmentWeather } from '../../services/weatherService';
import { PARAGUAY_TZ_LABEL } from '../../lib/paraguayTime';
import { SEVERITY_HEX_COLORS, SEVERITY_RANK, SEVERITY_TEXT } from '../../lib/severity';
import type { RectBox, SatelliteMetricFocus } from './radarTypes';
import {
  syncDepartmentMarkerRegistry,
  type MarkerLike,
  type MarkerRegistry,
} from './radarMarkerRegistry';

interface LeafletMarkerEntry extends MarkerLike {
  marker: L.Marker;
  onActivate?: () => void;
  tooltipText?: string | null;
}

export interface DepartmentMarkersCache {
  coreMarkers: MarkerRegistry<LeafletMarkerEntry>;
  labelMarkers: MarkerRegistry<LeafletMarkerEntry>;
  stormCircles: Map<string, { circle: L.Circle; color: string }>;
}

export function createDepartmentMarkersCache(): DepartmentMarkersCache {
  return {
    coreMarkers: new Map(),
    labelMarkers: new Map(),
    stormCircles: new Map(),
  };
}

const REGIONAL_HUBS = new Set([
  'asuncion',
  'limpio',
  'boqueron',
  'alto_paraguay',
  'concepcion',
  'amambay',
  'alto_parana',
  'itapua',
  'neembucu',
  'caaguazu',
]);

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function boxesIntersect(a: RectBox, b: RectBox): boolean {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

export function buildPopupHtml(dw: DepartmentWeather, hourOffset: number): string {
  const timeTag =
    hourOffset > 0 && dw.hourly[hourOffset]
      ? `Estimación modelo Open-Meteo +${hourOffset}h (${dw.hourly[hourOffset].time} ${PARAGUAY_TZ_LABEL})`
      : 'Telemetría local Open-Meteo · Condición actual';

  const flowCompass = windFlowToCompass(dw.windDirection);
  const trendSign = (dw.pressureTrend3h ?? 0) > 0 ? '+' : '';
  const trendStr = dw.pressureTrend3h !== null ? ` (${trendSign}${dw.pressureTrend3h.toFixed(1)})` : '';
  const tempStr = dw.temperature !== null ? `${dw.temperature.toFixed(1)}°` : 'Sin datos';
  const stStr = dw.apparentTemperature !== null ? `ST ${dw.apparentTemperature.toFixed(1)}°` : 'ST no disp.';
  const windStr = dw.windSpeed !== null ? `${Math.round(dw.windSpeed)} km/h → ${flowCompass}` : 'Sin datos';
  const gustsStr = dw.windGusts !== null ? `Ráf ${Math.round(dw.windGusts)}` : 'Ráf S/D';
  const uvStr = dw.uvIndex !== null ? `UV ${dw.uvIndex.toFixed(1)} (${escapeHtml(dw.uvRiskLabel)})` : 'UV Sin datos';
  const humStr = dw.relativeHumidity !== null ? `${Math.round(dw.relativeHumidity)}%` : 'Hum S/D';
  const aqiStr =
    dw.airQualityAvailable && dw.usAqi !== null
      ? `AQI ${Math.round(dw.usAqi)} (${escapeHtml(dw.airQualityLabel)})`
      : 'Calidad Aire No disp.';
  const pm25Str = dw.pm25 !== null ? ` · ${dw.pm25.toFixed(0)}µg` : '';
  const rainStr = dw.precipitation !== null ? `${dw.precipitation.toFixed(1)} mm/h` : 'Sin datos';
  const visStr = dw.visibilityKm !== null ? `${dw.visibilityKm.toFixed(1)} km` : 'Sin datos';
  const pressStr = dw.pressureMsl !== null ? `${Math.round(dw.pressureMsl)} hPa` : 'Sin datos';
  const elecScore = dw.electrocutionRiskScore ?? 0;

  return `
    <div style="min-width:min(240px,72vw);max-width:280px;font-family:'DM Sans',sans-serif;">
      <div style="font-weight:700;font-size:13px;color:#F8FAFC;margin-bottom:2px;">${escapeHtml(dw.department.name)}</div>
      <div style="font-size:11px;color:#38BDF8;margin-bottom:4px;">${escapeHtml(timeTag)}</div>
      <div style="font-size:11px;color:#CBD5E1;line-height:1.45;margin-bottom:8px;padding:6px 8px;border-radius:6px;background:rgba(15,23,42,0.85);border:1px solid rgba(51,65,85,0.7);">${escapeHtml(dw.departmentDescription)}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:11px;font-family:'JetBrains Mono',monospace;">
        <div><span style="color:#94A3B8;">Temp / Sens. T.</span><br/><strong style="color:#F8FAFC;">${tempStr} (${stStr})</strong></div>
        <div><span style="color:#94A3B8;">Viento (sopla a)</span><br/><strong style="color:#38BDF8;">${windStr} (${gustsStr})</strong></div>
        <div><span style="color:#94A3B8;">Índice UV / Hum.</span><br/><strong style="color:${(dw.uvIndex ?? 0) >= 8 ? '#FB923C' : '#F8FAFC'};">${uvStr} · ${humStr}</strong></div>
        <div><span style="color:#94A3B8;">Aire / PM2.5</span><br/><strong style="color:${(dw.usAqi ?? 0) >= 101 ? '#FB923C' : '#4ADE80'};">${aqiStr}${pm25Str}</strong></div>
        <div><span style="color:#94A3B8;">Lluvia / Visib.</span><br/><strong style="color:#F8FAFC;">${rainStr} · ${visStr}</strong></div>
        <div><span style="color:#94A3B8;">Presión / 3h</span><br/><strong style="color:#38BDF8;">${pressStr}${trendStr}</strong></div>
        <div style="grid-column:span 2;"><span style="color:#94A3B8;">Riesgo estimado electrocución</span>: <strong style="color:${elecScore >= 50 ? '#F87171' : '#4ADE80'};">${escapeHtml(dw.electrocutionRiskLabel)} (${dw.electrocutionRiskScore !== null ? dw.electrocutionRiskScore + '/100' : 'S/D'})</strong></div>
      </div>
    </div>
  `;
}

export interface RenderMarkersParams {
  map: L.Map;
  group: L.LayerGroup;
  departments: DepartmentWeather[];
  selectedDeptId: string;
  customPoint: DepartmentWeather | null;
  metricFocus: SatelliteMetricFocus;
  primaryStormCenters: DepartmentWeather[];
  windThreshold: number;
  hourOffset: number;
  onSelectDept: (id: string) => void;
  openPopup: (dw: DepartmentWeather, hourOffset: number, shouldPan: boolean) => void;
  cache?: DepartmentMarkersCache;
}

export function renderDepartmentMarkers({
  map,
  group,
  departments,
  selectedDeptId,
  customPoint,
  metricFocus,
  primaryStormCenters,
  windThreshold,
  hourOffset,
  onSelectDept,
  openPopup,
  cache,
}: RenderMarkersParams): void {
  if (!cache) {
    group.clearLayers();
  }
  const zoom = map.getZoom();
  const container = map.getContainer();
  const mapW = container.clientWidth || 800;
  const mapH = container.clientHeight || 520;

  const reservedBoxes: RectBox[] = [
    { left: 0, top: Math.max(0, mapH - 96), right: 345, bottom: mapH },
    { left: Math.max(0, mapW - 60), top: Math.max(0, mapH - 90), right: mapW, bottom: mapH },
  ];

  const activeCircleIds = new Set<string>();
  if (metricFocus === 'ciclones_tornados' || metricFocus === 'resumen') {
    primaryStormCenters.forEach((center) => {
      const id = center.department.id;
      activeCircleIds.add(id);
      const isExtreme =
        (center.cycloneRiskScore ?? 0) >= 75 || center.tornadoPotentialLabel === 'Extremo';
      const ringColor = isExtreme ? '#EF4444' : '#FACC15';

      if (cache) {
        const existing = cache.stormCircles.get(id);
        if (existing) {
          if (existing.color !== ringColor) {
            existing.circle.setStyle({ color: ringColor, fillColor: ringColor });
            existing.color = ringColor;
          }
          existing.circle.setLatLng([center.department.lat, center.department.lon]);
        } else {
          const circle = L.circle([center.department.lat, center.department.lon], {
            radius: 95000,
            color: ringColor,
            weight: 1.5,
            dashArray: '6 5',
            opacity: 0.72,
            fillColor: ringColor,
            fillOpacity: 0.05,
            interactive: false,
          }).addTo(group);
          cache.stormCircles.set(id, { circle, color: ringColor });
        }
      } else {
        L.circle([center.department.lat, center.department.lon], {
          radius: 95000,
          color: ringColor,
          weight: 1.5,
          dashArray: '6 5',
          opacity: 0.72,
          fillColor: ringColor,
          fillOpacity: 0.05,
          interactive: false,
        }).addTo(group);
      }
    });
  }
  if (cache) {
    for (const [id, entry] of cache.stormCircles.entries()) {
      if (!activeCircleIds.has(id)) {
        group.removeLayer(entry.circle);
        cache.stormCircles.delete(id);
      }
    }
  }

  const stormCenterIds = new Set(primaryStormCenters.map((c) => c.department.id));

  const prioritized = [...departments].sort((a, b) => {
    const aSelected = a.department.id === selectedDeptId && !customPoint ? 1 : 0;
    const bSelected = b.department.id === selectedDeptId && !customPoint ? 1 : 0;
    if (bSelected !== aSelected) return bSelected - aSelected;

    const aStorm = stormCenterIds.has(a.department.id) ? 1 : 0;
    const bStorm = stormCenterIds.has(b.department.id) ? 1 : 0;
    if (bStorm !== aStorm) return bStorm - aStorm;

    const sevDiff = SEVERITY_RANK[b.overallSeverity] - SEVERITY_RANK[a.overallSeverity];
    if (sevDiff !== 0) return sevDiff;

    const aHub = REGIONAL_HUBS.has(a.department.id) ? 1 : 0;
    const bHub = REGIONAL_HUBS.has(b.department.id) ? 1 : 0;
    if (bHub !== aHub) return bHub - aHub;

    return a.department.name.localeCompare(b.department.name);
  });

  const placedBoxes: RectBox[] = [...reservedBoxes];
  const nextCoreItems: Array<{
    id: string;
    html: string;
    lat: number;
    lon: number;
    ariaLabel: string;
    tooltipText: string | null;
    onActivate: () => void;
  }> = [];
  const nextLabelItems: Array<{
    id: string;
    html: string;
    lat: number;
    lon: number;
    estWidth: number;
    estHeight: number;
    anchorX: number;
    anchorY: number;
    onActivate: () => void;
  }> = [];

  prioritized.forEach((dw) => {
    const { department } = dw;
    const isSelected = department.id === selectedDeptId && !customPoint;
    const isStormCenter = stormCenterIds.has(department.id);
    const color = SEVERITY_HEX_COLORS[dw.overallSeverity];
    const pt = map.latLngToContainerPoint([department.lat, department.lon]);

    const flowCompass = windFlowToCompass(dw.windDirection);
    const flowDeg = dw.windDirection !== null ? (dw.windDirection + 180) % 360 : 0;

    const tempStr = dw.temperature !== null ? `${Math.round(dw.temperature)}°` : 'S/D';
    const windStr = dw.windSpeed !== null ? `${Math.round(dw.windSpeed)} km/h ${flowCompass}` : 'Viento S/D';
    let metricText = `${tempStr} · ${windStr}`;

    if (metricFocus === 'calor_uv') {
      const stStr = dw.apparentTemperature !== null ? `ST ${Math.round(dw.apparentTemperature)}°` : 'ST S/D';
      const uvStr = dw.uvIndex !== null ? `UV ${dw.uvIndex.toFixed(0)}` : 'UV S/D';
      metricText = `${stStr} · ${uvStr}`;
    } else if (metricFocus === 'aire_humo') {
      const aqiStr = dw.airQualityAvailable && dw.usAqi !== null ? `AQI ${Math.round(dw.usAqi)}` : 'AQI S/D';
      const pmStr = dw.pm25 !== null ? ` · ${dw.pm25.toFixed(0)} µg` : '';
      metricText = `${aqiStr}${pmStr}`;
    } else if (metricFocus === 'ciclones_tornados') {
      const pStr = dw.pressureMsl !== null ? `${Math.round(dw.pressureMsl)} hPa` : 'S/D';
      const gStr = dw.windGusts !== null ? `${Math.round(dw.windGusts)} km/h ${flowCompass}` : 'Ráf S/D';
      metricText = `${pStr} · ${gStr}`;
    } else if (metricFocus === 'electrocucion') {
      metricText = `${dw.electrocutionRiskLabel} (${dw.electrocutionRiskScore !== null ? dw.electrocutionRiskScore : 'S/D'})`;
    } else if (metricFocus === 'raudales') {
      metricText = dw.precipitation !== null ? `${dw.precipitation.toFixed(1)} mm/h` : 'S/D';
    } else if ((dw.precipitation ?? 0) >= 0.4) {
      metricText = `${tempStr} · ${windStr} · ${dw.precipitation!.toFixed(1)} mm`;
    }

    const isRef = Boolean(department.isReferencePoint);
    const shortName =
      department.name === 'Presidente Hayes' && zoom <= 7
        ? 'V. Hayes'
        : isRef
        ? `Ref. ${department.name}`
        : department.name;
    const pressText = dw.pressureMsl !== null ? `${Math.round(dw.pressureMsl)} hPa` : 'S/D';
    const labelText = isStormCenter ? `B · ${shortName} (${pressText})` : `${shortName} · ${metricText}`;

    const estWidth = Math.min(220, Math.max(84, labelText.length * 6.7 + 22));
    const estHeight = 24;
    const margin = 6;

    const rightCand = { anchorX: -10, anchorY: estHeight / 2, left: pt.x + 10, top: pt.y - estHeight / 2 };
    const leftCand = { anchorX: estWidth + 10, anchorY: estHeight / 2, left: pt.x - estWidth - 10, top: pt.y - estHeight / 2 };
    const topCand = { anchorX: estWidth / 2, anchorY: estHeight + 10, left: pt.x - estWidth / 2, top: pt.y - estHeight - 10 };
    const bottomCand = { anchorX: estWidth / 2, anchorY: -10, left: pt.x - estWidth / 2, top: pt.y + 10 };

    const candidates =
      department.id === 'asuncion'
        ? [leftCand, bottomCand, topCand, rightCand]
        : isRef
        ? [rightCand, topCand, bottomCand, leftCand]
        : [rightCand, leftCand, topCand, bottomCand];

    let chosenCandidate: (typeof candidates)[number] | null = null;
    const insideViewport = pt.x >= 10 && pt.x <= mapW - 10 && pt.y >= 10 && pt.y <= mapH - 10;

    if (insideViewport) {
      for (const cand of candidates) {
        const box: RectBox = {
          left: cand.left - margin,
          top: cand.top - margin,
          right: cand.left + estWidth + margin,
          bottom: cand.top + estHeight + margin,
        };
        if (box.left < 6 || box.right > mapW - 6 || box.top < 6 || box.bottom > mapH - 6) continue;
        if (!placedBoxes.some((placed) => boxesIntersect(box, placed))) {
          chosenCandidate = cand;
          placedBoxes.push(box);
          break;
        }
      }
    }

    const showBadge = Boolean(chosenCandidate);
    const dotSize = isSelected || isStormCenter ? 11 : isRef ? 10 : showBadge ? 9 : 7;
    const borderStyle = isSelected
      ? '2px solid #FFFFFF'
      : isRef
      ? '2px solid #22D3EE'
      : '1.5px solid rgba(15,23,42,0.95)';

    const arrowColor =
      (dw.windGusts ?? 0) >= windThreshold
        ? '#F87171'
        : (dw.windSpeed ?? 0) >= 25
        ? '#FACC15'
        : '#38BDF8';

    const ariaLabel = `${department.name}: severidad ${SEVERITY_TEXT[dw.overallSeverity]}, ${metricText}`;
    const coreHtml = `<button type="button" aria-label="${escapeHtml(ariaLabel)}" class="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-full" style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;cursor:pointer;background:transparent;border:0;padding:0;">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style="position:absolute;inset:0;transform:rotate(${flowDeg}deg);filter:drop-shadow(0 1px 2px rgba(2,6,23,0.95));pointer-events:none;">
            <path d="M14 1.5 L17.6 8.5 L14.9 7.3 L14.9 14 L13.1 14 L13.1 7.3 L10.4 8.5 Z" fill="${arrowColor}" stroke="#020617" stroke-width="0.7" />
          </svg>
          <span style="position:relative;width:${dotSize}px;height:${dotSize}px;border-radius:${isRef ? '2.5px' : '9999px'};transform:${isRef ? 'rotate(45deg)' : 'none'};background:${color};border:${borderStyle};box-shadow:0 1px 4px rgba(0,0,0,0.9);"></span>
        </button>`;
    const tooltipText = !showBadge ? `${department.name} · ${metricText}` : null;
    const activateMarker = () => {
      onSelectDept(department.id);
      openPopup(dw, hourOffset, true);
    };

    nextCoreItems.push({
      id: department.id,
      html: coreHtml,
      lat: department.lat,
      lon: department.lon,
      ariaLabel,
      tooltipText,
      onActivate: activateMarker,
    });

    if (chosenCandidate) {
      const badgeBg =
        dw.overallSeverity === 'extremo'
          ? 'rgba(127, 29, 29, 0.94)'
          : dw.overallSeverity === 'peligro'
          ? 'rgba(146, 64, 14, 0.94)'
          : isSelected
          ? 'rgba(14, 116, 144, 0.94)'
          : 'rgba(15, 23, 42, 0.88)';

      const textColor =
        dw.overallSeverity === 'sin_datos'
          ? '#94A3B8'
          : dw.overallSeverity === 'extremo'
          ? '#FECACA'
          : dw.overallSeverity === 'peligro' || dw.overallSeverity === 'precaucion'
          ? '#FDE047'
          : '#4ADE80';

      const pressBadgeStr = dw.pressureMsl !== null ? `${Math.round(dw.pressureMsl)} hPa` : 'S/D';
      const displayInner = isStormCenter
        ? `<span style="font-family:JetBrains Mono,monospace;font-size:10px;font-weight:800;color:#DC2626;background:#FFFFFF;border-radius:3px;padding:0 4px;">B</span>
           <span style="font-family:'DM Sans',sans-serif;font-size:11px;font-weight:700;color:#F8FAFC;">${escapeHtml(shortName)}</span>
           <span style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;color:${textColor};">${pressBadgeStr}</span>`
        : `<span style="font-family:'DM Sans',sans-serif;font-size:11px;font-weight:600;color:#F8FAFC;">${escapeHtml(shortName)}</span>
           <span style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;color:${textColor};">${escapeHtml(metricText)}</span>`;

      const labelHtml = `<div style="display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:6px;background:${badgeBg};border:1px solid ${isSelected ? '#38BDF8' : isStormCenter ? '#F87171' : 'rgba(148,163,184,0.32)'};box-shadow:0 2px 8px rgba(0,0,0,0.48);white-space:nowrap;cursor:pointer;">
            ${displayInner}
          </div>`;

      nextLabelItems.push({
        id: department.id,
        html: labelHtml,
        lat: department.lat,
        lon: department.lon,
        estWidth,
        estHeight,
        anchorX: chosenCandidate.anchorX,
        anchorY: chosenCandidate.anchorY,
        onActivate: activateMarker,
      });
    }
  });

  if (cache) {
    const coreById = new Map(nextCoreItems.map((i) => [i.id, i]));
    syncDepartmentMarkerRegistry({
      registry: cache.coreMarkers,
      nextItems: nextCoreItems,
      createMarker: (syncItem) => {
        const meta = coreById.get(syncItem.id)!;
        const marker = L.marker([meta.lat, meta.lon], {
          keyboard: false,
          title: meta.ariaLabel,
          icon: L.divIcon({
            className: 'bg-transparent border-0',
            iconSize: [28, 28],
            iconAnchor: [14, 14],
            html: meta.html,
          }),
          interactive: true,
        });
        const entry: LeafletMarkerEntry = {
          marker,
          currentHtml: meta.html,
          onActivate: meta.onActivate,
          tooltipText: meta.tooltipText,
          setIconHtml(html: string) {
            entry.currentHtml = html;
            marker.setIcon(
              L.divIcon({
                className: 'bg-transparent border-0',
                iconSize: [28, 28],
                iconAnchor: [14, 14],
                html,
              })
            );
          },
          remove() {
            group.removeLayer(marker);
          },
        };
        if (meta.tooltipText) {
          marker.bindTooltip(escapeHtml(meta.tooltipText), { direction: 'top', offset: [0, -10] });
        }
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          entry.onActivate?.();
        });
        marker.on('add', () => {
          const el = marker.getElement();
          const btn = el?.querySelector('button');
          if (btn) {
            btn.addEventListener('keydown', (ev: KeyboardEvent) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                ev.stopPropagation();
                entry.onActivate?.();
              }
            });
          }
        });
        marker.addTo(group);
        return entry;
      },
    });
    // Actualiza handler de clic, tooltip y title sobre instancias reutilizadas
    for (const meta of nextCoreItems) {
      const entry = cache.coreMarkers.get(meta.id);
      if (!entry) continue;
      entry.onActivate = meta.onActivate;
      const el = entry.marker.getElement();
      if (el) el.setAttribute('title', meta.ariaLabel);
      if (meta.tooltipText !== entry.tooltipText) {
        entry.tooltipText = meta.tooltipText;
        if (meta.tooltipText) {
          if (entry.marker.getTooltip()) {
            entry.marker.setTooltipContent(escapeHtml(meta.tooltipText));
          } else {
            entry.marker.bindTooltip(escapeHtml(meta.tooltipText), { direction: 'top', offset: [0, -10] });
          }
        } else if (entry.marker.getTooltip()) {
          entry.marker.unbindTooltip();
        }
      }
    }

    const labelById = new Map(nextLabelItems.map((i) => [i.id, i]));
    syncDepartmentMarkerRegistry({
      registry: cache.labelMarkers,
      nextItems: nextLabelItems.map((i) => ({
        id: i.id,
        html: `${i.estWidth}x${i.estHeight}@${i.anchorX},${i.anchorY}|${i.html}`,
      })),
      createMarker: (syncItem) => {
        const meta = labelById.get(syncItem.id)!;
        const marker = L.marker([meta.lat, meta.lon], {
          keyboard: false,
          icon: L.divIcon({
            className: 'bg-transparent border-0',
            iconSize: [meta.estWidth, meta.estHeight],
            iconAnchor: [meta.anchorX, meta.anchorY],
            html: meta.html,
          }),
          interactive: true,
        });
        const entry: LeafletMarkerEntry = {
          marker,
          currentHtml: syncItem.html,
          onActivate: meta.onActivate,
          setIconHtml(packed: string) {
            entry.currentHtml = packed;
            const sepIdx = packed.indexOf('|');
            const latestMeta = labelById.get(meta.id);
            const rawHtml = sepIdx >= 0 ? packed.slice(sepIdx + 1) : packed;
            if (latestMeta) {
              marker.setIcon(
                L.divIcon({
                  className: 'bg-transparent border-0',
                  iconSize: [latestMeta.estWidth, latestMeta.estHeight],
                  iconAnchor: [latestMeta.anchorX, latestMeta.anchorY],
                  html: rawHtml,
                })
              );
            }
          },
          remove() {
            group.removeLayer(marker);
          },
        };
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          entry.onActivate?.();
        });
        marker.addTo(group);
        return entry;
      },
    });
    for (const meta of nextLabelItems) {
      const entry = cache.labelMarkers.get(meta.id);
      if (entry) entry.onActivate = meta.onActivate;
    }
    return;
  }

  for (const meta of nextCoreItems) {
    const coreMarker = L.marker([meta.lat, meta.lon], {
      keyboard: false,
      title: meta.ariaLabel,
      icon: L.divIcon({
        className: 'bg-transparent border-0',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: meta.html,
      }),
      interactive: true,
    });
    if (meta.tooltipText) {
      coreMarker.bindTooltip(escapeHtml(meta.tooltipText), { direction: 'top', offset: [0, -10] });
    }
    coreMarker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      meta.onActivate();
    });
    coreMarker.on('add', () => {
      const el = coreMarker.getElement();
      const btn = el?.querySelector('button');
      if (btn) {
        btn.addEventListener('keydown', (ev: KeyboardEvent) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            ev.stopPropagation();
            meta.onActivate();
          }
        });
      }
    });
    coreMarker.addTo(group);
  }
  for (const meta of nextLabelItems) {
    const labelMarker = L.marker([meta.lat, meta.lon], {
      keyboard: false,
      icon: L.divIcon({
        className: 'bg-transparent border-0',
        iconSize: [meta.estWidth, meta.estHeight],
        iconAnchor: [meta.anchorX, meta.anchorY],
        html: meta.html,
      }),
      interactive: true,
    });
    labelMarker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      meta.onActivate();
    });
    labelMarker.addTo(group);
  }
}
