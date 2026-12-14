export function validateOpenMeteoResponse(
  data: unknown,
  expectedCount: number
): Record<string, unknown>[] {
  if (!data || typeof data !== 'object') {
    throw new Error('Respuesta inválida de Open-Meteo: se esperaba un objeto o arreglo JSON.');
  }

  if (!Array.isArray(data) && (data as Record<string, unknown>).error === true) {
    const reason = (data as Record<string, unknown>).reason;
    throw new Error(
      typeof reason === 'string' && reason.trim()
        ? `Open-Meteo rechazó la consulta: ${reason}`
        : 'Open-Meteo devolvió un error en la consulta.'
    );
  }

  const list = Array.isArray(data) ? data : [data];
  if (list.length !== expectedCount) {
    throw new Error(
      `Respuesta incompleta de Open-Meteo: se esperaban ${expectedCount} puntos y se recibieron ${list.length}.`
    );
  }

  const validated: Record<string, unknown>[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`Respuesta incompleta de Open-Meteo en el punto #${i + 1}.`);
    }
    const rec = item as Record<string, unknown>;
    if (rec.error === true) {
      const reason = typeof rec.reason === 'string' ? rec.reason : 'error interno';
      throw new Error(`Open-Meteo reportó error en el punto #${i + 1}: ${reason}`);
    }

    const current = rec.current;
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
      throw new Error(`Respuesta incompleta de Open-Meteo: falta bloque "current" en el punto #${i + 1}.`);
    }
    const currRec = current as Record<string, unknown>;
    const hasCurrentMetrics =
      typeof currRec.time === 'string' &&
      ('temperature_2m' in currRec ||
        'pressure_msl' in currRec ||
        'wind_speed_10m' in currRec ||
        'weather_code' in currRec);
    if (!hasCurrentMetrics) {
      throw new Error(`Respuesta incompleta de Open-Meteo: campos actuales insuficientes en punto #${i + 1}.`);
    }

    const hourly = rec.hourly as Record<string, unknown> | undefined;
    if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
      throw new Error(`Respuesta incompleta de Open-Meteo: falta serie horaria en punto #${i + 1}.`);
    }

    const daily = rec.daily as Record<string, unknown> | undefined;
    if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
      throw new Error(`Respuesta incompleta de Open-Meteo: falta pronóstico diario en punto #${i + 1}.`);
    }

    validated.push(rec);
  }

  return validated;
}
