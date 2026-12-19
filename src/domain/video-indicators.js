export const VIDEO_INDICATORS = Object.freeze({
  forehand: [
    'Préparation de la raquette','Position du bras non dominant','Rotation des épaules','Rotation du bassin',
    'Placement des appuis','Distance par rapport à la balle','Hauteur du point de contact','Trajectoire de la raquette',
    'Transfert du poids du corps','Accompagnement','Replacement'
  ],
  backhand: [
    'Préparation de la raquette','Prise de balle tôt','Prise de balle montante','Rotation des épaules',
    'Rotation du bassin','Placement des appuis','Distance par rapport à la balle','Hauteur du point de contact',
    'Trajectoire de la raquette','Transfert du poids du corps','Accompagnement','Replacement'
  ],
  serve: [
    'Hauteur du coude','Position du coude','Position de lancer de balle','Orientation des épaules',
    'Rotation du bassin','Flexion des jambes','Extension des jambes','Position du bras libre',
    'Position de la raquette','Coordination entre les segments corporels','Équilibre','Point de contact','Accompagnement'
  ],
  volley: [
    'Préparation courte','Position de la tête de raquette','Position du poignet','Orientation des épaules',
    'Placement des appuis','Prise de balle devant le corps','Stabilité du poignet','Équilibre','Accompagnement','Replacement'
  ],
  return: [
    'Position d’attente','Déclenchement / split-step','Préparation compacte','Orientation des épaules',
    'Placement des appuis','Distance par rapport à la balle','Point de contact','Équilibre','Replacement'
  ],
  footwork: [
    'Position d’attente','Déclenchement','Split-step','Premier pas','Pas d’ajustement',
    'Placement des appuis','Équilibre dynamique','Déplacement latéral','Replacement'
  ],
  general: ['Préparation','Position du tronc','Position des bras','Placement des appuis','Équilibre','Trajectoire du mouvement','Accompagnement','Replacement']
});

export function getVideoIndicators(strokeType) {
  return [...(VIDEO_INDICATORS[strokeType] || VIDEO_INDICATORS.general)];
}

export function normalizeVideoIndicators(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(value => String(value || '').trim()).filter(Boolean))].slice(0, 20);
}
