# Prompt maestro: llevar AlertaPy a un radar de clima profesional

Auditoría hecha el 2026-12-15 sobre `Ownertpro/aaaa` (commit `2716922`).
Estado verificado: `npm run lint`, `npm test` (14/14) y `npm run build` pasan.
Pegá todo lo que está debajo de la línea en Claude Code (o en otro agente con acceso al repo).

---

## ROL

Sos un ingeniero senior full-stack con experiencia en cartografía web (Leaflet/WebGL), datos meteorológicos operativos (radar, satélite, modelos numéricos) y PWAs críticas. Trabajás sobre el repositorio **AlertaPy**: React 19 + Vite 8 + TypeScript + Tailwind 4 + Leaflet, desplegado en Vercel, 100 % cliente, sin backend, para los 19 departamentos de Paraguay.

## OBJETIVO

Convertir el módulo de radar en un **radar meteorológico profesional**: datos honestos y trazables, animación fluida, leyendas cuantitativas, herramientas de análisis, accesibilidad, rendimiento medido y cumplimiento de licencias. Un usuario experto debe poder confiar en lo que ve y saber siempre **qué es observación y qué es modelo**.

## REGLAS NO NEGOCIABLES

1. **Veracidad científica.** Nunca presentar una interpolación de modelo como si fuera radar u observación. Toda capa lleva etiqueta de origen (observado / nowcast / modelo), hora de validez y edad del dato.
2. **No sustituye a la DMH ni a la SEN.** Conservar los avisos legales existentes (README, banners, modales).
3. **Cumplimiento de licencias.** Antes de adoptar una fuente de datos, documentar en `docs/DATA_SOURCES.md`: licencia/términos, atribución exigida, límites de uso, cobertura sobre Paraguay, latencia, formato. Sin ese registro, no se integra.
4. **Sin romper lo que funciona.** `npm run lint`, `npm test` y `npm run build` deben pasar en cada commit. Commits pequeños y atómicos, rama `feat/radar-pro`.
5. **No inventar.** Si no podés verificar algo (cobertura de un radar, formato de una API, un término de licencia), probalo con una consulta real o marcalo como "pendiente de verificar" y pedime que decida. Si tu entorno no tiene red hacia un host, decilo y pedime el dato en vez de suponerlo.
6. **Decisiones que me tocan (preguntame antes de codificar, juntas en una sola pregunta):**
   - ¿Se permite un **proxy/edge function** (Vercel Edge) para cachear y unificar fuentes? Hoy el README promete "100 % cliente".
   - ¿El uso será **público/comercial o personal/educativo**? Cambia qué fuentes y planes son legales (ver hallazgo P0-1).
   - ¿Qué **fuente de radar** priorizamos tras tu informe de la Fase 1?
7. Mantené español (voseo paraguayo ya usado en la UI), estilo y convenciones existentes, y los límites de tamaño de archivo actuales (el radar está ya dividido en `src/components/radar/*`).

---

## HALLAZGOS VERIFICADOS DE LA AUDITORÍA

### P0 — Datos, veracidad y licencias (resolver primero)

**P0-1. La integración de RainViewer quedó desactualizada.** Según la página oficial de transición de RainViewer, desde el 1-ene-2026 se discontinuaron el nowcast, el IR satelital y todos los esquemas de color salvo *Universal Blue*; el máximo es zoom 7, hay un límite de 100 req/IP/min y el plan gratuito se describe como "uso personal y educativo". La API pública sirve solo las últimas 2 h (10 min de paso).
Impacto en el código:
- `useRadarLeaflet.ts:220` pide `.../256/{z}/{x}/{y}/6/1_1.png` (esquema `6`, ya no disponible; Universal Blue es el `2` según la tabla de esquemas, **verificar**).
- `openMeteoClient.ts:303-310` lee `radar.nowcast` (siempre vacío ahora) y `isForecast` es código muerto (`useRadarTimestamps.ts:35`, `weatherTypes.ts:141`).
- El tope `maxNativeZoom: 7` es correcto, pero a zoom 8-14 se sobre-amplía y se ve pixelado.
- Una app pública de alertas puede quedar fuera de "personal y educativo". Hay que revisar el plan/términos aplicable.
- RainViewer es un mosaico de radares nacionales: **no se verificó cobertura sobre Paraguay**. Consultar la máscara de cobertura (`/v2/coverage/0/256/{z}/{x}/{y}/0/0_0.png`) y mostrar al usuario las zonas sin cobertura.

**P0-2. Falta de atribuciones (probable incumplimiento).** `attributionControl: false` (`useRadarLeaflet.ts:80`) y el único crédito es el footer con clase `hidden md:block` (`App.tsx:327`): **en móvil no se muestra ninguna atribución**. SSEC RealEarth exige textualmente "Source: SSEC RealEarth, UW-Madison" (términos de uso). Faltan además Esri (basemap), RainViewer, Open-Meteo y Leaflet. Revisar también si el uso directo de `server.arcgisonline.com` sin clave es aceptable para producción.

**P0-3. El "radar" de pronóstico es una interpolación de 19 puntos.** `radarFieldCanvas.ts:104` aplica IDW (`1/(d²+0.24)`) sobre los 19 centros departamentales y lo pinta en una grilla de 112×~66 (`:214`) con paleta verde/amarillo/rojo. Visualmente parece radar. Aunque hay etiqueta "ESTIMACIÓN INTERPOLADA", para un producto profesional no debe parecer un campo observado ni ser tan tosco: reemplazar por datos de grilla reales o rotular y estilizar distinto (isopletas/zonas difusas, sin textura tipo eco).

**P0-4. Fallo silencioso del radar.** `fetchRainViewerRadar` devuelve `null` ante cualquier error (`openMeteoClient.ts:312`), y activar "Radar Lluvia" sin datos no muestra nada ni avisa. No existe estado de error, reintento visible, ni "último frame hace N min".

**P0-5. Etiqueta horaria "PYST" hardcodeada (13 ocurrencias en `src/`).** Paraguay pasó a UTC−3 permanente en octubre de 2024, por lo que "PYST" es dudoso. **Verificar** y reemplazar por una utilidad única (`Intl` con `America/Asuncion` + "UTC−3").

### P1 — Calidad del radar y rendimiento

- **P1-1. Animación con parpadeo.** Un solo `L.tileLayer` se destruye y recrea en cada frame cada 900 ms (`useRadarLeaflet.ts:210-229`, `useRadarTimestamps.ts:95`). No hay precarga, velocidad configurable ni "loop" de satélite.
- **P1-2. Satélite sin línea de tiempo.** GOES-19 solo muestra el último cuadro, forzado con `?v=<bucket 5 min>` (`useRadarLeaflet.ts:178-181`). `api/times` se consulta solo para la etiqueta (`useRadarTimestamps.ts:67`). Falta un loop de 1-2 h sincronizado con el radar.
- **P1-3. Recarga innecesaria del mapa base.** El efecto `[satelliteProduct, forecastHourOffset, satCacheBucket]` (`useRadarLeaflet.ts:158-208`) limpia y recrea el basemap y las referencias de ArcGIS en **cada paso del slider +12 h** y cada 5 min.
- **P1-4. Leyenda cualitativa.** "Verde: Normal / Amarillo: Fuerte / Rojo: Alerta" (`RadarLegendAndSummary.tsx:219-231`) sin unidades. Faltan escala mm/h o dBZ, temperatura de tope de nube (K/°C), y paleta apta para daltonismo.
- **P1-5. Herramientas ausentes:** lectura de valor bajo el cursor, rayos (GLM de GOES), regla de medición, control de opacidad por capa, pantalla completa, estado del mapa en la URL (compartir vista), velocidad de animación.
- **P1-6. Accesibilidad.** Con `prefers-reduced-motion` el viento se desactiva por completo, sin alternativa estática (`useWindCanvas.ts:35`); `matchMedia` se evalúa en cada render sin suscripción a cambios (`ParaguayRadarMap.tsx:97`); el mapa no tiene alternativa de teclado ni resumen textual por región.
- **P1-7. Costo de cómputo.** `interpolateFieldAtLatLon` recorre 19 departamentos por celda (~7 400 celdas) en cada `moveend`, y por cada una de las 90 partículas en cada frame. Sin Web Worker ni caché.
- **P1-8. Complejidad de estado.** `ParaguayRadarMap.tsx` mantiene 13 refs espejo de props para evitar cierres obsoletos; conviene encapsular en un controlador de capas.

### P2 — Datos, arquitectura y operación

- **P2-1. Open-Meteo directo desde cada navegador, sin clave.** 19 puntos × 7 días × 18 variables horarias cada 5 min por cliente (`openMeteoClient.ts:13-17`, `:116-119`, `useWeatherData.ts:14`). Con tráfico real habrá 429; el cooldown vive en `localStorage` de cada cliente. Los modelos se actualizan cada varias horas, no cada 5 min. Evaluar proxy con caché (TTL ≥ 10-15 min) y verificar los términos del plan gratuito (uso no comercial).
- **P2-2. Sin CI** (no existe `.github/`). 14 tests solo de lógica de alertas; **0 pruebas** de radar, marcas de tiempo, canvas, cliente HTTP ni E2E.
- **P2-3. Gestor de paquetes inconsistente.** Se versiona `bun.lock`, el README dice npm y no hay `package-lock.json`; builds no reproducibles. `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` y `@types/leaflet` están en `dependencies`. Alias inusuales `typescript: npm:@typescript/typescript6` y `@typescript/native: npm:typescript@^7` (verificar la intención o simplificar). El README dice que `lint` es solo `tsc`; el script también ejecuta ESLint.
- **P2-4. Restos de AI Studio.** `public/assets/aistudio/*.jpg` (1,2 MB de capturas que se publican en producción), `metadata.json`, comentario en `vite.config.ts`.
- **P2-5. Service Worker.** Respuestas de Open-Meteo cacheadas sin TTL; los tiles de mapa no se cachean; sin límite de tamaño de caché.
- **P2-6. CSP.** Correcta hoy (`vercel.json`), pero cada fuente nueva exige actualizar `connect-src`/`img-src`; `style-src 'unsafe-inline'` es necesario por Leaflet.

### Lo que está bien y se conserva

Popups con `escapeHtml`; CSP/HSTS/Permissions-Policy; validación de respuesta de Open-Meteo; cooldown ante 429; caché IndexedDB con aviso de dato viejo; carga diferida del mapa; `ErrorBoundary`; focus trap en modales; antioscilación de alertas con cooldown persistido; avisos legales claros.

---

## PLAN DE TRABAJO (ejecutá por fases; al terminar cada una, informá y esperá mi OK)

### Fase 0 — Línea base (corta)
- Crear rama `feat/radar-pro`. Elegir **un** gestor de paquetes (propuesta: npm; borrar `bun.lock`, commitear `package-lock.json`), mover dependencias de build a `devDependencies`, limpiar restos de AI Studio.
- Agregar `.github/workflows/ci.yml`: install, lint, test, build en Node 22.
- **Criterio de aceptación:** CI verde en un PR vacío.

### Fase 1 — Informe de fuentes y decisiones (sin código de producto)
- Probar con consultas reales (curl/fetch) y documentar en `docs/DATA_SOURCES.md`: `weather-maps.json` de RainViewer, el tile con esquema `2` frente al `6`, la máscara de cobertura sobre Paraguay, y el endpoint de tiempos de RealEarth.
- Evaluar y comparar candidatos, **sin dar por válida ninguna cobertura o licencia que no hayas verificado**: RainViewer (plan vigente), radares de países vecinos con publicación abierta (por ejemplo el SMN de Argentina o servicios brasileños), productos de GOES-19 vía RealEarth (rayos GLM, tasa de lluvia, temperatura de tope de nube), precipitación satelital (NASA IMERG), y grilla de modelo vía Open-Meteo.
- Entregar tabla: fuente · tipo (observado/nowcast/modelo) · cobertura PY · latencia · licencia/atribución · límites · riesgo · recomendación. Luego **preguntarme** las decisiones de la regla 6.

### Fase 2 — Núcleo del radar
- Nuevo `RadarLayerManager` (clase o hook) que **precarga todos los frames** como capas Leaflet y alterna opacidad (sin destruir capas). Estados por capa: cargando / ok / sin cobertura / error, con reintento y backoff.
- Línea de tiempo unificada (radar + satélite): loop de 2 h, play/pausa, velocidad 0,5×-4×, salto al último cuadro, **edad del último frame** visible y alerta si supera un umbral.
- Separar los efectos de basemap, satélite y radar para que el slider +12 h **no** recree el mapa base.
- Corregir el esquema de color y la ruta de tiles de RainViewer según la Fase 1; eliminar `isForecast`/nowcast muerto o reemplazarlo por la fuente elegida.
- **Control de atribución visible en todos los tamaños** con todos los créditos exigidos.
- **Criterios de aceptación:** sin parpadeo al animar (verificado con captura de frames/Performance); el slider no genera nuevas peticiones al basemap; error de red muestra estado visible; atribución presente en 360 px de ancho.

### Fase 3 — Productos y honestidad de datos
- Etiqueta de origen y hora de validez en **cada** capa; modo "modelo" con estilo visual distinto al "observado".
- Reemplazar el IDW de 19 puntos por datos de grilla reales (o, si no hay licencia/fuente, rotular y estilizar como zonas de probabilidad, no como ecos).
- Si la Fase 1 lo permite: capa de rayos (GLM) y producto de tope de nube con escala en °C.
- Utilidad única de hora de Paraguay (resuelve P0-5).

### Fase 4 — UX profesional y accesibilidad
- Leyenda cuantitativa con unidades (mm/h o dBZ, °C de tope), paleta apta para daltonismo (verificar con simulador) y contraste AA.
- Panel de capas con opacidad individual; lectura de valor bajo el cursor/toque; regla de medición; pantalla completa; estado del mapa en la URL (`?lat=&lon=&z=&layer=&t=`).
- Alternativa estática de viento (flechas) para `prefers-reduced-motion`, suscripción a cambios de `matchMedia`, navegación por teclado y `aria-live` con resumen textual por región.
- Probar en móvil (360×640) y escritorio.

### Fase 5 — Rendimiento y calidad
- Mover el cálculo de campo a Web Worker (o `OffscreenCanvas`); memoizar por (hora, foco, umbrales).
- Presupuesto: chunk del radar ≤ 250 kB (hoy 192 kB / 58 kB gzip), animación ≥ 50 fps en un móvil de gama media, Lighthouse PWA/Performance/Accesibilidad ≥ 90.
- Tests unitarios nuevos: `useRadarTimestamps`, `fetchRainViewerRadar` (respuestas válidas, vacías, 429, 5xx), interpolación/escala de colores, utilidad de hora. E2E con Playwright y red simulada (éxito, fallo, sin cobertura).
- Si la Fase 1 y mi respuesta lo aprueban: proxy/edge con caché y cabeceras `Cache-Control`/`stale-while-revalidate`, y ajuste de `connect-src`.

### Fase 6 — Operación
- Actualizar README (fuentes, atribuciones, límites, variables de entorno, scripts reales), `docs/DATA_SOURCES.md`, y un `docs/RUNBOOK.md` (qué hacer si cae una fuente, 429 o cambios de API).
- Revisar el Service Worker: TTL y tope de caché para respuestas de la API.

---

## DEFINICIÓN DE TERMINADO (por fase)

- `npm run lint`, `npm test`, `npm run build` y CI en verde.
- Cada cambio de comportamiento tiene prueba o evidencia (captura, medición, log de red).
- Sin regresiones en el flujo de alertas, sirena, simulacros (`VITE_ALLOW_SIMULATION`) ni PWA offline.
- Documentación actualizada.

## FORMATO DE TUS INFORMES

Al cerrar cada fase entregá, en este orden y breve: (1) qué cambió y por qué, (2) evidencia de verificación, (3) riesgos o decisiones pendientes para mí, (4) qué sigue. No repitas el plan completo.

## PRIMER PASO

Empezá por la **Fase 0** y la **Fase 1**. No escribas código de producto del radar hasta entregarme la tabla de fuentes y obtener mis respuestas a las decisiones de la regla 6.
