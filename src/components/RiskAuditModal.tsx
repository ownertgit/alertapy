import React, { useRef } from 'react';
import {
  CheckCircle2,
  CloudFog,
  Database,
  Flame,
  Info,
  Radio,
  Satellite,
  ShieldAlert,
  Sun,
  Tornado,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface RiskAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RiskAuditModal: React.FC<RiskAuditModalProps> = ({ isOpen, onClose }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(isOpen, dialogRef, onClose);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl rounded-2xl border border-cyan-500/40 bg-[#0B111C] p-5 sm:p-7 shadow-2xl space-y-6 my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 shrink-0">
              <ShieldAlert className="h-6 w-6 text-cyan-300" />
            </div>
            <div>
              <h2 id="audit-modal-title" className="text-lg sm:text-xl font-bold text-slate-100 flex items-center gap-2">
                Auditoría Científica de Riesgos · AlertaPy
              </h2>
              <p className="text-xs sm:text-sm text-slate-400">
                Verificación de veracidad: fuentes de datos reales, fórmulas físicas y cero invenciones
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar auditoría"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Audit Statement Banner */}
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 p-4 text-xs sm:text-sm text-cyan-100/90 leading-relaxed flex items-start gap-3">
          <Info className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
          <p>
            Esta plataforma <strong>no inventa datos climáticos ni simula nubes ficticias</strong>. Todo cálculo se apoya en tres capas físicas: (1) radiometría infrarroja directa del satélite <strong>GOES-19</strong>, (2) reflectividad Doppler de la red de radares meteorológicos <strong>SINARAME/RainViewer</strong>, y (3) asimilación numérica global <strong>ECMWF/GFS/ICON</strong> calibrada para la geografía de Paraguay.
          </p>
        </div>

        {/* Section 1: Real-World Data Pipeline */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Database className="h-4 w-4 text-cyan-400" />
            1. Sensores y Fuentes Físicas de Datos
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-100">
                <Satellite className="h-3.5 w-3.5 text-cyan-400" />
                Mampara Radar GOES-19 (NOAA / SSEC RealEarth)
              </div>
              <p className="text-slate-400 leading-relaxed">
                Fusión píxel a píxel de tasa física de lluvia satelital (<strong>NOAA-ERR</strong>) y topes convectivos fríos de <strong>Banda 13 (10.3 µm)</strong> cada 10 minutos sobre todo Paraguay, filtrando cirros secos y resaltando núcleos activos.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-100">
                <Radio className="h-3.5 w-3.5 text-emerald-400" />
                Respaldo Doppler RainViewer (Fronteras AR/BR)
              </div>
              <p className="text-slate-400 leading-relaxed">
                Paraguay carece de radares Doppler públicos abiertos en el interior; por ello la mampara principal usa radiometría GOES-19 continua nacional y conserva la red RainViewer/SINARAME como respaldo automático si el satélite no responde.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-100">
                <Wind className="h-3.5 w-3.5 text-sky-400" />
                Consenso Multi-Modelo Open-Meteo (ECMWF + ICON + GFS)
              </div>
              <p className="text-slate-400 leading-relaxed">
                Cruza en tiempo real <strong>ECMWF IFS</strong>, <strong>DWD ICON</strong> y <strong>NOAA GFS</strong> junto con la hora convectiva en curso para 19 nodos de Paraguay (temperatura, ráfagas a 10m, presión MSL, humedad y CAPE) evitando que un único modelo oculte celdas locales de tormenta.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-100">
                <CloudFog className="h-3.5 w-3.5 text-amber-400" />
                Copernicus Atmospheric (CAMS) / Calidad del Aire
              </div>
              <p className="text-slate-400 leading-relaxed">
                Monitoreo satelital y de superficie de partículas finas <strong>PM2.5</strong>, <strong>PM10</strong> y cálculo del estándar <strong>US AQI</strong> para detección de humo procedente de quemas de pastizales e incendios forestales.
              </p>
            </div>
          </div>
        </div>

        {/* Section 2: Mathematical Models and Formulas */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            2. Auditoría de Criterios y Fórmulas de Riesgo
          </h3>

          <div className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span className="flex items-center gap-1.5 text-rose-300">
                  <Zap className="h-3.5 w-3.5 text-rose-400" />
                  Riesgo Estimado de Electrocución en Vía Pública
                </span>
                <span className="font-mono text-slate-400">Score 0 – 100</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>Fundamento:</strong> En Paraguay la mayor causa de muertes en tormentas no es el rayo directo sino cables aéreos de baja/media tensión de la ANDE cortados que energizan el agua de los raudales.
                <br />
                <strong>Fórmula física:</strong> Combina conductividad hídrica (+20 a +45 por precipitación ≥0.5 a ≥10 mm/h) + fuerza de cizalladura capaz de cortar cables (+20 por ráfagas ≥45 km/h, +20 por ráfagas ≥65 km/h) + descargas activas (+25 por WMO 95/96/99). Sin lluvia ni viento, el score colapsa a &lt;15 (Bajo).
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span className="flex items-center gap-1.5 text-amber-300">
                  <Wind className="h-3.5 w-3.5 text-amber-400" />
                  Ciclón / Vórtice vs. Bajas Térmicas del Chaco
                </span>
                <span className="font-mono text-slate-400">Filtro de Falsa Alarma</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>Problema evitado:</strong> El Chaco paraguayo registra comúnmente presiones de 997–1001 hPa causadas únicamente por calentamiento diurno (bajas térmicas calmas sin lluvia).
                <br />
                <strong>Solución matemática:</strong> La app exige una condición obligatoria de dinámica de tormenta activa (ráfagas ≥ 58 km/h O tormenta convectiva severa) antes de computar riesgo ciclónico. Presiones bajas con viento calmo se catalogan como &quot;Baja térmica estable&quot;, evitando alarmas falsas.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span className="flex items-center gap-1.5 text-purple-300">
                  <Tornado className="h-3.5 w-3.5 text-purple-400" />
                  Riesgo Estimado de Tornado y Superceldas
                </span>
                <span className="font-mono text-slate-400">CAPE (J/kg) + Cizalladura</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>Fundamento:</strong> Evalúa la Energía Potencial Convectiva Disponible (CAPE) de la columna troposférica. Se activa en nivel <em>Elevado</em> únicamente cuando CAPE ≥ 1.700 J/kg junto con ráfagas ≥ 60 km/h y tormenta activa; y nivel <em>Extremo</em> con CAPE ≥ 2.400 J/kg y ráfagas ≥ 80 km/h.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span className="flex items-center gap-1.5 text-orange-300">
                  <Flame className="h-3.5 w-3.5 text-orange-400" />
                  Calor Excesivo y Golpe de Calor
                </span>
                <span className="font-mono text-slate-400">Ecuación de Steadman (°C)</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>Fundamento:</strong> La sensación térmica (ST) no es una estimación al azar: se deriva de la ecuación psicrométrica de Steadman que evalúa el freno evaporativo del sudor humano según la humedad relativa a 2m. Alertas a partir de ST ≥ 38 °C (umbral configurable) y extrema con ST ≥ 45 °C.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span className="flex items-center gap-1.5 text-fuchsia-300">
                  <Sun className="h-3.5 w-3.5 text-fuchsia-400" />
                  Radiación Solar Ultravioleta (UV)
                </span>
                <span className="font-mono text-slate-400">Escala Estándar OMS</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>Fundamento:</strong> Medición en unidades del Índice UV solar de la Organización Mundial de la Salud (OMS): 1-2 Bajo, 3-5 Moderado, 6-7 Alto, 8-10 Muy Alto, 11+ Extremo.
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span className="flex items-center gap-1.5 text-emerald-300">
                  <CloudFog className="h-3.5 w-3.5 text-emerald-400" />
                  Calidad del Aire y Humo de Quemas
                </span>
                <span className="font-mono text-slate-400">US EPA AQI &amp; PM2.5</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>Fundamento:</strong> Concentración de material particulado fino respirable (PM2.5 en µg/m³). Alerta en AQI ≥ 101 (grupos sensibles) y AQI ≥ 150 (aire insalubre generalizado por incendios).
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#070B12] p-3 space-y-1">
              <div className="flex items-center justify-between font-semibold text-slate-200">
                <span className="flex items-center gap-1.5 text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  Vigilancia Anticipada (2h – 24h Antes) y Tasa mm/h
                </span>
                <span className="font-mono text-slate-400">Lookahead Horario</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                <strong>Avisos con horas de anticipación:</strong> El motor analiza el pronóstico horario desde +2h hasta +24h (12h por defecto) para emitir avisos preventivos antes de que el frente llegue al departamento vigilado, separados del enfriamiento de alerta activa para no bloquear la alarma al impacto.
                <br />
                <strong>Corrección de tasa de lluvia:</strong> Open-Meteo entrega <code>current.precipitation</code> acumulado cada 15 min (900 s), por lo que se normaliza a intensidad real en <code>mm/h</code> (×4) al compararlo con el umbral de raudales.
              </p>
            </div>
          </div>
        </div>

        {/* Section 3: Legal & Operational Boundaries */}
        <div className="rounded-xl border border-slate-800 bg-[#070B12] p-4 text-xs space-y-2 text-slate-400 leading-relaxed">
          <div className="font-bold text-slate-200">Marco de Responsabilidad Civil y Alcance Técnico:</div>
          <p>
            AlertaPy es una herramienta civil y comunitaria orientada a la protección de vidas humanas frente a peligros urbanos y rurales. Al operar sin servidor VAPID ni backend propio, las notificaciones en segundo plano dependen de que la app o pestaña PWA permanezca abierta (al reabrirla o volver a primer plano actualiza al instante). <strong>No sustituye a las alertas oficiales de la Dirección de Meteorología e Hidrología (DINAC/DMH)</strong> ni a las directivas vinculantes de la Secretaría de Emergencia Nacional (SEN). Ante emergencias con cables caídos o incendios, comuníquese siempre con ANDE (160), Bomberos (132) o la Policía Nacional (911).
          </p>
        </div>

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-lg bg-cyan-600 px-6 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors cursor-pointer"
          >
            Entendido y Verificado
          </button>
        </div>
      </div>
    </div>
  );
};
