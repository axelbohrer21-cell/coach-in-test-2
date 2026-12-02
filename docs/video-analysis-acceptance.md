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

Le suivi global des sept priorités est consigné dans `docs/coach-in-audit-seven-priorities.md`.

### Fonctions et permissions
- Sur les deux projets, `public.is_coach()` et `public.is_player()` sont des wrappers `SECURITY INVOKER` vers les helpers privés.
- La migration `20261129073723_use_invoker_public_role_helpers.sql` a été appliquée au projet « Coach In test » ; production avait déjà cette configuration.
- `resolve_coach_referral_link(uuid)` reste privilégiée pour résoudre un lien avant connexion. Elle vérifie le lien, le coach actif, l’absence d’utilisation et l’expiration ; l’identifiant UUID sert de jeton porteur.
- `create_coach_referral_invite()` reste privilégiée pour créer/renouveler un lien, avec vérification de `auth.uid()` et du rôle coach actif.
- Les tables internes de parrainage et le journal de notifications ont RLS activé sans politique ; les privilèges SQL contrôlés ne donnent pas d’accès direct SELECT/INSERT à `anon` ou `authenticated`.
- La protection contre les mots de passe compromis reste désactivée dans Auth ; activation à prévoir après recette dédiée.

### Accès vidéo et séparation multi-coach
- La vue `player_video_analyses` est `security_invoker=true` et `security_barrier=true`, sans accès `anon`.
- Elle ne retourne que les analyses du joueur connecté explicitement partagées et liées à un compte joueur actif.
- Les politiques de `coach_video_analyses` limitent lecture, modification et suppression au coach propriétaire ; l’insertion et la mise à jour vérifient la relation coach-joueur.
- Le bucket `coach-in-videos` reste privé : lecture par le coach propriétaire ou le joueur via une analyse partagée ; écriture et suppression réservées au coach.
- Les politiques des plannings, cours collectifs, séances et réservations conservent les filtres d’identité, de propriétaire coach et de relation active coach-joueur.
- Axel et Margaux gardent des lignes de planning et des analyses séparées.

### Réservations : corrections de production
- `private.cancel_private_booking` convertit maintenant le créneau local avec `AT TIME ZONE 'Europe/Paris'` avant le calcul du délai de 24 heures. Migration : `20261129074118_fix_private_booking_cancellation_paris_timezone.sql`.
- `private.request_private_booking` rejette explicitement un numéro de court `NULL` ou hors de 1 à 4. Migration : `20261129074228_reject_null_private_booking_court.sql`.
- Les trois migrations de réservation ont été appliquées au projet principal : annulation Europe/Paris (`20261129074118`), rejet du court NULL (`20261129074228`) et alignement des fonctions de demande/validation sur la version testée avec repli compatible (`20261129075711`). Les RPC restent réservées aux utilisateurs authentifiés.

### Qualification des alertes restantes
- Les fonctions de parrainage privilégiées répondent à des parcours pré-authentification ou d’écriture contrôlée ; ne pas les convertir sans revoir leur flux et leurs privilèges.
- Les alertes de politiques permissives multiples et d’index inutilisés sont à examiner, mais ne prouvent pas à elles seules un accès non autorisé.
- Les projets Supabase présentent encore des différences de schéma sur la capacité multi-courts ; elles sont documentées dans l’audit global et ne sont pas synchronisées en bloc.

## Comparaison longitudinale prudente — 29/11/2026
- Les analyses peuvent comparer les moyennes descriptives de certains repères 2D entre deux vidéos du même joueur, du même type de coup, avec même angle caméra et même latéralité.
- Seules les mesures présentes dans les deux analyses avec au moins trois images valides sont affichées.
- L'interface montre des écarts numériques, jamais une note automatique ni un jugement d'amélioration ; le coach interprète les différences selon la vidéo et le contexte.
- Les métriques de déplacement apparent ne sont pas comparées entre vidéos de durées différentes.


## Fiabilité de la galerie de pose — 29/11/2026
- L’image de synthèse est choisie uniquement parmi les images effectivement annotées et exportées ; un score de visibilité élevé sur un échantillon sans image ne peut plus masquer les images disponibles.
- Le repli serveur applique la même règle lorsqu’il doit reconstruire l’image de synthèse à partir des images annotées.

## Renforcement pédagogique et précision temporelle — 29/11/2026

### Fenêtre de geste ciblée
- L'original complet reste stocké dans le bucket privé, mais le coach sélectionne une fenêtre d'analyse de 1 à 15 secondes.
- Le formulaire propose par défaut les 12 premières secondes, puis ajuste la fin à la durée réelle de la vidéo.
- L'analyse locale échantillonne jusqu'à 10 images par seconde, plafonnées à 120 échantillons, au lieu d'étaler un maximum de 60 images sur toute une vidéo de 10 minutes.
- Les bornes début/fin sont enregistrées dans `analysis_result.local_request` afin que la reprise d'une analyse réutilise exactement la même séquence.
- Les résultats consignent les bornes temporelles, la durée analysée, le nombre d'échantillons et la cadence effective.
- Recommandation d'usage : isoler 5 à 12 secondes autour du geste, sans couper la préparation ni la fin du mouvement.

### Guide d'observation spécifique au coup
- Protocoles distincts pour coup droit, revers, service, volée, retour, déplacements, slice et smash.
- Chaque protocole organise l'observation en quatre temps, avec une question de coaching et des repères visuels à contrôler.
- Le guide rappelle les contraintes de la caméra, la latéralité et le fait que gauche/droite désignent des côtés anatomiques de l'image, pas automatiquement le côté coup droit/revers.
- Le niveau de confiance de détection tient désormais compte du nombre d'images, de la visibilité moyenne et de la couverture des échantillons.
- Les échantillons initial, intermédiaire et final ne sont plus présentés comme des phases automatiquement détectées : ils sont explicitement nommés « repères temporels échantillonnés ».
- Le guide sépare ce qui est mesuré par les repères corporels 2D de ce qui doit être contrôlé visuellement (balle, raquette, effets, contact, timing, intention tactique).
- La progression recommandée conserve un seul objectif observable à la fois et demande une comparaison dans des conditions de prise de vue comparables.

### Limites qui restent explicites
- MediaPipe Pose ne suit pas encore la balle ni la raquette et ne détermine pas le contact raquette-balle.
- Les phases ne sont pas classées automatiquement par un modèle tennis entraîné ; elles restent un protocole d'observation coach.
- Les suggestions d'exercices sont des propositions pédagogiques et ne doivent pas être considérées comme une correction validée tant que le coach n'a pas confirmé l'observation.

### Précision par sous-type de geste
- Le guide reprend le sous-thème exact sélectionné dans le catalogue et affiche le critère exact.
- Des consignes spécifiques sont ajoutées lorsque le contexte est identifié : revers à une ou deux mains, retour de première ou deuxième balle, volée de coup droit ou de revers, lancer de service, hauteur du coude et rythme préparation-frappe.
- Ces consignes restent des questions d'observation et des points de vigilance, jamais des conclusions automatiques.
- Les exercices correctifs proposés par la fonction locale sont désormais déclenchés par le critère sélectionné lui-même, et non par le simple mot « service », « coup droit » ou « revers » présent dans le thème.

### Garde-fou de prescription pédagogique
- Une fiche d'exercice correctif n'est générée que si au moins 7 images sont détectées, si la visibilité moyenne atteint 58 % et si la couverture d'échantillonnage atteint 35 %.
- En dessous de ce seuil, l'outil privilégie une recommandation de reprise de la prise de vue et ne propose pas d'exercice correctif automatique.
- Les libellés d'interface distinguent maintenant la qualité de détection des points forts techniques du joueur.
- Les propositions sont présentées comme des pistes à valider par le coach, jamais comme des défauts établis automatiquement.

### Reprise fiable et conservation des notes
- Le contexte initial (`local_request`) est désormais conservé dans le résultat final : thème, objectif, type de coup, latéralité, angle de caméra, critère et bornes de séquence.
- Une reprise après échec réutilise les mêmes paramètres et la même fenêtre vidéo.
- La fonction fusionne le nouveau rapport avec les champs déjà enregistrés, afin de préserver les annotations, commentaires horodatés et autres notes coach éventuellement ajoutés avant une reprise.

### Comparaison avant / après sécurisée
- La comparaison des vidéos reste disponible pour le même joueur, le même coup, la même vue caméra et la même latéralité.
- Les écarts de mesures 2D ne s'affichent que si le critère et le sous-thème sont identiques et si la durée des séquences diffère de 25 % maximum (avec une tolérance minimale d'une seconde).
- Si un contexte manque ou diffère, la lecture vidéo côte à côte reste possible, mais les écarts métriques sont masqués avec une explication.
- Les mesures comparées ne sont jamais présentées comme un score de progrès : elles restent des variations descriptives à interpréter avec le coach.


## Fiabilisation pédagogique — 29/11/2026
- Les correspondances entre analyse vidéo et programme d'entraînement exigent un libellé de critère exact issu du catalogue Coach In.
- Si un critère exact renvoie plusieurs intentions pédagogiques, aucune liste d'exercices n'est prescrite automatiquement ; le coach doit identifier la situation de jeu réellement travaillée.
- Si aucun critère exact n'existe dans le catalogue, aucune correction ni aucun exercice n'est inventé.
- Une observation non validée par le coach reste en attente ; elle ne devient pas automatiquement une priorité de travail.
- Une piste validée suit quatre étapes : correction ciblée, répétition guidée, transfert en jeu et nouvelle vidéo comparable.
- Tests unitaires ajoutés pour les critères ambigus, les critères inconnus, l'attente de validation coach et le cycle de progression.
- Vérification GitHub Actions : tests de domaine Node 20 et Node 22 réussis sur le commit `b75451632e4312171ca364521819a5bbba78b522`. La recette navigateur et le test réel iPhone Safari restent à confirmer.

- L'interface propose maintenant un choix explicite de l'intention pédagogique lorsqu'un critère est ambigu, puis une décision coach (à vérifier, à travailler, validé, non observable) avant d'afficher les exercices.
- Les tests couvrent la résolution d'une correspondance ambiguë et le blocage de prescription lorsque le critère est déclaré non observable.


---

## Mise à jour PRODUCTION — 2 décembre 2026

- analyze-tennis-video est maintenant déployée en PRODUCTION en version 7, avec verify_jwt=true. Son fichier index.ts est identique au code de TEST v14 et au code source de la PR #65.
- Aucun secret d'IA supplémentaire n'est requis par cette version ; elle utilise la session authentifiée et les variables Supabase existantes.
- send-web-push est également identique en code entre TEST v5 et PRODUCTION v3.
- Les tables vidéo, leurs colonnes et leurs politiques RLS sont identiques entre TEST et PRODUCTION.
- Les tests de domaine et les tests Chromium couvrent la logique vidéo, mais ils ne certifient pas la capture caméra, le chargement d'une vraie vidéo et l'annotation tactile sur iPhone Safari. Cette recette physique reste à effectuer ; ne pas annoncer la fonction comme validée sur iPhone avant ce contrôle.


---

## Contrôle complémentaire du 2 décembre 2026

### Cohérence interface / base
- Le formulaire propose désormais uniquement des valeurs autorisées par la contrainte SQL : `general`, `service`, `serve`, `forehand`, `backhand`, `volley`, `return`, `footwork`, `slice`, `smash`.
- La contrainte conserve `service` pour les enregistrements historiques.
- Le droit UPDATE sur `coach_video_analyses` est présent en TEST et PRODUCTION, nécessaire pour le partage, le statut et les modifications du coach.

### RLS et Storage
- Le coach propriétaire peut créer une analyse et son objet vidéo ; un autre coach ne peut pas lire l'analyse.
- Après partage, le joueur voit la ligne via `player_video_analyses` et l'objet vidéo dans Storage, mais ne voit pas la table brute `coach_video_analyses`.
- Le bucket `player-card-photos` est privé et identique dans les deux environnements. Un coach lié peut déposer ; le joueur propriétaire peut lire ; un coach non lié est refusé.
- Ces tests ont été exécutés dans une transaction puis annulés ; aucune ligne ou vidéo de test n'a été conservée.

### Traitement local
- Le code de `analyze-tennis-video` dans le dépôt est identique au code déployé en TEST (v14) et PRODUCTION (v7).
- L'Edge Function ne transmet pas les images ou vidéos à une API d'IA externe. MediaPipe traite les images dans le navigateur ; seuls les résultats structurés et métadonnées sont transmis à Supabase.
- Les ressources JavaScript/modèle MediaPipe sont chargées depuis les CDN configurés.
- Les 9 tests WebKit au format iPhone passent. Une vraie capture caméra et un import vidéo sur un iPhone physique restent à effectuer avant de certifier la compatibilité Safari réelle.
