// Precision vector geometry for Paraguay national boundary, major rivers, and highways
// Ensures the interactive radar map ALWAYS renders clearly with zero external tile API keys.

export type LatLon = [number, number];

export const PARAGUAY_BORDER: LatLon[] = [
  [-22.23, -62.64], // Esmeralda (Pilcomayo / Bolivia / Argentina)
  [-20.95, -62.26],
  [-20.06, -61.88], // Hito IV
  [-19.55, -61.20],
  [-19.29, -60.03], // Cerro Chovoreca / Norte
  [-19.70, -59.15],
  [-20.16, -58.16], // Bahía Negra (Río Paraguay)
  [-21.04, -57.87], // Fuerte Olimpo
  [-22.10, -57.98], // Vallemí / Río Apa
  [-22.13, -56.51], // Bella Vista Norte
  [-22.55, -55.73], // Pedro Juan Caballero
  [-23.26, -55.53], // Capitán Bado
  [-23.91, -55.46], // Ypejhú
  [-24.06, -54.31], // Salto del Guairá
  [-24.82, -54.39], // Embalse Itaipú
  [-25.51, -54.61], // Ciudad del Este / Triple Frontera
  [-26.08, -54.69],
  [-26.75, -55.12],
  [-27.33, -55.87], // Encarnación
  [-27.39, -56.83], // Ayolas
  [-27.28, -58.60], // Confluencia Paraná - Paraguay (Paso de Patria)
  [-26.86, -58.31], // Pilar
  [-26.18, -58.15], // Alberdi
  [-25.52, -57.68], // Villeta
  [-25.29, -57.65], // Asunción
  [-24.98, -57.53], // Villa Hayes
  [-24.30, -58.90], // Río Pilcomayo medio
  [-23.55, -60.55],
  [-22.80, -61.75],
  [-22.23, -62.64],
];

export const RIO_PARAGUAY: LatLon[] = [
  [-20.16, -58.16],
  [-21.04, -57.87],
  [-22.10, -57.98],
  [-23.40, -57.43], // Concepción
  [-24.09, -57.15],
  [-25.09, -57.52], // Villa Hayes
  [-25.29, -57.65], // Asunción
  [-25.52, -57.68],
  [-26.18, -58.15],
  [-26.86, -58.31], // Pilar
  [-27.28, -58.60], // Paso de Patria
];

export const RIO_PARANA: LatLon[] = [
  [-24.06, -54.31], // Salto del Guairá
  [-24.82, -54.39],
  [-25.51, -54.61], // Ciudad del Este
  [-26.45, -54.78],
  [-27.33, -55.87], // Encarnación
  [-27.39, -56.83], // Ayolas
  [-27.28, -58.60], // Confluencia
];

export const HIGHWAYS: Array<{ name: string; path: LatLon[] }> = [
  {
    name: 'Ruta PY02',
    path: [
      [-25.29, -57.65], // Asunción
      [-25.39, -57.14], // Caacupé
      [-25.44, -56.44], // Coronel Oviedo
      [-25.51, -54.61], // Ciudad del Este
    ],
  },
  {
    name: 'Ruta PY01',
    path: [
      [-25.29, -57.65], // Asunción
      [-25.62, -57.15], // Paraguarí
      [-26.67, -57.15], // San Juan Bautista
      [-27.33, -55.87], // Encarnación
    ],
  },
  {
    name: 'Ruta PY09 (Transchaco)',
    path: [
      [-25.29, -57.65], // Asunción
      [-25.09, -57.52], // Villa Hayes
      [-23.82, -58.78], // Pozo Colorado
      [-22.34, -60.03], // Filadelfia
      [-22.03, -60.61], // Mariscal Estigarribia
    ],
  },
  {
    name: 'Ruta PY03',
    path: [
      [-25.29, -57.65],
      [-24.55, -56.45],
      [-24.06, -54.31], // Salto del Guairá
    ],
  },
];

export const REGIONAL_BORDERS: LatLon[][] = [
  // Frontera Argentina - Bolivia (al oeste del Chaco)
  [
    [-22.23, -62.64],
    [-22.0, -63.68],
    [-22.1, -64.5],
  ],
  // Límite Formosa / Chaco argentino (Río Bermejo)
  [
    [-24.2, -62.2],
    [-25.65, -60.15],
    [-26.87, -58.38],
  ],
  // Continuación Río Paraná en Argentina (Chaco / Corrientes / Santa Fe)
  [
    [-27.28, -58.6],
    [-27.47, -58.85],
    [-29.15, -59.5],
    [-31.6, -60.65],
  ],
  // Frontera Argentina (Misiones) - Brasil
  [
    [-25.59, -54.57],
    [-25.68, -53.8],
    [-26.25, -53.64],
    [-27.15, -53.95],
    [-27.6, -54.8],
    [-28.55, -56.03],
  ],
  // Frontera Brasil - Bolivia (al norte de Bahía Negra)
  [
    [-20.16, -58.16],
    [-19.0, -57.65],
    [-17.8, -57.7],
  ],
  // Límite Mato Grosso do Sul / Paraná en Brasil
  [
    [-24.06, -54.31],
    [-22.55, -53.05],
  ],
];

export const NEIGHBOR_LABELS: Array<{ name: string; pos: LatLon }> = [
  { name: 'BOLIVIA', pos: [-19.8, -61.3] },
  { name: 'BRASIL', pos: [-22.4, -53.8] },
  { name: 'ARGENTINA', pos: [-27.6, -60.2] },
];
