import React from 'react';
import { AlertTriangle, Bell, Clock, ShieldAlert, Volume2, VolumeX, WifiOff } from 'lucide-react';
import type {
  AdvanceWarningSummary,
  DepartmentWeather,
  SimulationScenario,
  ToastNotice,
} from '../services/weatherTypes';

interface AppStatusBannersProps {
  staleWarning: string | null;
  staleAlertsBanner?: string | null;
  isOnline: boolean;
  sirenBlocked: boolean;
  onUnlockAudio: () => void;
  extremeMonitoredDepts: DepartmentWeather[];
  advanceWarnings?: AdvanceWarningSummary[];
  onInspectAdvanceWarning?: (deptId: string, leadHours: number) => void;
  sirenPlaying: boolean;
  simulation: SimulationScenario | null;
  onOpenProtocols: () => void;
  onStopSiren: () => void;
  onToggleSiren: () => void;
  toastNotice: ToastNotice | null;
  onCloseToast: () => void;
  errorMsg: string | null;
  onRetry: () => void;
  pointError?: string | null;
  onDismissPointError?: () => void;
}

export const AppStatusBanners: React.FC<AppStatusBannersProps> = ({
  staleWarning,
  staleAlertsBanner = null,
  isOnline,
  sirenBlocked,
  onUnlockAudio,
  extremeMonitoredDepts,
  advanceWarnings = [],
  onInspectAdvanceWarning,
  sirenPlaying,
  simulation,
  onOpenProtocols,
  onStopSiren,
  onToggleSiren,
  toastNotice,
  onCloseToast,
  errorMsg,
  onRetry,
  pointError = null,
  onDismissPointError,
}) => {
  const leadAdvance = advanceWarnings[0];

  return (
    <>
      {staleAlertsBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-xl border border-amber-500/60 bg-amber-950/55 px-4 py-2.5 text-xs font-medium text-amber-100 shadow-md"
        >
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>{staleAlertsBanner}</span>
        </div>
      )}

      {staleWarning && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-xl border border-amber-500/50 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-200 shadow-md"
        >
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>{staleWarning}</span>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200"
        >
          <WifiOff className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>Sin conexión a internet. Mostrando datos guardados en caché local.</span>
        </div>
      )}

      {sirenBlocked && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-950/35 px-4 py-2.5 text-xs text-amber-100"
        >
          <div className="flex items-center gap-2.5">
            <VolumeX className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              El navegador bloqueó el audio automático de la sirena. Hacé clic para habilitar el sonido.
            </span>
          </div>
          <button
            type="button"
            onClick={onUnlockAudio}
            className="min-h-[36px] rounded-lg bg-amber-500/20 border border-amber-400/50 px-3 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
          >
            Habilitar Audio
          </button>
        </div>
      )}

      {(extremeMonitoredDepts.length > 0 || sirenPlaying) && (
        <div
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-500/50 bg-rose-950/35 px-4 py-3.5"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1 basis-[220px]">
            <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-bold text-rose-100">
                {simulation ? '[SIMULACRO] ' : ''}
                {extremeMonitoredDepts.length > 0
                  ? `Alerta Activa en ${extremeMonitoredDepts.map((d) => d.department.name).join(', ')}`
                  : 'Sirena de Emergencia Activa'}
              </div>
              <p className="text-xs text-rose-200/90 leading-relaxed">
                {extremeMonitoredDepts[0]?.hazards.find((h) => h.severity === 'extremo')?.summary ??
                  extremeMonitoredDepts[0]?.hazards[0]?.summary ??
                  'Verifique riesgos de electrocución por cables caídos, ráfagas severas y raudales antes de desplazarse.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenProtocols}
              className="min-h-[40px] rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/25 transition-colors whitespace-nowrap cursor-pointer"
            >
              Ver Protocolos
            </button>
            {sirenPlaying ? (
              <button
                type="button"
                onClick={onStopSiren}
                className="min-h-[40px] flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <VolumeX className="h-3.5 w-3.5" />
                Silenciar Sirena
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleSiren}
                className="min-h-[40px] flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Activar Sirena
              </button>
            )}
          </div>
        </div>
      )}

      {leadAdvance && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/45 bg-amber-950/30 px-4 py-3 text-xs text-amber-100"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1 basis-[220px]">
            <Clock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-amber-200">
                Aviso Anticipado (horas antes) · {advanceWarnings.length}{' '}
                {advanceWarnings.length === 1 ? 'zona vigilada' : 'zonas vigiladas'}
              </div>
              <p className="text-amber-100/90 leading-relaxed break-words">
                <strong className="text-amber-200">{leadAdvance.departmentName}</strong> en +{leadAdvance.leadHours}h ({leadAdvance.arrivalTime} PYT):{' '}
                {leadAdvance.matchedHazards.join(' · ')}
                {advanceWarnings.length > 1
                  ? ` · También: ${advanceWarnings
                      .slice(1, 3)
                      .map((w) => `${w.departmentName} (+${w.leadHours}h)`)
                      .join(', ')}`
                  : ''}
              </p>
            </div>
          </div>
          {onInspectAdvanceWarning && (
            <button
              type="button"
              onClick={() => onInspectAdvanceWarning(leadAdvance.departmentId, leadAdvance.leadHours)}
              className="min-h-[38px] rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {leadAdvance.leadHours <= 12
                ? `Proyectar +${leadAdvance.leadHours}h`
                : `Ver ${leadAdvance.departmentName}`}
            </button>
          )}
        </div>
      )}

    {toastNotice && (
      <div
        role={toastNotice.severity === 'extremo' ? 'alert' : 'status'}
        aria-live={toastNotice.severity === 'extremo' ? 'assertive' : 'polite'}
        aria-atomic="true"
        className="flex items-center justify-between gap-3 rounded-xl border border-cyan-500/40 bg-[#0B1524] px-4 py-2.5 text-xs"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Bell className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0 break-words">
            <span className="font-semibold text-slate-100">{toastNotice.title}</span>
            <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-300">{toastNotice.body}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseToast}
          aria-label="Cerrar aviso en pantalla"
          className="min-h-[36px] px-2 text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Cerrar
        </button>
      </div>
    )}

    {pointError && (
      <div
        role="alert"
        aria-live="polite"
        className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-950/35 px-4 py-2.5 text-xs text-amber-100"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{pointError}</span>
        </div>
        {onDismissPointError && (
          <button
            type="button"
            onClick={onDismissPointError}
            aria-label="Cerrar aviso de punto"
            className="min-h-[36px] px-2 text-amber-200 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cerrar
          </button>
        )}
      </div>
    )}

    {errorMsg && (
      <div
        role="alert"
        aria-live="assertive"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/25 p-4 text-sm text-rose-200"
      >
        <span className="min-w-0 flex-1 break-words">{errorMsg}</span>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[40px] rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 shrink-0 cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    )}
    </>
  );
};
