import { createClient } from '@supabase/supabase-js';
import { CONFIG, validateConfig } from '../config.js';

validateConfig();

export const supabase = createClient(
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
);
