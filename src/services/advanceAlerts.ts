import { PARAGUAY_TZ_LABEL } from '../lib/paraguayTime';
import { SEVERITY_RANK } from '../lib/severity';
import { projectDepartmentWeatherAtHour } from './openMeteoClient';
import { buildPersonalizedAlertMessage } from './pushService';
import type {
  AdvanceWarningSummary,
  DepartmentWeather,
  HazardType,
  UserAlertPreferences,
} from './weatherTypes';

export interface AdvanceWarningOptions {
  minLeadHours?: number;
  maxLeadHours?: number;
  requireMonitored?: boolean;
}

export function findUpcomingDepartmentRisk(
  dw: DepartmentWeather,
  prefs: UserAlertPreferences,
  options: AdvanceWarningOptions = {}
): AdvanceWarningSummary | null {
  if (!prefs.advanceAlertsEnabled) return null;
  const requireMonitored = options.requireMonitored ?? true;
  if (requireMonitored && !prefs.monitoredDepartmentIds.includes(dw.department.id)) {
    return null;
  }
  if (!dw.hourly || dw.hourly.length < 3) return null;

  const minLeadHours = Math.max(2, options.minLeadHours ?? 2);
  const configuredLead = Math.max(2, Math.min(24, prefs.advanceLeadHours || 12));
  const maxLeadHours = Math.min(
    options.maxLeadHours ?? configuredLead,
    dw.hourly.length - 1
  );
  if (maxLeadHours < minLeadHours) return null;

  const evalPrefs: UserAlertPreferences = requireMonitored
    ? prefs
    : {
        ...prefs,
        monitoredDepartmentIds: [...prefs.monitoredDepartmentIds, dw.department.id],
      };

  const currentMsg = buildPersonalizedAlertMessage(dw, evalPrefs);
  const activeTypes = new Set<HazardType>(currentMsg?.matchedHazardTypes ?? []);
  const currentRank = currentMsg ? SEVERITY_RANK[dw.overallSeverity] : 0;

  let best: AdvanceWarningSummary | null = null;
  let bestRank = -1;

  for (let h = minLeadHours; h <= maxLeadHours; h++) {
    const projected = projectDepartmentWeatherAtHour(dw, h, evalPrefs);
    const projMsg = buildPersonalizedAlertMessage(projected, evalPrefs);
    if (!projMsg) continue;

    const projRank = SEVERITY_RANK[projected.overallSeverity];
    const escalated = projRank > currentRank;

    const newIndices: number[] = [];
    for (let i = 0; i < projMsg.matchedHazardTypes.length; i++) {
      const hType = projMsg.matchedHazardTypes[i];
      if (!activeTypes.has(hType) || escalated) {
        newIndices.push(i);
      }
    }
    if (newIndices.length === 0) continue;

    if (projRank > bestRank) {
      bestRank = projRank;
      const arrivalTime = dw.hourly[h]?.time ?? `+${h}h`;
      const filteredHazards = newIndices.map((idx) => projMsg.matchedHazards[idx]);
      const filteredTypes = Array.from(
        new Set(newIndices.map((idx) => projMsg.matchedHazardTypes[idx]))
      );
      const simPrefix = dw.isSimulated ? '[SIMULACRO] ' : '';
      const sevLabel =
        projected.overallSeverity === 'extremo'
          ? 'AVISO ANTICIPADO CRÍTICO'
          : 'AVISO ANTICIPADO';

      best = {
        departmentId: dw.department.id,
        departmentName: dw.department.name,
        leadHours: h,
        arrivalTime,
        severity: projected.overallSeverity,
        matchedHazards: filteredHazards,
        matchedHazardTypes: filteredTypes,
        title: `${simPrefix}${sevLabel} (en ${h}h · ${arrivalTime} ${PARAGUAY_TZ_LABEL}) · ${dw.department.name}`,
        body: `${simPrefix}Pronóstico para las ${arrivalTime} ${PARAGUAY_TZ_LABEL} (dentro de ${h} h): ${filteredHazards.join(' · ')}. Prepárese con anticipación.`,
      };
    }
  }

  return best;
}
