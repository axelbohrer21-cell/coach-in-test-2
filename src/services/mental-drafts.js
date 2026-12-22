const STORAGE_PREFIX = 'coach-in:mental-course-draft:v1';

function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function storageKey(userId, moduleId) {
  if (!userId || !moduleId) return null;
  return STORAGE_PREFIX + ':' + encodeURIComponent(String(userId)) + ':' + encodeURIComponent(String(moduleId));
}

export function loadMentalDraft(userId, moduleId) {
  const storage = getStorage();
  const key = storageKey(userId, moduleId);
  if (!storage || !key) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (!draft || draft.version !== 1 || typeof draft.values !== 'object' || !draft.values) return null;
    return {
      version: 1,
      updatedAt: draft.updatedAt || null,
      values: draft.values,
      answered: draft.answered && typeof draft.answered === 'object' ? draft.answered : {}
    };
  } catch {
    return null;
  }
}

export function saveMentalDraft({ userId, moduleId, values, answered }) {
  const storage = getStorage();
  const key = storageKey(userId, moduleId);
  if (!storage || !key) return false;
  try {
    storage.setItem(key, JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      values: values && typeof values === 'object' ? values : {},
      answered: answered && typeof answered === 'object' ? answered : {}
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearMentalDraft(userId, moduleId) {
  const storage = getStorage();
  const key = storageKey(userId, moduleId);
  if (!storage || !key) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function getMentalDraftProgress(userId, moduleId, total = 1) {
  const draft = loadMentalDraft(userId, moduleId);
  if (!draft) return null;
  const count = Object.values(draft.answered).filter(Boolean).length;
  if (!count && !Object.values(draft.values).some(value => String(value ?? '').trim())) return null;
  const safeTotal = Math.max(1, Number(total) || 1);
  return {
    count,
    total: safeTotal,
    percent: Math.min(100, Math.round(count / safeTotal * 100)),
    updatedAt: draft.updatedAt
  };
}
