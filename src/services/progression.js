import { supabase } from '../core/supabase.js';
import { calculateAverage } from '../domain/tennis.js';
import { newlyUnlockedAchievements, rankChallengeCandidates, challengeEvaluationResult, validateEvaluationCriteria, selectRecentObservationDays, evaluateManualChallenge } from '../domain/progression.js';

async function rows(query) { const { data, error } = await query; if (error) throw error; return data || []; }

export const progressionService = {
  async saveEvaluation({ playerId, coachId, scores, selectedCriteria, sessionId = null, playerVisibleComment = '', notifyPlayer = true }) {
    validateEvaluationCriteria(selectedCriteria);
    if (sessionId) {
      const { data: linkedSession, error: sessionError } = await supabase.from('training_sessions')
        .select('id').eq('id', sessionId).eq('player_id', playerId).eq('created_by', coachId).maybeSingle();
      if (sessionError) throw sessionError;
      if (!linkedSession) throw new Error('La séance sélectionnée ne correspond pas à ce joueur ou à ton espace coach.');
    }
    const score = calculateAverage(scores);
    const { data: evaluation, error } = await supabase.from('evaluations').insert({
      player_id: playerId, session_id: sessionId || null, created_by: coachId, ...scores, score,
      player_visible_comment: String(playerVisibleComment || '').trim()
    }).select('id,player_id,session_id,evaluated_at,score,technical_score,tactical_score,physical_score,mental_score,player_visible_comment,created_by,created_at').single();
    if (error) throw error;

    const detailRows = selectedCriteria.map(item => ({
      evaluation_id: evaluation.id,
      criterion_id: item.criterion_id,
      main_theme: item.main_theme,
      subtheme: item.subtheme || '',
      criterion: item.criterion,
      criterion_type: item.criterion_type,
      measured_value: item.measured_value === '' || item.measured_value == null ? null : Number(item.measured_value)
    }));
    let criteriaSaved = true;
    if (detailRows.length) {
      const { error: detailError } = await supabase.from('evaluation_criteria').insert(detailRows);
      if (detailError) {
        // Si les critères échouent, tenter d'annuler le bilan principal pour
        // permettre une nouvelle tentative sans créer de doublon.
        const { data: removed, error: cleanupError } = await supabase.from('evaluations')
          .delete().eq('id', evaluation.id).eq('created_by', coachId).select('id').maybeSingle();
        if (!cleanupError && removed) throw detailError;
        // La compensation n'a pas été confirmée : conserver le bilan et signaler
        // explicitement son état partiel, sans relancer les automatisations.
        criteriaSaved = false;
        console.error('Coach In · bilan enregistré sans ses critères, suppression compensatoire impossible', {
          detailError, cleanupError
        });
      }
    }

// L'enregistrement du bilan est prioritaire : les automatisations de progression
// ne doivent jamais faire échouer un bilan déjà sauvegardé.
if (criteriaSaved) {
  try {
    if (detailRows.length) await this.refreshAchievements(playerId, coachId);
    // Le suivi d'un défi avance aussi lorsqu'aucun critère n'est sélectionné.
    const hadActiveChallenge = await this.updateActiveChallenge(playerId, coachId, detailRows);
    if (!hadActiveChallenge) await this.createNextChallenge(playerId, coachId);
  } catch (progressionError) {
    console.error('Coach In · automatisation de progression après bilan', progressionError);
  }
}

let notificationSent = null;
if (notifyPlayer && criteriaSaved) {
  const { error: notificationError } = await supabase.rpc(
    'notify_player_existing_evaluation',
    { p_evaluation_id: evaluation.id }
  );
  notificationSent = !notificationError;
  if (notificationError) {
    // Le bilan est déjà enregistré : une panne de notification ne doit pas
    // faire croire à l'utilisateur que la sauvegarde a échoué ni provoquer un doublon.
    console.error('Coach In · notification du bilan non envoyée', notificationError);
  }
}

return { ...evaluation, criteria_saved: criteriaSaved, notification_sent: notificationSent };

  },

  async refreshAchievements(playerId, coachId) {
    // Ne lire que les bilans de ce joueur créés par ce coach : les réussites
    // restent ainsi strictement cloisonnées entre les différents coachs.
    const [playerEvaluations, existing] = await Promise.all([
      rows(supabase.from('evaluations').select('id,evaluated_at,created_at').eq('player_id', playerId).eq('created_by', coachId)),
      rows(supabase.from('player_achievements').select('criterion_id').eq('player_id', playerId).eq('coach_id', coachId))
    ]);

    const evaluationIds = playerEvaluations.map(row => row.id);
    if (!evaluationIds.length) return;

    const dateByEvaluation = new Map(playerEvaluations.map(row => [
      row.id, String(row.evaluated_at || row.created_at || '').slice(0, 10)
    ]));
    const history = (await rows(
      supabase.from('evaluation_criteria')
        .select('evaluation_id,criterion_id,criterion_type')
        .in('evaluation_id', evaluationIds)
        .eq('criterion_type', 'positive')
        .not('criterion_id', 'is', null)
    )).map(row => ({ ...row, observation_date: dateByEvaluation.get(row.evaluation_id) }));

    // newlyUnlockedAchievements compte les journées distinctes, pas les clics ni les bilans du même jour :
    // un même critère doit être positif sur au moins trois journées d'observation.
    const earned = newlyUnlockedAchievements(history, existing.map(row => row.criterion_id));
    if (!earned.length) return;

    const catalogIds = earned.map(row => row.criterion_id);
    const catalog = await rows(
      supabase.from('criteria_catalog').select('id,criterion').in('id', catalogIds)
    );
    const names = new Map(catalog.map(row => [row.id, row.criterion]));
    const inserts = earned.map(row => ({
      coach_id: coachId,
      player_id: playerId,
      criterion_id: row.criterion_id,
      criterion: names.get(row.criterion_id) || 'Compétence validée',
      validation_count: row.validation_count
    }));

    // Relecture juste avant insertion pour éviter de recréer une réussite déjà
    // débloquée si deux enregistrements de bilan arrivent presque simultanément.
    const { data: existingNow, error: checkError } = await supabase
      .from('player_achievements')
      .select('criterion_id')
      .eq('player_id', playerId)
      .eq('coach_id', coachId);
    if (checkError) throw checkError;

    const known = new Set((existingNow || []).map(row => row.criterion_id));
    const missing = inserts.filter(row => !known.has(row.criterion_id));
    if (!missing.length) return;

    // Notifier uniquement les réussites réellement créées, sans doublon concurrent.
    for (const achievement of missing) {
      const { data: created, error: insertError } = await supabase
        .from('player_achievements')
        .insert(achievement)
        .select('id')
        .single();
      if (insertError) {
        if (insertError.code === '23505') continue;
        throw insertError;
      }

      // La notification est créée automatiquement par le trigger SQL après insertion.
    }
  },

  async updateActiveChallenge(playerId, coachId, selectedRows = []) {
    const { data: challenge, error } = await supabase
      .from('player_challenges').select('*')
      .eq('player_id', playerId).eq('coach_id', coachId)
      .eq('status', 'active').maybeSingle();
    if (error) throw error;
    if (!challenge) return false;

    let currentValue = challenge.current_value;
    let success = false;
    let latestObservationDate = null;
    if (challenge.tracking_mode === 'frequency_3') {
      // Défi automatique : compter le critère sur les trois dernières journées d'observation du coach.
      const evaluations = await rows(
        supabase.from('evaluations').select('id,evaluated_at,created_at')
          .eq('player_id', playerId).eq('created_by', coachId)
          .order('evaluated_at', { ascending: false })
      );
      const observationDays = selectRecentObservationDays(evaluations, 3);
      if (observationDays.length < 3) return true;
      latestObservationDate = observationDays[0].date;
      if (challenge.last_observation_date && latestObservationDate <= challenge.last_observation_date) return true;
      const dateByEvaluation = new Map(observationDays.flatMap(day => day.rows.map(row => [row.id, day.date])));
      const ids = [...dateByEvaluation.keys()];
      const history = await rows(
        supabase.from('evaluation_criteria').select('evaluation_id')
          .in('evaluation_id', ids).eq('criterion_id', challenge.criterion_id)
          .eq('criterion_type', 'improvement')
      );
      currentValue = new Set(history.map(row => dateByEvaluation.get(row.evaluation_id)).filter(Boolean)).size;
      success = challengeEvaluationResult({
        measuredValue: currentValue, targetValue: challenge.target_value, operator: 'lte'
      });
    } else {
      // Un défi manuel n'évolue que sur une mesure explicite et exploitable.
      const manualResult = evaluateManualChallenge(selectedRows, challenge);
      if (!manualResult) return true;
      success = manualResult.success;
      currentValue = manualResult.currentValue;
    }

    const nextCount = success ? Number(challenge.consecutive_successes || 0) + 1 : 0;
    const changes = { current_value: currentValue, consecutive_successes: nextCount };
    if (challenge.tracking_mode === 'frequency_3' && latestObservationDate) changes.last_observation_date = latestObservationDate;
    if (nextCount >= 2) Object.assign(changes, { status: 'completed', completed_at: new Date().toISOString() });
    const { error: updateError } = await supabase.from('player_challenges').update(changes).eq('id', challenge.id);
    if (updateError) throw updateError;
    return true;
  },

  async createNextChallenge(playerId, coachId) {
    const [{ data: active, error: activeError }, { data: evaluations, error: evaluationError }, { data: unlocked, error: unlockedError }, { data: completed, error: completedError }] = await Promise.all([
      supabase.from('player_challenges').select('id').eq('player_id', playerId).eq('coach_id', coachId).eq('status', 'active').maybeSingle(),
      supabase.from('evaluations').select('id,evaluated_at,created_at,technical_score,tactical_score,physical_score,mental_score').eq('player_id', playerId).eq('created_by', coachId).order('evaluated_at', { ascending: false }),
      supabase.from('player_achievements').select('criterion_id').eq('player_id', playerId).eq('coach_id', coachId),
      supabase.from('player_challenges').select('criterion_id,completed_at').eq('player_id', playerId).eq('coach_id', coachId).eq('status', 'completed')
    ]);
    if (activeError) throw activeError;
    if (evaluationError) throw evaluationError;
    if (unlockedError) throw unlockedError;
    if (completedError) throw completedError;
    const observationDays = selectRecentObservationDays(evaluations || [], 3);
    if (active || observationDays.length < 3) return null;
    const latestCompletedDate = (completed || []).map(row => String(row.completed_at || '').slice(0, 10)).filter(Boolean).sort().at(-1);
    if (latestCompletedDate && latestCompletedDate >= observationDays[0].date) return null;

    const dateByEvaluation = new Map(observationDays.flatMap(day => day.rows.map(row => [row.id, day.date])));
    const ids = [...dateByEvaluation.keys()];
    const history = (await rows(
      supabase.from('evaluation_criteria')
        .select('evaluation_id,criterion_id,criterion,criterion_type,main_theme,subtheme,measured_value')
        .in('evaluation_id', ids).eq('criterion_type', 'improvement')
        .not('criterion_id', 'is', null)
    )).map(row => ({ ...row, observation_date: dateByEvaluation.get(row.evaluation_id) }));
    const excluded = [
      ...(unlocked || []).map(row => row.criterion_id),
      ...(completed || []).map(row => row.criterion_id)
    ].filter(Boolean);
    const suggestion = rankChallengeCandidates(history, observationDays)
      .find(row => !excluded.includes(row.criterion_id));
    if (!suggestion) return null;

    const { data: criterion, error: criterionError } = await supabase
      .from('criteria_catalog').select('main_theme,subtheme')
      .eq('id', suggestion.criterion_id).single();
    if (criterionError) throw criterionError;

    // Cible calculée sur l'historique réel : au moins une occurrence de moins
    // dans une fenêtre de trois journées, puis deux fenêtres consécutives réussies.
    const baseline = Number(suggestion.occurrences);
    const target = Math.max(0, baseline - 1);
    const themeLabel = [criterion.main_theme, criterion.subtheme].filter(Boolean).join(' · ');
    const objective = `Priorité : ${suggestion.criterion}. Sur les 3 prochaines journées de bilan, viser au maximum ${target} journée(s) où ce point est encore relevé comme difficulté (contre ${baseline}/3 actuellement).${themeLabel ? ' Secteur de travail : ' + themeLabel + '.' : ''} Le défi sera validé après deux périodes consécutives atteignant cet objectif.`;
    const { data: created, error: insertError } = await supabase
      .from('player_challenges')
      .insert({
        coach_id: coachId, player_id: playerId, criterion_id: suggestion.criterion_id,
        criterion: suggestion.criterion, objective, target_value: target,
        current_value: baseline, comparison_operator: 'lte', tracking_mode: 'frequency_3',
        last_observation_date: observationDays[0].date, status: 'active'
      })
      .select().single();
    if (insertError) throw insertError;
    return { ...created, main_theme: criterion.main_theme, subtheme: criterion.subtheme };
  }};
