import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebaseClient';
import {
  buildAlertHistoryDoc,
  buildPreferencesDoc,
  buildPushSubscriptionDoc,
  buildRadarSnapshotDoc,
  buildRealEarthSnapshotDoc,
  buildWeatherSummarySnapshotDoc,
  derivePushSubscriptionId,
  isFreshSnapshot,
  parseAlertHistoryDoc,
  parsePreferencesDoc,
  sanitizeAlertDocId,
  sanitizeRadarSnapshotPayload,
  sanitizeRealEarthSnapshotPayload,
  sanitizeWeatherSummaryPayload,
  type PushSubscriptionPayload,
  type WeatherSummarySnapshotRecord,
} from './firestoreSchemaHelpers';
import type { DepartmentWeather, RainViewerData, UserAlertPreferences } from './weatherTypes';
import type { AlertLogItem } from './pushService';

const RADAR_SNAPSHOT_PATH = 'radarSnapshots/latest';
const REALEARTH_SNAPSHOT_PATH = 'realEarthSnapshots/latest';
const WEATHER_SNAPSHOT_PATH = 'weatherSnapshots/latest';

export const SHARED_SNAPSHOT_MAX_AGE_MS = 15 * 60 * 1000;

export interface SharedRadarSnapshotResult {
  data: RainViewerData;
  updatedAtMs: number;
  fresh: boolean;
}

export interface SharedRealEarthSnapshotResult {
  products: Record<string, string[]>;
  updatedAtMs: number;
  fresh: boolean;
}

export interface SharedWeatherSnapshotResult {
  summary: WeatherSummarySnapshotRecord;
  updatedAtMs: number;
  fresh: boolean;
}

export async function fetchSharedRadarSnapshot(): Promise<SharedRadarSnapshotResult | null> {
  try {
    const snap = await getDoc(doc(db, 'radarSnapshots', 'latest'));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const data = sanitizeRadarSnapshotPayload(raw);
    if (!data) return null;
    const updatedAtMs =
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs) ? raw.updatedAtMs : 0;
    return {
      data,
      updatedAtMs,
      fresh: isFreshSnapshot(updatedAtMs, SHARED_SNAPSHOT_MAX_AGE_MS),
    };
  } catch (error) {
    // Public snapshot lookup is an accelerator; log context and gracefully fall back to live API.
    console.warn('No se pudo leer radarSnapshots/latest:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

export async function fetchSharedRealEarthSnapshot(): Promise<SharedRealEarthSnapshotResult | null> {
  try {
    const snap = await getDoc(doc(db, 'realEarthSnapshots', 'latest'));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const products = sanitizeRealEarthSnapshotPayload(raw);
    if (!products) return null;
    const updatedAtMs =
      typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs) ? raw.updatedAtMs : 0;
    return {
      products,
      updatedAtMs,
      fresh: isFreshSnapshot(updatedAtMs, SHARED_SNAPSHOT_MAX_AGE_MS),
    };
  } catch (error) {
    console.warn('No se pudo leer realEarthSnapshots/latest:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

export async function fetchSharedWeatherSummarySnapshot(): Promise<SharedWeatherSnapshotResult | null> {
  try {
    const snap = await getDoc(doc(db, 'weatherSnapshots', 'latest'));
    if (!snap.exists()) return null;
    const summary = sanitizeWeatherSummaryPayload(snap.data());
    if (!summary) return null;
    return {
      summary,
      updatedAtMs: summary.updatedAtMs,
      fresh: isFreshSnapshot(summary.updatedAtMs, SHARED_SNAPSHOT_MAX_AGE_MS),
    };
  } catch (error) {
    console.warn('No se pudo leer weatherSnapshots/latest:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

export async function publishSharedRadarSnapshot(
  radarData: RainViewerData,
  uid: string
): Promise<boolean> {
  const payload = buildRadarSnapshotDoc(radarData, uid);
  if (!payload) return false;
  try {
    await setDoc(doc(db, 'radarSnapshots', 'latest'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, RADAR_SNAPSHOT_PATH);
  }
}

export async function publishSharedRealEarthSnapshot(
  timesMap: Record<string, string[]>,
  uid: string
): Promise<boolean> {
  const payload = buildRealEarthSnapshotDoc(timesMap, uid);
  if (!payload) return false;
  try {
    await setDoc(doc(db, 'realEarthSnapshots', 'latest'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, REALEARTH_SNAPSHOT_PATH);
  }
}

export async function publishSharedWeatherSummarySnapshot(
  weatherList: DepartmentWeather[],
  uid: string
): Promise<boolean> {
  const payload = buildWeatherSummarySnapshotDoc(weatherList, uid);
  if (!payload) return false;
  try {
    await setDoc(doc(db, 'weatherSnapshots', 'latest'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, WEATHER_SNAPSHOT_PATH);
  }
}

export async function fetchUserPreferencesFromCloud(
  uid: string
): Promise<Partial<UserAlertPreferences> | null> {
  const path = `users/${uid}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'preferences'));
    if (!snap.exists()) return null;
    return parsePreferencesDoc(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferencesToCloud(
  uid: string,
  prefs: UserAlertPreferences
): Promise<void> {
  const path = `users/${uid}/settings/preferences`;
  const ref = doc(db, 'users', uid, 'settings', 'preferences');
  const data = buildPreferencesDoc(prefs, uid);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const { ownerId: _ownerId, ...mutableFields } = data;
      await updateDoc(ref, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAlertHistoryFromCloud(uid: string): Promise<AlertLogItem[]> {
  const path = `users/${uid}/alertHistory`;
  try {
    // Avoid composite index requirement (where + orderBy); sort descending on client
    const q = query(
      collection(db, 'users', uid, 'alertHistory'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const rows: Array<{ createdAtMs: number; item: AlertLogItem }> = [];
    snap.forEach((docSnap) => {
      const rawData = docSnap.data();
      const parsed = parseAlertHistoryDoc(docSnap.id, rawData);
      if (!parsed) return;
      const ts = rawData.createdAt as { toMillis?: () => number } | undefined;
      const createdAtMs = typeof ts?.toMillis === 'function' ? ts.toMillis() : 0;
      rows.push({ createdAtMs, item: parsed });
    });
    rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return rows.map((r) => r.item);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function appendAlertHistoryToCloud(uid: string, item: AlertLogItem): Promise<void> {
  const docId = sanitizeAlertDocId(item.id);
  const path = `users/${uid}/alertHistory/${docId}`;
  const payload = buildAlertHistoryDoc(item, uid);
  try {
    await setDoc(doc(db, 'users', uid, 'alertHistory', docId), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearAlertHistoryInCloud(uid: string): Promise<void> {
  const path = `users/${uid}/alertHistory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'alertHistory'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePushSubscriptionToCloud(
  uid: string,
  payload: PushSubscriptionPayload
): Promise<string | null> {
  const clean = buildPushSubscriptionDoc(payload, uid);
  if (!clean) return null;
  const subId = derivePushSubscriptionId(clean.endpoint);
  const path = `users/${uid}/pushSubscriptions/${subId}`;
  const ref = doc(db, 'users', uid, 'pushSubscriptions', subId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const { ownerId: _ownerId, ...mutableFields } = clean;
      await updateDoc(ref, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return subId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removePushSubscriptionFromCloud(
  uid: string,
  endpoint: string
): Promise<void> {
  const subId = derivePushSubscriptionId(endpoint);
  const path = `users/${uid}/pushSubscriptions/${subId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'pushSubscriptions', subId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function countPushSubscriptionsInCloud(uid: string): Promise<number> {
  const path = `users/${uid}/pushSubscriptions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'pushSubscriptions'),
      where('ownerId', '==', uid),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkIsAdminMarker(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists() && snap.data()?.enabled === true;
  } catch {
    return false;
  }
}
