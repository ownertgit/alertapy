/**
 * Helpers puros de configuración Web Push (sin `import.meta`) para compartir
 * entre el cliente navegador/Vite y las pruebas Node/CommonJS.
 */

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const clean = base64String.trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export function getConfiguredVapidPublicKey(
  env?: Record<string, string | undefined>
): string | null {
  const raw = env?.VITE_VAPID_PUBLIC_KEY;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length >= 20 ? trimmed : null;
}

export function getConfiguredPushApiBase(
  env?: Record<string, string | undefined>
): string {
  const raw = env?.VITE_PUSH_API_BASE;
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim().replace(/\/+$/, '');
  }
  return '/api/push';
}
