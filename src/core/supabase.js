import { createClient } from '@supabase/supabase-js';
import { CONFIG, validateConfig } from '../config.js';

validateConfig();

export const supabase = (typeof window !== 'undefined' && window.supabase?.createClient
  ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey)
  : createClient(
  CONFIG.supabaseUrl,
  CONFIG.supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'coach-in-auth'
    }
  }
));
