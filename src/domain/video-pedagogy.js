import { OBJECTIVES, buildCurriculumActivities } from './session-curriculum.js';
const normalize=value=>String(value||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
export function findVideoCurriculumMatches(theme,criterion,{duration=60,customExercises=[]}={}){
  const wantedTheme=normalize(theme),wantedCriterion=normalize(criterion);
  if(!wantedCriterion)return [];
  const exact=OBJECTIVES.filter(goal=>(goal.criteria||[]).some(item=>normalize(item)===wantedCriterion));
  const sameTheme=exact.filter(goal=>normalize(goal.theme)===wantedTheme);
  const ranked=(sameTheme.length?sameTheme:exact).slice(0,2);
  return ranked.map(goal=>({
    objective:{id:goal.id,theme:goal.theme,label:goal.label,intent:goal.intent,success:goal.success,profile:goal.profile},
    activities:buildCurriculumActivities(goal,duration,customExercises,criterion),
    match_type:sameTheme.length?'theme_and_criterion':'criterion_only',
  }));
}
