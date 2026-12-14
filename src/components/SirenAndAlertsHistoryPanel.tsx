import React from 'react';
import { ShieldAlert, Volume2, VolumeX } from 'lucide-react';
import type { UserAlertPreferences } from '../services/weatherService';
import type { AlertLogItem } from '../services/pushService';

interface SirenAndAlertsHistoryPanelProps {
  prefs: UserAlertPreferences;
  onUpdatePrefs: (next: UserAlertPreferences) => void;
  sirenPlaying: boolean;
  onToggleTestSiren: () => void;
  alertLog: AlertLogItem[];
  onClearLog: () => void;
}

export const SirenAndAlertsHistoryPanel: React.FC<SirenAndAlertsHistoryPanelProps> = ({
  prefs,
  onUpdatePrefs,
  sirenPlaying,
  onToggleTestSiren,
  alertLog,
  onClearLog,
}) => {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-[200px]">
            <h3 className="text-base font-semibold text-slate-100">
              Alerta Sonora Tipo Sirena
            </h3>
            <p className="text-xs text-slate-400">
              Sirena de defensa civil sintetizada localmente para avisar ante peligro extremo.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTestSiren}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sirenPlaying
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
            }`}
          >
            {sirenPlaying ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            {sirenPlaying ? 'Detener Sirena' : 'Probar Sirena'}
          </button>
        </div>

        <div className="space-y-3 pt-1">
          <label className="flex items-center justify-between gap-3 text-sm text-slate-200 cursor-pointer">
            <span>Habilitar sirena sonora de emergencia</span>
            <input
              type="checkbox"
              checked={prefs.sirenEnabled}
              onChange={(e) =>
                onUpdatePrefs({ ...prefs, sirenEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-rose-500 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between gap-3 text-sm text-slate-200 cursor-pointer">
            <span>Disparar sirena automáticamente en Nivel Extremo</span>
            <input
              type="checkbox"
              checked={prefs.autoSirenOnExtreme}
              disabled={!prefs.sirenEnabled}
              onChange={(e) =>
                onUpdatePrefs({ ...prefs, autoSirenOnExtreme: e.target.checked })
              }
              className="h-4 w-4 accent-rose-500 cursor-pointer disabled:opacity-50"
            />
          </label>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-400">Tono de sirena</span>
            <div className="grid grid-cols-1 gap-2">
              {[
                {
                  id: 'defensa_civil' as const,
                  name: 'Defensa Civil (Bip-Bop Hi-Lo)',
                  desc: 'Tono alternado clásico de emergencia ciudadana.',
                },
                {
                  id: 'tornado_wail' as const,
                  name: 'Sirena Tornado / Turbonada',
                  desc: 'Ulular ascendente y descendente continuo de alta penetración.',
                },
                {
                  id: 'pulso_electrico' as const,
                  name: 'Pulso Crítico Electrocución / Raudal',
                  desc: 'Ráfagas triples de alerta rápida para peligro eléctrico inmediato.',
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={prefs.sirenTone === opt.id}
                  onClick={() => onUpdatePrefs({ ...prefs, sirenTone: opt.id })}
                  className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                    prefs.sirenTone === opt.id
                      ? 'border-rose-500/60 bg-rose-500/10 text-slate-100'
                      : 'border-slate-800 bg-[#070B12] text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-100">{opt.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="siren-vol" className="text-slate-300">
                Volumen de sirena
              </label>
              <span className="font-mono text-slate-300">{Math.round(prefs.sirenVolume * 100)}%</span>
            </div>
            <input
              id="siren-vol"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={prefs.sirenVolume}
              onChange={(e) =>
                onUpdatePrefs({ ...prefs, sirenVolume: Number(e.target.value) })
              }
              className="w-full accent-rose-500 cursor-pointer"
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Historial de Alertas Emitidas
          </h3>
          {alertLog.length > 0 && (
            <button
              type="button"
              onClick={onClearLog}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Limpiar
            </button>
          )}
        </div>

        {alertLog.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
            <ShieldAlert className="mx-auto mb-2 h-5 w-5 text-slate-600" />
            Aún no se registraron avisos en esta sesión. Puede usar «Probar Alarma en este Dispositivo» para verificar el flujo completo.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {alertLog.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-800 bg-[#070B12] p-3 text-xs space-y-1"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <span className="font-semibold text-slate-100 min-w-0 break-words">{item.title}</span>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">{item.timestamp}</span>
                </div>
                <p className="text-slate-300 leading-relaxed break-words">{item.body}</p>
                <div className="text-[11px] text-slate-500">
                  {item.pushDispatched ? 'Aviso enviado' : 'Aviso en pantalla'}
                  {item.sirenTriggered ? ' · Sirena activada' : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
