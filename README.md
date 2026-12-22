# AlertaPy — Sistema Profesional de Radar y Alertas para Paraguay

Aplicación web progresiva (PWA) de monitoreo meteorológico en tiempo real, radar satelital GOES-19, ecos Doppler RainViewer y alertas tempranas en pantalla para los 19 nodos departamentales de Paraguay.

> **Aviso importante:** Todas las alertas, estimaciones y campos cuantitativos son **cálculos basados en observaciones satelitales y modelos numéricos** (Open-Meteo / ECMWF / GFS / CAMS / NOAA GOES-19). **No sustituyen los avisos oficiales** de la [Dirección de Meteorología e Hidrología (DMH)](https://www.meteorologia.gov.py) ni las directivas de la [Secretaría de Emergencia Nacional (SEN)](https://www.sen.gov.py).

---

## Características Principales

- **Mampara de Radar Satelital GOES-19:** Observación satelital infrarroja (Banda 13, 10.3 µm), estimación de tasa de lluvia (`NOAA-ERR`), realce térmico y densidad de rayos en tiempo real (`GLM`) cortesía de SSEC RealEarth (Universidad de Wisconsin-Madison).
- **Mosaico Doppler Regional RainViewer:** Ecos de radar con esquema Universal Blue y calibración estricta con máscara de cobertura para advertir visualmente la falta de radares en el Chaco occidental.
- **Zonas Estimadas de Modelo Numérico (+12h):** Proyección con trama diagonal texturada claramente diferenciada de los datos observados en vivo.
- **Herramientas de Análisis Pro:** Escalas cuantitativas (`mm/h`, `dBZ`, `°C` de tope nuboso), regla de medición de distancia con rumbo cardinal, panel de opacidad por capa, paleta accesible para daltonismo (Okabe-Ito / Plasma) y sincronización de estado en URL (`?tab=&dept=&lat=&lon=&z=&layer=&t=`).
- **Seguridad y Frescura Operativa:** Pausa automática de sirena, notificaciones y avisos en pantalla cuando los datos meteorológicos superan 45 min de antigüedad o provienen de caché obsoleta; radar RainViewer desacoplado del límite 429 de Open-Meteo.
- **Rendimiento Optimizado:** Cálculo de grilla interpolada delegado a Web Worker con memoria caché LRU (0 ms en cuadros ya visitados), mapa persistente entre pestañas y chunk principal de radar `≤ 125 kB` a 60 fps continuos.
- **PWA Offline + Sincronización Opcional en Firestore:** Funciona de forma autónoma con Service Worker (cachés separadas para datos JSON y tiles) y `IndexedDB`/`localStorage`. Con **Firebase Firestore + Google Login**, acelera la carga con snapshots compartidos de radar/satélite y sincroniza preferencias, historial de alertas y suscripciones Web Push entre dispositivos.

---

## Fuentes de Datos y Atribuciones

1. **Satélite GOES-19 (Observación en vivo):**  
   *Provided courtesy of SSEC RealEarth, University of Wisconsin-Madison.*  
   Productos: `G19-ABI-FD-BAND13` (IR), `G19-ABI-FD-geo-color` (RGB), `NOAA-ERR` (Rain Rate), `glmgroupdensity` (Rayos GLM).
2. **Radar Doppler Regional:**  
   [RainViewer API v2](https://www.rainviewer.com/) (esquema `2` Universal Blue, tiles de 512 px y máscara de cobertura `/v2/coverage/0/...`).
3. **Telemetría y Modelo Numérico:**  
   [Open-Meteo Forecast & Air Quality APIs](https://open-meteo.com/) (CC BY 4.0).
4. **Cartografía Base:**  
   Esri World Dark Gray Canvas (Esri, HERE, Garmin, © OpenStreetMap contributors, GIS User Community).
5. **Hora Oficial:**  
   Hora oficial de Paraguay unificada en **`PYT · UTC-3` permanente** sin horario de verano (Ley N° 7.354/2024).

---

## Límites de Cuota y Uso Comunitario

- **Open-Meteo:** Plan público comunitario con límites por IP (`600 consultas/min`, `5 000/h`, `10 000/día`). En caso de HTTP 429, la aplicación activa automáticamente el temporizador de espera (`Retry-After` hasta 1 h) y sirve datos cacheados sin disparar alertas con datos vencidos.
- **SSEC RealEarth:** Uso educativo y no comercial con cuota de píxeles (~500–1000 MP/24h) y cadencia de actualización satelital cada 10 minutos.
- **RainViewer:** Límite público de `100 peticiones/IP/min` con ventana móvil de 2 horas.

---

## Desarrollo Local

Requisitos: Node.js 22+ (ver `.nvmrc`) y npm.

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo en http://localhost:3000
npm run dev
```

### Variables de Entorno

Crear un archivo `.env` basado en `.env.example`:

```env
# Habilita el menú de simulacros para pruebas de emergencia (por defecto false)
VITE_ALLOW_SIMULATION="false"
```

---

## Scripts Disponibles

- `npm run dev` — Inicia el servidor de desarrollo Vite en el puerto 3000.
- `npm run build` — Compila la aplicación, genera los chunks optimizados en `dist/` y estampa el hash del Service Worker.
- `npm run lint` — Ejecuta verificación estricta de TypeScript (`tsc --noEmit`) y reglas de ESLint.
- `npm test` — Ejecuta las 89 pruebas unitarias y de integración con el ejecutor nativo de Node.js (`node:test`).
- `npm run preview` — Sirve la versión compilada de producción localmente.

---

## Documentación Técnica Adicional

- [Checklist de Producción en Vercel (`docs/VERCEL_PRODUCTION_CHECKLIST.md`)](./docs/VERCEL_PRODUCTION_CHECKLIST.md)
- [Sincronización Automática con Firestore (`docs/FIREBASE_CRON_SYNC.md`)](./docs/FIREBASE_CRON_SYNC.md)
- [Sirena en Segundo Plano y Web Push (`docs/BACKGROUND_SIREN_AND_PUSH.md`)](./docs/BACKGROUND_SIREN_AND_PUSH.md)
- [Registro y Auditoría de Fuentes (`docs/DATA_SOURCES.md`)](./docs/DATA_SOURCES.md)
- [Guía de Contingencias y Operación (`docs/RUNBOOK.md`)](./docs/RUNBOOK.md)

---

## Teléfonos de Emergencia en Paraguay

- **911:** Policía Nacional / Emergencias
- **132:** Cuerpo de Bomberos Voluntarios del Paraguay (CBVP)
- **160:** ANDE (cables caídos, transformadores y riesgo eléctrico)
- **131:** SEME (Servicio de Emergencias Médicas Extrahospitalarias)

---

## Licencia

MIT
