import { CONFIG, validateConfig } from '../config.js';

validateConfig();
if (!window.supabase?.createClient) {
  throw new Error('La bibliothèque Supabase n’a pas été chargée. Vérifie ta connexion internet.');
}

// Supprime uniquement l'ancienne session persistée par les versions précédentes.
// Les préférences et autres données locales de Coach In restent intactes.
try {
  window.localStorage.removeItem('coach-in-auth');
} catch (error) {
  console.warn('Coach In : impossible de nettoyer l’ancienne session locale.', error);
}

export const supabase = window.supabase.createClient(
  CONFIG.supabaseUrl,
  CONFIG.supabaseAnonKey,
  {
    auth: {
      // La session reste active pendant l'utilisation de l'application,
      // mais elle n'est jamais restaurée après une fermeture ou actualisation.
      persistSession: false,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'coach-in-auth'
    }
  }
);
