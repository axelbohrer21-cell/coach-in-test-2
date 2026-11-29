# Coach In — cahier de validation de l’analyse vidéo

## Décisions non négociables
- L’outil d’analyse et de modification est réservé aux coachs.
- Le joueur peut consulter uniquement les vidéos et analyses explicitement partagées par son coach ; il ne peut pas annoter ni modifier.
- Les vidéos originales, images extraites, coordonnées et résultats restent dans l’espace privé Coach In.
- Aucun fichier vidéo, aucune image ni frame ne doit être transmis à OpenAI ou à un autre fournisseur d’IA.
- Le traitement de pose est local dans le navigateur avec MediaPipe.
- Les accès restent limités au coach propriétaire et au joueur associé selon les règles de partage.

## Parcours coach attendu
1. Choisir le joueur, le titre, la thématique et le critère observé.
2. Filmer depuis le téléphone ou importer MP4, MOV ou WEBM.
3. Vérifier le fichier sélectionné, sa taille et sa durée avant de lancer.
4. Conserver la vidéo dans le stockage privé avant le calcul lourd pour permettre une reprise après interruption.
5. Calculer les repères localement, afficher la progression et les éventuelles limites de détection.
6. Revoir les images et les mesures, puis ajouter/valider les observations du coach.
7. Enregistrer et partager explicitement le résultat avec le joueur.
8. Conserver l’historique pour le suivi longitudinal.

## Paramètres et outils pédagogiques demandés
- Ralenti vidéo.
- Navigation image par image.
- Dessin directement sur la vidéo : flèches et trajectoires, cercles/zones, lignes de déplacement et tracé libre.
- Commentaires du coach rattachés à un horodatage.
- Comparaison de deux vidéos du même joueur.
- Galerie d’images annotées et horodatées.
- Repères corporels : articulations, angles genoux/coudes/bras-tronc, équilibre et placement des appuis lorsque la visibilité le permet.
- Calibration du court pour les estimations métriques au sol lorsque la caméra est fixe et les repères sont correctement placés.
- Synthèse : phases, points positifs, priorité de progression, correction proposée, exercice et critère de réussite.
- Les observations automatiques doivent être séparées des commentaires validés par le coach.

## Thématiques du catalogue à respecter
Le choix de thème et de critère doit réutiliser le catalogue Coach In, sans créer de critères arbitraires :
- Coup droit.
- Revers (une main / deux mains et variations).
- Service.
- Retour sur première balle et retour sur deuxième balle.
- Volée de coup droit et volée de revers.
- Jeu de jambes et déplacements.
- Physique.
- Tactique.
- Mental.

## Limites scientifiques à afficher tant qu’elles ne sont pas levées
- Les angles calculés sur une image 2D dépendent de la perspective, de l’orientation et des occultations.
- MediaPipe Pose seul ne mesure pas de manière fiable la balle, la raquette, les effets, la vitesse de balle, la puissance, ni le point de contact raquette-balle.
- Une mesure géométrique ne doit jamais être présentée comme un diagnostic technique certain.
- Une correction ou un exercice ne doit pas être attribué automatiquement à un joueur si le signal ne permet pas de le justifier.
- Le coach garde la validation pédagogique finale.

## État du code audité le 29/11/2026

### Nouveautés de la session
- [x] Outils de dessin SVG superposés à la vidéo, coordonnées normalisées et sauvegarde dans `analysis_result.video_annotations`.
- [x] Lecture des annotations en consultation joueur sans accès aux commandes d’édition.
- [x] Tests unitaires de validation des outils, des coordonnées et du rendu SVG.
- [ ] Test manuel tactile sur iPhone Safari, persistance après rechargement et vérification coach/joueur sur comptes réels.
- [x] Analyse de pose MediaPipe exécutée localement.
- [x] Jusqu’à huit images échantillonnées, horodatées et annotées par squelette.
- [x] Mesures 2D de quelques angles articulaires et visibilité.
- [x] Calibration manuelle du court pour une estimation de l’écart des appuis.
- [x] Vidéo originale stockée dans un bucket privé ; partage joueur explicite.
- [x] Reprise du calcul à partir d’une vidéo déjà stockée après interruption.
- [x] Réduction de la résolution d’inférence pour limiter la pression mémoire mobile.
- [x] Ralenti vidéo ; pas image estimé à partir des écarts `mediaTime` des images présentées par `requestVideoFrameCallback`, avec repli à 1/30 s avant mesure. Cette estimation ne garantit pas l’accès à chaque image encodée, notamment en cadence variable ou sur les ralentis haute fréquence.
- [x] Première suite d’annotations persistantes sur la vidéo : flèche, ligne, cercle/zone, tracé libre, couleurs, annulation du dernier tracé et enregistrement coach.
- [x] Commentaires du coach associés à des timestamps, enregistrés dans le résultat privé et consultables par le joueur uniquement après partage explicite.
- [x] Étiquettes de phases manuelles (préparation, armement, accélération, contact, accompagnement, replacement) pour structurer la lecture sans prétendre détecter automatiquement ces phases.
- [x] Première synchronisation de deux vidéos du même joueur : lecture, pause, vitesse et position (tolérance de dérive de 0,12 s).
- [x] Estimation de la cadence vidéo présentée pour le pas image par image, avec repli explicite et tests des valeurs aberrantes.
- [ ] Interprétation tennis spécifique fiable, fondée sur des signaux réellement mesurés.
- [ ] Enrichir progressivement la bibliothèque d’exercices correctifs, en gardant les critères exacts du catalogue et une validation du coach.
- [x] Première passerelle pédagogique : le critère exact choisi par le coach est rapproché du programme Coach In, qui propose une intention, un critère de réussite et une séquence de correction / exercices / transfert en jeu. Les suggestions ne sont pas présentées comme un diagnostic automatique.
- [ ] Test réel sur iPhone Safari avec plusieurs formats et tailles de vidéos.
- [ ] Vérifier la synchronisation sur vidéos de durées et fréquences d’images différentes, y compris les limites de fin de vidéo.
- [ ] Test de bout en bout : import → stockage privé → calcul local → enregistrement → partage → consultation joueur.

## Tests de recette
- Sélectionner un fichier ne doit ni soumettre le formulaire ni naviguer/actualiser la page.
- MP4, MOV et WEBM valides ; formats non acceptés et fichiers de plus de 250 Mo refusés proprement.
- Une vidéo interrompue après stockage doit rester visible et pouvoir être relancée sans réimport.
- Une erreur de détection doit préserver la vidéo et expliquer le problème.
- Une analyse d’un joueur ne doit jamais être visible à un joueur non associé ou non autorisé.
- Le compte joueur ne doit jamais pouvoir modifier les annotations ou résultats du coach.
- Aucune requête vidéo/image ne doit partir vers OpenAI ou un autre service d’IA.


## Audit sécurité Supabase — 29/11/2026

### Projets contrôlés
- Projet « Coach In test » : revue et correction limitée à cet environnement.
- Projet principal : lecture seule, aucune modification appliquée.

### Correction appliquée en test
- Les RPC publics `is_coach()` et `is_player()` sont désormais des wrappers `SECURITY INVOKER` vers les helpers `private.is_coach()` et `private.is_player()`.
- Exécution retirée à `PUBLIC` et `anon`, conservée pour `authenticated`.
- Vérification SQL après migration : les deux fonctions publiques sont bien `SECURITY INVOKER`, non exécutables par `anon`, exécutables par `authenticated`.
- Migration suivie dans `supabase/migrations/20261129100000_use_invoker_public_role_helpers.sql` et appliquée uniquement au projet « Coach In test ».

### Alertes restantes et qualification
- `resolve_coach_referral_link(uuid)` reste une fonction privilégiée exposée à `anon` et `authenticated` pour permettre la résolution d’un lien de parrainage avant connexion. Le code vérifie l’existence du lien, le coach actif, l’absence d’utilisation et l’expiration ; l’identifiant UUID du lien est le secret porteur. À conserver sous surveillance et à tester contre l’énumération.
- `create_coach_referral_invite()` reste privilégiée pour créer/renouveler le lien, avec vérification de `auth.uid()` et du rôle coach actif. Ne pas la convertir en invoker sans revoir les droits d’écriture et le flux de parrainage.
- Les tables `coach_referral_invites`, `coach_referral_links`, `coach_referrals` et `push_delivery_log` ont RLS activé sans politique, mais les privilèges SQL vérifiés ne donnent aucun SELECT/INSERT à `anon` ou `authenticated`. Elles ne sont donc pas ouvertes via l’accès direct Data API dans l’état contrôlé ; garder ce verrouillage.
- La protection contre les mots de passe compromis reste désactivée dans Auth. Son activation nécessite un réglage Auth dédié et une vérification du parcours de changement de mot de passe ; non modifiée ici.
- Les alertes de politiques permissives multiples et d’index inutilisés sont des pistes d’optimisation, pas des preuves d’accès non autorisé. Aucune politique RLS ni aucun index n’a été supprimé.

### Hors périmètre volontaire
- Aucune modification sur le projet principal.
- Aucune modification de production Vercel.
- Aucun changement des liens coach-joueur, plannings, réservations, règles de partage vidéo ou permissions des joueurs.

### Contrôle des accès vidéo et séparation multi-coach
- Sur les deux projets, la vue `player_video_analyses` est configurée `security_invoker=true` et `security_barrier=true`, sans accès `anon`.
- Sa fonction privée sous-jacente ne retourne que les analyses dont `player_id = auth.uid()`, `shared_with_player = true`, et dont le compte est un joueur actif.
- Les politiques de `coach_video_analyses` limitent lecture, modification et suppression au `coach_id = auth.uid()`; l’insertion et la mise à jour vérifient aussi la relation coach-joueur.
- Les politiques Storage du bucket privé `coach-in-videos` autorisent la lecture soit au coach propriétaire, soit au joueur qui voit l’analyse partagée via la vue dédiée. L’écriture et la suppression restent côté coach propriétaire.
- Les politiques `coach_players`, `coach_weekly_availability`, `group_course_series`, `group_sessions`, `training_sessions` et `shared_court_occupancy` ont été comparées entre les deux projets : les restrictions par `auth.uid()`, propriétaire coach et relation active coach-joueur sont cohérentes.
- Les comptes Axel et Margaux restent séparés au niveau des lignes de planning et des analyses ; un joueur peut consulter les contenus partagés par chacun, sans donner à un coach accès aux analyses privées de l’autre.
- Différence à garder en tête : la politique Storage de test valide explicitement le format UUID des trois segments de chemin ; la politique du projet principal vérifie le bucket, la structure et les identifiants liés, mais ne reprend pas tous ces tests de format. Aucune modification de production appliquée.


## Comparaison longitudinale prudente — 29/11/2026
- Les analyses peuvent comparer les moyennes descriptives de certains repères 2D entre deux vidéos du même joueur, du même type de coup, avec même angle caméra et même latéralité.
- Seules les mesures présentes dans les deux analyses avec au moins trois images valides sont affichées.
- L'interface montre des écarts numériques, jamais une note automatique ni un jugement d'amélioration ; le coach interprète les différences selon la vidéo et le contexte.
- Les métriques de déplacement apparent ne sont pas comparées entre vidéos de durées différentes.


## Fiabilité de la galerie de pose — 29/11/2026
- L’image de synthèse est choisie uniquement parmi les images effectivement annotées et exportées ; un score de visibilité élevé sur un échantillon sans image ne peut plus masquer les images disponibles.
- Le repli serveur applique la même règle lorsqu’il doit reconstruire l’image de synthèse à partir des images annotées.

 
## Fiabilité de la galerie de pose — 29/11/2026
- L’image de synthèse est choisie uniquement parmi les images effectivement annotées et exportées ; un score de visibilité élevé sur un échantillon sans image ne peut plus masquer les images disponibles.
- Le repli serveur applique la même règle lorsqu’il doit reconstruire l’image de synthèse à partir des images annotées.
