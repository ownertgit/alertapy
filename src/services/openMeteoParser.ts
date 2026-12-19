import type { ParaguayDepartment } from '../data/paraguayRegions';
import {
  formatParaguayTime,
  PARAGUAY_TZ_LABEL,
  parseIsoWithUtcOffsetToEpochMs,
} from '../lib/paraguayTime';
import { maxSeverity, type HazardSeverity } from '../lib/severity';
import type {
  DailyForecastPoint,
  DepartmentWeather,
  HourlyPoint,
  UserAlertPreferences,
} from './weatherTypes';
import { evaluateDepartmentHazards } from './hazardEvaluator';
import { decodeWmoWeather, formatDayLabel, parseNullableNumber } from './weatherUtils';

function normalizeCurrentPrecipRate(val: number | null, intervalSec: number | null): number | null {
  if (val === null) return null;
  if (intervalSec !== null && intervalSec > 0 && intervalSec < 3600) {
    return Number((val * (3600 / intervalSec)).toFixed(1));
  }
  return val;
}

function weatherCodeSeverityRank(code: number | null): number {
  if (code === null || code === undefined) return -1;
  if (code === 99) return 100;
  if (code === 96) return 95;
  if (code === 95) return 90;
  if (code === 82) return 80;
  if (code === 65) return 75;
  if (code === 81) return 70;
  if (code === 63) return 65;
  if (code === 80) return 60;
  if (code === 61 || code === 67) return 55;
  if (code === 66) return 50;
  if (code >= 55 && code <= 57) return 45;
  if (code >= 51 && code <= 53) return 40;
  if (code === 45 || code === 48) return 20;
  return code;
}

function pickMoreSevereWeatherCode(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return weatherCodeSeverityRank(b) > weatherCodeSeverityRank(a) ? b : a;
}

export function parseOpenMeteoItem(
  item: Record<string, unknown>,
  aqItem: Record<string, unknown> | undefined,
  dept: ParaguayDepartment,
  prefs: UserAlertPreferences,
  isCustomPoint = false,
  secondaryItems: Record<string, unknown>[] = []
): DepartmentWeather {
  const current = (item.current ?? {}) as Record<string, unknown>;
  const hourly = (item.hourly ?? {}) as Record<string, unknown[]>;
  const dailyRaw = (item.daily ?? {}) as Record<string, unknown[]>;
  const aqCurrent = (aqItem?.current ?? {}) as Record<string, unknown>;

  const aqAvailable = Boolean(
    aqItem && aqItem.current && aqCurrent.us_aqi !== undefined && aqCurrent.us_aqi !== null
  );

  const utcOffsetSeconds =
    typeof item.utc_offset_seconds === 'number' && Number.isFinite(item.utc_offset_seconds)
      ? item.utc_offset_seconds
      : null;

  const rawTimeStr = typeof current.time === 'string' ? current.time : null;
  const parsedCurrentEpochMs = rawTimeStr
    ? parseIsoWithUtcOffsetToEpochMs(rawTimeStr, utcOffsetSeconds)
    : null;

  let modelRunTime: string | null = null;
  if (rawTimeStr) {
    if (utcOffsetSeconds !== null && parsedCurrentEpochMs !== null) {
      modelRunTime = `Corrida Open-Meteo: ${formatParaguayTime(parsedCurrentEpochMs, { withZone: true })}`;
    } else {
      const timeMatch = rawTimeStr.match(/^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/);
      if (timeMatch) {
        modelRunTime = `Corrida Open-Meteo: ${timeMatch[1]} ${PARAGUAY_TZ_LABEL}`;
      }
    }
  }

  const nowTime = rawTimeStr ?? new Date().toISOString();
  const currentHourPrefix = nowTime.slice(0, 13);
  const hourlyTimes = (hourly.time ?? []) as string[];
  const currentHourIdx = Math.max(
    0,
    hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix))
  );

  const hourlyPoints: HourlyPoint[] = [];
  for (let i = 0; i < Math.min(25, hourlyTimes.length - currentHourIdx); i++) {
    const idx = currentHourIdx + i;
    const visRaw = hourly.visibility?.[idx] ?? current.visibility;
    const visMeters = parseNullableNumber(visRaw);
    hourlyPoints.push({
      time: hourlyTimes[idx]?.slice(11, 16) ?? `${idx}:00`,
      fullTime: hourlyTimes[idx] ?? nowTime,
      temperature: parseNullableNumber(hourly.temperature_2m?.[idx] ?? current.temperature_2m),
      apparentTemperature: parseNullableNumber(hourly.apparent_temperature?.[idx] ?? current.apparent_temperature),
      relativeHumidity: parseNullableNumber(hourly.relative_humidity_2m?.[idx] ?? current.relative_humidity_2m),
      dewPoint: parseNullableNumber(hourly.dew_point_2m?.[idx] ?? current.dew_point_2m),
      cloudCover: parseNullableNumber(hourly.cloud_cover?.[idx] ?? current.cloud_cover),
      cloudCoverLow: parseNullableNumber(hourly.cloud_cover_low?.[idx] ?? current.cloud_cover_low),
      cloudCoverMid: parseNullableNumber(hourly.cloud_cover_mid?.[idx] ?? current.cloud_cover_mid),
      cloudCoverHigh: parseNullableNumber(hourly.cloud_cover_high?.[idx] ?? current.cloud_cover_high),
      pressureMsl: parseNullableNumber(hourly.pressure_msl?.[idx] ?? current.pressure_msl),
      windSpeed: parseNullableNumber(hourly.wind_speed_10m?.[idx] ?? current.wind_speed_10m),
      windDirection: parseNullableNumber(hourly.wind_direction_10m?.[idx] ?? current.wind_direction_10m),
      precipitation: parseNullableNumber(hourly.precipitation?.[idx]),
      precipProb: parseNullableNumber(hourly.precipitation_probability?.[idx]),
      windGusts: parseNullableNumber(hourly.wind_gusts_10m?.[idx]),
      cape: parseNullableNumber(hourly.cape?.[idx]),
      liftedIndex: parseNullableNumber(hourly.lifted_index?.[idx]),
      convectiveInhibition: parseNullableNumber(hourly.convective_inhibition?.[idx]),
      windShear850To500Kmh: (() => {
        const w850 = parseNullableNumber(hourly.wind_speed_850hPa?.[idx]);
        const w500 = parseNullableNumber(hourly.wind_speed_500hPa?.[idx]);
        return w850 !== null && w500 !== null ? Number(Math.abs(w500 - w850).toFixed(1)) : null;
      })(),
      uvIndex: parseNullableNumber(hourly.uv_index?.[idx] ?? current.uv_index),
      visibilityKm: visMeters !== null ? Math.max(0.05, visMeters / 1000) : null,
      weatherCode: parseNullableNumber(hourly.weather_code?.[idx] ?? current.weather_code),
    });
  }

  const dailyTimes = (dailyRaw.time ?? []) as string[];
  const dailyPoints: DailyForecastPoint[] = dailyTimes.map((dateStr, idx) => {
    const tMax = parseNullableNumber(dailyRaw.temperature_2m_max?.[idx]);
    const tMin = parseNullableNumber(dailyRaw.temperature_2m_min?.[idx]);
    const appMax = parseNullableNumber(dailyRaw.apparent_temperature_max?.[idx]) ?? tMax;
    const uv = parseNullableNumber(dailyRaw.uv_index_max?.[idx]);
    const rainSum = parseNullableNumber(dailyRaw.precipitation_sum?.[idx]);
    const precipProb = parseNullableNumber(dailyRaw.precipitation_probability_max?.[idx]);
    const windGust = parseNullableNumber(dailyRaw.wind_gusts_10m_max?.[idx]);
    const code = parseNullableNumber(dailyRaw.weather_code?.[idx]);
    const wmo = decodeWmoWeather(code);

    let daySev: HazardSeverity = 'normal';
    const dayAlerts: string[] = [];

    if (wmo.isStorm || code === 95 || code === 96 || code === 99) {
      if (code === 96 || code === 99 || (windGust !== null && windGust >= 80) || (rainSum !== null && rainSum >= 60)) {
        daySev = maxSeverity(daySev, 'extremo');
        dayAlerts.push('Tormenta severa / Granizo');
      } else {
        daySev = maxSeverity(daySev, 'peligro');
        dayAlerts.push('Tormenta eléctrica');
      }
    }

    if (rainSum !== null) {
      if (rainSum >= 50) {
        daySev = maxSeverity(daySev, 'extremo');
        dayAlerts.push(`Lluvia torrencial ${rainSum.toFixed(0)}mm`);
      } else if (rainSum >= prefs.rainThresholdMmh * 2 || rainSum >= 25) {
        daySev = maxSeverity(daySev, 'peligro');
        dayAlerts.push(`Lluvia fuerte ${rainSum.toFixed(0)}mm`);
      } else if (rainSum >= 10 || (precipProb !== null && precipProb >= 70)) {
        daySev = maxSeverity(daySev, 'precaucion');
        dayAlerts.push(`Lluvias (${precipProb ?? 0}% prob)`);
      }
    }

    if (windGust !== null) {
      if (windGust >= 85) {
        daySev = maxSeverity(daySev, 'extremo');
        dayAlerts.push(`Ráfagas huracanadas ${Math.round(windGust)}km/h`);
      } else if (windGust >= prefs.windGustThresholdKmh) {
        daySev = maxSeverity(daySev, 'peligro');
        dayAlerts.push(`Ráfagas ${Math.round(windGust)}km/h`);
      } else if (windGust >= 45) {
        daySev = maxSeverity(daySev, 'precaucion');
      }
    }

    if ((appMax !== null && appMax >= 42) || (tMax !== null && tMax >= 41)) {
      daySev = maxSeverity(daySev, 'extremo');
      dayAlerts.push(`Calor extremo ST ${Math.round(appMax ?? tMax ?? 0)}°C`);
    } else if ((appMax !== null && appMax >= prefs.heatThresholdC) || (tMax !== null && tMax >= prefs.heatThresholdC)) {
      daySev = maxSeverity(daySev, 'peligro');
      dayAlerts.push(`Ola de calor ST ${Math.round(appMax ?? tMax ?? 0)}°C`);
    } else if (appMax !== null && appMax >= 35) {
      daySev = maxSeverity(daySev, 'precaucion');
    }

    if (uv !== null) {
      if (uv >= 11) {
        daySev = maxSeverity(daySev, 'peligro');
        dayAlerts.push(`UV Extremo ${uv.toFixed(1)}`);
      } else if (uv >= prefs.uvThreshold) {
        daySev = maxSeverity(daySev, 'precaucion');
        dayAlerts.push(`UV Alto ${uv.toFixed(1)}`);
      }
    }

    return {
      date: dateStr,
      dayLabel: formatDayLabel(dateStr, idx),
      tempMax: tMax,
      tempMin: tMin,
      apparentTempMax: appMax,
      uvMax: uv,
      precipitationSum: rainSum,
      precipProbMax: precipProb,
      windGustsMax: windGust,
      weatherCode: code,
      weatherLabel: wmo.label,
      severity: daySev,
      alertSummary: dayAlerts.length > 0 ? dayAlerts.join(' · ') : undefined,
      sunrise: String(dailyRaw.sunrise?.[idx] ?? '').slice(11, 16),
      sunset: String(dailyRaw.sunset?.[idx] ?? '').slice(11, 16),
    };
  });

  const currentPressureMsl = parseNullableNumber(current.pressure_msl ?? current.surface_pressure);
  const past3hIdx = currentHourIdx >= 3 ? currentHourIdx - 3 : -1;
  const pastPressure = past3hIdx >= 0 ? parseNullableNumber(hourly.pressure_msl?.[past3hIdx]) : null;
  const pressureTrend3h =
    currentPressureMsl !== null && pastPressure !== null
      ? Number((currentPressureMsl - pastPressure).toFixed(1))
      : hourlyPoints.length >= 4 && hourlyPoints[3].pressureMsl !== null && hourlyPoints[0].pressureMsl !== null
      ? Number((hourlyPoints[3].pressureMsl - hourlyPoints[0].pressureMsl).toFixed(1))
      : null;

  const validRainSlots = hourlyPoints.slice(0, 6).filter((p) => p.precipitation !== null);
  const rain6h =
    validRainSlots.length > 0
      ? validRainSlots.reduce((acc, p) => acc + (p.precipitation ?? 0), 0)
      : null;

  const baseCape = parseNullableNumber(hourly.cape?.[currentHourIdx]);
  const rawCurrentCode = parseNullableNumber(current.weather_code);
  const currentVisRaw = current.visibility ?? hourly.visibility?.[currentHourIdx];
  const currentVisMeters = parseNullableNumber(currentVisRaw);
  const currentIntervalSec = parseNullableNumber(current.interval);
  const rawCurrentPrecipRate = normalizeCurrentPrecipRate(
    parseNullableNumber(current.precipitation),
    currentIntervalSec
  );
  const rawCurrentRainRate = normalizeCurrentPrecipRate(
    parseNullableNumber(current.rain ?? current.precipitation),
    currentIntervalSec
  );

  const curClouds = parseNullableNumber(current.cloud_cover);
  const curWmo = decodeWmoWeather(rawCurrentCode);
  const currentHourPt = hourlyPoints[0];
  const canUseHourlyConvectiveFloor =
    (curClouds !== null && curClouds >= 60) ||
    (rawCurrentPrecipRate !== null && rawCurrentPrecipRate > 0) ||
    curWmo.isRain ||
    curWmo.isStorm;

  let currentPrecipRate =
    canUseHourlyConvectiveFloor && currentHourPt?.precipitation !== null && currentHourPt?.precipitation !== undefined
      ? rawCurrentPrecipRate !== null
        ? Math.max(rawCurrentPrecipRate, currentHourPt.precipitation)
        : currentHourPt.precipitation
      : rawCurrentPrecipRate;

  let currentRainRate =
    canUseHourlyConvectiveFloor && currentHourPt?.precipitation !== null && currentHourPt?.precipitation !== undefined
      ? rawCurrentRainRate !== null
        ? Math.max(rawCurrentRainRate, currentHourPt.precipitation)
        : currentHourPt.precipitation
      : rawCurrentRainRate;

  let code = canUseHourlyConvectiveFloor
    ? pickMoreSevereWeatherCode(rawCurrentCode, currentHourPt?.weatherCode ?? null)
    : rawCurrentCode;

  let currentWindGusts = parseNullableNumber(current.wind_gusts_10m);
  let currentCape = baseCape;

  if (secondaryItems.length > 0) {
    const parsedSec = secondaryItems.map((sec) => {
      const sCur = (sec.current ?? {}) as Record<string, unknown>;
      const sHourly = (sec.hourly ?? {}) as Record<string, unknown[]>;
      const sTimes = (sHourly.time ?? []) as string[];
      const sIdx = Math.max(0, sTimes.findIndex((t) => t.startsWith(currentHourPrefix)));
      const sInterval = parseNullableNumber(sCur.interval);
      const sCurPrecip = normalizeCurrentPrecipRate(parseNullableNumber(sCur.precipitation), sInterval);
      const sHrPrecip = parseNullableNumber(sHourly.precipitation?.[sIdx]);
      const sCurCode = parseNullableNumber(sCur.weather_code);
      const sHrCode = parseNullableNumber(sHourly.weather_code?.[sIdx]);
      const sClouds = parseNullableNumber(sCur.cloud_cover);
      const sGust = parseNullableNumber(sCur.wind_gusts_10m ?? sHourly.wind_gusts_10m?.[sIdx]);
      const sCape = parseNullableNumber(sHourly.cape?.[sIdx]);
      const sEffectivePrecip =
        (sClouds ?? curClouds ?? 0) >= 55 && sHrPrecip !== null
          ? Math.max(sCurPrecip ?? 0, sHrPrecip)
          : sCurPrecip;
      const sEffectiveCode =
        (sClouds ?? curClouds ?? 0) >= 55
          ? pickMoreSevereWeatherCode(sCurCode, sHrCode)
          : sCurCode;
      const hasConvectiveSignal =
        (sEffectivePrecip !== null && sEffectivePrecip >= 0.5) ||
        decodeWmoWeather(sEffectiveCode).isStorm;
      return {
        precip: sEffectivePrecip,
        code: sEffectiveCode,
        gust: sGust,
        cape: sCape,
        hasConvectiveSignal,
      };
    });

    const secAgreeCount = parsedSec.filter((s) => s.hasConvectiveSignal).length;
    const allowConsensus = canUseHourlyConvectiveFloor || secAgreeCount >= 2;

    if (allowConsensus) {
      for (const s of parsedSec) {
        if (s.precip !== null && s.precip > 0) {
          currentPrecipRate = currentPrecipRate !== null ? Math.max(currentPrecipRate, s.precip) : s.precip;
          currentRainRate = currentRainRate !== null ? Math.max(currentRainRate, s.precip) : s.precip;
        }
        if (s.code !== null && (s.hasConvectiveSignal || (curClouds ?? 0) >= 60)) {
          code = pickMoreSevereWeatherCode(code, s.code);
        }
        if (s.gust !== null && (s.gust >= 35 || s.hasConvectiveSignal)) {
          currentWindGusts = currentWindGusts !== null ? Math.max(currentWindGusts, s.gust) : s.gust;
        }
        if (s.cape !== null) {
          currentCape = currentCape !== null ? Math.max(currentCape, s.cape) : s.cape;
        }
      }
    }
  }

  return evaluateDepartmentHazards(
    {
      department: dept,
      timestamp: nowTime,
      dataTimestampMs: parsedCurrentEpochMs ?? parseIsoWithUtcOffsetToEpochMs(nowTime, utcOffsetSeconds) ?? undefined,
      modelRunTime,
      temperature: parseNullableNumber(current.temperature_2m),
      apparentTemperature: parseNullableNumber(current.apparent_temperature ?? current.temperature_2m),
      relativeHumidity: parseNullableNumber(current.relative_humidity_2m),
      dewPoint: parseNullableNumber(current.dew_point_2m),
      precipitation: currentPrecipRate,
      rain: currentRainRate,
      weatherCode: code,
      weatherLabel: decodeWmoWeather(code).label,
      cloudCover: curClouds,
      cloudCoverLow: parseNullableNumber(current.cloud_cover_low),
      cloudCoverMid: parseNullableNumber(current.cloud_cover_mid),
      cloudCoverHigh: parseNullableNumber(current.cloud_cover_high),
      surfacePressure: parseNullableNumber(current.surface_pressure),
      pressureMsl: currentPressureMsl,
      pressureTrend3h,
      windSpeed: parseNullableNumber(current.wind_speed_10m),
      windGusts: currentWindGusts,
      windDirection: parseNullableNumber(current.wind_direction_10m),
      cape: currentCape,
      liftedIndex: currentHourPt?.liftedIndex ?? null,
      convectiveInhibition: currentHourPt?.convectiveInhibition ?? null,
      windShear850To500Kmh: currentHourPt?.windShear850To500Kmh ?? null,
      uvIndex: parseNullableNumber(current.uv_index ?? hourly.uv_index?.[currentHourIdx]),
      visibilityKm: currentVisMeters !== null ? Math.max(0.05, currentVisMeters / 1000) : null,
      usAqi: aqAvailable ? parseNullableNumber(aqCurrent.us_aqi) : null,
      pm25: aqAvailable ? parseNullableNumber(aqCurrent.pm2_5) : null,
      pm10: aqAvailable ? parseNullableNumber(aqCurrent.pm10) : null,
      airQualityAvailable: aqAvailable,
      rain6hAccumulated: rain6h,
      hourly: hourlyPoints,
      daily: dailyPoints,
      isCustomPoint,
    },
    prefs
  );
}
