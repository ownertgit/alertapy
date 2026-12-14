import type { DepartmentWeather, SimulationScenario, UserAlertPreferences } from './weatherTypes';
import { evaluateDepartmentHazards } from './hazardEvaluator';

export const ALLOW_SIMULATION =
  typeof import.meta !== 'undefined' &&
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ALLOW_SIMULATION === 'true';

export function applySimulationScenario(
  baseList: DepartmentWeather[],
  scenario: SimulationScenario,
  targetDeptId: string,
  prefs: UserAlertPreferences
): DepartmentWeather[] {
  if (!ALLOW_SIMULATION) {
    return baseList;
  }

  const neighborMap: Record<string, string[]> = {
    asuncion: ['central', 'limpio', 'presidente_hayes', 'cordillera', 'paraguari'],
    central: ['asuncion', 'limpio', 'paraguari', 'cordillera', 'presidente_hayes'],
    limpio: ['asuncion', 'central', 'presidente_hayes', 'cordillera'],
    alto_parana: ['caaguazu', 'canindeyu', 'itapua'],
    itapua: ['misiones', 'caazapa', 'alto_parana'],
  };
  const adjacent = neighborMap[targetDeptId] ?? ['central', 'asuncion', 'limpio', 'cordillera'];

  return baseList.map((entry) => {
    const isTarget = entry.department.id === targetDeptId;
    const isAdjacent = adjacent.includes(entry.department.id);
    if (!isTarget && !isAdjacent) return entry;

    const factor = isTarget ? 1 : 0.68;
    let patch: Partial<DepartmentWeather> = {};

    if (scenario === 'ciclon_baja_presion') {
      patch = {
        weatherCode: 99,
        weatherLabel: isTarget
          ? 'Ciclón subtropical / Baja presión profunda'
          : 'Banda externa de lluvias y vientos ciclónicos',
        temperature: isTarget ? 33.5 : 29.0,
        apparentTemperature: isTarget ? 39.0 : 33.0,
        relativeHumidity: 92,
        dewPoint: isTarget ? 24.5 : 22.0,
        precipitation: isTarget ? 42.0 : 19.5,
        rain: isTarget ? 42.0 : 19.5,
        windSpeed: isTarget ? 78 : 52,
        windGusts: isTarget ? 124 : 84,
        surfacePressure: isTarget ? 988 : 998,
        pressureMsl: isTarget ? 990 : 999,
        cape: isTarget ? 3400 : 2200,
        visibilityKm: isTarget ? 0.9 : 3.2,
        uvIndex: 1.5,
        cloudCover: 100,
        cloudCoverLow: 95,
        cloudCoverMid: 98,
        cloudCoverHigh: 90,
      };
    } else if (scenario === 'tornado_supercelda') {
      patch = {
        weatherCode: 96,
        weatherLabel: isTarget
          ? 'Supercelda rotativa con riesgo estimado de tornado y granizo'
          : 'Tormenta severa adyacente con ráfagas rotativas',
        temperature: isTarget ? 31.0 : 28.5,
        apparentTemperature: isTarget ? 37.5 : 32.0,
        relativeHumidity: 88,
        dewPoint: 23.0,
        precipitation: isTarget ? 65.0 : 28.0,
        rain: isTarget ? 65.0 : 28.0,
        windSpeed: isTarget ? 95 : 60,
        windGusts: isTarget ? 155 : 98,
        surfacePressure: isTarget ? 982 : 995,
        pressureMsl: isTarget ? 984 : 996,
        cape: isTarget ? 4200 : 2800,
        visibilityKm: isTarget ? 0.4 : 2.5,
        uvIndex: 1.0,
        cloudCover: 100,
        cloudCoverLow: 100,
      };
    } else if (scenario === 'raudal_electrocucion') {
      patch = {
        weatherCode: 95,
        weatherLabel: isTarget
          ? 'Lluvia torrencial con raudales críticos e inundación'
          : 'Lluvia persistente y raudales urbanos',
        temperature: isTarget ? 24.0 : 25.5,
        apparentTemperature: isTarget ? 24.0 : 25.5,
        relativeHumidity: 98,
        dewPoint: 23.8,
        precipitation: isTarget ? 88.0 : 35.0,
        rain: isTarget ? 88.0 : 35.0,
        windSpeed: isTarget ? 45 : 30,
        windGusts: isTarget ? 72 : 48,
        surfacePressure: 1004,
        pressureMsl: 1006,
        cape: 1200,
        visibilityKm: isTarget ? 1.2 : 3.5,
        uvIndex: 0.8,
        cloudCover: 100,
      };
    } else if (scenario === 'rafagas_sur') {
      patch = {
        weatherCode: 82,
        weatherLabel: isTarget
          ? 'Frente frío sur con ráfagas huracanadas y chaparrones'
          : 'Vientos fuertes del sur y descenso brusco',
        temperature: isTarget ? 18.5 : 21.0,
        apparentTemperature: isTarget ? 15.0 : 18.5,
        relativeHumidity: 70,
        dewPoint: 13.0,
        precipitation: isTarget ? 16.0 : 6.0,
        rain: isTarget ? 16.0 : 6.0,
        windSpeed: isTarget ? 68 : 45,
        windGusts: isTarget ? 112 : 75,
        surfacePressure: 1018,
        pressureMsl: 1020,
        cape: 400,
        visibilityKm: 7.0,
        uvIndex: 3.0,
        cloudCover: 85,
      };
    } else if (scenario === 'ola_calor_uv') {
      patch = {
        weatherCode: 0,
        weatherLabel: 'Calor extremo y radiación solar extrema',
        temperature: isTarget ? 43.5 : 40.5,
        apparentTemperature: isTarget ? 51.0 : 47.0,
        relativeHumidity: 32,
        dewPoint: 22.0,
        precipitation: 0,
        rain: 0,
        windSpeed: 14,
        windGusts: 25,
        surfacePressure: 1010,
        pressureMsl: 1012,
        cape: 2100,
        visibilityKm: 10.0,
        uvIndex: isTarget ? 13.8 : 11.5,
        cloudCover: 2,
      };
    } else if (scenario === 'humo_incendios') {
      patch = {
        weatherCode: 45,
        weatherLabel: 'Humo denso por incendios / Calidad de aire peligrosa',
        temperature: isTarget ? 38.0 : 36.0,
        apparentTemperature: isTarget ? 43.0 : 40.0,
        relativeHumidity: 38,
        dewPoint: 20.0,
        precipitation: 0,
        rain: 0,
        windSpeed: 22,
        windGusts: 38,
        surfacePressure: 1011,
        pressureMsl: 1013,
        cape: 900,
        visibilityKm: isTarget ? 0.8 : 2.0,
        uvIndex: 6.0,
        cloudCover: 15,
      };
    }

    const mergedRaw = {
      ...entry,
      ...patch,
      temperature:
        patch.temperature != null
          ? patch.temperature * factor + (1 - factor) * (entry.temperature ?? 28)
          : entry.temperature,
      apparentTemperature:
        patch.apparentTemperature != null
          ? patch.apparentTemperature * factor + (1 - factor) * (entry.apparentTemperature ?? 30)
          : entry.apparentTemperature,
      precipitation:
        patch.precipitation != null ? patch.precipitation * factor : entry.precipitation,
      windGusts:
        patch.windGusts != null ? patch.windGusts * factor + (1 - factor) * 20 : entry.windGusts,
      isSimulated: true,
    };

    return evaluateDepartmentHazards(mergedRaw, prefs);
  });
}
