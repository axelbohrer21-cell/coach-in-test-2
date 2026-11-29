const PROTOCOLS = {
  forehand: {
    label: 'Coup droit',
    phases: [
      ['Lecture et préparation', 'Le joueur lit-il la hauteur, la profondeur et la direction avant de préparer ?', 'Vérifier le début de préparation par rapport au rebond et l’organisation de la main libre.'],
      ['Placement et organisation', 'La distance à la balle permet-elle une frappe libre et équilibrée ?', 'Observer les pas d’ajustement, l’orientation du bassin et des épaules, puis la stabilité de la base.'],
      ['Accélération et zone de frappe', 'Le contact correspond-il à la zone choisie pour la trajectoire recherchée ?', 'La balle, la raquette et le contact doivent être vérifiés visuellement ; le squelette seul ne les mesure pas.'],
      ['Accompagnement et replacement', 'La fin de geste correspond-elle à l’intention et permet-elle de rejouer ?', 'Observer l’équilibre, la continuité du geste et le premier pas de replacement.']
    ]
  },
  backhand: {
    label: 'Revers',
    phases: [
      ['Préparation et prise', 'La prise et la préparation sont-elles adaptées au revers à une ou deux mains ?', 'Identifier la forme de revers avant d’évaluer le rôle du bras libre et l’organisation des épaules.'],
      ['Placement et distance', 'Les appuis donnent-ils au joueur l’espace nécessaire pour frapper ?', 'Observer les pas d’ajustement et la distance entre le corps et la zone de frappe.'],
      ['Zone de frappe et trajectoire', 'Le contact et la trajectoire correspondent-ils à l’intention choisie ?', 'La balle, la raquette et le point de contact restent à valider sur l’image, pas avec les seuls repères corporels.'],
      ['Accompagnement et replacement', 'Le joueur termine-t-il équilibré et prêt pour la frappe suivante ?', 'Observer la continuité du geste, la stabilité et la récupération.']
    ]
  },
  serve: {
    label: 'Service',
    phases: [
      ['Position de départ et lancer', 'La routine, la posture et le lancer sont-ils reproductibles ?', 'Vérifier la zone du lancer et sa cohérence avec le service recherché ; le lancer n’est pas suivi par le squelette.'],
      ['Armement et position trophée', 'La montée des bras et l’organisation du corps sont-elles coordonnées ?', 'Observer la synchronisation, le confort articulaire et la stabilité, sans imposer un angle universel.'],
      ['Poussée, accélération et contact', 'La poussée et la frappe s’enchaînent-elles dans le bon timing ?', 'La balle, la raquette et le contact exigent une inspection vidéo ; les angles 2D ne suffisent pas.'],
      ['Réception et enchaînement', 'La réception permet-elle de retrouver l’équilibre et de jouer le coup suivant ?', 'Observer la zone d’atterrissage, l’équilibre et le premier déplacement après le service.']
    ]
  },
  volley: {
    label: 'Volée',
    phases: [
      ['Position d’attente et déclenchement', 'Le joueur est-il prêt et déclenche-t-il au bon moment ?', 'Observer la posture, le split-step et le premier déplacement par rapport à la frappe adverse.'],
      ['Préparation courte', 'La préparation reste-t-elle compacte et adaptée au temps disponible ?', 'Vérifier la préparation de la raquette et l’absence de grand armé inutile.'],
      ['Prise de balle et contrôle', 'La prise de balle est-elle précoce et orientée vers la zone choisie ?', 'Le contact raquette-balle et l’orientation de la face de raquette sont à vérifier visuellement.'],
      ['Accompagnement et replacement', 'Le joueur contrôle-t-il la direction puis retrouve-t-il une position utile ?', 'Observer l’équilibre et la continuité vers la volée suivante.']
    ]
  },
  return: {
    label: 'Retour de service',
    phases: [
      ['Position de départ et lecture', 'La posture permet-elle de lire le serveur sans tension excessive ?', 'Préciser première ou deuxième balle, position du relanceur et intention tactique.'],
      ['Split-step et premier pas', 'Le déclenchement est-il coordonné avec la frappe du serveur ?', 'Le timing doit être contrôlé à vitesse normale puis au ralenti ; un échantillonnage 4 images/s ne le mesure pas.'],
      ['Préparation et zone de contact', 'La préparation est-elle suffisamment compacte pour la vitesse du service ?', 'Observer la trajectoire de raquette et la zone de contact ; elles ne sont pas mesurées par MediaPipe Pose.'],
      ['Direction et replacement', 'Le retour choisi permet-il de reprendre l’échange ?', 'Relier la zone visée à la position du serveur puis observer le replacement.']
    ]
  },
  footwork: {
    label: 'Déplacements',
    phases: [
      ['Position d’attente', 'La base est-elle dynamique et adaptée à la situation ?', 'Observer la posture et la disponibilité avant le signal ou la frappe adverse.'],
      ['Split-step et déclenchement', 'Le déclenchement est-il synchronisé avec l’information de jeu ?', 'Le timing précis nécessite une lecture image par image de la frappe adverse.'],
      ['Premier pas et ajustements', 'Le premier pas est-il orienté vers la bonne zone et suivi d’ajustements ?', 'Observer les pieds, la direction et la succession des appuis ; les déplacements image ne donnent pas une vitesse réelle.'],
      ['Freinage et replacement', 'Le joueur contrôle-t-il son arrivée et récupère-t-il vers une position utile ?', 'Observer l’équilibre, les pas de récupération et la disponibilité pour la frappe suivante.']
    ]
  },
  slice: {
    label: 'Slice',
    phases: [
      ['Préparation', 'La préparation est-elle précoce et adaptée à la hauteur de balle ?', 'Observer la prise, l’orientation des épaules et l’organisation des appuis.'],
      ['Orientation de raquette', 'La face de raquette correspond-elle à l’intention de trajectoire ?', 'La face de raquette et l’angle de coupe ne sont pas mesurés par les repères corporels.'],
      ['Contact et accompagnement', 'La zone de contact et la trajectoire permettent-elles la balle recherchée ?', 'Vérifier la balle, la raquette, le contact et la trajectoire sur la vidéo.'],
      ['Équilibre et replacement', 'Le joueur conserve-t-il son équilibre et se replace-t-il ?', 'Observer la stabilité et l’enchaînement après la frappe.']
    ]
  },
  smash: {
    label: 'Smash',
    phases: [
      ['Lecture et placement', 'Le joueur ajuste-t-il ses pas pour se placer sous la trajectoire ?', 'Suivre la balle haute et les déplacements avant la préparation.'],
      ['Préparation et bras libre', 'La main libre aide-t-elle à suivre la balle et à organiser le corps ?', 'Observer la coordination des bras et la stabilité du tronc.'],
      ['Accélération et contact', 'Le contact est-il réalisé dans une zone confortable et haute ?', 'Le suivi de balle, la raquette et le point de contact sont à valider visuellement.'],
      ['Réception et replacement', 'La réception est-elle maîtrisée et permet-elle de poursuivre le jeu ?', 'Observer l’équilibre et la reprise d’une position utile.']
    ]
  },
  general: {
    label: 'Geste général',
    phases: [
      ['Contexte et intention', 'Quelle situation de jeu et quelle intention sont associées à ce geste ?', 'Identifier la balle reçue, la zone visée et le choix tactique avant d’évaluer la technique.'],
      ['Préparation et placement', 'Le joueur s’organise-t-il assez tôt et trouve-t-il une distance adaptée ?', 'Observer la préparation, les appuis et l’équilibre.'],
      ['Exécution et contact', 'Le geste répond-il à l’intention annoncée ?', 'La balle, la raquette et le contact doivent être observés directement.'],
      ['Fin de geste et replacement', 'Le joueur est-il prêt à poursuivre l’échange ?', 'Observer la stabilité et l’enchaînement.']
    ]
  }
};


export function assessVideoMetricCompatibility(current = {}, previous = {}) {
  const same = (a, b) => String(a || '').trim().toLocaleLowerCase('fr') === String(b || '').trim().toLocaleLowerCase('fr');
  if (!current.strokeType || !same(current.strokeType, previous.strokeType)) return { compatible: false, reason: 'Type de coup différent ou non renseigné : comparaison vidéo possible, mais pas de comparaison des mesures.' };
  if (!current.cameraView || current.cameraView === 'unknown' || !same(current.cameraView, previous.cameraView)) return { compatible: false, reason: 'Angle de caméra différent ou inconnu : les mesures 2D ne sont pas directement comparables.' };
  if (!['left', 'right'].includes(current.handedness) || !same(current.handedness, previous.handedness)) return { compatible: false, reason: 'Latéralité différente ou non renseignée : les mesures ne sont pas directement comparables.' };
  const sameCriterion = (current.criterionId && previous.criterionId && same(current.criterionId, previous.criterionId))
    || (current.criterionLabel && previous.criterionLabel && same(current.criterionLabel, previous.criterionLabel));
  if (!sameCriterion) return { compatible: false, reason: 'Critère technique différent ou non renseigné : comparaison vidéo possible, mais pas de comparaison des mesures.' };
  if (!same(current.subtheme, previous.subtheme)) return { compatible: false, reason: 'Sous-thème différent : les gestes ne sont pas strictement comparables.' };
  const a = Number(current.durationSeconds), b = Number(previous.durationSeconds);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 1 || b < 1 || Math.abs(a - b) > Math.max(1, a * .25)) {
    return { compatible: false, reason: 'Durées de séquence trop différentes : les moyennes ne sont pas directement comparables.' };
  }
  return { compatible: true, reason: '' };
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function buildVideoPedagogicalGuide({
  strokeType = 'general',
  handedness = 'right',
  cameraView = 'unknown',
  criterionLabel = '',
  subtheme = '',
  poseSummary = {},
  frameCount = 0
} = {}) {
  const protocol = PROTOCOLS[strokeType] || (strokeType === 'service' ? PROTOCOLS.serve : PROTOCOLS.general);
  const focusText = (String(subtheme || '') + ' ' + String(criterionLabel || '')).toLocaleLowerCase('fr');
  let strokeVariantNote = '';
  if (strokeType === 'backhand') {
    if (/une main|1 main/.test(focusText)) strokeVariantNote = 'Revers à une main : observer le rôle de la main libre, la distance de frappe et l’organisation du bras dominant ; ne pas transposer automatiquement les repères du revers à deux mains.';
    else if (/deux mains|2 mains/.test(focusText)) strokeVariantNote = 'Revers à deux mains : observer la coordination des deux bras, le rôle de la main non dominante et le placement du bassin ; ne pas juger le coude isolément.';
  } else if (strokeType === 'return') {
    if (/premiere|première|1ere|1ère/.test(focusText)) strokeVariantNote = 'Retour de première : tenir compte du temps disponible, de la compacité de préparation et de la vitesse du service avant d’évaluer le choix de retour.';
    else if (/deuxieme|deuxième|2eme|2ème/.test(focusText)) strokeVariantNote = 'Retour de deuxième : tenir compte de la possibilité de prise d’initiative, de la position dans le court et du choix de cible ; replacer le geste dans le projet tactique.';
  } else if (strokeType === 'volley') {
    if (/coup droit|\bcd\b/.test(focusText)) strokeVariantNote = 'Volée de coup droit : vérifier la préparation du côté dominant, le contact devant soi et l’équilibre vers la zone visée.';
    else if (/revers/.test(focusText)) strokeVariantNote = 'Volée de revers : vérifier la préparation spécifique du revers, l’aide de la main libre si elle est utilisée et la stabilité au contact.';
  } else if (strokeType === 'serve' || strokeType === 'service') {
    if (/lancer/.test(focusText)) strokeVariantNote = 'Lancer : observer la zone latérale choisie, la hauteur, la reproductibilité et la synchronisation avec la montée des bras ; la balle n’est pas suivie automatiquement.';
    else if (/coude/.test(focusText)) strokeVariantNote = 'Coude : examiner la hauteur et le confort dans la position armée selon le joueur ; aucun angle unique ne doit être imposé.';
    else if (/rythme|preparation|préparation/.test(focusText)) strokeVariantNote = 'Rythme préparation-frappe : observer la continuité et la synchronisation de la séquence, sans déduire le timing exact à partir des seuls échantillons de pose.';
  }

  const meanVisibility = finite(poseSummary.mean_visibility) ? clamp(poseSummary.mean_visibility, 0, 1) : 0;
  const detected = Number.isFinite(Number(poseSummary.frames_detected)) ? Math.max(0, Number(poseSummary.frames_detected)) : frameCount;
  const requested = Number.isFinite(Number(poseSummary.samples_requested)) ? Math.max(detected, Number(poseSummary.samples_requested)) : frameCount;
  const coverage = requested > 0 ? detected / requested : 0;
  const quality = detected >= 12 && meanVisibility >= .78 && coverage >= .5
    ? 'good'
    : detected >= 7 && meanVisibility >= .58 && coverage >= .35
      ? 'limited'
      : 'insufficient';
  const qualityLabel = quality === 'good' ? 'Repères corporels exploitables' : quality === 'limited' ? 'Repères partiels' : 'Prise de vue à reprendre';
  const qualityReasons = [];
  if (detected < 7) qualityReasons.push('Moins de 7 images avec une silhouette détectée : les tendances sont trop fragiles.');
  if (meanVisibility < .58) qualityReasons.push('La visibilité moyenne des articulations est faible : vérifier les occultations et le cadrage.');
  if (coverage < .35) qualityReasons.push('Une faible part des échantillons contient une silhouette : vérifier la lumière, le contraste et la stabilité de la caméra.');
  if (!qualityReasons.length) qualityReasons.push('Les repères corporels sont suffisamment présents pour guider une observation, mais pas pour valider seuls une correction technique.');

  const cameraAdvice = {
    side: 'Profil : utile pour examiner la séquence avant-arrière, l’inclinaison apparente du tronc et la flexion visible. Les rotations 3D et la profondeur réelle restent inconnues.',
    front: 'Face : utile pour comparer les alignements gauche/droite et la largeur apparente des appuis. La perspective peut déformer les distances.',
    rear: 'Dos : utile pour observer les alignements du tronc et des épaules pendant le déplacement. Le bras dominant et la raquette peuvent être masqués.',
    three_quarter: 'Trois-quarts : aide à observer l’orientation apparente du corps. La profondeur réelle et les rotations 3D ne sont pas mesurées de façon fiable avec une seule caméra ; les angles 2D restent déformés par la perspective.',
    unknown: 'Angle non renseigné : interpréter les mesures avec prudence. Ne pas comparer les angles à ceux d’une autre vue de caméra.'
  };
  const metricCoverage = Object.entries(poseSummary.metrics || {}).map(([key, metric]) => ({
    key,
    validSamples: Number(metric?.valid_samples || 0)
  })).filter(item => item.validSamples > 0);
  const enoughMetricCoverage = metricCoverage.filter(item => item.validSamples >= 4);
  const phaseGuide = protocol.phases.map(([label, question, cue], index) => ({
    order: index + 1,
    label,
    question,
    coachCue: cue,
    status: 'to_review'
  }));
  return {
    strokeLabel: protocol.label,
    handednessLabel: handedness === 'left' ? 'Gaucher' : 'Droitier',
    handednessNote: 'Gauche et droite dans les mesures désignent les côtés anatomiques détectés dans l’image ; ils ne sont pas automatiquement assimilables au côté coup droit ou revers. Vérifier l’orientation et l’éventuel effet miroir de la vidéo.',
    cameraView,
    cameraAdvice: cameraAdvice[cameraView] || cameraAdvice.unknown,
    captureSetup: [
      'Stabiliser le téléphone sur trépied ou support ; éviter les panoramiques pendant le geste.',
      'Garder le joueur entier dans le cadre, avec les deux pieds, la raquette et la balle visibles autant que possible.',
      'Privilégier une lumière homogène, un arrière-plan contrasté et éviter les personnes qui masquent le joueur.',
      'Si le téléphone le permet, filmer à 60 images/s ou plus pour faciliter le ralenti ; la cadence réelle doit être vérifiée dans les propriétés de la vidéo.',
      'Conserver le même angle, la même distance et le même cadrage pour les comparaisons avant/après.'
    ],
    captureQuality: { level: quality, label: qualityLabel, detectedFrames: detected, requestedSamples: requested, coverage: Number(coverage.toFixed(2)), meanVisibility: Number(meanVisibility.toFixed(2)), reasons: qualityReasons },
    selectedCriterion: String(criterionLabel || '').trim(),
    selectedSubtheme: String(subtheme || '').trim(),
    strokeVariantNote,
    phaseGuide,
    measurableMetrics: enoughMetricCoverage,
    evidenceRules: [
      'Repères corporels : positions et angles 2D descriptifs uniquement lorsque les articulations sont suffisamment visibles.',
      'Balle, raquette, effets, vitesse de balle, puissance et point de contact : non mesurés par ce moteur de pose ; à examiner sur la vidéo.',
      'Timing du geste : l’analyse échantillonne jusqu’à 10 instants par seconde, avec un plafond de 120 échantillons sur la séquence ; elle ne traite pas chaque image encodée et ne certifie donc pas l’instant précis du contact ou du split-step.',
      'Une variation d’angle n’est pas automatiquement une amélioration : elle doit être interprétée dans le contexte du coup, de la balle et de l’intention.'
    ],
    coachingSequence: [
      '1. Décrire la situation : balle reçue, intention, latéralité, niveau et contrainte de jeu.',
      '2. Regarder une fois à vitesse normale sans interrompre pour comprendre le résultat du geste.',
      '3. Revoir au ralenti les phases du protocole et figer seulement les images utiles.',
      '4. Séparer les faits visibles, les mesures 2D et les hypothèses du coach.',
      '5. Faire verbaliser le joueur, puis choisir une seule priorité observable.',
      '6. Proposer une tâche simple, puis augmenter progressivement la contrainte.',
      '7. Refilmer dans des conditions comparables et vérifier le transfert en situation de jeu.'
    ],
    progressionRule: 'Une seule priorité à la fois. Conserver le même critère, la même vue de caméra et une tâche comparable lors du contrôle suivant. Ne pas conclure à un progrès à partir d’un seul angle ou d’une seule mesure.'
  };
}
