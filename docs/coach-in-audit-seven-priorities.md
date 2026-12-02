# Audit global Coach In — 7 priorités

Date de contrôle : 29 novembre 2026  
Périmètre : Vercel, GitHub, Supabase test et production, réservations, plannings coachs, partage vidéo.

## 1. Configuration de production — vérifiée

- `https://coach-in-test-2.vercel.app/api/config` renvoie l’URL Supabase du projet principal `hniguulywwoakfqfxgrh`.
- Les variables de Preview pointent vers le projet de test `whyylgiscrpqoahdzdkv`.
- Le endpoint public ne renvoie que l’URL Supabase et la clé anon/public ; aucune clé `service_role` n’est exposée.
- En cas d’indisponibilité de `/api/config`, l’application échoue explicitement et ne bascule pas silencieusement vers la base de test.
- Aucune variable de production n’a été modifiée.

## 2. Réservations — corrections appliquées en production

- Le calcul du délai d’annulation de 24 heures convertit désormais explicitement la date et l’heure locales avec `AT TIME ZONE 'Europe/Paris'` avant comparaison à `now()`.
- La RPC de création refuse maintenant un numéro de court `NULL` ou hors de 1 à 4.
- Les RPC publiques de demande, validation et annulation restent exécutables par `authenticated`, pas par `anon`.
- La table `booking_requests` n’a pas de politique RLS d’insertion directe : le parcours normal passe par la RPC contrôlée.
- Les contrôles déjà présents restent actifs : durée 60/90/120 minutes, délai minimal de 30 minutes, coach actif, relation coach-joueur, disponibilités publiées, cours collectifs et conflits de terrain.
- Migrations appliquées en production : `20261129074118_fix_private_booking_cancellation_paris_timezone`, `20261129074228_reject_null_private_booking_court` et `20261129075711_restore_four_court_capacity_and_booking_court_selection`. Cette dernière aligne les fonctions de demande/validation sur la version testée tout en conservant le repli compatible avec le schéma actuel de production.

## 3. Compteurs Coach B — séparation vérifiée, divergence de données identifiée

- Le code charge les séances, séries et annulations du coach connecté ; les compteurs de Margaux ne reprennent pas ceux d’Axel.
- Sans séries annuelles persistées, l’interface utilise le calcul de secours par jour, horaire et public. Les tests de domaine couvrent les sept blocs attendus de Coach B.
- En production, les séances de Margaux correspondent à sept blocs, dont le mardi 17 h 30–20 h 30.
- En test, le mardi est divisé en deux blocs de 1 h 30, ce qui crée 32 séances de plus et huit séries au lieu de sept.
- Aucune fusion ni suppression de séances n’a été effectuée : les deux blocs pourraient correspondre à deux groupes distincts. Cette différence doit être résolue avant une synchronisation de données.

## 4. Séparation des accès — contrôlée

- Les politiques de `coach_video_analyses` limitent les opérations au coach propriétaire et à sa relation coach-joueur.
- La vue `player_video_analyses` est `security_invoker` et `security_barrier` ; elle ne retourne que les analyses du joueur connecté explicitement partagées.
- Le stockage vidéo reste privé ; lecture autorisée au coach propriétaire et au joueur via l’analyse partagée, écriture/suppression réservées au coach propriétaire.
- Les politiques des plannings, cours collectifs, séances et réservations ont été comparées entre les projets ; les filtres d’identité et de relation coach-joueur sont cohérents.
- En test, `public.is_coach()` et `public.is_player()` ont été remplacées par des wrappers `SECURITY INVOKER` vers les helpers privés ; EXECUTE est réservé à `authenticated`. Migration test : `20261129073723_use_invoker_public_role_helpers`.
- En production, ces deux RPC étaient déjà des wrappers `SECURITY INVOKER`.
- Les fonctions de parrainage qui restent `SECURITY DEFINER` ont été examinées : résolution du lien public nécessaire avant connexion, contrôle du lien actif/non utilisé/non expiré ; création réservée au coach authentifié.
- Les tables internes de parrainage et de journal de notifications sans politique RLS ne donnent pas d’accès direct SELECT/INSERT à `anon` ou `authenticated`.

## 5. Synchronisation GitHub / Supabase — dérive identifiée, synchronisation complète non effectuée

- Historique observé : 119 versions de migration dans le projet test et 104 dans le projet principal ; 15 versions présentes seulement en test.
- Les différences de schéma sont réelles et touchent la capacité des terrains :
  - `group_sessions` en test possède `court_count` et `shared_activity_id`, absents en production.
  - `shared_court_occupancy` en test possède `court_count`, `audience` et `shared_activity_id`, absents en production.
  - `group_course_series` en test utilise `court_count` et autorise l’absence de court assigné ; la production conserve `court_number` obligatoire.
- Plusieurs migrations récentes de capacité en test dépendent de ces colonnes et fonctions. Elles ne sont pas rejouées en bloc en production : cela risquerait de créer des conflits de schéma ou d’altérer les réservations.
- Les corrections de réservation appliquées en production sont enregistrées dans la branche avec les identifiants de migration de l’historique Supabase. La logique de demande/validation est alignée avec la version testée, mais utilise encore le mode de compatibilité tant que le schéma de capacité multi-courts n’a pas convergé.
- Prochaine étape technique : reconstruire une migration de convergence idempotente, avec tests de capacité et de conflit sur les quatre terrains avant application.

## 6. Protection de la branche principale — non activée

- GitHub indique que `main` n’est pas protégée (`protected=false`) et qu’aucun ruleset n’est configuré.
- L’intégration GitHub disponible ici permet la lecture des protections, mais ne dispose pas des droits d’administration nécessaires pour les créer.
- Réglages à appliquer dans GitHub : exiger une Pull Request, exiger les contrôles `Coach In automated tests` et `Coach In QA campaign`, exiger une branche à jour, interdire force-push et suppression de `main`.
- Aucun changement de protection n’est prétendu.

## 7. Campagne E2E — mise en place

- Playwright/Chromium ajouté à la campagne QA GitHub Actions ; **8 scénarios passent** sur le dernier commit.
- Scénarios validés : démarrage sûr si la configuration distante est indisponible ; invitation coach ; navigation coach ; navigation joueur ; demande de cours via la RPC attendue ; rejet d’une durée non autorisée avant appel réseau.
- Correction de routage : `<base href="/">` permet de charger les ressources depuis les URL profondes `/invitation/:uuid` ; le serveur E2E reproduit le fallback SPA de Vercel.
- Correction CSS : les attributs HTML `hidden` restent effectivement masqués même sur les boutons stylés.
- Le lien profond d’invitation a été vérifié sur le déploiement Vercel Preview : `/invitation/:uuid` renvoie bien l’application (HTTP 200), et `/api/config` pointe vers la base test.
- Les scénarios utilisent un client Supabase simulé : ils valident le parcours navigateur et le contrat frontend, pas encore les droits RLS d’un vrai compte.
- La recette avec comptes réels Axel, Margaux et joueur, ainsi que l’essai iPhone Safari, restent à effectuer avant déploiement de la nouvelle analyse vidéo.

## Décisions de sécurité

- Aucune donnée de planning n’a été supprimée ou fusionnée.
- Aucune modification de clé ou variable de production.
- Les changements de réservation en production sont limités aux deux corrections décrites ci-dessus.
- Aucune migration de capacité multi-courts n’a été appliquée en production.
- La protection Auth contre les mots de passe compromis reste à activer après une recette dédiée.


---

## Addendum — contrôle approfondi du 2 décembre 2026

Les chiffres ci-dessous remplacent les comptages du contrôle du 29 novembre ; les décisions de non-modification de la production restent inchangées.

### Réservations et cohérence des créneaux

- Le calcul des durées a été centralisé : disponibilité du coach, absences, occupations partagées, terrains disponibles et délai minimal de 30 minutes sont désormais évalués dans le même module.
- Le formulaire joueur recalcule les durées et les terrains dès que le coach, la date, l'heure ou le terrain change. Il bloque aussi les dimanches, vacances Zone B et jours fériés, avec l'exception du 8 mai.
- Le jour férié de Pâques 2027 est corrigé au lundi 29 mars ; le 5 avril 2027 reste ouvré.
- Le contrôle d'annulation frontend utilise l'heure réelle Europe/Paris et le même seuil de 24 heures que la RPC, y compris au changement d'heure.
- Les RPC de demande et de validation utilisent désormais un verrou global par date pour éviter les courses entre terrains. Un même coach ne peut pas avoir deux cours particuliers qui se chevauchent, même si deux terrains différents sont choisis.
- Tests transactionnels TEST : deux demandes successives à 10 h puis 11 h sont acceptées ; deux demandes simultanées du même coach sur deux terrains sont refusées ; une capacité connue de trois terrains permet une demande supplémentaire ; une capacité inconnue bloque par sécurité.

### Capacité des quatre terrains

- Le modèle est aligné sur quatre terrains, et non trois.
- Les migrations manquantes de capacité partagée ont été réintégrées dans la branche de travail avec des versions de fichiers uniques.
- Les migrations de restauration de capacité et de valeurs par défaut ont été appliquées à Supabase TEST. Les cours collectifs nouveaux ont un défaut d'un terrain ; les anciennes séries dont le nombre de terrains est inconnu ne sont pas inventées et restent bloquantes.
- Le calcul de capacité TEST confirme : trois terrains connus occupés + une demande privée = quatre ; une occupation dont le nombre de terrains est inconnu bloque les demandes.
- Le formulaire de réservation présente le terrain comme un terrain souhaité ; la validation serveur reste l'autorité finale.

### Sécurité Supabase

- Les RPC publiques de parrainage sont maintenant des wrappers SECURITY INVOKER. La logique privilégiée est placée dans le schéma privé et les droits EXECUTE sont limités à authenticated pour la création, et anon/authenticated pour la résolution du lien.
- Après migration TEST, l'advisor ne signale plus de fonction SECURITY DEFINER de parrainage exposée. Les quatre tables internes sans politique RLS restent volontairement inaccessibles en accès direct ; elles sont utilisées via des fonctions contrôlées ou le service role.
- Alerte restante sur TEST : la protection Auth contre les mots de passe compromis est désactivée. Le connecteur Supabase disponible ne permet pas de modifier ce réglage ; il reste à activer dans le Dashboard Supabase, section Authentication / Security.
- Les avertissements de politiques permissives multiples et d'index inutilisés ne sont pas modifiés automatiquement : les politiques séparées protègent les rôles coach/joueur et une suppression d'index sans mesure de charge pourrait dégrader les requêtes.

### Dérive TEST / PRODUCTION — blocage avant déploiement

- Comptage actualisé : 131 versions de migration en TEST contre 108 en production.
- Les deux projets ont les mêmes 39 tables publiques, mais TEST possède 9 colonnes supplémentaires liées à la capacité multi-terrains : booking_requests.court_count, group_course_series.court_count et shared_activity_id, group_sessions.court_count et shared_activity_id, shared_court_occupancy.court_count, audience et shared_activity_id, training_sessions.court_count.
- Cinq colonnes ont aussi des nullabilités ou valeurs par défaut différentes : evaluations.created_by, evaluations.coach_private_notes, group_course_series.court_number, profiles.email et training_sessions.created_by.
- Cette divergence interdit de promouvoir le code capacité directement en production. La séquence de migrations de convergence doit être exécutée et vérifiée avant le déploiement frontend ; aucune migration de capacité ni aucun changement de données n'a été appliqué à la production.
- Les plannings hebdomadaires Axel/Margaux n'ont pas été réécrits. Les anciennes lignes dont le nombre de terrains est inconnu n'ont pas été complétées par supposition.

### État de livraison

- Les corrections sont isolées dans la branche de travail et les migrations de données ont été appliquées uniquement à TEST.
- La compilation Vercel Preview et les contrôles CI complets doivent encore être relancés sur le dernier commit après l'intégration de capacité et du formulaire dynamique.
- La recette navigateur avec comptes réels Axel, Margaux et joueur reste nécessaire pour certifier les permissions RLS et les notifications. Aucun résultat de recette réelle n'est revendiqué.
- Aucun commit direct sur main, aucune fusion en production, aucune migration de production et aucun changement de variables Vercel n'ont été effectués.


---

## Addendum 2 — sécurisation des notifications et état final (2 décembre 2026)

### Notifications push — correction déployée en TEST et PRODUCTION

- Une incohérence de contrat a été trouvée entre le trigger PostgreSQL et l'Edge Function : le trigger envoyait un objet record complet, alors que le traitement devait s'appuyer sur l'identifiant d'une notification persistée.
- Le trigger envoie maintenant uniquement le nom de la table et l'identifiant de notification. L'Edge Function relit le contenu et le destinataire depuis Supabase avec sa clé service role ; elle ne fait plus confiance à un destinataire ou à un message fourni par l'appelant.
- L'appel interne est authentifié par un secret dédié dans Supabase Vault. L'URL du projet, la clé anon de passerelle et le secret interne sont stockés séparément dans Vault pour chaque environnement. La RPC de vérification est exécutable uniquement par service_role.
- La nouvelle Edge Function est déployée dans TEST et PRODUCTION. Test de bout en bout dans les deux environnements avec un compte sans abonnement push : le journal atteint no_subscriptions, puis les lignes de test sont supprimées. Aucun appareil réel n'a reçu de notification de test.
- Les RPC publiques de parrainage ont également été durcies en TEST et PRODUCTION : wrappers SECURITY INVOKER, logique privilégiée dans private, droits EXECUTE limités. L'advisor ne signale plus de fonction SECURITY DEFINER exposée aux rôles anon/authenticated.

### État comparé des Edge Functions

- send-web-push : même code source sécurisé en TEST et PRODUCTION ; numéros de version propres à chaque projet.
- analyze-tennis-video : version 14 en TEST contre version 6 en PRODUCTION. Le schéma des tables vidéo est identique ; la version 14 correspond à la branche de travail. Elle n'est pas promue isolément tant que le frontend vidéo complet n'a pas passé la recette.
- manage-coaches : versions numérotées différemment, mais code source identique entre TEST et PRODUCTION.

### Dérive de migrations — précision importante

- Comptage actualisé : 133 migrations en TEST et 108 en PRODUCTION.
- Les historiques ne sont pas simplement décalés de 25 versions : les deux environnements ont des versions différentes pour plusieurs migrations fonctionnellement équivalentes. Il ne faut donc pas rejouer automatiquement toutes les versions absentes d'un côté.
- La comparaison du schéma public montre toujours 9 colonnes de capacité présentes en TEST et absentes en PRODUCTION, ainsi que 5 différences de nullabilité ou de valeur par défaut. Les lignes actuelles de production ne contiennent aucune valeur NULL dans les cinq colonnes concernées ; une migration de convergence reste néanmoins à préparer et à valider avant le frontend complet.
- Aucune migration de capacité 4 terrains ni modification des plannings hebdomadaires Axel/Margaux n'a été appliquée à PRODUCTION.

### Validation de livraison

- Dernière prévisualisation Vercel créée depuis le commit de finalisation ; le build doit atteindre READY avant clôture.
- Les fichiers JavaScript modifiés ont passé un contrôle syntaxique statique. Les tests transactionnels de réservation et le parcours de notification push ont été exécutés sur les bases concernées.
- GitHub Actions n'a renvoyé aucun workflow run pour les commits créés via l'intégration. Aucun résultat CI complet ni recette navigateur iPhone n'est revendiqué.
- Alerte de sécurité restante dans les deux projets : protection Auth contre les mots de passe compromis désactivée. Le connecteur ne permet pas de modifier ce réglage ; il doit être activé dans le Dashboard Supabase, Authentication / Security.
- Le frontend complet reste sur la branche de travail. La production conserve le frontend actuel tant que la convergence du schéma et la recette complète ne sont pas validées.


---

## Addendum 3 — garde-fous de réservation en production et terrains non affectés (2 décembre 2026)

- Les règles serveur de réservation ont maintenant été appliquées en PRODUCTION : départs uniquement à :00/:30, calcul Europe/Paris pour le délai d'annulation de 24 h, blocage des dimanches, vacances Zone B, jours fériés et absences ponctuelles du coach. Le 8 mai 2027 reste autorisé.
- Tests transactionnels PRODUCTION réussis et rollbackés : dimanche bloqué, lundi de Pâques 29 mars 2027 bloqué, 8 mai autorisé, 10:15 refusé, absence du coach bloquante, annulation à moins de 24 h refusée et au-delà de 24 h autorisée.
- La RPC `get_player_other_coach_occupancy` est déployée en TEST et PRODUCTION. Elle ne renvoie que date, heures, numéro de terrain et statut des occupations des coachs non liés ; aucun identifiant de coach ou de joueur.
- Le planning et le formulaire joueur recalculent les terrains et durées lorsque le coach, la date, l'heure ou le terrain change.
- Règle de capacité : une occupation avec numéro bloque le terrain correspondant. Un cours collectif non affecté à un numéro mais avec `court_count` connu est compté par le RPC de capacité et dédupliqué par `shared_activity_id` ; trois terrains occupés sur quatre laissent un terrain disponible. Si le nombre de terrains est inconnu, la capacité est inconnue et la réservation est bloquée. La RPC des autres coachs renvoie aussi `court_count` et `source_kind`, sans identifiants.
- En TEST, les fonctions de demande et d'acceptation s'appuient sur le contrôle de capacité partagé ; une capacité inconnue bloque, une capacité connue autorise le terrain restant. En PRODUCTION, le frontend complet et le modèle `court_count` ne sont pas encore promus.
- PR #61 a été fermée comme doublon après intégration de ses corrections utiles dans la branche de finalisation. Les PR de validation temporaires #62 et #63 ont également été fermées.
- La convergence du schéma PRODUCTION/TEST reste distincte du déploiement frontend : 9 colonnes de capacité manquent toujours en PRODUCTION et 5 colonnes ont des nullabilités/défauts différents. Les historiques de migrations (133 TEST / 108 PRODUCTION) sont divergents et ne doivent pas être rejoués aveuglément.

### Correction complémentaire — fonctions calendrier historiques en PRODUCTION

- Le contrôle historique `public.guard_coach_in_schedule_dates` continuait à appeler `public.is_private_lesson_date_allowed` et `public.is_zone_b_school_holiday`. Il conservait donc l'ancien lundi de Pâques (5 avril) et incluait à tort les jours de reprise scolaire comme jours de vacances.
- Migration `20261202200000_sync_zone_b_school_holiday_rules.sql` appliquée en TEST et PRODUCTION : fonctions de calendrier synchronisées avec les dates de fin réelles des vacances Zone B et le lundi de Pâques du 29 mars 2027.
- Vérification PRODUCTION : les derniers jours de vacances restent bloqués ; les jours de reprise (2 novembre, 4 janvier, 8 mars et 3 mai) sont autorisés ; le 5 avril est autorisé ; le 29 mars est bloqué ; le 8 mai reste autorisé pour les cours particuliers.
- Vérification du contrôle des cours collectifs : un cours adulte le 5 avril passe, un cours adulte le 29 mars est refusé. Toutes les insertions de recette ont été rollbackées.
