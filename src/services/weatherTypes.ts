import { type ParaguayDepartment } from '../data/paraguayRegions';
import { type HazardSeverity } from '../lib/severity';

export type { HazardSeverity };

export type HazardType =
  | 'tormenta'
  | 'inundacion'
  | 'tornado'
  | 'ciclon'
  | 'rafagas'
  | 'electrocucion'
  | 'calor_extremo'
  | 'uv_extremo'
  | 'visibilidad_baja'
  | 'aire_insalubre';

export interface HourlyPoint {
  time: string;
  fullTime: string;
  temperature: number | null;
  apparentTemperature: number | null;
  relativeHumidity: number | null;
  dewPoint: number | null;
  cloudCover: number | null;
  cloudCoverLow: number | null;
  cloudCoverMid: number | null;
  cloudCoverHigh: number | null;
  pressureMsl: number | null;
  windSpeed: number | null;
  windDirection: number | null;
  precipitation: number | null;
  precipProb: number | null;
  windGusts: number | null;
  cape: number | null;
  liftedIndex?: number | null;
  convectiveInhibition?: number | null;
  windShear850To500Kmh?: number | null;
  uvIndex: number | null;
  visibilityKm: number | null;
  weatherCode: number | null;
}

export interface HazardDetail {
  type: HazardType;
  label: string;
  severity: HazardSeverity;
  summary: string;
  metricValue: string;
}

export interface DailyForecastPoint {
  date: string;
  dayLabel: string;
  tempMax: number | null;
  tempMin: number | null;
  apparentTempMax: number | null;
  uvMax: number | null;
  precipitationSum: number | null;
  precipProbMax: number | null;
  windGustsMax: number | null;
  weatherCode: number | null;
  weatherLabel: string;
  severity: HazardSeverity;
  alertSummary?: string;
  sunrise: string;
  sunset: string;
}

export interface DepartmentWeather {
  department: ParaguayDepartment;
  timestamp: string;
  modelRunTime?: string | null;
  temperature: number | null;
  apparentTemperature: number | null;
  relativeHumidity: number | null;
  dewPoint: number | null;
  precipitation: number | null;
  rain: number | null;
  weatherCode: number | null;
  weatherLabel: string;
  cloudCover: number | null;
  cloudCoverLow: number | null;
  cloudCoverMid: number | null;
  cloudCoverHigh: number | null;
  surfacePressure: number | null;
  pressureMsl: number | null;
  pressureTrend3h: number | null;
  pressureTrendLabel: 'Bajando rápido' | 'En descenso' | 'Estable' | 'En ascenso' | 'Sin datos';
  windSpeed: number | null;
  windGusts: number | null;
  windDirection: number | null;
  cape: number | null;
  liftedIndex?: number | null;
  convectiveInhibition?: number | null;
  windShear850To500Kmh?: number | null;
  uvIndex: number | null;
  visibilityKm: number | null;
  usAqi: number | null;
  pm25: number | null;
  pm10: number | null;
  airQualityAvailable: boolean;
  airQualityLabel: 'Buena' | 'Moderada' | 'Sensible' | 'Insalubre' | 'Muy Insalubre' | 'Peligrosa' | 'No disponible';
  rain6hAccumulated: number | null;
  hourly: HourlyPoint[];
  daily: DailyForecastPoint[];
  overallSeverity: HazardSeverity;
  hazards: HazardDetail[];
  electrocutionRiskScore: number | null;
  electrocutionRiskLabel: 'Bajo' | 'Moderado' | 'Alto' | 'Crítico' | 'Sin datos';
  tornadoPotentialLabel: 'Nulo' | 'Bajo' | 'Elevado' | 'Extremo' | 'Sin datos';
  cycloneRiskScore: number | null;
  cyclonePotentialLabel: 'Nulo' | 'Baja Presión' | 'Ciclón / Turbonada' | 'Vórtice Severo' | 'Sin datos';
  heatRiskLabel: 'Normal' | 'Moderado' | 'Alto' | 'Extremo' | 'Sin datos';
  uvRiskLabel: 'Bajo' | 'Moderado' | 'Alto' | 'Muy Alto' | 'Extremo' | 'Sin datos';
  departmentDescription: string;
  isSimulated?: boolean;
  isCustomPoint?: boolean;
  dataTimestampMs?: number;
  isServedFromStaleCache?: boolean;
}

export interface AdvanceWarningSummary {
  departmentId: string;
  departmentName: string;
  leadHours: number;
  arrivalTime: string;
  severity: HazardSeverity;
  matchedHazards: string[];
  matchedHazardTypes: HazardType[];
  title: string;
  body: string;
}

export interface UserAlertPreferences {
  monitoredDepartmentIds: string[];
  windGustThresholdKmh: number;
  rainThresholdMmh: number;
  heatThresholdC: number;
  uvThreshold: number;
  aqiThreshold: number;
  alertElectrocution: boolean;
  alertTornado: boolean;
  alertWind: boolean;
  alertFlood: boolean;
  alertHeat: boolean;
  alertUv: boolean;
  alertAirQuality: boolean;
  advanceAlertsEnabled: boolean;
  advanceLeadHours: number;
  sirenEnabled: boolean;
  sirenTone: 'defensa_civil' | 'tornado_wail' | 'pulso_electrico';
  sirenVolume: number;
  pushEnabled: boolean;
  autoSirenOnExtreme: boolean;
}

export interface RainViewerData {
  host: string;
  generated?: number;
  frames: Array<{
    time: number;
    path: string;
  }>;
}

export type RainViewerFetchResult =
  | { ok: true; data: RainViewerData; fetchedAt: number }
  | { ok: false; error: string; status?: number };

export type SimulationScenario =
  | 'tornado_supercelda'
  | 'ciclon_baja_presion'
  | 'raudal_electrocucion'
  | 'rafagas_sur'
  | 'ola_calor_uv'
  | 'humo_incendios';

export interface ToastNotice {
  title: string;
  body: string;
  severity?: HazardSeverity;
}

