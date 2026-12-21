import { supabase } from '../core/supabase.js';
import { validateBooking } from '../domain/tennis.js';
import { isPrivateLessonDateAllowed, isHolidayStageCourtBlocked } from '../domain/group-calendar.js';

/** Toutes les mutations de réservation passent par des RPC atomiques côté PostgreSQL. */
export const bookingService = {
  async request({ coachId, date, time, duration, court, now = new Date() }) {
    validateBooking({ date, time, duration, court, now });
    if (!isPrivateLessonDateAllowed(date, { allowSchoolHolidays: true })) throw new Error('Les cours particuliers ne sont pas disponibles le dimanche ou les jours fériés (sauf le 8 mai).');
    if (isHolidayStageCourtBlocked(date, time, Number(duration), Number(court))) throw new Error('Ce terrain est occupé par un stage enfants de 9 h 30 à 16 h 30. Choisis le terrain 4 ou un autre horaire.');
    const { data, error } = await supabase.rpc('request_private_booking', {
      p_coach_id: coachId,
      p_session_date: date,
      p_start_time: time,
      p_duration_minutes: Number(duration),
      p_court_number: Number(court)
    });
    if (error) throw error;
    return data;
  },
  async review(requestId, decision, note = '') {
    if (!['accepted', 'rejected'].includes(decision)) throw new Error('Décision invalide.');
    const { data, error } = await supabase.rpc('review_private_booking', {
      p_request_id: requestId,
      p_decision: decision,
      p_coach_note: note
    });
    if (error) throw error;
    return data;
  },
  async cancel(requestId) {
    const { data, error } = await supabase.rpc('cancel_private_booking', { p_request_id: requestId });
    if (error) throw error;
    return data;
  }
};
