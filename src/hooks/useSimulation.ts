import { useCallback, useMemo, useState } from 'react';
import {
  ALLOW_SIMULATION,
  applySimulationScenario,
  type DepartmentWeather,
  type SimulationScenario,
  type UserAlertPreferences,
} from '../services/weatherService';
import { sirenAudio } from '../services/sirenAudio';

export { ALLOW_SIMULATION };

export function useSimulation(
  baseDepartments: DepartmentWeather[],
  selectedDeptId: string,
  prefs: UserAlertPreferences
) {
  const [simulation, setSimulation] = useState<SimulationScenario | null>(null);

  const triggerSimulation = useCallback((scenario: SimulationScenario | null) => {
    if (!ALLOW_SIMULATION) return;
    if (!scenario) {
      setSimulation(null);
      sirenAudio.stop();
      return;
    }
    setSimulation(scenario);
  }, []);

  const simulatedDepartments = useMemo(() => {
    if (!ALLOW_SIMULATION || !simulation || baseDepartments.length === 0) {
      return baseDepartments;
    }
    return applySimulationScenario(baseDepartments, simulation, selectedDeptId, prefs);
  }, [baseDepartments, simulation, selectedDeptId, prefs]);

  return {
    allowSimulation: ALLOW_SIMULATION,
    simulation: ALLOW_SIMULATION ? simulation : null,
    triggerSimulation,
    simulatedDepartments,
  };
}
