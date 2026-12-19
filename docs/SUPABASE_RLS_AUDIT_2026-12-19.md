# Coach In — audit de sécurité Supabase (19 décembre 2026)

## Périmètre et méthode

Audit en lecture seule des deux projets Supabase accessibles :
- `Coach In test` — `whyylgiscrpqoahdzdkv`
- `axelbohrer21-cell's Project` — `hniguulywwoakfqfxgrh`

Aucune donnée, policy, fonction, migration ou configuration n'a été modifiée. Les projets sont tous deux actifs et les contrôles de sécurité Supabase ont terminé leur exécution.

Le projet Supabase réellement utilisé par la production Vercel n'a pas été identifié de façon probante pendant cet audit. Les résultats identiques sur les deux projets ne suffisent pas à établir lequel est la base de production.

## Résultats confirmés sur les deux projets

- 42 tables du schéma `public` recensées ; RLS activée sur les 42.
- Aucune table `public` recensée sans RLS.
- 5 tables ont RLS activée mais aucune policy :
  - `coach_referral_invites`
  - `coach_referral_links`
  - `coach_referrals`
  - `push_delivery_log`
  - `push_delivery_receipts`
- Les rôles `anon` et `authenticated` n'ont pas de privilèges SELECT/INSERT directs sur ces cinq tables. En l'état observé, elles sont donc fermées aux accès directs de ces rôles (fail-closed), et non exposées par une policy permissive.
- Les vues publiques recensées (`coach_player_invitation_inbox`, `player_evaluation_criteria`, `player_evaluations`, `player_sessions`, `player_video_analyses`) ont toutes l'option `security_invoker=true`. Aucune n'accorde SELECT au rôle `anon`.
- Les policies examinées sur `coach_players`, `training_sessions`, `evaluations`, `coach_weekly_availability`, `booking_requests` et `profiles` utilisent des conditions liées à `auth.uid()`, aux rôles et/ou aux relations coach-joueur. Les suivis de séances et évaluations de coach sont filtrés par `created_by = auth.uid()` et par lien coach-joueur.
- La fonction `public.update_coach_profile(text,text,text)` est signalée par l'advisor car elle est `SECURITY DEFINER` et exécutable par `authenticated`. Son corps vérifié refuse les appels non authentifiés, valide les champs et met à jour uniquement le profil coach dont l'identifiant est `auth.uid()`. L'alerte est donc à traiter comme une exception à examiner et à couvrir par test, pas comme une vulnérabilité confirmée.
- La protection Supabase contre les mots de passe compromis est désactivée sur les deux projets.

## Risques et limites

1. **Isolation coach A / coach B non prouvée par un test de bout en bout.** Les expressions RLS consultées sont cohérentes avec une isolation par propriétaire et relation coach-joueur, mais aucune session réelle de deux coachs distincts n'a été utilisée pour tenter un accès croisé.
2. **Isolation des joueurs non prouvée par un test de bout en bout.** Les policies examinées paraissent limiter les données au joueur concerné et aux coachs liés ; les scénarios adversariaux doivent être testés avec deux joueurs et deux coachs de test.
3. **Tables sans policy.** Leur absence de policy semble volontairement restrictive au vu des privilèges directs absents. Il faut confirmer que les flux de parrainage et de notifications utilisent uniquement les RPC/triggers prévus avant d'ajouter des policies. Ne pas ouvrir ces tables par défaut.
4. **RPC SECURITY DEFINER.** Les fonctions dans le schéma privé et les fonctions d'API doivent être testées pour vérifier l'identité, les relations coach-joueur, les paramètres manipulés et l'absence de fuite de données. Ne pas retirer globalement SECURITY DEFINER : certaines fonctions de trigger ou d'accès contrôlé en dépendent.
5. **Protection des mots de passe compromis.** Paramètre Auth à activer après validation de l'impact sur les connexions et le parcours de changement de mot de passe.

## Plan de tests RLS à automatiser

À exécuter dans une base locale ou un environnement de test isolé avec des comptes et données synthétiques, jamais avec les données réelles de production :

- Coach A peut lire et modifier uniquement ses propres suivis/évaluations et ceux des joueurs qui lui sont liés.
- Coach B ne peut ni lire ni modifier les suivis/évaluations privés créés par Coach A, et inversement.
- Un joueur ne peut lire que ses propres séances et évaluations rendues visibles.
- Un joueur ne peut pas lire les données d'un autre joueur ni modifier ses évaluations.
- Un coach non lié ne peut pas accéder au profil détaillé, aux séances, aux évaluations, aux messages ou aux demandes privées d'un joueur.
- Un coach ne peut pas modifier le propriétaire `created_by` d'une évaluation ou d'une séance, ni transférer une ligne vers un joueur non lié.
- Les demandes de réservation restent visibles par leur coach destinataire et leur joueur demandeur uniquement.
- Les vues publiques respectent la RLS des tables sous-jacentes.
- Les RPC `SECURITY DEFINER` refusent un identifiant de joueur, coach, réservation, message ou évaluation qui n'appartient pas à l'appelant ou à une relation autorisée.
- Les tables de parrainage et de livraison push restent inaccessibles directement aux rôles `anon` et `authenticated`.

## Prochaine étape technique

Créer un jeu de tests pgTAP/SQL ou un environnement de test isolé avec deux coachs, deux joueurs et des relations croisées contrôlées. Exécuter les tests sous les rôles `anon` et `authenticated` avec des JWT synthétiques, puis intégrer le résultat dans GitHub Actions. Aucun correctif de policy ne doit être appliqué avant que les tests démontrent précisément le défaut et que l'environnement de test soit confirmé.

## Statut

- Audit catalogue RLS / vues / privilèges / fonctions : effectué en lecture seule.
- Tests d'isolation réels avec des sessions distinctes : non exécutés.
- Correctifs SQL : aucun.
- Déploiement ou modification de base : aucun.
