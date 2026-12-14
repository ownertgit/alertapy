# AlertaPy

Aplicación web progresiva (PWA) para monitoreo meteorológico, visualización de satélite GOES-19, ecos de radar RainViewer y alertas de peligro en pantalla para los 19 nodos departamentales de Paraguay.

> **Aviso importante:** Todas las alertas e índices mostrados son **estimaciones basadas en modelos numéricos** (Open-Meteo / ECMWF / GFS / CAMS) y datos satelitales/radar de terceros. **No sustituyen los avisos oficiales** de la [Dirección de Meteorología e Hidrología (DMH)](https://www.meteorologia.gov.py) ni las directivas de la [Secretaría de Emergencia Nacional (SEN)](https://www.sen.gov.py).

## Fuentes de datos

- **Telemetría y pronóstico horario / 7 días:** [Open-Meteo Forecast API](https://open-meteo.com/) (ECMWF / GFS / ICON) con zona horaria `America/Asuncion`.
- **Calidad del aire y humo (US AQI, PM2.5, PM10):** [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api) (CAMS Copernicus). Cuando la API no responde o no entrega datos, la sección muestra explícitamente `"No disponible"`.
- **Satélite geoestacionario en vivo:** NOAA / SSEC RealEarth **GOES-19** (Banda 13 IR 10.3 µm, Gradiente Térmico y GeoColor).
- **Radar Doppler regional:** [RainViewer Weather Maps API](https://www.rainviewer.com/).
- **Cartografía base:** ArcGIS World Dark Gray Canvas.

## Arquitectura de notificaciones (Opción B: cliente puro, sin backend)

AlertaPy funciona **100 % en el navegador del cliente (sin servidor backend propio)** y utiliza **Avisos en Pantalla** con la aplicación abierta:

- No utiliza servidor Push ni claves VAPID remotas; los avisos locales (`Notification` / `ServiceWorkerRegistration.showNotification`) y la sirena de emergencia sintetizada (`Web Audio API`) se disparan cuando la aplicación está abierta o en primer plano.
- Las preferencias de usuario, umbrales personalizados e historial de avisos (hasta 50 eventos) se guardan exclusivamente en `localStorage`.
- La geolocalización opcional del usuario envía únicamente las coordenadas latitud/longitud seleccionadas a Open-Meteo para consultar el punto elegido.

## Desarrollo local

Requisitos: Node.js 22+ y npm.

```bash
npm install
npm run dev
```

### Variables de entorno

Copiá `.env.example` a `.env` si querés habilitar escenarios de simulacro en entorno local:

```env
# Habilita el selector de simulacro en la interfaz (por defecto deshabilitado en producción)
VITE_ALLOW_SIMULATION="false"
```

Cuando `VITE_ALLOW_SIMULATION` no es `'true'`, el selector de escenarios no se renderiza y los simulacros quedan deshabilitados por defecto.

## Scripts disponibles

- `npm run dev` — Inicia el servidor de desarrollo en el puerto 3000.
- `npm run build` — Compila la aplicación para producción en `dist/` y estampa el hash de caché del Service Worker.
- `npm run lint` — Ejecuta verificación estricta de tipos (`tsc --noEmit`).
- `npm test` — Ejecuta la suite de pruebas unitarias sobre evaluación de riesgos, umbrales y mensajes de alerta.

## Despliegue en Vercel

El proyecto incluye `vercel.json` configurado para SPA + PWA con:
- Cabeceras `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- Caché inmutable (`max-age=31536000, immutable`) para `/assets/*` y `no-store` para `/sw.js`.
- Fallback offline completo (`/offline.html`).

## Teléfonos de emergencia en Paraguay

- **911:** Policía Nacional
- **132:** Bomberos Voluntarios (CBVP)
- **160:** ANDE (cables caídos y riesgo eléctrico)
- **131:** SEME Emergencias Médicas

## Licencia

MIT
