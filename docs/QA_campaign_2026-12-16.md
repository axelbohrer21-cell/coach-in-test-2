# Campagne QA fonctionnelle — 16 décembre 2026

Cette branche déclenche la campagne automatisée existante `Coach In QA campaign` sur la version de production de `main`.

Périmètre de la campagne :
- tests métier Node 20 et Node 22 ;
- vérification de syntaxe JavaScript ;
- tests navigateur Chromium et WebKit/iPhone sur les scénarios E2E déjà présents.

Cette campagne est non destructive : les parcours E2E utilisent un client Supabase simulé et ne modifient pas les données des comptes de production.

L'exécution de cette campagne ne constitue pas, à elle seule, une recette exhaustive de tous les boutons. Les parcours nécessitant de vrais comptes coach/joueur, des permissions appareil, des notifications push ou des fichiers réels doivent être validés séparément.
