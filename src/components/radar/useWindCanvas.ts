import { useEffect, type MutableRefObject } from 'react';
import L from 'leaflet';
import type { DepartmentWeather } from '../../services/weatherService';
import { interpolateFieldAtLatLon } from './radarFieldCanvas';
import type { SatelliteMetricFocus, WindParticle } from './radarTypes';

interface UseWindCanvasParams {
  mapRef: MutableRefObject<L.Map | null>;
  windCanvasRef: MutableRefObject<HTMLCanvasElement | null>;
  departmentsRef: MutableRefObject<DepartmentWeather[]>;
  metricFocusRef: MutableRefObject<SatelliteMetricFocus>;
  showWindOverlayRef: MutableRefObject<boolean>;
  rainThresholdRef: MutableRefObject<number>;
  windThresholdRef: MutableRefObject<number>;
  prefersReducedMotion: boolean;
  showWindOverlay: boolean;
  metricFocus: SatelliteMetricFocus;
}

export function useWindCanvas({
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
}: UseWindCanvasParams) {
  useEffect(() => {
    const map = mapRef.current;
    const canvas = windCanvasRef.current;
    if (!map || !canvas || prefersReducedMotion) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const particles: WindParticle[] = [];
    const resetParticle = (p: WindParticle, w: number, h: number) => {
      p.x = Math.random() * w;
      p.y = Math.random() * h;
      p.age = 0;
      p.maxAge = 36 + Math.random() * 44;
    };

    const resizeWindCanvas = () => {
      const container = map.getContainer();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(container.clientWidth * dpr);
      canvas.height = Math.round(container.clientHeight * dpr);
      canvas.style.width = `${container.clientWidth}px`;
      canvas.style.height = `${container.clientHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles.length = 0;
      for (let i = 0; i < 90; i++) {
        const p: WindParticle = { x: 0, y: 0, age: 0, maxAge: 50 };
        resetParticle(p, container.clientWidth, container.clientHeight);
        p.age = Math.random() * p.maxAge;
        particles.push(p);
      }
    };
    resizeWindCanvas();

    let animId = 0;
    const renderWindFrame = () => {
      if (document.hidden) {
        animId = 0;
        return;
      }
      const container = map.getContainer();
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) {
        animId = requestAnimationFrame(renderWindFrame);
        return;
      }
      L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
      const depts = departmentsRef.current;
      const windEnabled = showWindOverlayRef.current || metricFocusRef.current === 'ciclones_tornados';
      if (depts.length === 0 || !windEnabled) {
        ctx.clearRect(0, 0, w, h);
        animId = 0;
        return;
      }

      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';

      const focus = metricFocusRef.current;
      const speedFactor = focus === 'ciclones_tornados' ? 0.075 : 0.05;
      const baseAlpha = focus === 'ciclones_tornados' ? 0.68 : 0.42;

      for (const p of particles) {
        const latlng = map.containerPointToLatLng([p.x, p.y]);
        const f = interpolateFieldAtLatLon(
          latlng.lat,
          latlng.lng,
          depts,
          focus,
          rainThresholdRef.current,
          windThresholdRef.current
        );
        if (f.fade <= 0.08) {
          resetParticle(p, w, h);
          continue;
        }
        const nx = p.x + f.u * speedFactor;
        const ny = p.y - f.v * speedFactor;
        const a = baseAlpha * f.fade;
        ctx.strokeStyle =
          f.gusts >= 80
            ? `rgba(248, 113, 113, ${a.toFixed(2)})`
            : f.gusts >= 50
            ? `rgba(250, 204, 21, ${a.toFixed(2)})`
            : `rgba(56, 189, 248, ${(a * 0.85).toFixed(2)})`;
        ctx.lineWidth = focus === 'ciclones_tornados' ? 1.5 : 1.15;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        p.x = nx;
        p.y = ny;
        p.age += 1;
        if (p.age >= p.maxAge || p.x < 0 || p.x > w || p.y < 0 || p.y > h) resetParticle(p, w, h);
      }
      animId = requestAnimationFrame(renderWindFrame);
    };

    const ensureWindRunning = () => {
      if (
        !document.hidden &&
        (showWindOverlayRef.current || metricFocusRef.current === 'ciclones_tornados') &&
        animId === 0
      ) {
        animId = requestAnimationFrame(renderWindFrame);
      }
    };

    const clearWindOnMove = () => {
      const container = map.getContainer();
      L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
      ctx.clearRect(0, 0, container.clientWidth, container.clientHeight);
    };

    map.on('moveend', clearWindOnMove);
    map.on('zoomend', clearWindOnMove);
    window.addEventListener('resize', resizeWindCanvas);
    document.addEventListener('visibilitychange', ensureWindRunning);
    ensureWindRunning();

    return () => {
      if (animId) cancelAnimationFrame(animId);
      map.off('moveend', clearWindOnMove);
      map.off('zoomend', clearWindOnMove);
      window.removeEventListener('resize', resizeWindCanvas);
      document.removeEventListener('visibilitychange', ensureWindRunning);
    };
  }, [
    prefersReducedMotion,
    showWindOverlay,
    metricFocus,
    mapRef,
    windCanvasRef,
    departmentsRef,
    metricFocusRef,
    showWindOverlayRef,
    rainThresholdRef,
    windThresholdRef,
  ]);
}
