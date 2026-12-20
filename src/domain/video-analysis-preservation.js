/**
 * Merge a fresh machine-generated video report with coach-authored review state.
 * Measurements and recommendations are refreshed; human decisions and annotations persist.
 */
export function mergeVideoAnalysisReport(previousValue, generatedValue) {
  const previous = previousValue && typeof previousValue === 'object' && !Array.isArray(previousValue) ? previousValue : {};
  const generated = generatedValue && typeof generatedValue === 'object' && !Array.isArray(generatedValue) ? generatedValue : {};
  const oldChecklist = Array.isArray(previous.coach_checklist) ? previous.coach_checklist : [];
  const newChecklist = Array.isArray(generated.coach_checklist) ? generated.coach_checklist : [];
  const keyOf = item => String(item?.criterion || item?.id || '').trim().toLocaleLowerCase();
  const oldByKey = new Map(oldChecklist.filter(item => item && typeof item === 'object' && keyOf(item)).map(item => [keyOf(item), item]));
  const mergedChecklist = newChecklist.map(item => {
    const key = keyOf(item);
    const old = key ? oldByKey.get(key) : null;
    if (!old) return item;
    oldByKey.delete(key);
    return {
      ...item,
      status: old.status || item.status || 'to_review',
      coach_note: typeof old.coach_note === 'string' ? old.coach_note : (item.coach_note || ''),
      reviewed_at: old.reviewed_at || item.reviewed_at || null,
    };
  });
  for (const item of oldChecklist) {
    const key = keyOf(item);
    if (key && oldByKey.has(key) &&
        (item.status !== 'to_review' || String(item.coach_note || '').trim())) {
      mergedChecklist.push(item);
      oldByKey.delete(key);
    }
  }
  return {
    ...previous,
    ...generated,
    coach_checklist: mergedChecklist,
    coach_checklist_reviewed_at: previous.coach_checklist_reviewed_at || null,
    local_request: previous.local_request || null,
  };
}
