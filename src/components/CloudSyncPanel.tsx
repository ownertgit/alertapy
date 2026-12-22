import React, { useState } from 'react';
import { Cloud, CloudCheck, LogIn, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  publishSharedRadarSnapshot,
  publishSharedRealEarthSnapshot,
  publishSharedWeatherSummarySnapshot,
} from '../services/firestoreSyncService';
import { isQuotaExceededError } from '../services/firebaseClient';
import { getLatestRealEarthTimesMap } from './radar/useRadarTimestamps';
import type { DepartmentWeather, RainViewerData } from '../services/weatherTypes';
import { formatParaguayTime } from '../lib/paraguayTime';

interface CloudSyncPanelProps {
  rawWeather: DepartmentWeather[];
  radarData: RainViewerData | null;
  cloudPrefsReady: boolean;
  cloudPrefsError: string | null;
  cloudPushSubsCount: number;
}

const QUOTA_UPGRADE_URL =
  'https://console.firebase.google.com/project/khaki-balm-2g33w/firestore/databases/ai-studio-remixalertapy-56a5870e-b990-4791-ba2d-75e440408a6a/data?openUpgradeDialog=true';

export const CloudSyncPanel: React.FC<CloudSyncPanelProps> = ({
  rawWeather,
  radarData,
  cloudPrefsReady,
  cloudPrefsError,
  cloudPushSubsCount,
}) => {
  const {
    authReady,
    user,
    isVerified,
    isAdmin,
    signingIn,
    authError,
    signInWithGoogle,
    signOutUser,
  } = useFirebase();

  const [publishing, setPublishing] = useState(false);
  const [publishNotice, setPublishNotice] = useState<{
    ok: boolean;
    message: string;
    isQuota?: boolean;
  } | null>(null);

  const handlePublishSnapshots = async () => {
    if (!user || !isAdmin) return;
    setPublishing(true);
    setPublishNotice(null);
    try {
      const results: string[] = [];
      if (radarData && radarData.frames.length > 0) {
        const ok = await publishSharedRadarSnapshot(radarData, user.uid);
        if (ok) results.push('Radar');
      }
      const realEarthMap = getLatestRealEarthTimesMap();
      if (Object.keys(realEarthMap).length > 0) {
        const ok = await publishSharedRealEarthSnapshot(realEarthMap, user.uid);
        if (ok) results.push('GOES-19');
      }
      if (rawWeather.length > 0) {
        const ok = await publishSharedWeatherSummarySnapshot(rawWeather, user.uid);
        if (ok) results.push(`Clima (${rawWeather.length} dptos)`);
      }
      if (results.length === 0) {
        setPublishNotice({
          ok: false,
          message: 'Aún no hay datos cargados para publicar en Firestore.',
        });
      } else {
        setPublishNotice({
          ok: true,
          message: `Publicado en Firestore (${formatParaguayTime(Date.now())}): ${results.join(', ')}.`,
        });
      }
    } catch (err) {
      const quota = isQuotaExceededError(err);
      setPublishNotice({
        ok: false,
        isQuota: quota,
        message: quota
          ? 'Cuota diaria gratuita de Firestore alcanzada. Se restablece a medianoche (hora del Pacífico).'
          : 'No se pudo publicar el snapshot en Firestore.',
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 shrink-0">
            {user && isVerified ? (
              <CloudCheck className="h-5 w-5 text-cyan-300" />
            ) : (
              <Cloud className="h-5 w-5 text-cyan-300" />
            )}
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-100">
              Nube Firestore y Sincronización
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Los snapshots compartidos aceleran la carga inicial del radar y satélite. Iniciá sesión con Google para sincronizar preferencias, historial y dispositivos Web Push entre equipos.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!authReady ? (
            <span className="text-xs text-slate-400">Verificando...</span>
          ) : user ? (
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="min-h-[40px] flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="min-h-[40px] flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              {signingIn ? 'Conectando...' : 'Ingresar con Google'}
            </button>
          )}
        </div>
      </div>

      {authError && (
        <p className="text-xs text-rose-300 bg-rose-950/30 border border-rose-500/30 rounded-lg px-3 py-2">
          {authError}
        </p>
      )}

      {user && (
        <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-semibold text-slate-100 truncate">
              {user.displayName || user.email || 'Usuario conectado'}
            </p>
            <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                {!isVerified
                  ? 'Verificá tu correo en Google para sincronizar'
                  : cloudPrefsReady
                  ? 'Preferencias e historial sincronizados'
                  : 'Sincronizando...'}
              </span>
              <span>·</span>
              <span>Dispositivos Push registrados: {cloudPushSubsCount}</span>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 text-cyan-300 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </span>
              )}
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={publishing}
              onClick={() => void handlePublishSnapshots()}
              className="min-h-[38px] flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${publishing ? 'animate-spin' : ''}`} />
              {publishing ? 'Publicando...' : 'Publicar Snapshot Ahora'}
            </button>
          )}
        </div>
      )}

      {cloudPrefsError && (
        <p className="text-xs text-amber-200 bg-amber-950/30 border border-amber-500/30 rounded-lg px-3 py-2">
          {cloudPrefsError}
        </p>
      )}

      {publishNotice && (
        <p
          className={`text-xs rounded-lg px-3 py-2 border ${
            publishNotice.ok
              ? 'text-emerald-200 bg-emerald-950/30 border-emerald-500/30'
              : 'text-amber-200 bg-amber-950/30 border-amber-500/30'
          }`}
        >
          {publishNotice.message}{' '}
          {publishNotice.isQuota && (
            <a
              href={QUOTA_UPGRADE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-medium"
            >
              Ver cuota en Firebase
            </a>
          )}
        </p>
      )}

      <p className="text-[11px] text-slate-400 leading-relaxed">
        Nota técnica: Firestore guarda y distribuye los datos rápido, pero no ejecuta tareas automáticas por sí solo. Para actualizar snapshots y despachar alertas Web Push cada 2–5 min con la app cerrada, conectá un cron de servidor (ver <code className="text-slate-300">docs/FIREBASE_CRON_SYNC.md</code>).
      </p>
    </section>
  );
};
