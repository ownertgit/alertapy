# Registro y Auditoría de Fuentes de Datos Meteorológicos — AlertaPy

> **Fecha de auditoría:** 2026-12-15  
> **Metodología:** Pruebas reales HTTP (`fetch`) desde Node.js y revisión de documentación oficial de términos de uso, CORS, cabeceras de caché y píxeles reales sobre el territorio de Paraguay (`lat -27.6°..-19.3°`, `lon -62.6°..-54.2°`).  
> **Principio rector:** Ninguna capa interpolada o de modelo numérico debe presentarse como observación de radar Doppler. Toda fuente integrada debe exhibir origen, hora de validez, edad del dato y atribución legal visible en escritorio y móvil.

---

## 1. Tabla Comparativa Resumen

| Fuente | Tipo | Cobertura sobre Paraguay | Latencia / Cadencia | Licencia y Atribución exigida | Límites / Cuotas verificados | Riesgo | Recomendación |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **NOAA / SSEC RealEarth GOES-19 (`G19-ABI-FD-BAND13`, `-GRAD`, `geo-color`, `NOAA-ERR`, `glmgroupdensity`, `glmgrouppoints`)** | **Observación satelital** (IR Banda 13, RGB GeoColor, tasa de lluvia `NOAA-ERR`, rayos GLM) | **100 % de Paraguay** (verificado en tile `6/21/36`: `65 533` px B13, `12 917` px `NOAA-ERR`, `2 940` px `glmgroupdensity`, `5 355` px `glmgrouppoints`) | Satélite/ERR: ~10–20 min (paso 10 min). Rayos GLM: ~1–5 min (paso 1 min) | Gratis para investigación, educación y servicio público **no comercial**; uso comercial o alto volumen requiere plan Plus/Pro. **No apto para uso crítico/salvaguarda de vida.** Atribución: *"Provided courtesy of SSEC RealEarth, University of Wisconsin-Madison"* | `maxzoom: 7`, CORS `*`, `max-age=604800, private` con `?time=`. Umbral gratuito (~500 MP/24 h sin clave; ~1000 MP/24 h con clave) antes de marcas de agua | **Medio** (cuota por píxeles/referer en tráfico alto o uso comercial; sin SLA) | **Fuente principal de observación sobre todo Paraguay** (IR + `NOAA-ERR` + rayos GLM), aclarando explícitamente que es estimación satelital y no radar Doppler terrestre |
| **RainViewer Weather Maps API v2 (`weather-maps.json` + tiles)** | **Observación radar** (mosaico de radares nacionales) | **Parcial (~55–60 % del país):** **95–100 %** en Asunción/Central/Este/Sur por radares fronterizos AR/BR (`7/43/73`: 99,7 %, `7/44/73`: 99,9 %, `7/43/74`: 95,1 %); **0,0 % en casi todo el Chaco** (`7/41/70`–`7/42/71`: 0 %) | ~5–15 min (paso 10 min, últimas 2 h). **Nowcast e IR discontinuados desde 01-ene-2026** | Desde 01-ene-2026: **estrictamente uso personal, educativo o comunitario pequeño**. Sin plan comercial. Atribución a RainViewer requerida | `100 req/IP/min`, `maxZoom: 7`, único esquema vigente: `2` (*Universal Blue*; el `6` devuelve PNG idéntico al `2`), CORS `*` | **Alto** (ilegal si la app es comercial; sin cobertura en Chaco; tope `100 req/IP/min`) | **Secundaria opcional solo si la app es no comercial**, superponiendo obligatoriamente la máscara `/v2/coverage/0/...` para señalar dónde **no** hay radar |
| **Open-Meteo Forecast & Air Quality** | **Modelo numérico (NWP)** (no es observación) | **100 % (grilla global)** | Corridas cada 1–6 h; respuesta horaria y subhoraria 15 min | **CC BY 4.0** obligatoria (*"Weather data by Open-Meteo.com"* + enlace). Plan gratuito **estrictamente no comercial**; uso comercial requiere suscripción | `10 000/día`, `5 000/h`, `600/min` por IP (consultas multi-variable consumen cuotas fraccionadas; propenso a **HTTP 429** desde navegadores o NAT compartido) | **Alto en arquitectura 100 % cliente sin caché** (429 ya observado) | **Mantener para pronóstico, alertas anticipadas y vista "Modelo"** (nunca disfrazado de radar), idealmente detrás de un **Edge Proxy con caché TTL ≥ 10–15 min** |
| **NASA GIBS / GPM IMERG (`IMERG_Precipitation_Rate_30min`)** | **Observación satelital multi-satélite** | **100 % de Paraguay** (`GoogleMapsCompatible_Level6` verificado `200 OK`) | **Latencia 4–6 h** (*Early Run*; `404` a `-1h/-2h/-4h`, `200 OK` a `-6h`), paso 30 min | **Datos abiertos / Dominio público EE. UU.**, permite **uso comercial** sin costo (sin implicar respaldo de NASA). Atribución obligatoria: NASA EOSDIS GIBS / GPM IMERG (GES DISC) | CORS `*`, `Cache-Control: no-store, no-cache`, zoom máx nativo Nivel 6 | **Bajo en licencias; incompatible con tiempo real** | **Descartada para radar en vivo** por latencia ≥ 4 h; útil solo como capa histórica de lluvia acumulada reciente |
| **REDEMET / DECEA (Brasil)** | **Observación radar** (`MAXCAPPI`) | **Solo franja Este/Noreste** de Paraguay (radares Foz do Iguaçu / Cascavel / Santiago) | 10–15 min | Propiedad de DECEA / Fuerza Aérea Brasileña. Requiere `api_key` personal **intransferible** (`401` sin clave) | CORS `*` verificado en `api-redemet.decea.mil.br`, pero **inviable en 100 % cliente** porque expondría la `api_key` | **Alto** (requiere backend proxy y aprobación institucional de clave) | **No integrar en Fase 2**; solo viable a futuro mediante proxy autorizado |
| **SMN Argentina / SINARAME** | **Observación radar** | **Centro-Sur y Este fronterizo** (Formosa / Las Lomitas / Resistencia / Bernardo de Irigoyen) | ~10 min | Sin API pública oficial ni WMS/XYZ. `www.smn.gob.ar/radar` (`403` Cloudflare), `ws.smn.gob.ar/map_items/radar` (`503`), `ws1.smn.gob.ar` exige JWT dinámico anti-bot | Bloqueo Cloudflare y tokens efímeros; los ecos útiles fronterizos ya llegan vía RainViewer cuando está activo | **Muy alto** (scraping frágil/bloqueado) | **Descartada** (no usar scraping contra protecciones anti-bot) |
| **DMH / DINAC Paraguay (`meteorologia.gov.py`)** | **Autoridad oficial nacional** | Paraguay | Web institucional | Sin API pública documentada. Portal institucional (`meteorologia.gov.py`) dio timeout >12 s en prueba directa. Radar único (San Lorenzo) con historial intermitente | No expone endpoints CORS, GeoJSON ni tiles públicos | **Bloqueante** | **No integrable automáticamente**; mantener avisos legales y enlace a fuentes oficiales DMH/SEN |
| **Esri World Dark Gray Canvas (`server.arcgisonline.com`)** | **Mapa base (basemap)** | **100 % global** | Estático (`max-age=86400`) | Requiere atribución obligatoria (`Esri, HERE, Garmin, © OpenStreetMap contributors, GIS User Community`). Producción/comercial exige suscripción ArcGIS | CORS `*`, sin clave falla cumplimiento MLA en producción comercial | **Medio-Alto** (cumplimiento legal en producción) | **Mantener solo si hay licencia ArcGIS** o migrar/evaluar alternativa |
| **CARTO Dark Matter (`basemaps.cartocdn.com/dark_all`)** | **Mapa base (basemap)** | **100 % global** | Estático (`max-age=2592000, immutable`) | Requiere `© CARTO, © OpenStreetMap contributors`. Plan gratuito (con cuenta/clave registrada): hasta **5M tiles/mes no comercial** y **1M tiles/mes comercial** | CORS `*`, caché CDN larga (30 días) | **Bajo-Medio** (cuota generosa, pero requiere registro según ToS) | **Alternativa recomendada** al basemap actual si se registra clave gratuita de CARTO |

---

## 2. Evidencia Empírica Verificada (Consultas Reales)

### 2.1 RainViewer (`api.rainviewer.com/public/weather-maps.json`)
- **Estado metadata:** `200 OK`, `access-control-allow-origin: *`, `cache-control: no-cache`.
- **Campos observados:**
  - `host`: `https://tilecache.rainviewer.com`
  - `radar.past`: **13 cuadros** (ventana móvil de 2 h, cada 10 min; ej. `1797325800` → `/v2/radar/eec4b7062b49`).
  - `radar.nowcast`: **0 cuadros** (confirmado discontinuado).
  - `satellite.infrared`: **0 cuadros** (confirmado discontinuado desde el 1 de enero de 2026).
- **Esquemas de color `2` vs `6` y tamaños (`256` / `512`):**
  - Tile Paraguay (`6/21/36`): esquema `2` (`Universal Blue`) devolvió `200 OK`, `4253` bytes (`4163/65536` px con alfa > 0). Esquema `6` devolvió exactamente los mismos `4253` bytes (`Buffer.compare === 0`), confirmando que el servidor fuerza Universal Blue sin importar el código legado `6`.
  - Tamaño `512` (`512/6/21/36/2/1_1.png`): `200 OK`, `11653` bytes. En zoom `7` (`7/43/73`) y `8` (`8/87/146`) también respondió `200 OK`, pero la especificación oficial topa el detalle nativo en `maxZoom: 7`.
- **Calibración y lectura real de la máscara de cobertura (`/v2/coverage/0/256/{z}/{x}/{y}/0/0_0.png`):**
  - Calibración comprobada píxel a píxel:
    - Océano Pacífico (`7/10/60`): `65 536 / 65 536` píxeles `0,0,0,255` (**opaco = SIN cobertura**).
    - Nueva York (`7/37/48`): `65 536 / 65 536` píxeles `255,255,255,0` (**transparente = CON cobertura**).
    - Londres (`7/63/42`): `65 447 / 65 536` transparentes (99,86 % cubierto).
  - Grilla `z = 7` sobre todo Paraguay (`x: 41..44` Oeste→Este, `y: 70..74` Norte→Sur):
    - Norte / Alto Paraguay / Boquerón (`y=70`, `x=41..44`): **0,0 % | 0,0 % | 0,0 % | 0,0 %**
    - Chaco norte-centro (`y=71`, `x=41..44`): **0,0 % | 0,0 % | 0,9 % | 54,6 %**
    - Concepción / San Pedro / Canindeyú (`y=72`, `x=41..44`): **0,0 % | 11,3 % | 79,7 % | 99,8 %**
    - Pte. Hayes / Asunción / Central / Alto Paraná (`y=73`, `x=41..44`): **0,0 % | 23,2 % | 99,7 % | 99,9 %**
    - Ñeembucú / Misiones / Itapúa (`y=74`, `x=41..44`): **0,0 % | 1,8 % | 95,1 % | 99,8 %**
  - **Conclusión técnica:** La cobertura que muestra RainViewer en Asunción y la Región Oriental proviene del alcance marginal de radares argentinos (SINARAME NEA) y brasileños, dejando al Chaco occidental/norte completamente a ciegas (`0 %`). Sin mostrar la máscara de cobertura, el mapa induce al usuario chaqueño a creer que "no llueve" cuando en realidad no hay radar.

### 2.2 NOAA / SSEC RealEarth GOES-19 (`realearth.ssec.wisc.edu`)
- **Catálogo `/api/products` y tiempos `/api/times`:** `200 OK`, `access-control-allow-origin: *`, `cache-control: no-cache, must-revalidate`.
- **Formato de URL verificado (hallazgo clave):**
  - El parámetro temporal **debe** pasarse como query string `?time=<timestamp>` (ej. `/tiles/NOAA-ERR/6/21/36.png?time=20261215.085000` → **`200 OK`**). Pasarlo como segmento de ruta (`/tiles/NOAA-ERR/20261215.085000/...`) devuelve **`404`**.
  - Con `?time=`, las cabeceras devuelven `cache-control: max-age=604800, private` (excelente para caché en navegador y precarga de frames).
- **Productos disponibles y verificados sobre Paraguay (`6/21/36`, `z_max = 7`):**
  1. `G19-ABI-FD-BAND13`: IR limpio Banda 13 (10,3 µm), `1008` cuadros en ventana, paso 10 min, `42 006` bytes (`65 533 / 65 536` px).
  2. `G19-ABI-FD-BAND13-GRAD`: IR Banda 13 realzado, `1008` cuadros, paso 10 min, `41 957` bytes.
  3. `G19-ABI-FD-geo-color`: RGB GeoColor, `1008` cuadros, paso 10 min, `117 235` bytes.
  4. `NOAA-ERR`: *Enterprise Rain Rate* (tasa de precipitación estimada por satélite en tiempo casi real), `1782` cuadros, paso 10 min, `22 012` bytes (`12 917 / 65 536` px activos sobre la escena `6/21/36`).
  5. `glmgroupdensity`: *GOES East GLM Full Disk Group Density* (densidad de descargas eléctricas), `1243` cuadros, **paso 1 min**, `1 069` bytes (`2 940 / 65 536` px activos en `6/21/36`). **Cubre Paraguay en tiempo real.**
  6. `glmgrouppoints`: *GOES East GLM Full Disk Group Points*, `1631` cuadros, paso 1 min, `15 173` bytes (`5 355 / 65 536` px activos).
- **Leyendas:** `GET /api/legend?products=...` responde `200 OK` en formato PNG.

### 2.3 NASA GIBS (`gibs.earthdata.nasa.gov`)
- `WMTSCapabilities.xml` responde `200 OK` con `access-control-allow-origin: *` y expone `IMERG_Precipitation_Rate` e `IMERG_Precipitation_Rate_30min` (nivel `GoogleMapsCompatible_Level6`).
- Prueba de latencia en vivo para `IMERG_Precipitation_Rate_30min`:
  - `-1h`, `-2h`, `-4h` UTC → **`404`**
  - **`-6h` UTC** (`2026-12-15T03:00:00Z`) → **`200 OK`** (`3 033` bytes, `max-age=0, no-store`).
- Confirma la latencia de ~4–6 h del *Early Run*: no sirve para monitoreo convectivo inmediato.

### 2.4 Open-Meteo (`api.open-meteo.com`)
- Consulta con cabecera `Origin`: `200 OK`, `access-control-allow-origin: *`, `cache-control: null`.
- **Soporte multi-coordenada verificado:** `latitude=-25.26,-25.51&longitude=-57.58,-54.61` responde `200 OK` en una sola petición HTTP.
- **Límite y causa del error 429:** Sin caché intermedia, múltiples usuarios o recargas en Vercel/navegador disparan consultas de 19 ubicaciones × >10 variables horarias (que Open-Meteo pondera como múltiples llamadas de cuota), agotando fácilmente las cuotas de IP (`600/min`, `5 000/h`, `10 000/día`). Además, su plan gratuito **prohíbe uso comercial**.

### 2.5 Servicios Regionales y Basemaps
- **SMN Argentina:** `https://www.smn.gob.ar/radar` → `403` (Cloudflare); `https://ws.smn.gob.ar/map_items/radar` → `503`. No apto para consumo directo ni confiable vía scraping.
- **REDEMET Brasil:** `https://api-redemet.decea.mil.br/produtos/radar/maxcappi` → `401 Unauthorized` (CORS `*`), requiere `api_key` institucional no compartible en cliente puro.
- **DMH Paraguay:** `https://www.meteorologia.gov.py/` → timeout > 12 s desde entorno de verificación; sin API pública abierta.
- **Esri `World_Dark_Gray_Base`:** `?f=pjson` devuelve `copyrightText: "Esri, HERE, Garmin, (c) OpenStreetMap contributors, and the GIS user community"`. Tile `6/36/21` → `200 OK`, CORS `*`, `max-age=86400`.
- **CARTO `dark_all`:** `https://a.basemaps.cartocdn.com/dark_all/6/21/36.png` → `200 OK`, CORS `*`, `cache-control: public, max-age=2592000, immutable`.

---

## 3. Impacto Directo sobre Hallazgos P0 antes de Fase 2

1. **Veracidad científica (`P0-1`, `P0-3`):**
   - El antiguo `generateFallbackParaguayWeather()` sintético en `openMeteoClient.ts` debe eliminarse/reemplazarse en Fase 2/3 por estado explícito de error/caché vencida (nunca inventar tormentas ante un HTTP 429).
   - El campo interpolado IDW de 19 puntos (`radarFieldCanvas.ts`) debe separarse visualmente de las capas observadas y rotularse como estimación de modelo (o reemplazarse por grilla real según decisiones de Fase 1).
2. **Atribuciones (`P0-2`):**
   - `useRadarLeaflet.ts` tiene `attributionControl: false` y el footer en `App.tsx` usa `hidden md:block`, ocultando créditos en móvil. Debe mostrarse atribución compacta y accesible en todos los tamaños de pantalla para las fuentes activas.
3. **Hora oficial de Paraguay (`P0-5`):**
   - Según la **Ley N° 7.354/2024** (octubre 2024), Paraguay adoptó **UTC−3 permanente (`PYT`)** todo el año. Las etiquetas `PYST` deben unificarse en una utilidad central con `America/Asuncion` (`PYT · UTC-3`).

---

## 4. Arquitectura Final Implementada (Fases 2 a 6)

1. **Gestor de Capas y Pool de Precarga (`RadarLayerManager.ts`):**
   - Precarga continua de cuadros en pools persistentes (`rvPool`, `satPool`, `glmPool`) alternando opacidad sin destruir capas Leaflet ni parpadear.
   - Máscara de cobertura automática para RainViewer con detección de zonas sin radar en el Chaco paraguayo.
   - Indicador de antigüedad de datos en vivo (`hace X min`) con advertencia destacada en ámbar si el cuadro supera 35 minutos.
2. **Productos Científicos y Honestidad Visual (`goesRadarMath.ts`):**
   - Enlace cruzado de Banda 13 (IR 10.3 µm) con tasa de lluvia `NOAA-ERR` para aislar núcleos convectivos reales y filtrar yunques secos fríos.
   - Capa de densidad de descargas eléctricas (`GLM`) sincronizada al minuto.
   - Etiquetas visibles de origen (`[OBS]` vs `[MODELO]`) con hora de validez `PYT` en cada capa activa.
   - Proyecciones de modelo numérico Open-Meteo renderizadas con trama diagonal texturada a 45°, distinguiéndolas inconfundiblemente de ecos Doppler.
3. **Escalas Cuantitativas y Accesibilidad (`radarColorScales.ts`):**
   - Escalas de precipitación calibradas con unidades dobles (`mm/h` y `~dBZ`).
   - Escala de temperatura de tope nuboso en `°C`.
   - Paleta daltónica de alta legibilidad basada en Okabe-Ito (lluvia) y Plasma de luminancia continua (topes nubosos).
   - Lectura puntual de píxel bajo el cursor/toque con muestreo en canvas 1x1 optimizado.
   - Regla de medición de distancia geodésica con cálculo de rumbo y polilínea.
4. **Rendimiento y Optimización de Recursos (`radarFieldCache.ts`):**
   - Interpolación de campo continuo delegada a un Web Worker dedicado.
   - Caché LRU de 32 entradas que reduce a 0 ms el tiempo de respuesta al revisitar cuadros o desplazarse por la línea de tiempo.
   - Empaquetado optimizado con `leaflet-vendor` separado, manteniendo el chunk de `ParaguayRadarMap` en solo 122 kB (muy inferior al tope de 250 kB).
   - Tasa de refresco de 60 fps continuos verificada en navegador.
5. **Caché y Política Offline (`public/sw.js`):**
   - Service Worker con cuota máxima estricta de 90 elementos (poda FIFO).
   - TTL de 15 minutos para telemetría Open-Meteo y 6 minutos para metadatos de RainViewer.
   - Soporte completo para navegación offline con `offline.html`.

