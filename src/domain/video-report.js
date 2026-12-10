/**
 * Rapport vidéo Coach In construit localement.
 * Extraction fidèle de la logique historique Edge pour permettre une comparaison
 * de compatibilité avant tout basculement du parcours de production.
 */
const cleanText = (value, max = 700) =>
  typeof value === "string" ? value.replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/g, "").trim().slice(0, max) : "";
const finite = value => typeof value === "number" && Number.isFinite(value) ? value : null;

function angleStats(frames, key) {
  const values = frames.map(frame => frame.joint_angles?.[key]).filter((value) => typeof value === "number" && Number.isFinite(value));
  if (!values.length) return null;
  return { mean: values.reduce((sum, value) => sum + value, 0) / values.length, min: Math.min(...values), max: Math.max(...values), count: values.length };
}
function formatAngle(value | null) { return value === null ? "non mesurable" : Math.round(value) + "°"; }

function buildLocalReport(pose, theme, objective, strokeContext = {}) {
  const frames = pose.frames || [];
  const visible = frames.filter((frame) => frame.visibility >= 0.45);
  const meanVisibility = pose.summary?.mean_visibility ?? 0;
  const requestedSamples = Math.max(frames.length, Math.floor(finite(pose.summary?.samples_requested) ?? frames.length));
  const detectionCoverage = requestedSamples > 0 ? frames.length / requestedSamples : 0;
  const confidence = frames.length >= 12 && meanVisibility >= 0.78 && detectionCoverage >= 0.5
    ? "élevée"
    : frames.length >= 7 && meanVisibility >= 0.58 && detectionCoverage >= 0.35
      ? "moyenne"
      : "faible";
  const keys = ["left_knee","right_knee","left_elbow","right_elbow","left_arm_torso","right_arm_torso","leg_spread"];
  const stats = {};
  for (const key of keys) stats[key] = angleStats(visible, key);
  const labels = {
    left_knee:"genou gauche",right_knee:"genou droit",left_elbow:"coude gauche",right_elbow:"coude droit",
    left_arm_torso:"angle bras-tronc gauche",right_arm_torso:"angle bras-tronc droit",leg_spread:"ouverture des jambes",
  };
  const phases = frames.length ? [frames[0], frames[Math.floor((frames.length-1)/2)], frames[frames.length-1]]
    .filter((frame, index, list) => list.findIndex((item) => item.timestamp === frame.timestamp) === index)
    .map((frame, index) => {
      const a = frame.joint_angles || {};
      const details = [
        "genoux G/D : " + formatAngle(a.left_knee) + " / " + formatAngle(a.right_knee),
        "coudes G/D : " + formatAngle(a.left_elbow) + " / " + formatAngle(a.right_elbow),
        "bras-tronc G/D : " + formatAngle(a.left_arm_torso) + " / " + formatAngle(a.right_arm_torso),
      ];
      return { phase: ["Échantillon initial","Échantillon intermédiaire","Échantillon final"][index], timestamp: frame.timestamp.toFixed(2) + " s", observation: "Mesures 2D estimées à cet instant : " + details.join(" ; ") + ". Il s’agit d’un relevé géométrique, pas d’une interprétation technique du geste." };
    }) : [];
  const metricLabels = {
    shoulder_tilt_deg:"Inclinaison de la ligne des épaules",
    pelvis_tilt_deg:"Inclinaison de la ligne du bassin",
    shoulder_pelvis_tilt_difference_deg:"Différence d’inclinaison épaules-bassin",
    trunk_lean_from_vertical_deg:"Inclinaison apparente du tronc",
    left_knee_flexion_proxy_deg:"Flexion estimée du genou gauche",
    right_knee_flexion_proxy_deg:"Flexion estimée du genou droit",
    left_elbow_interior_angle_deg:"Angle du coude gauche",
    right_elbow_interior_angle_deg:"Angle du coude droit",
    stance_width_to_body_height_ratio:"Écartement des appuis rapporté à la taille visible",
    body_center_path_image_ratio:"Déplacement apparent du bassin dans l’image",
  };
  const technicalReadout = Object.entries(pose.summary?.metrics || {}).map(([key, value]) => ({
    key, label:metricLabels[key] || key, unit:key.includes("ratio") ? "ratio image" : "°",
    mean:finite(value?.mean), min:finite(value?.min), max:finite(value?.max),
    total:finite(value?.total), valid_samples:finite(value?.valid_samples) ?? 0,
    note:value?.note || "Mesure descriptive 2D dépendante du cadrage ; à interpréter avec la vidéo.",
  })).filter((item:any)=>item.valid_samples>=4 || (item.key==="body_center_path_image_ratio"&&item.valid_samples>=4));
  const strengths[] = [];
  if (frames.length) strengths.push("Repères corporels détectés sur " + frames.length + " images échantillonnées ; " + visible.length + " présentent une visibilité suffisante pour les mesures.");
  if (meanVisibility >= 0.7) strengths.push("La silhouette est globalement bien détectée sur la séquence. Cela décrit la qualité de détection, pas la qualité du geste.");
  const corrections = [];
  const criterionLabel=cleanText(strokeContext.criterion_label,180);
  const subtheme=cleanText(strokeContext.subtheme,120);
  const criterionFocusText=criterionLabel.toLocaleLowerCase("fr");
  const drillCatalog = [
    {match:/lancer/,name:"Service à blanc en trois temps",setup:"Sans chercher la puissance : répéter la préparation, la position armée puis l’accompagnement, 3 séries de 6 répétitions. Filmer de profil puis de derrière.",goal:"Conserver un lancer reproductible et une séquence fluide, validés visuellement par le coach.",success:"Au moins 5 répétitions sur 6 avec un lancer dans la zone choisie et un équilibre contrôlé."},
    {match:/retour/,name:"Retour de service avec intention",setup:"Alterner 8 premières balles et 8 deuxièmes balles simulées. Ajuster la position de départ, déclencher le split-step à la frappe adverse et choisir une grande zone de retour.",goal:"Stabiliser le déclenchement, la préparation compacte et l’intention de retour selon le type de service.",success:"Atteindre la zone convenue sur 6 retours sur 8, avec un replacement immédiat."},
    {match:/deplacement|déplacement|appui|replacement/,name:"Déplacements : split-step, premier pas et replacement",setup:"Effectuer 3 séries de 6 déplacements latéraux et avant-arrière. Le coach donne le signal, le joueur déclenche, ajuste ses pas et revient au centre.",goal:"Coordonner déclenchement, premier pas, ajustements et replacement.",success:"Réaliser 5 séquences sur 6 avec un déclenchement au bon moment et un retour équilibré."},
    {match:/volee|volée/,name:"Volée bloquée et replacement",setup:"Le coach envoie 8 balles côté coup droit puis 8 côté revers. Préparer tôt, jouer devant soi, puis retrouver une base stable.",goal:"Prise de balle précoce et replacement après chaque volée.",success:"Enchaîner 6 volées sur 8 dans la zone demandée sans perdre l’équilibre."},
    {match:/flexion|genou|jambes|position basse/,name:"Shadow swing avec flexion contrôlée",setup:"Réaliser 3 séries de 6 frappes à blanc. Fléchir progressivement les jambes à la préparation puis pousser au moment de la frappe, sans exagérer l’amplitude.",goal:"Coordonner flexion, poussée et équilibre sur le coup choisi.",success:"Réaliser 5 répétitions sur 6 avec une flexion contrôlée et une tête stable."},
    {match:/rotation|epaule|épaule|preparation|préparation/,name:"Préparation épaules puis accélération",setup:"Sans balle, effectuer 3 séries de 8 répétitions : tourner les épaules à la préparation, marquer un temps, puis accompagner la frappe avec relâchement.",goal:"Dissocier la préparation du déclenchement du bras et conserver une séquence fluide.",success:"Le coach valide 6 répétitions sur 8 avec une préparation identifiable et sans précipitation."},
    {match:/coude|bras|relachement|relâchement|poignet/,name:"Répétition du trajet de bras",setup:"Effectuer 3 séries de 8 gestes à vitesse lente, puis 8 frappes à intensité modérée. Le coach observe le trajet et le relâchement sans imposer un angle universel.",goal:"Rendre le trajet du bras régulier et adapté à la prise et au coup.",success:"Le joueur reproduit le trajet demandé sur 6 répétitions sur 8."},
    {match:/distance|placement|appui|deplacement|déplacement|replacement|equilibre|équilibre/,name:"Pas d’ajustement avant la frappe",setup:"Sur 3 séries de 8 balles, le coach varie légèrement la profondeur et la largeur. Le joueur ajuste ses appuis avant de frapper puis se replace.",goal:"Trouver une distance de frappe confortable et terminer équilibré.",success:"Sur 6 balles sur 8, le joueur ajuste ses appuis avant la frappe et termine en équilibre."},
    {match:/prise de balle|contact|point de frappe|frappe devant/,name:"Repère de zone de frappe",setup:"Le coach distribue des balles lentes et demande au joueur de frapper dans une zone repère placée devant le côté de frappe. 3 séries de 8 balles.",goal:"Stabiliser une zone de contact adaptée au coup et à la latéralité.",success:"Atteindre la zone de frappe convenue sur 6 balles sur 8."},
    {match:/coup droit|revers|slice|lift/,name:"Répétition technique puis cible",setup:"Faire 6 gestes à blanc en insistant sur le critère choisi, puis 2 séries de 8 balles vers une grande cible. Alterner observation et répétition.",goal:"Transférer le critère technique dans une frappe réelle.",success:"Le coach observe le critère choisi sur 6 frappes sur 8."},
  ];
  const selectedDrill=drillCatalog.find(item=>item.match.test(criterionFocusText));
  const checklistTemplates: Record<string, Array<[string,string]>> = {
    forehand:[["Lecture et préparation","Le joueur identifie-t-il la trajectoire et prépare-t-il avant le rebond ?"],["Organisation des appuis","La base est-elle adaptée à la hauteur et à la profondeur de balle ?"],["Rotation et placement","Les épaules et le bassin s’organisent-ils avant l’accélération ?"],["Zone de frappe","Le contact se fait-il dans une zone confortable et suffisamment devant le corps ?"],["Accompagnement","La raquette poursuit-elle la direction et l’intention choisies ?"],["Replacement","Le joueur retrouve-t-il une position utile après la frappe ?"]],
    backhand:[["Préparation et prise","La préparation et la prise sont-elles adaptées au revers à une ou deux mains ?"],["Rotation des épaules","Le joueur s’organise-t-il tôt avec les épaules ?"],["Distance à la balle","Les appuis permettent-ils de conserver un espace de frappe confortable ?"],["Zone de frappe","Le contact est-il effectué dans la zone adaptée à la forme de revers ?"],["Accompagnement","Le bras libre et le tronc accompagnent-ils le geste sans déséquilibre ?"],["Replacement","Le joueur récupère-t-il après la frappe ?"]],
    serve:[["Position de départ","La posture et le placement des pieds sont-ils stables et adaptés ?"],["Lancer de balle","Le lancer est-il reproductible et dans la zone de frappe souhaitée ?"],["Position armée","La position trophée est-elle coordonnée et confortable ?"],["Poussée des jambes","L’impulsion est-elle coordonnée avec la montée du bras ?"],["Boucle et accélération","Le relâchement et la trajectoire de raquette sont-ils fluides ?"],["Point de contact","Le contact est-il effectué haut et dans la zone recherchée ?"],["Réception et équilibre","La réception permet-elle de se rééquilibrer et d’enchaîner ?"]],
    volley:[["Position d’attente","La raquette reste-t-elle prête devant le corps ?"],["Déclenchement","Le split-step et le premier déplacement sont-ils synchronisés ?"],["Préparation courte","Le geste reste-t-il compact, sans grand armé arrière ?"],["Contact","La prise de balle est-elle précoce et devant le corps ?"],["Accompagnement et replacement","Le joueur contrôle-t-il la direction puis se replace-t-il ?"]],
    return:[["Position de départ","Le joueur est-il prêt et équilibré avant le service adverse ?"],["Lecture du lancer","Le joueur identifie-t-il tôt la direction et la longueur du service ?"],["Déclenchement","Le split-step est-il synchronisé avec la frappe adverse ?"],["Premier déplacement","Le premier pas permet-il d’atteindre la balle sans se déséquilibrer ?"],["Préparation compacte","La préparation est-elle adaptée à la vitesse du service ?"],["Zone de retour","Le joueur choisit-il une zone de contact et une intention adaptées à la première ou deuxième balle ?"],["Enchaînement","Le joueur se replace-t-il après le retour ?"]],
    footwork:[["Position d’attente","La base est-elle dynamique et adaptée à la situation ?"],["Split-step","Le déclenchement est-il synchronisé avec la frappe adverse ?"],["Premier pas","Le premier appui est-il orienté vers la zone à couvrir ?"],["Pas d’ajustement","Le joueur ajuste-t-il la distance avant la frappe ?"],["Freinage et équilibre","Le joueur contrôle-t-il son centre de gravité à l’arrivée ?"],["Replacement","Le joueur récupère-t-il vers une position utile ?"]],
    slice:[["Préparation","La préparation est-elle précoce et adaptée à la balle ?"],["Orientation de raquette","La face de raquette est-elle adaptée à l’intention de trajectoire ?"],["Zone de contact","Le contact est-il réalisé devant et à une hauteur confortable ?"],["Trajectoire","Le geste accompagne-t-il la balle dans la direction choisie ?"],["Équilibre","Le joueur conserve-t-il son équilibre pendant et après la frappe ?"],["Replacement","Le joueur retrouve-t-il une position utile ?"]],
    smash:[["Placement sous la balle","Le joueur ajuste-t-il ses pas pour se placer sous la trajectoire ?"],["Préparation","La main libre aide-t-elle à suivre la balle et à organiser le corps ?"],["Position armée","La préparation du bras est-elle fluide et confortable ?"],["Contact","Le contact est-il haut et devant le corps ?"],["Impulsion et réception","L’impulsion est-elle maîtrisée et la réception équilibrée ?"],["Enchaînement","Le joueur retrouve-t-il rapidement une position de jeu ?"]],
  };
  const strokeType=cleanText(strokeContext.stroke_type,40)||"general";
  const coachChecklist=(checklistTemplates[strokeType]||[["Préparation","Le joueur s’organise-t-il suffisamment tôt ?"],["Appuis et équilibre","Les appuis sont-ils adaptés à la situation ?"],["Zone de frappe","Le joueur trouve-t-il une distance de frappe confortable ?"],["Accompagnement","Le geste correspond-il à l’intention de jeu ?"],["Replacement","Le joueur retrouve-t-il une position utile ?"]]).map(([criterion,prompt],index)=>({id:"check_"+(index+1),criterion,prompt,status:"to_review",automation:"manual"}));
  if(selectedDrill&&frames.length>=7&&meanVisibility>=0.58&&detectionCoverage>=0.35){
    corrections.push({
      priority:"Priorité de travail proposée · à confirmer par le coach",
      observation:"Le critère sélectionné est « "+cleanText(objective,180)+" ». Les repères corporels disponibles ne suffisent pas à confirmer seuls une erreur technique sur ce point.",
      correction:"Revoir la séquence au ralenti et confirmer le point avec le joueur avant de corriger. Observer une répétition supplémentaire sous un angle complémentaire si nécessaire.",
      exercise_name:selectedDrill.name,exercise_setup:selectedDrill.setup,
      verification_goal:selectedDrill.goal,success_criteria:selectedDrill.success,
      coach_confirmation_required:true,
    });
  }
  const limitations = [
    "Les mesures décrivent des repères corporels 2D. Elles ne permettent pas seules de valider un diagnostic technique tennis ; les points de correction restent à confirmer par le coach.",
    "Les angles sont calculés en 2D : la perspective, l’orientation de la caméra et les occultations peuvent modifier les valeurs.",
    "La vitesse de balle, les effets, la puissance, le point de contact raquette-balle et le timing exact ne sont pas mesurés.",
    "Les phases préparation, accélération, contact et accompagnement ne sont pas automatiquement identifiées avec fiabilité dans cette version ; les repères temporels sont des échantillons de la vidéo.",
    "Aucun angle idéal universel n’est appliqué : les valeurs dépendent du coup, de la phase, de la latéralité et du point de vue.",
  ];
  if (!pose.available || frames.length < 3 || meanVisibility < 0.45) {
    corrections.push({
      priority:"Priorité 1 · Qualité de la prise de vue",
      observation:"Les repères corporels sont trop peu nombreux ou trop peu visibles pour tirer une conclusion fiable.",
      correction:"Refaire une séquence avec le joueur entièrement dans le cadre, une caméra stable et les articulations non masquées.",
      exercise_name:"Nouvelle prise vidéo cadrée",
      exercise_setup:"Filmer 5 à 10 secondes depuis un angle stable, en gardant le corps entier et les pieds visibles.",
      verification_goal:"Obtenir au moins 4 images avec une visibilité correcte des articulations.",
      success_criteria:"Le corps et les deux pieds restent visibles sur la majorité des images.",
    });
  }
  const focus = !pose.available
    ? "Améliorer le cadrage pour permettre la détection des articulations."
    : meanVisibility < 0.55
      ? "Refaire une vidéo avec un cadrage plus stable et le corps entièrement visible."
      : "Revoir les repères 2D avec le joueur et confirmer visuellement le point technique à travailler avant de choisir une correction.";
  const summary = !pose.available
    ? "L’analyse locale n’a pas détecté suffisamment de repères corporels. Aucune conclusion technique n’est proposée."
    : "Analyse locale terminée pour la thématique « " + cleanText(theme,100) + " ». " +
      frames.length + " images ont été traitées sur l’appareil ; visibilité moyenne des repères : " +
      Math.round(meanVisibility*100) + " %. " +
      (cleanText(objective,300) ? "Geste / critère sélectionné : " + cleanText(objective,300) + ". " : "") +
      "Le résultat présente des mesures 2D et des repères temporels. Il ne constitue pas, à lui seul, un diagnostic technique du coup.";
  return {
    summary,
    next_session_focus: focus,
    phases,
    technical_readout: technicalReadout,
    coach_checklist: coachChecklist,
    strengths,
    corrections,
    confidence_scope: "La confiance mesure uniquement la qualité et la quantité des repères corporels détectés, pas la justesse d’un diagnostic technique tennis.",
    drills: selectedDrill ? [{name:selectedDrill.name,objective:selectedDrill.goal,setup:selectedDrill.setup,success_criteria:selectedDrill.success}] : [],
    limitations,
    confidence,
    pose_analysis: pose,
    local_analysis: { method:"MediaPipe Pose Landmarker Lite · mesures géométriques 2D et règles pédagogiques explicables", theme:cleanText(theme,100), objective:cleanText(objective,300), criterion_id:cleanText(strokeContext.criterion_id,100), criterion_label:criterionLabel, subtheme, stroke_type:cleanText(strokeContext.stroke_type,40)||"general", handedness:cleanText(strokeContext.handedness,10)||"right", camera_view:cleanText(strokeContext.camera_view,20)||"unknown", camera_context_note:"La vue de caméra influence les mesures 2D. Les vues ne sont pas interchangeables et ne permettent pas de reconstituer seules la biomécanique 3D.", angle_statistics:stats, frames_with_usable_visibility:visible.length, samples_requested:requestedSamples, detection_coverage:Number(detectionCoverage.toFixed(2)) },
  };
}

export { buildLocalReport };
