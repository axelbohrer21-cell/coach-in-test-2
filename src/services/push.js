import { supabase } from '../core/supabase.js';
import { CONFIG } from '../config.js';

function decodeApplicationServerKey(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

function hasCurrentApplicationServerKey(subscription, value) {
  const current = subscription?.options?.applicationServerKey;
  if (!current) return false;
  const expected = decodeApplicationServerKey(value);
  const actual = new Uint8Array(current);
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
}

export async function getPushFunctionError(error, fallback = 'Erreur lors de la communication avec le service push.') {
  const response = error?.context;
  let payload = null;
  let raw = '';
  if (response && typeof response.clone === 'function') {
    try { payload = await response.clone().json(); } catch {
      try { raw = await response.clone().text(); } catch { /* response already consumed */ }
    }
  } else if (response && typeof response === 'object') {
    payload = response;
  }
  const message = payload?.error || payload?.message || raw || error?.message || fallback;
  const status = response?.status;
  return status ? `Push (${status}) : ${message}` : String(message || fallback);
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
    // A VAPID key rotation invalidates subscriptions created with the previous public key.
    // Renew them automatically on the next authenticated app start.
    if (subscription && (forceRenew || !hasCurrentApplicationServerKey(subscription, CONFIG.vapidPublicKey))) {
      const removed = await subscription.unsubscribe();
      if (!removed) throw new Error('Impossible de renouveler l’abonnement push de cet appareil. Réessaie depuis les réglages.');
      subscription = null;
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
    const { error } = await supabase.rpc('register_push_subscription', {
      p_endpoint: json.endpoint,
      p_subscription: json,
      p_user_agent: userAgent
    });
    if (error) {
      throw new Error(error.message || 'Supabase n’a pas pu enregistrer cet appareil.');
    }
    return subscription;
  }
};
