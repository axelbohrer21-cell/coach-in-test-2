/**
 * Distinguishes a session update that leaves private notes untouched from
 * an explicit edit that may intentionally clear them.
 */
export function privateNoteChange(changes = {}) {
  if (!Object.prototype.hasOwnProperty.call(changes, 'coach_private_notes')) {
    return { shouldSave: false, note: null };
  }
  return { shouldSave: true, note: String(changes.coach_private_notes ?? '').trim() };
}
