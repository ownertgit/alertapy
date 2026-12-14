import React from 'react';
import {
  Check,
  Download,
  FileText,
  Radio,
  Send,
  Smartphone,
} from 'lucide-react';
import { PARAGUAY_DEPARTMENTS } from '../data/paraguayRegions';
import type { UserAlertPreferences } from '../services/weatherService';
import type { AlertLogItem } from '../services/pushService';
import { SirenAndAlertsHistoryPanel } from './SirenAndAlertsHistoryPanel';
import { AlertThresholdsSection } from './AlertThresholdsSection';

interface NotificationSettingsPanelProps {
  prefs: UserAlertPreferences;
  onUpdatePrefs: (next: UserAlertPreferences) => void;
  pushPermission: NotificationPermission | 'unsupported';
  onRequestPush: () => void;
  onSendTestPush: () => void;
  sirenPlaying: boolean;
  onToggleTestSiren: () => void;
  alertLog: AlertLogItem[];
  onClearLog: () => void;
  isPWAInstalled: boolean;
  canDirectInstall: boolean;
  onTriggerInstall: () => void;
  onOpenAlarmDispatch: () => void;
  onOpenRiskAudit: () => void;
}

export const NotificationSettingsPanel: React.FC<NotificationSettingsPanelProps> = ({
  prefs,
  onUpdatePrefs,
  pushPermission,
  onRequestPush,
  onSendTestPush,
  sirenPlaying,
  onToggleTestSiren,
  alertLog,
  onClearLog,
  isPWAInstalled,
  canDirectInstall,
  onTriggerInstall,
  onOpenAlarmDispatch,
  onOpenRiskAudit,
}) => {
  const toggleDept = (id: string) => {
    const exists = prefs.monitoredDepartmentIds.includes(id);
    const nextIds = exists
      ? prefs.monitoredDepartmentIds.filter((item) => item !== id)
      : [...prefs.monitoredDepartmentIds, id];
    onUpdatePrefs({ ...prefs, monitoredDepartmentIds: nextIds });
  };

  const applyPreset = (ids: string[]) => {
    onUpdatePrefs({ ...prefs, monitoredDepartmentIds: ids });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left 7 cols: PWA Install + Thresholds & Preferences */}
      <div className="lg:col-span-7 min-w-0 space-y-6">
        {!isPWAInstalled && (
          <section className="rounded-xl border border-cyan-500/40 bg-[#0B1524] p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 shrink-0">
                  <Smartphone className="h-5 w-5 text-cyan-300" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-100">
                    Instalar AlertaPy como PWA
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    Instale AlertaPy en su dispositivo para abrirla en pantalla completa, recibir avisos en pantalla con la app abierta, vibración y conservar datos sin conexión.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onTriggerInstall}
                className="min-h-[44px] flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                {canDirectInstall ? 'Instalar App' : 'Cómo instalar'}
              </button>
            </div>
          </section>
        )}

        {/* In-App Notification Mode Status */}
        <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-100">
                Avisos en Pantalla (Modo In-App)
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                AlertaPy opera en modo cliente puro (sin servidor backend). Los avisos se muestran en pantalla mientras la aplicación esté abierta y con la sirena activa.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRequestPush}
                aria-pressed={pushPermission === 'granted' ? prefs.pushEnabled : undefined}
                className="min-h-[40px] rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors cursor-pointer"
              >
                {pushPermission === 'granted'
                  ? prefs.pushEnabled
                    ? 'Avisos Activos'
                    : 'Avisos Pausados'
                  : 'Activar Avisos'}
              </button>
              <button
                type="button"
                onClick={onSendTestPush}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Probar
              </button>
            </div>
          </div>
        </section>

        {/* Manual Emergency Alarm Dispatcher */}
        <section className="rounded-xl border border-rose-500/40 bg-gradient-to-br from-[#130E1A] to-[#0B111C] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 shrink-0">
                <Radio className="h-5 w-5 text-rose-400" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  Emisor de Avisos de Alarma
                  <span className="rounded-sm bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-300">
                    LOCAL
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Permite redactar o elegir plantillas de peligro (cables caídos, ráfagas, golpe de calor, humo) y disparar un aviso de alarma inmediato en este dispositivo.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenAlarmDispatch}
              className="min-h-[44px] flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors shadow-lg shadow-rose-900/30 whitespace-normal sm:whitespace-nowrap max-w-full cursor-pointer"
            >
              <Send className="h-4 w-4 shrink-0" />
              Probar Alarma en este Dispositivo
            </button>
          </div>
        </section>

        {/* Risk Audit Banner */}
        <section className="rounded-xl border border-cyan-500/30 bg-[#0B1524] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <FileText className="h-4 w-4 text-cyan-300" />
                Auditoría de Veracidad y Modelos de Riesgo
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Consulte la justificación científica de cada variable, fórmulas físicas y fuentes directas (GOES-19, RainViewer, Open-Meteo).
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenRiskAudit}
              className="min-h-[44px] flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              Ver Auditoría Científica
            </button>
          </div>
        </section>

        {/* Monitored Departments */}
        <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Departamentos Vigilados
              </h3>
              <p className="text-xs text-slate-400">
                Seleccione las zonas de Paraguay que activarán avisos automáticos.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset(['asuncion', 'central', 'limpio', 'cordillera', 'presidente_hayes'])}
                className="rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                Gran Asunción
              </button>
              <button
                type="button"
                onClick={() => applyPreset(PARAGUAY_DEPARTMENTS.map((d) => d.id))}
                className="rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                Todo el País
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PARAGUAY_DEPARTMENTS.map((dept) => {
              const active = prefs.monitoredDepartmentIds.includes(dept.id);
              return (
                <button
                  key={dept.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleDept(dept.id)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'border-cyan-500/50 bg-cyan-500/10 text-slate-100'
                      : 'border-slate-800 bg-[#070B12] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <span className="truncate font-medium">{dept.name}</span>
                  {active && <Check className="h-3.5 w-3.5 text-cyan-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Custom Hazard Thresholds */}
        <AlertThresholdsSection prefs={prefs} onUpdatePrefs={onUpdatePrefs} />
      </div>

      {/* Right 5 cols: Siren & History */}
      <div className="lg:col-span-5 min-w-0">
        <SirenAndAlertsHistoryPanel
          prefs={prefs}
          onUpdatePrefs={onUpdatePrefs}
          sirenPlaying={sirenPlaying}
          onToggleTestSiren={onToggleTestSiren}
          alertLog={alertLog}
          onClearLog={onClearLog}
        />
      </div>
    </div>
  );
};
