import { OBJECTIVES, buildCurriculumActivities } from './session-curriculum.js';

const normalize = value => String(value || '')
  .toLocaleLowerCase('fr')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

function objectiveSummary(goal) {
  return { id: goal.id, theme: goal.theme, label: goal.label, intent: goal.intent, success: goal.success, profile: goal.profile };
}

/**
 * Relie un critère exact du catalogue au programme Coach In.
 * Les correspondances ambiguës ne prescrivent aucun exercice : le coach choisit d'abord l'intention.
 */
export function findVideoCurriculumMatches(theme, criterion, { duration = 60, customExercises = [] } = {}) {
  const wantedTheme = normalize(theme);
  const wantedCriterion = normalize(criterion);
  if (!wantedCriterion) return [];
  const exact = OBJECTIVES.filter(goal => (goal.criteria || []).some(item => normalize(item) === wantedCriterion));
  const sameTheme = exact.filter(goal => normalize(goal.theme) === wantedTheme);
  const candidates = sameTheme.length ? sameTheme : exact;
  const ambiguous = candidates.length > 1;
  return candidates.map(goal => ({
    objective: objectiveSummary(goal),
    activities: ambiguous ? [] : buildCurriculumActivities(goal, duration, customExercises, criterion),
    match_type: sameTheme.length ? 'theme_and_criterion' : 'criterion_only',
    needs_coach_choice: ambiguous,
    coach_confirmation_required: true,
    evidence_policy: 'Le critère est sélectionné dans le catalogue. La vidéo ne confirme pas seule le défaut ; le coach valide l’observation avant de prescrire.'
  }));
}

export function buildVideoLearningPlan({
  theme, criterion, coachStatus = 'to_review', coachObservation = '', selectedObjectiveId = '', duration = 60, customExercises = []
} = {}) {
  const matches = findVideoCurriculumMatches(theme, criterion, { duration, customExercises });
  if (!matches.length) {
    return {
      status: 'no_catalogue_match',
      coach_confirmation_required: true,
      message: 'Aucun critère exact correspondant n’a été trouvé dans le catalogue Coach In. Aucune correction automatique n’est proposée.',
      matches: [], activities: []
    };
  }
  const isAmbiguous = matches.some(match => match.needs_coach_choice);
  const selectedGoal = isAmbiguous && selectedObjectiveId
    ? OBJECTIVES.find(goal => goal.id === selectedObjectiveId && matches.some(match => match.objective.id === selectedObjectiveId))
    : null;
  if (isAmbiguous && !selectedGoal) {
    return {
      status: 'coach_choice_required',
      coach_confirmation_required: true,
      message: 'Plusieurs intentions pédagogiques correspondent à ce critère. Le coach doit choisir la situation de jeu avant de construire la séance.',
      matches, activities: []
    };
  }
  const match = selectedGoal
    ? { objective: objectiveSummary(selectedGoal), activities: buildCurriculumActivities(selectedGoal, duration, customExercises, criterion) }
    : matches[0];
  if (coachStatus === 'not_observable') {
    return {
      status: 'not_observable',
      coach_confirmation_required: true,
      message: 'Le critère n’est pas observable de façon suffisante sur cette vidéo. Aucune correction n’est proposée.',
      objective: match.objective, matches, activities: []
    };
  }
  if (!['to_work', 'validated'].includes(coachStatus)) {
    return {
      status: 'awaiting_coach_review',
      coach_confirmation_required: true,
      message: 'Relire la séquence et valider l’observation du coach avant de transformer ce critère en priorité de travail.',
      matches, activities: []
    };
  }
  return {
    status: 'ready_for_coach_validation',
    coach_confirmation_required: true,
    objective: match.objective,
    coach_observation: String(coachObservation || '').trim().slice(0, 500),
    activities: match.activities,
    progression: [
      { step: 'Correction ciblée', purpose: 'Installer le repère technique associé au critère exact.' },
      { step: 'Répétition guidée', purpose: 'Répéter le geste avec une consigne simple et un feedback du coach.' },
      { step: 'Transfert en jeu', purpose: 'Retrouver le même critère dans une situation de point.' },
      { step: 'Nouvelle vidéo', purpose: 'Refilmer dans des conditions comparables et réévaluer le critère avec le coach.' }
    ],
    success_measure: match.objective.success,
    message: 'Piste de séance construite à partir du catalogue Coach In. Le coach garde la validation finale.'
  };
}
