import { useEffect, useRef, useState } from 'react';
import { sanitizePreferences } from './usePreferences';
import type { UserAlertPreferences } from '../services/weatherTypes';
import {
  fetchUserPreferencesFromCloud,
  saveUserPreferencesToCloud,
} from '../services/firestoreSyncService';
import { isQuotaExceededError } from '../services/firebaseClient';

const CLOUD_SAVE_DEBOUNCE_MS = 1200;

export function useCloudPreferencesSync(
  cloudUid: string | null,
  prefs: UserAlertPreferences,
  updatePrefs: (next: UserAlertPreferences) => void
) {
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const skipNextSaveRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!cloudUid) return;
    let cancelled = false;
    void fetchUserPreferencesFromCloud(cloudUid)
      .then((cloudPrefs) => {
        if (cancelled) return;
        if (cloudPrefs) {
          skipNextSaveRef.current = true;
          updatePrefs(sanitizePreferences({ ...prefs, ...cloudPrefs }));
        }
        setSyncError(null);
        setHydratedUid(cloudUid);
      })
      .catch((err) => {
        if (cancelled) return;
        setHydratedUid(null);
        setSyncError(
          isQuotaExceededError(err)
            ? 'Cuota diaria de Firestore alcanzada.'
            : 'No se pudieron cargar tus preferencias desde la nube.'
        );
      });
    return () => {
      cancelled = true;
    };
    // Intentionally run only when the signed-in cloudUid changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudUid]);

  useEffect(() => {
    if (!cloudUid || hydratedUid !== cloudUid) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void saveUserPreferencesToCloud(cloudUid, prefs)
        .then(() => setSyncError(null))
        .catch((err) => {
          setSyncError(
            isQuotaExceededError(err)
              ? 'Cuota diaria de Firestore alcanzada.'
              : 'No se pudo guardar en la nube; los cambios siguen locales.'
          );
        });
    }, CLOUD_SAVE_DEBOUNCE_MS);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [cloudUid, hydratedUid, prefs]);

  return {
    cloudPrefsReady: Boolean(cloudUid && hydratedUid === cloudUid),
    cloudPrefsError: cloudUid ? syncError : null,
  };
}
