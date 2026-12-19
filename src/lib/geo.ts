export interface GeoPoint {
  lat: number;
  lon: number;
}

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function findNearestDepartment<T extends GeoPoint>(
  lat: number,
  lon: number,
  items: readonly T[]
): T | null {
  if (items.length === 0) return null;
  let nearest = items[0];
  let minKm = haversineDistanceKm(lat, lon, nearest.lat, nearest.lon);
  for (let i = 1; i < items.length; i++) {
    const candidate = items[i];
    const km = haversineDistanceKm(lat, lon, candidate.lat, candidate.lon);
    if (km < minKm) {
      minKm = km;
      nearest = candidate;
    }
  }
  return nearest;
}
