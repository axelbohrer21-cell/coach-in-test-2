/**
 * Sélectionne les outils biomécaniques pertinents selon le geste et le problème.
 * Ce moteur propose un protocole d'observation : il ne transforme pas une vidéo 2D
 * en mesure 3D et ne valide jamais seul un diagnostic technique.
 */
const normalize = value => String(value || "").toLocaleLowerCase("fr")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const RULES = [
  { id:"contact_timing", match:/contact|prise de balle|point de frappe|frappe trop tard|trop tot|devant le corps|zone de frappe|distance par rapport a la balle/, tools:["freeze_frame","distance","timeline"], needs:["player_pose","ball","racket"], why:"La question porte sur la relation temporelle et spatiale entre le joueur, la balle et la raquette." },
  { id:"rotation_sequence", match:/rotation|chaine|transfert|coordination entre les segments|bassin|epaules/, tools:["arrows","timeline","segment_orientation"], needs:["shoulders","hips"], why:"Comparer l'orientation apparente du bassin et des épaules dans plusieurs images ; une vue 2D ne mesure pas leur rotation 3D." },
  { id:"joint_flexion", match:/flexion|extension|genou|coude|poignet|angle du bras|position du coude/, tools:["joint_angle","freeze_frame"], needs:["joint_triplet"], why:"Un angle n'est pertinent que si les trois repères anatomiques sont visibles et si le plan caméra correspond à l'angle étudié." },
  { id:"balance_posture", match:/equilibre|inclinaison|position du tronc|stabilite|tete|reception/, tools:["body_axis","center_path","freeze_frame"], needs:["shoulders","hips","ankles"], why:"Observer l'axe du corps et le déplacement apparent du bassin ; ne pas assimiler déplacement image et vitesse réelle." },
  { id:"footwork_timing", match:/split step|declenchement|premier pas|appuis|replacement|deplacement|pas d ajustement/, tools:["arrows","foot_contact_timeline","distance"], needs:["ankles","feet","timestamps"], why:"Le placement des appuis et leur ordre sont prioritaires ; la vitesse réelle exige une calibration et une fréquence d'images suffisante." },
  { id:"racket_orientation", match:/raquette|tamis|face de raquette|trajectoire de la raquette|position de la raquette/, tools:["racket_axis","trajectory","freeze_frame"], needs:["racket_track"], why:"Les repères corporels seuls ne donnent ni l'orientation du tamis ni la trajectoire de la raquette." },
  { id:"ball_flight", match:/lancer|trajectoire de balle|hauteur de balle|balle/, tools:["ball_path","height_reference","timeline"], needs:["ball_track","spatial_calibration"], why:"La trajectoire et la hauteur nécessitent un suivi de balle ; une mesure métrique exige une calibration spatiale." }
];

const STROKE_CONTEXT = {
  serve:{label:"Service",priorities:["lancer et armement","poussée et séquence corporelle","fenêtre de contact","réception et équilibre"],cautions:["La rotation interne de l'épaule n'est pas déduite d'un angle 2D.","Le contact ne peut être confirmé sans balle et raquette suivies ensemble."]},
  forehand:{label:"Coup droit",priorities:["préparation et placement","séquence bassin-tronc-bras","zone de frappe","accompagnement et replacement"],cautions:["La rotation axiale réelle ne se mesure pas sur une vue 2D unique.","Le type de prise d'appui et la situation de jeu modifient les coordinations."]},
  backhand:{label:"Revers",priorities:["préparation spécifique une ou deux mains","distance et placement","zone de frappe","accompagnement et équilibre"],cautions:["Le revers à une main et à deux mains doivent avoir des protocoles distincts.","Ne pas interpréter le coude isolément sans tenir compte des deux bras et du tronc."]},
  volley:{label:"Volée",priorities:["préparation compacte","orientation de raquette","contact devant le corps","stabilité et replacement"],cautions:["L'orientation du tamis exige un suivi de raquette ou une lecture visuelle validée.","Le temps disponible et la hauteur de balle influencent la préparation."]},
  return:{label:"Retour de service",priorities:["posture d'attente","split-step et premier pas","compacité de préparation","contact et replacement"],cautions:["Le split-step doit être synchronisé avec la frappe adverse ; une fréquence d'images faible interdit une conclusion temporelle fine."]},
  footwork:{label:"Déplacements",priorities:["posture initiale","déclenchement","premier pas et ajustements","freinage et replacement"],cautions:["Une trajectoire en pixels n'est pas une vitesse en mètres par seconde sans calibration et plan caméra adapté."]},
  slice:{label:"Slice",priorities:["préparation et orientation","face de raquette","trajectoire de coupe","équilibre et replacement"],cautions:["L'effet, l'angle de coupe et l'orientation du tamis ne sont pas déductibles du squelette seul."]},
  smash:{label:"Smash",priorities:["lecture de balle haute et placement","bras libre et armement","fenêtre de contact","réception"],cautions:["La balle et la raquette doivent être suivies pour confirmer le contact et la zone de frappe."]}
};


const STROKE_RULE_GUIDANCE = {
  serve: {
    contact_timing: "Priorité : relation lancer-joueur-raquette ; ne jamais déduire le contact du seul pic de poignet.",
    rotation_sequence: "Observer séparément bassin, tronc et épaules ; la rotation axiale 3D reste non mesurée.",
    joint_flexion: "Privilégier genoux et coude du bras de frappe selon la vue ; ne pas inférer la rotation interne d'épaule.",
    balance_posture: "Inclure l'axe du tronc et la réception après frappe.",
    footwork_timing: "Observer poussée, décollage et réception ; pas de force mesurée par vidéo monoculaire.",
    racket_orientation: "Exige le suivi explicite de la raquette et du tamis.",
    ball_flight: "Séparer la trajectoire du lancer de la fenêtre de frappe."
  },
  forehand: {
    contact_timing: "Comparer position du joueur, balle et raquette ; une zone de frappe n'est validée que si les trois sont visibles.",
    rotation_sequence: "Suivre l'ordre apparent bassin-tronc-épaules-bras, sans conclure à une séquence 3D.",
    joint_flexion: "Choisir le coude ou les genoux selon l'indicateur coach et la vue caméra.",
    balance_posture: "Observer transfert apparent et stabilité après accompagnement.",
    footwork_timing: "Séparer ajustements, appui de frappe et replacement.",
    racket_orientation: "Le squelette ne révèle pas l'orientation du tamis.",
    ball_flight: "Suivre la balle séparément ; hauteur métrique seulement après calibration."
  },
  backhand: {
    contact_timing: "Préciser revers à une ou deux mains ; analyser la relation balle-joueur-raquette.",
    rotation_sequence: "Le revers à une et deux mains nécessite une lecture des deux bras et du tronc.",
    joint_flexion: "Ne pas interpréter le coude isolément ; identifier le bras directeur et le nombre de mains.",
    balance_posture: "Observer l'équilibre et le transfert apparent jusqu'à la fin du geste.",
    footwork_timing: "Distinguer préparation, ajustement et sortie d'appui.",
    racket_orientation: "Le tamis exige un suivi raquette ; la pose seule ne suffit pas.",
    ball_flight: "Trajectoire de balle indépendante du diagnostic du geste."
  },
  volley: {
    contact_timing: "La fenêtre de contact est une hypothèse tant que balle et raquette ne sont pas suivies ensemble.",
    rotation_sequence: "Privilégier compacité et orientation segmentaire plutôt qu'une rotation 3D supposée.",
    joint_flexion: "Vérifier la vue et la visibilité ; éviter les angles hors plan.",
    balance_posture: "Observer stabilité, centre apparent et récupération après volée.",
    footwork_timing: "Séparer ajustement court, appui et replacement.",
    racket_orientation: "Indicateur central mais bloqué sans suivi raquette fiable.",
    ball_flight: "Suivre trajectoire et hauteur sans inférer l'effet."
  },
  return: {
    contact_timing: "Synchroniser si possible le split-step, la frappe adverse et la réponse ; ne pas extrapoler sans vidéo de l'adversaire.",
    rotation_sequence: "Observer préparation compacte et orientation apparente du tronc.",
    joint_flexion: "La posture d'attente et la flexion sont dépendantes de la vue.",
    balance_posture: "Évaluer posture initiale et stabilité au premier déplacement.",
    footwork_timing: "Le split-step doit être relié à la frappe adverse ; sinon le timing reste incomplet.",
    racket_orientation: "Le suivi raquette reste indispensable pour l'orientation du tamis.",
    ball_flight: "Le suivi balle doit inclure la trajectoire du service reçu."
  },
  footwork: {
    contact_timing: "Remplacer la notion de contact raquette par l'événement d'appui clairement défini par le coach.",
    rotation_sequence: "Observer coordination apparente bassin-tronc, sans mesure 3D.",
    joint_flexion: "Prioriser genou et cheville visibles dans le plan de mouvement.",
    balance_posture: "Observer axe corporel et déplacement image du bassin.",
    footwork_timing: "Priorité : ordre des appuis, freinage et replacement ; vitesse réelle exige calibration.",
    racket_orientation: "Hors protocole de déplacement sauf demande explicite du coach.",
    ball_flight: "Utile seulement si la trajectoire de balle explique le déplacement."
  },
  slice: {
    contact_timing: "La relation balle-raquette doit être visible ; le contact n'est pas déduit du squelette.",
    rotation_sequence: "Observer orientation apparente des segments, sans mesurer la coupe 3D.",
    joint_flexion: "Mesurer uniquement les angles articulaires visibles et dans un plan adapté.",
    balance_posture: "Inclure équilibre et stabilité pendant l'accompagnement.",
    footwork_timing: "Distinguer placement, appui de frappe et replacement.",
    racket_orientation: "Le tamis et la trajectoire de coupe exigent un suivi raquette.",
    ball_flight: "La trajectoire seule ne prouve ni l'effet ni la rotation de balle."
  },
  smash: {
    contact_timing: "La balle haute et la raquette doivent être suivies ensemble pour examiner la fenêtre de frappe.",
    rotation_sequence: "Observer armement et séquence apparente ; pas de vitesse angulaire 3D inférée.",
    joint_flexion: "Tenir compte de l'élévation du bras et de la vue caméra.",
    balance_posture: "Inclure la réception et le rééquilibrage après frappe.",
    footwork_timing: "Analyser placement sous la balle, ajustements et réception.",
    racket_orientation: "Suivi raquette nécessaire ; bras levé ne prouve pas l'orientation du tamis.",
    ball_flight: "Suivre la balle haute et sa trajectoire ; calibration requise pour une hauteur métrique."
  }
};

function requirementsMet(needs, capture) {
  const aliases = {
    player_pose: capture.poseAvailable === true,
    ball: capture.ballTracked === true,
    racket: capture.racketTracked === true,
    shoulders: capture.shouldersVisible === true,
    hips: capture.hipsVisible === true,
    joint_triplet: capture.requiredJointTripletVisible === true,
    ankles: capture.anklesVisible === true,
    feet: capture.feetVisible === true,
    timestamps: capture.timestampsReliable === true,
    racket_track: capture.racketTracked === true,
    ball_track: capture.ballTracked === true,
    spatial_calibration: capture.spatialCalibration === true
  };
  return needs.every(key => aliases[key] === true);
}

function toolReliability(tool, capture) {
  if (tool === "joint_angle") {
    if (!capture.requiredJointTripletVisible) return "blocked";
    if (!["side","front","rear","calibrated"].includes(capture.cameraView)) return "indicative_only";
    return "coach_review";
  }
  if (["foot_contact_timeline","timeline"].includes(tool)) {
    const fps = Number(capture.fps);
    if (!capture.timestampsReliable || !Number.isFinite(fps) || fps < 50) return "coarse_timing_only";
    if (fps < 100) return "timing_review";
    return "coach_review";
  }
  if (["racket_axis","trajectory"].includes(tool)) return capture.racketTracked ? "coach_review" : "blocked";
  if (["ball_path","height_reference"].includes(tool)) return capture.ballTracked ? (tool==="height_reference" && !capture.spatialCalibration ? "image_reference_only" : "coach_review") : "blocked";
  if (tool === "distance") { if (!capture.poseAvailable || !capture.ballTracked) return "blocked"; return capture.spatialCalibration ? "metric_review" : "image_ratio_only"; }
  return "coach_review";
}

/**
 * @param {object} input
 * @param {string} input.strokeType - serve, forehand, backhand, volley, return, footwork, slice, smash
 * @param {string} input.criterionLabel - problem/indicator chosen by coach
 * @param {object} input.capture - capture evidence flags; missing flags fail closed
 */
export function buildBiomechanicalToolPlan({strokeType="general",criterionLabel="",capture={}}={}) {
  const stroke = STROKE_CONTEXT[strokeType] || {label:"Geste général",priorities:["contexte","préparation","exécution","fin de geste"],cautions:["Le protocole doit être validé par le coach."]};
  const text = normalize(criterionLabel);
  const rule = RULES.find(item => item.match.test(text));
  if (!text || !rule) {
    return {status:"coach_clarification_required",stroke:stroke.label,criterion:criterionLabel,primary_tools:["freeze_frame","coach_observation"],annotations:[],blocked:[],reason:"Le problème est trop large ou ne correspond pas à un indicateur biomécanique identifié. Demander au coach de préciser ce qu'il souhaite vérifier.",stroke_priorities:stroke.priorities,cautions:stroke.cautions};
  }
  const annotations = rule.tools.map(tool => {
    const reliability = toolReliability(tool,capture);
    return {tool,reliability,enabled:reliability!=="blocked",reason:reliability==="blocked"?"Repères ou capteurs requis absents.":reliability==="indicative_only"?"Perspective ou plan caméra non adapté à une mesure angulaire fiable.":reliability==="coarse_timing_only"?"La fréquence d'images ou les horodatages ne permettent qu'une chronologie grossière.":rule.why};
  });
  const blocked = annotations.filter(item=>!item.enabled).map(item=>({tool:item.tool,reason:item.reason}));
  const missingEvidence = rule.needs.filter(key => !requirementsMet([key], capture));
  return {
    status:blocked.length===annotations.length?"insufficient_capture":(blocked.length || missingEvidence.length)?"partial_capture":"ready_for_coach_review",
    stroke:stroke.label,criterion:criterionLabel,problem_id:rule.id,reason:rule.why,
    primary_tools:annotations.filter(item=>item.enabled).map(item=>item.tool),
    annotations,blocked,required_evidence:rule.needs,missing_evidence:missingEvidence,
    stroke_priorities:stroke.priorities,cautions:stroke.cautions,
    stroke_specific_guidance:STROKE_RULE_GUIDANCE[strokeType]?.[rule.id] || "Adapter les repères au geste exact et faire valider par le coach.",
    coach_confirmation_required:true,
    policy:"Les annotations décrivent des observations vidéo. Elles ne constituent ni un diagnostic médical, ni une norme individuelle, ni une validation automatique de la qualité technique."
  };
}

export function listBiomechanicalDecisionRules() {
  return RULES.map(({id,tools,needs})=>({id,tools:[...tools],required_evidence:[...needs]}));
}

/** Matrice exhaustive geste × famille d'indicateur, utilisable pour audits et tests. */
export function listBiomechanicalStrokeMatrix() {
  return Object.entries(STROKE_CONTEXT).map(([strokeType, stroke]) => ({
    strokeType,
    stroke: stroke.label,
    criteria: RULES.map(rule => ({
      problem_id: rule.id,
      tools: [...rule.tools],
      required_evidence: [...rule.needs],
      guidance: STROKE_RULE_GUIDANCE[strokeType]?.[rule.id] || "Adapter les repères au geste exact et faire valider par le coach."
    }))
  }));
}
