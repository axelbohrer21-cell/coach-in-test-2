# Coach In — tests Supabase / pgTAP

## Objectif

Ce dossier commence une suite pgTAP reproductible pour vérifier les invariants de sécurité du schéma Coach In. Le premier fichier est volontairement limité aux contrats de catalogue : activation RLS, vues en `security_invoker`, privilèges directs et présence des policies attendues.

Il ne remplace pas les tests comportementaux déjà exécutés en préproduction (isolation Coach A / Coach B / joueur, réservations, messagerie et Storage). Les tests comportementaux avec identités synthétiques doivent être ajoutés ensuite dans une base locale isolée, sans toucher à la préproduction ou à la production.

## Prérequis

- PostgreSQL local ou base de test jetable, jamais une URL de production.
- Schéma Coach In construit à partir des migrations du dépôt.
- Extension pgTAP installée dans le schéma `extensions`.
- Rôles Supabase usuels disponibles (`anon`, `authenticated`).

Le dépôt ne disposait pas encore d'une configuration Supabase CLI locale complète au moment de l'ajout de ce fichier. Le test n'est donc pas encore branché à GitHub Actions et n'a pas été exécuté dans cette étape. Ne pas le lancer sur un projet distant.

## Exécution

Après initialisation d'une base locale isolée et application des migrations du dépôt, exécuter :

```sh
psql "$LOCAL_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_catalog.test.sql
```

Le script crée/active pgTAP dans le schéma `extensions`, exécute 17 assertions de catalogue, puis termine par `ROLLBACK`. Il ne crée aucun utilisateur, ne modifie aucune donnée métier et n'appelle aucune RPC applicative.

## Prochaine extension

1. Ajouter des tests pgTAP transactionnels avec quatre identités synthétiques (deux coachs, joueur partagé, joueur non associé).
2. Rejouer les assertions RLS déjà validées, en couvrant lecture/écriture des séances, bilans et notes privées.
3. Ajouter les tests de réservation positifs et négatifs avec fixtures isolées.
4. Mettre en place deux connexions PostgreSQL distinctes pour les collisions de réservation réellement concurrentes.
5. Tester les suppressions Storage via l'API Storage sur un environnement jetable.
6. Ajouter le workflow CI uniquement après validation d'un bootstrap Supabase CLI local complet et reproductible.
