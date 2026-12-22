# Réconciliation des migrations Coach In — 17 décembre 2026

## Périmètre et méthode

Audit en lecture seule des historiques Supabase et de l'arbre Git de la branche `chore/migration-cleanup-2026-12-17`. La branche contient 168 fichiers dans `supabase/migrations/`. Les historiques lus sont ceux de Production (`hniguulywwoakfqfxgrh`) et Test (`whyylgiscrpqoahdzdkv`).

La matrice CSV associée fournit, pour chaque fichier, son Git blob SHA, son numéro de version, la correspondance de version exacte dans chaque ledger et les correspondances par nom.

**Limite importante :** l'API Supabase utilisée pour lire `schema_migrations` ne renvoie pas de checksum du SQL enregistré. Un Git blob SHA ne peut donc pas être comparé à un checksum SQL historique absent. Les égalités de contenu des fichiers sont vérifiées côté Git ; les égalités d'effets sont contrôlées dans le schéma réel.

## Résultats de l'inventaire

| Élément | Production | Test |
|---|---:|---:|
| Entrées du ledger après sécurisation | 186 | 216* |
| Tables de base (public/private) | 42 | 42 |
| Colonnes | 482 | 482 |
| Contraintes PostgreSQL | 202 | 202 |
| Index | 123 | 123 |
| Politiques RLS | 80 | 80 |
| Triggers utilisateur (hors triggers internes) | 37 | 37 |
| Fonctions | 98 | 98 |
| Vues | 5 | 5 |

*Le ledger Test comptait 215 entrées lors de la génération du CSV. Il en compte maintenant 216 après l'application des deux migrations de sécurité de la PR #212. Le ledger Production comptait 184 entrées avant cette sécurisation et en compte maintenant 186. Les correspondances des 168 fichiers analysés dans cette PR de nettoyage ne changent pas.

Sur les 168 fichiers actifs :
- 80 versions exactes sont enregistrées dans les deux environnements ;
- 25 versions exactes sont enregistrées uniquement en Production ;
- 43 versions exactes sont enregistrées uniquement en Test ;
- 20 versions exactes ne sont enregistrées dans aucun des deux ledgers.
- 112 fichiers ont une correspondance de nom ou d'alias dans les deux historiques.
- Le dossier contient 167 migrations timestampées et un script historique sans timestamp (`018_combined_coach_admin_account.sql`), dont les alias de ledger sont réconciliés séparément. Un seul fichier timestampé n'a ni correspondance exacte de version ni correspondance de nom : `20261213173000_player_shared_schedule_labels.sql`.

Ces écarts décrivent la divergence des historiques, pas nécessairement une divergence du schéma.

## Éléments identifiés et décisions

### Doublon de contenu exact

Les deux fichiers suivants ont le même Git blob SHA `c1108185cf3ddace0f91dab0998d7390c1e7d4d0` :
- `20261127234100_fix_shared_capacity_interval_boundaries.sql`
- `20261127235500_fix_shared_capacity_interval_boundaries_final.sql`

Les deux versions sont présentes dans le ledger Test. Elles restent donc dans le flux actif : ne pas les supprimer sur la seule base du doublon de contenu.

### Migrations partageant des instructions SQL

Les audits antérieurs des statement hashes ont identifié des répétitions dans les historiques Production et Test, notamment :
- `use_real_paris_booking_lead_time` / `align_private_booking_rules_final` ;
- dans Test, `planning_agent_profile_role_rls_fix` / `planning_agent_align_zone_b_holidays` ;
- les deux migrations de capacité partagée ci-dessus.

Une égalité de statement hash ne justifie pas la suppression d'une version déjà enregistrée dans un ledger.

### Exception du 8 mai

Conserver les deux migrations :
- `20261210084712_restore_recurring_may_8_private_booking_exception.sql`
- `20261210190100_restore_recurring_may_8_private_booking_exception.sql`

La migration intermédiaire `20261210190000_harden_profiles_restore_dual_coach_conversations_and_reconcile_booking_rules.sql` retire l'exception du 8 mai ; la seconde migration la rétablit. Les deux fichiers sont nécessaires à une reconstruction fidèle de la séquence.

### Labels de planning partagé

`20261213173000_player_shared_schedule_labels.sql` :
- aucune entrée correspondante dans les deux ledgers lors de l'audit ;
- les fonctions privée et publique attendues existent déjà dans les deux bases ;
- leurs définitions contrôlées correspondent à celles attendues.

Décision : ne pas rejouer le SQL. Une réparation de métadonnées de migration peut être envisagée séparément, après vérification de la séquence et validation du versionnement.

### Identifiants stables de Coach B

`20261217110341_use_stable_coach_profile_ids_for_schedule_guards.sql` est enregistré en Production mais pas en Test. Les définitions de trois fonctions de garde diffèrent entre les environnements parce que les identifiants de profil de Margaux sont propres à chaque environnement.

Décision : ne pas copier ni rejouer le fichier tel quel en Test. Toute adaptation doit conserver l'identifiant local approprié.

## Schéma réel : comparaison

Les signatures agrégées des politiques RLS, triggers, index et contraintes sont identiques entre Production et Test. Les comptes d'objets contrôlés sont également identiques. Les comptes sont calculés directement depuis `pg_constraint` et les triggers non internes de `pg_trigger` (et non depuis les vues information_schema qui peuvent compter différemment).

Les fonctions présentent trois différences connues :
- `private.validate_coach_b_group_schedule()`
- `private.validate_coach_b_group_session_schedule()`
- `public.guard_coach_in_schedule_dates()`

Elles correspondent aux protections de planning de Coach B et aux identifiants de profil propres à chaque base.

La vue `public.player_sessions` a les mêmes colonnes et types, mais l'ordre de `status` diffère : Production place `status` en position 12, Test en position 15. Il s'agit d'une différence d'ordre de projection, pas d'une colonne ou d'un type manquant.

## Archivage déjà préparé

La PR #213 archive quatre migrations non enregistrées et documente les raisons dans `docs/migration-archive/README.md`. Elles restent conservées dans le dépôt et ne sont pas exécutables automatiquement.

## État des modifications

- Aucun reset, push global, replay SQL ou modification de données n'a été exécuté dans le cadre de cet audit de nettoyage.
- La PR #213 n'a pas modifié les bases. Séparément, la PR #212 a appliqué les deux corrections de droits des fonctions trigger-only en Production et en Test.
- Le CSV et ce rapport sont des documents de travail dans la branche de PR #213.
- La réconciliation des ledgers, notamment pour `20261213173000`, reste distincte de l'archivage des fichiers et ne doit pas être faite par replay SQL.

## Réparation du ledger pour les labels de planning

La documentation Supabase actuelle précise que `supabase migration repair <version> --status applied` ajoute uniquement une entrée au registre distant ; cette commande ne rejoue pas le SQL de la migration. Pour le fichier `20261213173000_player_shared_schedule_labels.sql`, la procédure sûre est donc :

1. vérifier une dernière fois que les fonctions privées/publiques et leurs ACL sont présentes dans l'environnement ciblé ;
2. vérifier que la version `20261213173000` est absente de son ledger ;
3. lier le CLI à un seul projet à la fois ;
4. exécuter `supabase migration repair 20261213173000 --status applied` pour ce projet ;
5. relire `supabase migration list` et le ledger pour confirmer une seule entrée.

La procédure doit être exécutée séparément pour Test et Production. Elle n'a pas été exécutée dans cet audit : l'interface disponible ici permet de lire les historiques et d'appliquer du SQL, mais ne fournit pas la commande CLI de réparation. Une écriture manuelle directe dans la table interne du ledger n'est pas utilisée en remplacement.

## Script historique d'administration — fichier sans timestamp

Le répertoire contient aussi `supabase/migrations/018_combined_coach_admin_account.sql`, qui n'a pas le préfixe timestamp de 14 chiffres des migrations récentes. Il ne faut toutefois pas le traiter comme un fichier orphelin :

- Production l'a enregistré sous la version `20261115235517`, nom `018_combined_coach_admin_account`.
- Test l'a enregistré sous la version `20261119074216`, nom `combined_coach_admin_account` (alias sans le préfixe `018_`).
- Les deux entrées contiennent une seule instruction de migration. Après retrait du commentaire initial et des espaces de fin, les deux textes SQL enregistrés ont la même empreinte MD5 normalisée : `182747b13be459b065292c3b37720ab6`. Le SQL Test correspond au fichier ; le SQL Production ne diffère que par le commentaire initial.
- La colonne `profiles.is_admin` et la fonction `public.is_admin()` existent dans les deux bases. La fonction actuelle a ensuite été durcie avec un `search_path` vide et des droits plus restrictifs.
- Le fichier contient un `UPDATE` ciblant le compte administrateur principal. La ligne utilisateur n'a pas été lue ni modifiée pendant cet audit.

Décision : conserver ce script et son historique. Ne pas le rejouer, ne pas le supprimer, et ne pas le renommer en migration timestampée sans une stratégie spécifique. La matrice le marque désormais comme alias historique dans les deux environnements.

## Détail des signatures de schéma comparées

Les signatures agrégées recalculées pendant la finalisation donnent :

| Famille | Production | Test | Résultat |
|---|---|---|---|
| Politiques RLS | 80 / `d8b397452d302b77db46d0d6c5a8ee63` | 80 / même signature | Identiques |
| Triggers non internes | 37 / `42319b6e6f2d05faf3100a153ef23c77` | 37 / même signature | Identiques |
| Contraintes | 202 / `e90aa4a0c1b90aed1b277eb4c368efd2` | 202 / même signature | Identiques |
| Index | 123 / `74468e4d3ce52314b5adfa2156f07d9f` | 123 / même signature | Identiques |
| Fonctions | 98 / `aaa12fadd05b6cd01e1261feb9a45196` | 98 / `86f22070186a03063271484dc205d3b0` | Trois définitions différentes |

Les trois fonctions différentes sont les gardes du planning de Coach B et de dates de planning :
- `private.validate_coach_b_group_schedule()`
- `private.validate_coach_b_group_session_schedule()`
- `public.guard_coach_in_schedule_dates()`

Elles conservent les identifiants locaux propres à chaque environnement. Aucune synchronisation de ces définitions n'est recommandée.

La vue `public.player_sessions` est la seule définition de vue dont l'empreinte diffère ; ses colonnes et types sont les mêmes, seul l'ordre de `status` change. Les cinq vues ont `security_invoker=true`, et aucune n'est accessible à `anon`.

**Lecture des compteurs de migrations :** les 20 fichiers « sans version exacte dans les deux ledgers » incluent le script historique sans timestamp `018_combined_coach_admin_account.sql`. Pour les 167 fichiers timestampés, 19 n'ont pas de version exacte dans l'un ou l'autre ledger ; leurs correspondances par nom/alias sont détaillées dans le CSV.


## Addendum après sécurisation Production — 17 décembre 2026

Les deux migrations de sécurité de la PR #212 sont désormais appliquées et vérifiées dans les deux environnements :

| Environnement | Entrées ledger | Première migration | Seconde migration |
|---|---:|---|---|
| Production | 186 | `20261217173030` | `20261217173034` |
| Test | 216 | `20261217163030` | `20261217171403` |

Les cinq fonctions trigger-only renvoient `anon_execute=false` et `authenticated_execute=false`, et chacune conserve un trigger attaché.

L'outil d'application MCP a créé des versions Production différentes des préfixes des fichiers Git. La correction SQL n'est pas à rejouer. Il reste à régulariser les métadonnées Production avec Supabase CLI : marquer `20261217173030` et `20261217173034` reverted, puis `20261217163030` et `20261217171403` applied, en vérifiant le ledger après chaque opération. Cette action CLI n'a pas pu être lancée dans cette session ; aucune modification manuelle de la table interne du ledger n'a été faite.

Le point antérieur `20261213173000_player_shared_schedule_labels.sql` reste également à réparer en métadonnées seulement, séparément sur Production et Test, après contrôle de ses effets déjà présents. Ne pas rejouer son SQL.

Les PR #212 et #213 restent ouvertes et non fusionnées. Leur fusion Git n'est pas incluse dans cette régularisation des bases.
