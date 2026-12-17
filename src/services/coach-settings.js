import { supabase } from '../core/supabase.js';
import { state } from '../core/state.js';
import { normalizeCoachTimeZone, normalizeCoachProfileName, normalizeCoachProfileDetails } from '../domain/coach-settings.js';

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
      .select('coach_id,timezone,phone,professional_title,bio,updated_at')
      .eq('coach_id', coachId)
      .maybeSingle();
    if (error) throw error;
    return data || { coach_id: coachId, timezone: DEFAULT_TIME_ZONE, phone: null, professional_title: null, bio: null };
  },

  async save({ timezone }) {
    const coachId = requireCoach();
    const payload = {
      coach_id: coachId,
      timezone: normalizeCoachTimeZone(timezone),
      phone: state.coachSettings?.phone ?? null,
      professional_title: state.coachSettings?.professional_title ?? null,
      bio: state.coachSettings?.bio ?? null,
      updated_at: new Date().toISOString()
    };
    const { data, error } = await supabase
      .from('coach_settings')
      .upsert(payload, { onConflict: 'coach_id' })
      .select('coach_id,timezone,phone,professional_title,bio,updated_at')
      .single();
    if (error) throw error;
    return data;
  },

  async updateProfileName({ firstName, lastName }) {
    requireCoach();
    const profile = normalizeCoachProfileName({ firstName, lastName });
    const { data, error } = await supabase.rpc('update_own_coach_profile', {
      p_first_name: profile.firstName,
      p_last_name: profile.lastName
    });
    if (error) throw error;
    return data;
  },

  async saveProfileDetails(details) {
    const coachId = requireCoach();
    const normalized = normalizeCoachProfileDetails(details);
    const payload = {
      coach_id: coachId,
      timezone: state.coachSettings?.timezone || DEFAULT_TIME_ZONE,
      phone: normalized.phone,
      professional_title: normalized.professionalTitle,
      bio: normalized.bio,
      updated_at: new Date().toISOString()
    };
    const { data, error } = await supabase
      .from('coach_settings')
      .upsert(payload, { onConflict: 'coach_id' })
      .select('coach_id,timezone,phone,professional_title,bio,updated_at')
      .single();
    if (error) throw error;
    return data;
  }
};
