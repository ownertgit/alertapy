import type { ParaguayDepartment } from '../data/paraguayRegions';
import { findNearestDepartment } from '../lib/geo';
import type { DepartmentWeather, RainViewerFetchResult } from './weatherTypes';
import { isAbortError } from './openMeteoClient';

export interface IndependentTelemetryResult {
  weatherStatus: 'fetched' | 'skipped_cooldown' | 'skipped_fresh' | 'skipped_offline' | 'error';
  radarStatus: 'fetched' | 'skipped_fresh' | 'skipped_offline' | 'error';
  radarResult?: RainViewerFetchResult;
}

export async function runIndependentRadarRefresh(params: {
  force: boolean;
  isOnline: boolean;
  lastRadarFetchedAt: number;
  freshMs: number;
  fetchRadar: () => Promise<RainViewerFetchResult>;
  now?: number;
}): Promise<{ status: 'fetched' | 'skipped_fresh' | 'skipped_offline'; result?: RainViewerFetchResult }> {
  const now = params.now ?? Date.now();
  if (!params.isOnline) {
    return { status: 'skipped_offline' };
  }
  if (!params.force && params.lastRadarFetchedAt > 0 && now - params.lastRadarFetchedAt < params.freshMs) {
    return { status: 'skipped_fresh' };
  }
  const result = await params.fetchRadar();
  return { status: 'fetched', result };
}

export interface PointInspectorCallbacks {
  onLoadingChange: (loading: boolean) => void;
  onSuccess: (point: DepartmentWeather, nearestDeptId: string) => void;
  onError: (message: string | null) => void;
}

export interface PointInspectorOptions {
  debounceMs?: number;
  fetchPoint: (
    lat: number,
    lon: number,
    nearestDept: ParaguayDepartment,
    signal: AbortSignal
  ) => Promise<DepartmentWeather>;
  callbacks: PointInspectorCallbacks;
}

export class PointInspectorController {
  private readonly debounceMs: number;
  private readonly fetchPoint: PointInspectorOptions['fetchPoint'];
  private readonly callbacks: PointInspectorCallbacks;
  private activeAbort: AbortController | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingResolve: ((deptId: string | null) => void) | null = null;
  private seq = 0;

  constructor(options: PointInspectorOptions) {
    this.debounceMs = options.debounceMs ?? 200;
    this.fetchPoint = options.fetchPoint;
    this.callbacks = options.callbacks;
  }

  private clearPending(result: string | null = null): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve(result);
    }
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
  }

  inspect(
    lat: number,
    lon: number,
    departments: readonly ParaguayDepartment[]
  ): Promise<string | null> {
    if (departments.length === 0) return Promise.resolve(null);

    const nearest = findNearestDepartment(lat, lon, departments);
    if (!nearest) return Promise.resolve(null);

    // Cancela solicitud previa o clic anterior en debounce
    this.clearPending(null);
    const reqId = ++this.seq;
    this.callbacks.onError(null);
    this.callbacks.onLoadingChange(true);

    return new Promise<string | null>((resolve) => {
      this.pendingResolve = resolve;

      const execute = async () => {
        this.debounceTimer = null;
        if (this.seq !== reqId) {
          resolve(null);
          return;
        }
        const controller = new AbortController();
        this.activeAbort = controller;

        try {
          const pointWeather = await this.fetchPoint(lat, lon, nearest, controller.signal);
          if (this.seq !== reqId || controller.signal.aborted) {
            resolve(null);
            return;
          }
          this.pendingResolve = null;
          this.activeAbort = null;
          this.callbacks.onError(null);
          this.callbacks.onSuccess(pointWeather, nearest.id);
          resolve(nearest.id);
        } catch (err) {
          if (this.seq !== reqId || controller.signal.aborted || isAbortError(err)) {
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve(null);
            return;
          }
          const detail =
            err instanceof Error && err.message
              ? err.message
              : 'No se pudo consultar el pronóstico para la coordenada seleccionada.';
          this.pendingResolve = null;
          this.activeAbort = null;
          this.callbacks.onError(`Error al consultar el punto en el mapa: ${detail}`);
          resolve(null);
        } finally {
          if (this.seq === reqId) {
            this.callbacks.onLoadingChange(false);
          }
        }
      };

      if (this.debounceMs <= 0) {
        void execute();
      } else {
        this.debounceTimer = setTimeout(() => {
          void execute();
        }, this.debounceMs);
      }
    });
  }

  cancel(): void {
    this.seq += 1;
    this.clearPending(null);
    this.callbacks.onLoadingChange(false);
    this.callbacks.onError(null);
  }
}
