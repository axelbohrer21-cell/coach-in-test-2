/** Configuration publique chargée depuis l'environnement Vercel. */
function buildRuntimeConfig(value) {
  return Object.freeze({
    supabaseUrl: value.supabaseUrl,
    supabaseAnonKey: value.supabaseAnonKey,
    appName: 'Coach In',
    vapidPublicKey: 'BDWLCIv7_fXVqXO17_-ZVjNDU8aT4uPt12cjGQOuJOKwTenM26Dh1nHMa4whfY6xSL85v3glB_NmDGxJbOfpESM',
    timezone: 'Europe/Paris',
    coachEmail: 'Axel.bohrer21@gmail.com'
  });
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function requestRuntimeConfig() {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('/api/config?runtime=1', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal: controller.signal
      });
      if (!response.ok) {
        const error = new Error(`Configuration de production indisponible (HTTP ${response.status}).`);
        error.status = response.status;
        throw error;
      }
      const value = await response.json();
      if (!value?.supabaseUrl || !value?.supabaseAnonKey) {
        throw new Error('La configuration de production est incomplète.');
      }
      const url = new URL(value.supabaseUrl);
      if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co')) {
        throw new Error('L’adresse de la base de production est invalide.');
      }
      if (typeof value.supabaseAnonKey !== 'string' || value.supabaseAnonKey.length < 20) {
        throw new Error('La clé publique Supabase est invalide.');
      }
      return buildRuntimeConfig(value);
    } catch (error) {
      lastError = error;
      // Une erreur de configuration serveur ne sera pas masquée par un repli vers la préproduction.
      if (error?.status && error.status >= 400 && error.status < 500 && error.status !== 429) break;
      if (attempt < 2) await wait(700 * (attempt + 1));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError || new Error('Le service de configuration ne répond pas.');
}

async function loadRuntimeConfig() {
  try {
    return await requestRuntimeConfig();
  } catch (error) {
    // En production, ne jamais basculer silencieusement vers une autre base.
    if (import.meta.env?.DEV === true && import.meta.env?.VITE_SUPABASE_URL && import.meta.env?.VITE_SUPABASE_ANON_KEY) {
      console.warn('Coach In : configuration locale explicite utilisée en développement.', error);
      return buildRuntimeConfig({
        supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
        supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY
      });
    }
    console.error('Coach In : chargement de la configuration Supabase impossible.', error);
    throw new Error(`Impossible de charger la configuration Coach In (${error?.message || 'erreur réseau'}). Réessaie dans quelques instants. Aucune base de test ne sera utilisée en remplacement.`);
  }
}

export const CONFIG = await loadRuntimeConfig();

export function validateConfig() {
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey) {
    throw new Error('Configuration Supabase manquante.');
  }
}
