import { supabase } from '../core/supabase.js';
import { state } from '../core/state.js';
import { normalizeCoachTimeZone } from '../domain/coach-settings.js';

const DEFAULT_TIME_ZONE = 'Europe/Paris';

function requireCoach() {
  if (!state.user?.id || state.profile?.role !== 'coach') {
    throw new Error('Ces paramètres sont réservés au compte coach connecté.');
  }
  return state.user.id;
}

export const coachSettingsService = {
  async load() {
    const coachId = requireCoach();
    const { data, error } = await supabase
      .from('coach_settings')
      .select('coach_id,timezone,updated_at')
      .eq('coach_id', coachId)
      .maybeSingle();
    if (error) throw error;
    return data || { coach_id: coachId, timezone: DEFAULT_TIME_ZONE };
  },

  async save({ timezone }) {
    const coachId = requireCoach();
    const payload = {
      coach_id: coachId,
      timezone: normalizeCoachTimeZone(timezone),
      updated_at: new Date().toISOString()
    };
    const { data, error } = await supabase
      .from('coach_settings')
      .upsert(payload, { onConflict: 'coach_id' })
      .select('coach_id,timezone,updated_at')
      .single();
    if (error) throw error;
    return data;
  }
};
