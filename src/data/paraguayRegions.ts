export interface ParaguayDepartment {
  id: string;
  name: string;
  capital: string;
  region: 'Región Oriental' | 'Región Occidental';
  lat: number;
  lon: number;
  populationLabel: string;
  raudalHotspots: string[];
  electricalVulnerability: string;
  isReferencePoint?: boolean;
}

export const PARAGUAY_DEPARTMENTS: ParaguayDepartment[] = [
  {
    id: 'asuncion',
    name: 'Asunción',
    capital: 'Asunción',
    region: 'Región Oriental',
    lat: -25.2867,
    lon: -57.647,
    populationLabel: '520 mil hab.',
    raudalHotspots: ['Avda. Eusebio Ayala', 'Avda. Artigas y Gral. Santos', 'Avda. Fernando de la Mora', 'Zona Mercado 4 y Arroyo Mburicaó'],
    electricalVulnerability: 'Red aérea densa y transformadores expuestos en zonas bajas ribereñas (Bañado Norte/Sur).'
  },
  {
    id: 'central',
    name: 'Central',
    capital: 'Areguá / Gran Asunción',
    region: 'Región Oriental',
    lat: -25.3333,
    lon: -57.5167,
    populationLabel: '2.28 M hab.',
    raudalHotspots: ['Ruta PY02 (San Lorenzo)', 'Avda. Cacique Lambaré', 'Centro de Luque y Arroyo Itay', 'Acceso Sur (Ñemby / Villa Elisa)'],
    electricalVulnerability: 'Alta densidad de cables de baja y media tensión en veredas inundables y portones metálicos.'
  },
  {
    id: 'limpio',
    name: 'Limpio',
    capital: 'Punto de Referencia · Central Norte',
    region: 'Región Oriental',
    lat: -25.1661,
    lon: -57.4856,
    populationLabel: '155 mil hab.',
    raudalHotspots: ['Ruta PY03 (Centro de Limpio)', 'Piquete Cué y ribera Río Paraguay', 'Abasto Norte / Paso Ñandejara'],
    electricalVulnerability: 'Corredor ribereño y Ruta PY03 con cables aéreos expuestos a ráfagas del Río Paraguay y anegamientos rápidos.',
    isReferencePoint: true,
  },
  {
    id: 'alto_parana',
    name: 'Alto Paraná',
    capital: 'Ciudad del Este',
    region: 'Región Oriental',
    lat: -25.5097,
    lon: -54.6111,
    populationLabel: '840 mil hab.',
    raudalHotspots: ['Km 4 al Km 8 Ruta PY02', 'Avda. San Blas', 'Barrio Remansito y Lago de la República'],
    electricalVulnerability: 'Corredor frecuente de tormentas convectivas severas con caída de columnas y árboles sobre líneas.'
  },
  {
    id: 'itapua',
    name: 'Itapúa',
    capital: 'Encarnación',
    region: 'Región Oriental',
    lat: -27.3306,
    lon: -55.8667,
    populationLabel: '620 mil hab.',
    raudalHotspots: ['Costanera República del Paraguay', 'Acceso Ruta PY01', 'Arroyo Mbói Ka’ê'],
    electricalVulnerability: 'Ráfagas costeras del Río Paraná capaces de arrancar techos de chapa y cortar acometidas eléctricas.'
  },
  {
    id: 'caaguazu',
    name: 'Caaguazú',
    capital: 'Coronel Oviedo',
    region: 'Región Oriental',
    lat: -25.4444,
    lon: -56.4403,
    populationLabel: '570 mil hab.',
    raudalHotspots: ['Cruce Coronel Oviedo', 'Ruta PY02 Km 132', 'Zonas bajas de Caaguazú'],
    electricalVulnerability: 'Tendido eléctrico rural extenso vulnerable a descargas atmosféricas directas y vientos descendentes.'
  },
  {
    id: 'cordillera',
    name: 'Cordillera',
    capital: 'Caacupé',
    region: 'Región Oriental',
    lat: -25.3858,
    lon: -57.1408,
    populationLabel: '315 mil hab.',
    raudalHotspots: ['Ruta PY02 bajada de Caacupé', 'San Bernardino ribera del Ypacaraí', 'Piribebuy'],
    electricalVulnerability: 'Zonas arboladas serranas con alta probabilidad de caída de ramas sobre conductores energizados.'
  },
  {
    id: 'san_pedro',
    name: 'San Pedro',
    capital: 'San Pedro de Ycuamandyyú',
    region: 'Región Oriental',
    lat: -24.0933,
    lon: -57.0786,
    populationLabel: '440 mil hab.',
    raudalHotspots: ['Cruces de Ruta PY03', 'Río Jejui Guazú', 'Santa Rosa del Aguaray'],
    electricalVulnerability: 'Líneas troncales rurales expuestas a superceldas y ráfagas intensas sin protección urbana.'
  },
  {
    id: 'concepcion',
    name: 'Concepción',
    capital: 'Concepción',
    region: 'Región Oriental',
    lat: -23.3997,
    lon: -57.4324,
    populationLabel: '260 mil hab.',
    raudalHotspots: ['Zona portuaria Río Paraguay', 'Barrio Itacurubí', 'Horqueta'],
    electricalVulnerability: 'Crecrecidas ribereñas que alcanzan medidores domiciliarios y cercados metálicos.'
  },
  {
    id: 'guaira',
    name: 'Guairá',
    capital: 'Villarrica',
    region: 'Región Oriental',
    lat: -25.7806,
    lon: -56.4492,
    populationLabel: '230 mil hab.',
    raudalHotspots: ['Centro de Villarrica', 'Mbocayaty', 'Paso Yobái'],
    electricalVulnerability: 'Tormentas orográficas en cordillera del Ybytyruzú con rayos frecuentes y cortes de cable.'
  },
  {
    id: 'caazapa',
    name: 'Caazapá',
    capital: 'Caazapá',
    region: 'Región Oriental',
    lat: -26.1958,
    lon: -56.3681,
    populationLabel: '195 mil hab.',
    raudalHotspots: ['San Juan Nepomuceno', 'Río Tebicuarymí', 'Yuty'],
    electricalVulnerability: 'Caminos vecinales anegados donde cables cortados quedan ocultos bajo agua turbia.'
  },
  {
    id: 'misiones',
    name: 'Misiones',
    capital: 'San Juan Bautista',
    region: 'Región Oriental',
    lat: -26.6744,
    lon: -57.1458,
    populationLabel: '130 mil hab.',
    raudalHotspots: ['Ayolas (Río Paraná)', 'San Ignacio Guazú', 'Villa Florida (Río Tebicuary)'],
    electricalVulnerability: 'Planicies abiertas con aceleración súbita de ráfagas que derriban postes de madera.'
  },
  {
    id: 'paraguari',
    name: 'Paraguarí',
    capital: 'Paraguarí',
    region: 'Región Oriental',
    lat: -25.6208,
    lon: -57.1472,
    populationLabel: '260 mil hab.',
    raudalHotspots: ['Carapeguá', 'Quiindy', 'Escurrimiento de cerros en Paraguarí'],
    electricalVulnerability: 'Raudales veloces desde cerros que arrastran estructuras y comprometen columnas.'
  },
  {
    id: 'neembucu',
    name: 'Ñeembucú',
    capital: 'Pilar',
    region: 'Región Oriental',
    lat: -26.8588,
    lon: -58.3064,
    populationLabel: '90 mil hab.',
    raudalHotspots: ['Muro de contención de Pilar', 'Desembocadura Arroyo Ñeembucú', 'Alberdi'],
    electricalVulnerability: 'Suelos permanentemente saturados que aumentan la conducción eléctrica si caen líneas.'
  },
  {
    id: 'amambay',
    name: 'Amambay',
    capital: 'Pedro Juan Caballero',
    region: 'Región Oriental',
    lat: -22.5472,
    lon: -55.7333,
    populationLabel: '175 mil hab.',
    raudalHotspots: ['Avda. Dr. Francia', 'Laguna Punta Porã', 'Ruta PY05'],
    electricalVulnerability: 'Meseta de alta actividad eléctrica con ráfagas frontales intensas.'
  },
  {
    id: 'canindeyu',
    name: 'Canindeyú',
    capital: 'Salto del Guairá',
    region: 'Región Oriental',
    lat: -24.0625,
    lon: -54.3069,
    populationLabel: '240 mil hab.',
    raudalHotspots: ['Salto del Guairá centro', 'Curuguaty', 'Katueté'],
    electricalVulnerability: 'Zona de ingreso de sistemas convectivos desde el Paraná con granizo y viento.'
  },
  {
    id: 'presidente_hayes',
    name: 'Presidente Hayes',
    capital: 'Villa Hayes',
    region: 'Región Occidental',
    lat: -25.0931,
    lon: -57.5236,
    populationLabel: '130 mil hab.',
    raudalHotspots: ['Ruta Transchaco Km 20–50', 'Remansito', 'Pozo Colorado'],
    electricalVulnerability: 'Suelo arcilloso inundable y descargas eléctricas sin cobertura urbana en ruta.'
  },
  {
    id: 'boqueron',
    name: 'Boquerón',
    capital: 'Filadelfia',
    region: 'Región Occidental',
    lat: -22.3394,
    lon: -60.0317,
    populationLabel: '68 mil hab.',
    raudalHotspots: ['Accesos a Filadelfia y Loma Plata', 'Mariscal Estigarribia'],
    electricalVulnerability: 'Vientos extremos en llanura chaqueña que levantan polvo, chapas y rompen aisladores.'
  },
  {
    id: 'alto_paraguay',
    name: 'Alto Paraguay',
    capital: 'Fuerte Olimpo',
    region: 'Región Occidental',
    lat: -21.0406,
    lon: -57.8736,
    populationLabel: '18 mil hab.',
    raudalHotspots: ['Bahía Negra', 'Fuerte Olimpo ribera', 'Carmelo Peralta'],
    electricalVulnerability: 'Aislamiento geográfico con líneas extensas expuestas a tormentas tropicales del Pantanal.'
  }
];
