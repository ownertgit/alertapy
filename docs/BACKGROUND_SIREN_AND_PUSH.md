# Notificaciones en segundo plano y sirena con la app cerrada

AlertaPy es una PWA **100 % cliente** por defecto. Este documento explica qué funciona hoy en el navegador, qué impiden Android/iOS en PWAs y cómo activar cada nivel de entrega real.

---

## Qué ya funciona en esta versión

- **Ícono monocromático real para Android**: `public/notification-badge-96x96.png` (96×96 RGBA blanco sobre transparente) evita el cuadrado blanco en la barra de estado.
- **Notificaciones enriquecidas**: `renotify: true`, `requireInteraction` en niveles `peligro`/`extremo`, vibración escalada por severidad y acciones (`Ver Radar`, `Protocolos`).
- **Sirena local calibrada**: ganancia con limitador (`DynamicsCompressorNode`), soporte de estado `'interrupted'` en iOS Safari, sincronización única con `prefs.sirenEnabled` y registro verídico de `sirenTriggered` en el historial.
- **Service Worker preparado para Web Push real**: `public/sw.js` ya escucha `push`, `pushsubscriptionchange` y enruta `notificationclick` por departamento y pestaña.
- **Cliente Web Push listo**: `src/services/webPushClient.ts` gestiona la suscripción cuando se configura `VITE_VAPID_PUBLIC_KEY`.

---

## Limitación fundamental de PWAs (Android e iOS)

Un Service Worker **no tiene acceso a Web Audio (`AudioContext`) ni a `<audio>`**.
Además, `registration.showNotification()` **no admite audio continuo personalizado** en navegadores modernos.

| Capacidad | App abierta (hoy) | PWA + Web Push real (Opción A) | App nativa Android / Capacitor (Opción B) |
| --- | :---: | :---: | :---: |
| Aviso con app cerrada / pantalla apagada | No | **Sí** | **Sí** |
| Vibración personalizada en Android | Sí | Sí | Sí |
| Tono corto de notificación del sistema | Sí | **Sí** | Sí |
| Sirena continua de 20–30 s en segundo plano | Sí (si el audio está desbloqueado) | **No** (límite del SO/navegador) | **Sí** (canal de alarma + audio nativo) |
| Saltar modo Silencio / No Molestar | No | No | Sí (con permiso explícito del usuario) |

---

## Opción A — Activar Web Push real en la PWA

1. **Generar par de claves VAPID** (en tu máquina, sin subir la privada al repo):
   ```bash
   npx web-push generate-vapid-keys
   ```
2. **Configurar variables de entorno** (en Vercel u otro backend):
   - Cliente (pública): `VITE_VAPID_PUBLIC_KEY=<publicKey>`
   - Cliente (opcional): `VITE_PUSH_API_BASE=/api/push`
   - Servidor (privadas, **nunca** prefijo `VITE_`):
     - `VAPID_PUBLIC_KEY=<publicKey>`
     - `VAPID_PRIVATE_KEY=<privateKey>`
     - `VAPID_SUBJECT=mailto:tu-correo@dominio.py`
3. **Implementar dos endpoints y un cron**:
   - `POST /api/push/subscribe`: guarda `{ subscription, monitoredDepartmentIds }` validando que `subscription.endpoint` sea `https://` y que los IDs existan en `PARAGUAY_DEPARTMENTS`.
   - `POST /api/push/unsubscribe`: elimina el `endpoint`.
   - **Cron cada 5–10 min**: consulta Open-Meteo para los 19 departamentos, aplica `evaluateDepartmentHazards` + `evaluateStaleAlertGuard` (máx. 45 min), y envía con `web-push` (`urgency: 'high'`, `TTL: 900`) este payload JSON que `public/sw.js` ya procesa:
     ```json
     {
       "title": "EMERGENCIA CRÍTICA · Asunción",
       "body": "Ráfagas de 92 km/h y lluvia intensa. Resguárdese.",
       "tag": "alertapy-asuncion",
       "departmentId": "asuncion",
       "severity": "extremo",
       "url": "/?tab=radar&dept=asuncion"
     }
     ```
   - Elimina automáticamente las suscripciones que respondan HTTP `404` o `410` (Gone).

---

## Opción B — Sirena real en segundo plano (App móvil Android / iOS)

Para hacer sonar una sirena de emergencia larga con la pantalla apagada o la app cerrada:

1. **Envolver `dist/` con Capacitor** en un repositorio o carpeta separada de empaquetado nativo:
   - `npm run build` genera el bundle web en `dist/`.
   - `@capacitor/android` carga `dist/` y permite ejecutar código nativo Kotlin/Java.
2. **Android (FCM de alta prioridad + Canal de Alarma)**:
   - Enviar mensajes `data` con `priority: "high"` vía Firebase Cloud Messaging (FCM).
   - En un `FirebaseMessagingService`, crear un `NotificationChannel` con `NotificationManager.IMPORTANCE_HIGH`, atributos de audio `AudioAttributes.USAGE_ALARM` y archivo `res/raw/alertapy_siren.wav`.
   - Opcionalmente, ofrecer al usuario un ajuste explícito para solicitar acceso a **No Molestar** (`NotificationPolicyAccess`) y exclusión de optimización de batería.
3. **iOS**:
   - Requiere el permiso especial **Critical Alerts** de Apple (`com.apple.developer.usernotifications.critical-alerts`), reservado para apps de seguridad/emergencias. Sin esa aprobación, iOS solo permite el sonido estándar de notificación de hasta ~30 s respetando el interruptor de silencio.
