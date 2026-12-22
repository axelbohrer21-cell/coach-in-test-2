import { supabase } from '../core/supabase.js';
import { state } from '../core/state.js';

export const mentalLearningService = {
  async loadCurrentUserResponses() {
    const { data, error } = await supabase.from('mental_course_responses')
      .select('id,player_id,coach_id,module_id,module_title,answers,submitted_at')
      .order('submitted_at', { ascending: false }).limit(150);
    if (error) throw error;
    return data || [];
  },
  async savePlayerResponse({ moduleId, moduleTitle, answers }) {
    if (state.profile?.role !== 'player' || !state.user?.id) throw new Error('Connecte-toi avec ton compte joueur pour envoyer tes réponses.');
    let coachId = state.profile.primary_coach_id || null;
    if (!coachId) {
      const { data, error } = await supabase.from('coach_players').select('coach_id').eq('player_id', state.user.id).limit(2);
      if (error) throw error;
      if (data?.length === 1) coachId = data[0].coach_id;
    }
    if (!coachId) throw new Error('Ton coach principal ne semble pas encore associé à ton compte. Contacte ton coach avant d’envoyer tes réponses.');
    const payload = { player_id: state.user.id, coach_id: coachId, module_id: String(moduleId || ''), module_title: String(moduleTitle || ''), answers: answers || {} };
    const { data, error } = await supabase.from('mental_course_responses').insert(payload)
      .select('id,player_id,coach_id,module_id,module_title,answers,submitted_at').single();
    if (error) throw error;
    return data;
  }
};
