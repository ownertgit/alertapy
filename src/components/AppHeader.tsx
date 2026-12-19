import React from 'react';
import { Bell, Download, FileText, Radio, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import type { SimulationScenario } from '../services/weatherService';
import type { AppTab } from '../lib/appNavigation';

export type { AppTab };

interface AppHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  sirenPlaying: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  onStopSiren: () => void;
  onTriggerInstall: () => void;
  onRequestPush: () => void;
  onToggleSiren: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  activeTab,
  onSelectTab,
  sirenPlaying,
  isInstallable,
  isInstalled,
  pushPermission,
  onStopSiren,
  onTriggerInstall,
  onRequestPush,
  onToggleSiren,
}) => {
  const renderPrimaryAction = () => {
    if (sirenPlaying) {
      return (
        <button
          type="button"
          onClick={onStopSiren}
          className="min-h-[40px] flex items-center gap-2 rounded-lg bg-rose-600 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <VolumeX className="h-3.5 w-3.5" />
          Detener Sirena
        </button>
      );
    }
    if (isInstallable && !isInstalled) {
      return (
        <button
          type="button"
          onClick={onTriggerInstall}
          className="min-h-[40px] flex items-center gap-2 rounded-lg bg-cyan-600 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Instalar App
        </button>
      );
    }
    if (pushPermission !== 'granted') {
      return (
        <button
          type="button"
          onClick={onRequestPush}
          className="min-h-[40px] flex items-center gap-2 rounded-lg bg-cyan-600 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Bell className="h-3.5 w-3.5" />
          Activar Avisos
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={onToggleSiren}
        className="min-h-[40px] flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3.5 sm:px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Volume2 className="h-3.5 w-3.5" />
        Probar Sirena
      </button>
    );
  };

  return (
    <>
      <header className="border-b border-slate-800/90 bg-[#070B12] pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 sm:gap-8 px-3 sm:px-6 h-14 sm:h-16">
          <button
            type="button"
            onClick={() => onSelectTab('radar')}
            className="font-display text-lg font-extrabold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            AlertaPy
          </button>

          <div
            role="tablist"
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {([
              { id: 'radar', label: 'Radar en Vivo' },
              { id: 'alertas', label: 'Alertas Nacionales' },
              { id: 'protocolos', label: 'Riesgos y Protocolos' },
              { id: 'notificaciones', label: 'Notificaciones' },
            ] as const).map((item, idx, arr) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  id={`tab-${item.id}`}
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${item.id}`}
                  tabIndex={selected ? 0 : -1}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  onKeyDown={(e) => {
                    let nextIdx = -1;
                    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % arr.length;
                    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + arr.length) % arr.length;
                    else if (e.key === 'Home') nextIdx = 0;
                    else if (e.key === 'End') nextIdx = arr.length - 1;
                    if (nextIdx !== -1) {
                      e.preventDefault();
                      const next = arr[nextIdx];
                      onSelectTab(next.id);
                      document.getElementById(`tab-${next.id}`)?.focus();
                    }
                  }}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-t ${
                    selected
                      ? 'border-cyan-400 text-slate-50'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center shrink-0">{renderPrimaryAction()}</div>
        </div>
      </header>

      <div
        role="note"
        aria-label="Aviso sobre estimaciones numéricas"
        className="border-b border-amber-500/25 bg-amber-950/20 px-4 py-1.5 text-[11px] text-amber-100/90"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>Estimaciones de modelos numéricos. No sustituyen avisos oficiales.</span>
          <div className="flex flex-wrap items-center gap-2.5 font-medium">
            <a
              href="https://www.meteorologia.gov.py"
              target="_blank"
              rel="noopener noreferrer"
              className="text-cyan-300 underline decoration-cyan-500/50 hover:text-cyan-200"
            >
              Dirección de Meteorología e Hidrología
            </a>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <a
              href="https://www.sen.gov.py"
              target="_blank"
              rel="noopener noreferrer"
              className="text-cyan-300 underline decoration-cyan-500/50 hover:text-cyan-200"
            >
              Secretaría de Emergencia Nacional
            </a>
          </div>
        </div>
      </div>
    </>
  );
};

interface WorkspaceRibbonProps {
  activeTab: AppTab;
  departmentsCount: number;
  lastUpdated: string;
  modelRunTime: string | null | undefined;
  activeAlertsCount: number;
  forecastHourOffset: number;
  allowSimulation: boolean;
  simulation: SimulationScenario | null;
  onTriggerSimulation: (scenario: SimulationScenario | null) => void;
  onOpenAlarmDispatch: () => void;
  onOpenRiskAudit: () => void;
  isInstalled: boolean;
  onTriggerInstall: () => void;
  loading: boolean;
  onRefresh: () => void;
}

export const WorkspaceRibbon: React.FC<WorkspaceRibbonProps> = ({
  activeTab,
  departmentsCount,
  lastUpdated,
  modelRunTime,
  activeAlertsCount,
  forecastHourOffset,
  allowSimulation,
  simulation,
  onTriggerSimulation,
  onOpenAlarmDispatch,
  onOpenRiskAudit,
  isInstalled,
  onTriggerInstall,
  loading,
  onRefresh,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4 min-w-0">
    <div className="space-y-1 min-w-0 flex-1 basis-[260px]">
      <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-slate-50">
        {activeTab === 'radar' && 'Monitoreo Meteorológico y Radar para Paraguay'}
        {activeTab === 'alertas' && 'Estado de Alertas por Departamento'}
        {activeTab === 'protocolos' && 'Guía Crítica de Electrocución, Ráfagas y Tormentas'}
        {activeTab === 'notificaciones' && 'Avisos en Pantalla y Sirena'}
      </h1>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span>{departmentsCount || 19} nodos nacionales</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono">Descarga: {lastUpdated} PYT</span>
        {modelRunTime && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-cyan-300">{modelRunTime}</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span className={activeAlertsCount > 0 ? 'text-yellow-300 font-medium' : 'text-emerald-400'}>
          {activeAlertsCount} {activeAlertsCount === 1 ? 'zona con aviso' : 'zonas con avisos'}
        </span>
        {forecastHourOffset > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-cyan-300 font-medium">Viendo Estimación +{forecastHourOffset}h</span>
          </>
        )}
        {allowSimulation && simulation && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-rose-400 font-medium">Simulacro Activo</span>
          </>
        )}
      </div>
    </div>

    <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
      {allowSimulation && (
        <select
          aria-label="Modo de monitoreo o simulación"
          value={simulation ?? 'live'}
          onChange={(e) => {
            const val = e.target.value;
            onTriggerSimulation(val === 'live' ? null : (val as SimulationScenario));
          }}
          className={`min-h-[40px] w-full sm:w-auto max-w-full min-w-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            simulation
              ? 'border-rose-500/60 bg-rose-950/50 text-rose-200'
              : 'border-slate-800 bg-[#0B111C] text-slate-200 hover:border-slate-700'
          }`}
        >
          <option value="live">Modo: Datos en Vivo</option>
          <option value="ola_calor_uv">Simular: Ola de Calor + UV Extremo</option>
          <option value="humo_incendios">Simular: Humo por Quemas / PM2.5</option>
          <option value="ciclon_baja_presion">Simular: Ciclón / Baja Presión</option>
          <option value="tornado_supercelda">Simular: Tornado / Supercelda</option>
          <option value="raudal_electrocucion">Simular: Electrocución + Raudal</option>
          <option value="rafagas_sur">Simular: Ráfagas Fuertes del Sur</option>
        </select>
      )}

      <button
        type="button"
        onClick={onOpenAlarmDispatch}
        className="min-h-[40px] flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs shadow-rose-950"
        title="Probar alarma o aviso manual en este dispositivo"
      >
        <Radio className="h-3.5 w-3.5 text-rose-400 animate-pulse motion-reduce:animate-none" />
        Probar Alarma
      </button>

      <button
        type="button"
        onClick={onOpenRiskAudit}
        className="min-h-[40px] flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-[#0B1524] px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-950/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Auditoría científica de riesgos: sensores GOES-19, fórmulas y umbrales comprobables"
      >
        <FileText className="h-3.5 w-3.5 text-cyan-400" />
        Auditoría Científica
      </button>

      {!isInstalled && (
        <button
          type="button"
          onClick={onTriggerInstall}
          className="min-h-[40px] flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Instalar App
        </button>
      )}

      <button
        type="button"
        onClick={onRefresh}
        disabled={loading}
        className="min-h-[40px] flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B111C] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
        Actualizar
      </button>
    </div>
  </div>
);
