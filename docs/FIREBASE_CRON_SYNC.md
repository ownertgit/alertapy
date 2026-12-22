# Actualización automática en Firestore y envío de alertas Web Push

## Qué ya está funcionando en la app
- **Lectura rápida compartida**: al abrir AlertaPy, se leen una sola vez `radarSnapshots/latest` y `realEarthSnapshots/latest` desde Firestore (si tienen menos de 15 min) para mostrar el mapa y los timestamps al instante antes de consultar las APIs externas.
- **Sincronización por usuario (Google Login)**: las preferencias (`users/{uid}/settings/preferences`), el historial de alertas (`users/{uid}/alertHistory`) y los dispositivos Web Push (`users/{uid}/pushSubscriptions`) se guardan y sincronizan de forma privada bajo las reglas de `firestore.rules`.
- **Publicación manual (Admin)**: en la pestaña **Ajustes → Nube Firestore**, el administrador verificado puede publicar al instante el snapshot actual de RainViewer, GOES-19 y el resumen climático de los 19 departamentos.

## Por qué se necesita un cron de servidor
Firestore es una base de datos: **no llama APIs externas ni envía Web Push por sí solo**. Además, los proyectos Starter alojados por AI Studio no habilitan acceso de servidor IAM (`firebase-admin`) desde servidores externos.

Para automatizar la actualización cada **2–5 minutos** (recomendado frente a 1 min porque RainViewer/RealEarth actualizan cada ~5–10 min y Open-Meteo cada ~15 min):

1. Usá un **proyecto de Firebase propio** (o conectá tu cuenta de servicio en Cloud Run / Cloud Functions / Vercel Cron).
2. Programá un job cada **2–5 minutos** con estas responsabilidades:
   - Consultar una sola vez:
     - `https://api.rainviewer.com/public/weather-maps.json` → escribir `radarSnapshots/latest`
     - `https://realearth.ssec.wisc.edu/api/times?products=NOAA-ERR,G19-ABI-FD-BAND13,G19-ABI-FD-BAND13-GRAD,G19-ABI-FD-geo-color,glmgroupdensity` → escribir `realEarthSnapshots/latest`
     - Open-Meteo para los 19 departamentos → escribir `weatherSnapshots/latest`
   - Evaluar severidades (`peligro` / `extremo`) usando la misma regla de frescura (< 45 min).
   - Leer suscripciones activas de `collectionGroup('pushSubscriptions')` donde `active == true` y `monitoredDepartmentIds` contenga el departamento afectado, y enviar la notificación con `web-push` usando las claves VAPID del entorno (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
   - Eliminar suscripciones que respondan HTTP `404` o `410` (expiradas).

## Variables de entorno necesarias (solo en el servidor cron)
- `FIREBASE_PROJECT_ID` / `FIREBASE_DATABASE_ID`
- `GOOGLE_APPLICATION_CREDENTIALS` (o JSON de cuenta de servicio en secreto)
- `VAPID_PUBLIC_KEY` (la misma que `VITE_VAPID_PUBLIC_KEY` en el frontend)
- `VAPID_PRIVATE_KEY` (nunca en el cliente)
- `VAPID_SUBJECT` (ej. `mailto:tu-correo@dominio.com`)

## Recordatorio sobre sirena continua en segundo plano
En Android e iOS, una PWA web cerrada recibe la notificación Web Push con el **tono del sistema y vibración** (no puede sintetizar una sirena continua mediante Web Audio). Para alarma tipo sirena continua con pantalla bloqueada se requiere un empaquetado nativo (ej. Capacitor + FCM con canal de alarma de alta prioridad).
