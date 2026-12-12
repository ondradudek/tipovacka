import type { PushPlatform, Push_Subscriptions } from '../types';
import { detectDevicePlatform } from './pwa';

export interface PushSubscribeResult {
  status: 'subscribed' | 'ios_unsupported' | 'permission_denied' | 'unsupported' | 'mock_subscribed';
  subscription?: Omit<Push_Subscriptions, 'subscription_id' | 'player_id' | 'updated_at'>;
  message: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Zaregistruje klientský prohlížeč k odběru Web Push notifikací (Android & Web).
 * Na platformě iOS vrací informativní stav `ios_unsupported` bez blokování aplikace.
 */
export async function registerWebPushSubscription(options?: {
  vapidPublicKey?: string;
  mockMode?: boolean;
}): Promise<PushSubscribeResult> {
  const platformInfo = detectDevicePlatform();

  if (platformInfo.isIos) {
    return {
      status: 'ios_unsupported',
      message:
        'Na platformě iOS nejsou v této verzi push notifikace podporovány. Aplikace funguje bez omezení.',
    };
  }

  const targetPlatform: PushPlatform = platformInfo.isAndroid ? 'android' : 'web';

  if (
    options?.mockMode ||
    !options?.vapidPublicKey ||
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return {
      status: 'mock_subscribed',
      subscription: {
        endpoint_or_token: `https://fcm.googleapis.com/fcm/send/mock-${targetPlatform}-${Date.now()}`,
        keys_json: JSON.stringify({
          p256dh: 'BMockClientPublicKeyBase64UrlEncodedValue00000000000000000000000000000000000000000000',
          auth: 'MockAuthSecret16Byte',
        }),
        platform: targetPlatform,
      },
      message: `Push připomínky aktivovány (${targetPlatform}).`,
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      status: 'permission_denied',
      message: 'Oprávnění k notifikacím nebylo uděleno v prohlížeči.',
    };
  }

  const registration = await navigator.serviceWorker.ready;
  let pushSub = await registration.pushManager.getSubscription();
  if (!pushSub) {
    const appServerKey = urlBase64ToUint8Array(options.vapidPublicKey);
    pushSub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const json = pushSub.toJSON();
  return {
    status: 'subscribed',
    subscription: {
      endpoint_or_token: pushSub.endpoint,
      keys_json: JSON.stringify(json.keys ?? {}),
      platform: targetPlatform,
    },
    message: `Push notifikace úspěšně zaregistrovány (${targetPlatform}).`,
  };
}
