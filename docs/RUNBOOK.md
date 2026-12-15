# Runbook Operativo y Guía de Contingencias — AlertaPy

> **Versión:** 1.0.0  
> **Última actualización:** 2026-12-15  
> **Alcance:** Operación, monitoreo y resolución de incidentes para AlertaPy (PWA 100 % cliente puro en React 19 + TypeScript + Vite + Leaflet).

---

## 1. Arquitectura y Dependencias Externas

AlertaPy opera sin servidor backend intermedio. Todo el procesamiento de alertas, cálculo de grilla de radar y renderizado se ejecuta localmente en el navegador del usuario utilizando fuentes públicas comunitarias:

| Servicio | Endpoint / Protocolo | Función | Criticidad | Fallback automático |
| :--- | :--- | :--- | :--- | :--- |
| **NOAA / SSEC RealEarth** | `https://realearth.ssec.wisc.edu/` | Satélite GOES-19 (IR B13, GeoColor, NOAA-ERR, GLM) | **Alta (Principal)** | Conmuta a RainViewer si está disponible o muestra banner con reintento |
| **RainViewer API v2** | `https://api.rainviewer.com/public/weather-maps.json` | Mosaico de radar Doppler regional (frontera AR/BR) | **Media (Secundaria)** | Máscara de cobertura activa; si falla, se mantiene observación GOES-19 |
| **Open-Meteo Forecast** | `https://api.open-meteo.com/v1/forecast` | Telemetría horaria y modelo numérico +12h | **Alta (Telemetría)** | Retiene última telemetría en SW/localStorage con aviso de dato atrasado |
| **Open-Meteo Air Quality** | `https://air-quality-api.open-meteo.com/v1/air-quality` | Calidad de aire (CAMS AQI, PM2.5, PM10) | **Baja** | Muestra explícitamente *"No disponible"* sin interrumpir el resto |
| **Esri ArcGIS / OSM** | `https://server.arcgisonline.com/...` | Cartografía base oscura | **Media** | Stale-While-Revalidate en SW (hasta 90 tiles) |

---

## 2. Protocolos de Contingencia por Incidente

### Incidente A: Caída o indisponibilidad de SSEC RealEarth (GOES-19)

**Síntomas:**
- En la interfaz: aparece el banner rojo `Error al cargar tiles satelitales GOES-19 RealEarth` con botón `Reintentar`.
- En la consola: errores de red tipo `net::ERR_FAILED` o HTTP `502/503/504` hacia `realearth.ssec.wisc.edu`.
- Los cuadros satelitales quedan en estado de carga o muestran el último cuadro disponible con aviso de antigüedad (`⚠ Dato atrasado`).

**Procedimiento de resolución:**
1. **Comprobar conectividad directa:**
   ```bash
   curl -I "https://realearth.ssec.wisc.edu/api/times?products=G19-ABI-FD-BAND13,NOAA-ERR&v=1"
   ```
2. **Comportamiento automático del cliente:**
   - La aplicación aplica reintento exponencial (1s, 2s, 4s) hasta 3 intentos antes de fijar el estado de error.
   - El usuario puede alternar la fuente de precipitación a **Doppler RV** (RainViewer) pulsando el botón selector en la barra de tiempo.
3. **Acción correctiva:**
   - Si RealEarth presenta mantenimiento programado, los usuarios continúan viendo la telemetría local de Open-Meteo y la proyección numérica a 12 horas. No requiere deploy de código.

---

### Incidente B: Límite temporal de consultas Open-Meteo (HTTP 429)

**Síntomas:**
- Banner superior amarillo: `Límite temporal de consultas de Open-Meteo (HTTP 429). Reintentaremos automáticamente en Xs.`
- El botón **Actualizar** se deshabilita temporalmente con contador regresivo.

**Procedimiento de resolución:**
1. **Explicación técnica:**
   - El plan público gratuito de Open-Meteo establece límites de cuota por IP (`600 consultas/minuto`, `10 000/día`). En redes compartidas (NAT de operadoras móviles paraguayas Tigo, Personal, Claro o redes corporativas), múltiples clientes pueden compartir la misma IP externa.
2. **Comportamiento automático:**
   - El cliente extrae el encabezado `Retry-After` o `X-RateLimit-Reset` y almacena la marca de tiempo de desbloqueo en `localStorage` (`alertapy_om_cooldown_until`).
   - El Service Worker sirve la última respuesta meteorológica válida desde caché (`alertapy-runtime-data-v1`) con encabezado `x-alertapy-stale`.
3. **Acción recomendada si el tráfico crece:**
   - Si la aplicación escala comunitariamente, registrar una clave API de Open-Meteo en `src/services/openMeteoClient.ts` o configurar un reverse-proxy con caché compartida (Cloudflare Workers / Vercel Edge con TTL de 10 min).

---

### Incidente C: Falla o error HTTP 500 en RainViewer

**Síntomas:**
- Banner en el radar: `No se pudo cargar RainViewer (HTTP 500)` con botón `Reintentar`.
- La línea de tiempo conmuta automáticamente a la secuencia GOES-19.

**Procedimiento de resolución:**
1. **Verificar el endpoint oficial:**
   ```bash
   curl -s "https://api.rainviewer.com/public/weather-maps.json" | head -c 200
   ```
2. **Acción:**
   - RainViewer es una fuente secundaria en AlertaPy (cobertura limitada al 55 % del país). AlertaPy mantendrá prioritariamente la mampara satelital GOES-19 NOAA-ERR.

---

### Incidente D: Zona sin cobertura Doppler (Chaco paraguayo)

**Diagnóstico:**
- En departamentos occidentales (Boquerón, Alto Paraguay, Presidente Hayes norte), el radar muestra la leyenda:
  `Sin cobertura Doppler en Boquerón · Doppler RainViewer (Universal Blue) · Zona sombreada = sin cobertura`
- **Esto NO es un error de software:** es un comportamiento de **honestidad científica**. Paraguay no dispone de radares Doppler meteorológicos propios en el Chaco; los ecos provienen de radares argentinos y brasileños que no alcanzan el norte del país.
- **Acción:** Orientar al usuario a activar el producto **GOES-19 Lluvia Satelital**, el cual tiene cobertura al 100 % del territorio paraguayo.

---

### Incidente E: Desincronización horaria (PYT vs UTC)

**Diagnóstico:**
- Conforme a la **Ley N° 7.354/2024**, Paraguay adoptó el horario estándar **UTC−3 permanente (`PYT`)** todo el año, eliminando el cambio de horario de verano.
- Si un usuario reporta discrepancias en horas:
  1. Verificar que el dispositivo del usuario tenga la fecha y hora sincronizadas automáticamente.
  2. AlertaPy formatea todas las marcas con `Intl.DateTimeFormat('es-PY', { timeZone: 'America/Asuncion' })` forzando la hora oficial paraguaya.

---

### Incidente F: Limpieza de caché corrupta o actualización forzada de PWA

Si un cliente reporta comportamientos erráticos tras una nueva versión:
1. **Desde la aplicación:**
   - Abrir **Ajustes** y verificar el número de versión y estado de conexión.
2. **Desde el navegador:**
   - Abrir herramientas de desarrollador (`F12`) → **Application** → **Service Workers** → `Unregister`.
   - O navegar a `/?clear-cache=1` o pulsar `Ctrl + Shift + R` (`Cmd + Shift + R` en Mac).
3. **Poda automática de Service Worker:**
   - El Service Worker (`public/sw.js`) ejecuta poda FIFO automática manteniendo un tope estricto de **90 entradas** en `alertapy-runtime-data-v1`, impidiendo saturación de disco en dispositivos móviles.

---

## 3. Comandos de Validación y Mantenimiento

Antes de desplegar cualquier cambio a producción, ejecutar obligatoriamente:

```bash
# 1. Pruebas unitarias de evaluación de riesgos, umbrales, matemáticas de radar y fetchers
npm test

# 2. Verificación estricta de tipos TypeScript y ESLint
npm run lint

# 3. Compilación de producción y empaquetado de chunks
npm run build
```

El build debe mantener el chunk principal de radar (`ParaguayRadarMap`) en `≤ 250 kB` y el mapa debe sostener una tasa de animación de `≥ 50 fps`.
