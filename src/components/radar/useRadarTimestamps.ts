import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RainViewerData } from '../../services/weatherTypes';
import { formatRealEarthTimePYT } from './goesRadarMath';
import {
  buildUnifiedGoesTimeline,
  computeBackoffMs,
  computeDataAgeInfo,
  computeFrameIntervalMs,
  type DataAgeInfo,
  type PlaybackSpeed,
  type PrecipitationSource,
  type UnifiedTimelineFrame,
} from './radarLayerState';
import type { SatelliteMetricFocus, SatelliteProduct, TimelineMode } from './radarTypes';
import { fetchSharedRealEarthSnapshot } from '../../services/firestoreSyncService';

let cachedRealEarthTimesMap: Record<string, string[]> = {};

export function getLatestRealEarthTimesMap(): Record<string, string[]> {
  return cachedRealEarthTimesMap;
}

export function useRadarTimestamps(params: {
  satelliteProduct: SatelliteProduct;
  metricFocus: SatelliteMetricFocus;
  precipSource: PrecipitationSource;
  forecastHourOffset: number;
  timelineMode: TimelineMode;
  showRadarOverlay: boolean;
  isPlaying: boolean;
  playbackSpeed: PlaybackSpeed;
  isFuturePlaying: boolean;
  radarData: RainViewerData | null;
  onForecastHourChange: (offset: number) => void;
}) {
  const {
    satelliteProduct,
    metricFocus,
    precipSource,
    forecastHourOffset,
    timelineMode,
    showRadarOverlay,
    isPlaying,
    playbackSpeed,
    isFuturePlaying,
    radarData,
    onForecastHourChange,
  } = params;

  const [satTimesMap, setSatTimesMap] = useState<Record<string, string[]>>({});
  const [satCacheBucket, setSatCacheBucket] = useState<number>(() => Math.floor(Date.now() / 300000));
  const [realEarthLoading, setRealEarthLoading] = useState<boolean>(true);
  const [realEarthError, setRealEarthError] = useState<string | null>(null);
  const [fetchTrigger, setFetchTrigger] = useState<number>(0);
  const retryAttemptRef = useRef<number>(0);
  const backoffTimerRef = useRef<number | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [frameSelection, setFrameSelection] = useState<{
    source: RainViewerData | null;
    index: number;
  }>({ source: null, index: 0 });
  const [goesFrameSelection, setGoesFrameSelection] = useState<{
    source: UnifiedTimelineFrame[];
    index: number;
  }>({ source: [], index: 0 });

  const goesFrames = useMemo<UnifiedTimelineFrame[]>(() => {
    const errTimes = satTimesMap['NOAA-ERR'] ?? [];
    const b13Times = satTimesMap['G19-ABI-FD-BAND13'] ?? [];
    const gradTimes = satTimesMap['G19-ABI-FD-BAND13-GRAD'] ?? [];
    const geoTimes = satTimesMap['G19-ABI-FD-geo-color'] ?? [];
    const glmTimes = satTimesMap['glmgroupdensity'] ?? [];
    return buildUnifiedGoesTimeline({
      errTimes: errTimes.length > 0 ? errTimes : b13Times,
      band13Times: b13Times,
      band13GradTimes: gradTimes,
      geoColorTimes: geoTimes,
      glmTimes,
      maxFrames: 12,
    });
  }, [satTimesMap]);

  const hasNoaaErr = (satTimesMap['NOAA-ERR']?.length ?? 0) > 0;
  const latestGlmTime = useMemo(() => {
    const arr = satTimesMap['glmgroupdensity'];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return String(arr[arr.length - 1]);
  }, [satTimesMap]);

  const defaultGoesFrameIndex = Math.max(0, goesFrames.length - 1);
  const goesFrameIndex =
    goesFrameSelection.source === goesFrames
      ? Math.min(Math.max(0, goesFrameSelection.index), Math.max(0, goesFrames.length - 1))
      : defaultGoesFrameIndex;

  const setGoesFrameIndex = useCallback(
    (updater: number | ((prev: number) => number)) => {
      setGoesFrameSelection((prev) => {
        const base = prev.source === goesFrames ? prev.index : defaultGoesFrameIndex;
        const nextIndex = typeof updater === 'function' ? updater(base) : updater;
        return { source: goesFrames, index: nextIndex };
      });
    },
    [goesFrames, defaultGoesFrameIndex]
  );

  const defaultFrameIndex = useMemo(() => {
    if (!radarData || radarData.frames.length === 0) return 0;
    return radarData.frames.length - 1;
  }, [radarData]);

  const frameIndex =
    frameSelection.source === radarData
      ? Math.min(Math.max(0, frameSelection.index), Math.max(0, (radarData?.frames.length ?? 1) - 1))
      : defaultFrameIndex;

  const setFrameIndex = useCallback(
    (updater: number | ((prev: number) => number)) => {
      setFrameSelection((prev) => {
        const base = prev.source === radarData ? prev.index : defaultFrameIndex;
        const nextIndex = typeof updater === 'function' ? updater(base) : updater;
        return { source: radarData, index: nextIndex };
      });
    },
    [radarData, defaultFrameIndex]
  );

  const satLayerTime = useMemo(() => {
    if (goesFrames.length > 0) {
      const f = goesFrames[goesFrameIndex] ?? goesFrames[goesFrames.length - 1];
      if (f) {
        return satelliteProduct === 'infrared' || satelliteProduct === 'cloud_top'
          ? f.band13Time
          : satelliteProduct === 'infrared_color'
          ? f.band13GradTime
          : f.geoColorTime;
      }
    }
    const prod =
      satelliteProduct === 'infrared' || satelliteProduct === 'cloud_top'
        ? 'G19-ABI-FD-BAND13'
        : satelliteProduct === 'infrared_color'
        ? 'G19-ABI-FD-BAND13-GRAD'
        : 'G19-ABI-FD-geo-color';
    const arr = satTimesMap[prod];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return String(arr[arr.length - 1]);
  }, [goesFrames, goesFrameIndex, satTimesMap, satelliteProduct]);

  const satTimestampLabel = useMemo(() => {
    if (!satLayerTime) return null;
    return formatRealEarthTimePYT(satLayerTime);
  }, [satLayerTime]);

  const glmTimestampLabel = useMemo(() => {
    const activeFrame = goesFrames[goesFrameIndex];
    const isLatest = goesFrameIndex >= Math.max(0, goesFrames.length - 1);
    const raw = (isLatest && latestGlmTime ? latestGlmTime : activeFrame?.glmDensityTime || latestGlmTime) || null;
    return raw ? formatRealEarthTimePYT(raw) : null;
  }, [goesFrames, goesFrameIndex, latestGlmTime]);

  const latestEpochMs = useMemo(() => {
    if (precipSource === 'rainviewer' && radarData && radarData.frames.length > 0) {
      return radarData.frames[radarData.frames.length - 1].time * 1000;
    }
    if (goesFrames.length > 0) {
      return goesFrames[goesFrames.length - 1].epochMs;
    }
    return null;
  }, [precipSource, radarData, goesFrames]);

  const latestFrameAge: DataAgeInfo = useMemo(
    () => computeDataAgeInfo(latestEpochMs, nowTick),
    [latestEpochMs, nowTick]
  );

  const jumpToLatestFrame = useCallback(() => {
    if (goesFrames.length > 0) {
      setGoesFrameIndex(goesFrames.length - 1);
    }
    if (radarData && radarData.frames.length > 0) {
      setFrameIndex(radarData.frames.length - 1);
    }
  }, [goesFrames.length, radarData, setGoesFrameIndex, setFrameIndex]);

  const retryRealEarth = useCallback(() => {
    if (backoffTimerRef.current !== null) {
      window.clearTimeout(backoffTimerRef.current);
      backoffTimerRef.current = null;
    }
    retryAttemptRef.current = 0;
    setRealEarthError(null);
    setRealEarthLoading(true);
    setFetchTrigger((c) => c + 1);
  }, []);

  useEffect(() => {
    const syncBucket = () => {
      if (!document.hidden) {
        setSatCacheBucket(Math.floor(Date.now() / 300000));
        setNowTick(Date.now());
      }
    };
    const bucketId = window.setInterval(syncBucket, 300000);
    const ageId = window.setInterval(() => {
      if (!document.hidden) setNowTick(Date.now());
    }, 30000);
    document.addEventListener('visibilitychange', syncBucket);
    return () => {
      clearInterval(bucketId);
      clearInterval(ageId);
      document.removeEventListener('visibilitychange', syncBucket);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchSharedRealEarthSnapshot().then((snapshot) => {
      if (cancelled || !snapshot || !snapshot.fresh) return;
      if (Object.keys(cachedRealEarthTimesMap).length === 0) {
        cachedRealEarthTimesMap = snapshot.products;
        setSatTimesMap((prev) => (Object.keys(prev).length === 0 ? snapshot.products : prev));
        setRealEarthLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
    const products =
      'NOAA-ERR,G19-ABI-FD-BAND13,G19-ABI-FD-BAND13-GRAD,G19-ABI-FD-geo-color,glmgroupdensity';
    const directUrl = `https://realearth.ssec.wisc.edu/api/times?products=${products}&v=${satCacheBucket}`;

    const fetchTimesJson = async (): Promise<unknown> => {
      try {
        const edgeRes = await fetch('/api/realearth-snapshot', {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        const ct = edgeRes.headers.get('content-type') || '';
        if (edgeRes.ok && ct.toLowerCase().includes('application/json')) {
          return await edgeRes.json();
        }
      } catch {
        // Ignore when running without Vercel serverless functions (dev/offline)
      }
      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const r = await fetch(directUrl, { signal: controller.signal });
      if (!r.ok) throw new Error(`RealEarth HTTP ${r.status}`);
      return r.json();
    };

    fetchTimesJson()
      .then((json) => {
        if (cancelled || !json || typeof json !== 'object') return;
        const obj = json as Record<string, unknown>;
        const nextMap: Record<string, string[]> = {};
        for (const key of Object.keys(obj)) {
          if (Array.isArray(obj[key])) {
            nextMap[key] = (obj[key] as unknown[]).map((v: unknown) => String(v));
          }
        }
        cachedRealEarthTimesMap = nextMap;
        retryAttemptRef.current = 0;
        setRealEarthError(null);
        setSatTimesMap(nextMap);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'AbortError'
            ? 'Tiempo de espera agotado al consultar SSEC RealEarth'
            : err instanceof Error
            ? err.message
            : 'Error al consultar SSEC RealEarth';
        setRealEarthError(msg);
        if (retryAttemptRef.current < 3) {
          const delay = computeBackoffMs(retryAttemptRef.current);
          retryAttemptRef.current += 1;
          backoffTimerRef.current = window.setTimeout(() => {
            if (!cancelled) setFetchTrigger((c) => c + 1);
          }, delay);
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        if (!cancelled) setRealEarthLoading(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
      if (backoffTimerRef.current !== null) {
        window.clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = null;
      }
    };
  }, [satCacheBucket, fetchTrigger]);

  // Loop unificado de 2 h (satélite + precipitación) con velocidad configurable 0.5x..4x
  useEffect(() => {
    if (timelineMode !== 'en_vivo' || !isPlaying || metricFocus !== 'resumen') {
      return;
    }

    const intervalMs = computeFrameIntervalMs(playbackSpeed);

    if (precipSource === 'rainviewer' && showRadarOverlay && radarData && radarData.frames.length > 1) {
      const timer = window.setInterval(() => {
        if (!document.hidden) {
          setFrameIndex((prev) => (prev + 1) % radarData.frames.length);
        }
      }, intervalMs);
      return () => clearInterval(timer);
    }

    if (goesFrames.length > 1) {
      const timer = window.setInterval(() => {
        if (!document.hidden) {
          setGoesFrameIndex((prev) => (prev + 1) % goesFrames.length);
        }
      }, intervalMs);
      return () => clearInterval(timer);
    }

    if (showRadarOverlay && radarData && radarData.frames.length > 1) {
      const timer = window.setInterval(() => {
        if (!document.hidden) {
          setFrameIndex((prev) => (prev + 1) % radarData.frames.length);
        }
      }, intervalMs);
      return () => clearInterval(timer);
    }
  }, [
    timelineMode,
    isPlaying,
    playbackSpeed,
    metricFocus,
    precipSource,
    showRadarOverlay,
    goesFrames,
    radarData,
    setGoesFrameIndex,
    setFrameIndex,
  ]);

  useEffect(() => {
    if (timelineMode !== 'futuro_12h' || !isFuturePlaying) return;
    const intervalMs = computeFrameIntervalMs(playbackSpeed, 1100);
    const timer = window.setInterval(() => {
      if (!document.hidden) onForecastHourChange((forecastHourOffset + 1) % 13);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [timelineMode, isFuturePlaying, playbackSpeed, forecastHourOffset, onForecastHourChange]);

  return {
    satTimestampLabel,
    satLayerTime,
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
  };
}
