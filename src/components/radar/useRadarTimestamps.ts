import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RainViewerData } from '../../services/weatherService';
import {
  buildGoesRadarTimeline,
  formatRealEarthTimePYST,
  type GoesRadarFrame,
} from './goesRadarMath';
import type { SatelliteMetricFocus, SatelliteProduct, TimelineMode } from './radarTypes';

export function useRadarTimestamps(params: {
  satelliteProduct: SatelliteProduct;
  metricFocus: SatelliteMetricFocus;
  forecastHourOffset: number;
  timelineMode: TimelineMode;
  showRadarOverlay: boolean;
  isPlaying: boolean;
  isFuturePlaying: boolean;
  radarData: RainViewerData | null;
  onForecastHourChange: (offset: number) => void;
}) {
  const {
    satelliteProduct,
    metricFocus,
    forecastHourOffset,
    timelineMode,
    showRadarOverlay,
    isPlaying,
    isFuturePlaying,
    radarData,
    onForecastHourChange,
  } = params;

  const [satTimesMap, setSatTimesMap] = useState<Record<string, string[]>>({});
  const [satCacheBucket, setSatCacheBucket] = useState<number>(() => Math.floor(Date.now() / 300000));
  const [frameSelection, setFrameSelection] = useState<{
    source: RainViewerData | null;
    index: number;
  }>({ source: null, index: 0 });
  const [goesFrameSelection, setGoesFrameSelection] = useState<{
    source: GoesRadarFrame[];
    index: number;
  }>({ source: [], index: 0 });

  const goesFrames = useMemo<GoesRadarFrame[]>(() => {
    const errTimes = satTimesMap['NOAA-ERR'] ?? [];
    const b13Times = satTimesMap['G19-ABI-FD-BAND13'] ?? [];
    return buildGoesRadarTimeline(errTimes, b13Times, 7);
  }, [satTimesMap]);

  const satLayerTime = useMemo(() => {
    const prod =
      satelliteProduct === 'infrared'
        ? 'G19-ABI-FD-BAND13'
        : satelliteProduct === 'infrared_color'
        ? 'G19-ABI-FD-BAND13-GRAD'
        : 'G19-ABI-FD-geo-color';
    const arr = satTimesMap[prod];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return String(arr[arr.length - 1]);
  }, [satTimesMap, satelliteProduct]);

  const satTimestampLabel = useMemo(() => {
    if (!satLayerTime) return null;
    return formatRealEarthTimePYST(satLayerTime);
  }, [satLayerTime]);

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
    return radarData.frames.reduce((acc, f, idx) => (!f.isForecast ? idx : acc), 0);
  }, [radarData]);

  const frameIndex =
    frameSelection.source === radarData ? frameSelection.index : defaultFrameIndex;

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

  useEffect(() => {
    const syncBucket = () => {
      if (!document.hidden) {
        setSatCacheBucket(Math.floor(Date.now() / 300000));
      }
    };
    const id = window.setInterval(syncBucket, 300000);
    document.addEventListener('visibilitychange', syncBucket);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', syncBucket);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const products =
      'NOAA-ERR,G19-ABI-FD-BAND13,G19-ABI-FD-BAND13-GRAD,G19-ABI-FD-geo-color';
    fetch(`https://realearth.ssec.wisc.edu/api/times?products=${products}&v=${satCacheBucket}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json || typeof json !== 'object') return;
        const nextMap: Record<string, string[]> = {};
        for (const key of Object.keys(json)) {
          if (Array.isArray(json[key])) {
            nextMap[key] = json[key].map((v: unknown) => String(v));
          }
        }
        setSatTimesMap(nextMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [satCacheBucket]);

  useEffect(() => {
    if (
      timelineMode !== 'en_vivo' ||
      !showRadarOverlay ||
      !isPlaying ||
      metricFocus !== 'resumen'
    ) {
      return;
    }

    if (goesFrames.length > 1) {
      const timer = window.setInterval(() => {
        if (!document.hidden) setGoesFrameIndex((prev) => (prev + 1) % goesFrames.length);
      }, 1550);
      return () => clearInterval(timer);
    }

    if (radarData && radarData.frames.length > 1) {
      const timer = window.setInterval(() => {
        if (!document.hidden) setFrameIndex((prev) => (prev + 1) % radarData.frames.length);
      }, 1350);
      return () => clearInterval(timer);
    }
  }, [
    timelineMode,
    showRadarOverlay,
    isPlaying,
    metricFocus,
    goesFrames,
    radarData,
    setGoesFrameIndex,
    setFrameIndex,
  ]);

  useEffect(() => {
    if (timelineMode !== 'futuro_12h' || !isFuturePlaying) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) onForecastHourChange((forecastHourOffset + 1) % 13);
    }, 1100);
    return () => clearInterval(timer);
  }, [timelineMode, isFuturePlaying, forecastHourOffset, onForecastHourChange]);

  return {
    satTimestampLabel,
    satLayerTime,
    satCacheBucket,
    goesFrames,
    goesFrameIndex,
    setGoesFrameIndex,
    frameIndex,
    setFrameIndex,
  };
}
