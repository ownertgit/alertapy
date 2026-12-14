import React, { useRef, useState } from 'react';
import {
  CloudRain,
  Flame,
  Send,
  ShieldAlert,
  Volume2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { PARAGUAY_DEPARTMENTS } from '../data/paraguayRegions';
import type { DepartmentWeather, HazardSeverity, HazardType } from '../services/weatherService';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface AlarmDispatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDepartmentId?: string;
  departments: DepartmentWeather[];
  onDispatchAlarm: (params: {
    targetId: string;
    targetName: string;
    hazardType: HazardType | 'general';
    severity: HazardSeverity;
    title: string;
    body: string;
    soundSiren: boolean;
  }) => Promise<boolean>;
  sirenTone: string;
}

export const AlarmDispatchModal: React.FC<AlarmDispatchModalProps> = ({
  isOpen,
  onClose,
  defaultDepartmentId = 'asuncion',
  departments,
  onDispatchAlarm,
}) => {
  const [targetId, setTargetId] = useState<string>(defaultDepartmentId);
  const [severity, setSeverity] = useState<HazardSeverity>('peligro');
  const [hazardCategory, setHazardCategory] = useState<HazardType | 'general'>('tormenta');
  const [soundSiren, setSoundSiren] = useState<boolean>(true);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customBody, setCustomBody] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [resultMsg, setResultMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(isOpen, dialogRef, onClose);

  if (!isOpen) return null;

  const getTargetName = () => {
    if (targetId === 'all') return 'Todo Paraguay (Departamentos Vigilados)';
    const dept = departments.find((d) => d.department.id === targetId);
    if (dept) return dept.department.name;
    const fallback = PARAGUAY_DEPARTMENTS.find((d) => d.id === targetId);
    return fallback ? fallback.name : 'Asunción';
  };

  const applyTemplate = (cat: HazardType | 'general', sev: HazardSeverity) => {
    const name = getTargetName();
    setHazardCategory(cat);
    setSeverity(sev);

    if (cat === 'electrocucion') {
      setCustomTitle(`RIESGO ESTIMADO DE ELECTROCUCIÓN · ${name}`);
      setCustomBody(`Cables caídos de ANDE en raudales activos. Prohibido pisar agua cerca de columnas o carteles. Llame al 160.`);
      setSoundSiren(true);
    } else if (cat === 'inundacion') {
      setCustomTitle(`ALERTA DE RAUDALES E INUNDACIÓN · ${name}`);
      setCustomBody(`Raudales de alta velocidad en avenidas críticas. No intente cruzar a pie ni en auto. Busque terreno elevado.`);
      setSoundSiren(sev === 'extremo');
    } else if (cat === 'rafagas') {
      setCustomTitle(`RÁFAGAS DESTRUCTIVAS DE VIENTO · ${name}`);
      setCustomBody(`Vientos de 75 a 100 km/h con potencial de voladura de techos. Permanezca bajo techo seguro.`);
      setSoundSiren(true);
    } else if (cat === 'calor_extremo') {
      setCustomTitle(`ALERTA OLA DE CALOR EXTREMO · ${name}`);
      setCustomBody(`Sensación térmica superior a 43 °C. Peligro inminente de golpe de calor. Evite el sol y beba agua fresca.`);
      setSoundSiren(sev === 'extremo');
    } else if (cat === 'aire_insalubre') {
      setCustomTitle(`HUMO DENSO Y AIRE INSALUBRE · ${name}`);
      setCustomBody(`Índice AQI peligroso por quemas. Cierre puertas y ventanas, active recirculación y use mascarilla N95.`);
      setSoundSiren(false);
    } else if (cat === 'tornado' || cat === 'ciclon') {
      setCustomTitle(`RIESGO ESTIMADO DE TORNADO / SUPERCELDA · ${name}`);
      setCustomBody(`Inestabilidad extrema y rotación en tormenta. Diríjase a habitación interior sin ventanas.`);
      setSoundSiren(true);
    } else {
      setCustomTitle(`AVISO METEOROLÓGICO DE EMERGENCIA · ${name}`);
      setCustomBody(`Condiciones de tiempo severo en desarrollo. Tome precauciones y siga recomendaciones de socorro.`);
      setSoundSiren(sev === 'extremo');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setResultMsg(null);

    const name = getTargetName();
    const finalTitle = customTitle.trim() || `${severity === 'extremo' ? 'EMERGENCIA CRÍTICA' : 'ALERTA'} · ${name}`;
    const finalBody = customBody.trim() || `Peligro meteorológico en ${name}. Tome precauciones.`;

    try {
      const ok = await onDispatchAlarm({
        targetId,
        targetName: name,
        hazardType: hazardCategory,
        severity,
        title: finalTitle,
        body: finalBody,
        soundSiren,
      });

      setResultMsg({
        type: 'ok',
        text: ok ? '¡Prueba ejecutada con éxito en este dispositivo!' : 'Aviso de prueba registrado en este dispositivo.',
      });

      setTimeout(() => onClose(), 1500);
    } catch (err) {
      setResultMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al probar alarma.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="alarm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="relative w-full max-w-xl rounded-2xl border border-rose-500/40 bg-[#0B111C] p-5 sm:p-6 shadow-2xl space-y-4 my-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 shrink-0">
              <ShieldAlert className="h-5 w-5 text-rose-400" />
            </div>
            <div>
              <h2 id="alarm-modal-title" className="text-lg font-bold text-slate-100">
                Probar Alarma en este Dispositivo
              </h2>
              <p className="text-xs text-slate-400">
                Prueba local de aviso visual y sonoro (no transmite a terceros)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de alarma"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick Templates */}
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-300">Plantillas Rápidas</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <button
              type="button"
              onClick={() => applyTemplate('electrocucion', 'extremo')}
              className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/30 p-2 text-left text-rose-200 hover:border-rose-500 cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5 text-rose-400 shrink-0" />
              <span className="truncate">Cables Caídos</span>
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('inundacion', 'peligro')}
              className="flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-950/30 p-2 text-left text-cyan-200 hover:border-cyan-500 cursor-pointer"
            >
              <CloudRain className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">Raudal Crítico</span>
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('rafagas', 'extremo')}
              className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-950/30 p-2 text-left text-amber-200 hover:border-amber-500 cursor-pointer"
            >
              <Wind className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="truncate">Ráfagas Fuertes</span>
            </button>
            <button
              type="button"
              onClick={() => applyTemplate('calor_extremo', 'extremo')}
              className="flex items-center gap-1 rounded-lg border border-orange-500/30 bg-orange-950/30 p-2 text-left text-orange-200 hover:border-orange-500 cursor-pointer"
            >
              <Flame className="h-3.5 w-3.5 text-orange-400 shrink-0" />
              <span className="truncate">Golpe de Calor</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSend} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="target-dept" className="block text-xs font-semibold text-slate-300 mb-1">Zona Destino</label>
              <select
                id="target-dept"
                value={targetId}
                onChange={(e) => { setTargetId(e.target.value); setCustomTitle(''); }}
                className="w-full h-10 rounded-lg border border-slate-700 bg-[#070B12] px-3 text-xs text-slate-100 focus:border-rose-500 cursor-pointer"
              >
                <option value="all">Todo el País</option>
                {PARAGUAY_DEPARTMENTS.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="severity-level" className="block text-xs font-semibold text-slate-300 mb-1">Severidad</label>
              <select
                id="severity-level"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as HazardSeverity)}
                className="w-full h-10 rounded-lg border border-slate-700 bg-[#070B12] px-3 text-xs font-semibold text-slate-100 focus:border-rose-500 cursor-pointer"
              >
                <option value="precaucion" className="text-yellow-400">Amarillo · Precaución</option>
                <option value="peligro" className="text-orange-400">Naranja · Peligro</option>
                <option value="extremo" className="text-rose-400">Rojo · Extremo</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="alarm-title" className="block text-xs font-semibold text-slate-300 mb-1">Título</label>
            <input
              id="alarm-title"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={`Ej: ALERTA · ${getTargetName()}`}
              className="w-full h-10 rounded-lg border border-slate-700 bg-[#070B12] px-3 text-xs text-slate-100 focus:border-rose-500"
            />
          </div>

          <div>
            <label htmlFor="alarm-body" className="block text-xs font-semibold text-slate-300 mb-1">Mensaje y Recomendación</label>
            <textarea
              id="alarm-body"
              rows={2}
              value={customBody}
              onChange={(e) => setCustomBody(e.target.value)}
              placeholder="Describa el peligro..."
              className="w-full rounded-lg border border-slate-700 bg-[#070B12] p-2.5 text-xs text-slate-100 focus:border-rose-500"
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#070B12] p-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-medium text-slate-200">
              <Volume2 className="h-4 w-4 text-rose-400" />
              Sonar sirena de prueba en este dispositivo
            </span>
            <input
              type="checkbox"
              checked={soundSiren}
              onChange={(e) => setSoundSiren(e.target.checked)}
              className="h-4 w-4 accent-rose-500 cursor-pointer"
            />
          </div>

          {resultMsg && (
            <div className={`rounded-lg p-2.5 text-xs ${resultMsg.type === 'ok' ? 'bg-emerald-950/40 text-emerald-200 border border-emerald-500/40' : 'bg-rose-950/40 text-rose-200 border border-rose-500/40'}`}>
              {resultMsg.text}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-slate-700 px-4 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={sending}
              className="h-10 flex items-center gap-2 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Probando...' : 'Probar Alarma en este Dispositivo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
