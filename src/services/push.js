import { supabase } from '../core/supabase.js';
import { CONFIG } from '../config.js';

function decodeApplicationServerKey(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

export const pushService = {
  async enable(userId, { forceRenew = false } = {}) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      throw new Error('Les notifications push ne sont pas prises en charge par ce navigateur. Sur iPhone, ajoute Coach In à l’écran d’accueil et ouvre l’application installée.');
    }
    if (!CONFIG.vapidPublicKey) throw new Error('Le service push n’est pas encore configuré.');
    if (Notification.permission === 'denied') {
      throw new Error('Les notifications sont bloquées dans les réglages de cet appareil. Autorise-les pour Coach In puis réessaie.');
    }
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Tu n’as pas autorisé les notifications.');
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && forceRenew) {
      const removed = await subscription.unsubscribe();
      if (removed) subscription = null;
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(CONFIG.vapidPublicKey)
      });
    }
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error('L’abonnement de cet appareil est incomplet. Réessaie d’activer les notifications.');
    const userAgent = navigator.userAgent;
    const deviceLabel = /iphone/i.test(userAgent) ? 'iPhone'
      : /ipad/i.test(userAgent) ? 'iPad'
      : /android/i.test(userAgent) ? 'Android'
      : /macintosh/i.test(userAgent) ? 'Mac'
      : /windows/i.test(userAgent) ? 'Windows'
      : 'Appareil non identifié';
    const devicePlatform = /iphone|ipad/i.test(userAgent) ? 'iOS'
      : /android/i.test(userAgent) ? 'Android'
      : /macintosh/i.test(userAgent) ? 'macOS'
      : /windows/i.test(userAgent) ? 'Windows'
      : 'Autre';
    const now = new Date().toISOString();
    const { error } = await supabase.from('push_subscriptions').upsert({
      user_id: userId,
      endpoint: json.endpoint,
      subscription: json,
      user_agent: userAgent,
      device_label: deviceLabel,
      device_platform: devicePlatform,
      consented_at: now,
      last_seen_at: now,
      updated_at: now
    }, { onConflict: 'endpoint' });
    if (error) throw error;
    return subscription;
  }
};
