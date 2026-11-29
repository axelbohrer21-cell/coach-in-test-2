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
