import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Radar, SlidersHorizontal, Zap } from 'lucide-react';
import { PARAGUAY_DEPARTMENTS } from './data/paraguayRegions';
import { parseAppNavUrlState, serializeAppNavUrlState } from './lib/appNavigation';
import type { SimulationScenario } from './services/weatherService';
import { SEVERITY_RANK } from './lib/severity';
import { sirenAudio } from './services/sirenAudio';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { usePreferences } from './hooks/usePreferences';
import { useCloudPreferencesSync } from './hooks/useCloudPreferencesSync';
import { useWeatherData } from './hooks/useWeatherData';
import { useSimulation } from './hooks/useSimulation';
import { useAlertEngine } from './hooks/useAlertEngine';
import { useFirebase } from './contexts/FirebaseContext';
import { AppHeader, WorkspaceRibbon, type AppTab } from './components/AppHeader';
import { AppStatusBanners } from './components/AppStatusBanners';
import { RadarSkeleton } from './components/RadarSkeleton';
import { HourlyTelemetryChart } from './components/HourlyTelemetryChart';
import { DepartmentInspectorPanel } from './components/DepartmentInspectorPanel';
import { AlertsTableView } from './components/AlertsTableView';
import { NotificationSettingsPanel } from './components/NotificationSettingsPanel';
import { SafetyProtocolsView } from './components/SafetyProtocolsView';
import { AlarmDispatchModal } from './components/AlarmDispatchModal';
import { RiskAuditModal } from './components/RiskAuditModal';
import { InstallGuideModal } from './components/InstallGuideModal';

const ParaguayRadarMap = lazy(() => import('./components/ParaguayRadarMap'));

const VALID_DEPT_IDS = PARAGUAY_DEPARTMENTS.map((d) => d.id);

export function App() {
  const initialNav = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseAppNavUrlState(window.location.search, VALID_DEPT_IDS)
        : { tab: 'radar' as AppTab, deptId: 'asuncion' },
    []
  );
  const [activeTab, setActiveTab] = useState<AppTab>(initialNav.tab);
  const [selectedDeptId, setSelectedDeptId] = useState<string>(initialNav.deptId);
  const isPopStateRef = useRef<boolean>(false);
  const hasMountedNavRef = useRef<boolean>(false);
  const [forecastHourOffset, setForecastHourOffset] = useState<number>(0);
  const [isAlarmModalOpen, setIsAlarmModalOpen] = useState<boolean>(false);
  const [alarmTargetDeptId, setAlarmTargetDeptId] = useState<string>('all');
  const [isRiskAuditModalOpen, setIsRiskAuditModalOpen] = useState<boolean>(false);
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { authReady, user, isVerified } = useFirebase();
  const cloudUid = authReady && user && isVerified ? user.uid : null;
  const { prefs, updatePreferences } = usePreferences();
  const { cloudPrefsReady, cloudPrefsError } = useCloudPreferencesSync(
    cloudUid,
    prefs,
    updatePreferences
  );

  const {
    rawWeather,
    radarData,
    radarError,
    radarLoading,
    retryRadar,
    customPoint,
    loadingPoint,
    pointError,
    clearPointError,
    loading,
    errorMsg,
    lastUpdated,
    staleWarning,
    loadLiveTelemetry,
    inspectPoint,
    clearCustomPoint,
  } = useWeatherData(prefs);

  const { allowSimulation, simulation, triggerSimulation, simulatedDepartments } =
    useSimulation(rawWeather, selectedDeptId, prefs);

  const {
    departments,
    projectedCustomPoint,
    advanceWarnings,
    upcomingRiskByDept,
    staleAlertsBanner,
    sirenPlaying,
    sirenBlocked,
    pushPermission,
    backgroundPushStatus,
    cloudPushSubsCount,
    alertLog,
    toastNotice,
    setToastNotice,
    clearAlertLog,
    handleRequestPush,
    handleSendTestPush,
    handleToggleBackgroundPush,
    handleDispatchAlarm,
    handleToggleSiren,
    resetSimCooldowns,
  } = useAlertEngine(
    rawWeather,
    customPoint,
    selectedDeptId,
    forecastHourOffset,
    simulation,
    simulatedDepartments,
    prefs,
    updatePreferences,
    cloudUid
  );

  const handleSelectDepartment = useCallback(
    (deptId: string) => {
      clearCustomPoint();
      setSelectedDeptId(deptId);
    },
    [clearCustomPoint]
  );

  // Sincronización bidireccional de ?tab=&dept= con el historial del navegador (P2)
  useEffect(() => {
    const nextSearch = serializeAppNavUrlState(window.location.search, {
      tab: activeTab,
      deptId: selectedDeptId,
    });
    if (!hasMountedNavRef.current) {
      hasMountedNavRef.current = true;
      if (nextSearch !== window.location.search) {
        window.history.replaceState(
          { tab: activeTab, deptId: selectedDeptId },
          '',
          `${window.location.pathname}${nextSearch}${window.location.hash}`
        );
      }
      return;
    }
    if (isPopStateRef.current) {
      isPopStateRef.current = false;
      return;
    }
    if (nextSearch !== window.location.search) {
      window.history.pushState(
        { tab: activeTab, deptId: selectedDeptId },
        '',
        `${window.location.pathname}${nextSearch}${window.location.hash}`
      );
    }
  }, [activeTab, selectedDeptId]);

  useEffect(() => {
    const onPopState = () => {
      const next = parseAppNavUrlState(window.location.search, VALID_DEPT_IDS);
      isPopStateRef.current = true;
      clearCustomPoint();
      setActiveTab(next.tab);
      setSelectedDeptId(next.deptId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [clearCustomPoint]);

  useEffect(() => {
    const applyDeptFromNotification = (deptId: unknown, tab?: unknown) => {
      const nextTab: AppTab = tab === 'protocolos' ? 'protocolos' : 'radar';
      if (typeof deptId === 'string' && PARAGUAY_DEPARTMENTS.some((d) => d.id === deptId)) {
        handleSelectDepartment(deptId);
      } else if (nextTab !== 'protocolos') {
        return;
      }
      setActiveTab(nextTab);
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'SELECT_DEPARTMENT') {
        applyDeptFromNotification(event.data.departmentId, event.data.tab);
      }
    };
    const onCustomSelect = (event: Event) => {
      const detail = (event as CustomEvent<{ departmentId?: string; tab?: string }>).detail;
      applyDeptFromNotification(detail?.departmentId, detail?.tab);
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    window.addEventListener('alertapy:select-department', onCustomSelect);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
      window.removeEventListener('alertapy:select-department', onCustomSelect);
    };
  }, [handleSelectDepartment]);

  const handleInspectPoint = useCallback(
    async (lat: number, lon: number) => {
      const nearestId = await inspectPoint(lat, lon);
      if (nearestId) setSelectedDeptId(nearestId);
    },
    [inspectPoint]
  );

  const handleOpenAlarmDispatch = useCallback((targetDeptId = 'all') => {
    setAlarmTargetDeptId(targetDeptId);
    setIsAlarmModalOpen(true);
  }, []);

  const handleTriggerInstall = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowInstallGuide(true);
    }
  };

  const handleTriggerSimulation = (scenario: SimulationScenario | null) => {
    if (!allowSimulation) return;
    if (!scenario) {
      triggerSimulation(null);
      setToastNotice(null);
      return;
    }
    setForecastHourOffset(0);
    clearCustomPoint();
    resetSimCooldowns(scenario);
    triggerSimulation(scenario);
  };

  const sortedDepartments = useMemo(() => {
    return [...departments].sort((a, b) => {
      const diff = SEVERITY_RANK[b.overallSeverity] - SEVERITY_RANK[a.overallSeverity];
      if (diff !== 0) return diff;
      return (b.windGusts ?? 0) - (a.windGusts ?? 0);
    });
  }, [departments]);

  const selectedDept = useMemo(() => {
    if (projectedCustomPoint) return projectedCustomPoint;
    return departments.find((d) => d.department.id === selectedDeptId) ?? departments[0] ?? null;
  }, [projectedCustomPoint, departments, selectedDeptId]);

  const activeAlertsCount = useMemo(
    () =>
      departments.filter(
        (d) => d.overallSeverity !== 'normal' && d.overallSeverity !== 'sin_datos'
      ).length,
    [departments]
  );

  const extremeMonitoredDepts = useMemo(
    () =>
      departments.filter(
        (d) =>
          d.overallSeverity === 'extremo' &&
          prefs.monitoredDepartmentIds.includes(d.department.id)
      ),
    [departments, prefs.monitoredDepartmentIds]
  );

  return (
    <div className="relative min-h-screen bg-[#070B12] text-slate-100 flex flex-col overflow-x-clip">
      <AppHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        sirenPlaying={sirenPlaying}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        pushPermission={pushPermission}
        onStopSiren={() => sirenAudio.stop()}
        onTriggerInstall={handleTriggerInstall}
        onRequestPush={handleRequestPush}
        onToggleSiren={handleToggleSiren}
      />

      <main className="mx-auto w-full max-w-[1440px] min-w-0 flex-1 px-3 sm:px-6 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:py-5 space-y-5">
        <AppStatusBanners
          staleWarning={staleWarning}
          staleAlertsBanner={staleAlertsBanner}
          isOnline={isOnline}
          sirenBlocked={sirenBlocked}
          onUnlockAudio={() => sirenAudio.unlockAudio()}
          extremeMonitoredDepts={extremeMonitoredDepts}
          advanceWarnings={advanceWarnings}
          onInspectAdvanceWarning={(deptId, leadHours) => {
            handleSelectDepartment(deptId);
            setActiveTab('radar');
            if (leadHours <= 12) {
              setForecastHourOffset(leadHours);
            }
          }}
          sirenPlaying={sirenPlaying}
          simulation={simulation}
          onOpenProtocols={() => setActiveTab('protocolos')}
          onStopSiren={() => sirenAudio.stop()}
          onToggleSiren={handleToggleSiren}
          toastNotice={toastNotice}
          onCloseToast={() => setToastNotice(null)}
          errorMsg={errorMsg}
          onRetry={() => loadLiveTelemetry(true)}
          pointError={pointError}
          onDismissPointError={clearPointError}
        />

        <WorkspaceRibbon
          activeTab={activeTab}
          departmentsCount={departments.length}
          lastUpdated={lastUpdated}
          modelRunTime={rawWeather[0]?.modelRunTime}
          activeAlertsCount={activeAlertsCount}
          forecastHourOffset={forecastHourOffset}
          allowSimulation={allowSimulation}
          simulation={simulation}
          onTriggerSimulation={handleTriggerSimulation}
          onOpenAlarmDispatch={() => handleOpenAlarmDispatch('all')}
          onOpenRiskAudit={() => setIsRiskAuditModalOpen(true)}
          isInstalled={isInstalled}
          onTriggerInstall={handleTriggerInstall}
          loading={loading}
          onRefresh={() => loadLiveTelemetry(true)}
        />

        {loading && departments.length === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 min-w-0 h-[380px] sm:h-[480px] rounded-xl border border-slate-800 bg-[#0B111C] animate-pulse motion-reduce:animate-none" />
            <div className="lg:col-span-4 min-w-0 h-[380px] sm:h-[480px] rounded-xl border border-slate-800 bg-[#0B111C] animate-pulse motion-reduce:animate-none" />
          </div>
        ) : (
          <div className="min-w-0">
            {selectedDept && (
              <div
                role="tabpanel"
                id="panel-radar"
                aria-labelledby="tab-radar"
                hidden={activeTab !== 'radar'}
                aria-hidden={activeTab !== 'radar'}
                className={activeTab === 'radar' ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start' : 'hidden'}
              >
                <div className="lg:col-span-8 min-w-0 space-y-6">
                  <Suspense fallback={<RadarSkeleton />}>
                    <ParaguayRadarMap
                      departments={departments}
                      selectedDeptId={selectedDeptId}
                      onSelectDept={handleSelectDepartment}
                      customPoint={projectedCustomPoint}
                      onInspectPoint={handleInspectPoint}
                      loadingPoint={loadingPoint}
                      radarData={radarData}
                      radarError={radarError}
                      radarLoading={radarLoading}
                      onRetryRadar={retryRadar}
                      windThreshold={prefs.windGustThresholdKmh}
                      rainThreshold={prefs.rainThresholdMmh}
                      heatThreshold={prefs.heatThresholdC}
                      uvThreshold={prefs.uvThreshold}
                      aqiThreshold={prefs.aqiThreshold}
                      forecastHourOffset={forecastHourOffset}
                      onForecastHourChange={setForecastHourOffset}
                      isVisible={activeTab === 'radar'}
                    />
                  </Suspense>

                  <HourlyTelemetryChart
                    hourly={selectedDept.hourly}
                    daily={selectedDept.daily}
                    windThreshold={prefs.windGustThresholdKmh}
                    rainThreshold={prefs.rainThresholdMmh}
                    departmentName={selectedDept.department.name}
                    selectedHourOffset={forecastHourOffset}
                    onSelectHourOffset={setForecastHourOffset}
                  />
                </div>

                <DepartmentInspectorPanel
                  selectedDept={selectedDept}
                  departments={departments}
                  sortedDepartments={sortedDepartments}
                  selectedDeptId={selectedDeptId}
                  customPoint={customPoint}
                  forecastHourOffset={forecastHourOffset}
                  prefs={prefs}
                  upcomingWarning={upcomingRiskByDept[selectedDept.department.id] ?? null}
                  onJumpToForecastHour={setForecastHourOffset}
                  onSelectDepartment={handleSelectDepartment}
                  onClearCustomPoint={clearCustomPoint}
                  onOpenAlarmDispatch={handleOpenAlarmDispatch}
                />
              </div>
            )}

            {activeTab !== 'radar' && (
              <div
                role="tabpanel"
                id={`panel-${activeTab}`}
                aria-labelledby={`tab-${activeTab}`}
                className="min-w-0"
              >
                {activeTab === 'alertas' && (
                  <AlertsTableView
                    departments={departments}
                    sortedDepartments={sortedDepartments}
                    upcomingRiskByDept={upcomingRiskByDept}
                    onSelectDepartmentAndViewRadar={(id) => {
                      handleSelectDepartment(id);
                      setActiveTab('radar');
                    }}
                  />
                )}

                {activeTab === 'protocolos' && (
                  <SafetyProtocolsView onOpenRiskAudit={() => setIsRiskAuditModalOpen(true)} />
                )}

                {activeTab === 'notificaciones' && (
                  <NotificationSettingsPanel
                    prefs={prefs}
                    onUpdatePrefs={updatePreferences}
                    pushPermission={pushPermission}
                    backgroundPushStatus={backgroundPushStatus}
                    onToggleBackgroundPush={handleToggleBackgroundPush}
                    onRequestPush={handleRequestPush}
                    onSendTestPush={handleSendTestPush}
                    onOpenAlarmDispatch={() => handleOpenAlarmDispatch('all')}
                    onOpenRiskAudit={() => setIsRiskAuditModalOpen(true)}
                    sirenPlaying={sirenPlaying}
                    onToggleTestSiren={handleToggleSiren}
                    alertLog={alertLog}
                    onClearLog={clearAlertLog}
                    isPWAInstalled={isInstalled}
                    canDirectInstall={isInstallable}
                    onTriggerInstall={handleTriggerInstall}
                    rawWeather={rawWeather}
                    radarData={radarData}
                    cloudPrefsReady={cloudPrefsReady}
                    cloudPrefsError={cloudPrefsError}
                    cloudPushSubsCount={cloudPushSubsCount}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800/80 py-3 px-4 mb-16 md:mb-0 text-center text-[11px] text-slate-400">
        AlertaPy · Satélite GOES-19 (SSEC RealEarth, UW-Madison) · Radar RainViewer ·{' '}
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-slate-600 hover:text-slate-200"
        >
          Open-Meteo (CC BY 4.0)
        </a>{' '}
        · Mapa Esri, HERE, Garmin, © OSM · Leaflet · En caso de cables caídos llame al 160 (ANDE) o al 911
      </footer>

      <div
        role="tablist"
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 min-h-16 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] border-t border-slate-800 bg-[#070B12]/95 backdrop-blur-md"
      >
        {([
          { id: 'radar', label: 'Radar', icon: Radar },
          { id: 'alertas', label: 'Alertas', icon: AlertTriangle },
          { id: 'protocolos', label: 'Riesgos', icon: Zap },
          { id: 'notificaciones', label: 'Ajustes', icon: SlidersHorizontal },
        ] as const).map((tab, idx, arr) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`mobile-tab-${tab.id}`}
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => {
                let nextIdx = -1;
                if (e.key === 'ArrowRight') nextIdx = (idx + 1) % arr.length;
                else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + arr.length) % arr.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = arr.length - 1;
                if (nextIdx !== -1) {
                  e.preventDefault();
                  const next = arr[nextIdx];
                  setActiveTab(next.id);
                  document.getElementById(`mobile-tab-${next.id}`)?.focus();
                }
              }}
              className={`flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer ${
                active ? 'text-cyan-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="mt-1 text-[11px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <InstallGuideModal isOpen={showInstallGuide} isIOS={isIOS} onClose={() => setShowInstallGuide(false)} />

      <AlarmDispatchModal
        isOpen={isAlarmModalOpen}
        onClose={() => setIsAlarmModalOpen(false)}
        departments={departments}
        defaultDepartmentId={alarmTargetDeptId}
        onDispatchAlarm={handleDispatchAlarm}
        sirenTone={prefs.sirenTone}
      />

      <RiskAuditModal isOpen={isRiskAuditModalOpen} onClose={() => setIsRiskAuditModalOpen(false)} />
    </div>
  );
}

export default App;
