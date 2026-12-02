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

- Les journaux de migrations divergent : 135 versions en TEST contre 108 en production ; seulement 54 noms de migration sont identiques. Les deux environnements ont aussi des migrations de compatibilité propres à leur historique. Le simple écart de comptage ne signifie donc pas que 25 fonctionnalités manquent en production ; il faut comparer les objets SQL et leurs définitions avant de préparer une convergence.
- Les deux projets ont les mêmes 39 tables publiques, mais TEST possède 9 colonnes supplémentaires liées à la capacité multi-terrains : booking_requests.court_count, group_course_series.court_count et shared_activity_id, group_sessions.court_count et shared_activity_id, shared_court_occupancy.court_count, audience et shared_activity_id, training_sessions.court_count.
- Cinq colonnes ont aussi des nullabilités ou valeurs par défaut différentes : evaluations.created_by, evaluations.coach_private_notes, group_course_series.court_number, profiles.email et training_sessions.created_by.
- Les neuf colonnes supplémentaires et les cinq différences de nullabilité/défaut sont des écarts de schéma avérés. La comparaison des fonctions, vues, politiques RLS, triggers et privilèges doit également être achevée avant de préparer une migration de convergence. Aucun script de rattrapage n'est appliqué en production ; aucune migration de capacité ni aucun changement de données n'a été appliqué à la production.
- Les plannings hebdomadaires Axel/Margaux n'ont pas été réécrits. Les anciennes lignes dont le nombre de terrains est inconnu n'ont pas été complétées par supposition.

### État de livraison

- Les corrections sont isolées dans la branche de travail et les migrations de données ont été appliquées uniquement à TEST.
- Le déploiement Vercel Preview du commit 1705397 est READY. Les tests de domaine et le contrôle de syntaxe passent sur Node 20 et Node 22 ; le test navigateur Chromium est encore en cours au moment de cette mise à jour.
- La recette navigateur avec comptes réels Axel, Margaux et joueur reste nécessaire pour certifier les permissions RLS et les notifications. Aucun résultat de recette réelle n'est revendiqué.
- Aucun commit direct sur main, aucune fusion en production, aucune migration de production et aucun changement de variables Vercel n'ont été effectués.


### Comparaison SQL complémentaire — 2 décembre 2026

- Tables publiques : 39 en TEST et 39 en production ; vues publiques : 5 et 5.
- Fonctions : 44 publiques + 32 privées en TEST, contre 41 publiques + 23 privées en production.
- Politiques RLS publiques : 75 en TEST contre 71 en production.
- Triggers publics : 51 en TEST contre 42 en production.
- Les différences de triggers ne sont pas toutes des absences : TEST porte les gardes de capacité partagée des collectifs et des séances, tandis que la production conserve notamment le trigger d'association joueur-coach après acceptation et un garde de rôle sous un autre nom. Ces différences doivent être comparées fonction par fonction avant une convergence.
- Quatre tables ont RLS activé sans policy (coach_referral_invites, coach_referral_links, coach_referrals, push_delivery_log). Vérification des privilèges : ni anon ni authenticated ne disposent de SELECT ; seul service_role a ce droit. Aucun accès client direct n'est accordé.
- L'advisor signale neuf cas de politiques SELECT permissives multiples et 21 index non utilisés. Ils sont laissés en place : les politiques séparées correspondent aux parcours coach/joueur et les index ne sont pas supprimés sans mesure de charge.
- Une redondance locale a été trouvée et supprimée en TEST : le trigger booking_requests_half_hour_guard doublonnait guard_booking_start_time_half_hour. Après suppression, test transactionnel réussi : 10 h 15 est refusé et 10 h 30 accepté. La garde restante couvre INSERT et UPDATE.
- La campagne CI complète sur le commit cb9a4d5 a réussi : tests métier Node 20 et 22, vérification syntaxique et 8 tests navigateur Chromium. Ces tests navigateur utilisent un client Supabase simulé ; ils ne remplacent pas la recette avec les vrais comptes et les données RLS.


### Dernière correction des gardes de réservation — 2 décembre 2026

- Une seconde redondance a été supprimée en TEST : le trigger de date privé et le trigger générique de date sur booking_requests répétaient le contrôle déjà fait par booking_requests_date_availability_guard.
- La fonction de garde canonique utilise maintenant public.is_private_lesson_date_allowed(date) comme source unique pour dimanches, vacances Zone B et jours fériés, puis contrôle les indisponibilités du coach en heure Europe/Paris.
- Tests transactionnels TEST réussis : 29 mars 2027 bloqué ; 5 avril 2027 autorisé ; 8 mai 2027 autorisé pour les cours particuliers ; un cours chevauchant une absence du coach est refusé.
- Après suppression du doublon demi-heure, test transactionnel réussi : 10 h 15 refusé et 10 h 30 accepté par la garde restante.
- Le journal Supabase TEST contient maintenant 135 migrations contre 108 en production. Ce décompte inclut les versions générées par l'application manuelle des migrations dans TEST ; les fichiers SQL et le journal doivent être réconciliés avant tout futur db push ou déploiement de schéma.


### Résultat final de la campagne QA — commit 6580851, 2 décembre 2026

- Workflow GitHub Actions `Coach In QA campaign` : SUCCESS.
- Tests Node : 187 réussis sur Node 20 et 187 réussis sur Node 22 ; zéro échec.
- Syntaxe JavaScript : réussie.
- Playwright Chromium : 8 tests réussis, zéro échec.
- Vercel Preview : déploiement READY ; vérification authentifiée HTTP 200 sur la page, `src/app.js` et `/api/config`. La configuration cible le projet Supabase TEST `whyylgiscrpqoahdzdkv`.
- La protection Vercel Authentication reste active. L'essai curl anonyme a été retiré du workflow après avoir confirmé que le refus provenait de la protection, et non de l'application.
- Le compte joueur de recette conserve ses deux relations coach (Axel et Margaux). Les 123 lignes Coach A sans série sont des stages ponctuels de vacances et restent volontairement hors des séries hebdomadaires.
- Les tests E2E restent simulés côté Supabase ; la validation RLS/notifications sur les comptes réels n'est pas revendiquée.
- La PR #65 reste ouverte et non fusionnée. La convergence des neuf colonnes, des cinq différences de nullabilité/défaut, des fonctions et des triggers PRODUCTION reste à préparer/valider avant toute promotion.


### Mise à jour finale — commit `8ee36209`, 2 décembre 2026 à 16 h

- GitHub Actions `Coach In QA campaign` : SUCCESS sur le commit `8ee36209aa18ff568ed1a878ad430ee161c4dc25`.
- Tests métier : 187/187 réussis sous Node 20 et 187/187 sous Node 22.
- Playwright Chromium : 8/8 réussis. Parcours couverts : inscription joueur, invitation coach, identifiants invalides, échec fermé si configuration absente, navigation coach/joueur, absence des outils privés côté joueur, appel RPC de réservation et blocage d'une durée invalide.
- Workflows `Coach In automated tests` et `Coach In tests` : SUCCESS.
- Vercel Preview du même commit : READY, déploiement `dpl_9qBhQVVJAAYdg324bDNjpWfTYEFa`. URL : `https://coach-in-test-2-bh0oliwny-coaching-axel1.vercel.app`.
- La PR #65 reste ouverte, non fusionnée et ciblée sur `main`. Les tests E2E utilisent Supabase simulé ; ils ne prouvent pas encore le parcours complet avec les comptes réels.
- Décision de sécurité : aucune promotion Production. Les 9 colonnes multi-terrains absentes en production, les 5 différences de nullabilité/défaut et les divergences de fonctions/triggers doivent être réconciliées explicitement avant la mise en ligne. L'absence de migration automatique n'est pas assimilée à une simple tâche administrative.


### Correctif RLS d'invitation appliqué aux deux environnements — 2 décembre 2026

- Une différence fonctionnelle a été confirmée : la politique `profiles_select_invitation_participant` existait en TEST mais manquait en PRODUCTION.
- La politique ajoutée est limitée à un compte coach authentifié qui est le destinataire d'une invitation encore `pending`. Elle autorise uniquement la lecture du profil du joueur invité et du coach initiateur de cette invitation.
- La même définition est maintenant présente en TEST et en PRODUCTION. Migration additive appliquée : `allow_invited_coach_to_read_invitation_profiles`.
- Test RLS transactionnel en TEST et en PRODUCTION : avec une invitation fictive temporaire, le coach destinataire peut lire les deux profils nécessaires ; la transaction est annulée ensuite, aucune invitation de recette n'est conservée.
- Aucun droit d'écriture ou accès aux évaluations, notes privées ou séances n'a été ajouté.
- Le reste des différences de fonctions et de triggers n'a pas été synchronisé automatiquement : certaines protections production (association après acceptation, garde de rôle) n'ont pas d'équivalent strictement identique en TEST. Leur remplacement nécessite une comparaison fonctionnelle dédiée.


### Vérification croisée des plannings et de la confidentialité — 2 décembre 2026

- Les disponibilités hebdomadaires d'Axel et Margaux sont identiques en TEST et en PRODUCTION : 7 lignes actives par coach, mêmes jours, horaires et affectations de terrain.
- Le planning Margaux en base correspond bien aux horaires enregistrés : lundi 18 h–21 h ; mardi 12 h 15–13 h 45 et 17 h 30–20 h 30 ; mercredi 9 h 30–19 h 30 ; jeudi 18 h–19 h 30 ; vendredi 8 h–22 h ; samedi 9 h 30–13 h 30.
- Les horaires Axel en base sont également identiques entre environnements. Aucune disponibilité manquante n'a été inventée ni ajoutée.
- La table `coach_session_notes` porte la même politique RLS dans les deux environnements : un coach ne lit et ne modifie que ses notes liées à ses propres séances et à ses joueurs associés.
- Test transactionnel en TEST et en PRODUCTION, avec une séance et une note privées temporaires puis rollback : Axel lit sa note ; Margaux ne la lit pas ; le joueur ne la lit pas.
- La colonne `evaluations.coach_private_notes` n'est pas accordée en SELECT au rôle `authenticated` dans les deux environnements ; le commentaire visible joueur reste distinct. Aucune exposition de note privée n'a été constatée par les privilèges SQL contrôlés.
- Une troisième fiche coach vide en PRODUCTION ne possède aucune disponibilité hebdomadaire. Elle n'a pas été associée arbitrairement à Axel ou Margaux.



### Mise à jour finale — convergence du schéma et protection des indisponibilités

- La divergence des colonnes TEST/PRODUCTION est résolue : 447 colonnes publiques de chaque côté, aucune différence de type, nullabilité ou valeur par défaut.
- Les huit séries annuelles Margaux et les 249 occurrences (247 planifiées, 2 annulées) sont maintenant présentes en PRODUCTION et identiques à TEST. Le mardi soir est séparé en 17 h 30–19 h et 19 h–20 h 30, avec co-coaching partagé de trois terrains sur la seconde plage.
- Les 12 fonctions de capacité partagée et les triggers de capacité sont alignés. Le trigger PRODUCTION d'association après acceptation d'une réservation est conservé.
- Le joueur lié aux deux coachs voit 935 occupations partagées et aucune série ni séance collective brute. Axel et Margaux ne voient que leurs propres séries et collectifs.
- Une fuite potentielle sur la RPC d'indisponibilités des coachs a été corrigée : elle ne retourne désormais que les indisponibilités des coachs liés au joueur. Test transactionnel avec deux coachs liés et un troisième non lié : 2 visibles, 0 non lié.
- Le contrôle de capacité du mardi 19 h renvoie 3 terrains occupés et 1 disponible ; les créneaux avec nombre de terrains inconnu restent fermés par sécurité.
- Les migrations de convergence ont été testées en transaction puis appliquées à PRODUCTION ; aucun changement des disponibilités hebdomadaires ni des liens joueur-coach n'a été effectué.
- Il reste à activer la protection des mots de passe compromis dans Supabase Dashboard. Les contrôles mobiles Safari et la campagne CI/Preview sur le tout dernier commit restent à achever avant la promotion frontend.


## État final après convergence PRODUCTION — 2 décembre 2026

Cette section remplace les anciennes mentions indiquant que les migrations de capacité n'étaient pas encore appliquées en PRODUCTION.

- Schéma public : 447 colonnes en TEST et PRODUCTION, aucune différence de type, nullabilité ou valeur par défaut.
- Planning Margaux : 8 séries annuelles, 249 occurrences (247 planifiées, 2 annulées), avec les deux blocs du mardi soir et le plateau partagé de 19 h correctement liés à Axel.
- Capacité : à 19 h, 3 terrains occupés et 1 disponible ; à 17 h 30, capacité inconnue et réservation bloquée par sécurité.
- RLS : 72 politiques publiques dans chaque environnement. La suppression des trois politiques joueur redondantes en TEST ne change pas l'accès du joueur à son profil et à ses bilans.
- Edge Functions : analyze-tennis-video v7 en PRODUCTION avec le même code que TEST v14 ; send-web-push utilise le même code en TEST et PRODUCTION.
- GitHub Actions sur le dernier commit vérifié : Node 20, Node 22 et Chromium 8/8 réussis. Vercel Preview READY et reliée à TEST.
- Le check Cloudflare Workers Builds est externe et non utilisé ; le seul hébergement retenu reste Vercel.
- La PR #65 est prête pour la promotion frontend, mais n'est pas encore fusionnée. Le déploiement PRODUCTION actuel continue donc de servir l'ancien frontend.
- Restent hors certification automatique : activer la protection Auth contre les mots de passe compromis dans le Dashboard Supabase et effectuer une recette réelle caméra/vidéo sur iPhone Safari.


### Audit complémentaire vidéo, stockage et privilèges — 2 décembre 2026

- Une incohérence fonctionnelle a été corrigée dans `coach_video_analyses_stroke_type_check` : le formulaire proposait `serve`, `slice` et `smash`, mais la base ne permettait que `service`, `forehand`, `backhand`, `volley`, `return`, `footwork` et `general`. Le contrôle accepte maintenant les dix valeurs, en conservant `service` pour les anciennes lignes. Test d'insertion transactionnel des dix valeurs réussi en TEST et PRODUCTION.
- Une seconde incohérence bloquait le partage vidéo en PRODUCTION : `authenticated` avait INSERT mais pas UPDATE sur `coach_video_analyses`, alors que l'application met à jour le partage et le statut. Le droit UPDATE est accordé ; la RLS continue de limiter les mises à jour au coach propriétaire et lié.
- Le test vidéo transactionnel réussit maintenant : Axel crée une analyse, ajoute l'objet Storage, partage l'analyse ; Margaux ne peut pas lire l'analyse d'Axel ; le joueur voit l'analyse via `player_video_analyses` et le fichier Storage, mais pas la table brute `coach_video_analyses`. Rollback effectué. Même test réussi sur TEST et PRODUCTION.
- Le bucket privé `player-card-photos` manquait en TEST alors qu'il existait en PRODUCTION. Il est maintenant créé en TEST avec les mêmes limites et politiques que PRODUCTION. Test transactionnel : le coach lié peut déposer, le joueur propriétaire peut lire, un coach non lié ne peut pas déposer ni lire.
- Les politiques Storage des vidéos sont maintenant identiques entre TEST et PRODUCTION. Les 44 tables/vues publiques ont les mêmes privilèges `authenticated` dans les deux environnements.
- Les privilèges PRODUCTION ont été corrigés : UPDATE sur `profiles` est accordé pour permettre au coach de modifier la fiche d'un joueur lié, conformément à la politique RLS ; INSERT/UPDATE/DELETE directs sur `coach_players` sont retirés car les liens sont gérés par RPC/Edge Function ; UPDATE sur `coach_session_favorites` est retiré car aucune politique UPDATE n'existe. Test : Axel peut mettre à jour le profil du joueur lié, mais pas le profil de Margaux.
- Le code de l'Edge Function `analyze-tennis-video` est identique dans le dépôt, TEST v14 et PRODUCTION v7. Il ne contient pas d'appel à une API d'IA externe ; l'analyse de pose est locale au navigateur via MediaPipe. Les ressources du modèle sont téléchargées depuis des CDN, mais les images/vidéos ne sont pas envoyées à ces services.
- Les tests WebKit au format iPhone passent. Ils restent une émulation WebKit mobile et ne remplacent pas une validation physique sur iPhone Safari avec caméra réelle.


### Dernière correction des conflits de réservation — PRODUCTION

- La migration `20261202162604_reconcile_private_booking_conflict_guards.sql` est appliquée en PRODUCTION après dry-run transactionnel. TEST avait appliqué la même logique sous `20261202162154`.
- Les séances d'entraînement annulées ne bloquent plus les demandes ; les séances actives d'un autre coach bloquent toujours une réservation simultanée pour le même joueur.
- Test PRODUCTION : séance Margaux annulée à 10 h 30 → demande Axel autorisée ; séance Margaux prévue à 12 h → demande Axel refusée pour le même joueur. Rollback complet.
- La garde de date PRODUCTION utilise maintenant le helper commun Zone B/jours fériés.


### Audit final des politiques et triggers

- Les 72 politiques RLS du schéma public sont identiques entre TEST et PRODUCTION.
- Les 39 tables publiques ont les mêmes réglages RLS ; aucune table n'a perdu RLS.
- Les privilèges `authenticated` des 44 tables/vues publiques sont identiques entre les deux environnements.
- Les politiques Storage sont identiques après alignement du bucket photo.
- Les triggers publics sont identiques, sauf le trigger PRODUCTION d'association du joueur après acceptation d'une réservation, conservé volontairement. Le trigger de protection du rôle a un nom et une fonction différents entre environnements, mais les deux bloquent les changements de rôle des utilisateurs authentifiés ; PRODUCTION autorise les opérations contrôlées par service_role.
- Les 16 différences de fonctions restantes après normalisation des espaces ont été examinées sur les fonctions sensibles : les différences restantes sont des wrappers par défaut, des search_path plus stricts en PRODUCTION, des notifications plus complètes/dédoublonnées ou des fonctions propres à un environnement. Aucune synchronisation massive n'a été effectuée.
- Les quatre tables internes sans politique RLS directe restent inaccessibles à `anon` et `authenticated` par ACL ; accès réservé à `postgres` et `service_role`.
