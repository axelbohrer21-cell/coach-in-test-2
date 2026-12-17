export function summarizeGroupSeriesUpdate(outcomes = []) {
  const saved = outcomes.filter(result => result?.seriesUpdated).length;
  const synchronized = outcomes.filter(result => result?.seriesUpdated && result?.futureSessionsUpdated).length;
  if (!saved) return { kind: 'failure', message: 'Aucun créneau collectif n’a pu être enregistré.' };
  if (saved !== outcomes.length) {
    return {
      kind: 'warning',
      message: `${saved}/${outcomes.length} créneau(x) enregistré(s). Certains créneaux n’ont pas pu être actualisés : vérifie le planning avant de poursuivre.`
    };
  }
  if (synchronized !== saved) {
    return {
      kind: 'warning',
      message: 'Créneau(x) collectif(s) enregistré(s), mais les séances futures n’ont pas toutes été actualisées. Vérifie le planning avant de poursuivre.'
    };
  }
  return { kind: 'success', message: 'Créneau(x) collectif(s) et séances futures actualisés.' };
}
