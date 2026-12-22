# Checklist de Producción en Vercel (AlertaPy)

## Lo que Vercel YA configura automáticamente (sin tocar nada)
Al desplegar este repositorio en Vercel, **todo esto funciona de inmediato con cero variables de entorno**:
- **Caché global compartida automática (`/api/*`):**
  - `/api/radar-snapshot`: obtiene RainViewer una vez y lo cachea en el CDN de Vercel por **2 minutos** (`s-maxage=120, stale-while-revalidate=300`).
  - `/api/realearth-snapshot`: obtiene timestamps GOES-19 una vez y los cachea por **3 minutos**.
  - `/api/weather-snapshot`: consulta Open-Meteo (19 departamentos + ICON + GFS + calidad del aire) en lote y lo cachea por **3 minutos**.
  - Todos los usuarios reciben respuestas rápidas sin saturar las APIs ni caer en límites HTTP 429. En desarrollo local o si `/api/*` no está disponible, la app usa automáticamente **Firestore → caché local (`IndexedDB`) → APIs directas**.
- **Conexión y reglas de Firestore:** `firebase-applet-config.json` ya está incluido y `firestore.rules` ya está desplegado en `khaki-balm-2g33w`.
- **Seguridad y PWA:** `vercel.json` excluye `/api/*` y assets estáticos del rewrite SPA, y aplica CSP + cabeceras de seguridad.

## Lo único que Vercel NO puede automatizar (límites de seguridad de Google y navegadores)
1. **Autorizar tu dominio en Firebase Auth (1 sola vez, ~30 segundos):**
   - Abrí Firebase Console → **Authentication → Settings → Authorized domains**.
   - Agregá tu dominio `*.vercel.app` (y tu dominio propio). Google bloquea el botón **Ingresar con Google** en dominios no autorizados para evitar phishing.
2. **Claves privadas VAPID (solo si querés Web Push con la app cerrada):**
   - Las claves privadas nunca deben subirse al repositorio. Seguí `docs/FIREBASE_CRON_SYNC.md` y `docs/BACKGROUND_SIREN_AND_PUSH.md` cuando quieras activar push en segundo plano.
3. **Prueba final en celular real:**
   - Verificar instalación PWA, ícono de alerta monocromático en Android y pantalla en `360×640`, `768×1024` y `1440×900`.
