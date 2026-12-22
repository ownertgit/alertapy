import {
  getConfiguredPushApiBase as resolvePushApiBase,
  getConfiguredVapidPublicKey as resolveVapidPublicKey,
  urlBase64ToUint8Array,
} from './webPushConfig';

export { urlBase64ToUint8Array };

export type BackgroundPushStatus =
  | 'unsupported'
  | 'unconfigured'
  | 'subscribed'
  | 'unsubscribed';

export interface BackgroundPushActionResult {
  ok: boolean;
  status: BackgroundPushStatus | 'denied' | 'error';
  message: string;
}

const PUSH_REQUEST_TIMEOUT_MS = 10_000;

export function getConfiguredVapidPublicKey(): string | null {
  return resolveVapidPublicKey({
    VITE_VAPID_PUBLIC_KEY: import.meta.env.VITE_VAPID_PUBLIC_KEY,
  });
}

export function getConfiguredPushApiBase(): string {
  return resolvePushApiBase({
    VITE_PUSH_API_BASE: import.meta.env.VITE_PUSH_API_BASE,
  });
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

async function postPushJson(url: string, body: unknown): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PUSH_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function getBackgroundPushStatus(): Promise<BackgroundPushStatus> {
  if (!isWebPushSupported()) return 'unsupported';
  if (!getConfiguredVapidPublicKey()) return 'unconfigured';
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return sub ? 'subscribed' : 'unsubscribed';
  } catch {
    return 'unsubscribed';
  }
}

export async function subscribeBackgroundPush(
  monitoredDepartmentIds: string[]
): Promise<BackgroundPushActionResult> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      status: 'unsupported',
      message: 'Este navegador no soporta Web Push en segundo plano.',
    };
  }

  const vapidKey = getConfiguredVapidPublicKey();
  if (!vapidKey) {
    return {
      ok: false,
      status: 'unconfigured',
      message:
        'Web Push en segundo plano requiere configurar VITE_VAPID_PUBLIC_KEY y un servidor de envío (ver docs/BACKGROUND_SIREN_AND_PUSH.md).',
    };
  }

  if (Notification.permission !== 'granted') {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return {
        ok: false,
        status: 'denied',
        message: 'Permiso de notificaciones denegado en el dispositivo.',
      };
    }
  }

  let createdSub: PushSubscription | null = null;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      createdSub = sub;
    }

    const res = await postPushJson(`${getConfiguredPushApiBase()}/subscribe`, {
      subscription: sub.toJSON(),
      monitoredDepartmentIds,
    });
    if (!res.ok) {
      if (createdSub) {
        await createdSub.unsubscribe().catch(() => {});
      }
      return {
        ok: false,
        status: 'error',
        message: `No se pudo registrar la suscripción en el servidor (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      status: 'subscribed',
      message:
        'Notificaciones en segundo plano activadas. Recibirás alertas del sistema incluso con la app cerrada (con el tono del dispositivo).',
    };
  } catch (err) {
    if (createdSub) {
      await createdSub.unsubscribe().catch(() => {});
    }
    return {
      ok: false,
      status: 'error',
      message:
        err instanceof Error
          ? `Error al activar Web Push: ${err.message}`
          : 'Error desconocido al activar Web Push.',
    };
  }
}

export async function unsubscribeBackgroundPush(): Promise<BackgroundPushActionResult> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      status: 'unsupported',
      message: 'Este navegador no soporta Web Push en segundo plano.',
    };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      if (getConfiguredVapidPublicKey()) {
        await postPushJson(`${getConfiguredPushApiBase()}/unsubscribe`, { endpoint }).catch(
          () => {}
        );
      }
    }
    return {
      ok: true,
      status: getConfiguredVapidPublicKey() ? 'unsubscribed' : 'unconfigured',
      message: 'Suscripción de notificaciones en segundo plano desactivada en este dispositivo.',
    };
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      message:
        err instanceof Error
          ? `No se pudo desactivar Web Push: ${err.message}`
          : 'No se pudo desactivar Web Push.',
    };
  }
}

export async function syncBackgroundPushSubscription(
  monitoredDepartmentIds: string[]
): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  const vapidKey = getConfiguredVapidPublicKey();
  if (!vapidKey || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
    }
    const res = await postPushJson(`${getConfiguredPushApiBase()}/subscribe`, {
      subscription: sub.toJSON(),
      monitoredDepartmentIds,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getCurrentPushSubscriptionPayload(
  monitoredDepartmentIds: string[]
): Promise<{
  endpoint: string;
  p256dh: string;
  auth: string;
  monitoredDepartmentIds: string[];
  deviceLabel: string;
  active: boolean;
} | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return null;
    const json = sub.toJSON();
    const endpoint = typeof json.endpoint === 'string' ? json.endpoint : '';
    const p256dh = typeof json.keys?.p256dh === 'string' ? json.keys.p256dh : '';
    const authKey = typeof json.keys?.auth === 'string' ? json.keys.auth : '';
    if (!endpoint.startsWith('https://') || p256dh.length < 16 || authKey.length < 8) return null;
    const ua = navigator.userAgent || '';
    const deviceLabel = /Android/i.test(ua)
      ? 'Android PWA'
      : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS PWA'
      : /Windows|Mac|Linux/i.test(ua)
      ? 'Navegador Escritorio'
      : 'Navegador PWA';
    return {
      endpoint,
      p256dh,
      auth: authKey,
      monitoredDepartmentIds,
      deviceLabel,
      active: true,
    };
  } catch {
    return null;
  }
}
