import type { DepartmentWeather, RainViewerData } from '../../services/weatherTypes';

export type SatelliteProduct = 'infrared' | 'cloud_top' | 'infrared_color' | 'geocolor';

export type SatelliteMetricFocus =
  | 'resumen'
  | 'calor_uv'
  | 'aire_humo'
  | 'ciclones_tornados'
  | 'electrocucion'
  | 'raudales';

export type TimelineMode = 'en_vivo' | 'futuro_12h';

export type {
  LayerHealthStatus,
  LayerProvenanceTag,
  LayerSourceNature,
  PlaybackSpeed,
  PrecipitationSource,
  UnifiedTimelineFrame,
} from './radarLayerState';

export interface ParaguayRadarMapProps {
  departments: DepartmentWeather[];
  selectedDeptId: string;
  onSelectDept: (deptId: string) => void;
  customPoint: DepartmentWeather | null;
  onInspectPoint: (lat: number, lon: number) => void;
  loadingPoint: boolean;
  radarData: RainViewerData | null;
  radarError?: string | null;
  radarLoading?: boolean;
  onRetryRadar?: () => void;
  windThreshold: number;
  rainThreshold: number;
  heatThreshold: number;
  uvThreshold: number;
  aqiThreshold?: number;
  forecastHourOffset: number;
  onForecastHourChange: (hour: number) => void;
  isVisible?: boolean;
}

export interface WindParticle {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

export interface RectBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const TRANSPARENT_TILE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
