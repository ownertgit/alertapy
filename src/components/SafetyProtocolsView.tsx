import React from 'react';
import {
  Zap,
  Wind,
  Tornado,
  CloudRain,
  PhoneCall,
  Thermometer,
  Sun,
  CloudFog,
  FileText,
  ShieldCheck,
} from 'lucide-react';

interface SafetyProtocolsViewProps {
  onOpenRiskAudit?: () => void;
}

export const SafetyProtocolsView: React.FC<SafetyProtocolsViewProps> = ({ onOpenRiskAudit }) => {
  const protocols = [
    {
      id: 'heat',
      icon: Thermometer,
      accentClass: 'text-orange-400',
      title: 'Calor Excesivo, Ola de Calor y Golpe de Calor',
      lead: 'Con temperaturas de 38–42 °C y humedad del Chaco o Región Oriental, la sensación térmica supera fácilmente los 44 °C, provocando deshidratación rápida y golpe de calor.',
      rules: [
        'Hidrátese con agua fresca cada 20–30 minutos aunque no sienta sed; evite alcohol, tereré muy azucarado o bebidas con cafeína durante el pico térmico (11:00 a 16:30 PYST).',
        'Nunca deje niños, adultos mayores ni mascotas dentro de vehículos estacionados, ni siquiera por pocos minutos: el habitáculo supera los 60 °C en menos de 10 minutos.',
        'Ante mareos, piel roja y seca, confusión o náuseas, traslade a la persona a la sombra, aplique paños fríos en cuello, axilas e ingles y llame de inmediato al 131 (SEME).',
      ],
    },
    {
      id: 'uv',
      icon: Sun,
      accentClass: 'text-fuchsia-400',
      title: 'Radiación Solar UV Muy Alta / Extrema',
      lead: 'En gran parte del año Paraguay alcanza índices UV entre 9 y 13, donde la radiación solar causa quemaduras y daño ocular en menos de 15 minutos de exposición directa.',
      rules: [
        'Use protector solar FPS 50+ de amplio espectro aplicado 20 minutos antes de salir y reaplique cada 2 horas o tras sudar intensamente.',
        'Priorice sombra, sombrero de ala ancha, ropa clara de manga larga y lentes con filtro UV400 certificado entre las 10:00 y las 16:00 PYST.',
        'Recuerde que las nubes delgadas no bloquean los rayos UV: revise el índice UV horario aunque el cielo luzca parcialmente nublado.',
      ],
    },
    {
      id: 'smoke',
      icon: CloudFog,
      accentClass: 'text-slate-300',
      title: 'Humo por Quemas, Incendios y Calidad del Aire Crítica',
      lead: 'Las columnas de humo procedentes de quemas en el Chaco, San Pedro o países vecinos elevan las partículas PM2.5 a niveles peligrosos y reducen la visibilidad en ruta.',
      rules: [
        'Cuando el AQI supere 150, mantenga puertas y ventanas cerradas, use el aire acondicionado en modo recirculación y evite ejercicios o deportes al aire libre.',
        'Use respirador N95 o KN95 bien ajustado si debe circular afuera; los tapabocas de tela o quirúrgicos comunes no filtran partículas finas PM2.5.',
        'Si circula en ruta bajo neblina de humo, encienda luces bajas y antiniebla (nunca luz alta, que encandila contra el humo) y reporte focos de incendio al 132 (Bomberos).',
      ],
    },
    {
      id: 'electrocution',
      icon: Zap,
      accentClass: 'text-rose-400',
      title: 'Riesgo Estimado de Electrocución en Tormentas y Raudales',
      lead: 'El agua acumulada junto con ráfagas de viento que derriban cables de media y baja tensión convierte calles, veredas y estructuras metálicas en trampas mortales.',
      rules: [
        'Nunca camine ni cruce a pie charcos o raudales cerca de columnas de alumbrado público, semáforos o transformadores: la fuga eléctrica puede energizar el agua varios metros alrededor.',
        'Evite tocar portones metálicos, rejas, alambrados, carteles luminosos o chapas mojadas durante tormentas eléctricas o vientos fuertes.',
        'Si un cable de ANDE cae sobre su vehículo durante la tormenta, permanezca adentro sin tocar partes metálicas y llame al 160 y al 911. Solo abandone el auto si hay incendio, saltando con ambos pies juntos sin tocar el coche y el suelo al mismo tiempo.',
        'Si el agua comienza a ingresar a su vivienda, corte inmediatamente la llave térmica / disyuntor general si puede hacerlo en seco y con calzado de goma.',
      ],
    },
    {
      id: 'wind',
      icon: Wind,
      accentClass: 'text-amber-400',
      title: 'Ráfagas de Viento Fuertes y Turbonadas',
      lead: 'En Paraguay, las líneas de inestabilidad generan microrráfagas súbitas de 70 a 110 km/h antes de que caiga la lluvia, sorprendiendo a peatones y conductores.',
      rules: [
        'Aléjese de árboles añosos, carteles publicitarios, tinglados livianos y andamios: la mayoría de las lesiones ocurren por caída de ramas y chapas desprendidas.',
        'Asegure o retire objetos sueltos de balcones, patios y terrazas (macetas, muebles plásticos, planchas de zinc sin amarrar).',
        'Si conduce en ruta abierta (PY01, PY02, Transchaco) con viento lateral fuerte, reduzca la velocidad, sujete el volante con ambas manos y mantenga distancia de camiones.',
      ],
    },
    {
      id: 'tornado',
      icon: Tornado,
      accentClass: 'text-orange-400',
      title: 'Riesgo Estimado de Tornado y Superceldas Severas',
      lead: 'La cuenca del Paraná y la Región Oriental presentan condiciones de alta cizalladura capaces de producir tornados breves pero destructivos.',
      rules: [
        'Si suena el aviso por riesgo estimado de tornado o observa rotación en la base de la nube, diríjase a una habitación interior en planta baja sin ventanas (baño, pasillo o placard central).',
        'Nunca permanezca bajo techos amplios de chapa (tinglados, estaciones de servicio o depósitos) ni dentro de vehículos estacionados bajo estructuras.',
        'Proteja cabeza y cuello con colchones, almohadas o brazos cruzados hasta que pase el núcleo de la tormenta.',
      ],
    },
    {
      id: 'flood',
      icon: CloudRain,
      accentClass: 'text-cyan-400',
      title: 'Raudales Urbanos e Inundaciones',
      lead: 'Apenas 30 centímetros de agua en movimiento rápido bastan para arrastrar un automóvil compacto en pendientes de Asunción, San Lorenzo, Lambaré o Ciudad del Este.',
      rules: [
        'No intente cruzar un raudal aunque conozca la calle: el agua oculta tapas de alcantarilla abiertas, baches profundos y cables caídos.',
        'Estacione en zonas altas apenas comience la lluvia intensa si transita cerca de arroyos urbanos (Mburicaó, Itay, Lambaré, Mbói Ka’ê).',
        'Si su vehículo queda atrapado y el nivel sube rápido, abandónelo hacia terreno elevado apenas sea seguro hacerlo, evitando caminar por zonas con tendido eléctrico caído.',
      ],
    },
  ];

  const emergencyLines = [
    { number: '911', org: 'Policía Nacional', detail: 'Emergencias de seguridad, rescate y tránsito en raudales.' },
    { number: '132', org: 'Bomberos Voluntarios (CBVP)', detail: 'Rescates en inundaciones, árboles caídos y colapsos.' },
    { number: '160', org: 'ANDE Reclamos Urgentes', detail: 'Reporte inmediato de cables caídos, chispazos y columnas derribadas.' },
    { number: '131', org: 'SEME Emergencias Médicas', detail: 'Atención de urgencia ante electrocución o traumatismos.' },
  ];

  return (
    <div className="space-y-6">
      {/* Scientific Risk Audit callout */}
      {onOpenRiskAudit && (
        <section className="rounded-xl border border-cyan-500/30 bg-[#0B1524] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-300 shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                Auditoría de Riesgos y Modelos Científicos
              </h3>
              <p className="text-xs text-slate-300">
                Verifique los fundamentos físicos de cada riesgo para constatar que nada es inventado.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenRiskAudit}
            className="min-h-[40px] flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Ver Auditoría Completa
          </button>
        </section>
      )}

      {/* Emergency directory strip */}
      <section className="rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <PhoneCall className="h-4 w-4 text-rose-400" />
          <h2 className="text-base font-semibold text-slate-100">
            Números de Emergencia en Paraguay
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {emergencyLines.map((line) => (
            <div
              key={line.number}
              className="rounded-lg border border-slate-800 bg-[#070B12] p-4"
            >
              <div className="font-mono text-2xl font-bold text-slate-100">{line.number}</div>
              <div className="mt-1 text-sm font-semibold text-cyan-300">{line.org}</div>
              <p className="mt-1 text-xs text-slate-400 leading-relaxed">{line.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Hazard protocol grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {protocols.map((p) => {
          const Icon = p.icon;
          return (
            <article
              key={p.id}
              className="min-w-0 rounded-xl border border-slate-800 bg-[#0B111C] p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#070B12] shrink-0">
                  <Icon className={`h-4 w-4 ${p.accentClass}`} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-100">{p.title}</h3>
                  <p className="mt-1 text-xs text-slate-400 leading-relaxed">{p.lead}</p>
                </div>
              </div>

              <ul className="space-y-2.5 border-t border-slate-800/80 pt-3">
                {p.rules.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-300 leading-relaxed">
                    <span className="font-mono text-xs text-slate-500 mt-0.5 shrink-0">
                      0{idx + 1}.
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
    </div>
  );
};
