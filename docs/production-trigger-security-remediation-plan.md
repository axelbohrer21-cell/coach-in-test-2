# Plan de sécurisation des fonctions trigger — Production

Date de l'audit : 17 décembre 2026  
Projet : Coach In — Supabase Production

## État après application — 17 décembre 2026

Les deux migrations ont maintenant été exécutées en Production et en Test. La vérification SQL confirme, pour les cinq fonctions, `anon_execute=false`, `authenticated_execute=false` et `attached_trigger_count=1`.

| Environnement | Entrées ledger | Version 1 | Version 2 |
|---|---:|---|---|
| Production | 186 | `20261217173030` | `20261217173034` |
| Test | 216 | `20261217163030` | `20261217171403` |

**Écart de versionnement à régulariser :** l'outil `apply_migration` a généré en Production les versions `20261217173030` et `20261217173034`, tandis que les fichiers du dépôt et le ledger Test utilisent `20261217163030` et `20261217171403`. Les noms des migrations Production sont corrects fonctionnellement, mais les versions ne correspondent pas aux préfixes des fichiers Git.

Les définitions SQL et les effets sont appliqués dans les deux environnements. Il ne faut surtout pas rejouer le SQL pour corriger cet écart de métadonnées.

Fonctions concernées :

- `private.assert_private_booking_date_available()`
- `private.notify_player_video_analysis_shared()`
- `private.sync_player_to_core_coaches()`
- `private.validate_coach_b_group_schedule()`
- `private.validate_coach_b_group_session_schedule()`

Dans les deux environnements, les cinq triggers correspondants sont toujours attachés. En Test, après correction, les cinq fonctions renvoient `anon_exec=false`, `auth_exec=false` et `trigger_attached=true`.

## Migrations prêtes

Les deux migrations déjà présentes dans la PR #212 sont :
- `20261217163030_revoke_public_execute_from_trigger_functions.sql`
- `20261217171403_revoke_remaining_trigger_only_function_execute.sql`

Leur SQL est limité aux droits EXECUTE des cinq fonctions listées. Elles ne changent aucune définition de fonction, table, relation, réservation, séance, évaluation ou donnée utilisateur.

## Procédure de régularisation du ledger Production — en attente du CLI

1. Avec Supabase CLI authentifié, lier le projet Production : `supabase link --project-ref hniguulywwoakfqfxgrh`.
2. Vérifier les quatre versions concernées avec `supabase migration list`.
3. Retirer les deux identifiants générés en Production (métadonnées uniquement) : `supabase migration repair 20261217173030 --status reverted`, puis `supabase migration repair 20261217173034 --status reverted`.
4. Enregistrer les versions canoniques des fichiers (métadonnées uniquement) : `supabase migration repair 20261217163030 --status applied`, puis `supabase migration repair 20261217171403 --status applied`.
5. Ne pas exécuter `db push`, `db reset` ni rejouer le SQL. Les droits sont déjà corrigés.
6. Vérifier immédiatement les droits :
   ```sql
   select p.proname,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_exec,
          exists (
            select 1 from pg_trigger t
            where t.tgfoid = p.oid and not t.tgisinternal
          ) as trigger_attached
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private'
     and p.proname in (
       'assert_private_booking_date_available',
       'notify_player_video_analysis_shared',
       'sync_player_to_core_coaches',
       'validate_coach_b_group_schedule',
       'validate_coach_b_group_session_schedule'
     )
   order by p.proname;
   ```
4. Résultat attendu : cinq lignes avec `anon_exec=false`, `authenticated_exec=false`, `trigger_attached=true`.
7. Relancer `supabase migration list`, les contrôles Supabase security et les tests de flux de réservation / planning.

## Retour arrière

Ne pas rétablir EXECUTE à `PUBLIC`, `anon` ou `authenticated`. Si une anomalie exceptionnelle empêche les triggers de fonctionner, arrêter le déploiement et diagnostiquer le problème. Le retrait des droits d'appel direct n'empêche pas PostgreSQL d'exécuter un trigger déjà attaché. Toute réattribution ciblée à un rôle propriétaire doit faire l'objet d'une analyse spécifique.

## État de l'exécution

- Les deux changements de droits ont été exécutés en Production et en Test.
- Les cinq fonctions ont été vérifiées : aucun EXECUTE direct pour `anon` ou `authenticated`, et chaque trigger reste attaché.
- La régularisation des quatre identifiants de ledger Production reste en attente : l'interface MCP disponible ne fournit pas la commande Supabase CLI `migration repair`. Aucune écriture manuelle dans `supabase_migrations.schema_migrations` n'a été effectuée.
- La PR #212 reste ouverte et non fusionnée ; la fusion Git est une opération distincte.

## Contrôles complémentaires des fonctions et politiques

- Toutes les fonctions `SECURITY DEFINER` examinées en Production et Test ont un `search_path` explicitement fixé dans `proconfig`. Aucune fonction SECURITY DEFINER sans ce réglage n'a été trouvée.
- Les politiques RLS comparées sont identiques entre Production et Test.
- Les politiques de `coach_players`, `training_sessions`, `coach_player_messages`, `profiles` et `booking_requests` utilisent `auth.uid()`, le rôle et la relation coach-joueur. Les accès aux messages et aux séances contrôlent la relation du coach connecté au joueur concerné.
- Les cinq tables signalées par le lint RLS sans politique (`coach_referral_invites`, `coach_referral_links`, `coach_referrals`, `push_delivery_log`, `push_delivery_receipts`) ont RLS activé et aucun droit direct SELECT/INSERT pour `anon` ou `authenticated` dans les deux environnements. Elles restent donc fermées aux rôles clients ; aucune politique permissive ne doit être ajoutée pour faire disparaître artificiellement l'alerte.
- `private.resolve_coach_referral_link(uuid)` reste la seule fonction SECURITY DEFINER identifiée comme accessible à `anon` pour la résolution d'un lien de parrainage. Sa définition fixe `search_path` à vide et ne retourne le jeton que si le lien pointe vers une invitation non utilisée et non expirée d'un coach non archivé. Ce comportement est conservé.
- Les alertes « unused index » (20 en Production, 26 en Test) ne sont pas une preuve suffisante qu'un index est inutile : les compteurs d'utilisation peuvent être réinitialisés et les index peuvent servir lors de charges peu fréquentes. Aucun index n'a été supprimé.
- Le lint signale aussi « Leaked Password Protection Disabled » dans les deux environnements. Le paramètre Auth n'a pas été modifié.

## Vues et exposition Data API

Les cinq vues publiques examinées (`coach_player_invitation_inbox`, `player_evaluation_criteria`, `player_evaluations`, `player_sessions`, `player_video_analyses`) ont toutes l'option `security_invoker=true` dans les deux environnements. Quatre ont également `security_barrier=true`. Aucune n'est accessible à `anon`; toutes sont accessibles à `authenticated` et leurs contrôles s'appuient donc sur les politiques RLS des tables sous-jacentes. Aucun changement de vue n'est nécessaire.
