# Recette de finalisation Coach In — 2 décembre 2026

## Contrôles effectués

- Syntaxe JavaScript des fichiers modifiés (app, services, pages, domaines, tests et scripts) vérifiée par compilation statique.
- Vercel Preview du commit de finalisation : READY, avec variables Preview dirigées vers Supabase TEST.
- Réservations TEST : demandes successives acceptées ; chevauchement d'un même coach refusé même sur deux terrains ; capacité connue de trois terrains + une réservation autorisée ; capacité inconnue bloquante.
- Dates TEST : 29 mars 2027 bloqué (lundi de Pâques), 5 avril ouvré, 6 mai bloqué, 8 mai autorisé.
- Annulation : seuil de 24 heures en temps réel Europe/Paris, avec test du passage à l'heure d'été.
- Notifications push : appel serveur authentifié par secret Vault ; le trigger n'envoie plus que la table et l'identifiant de notification. Test de bout en bout réalisé en TEST et en production avec un compte sans abonnement push ; statut final no_subscriptions, aucun push réel envoyé.
- Sécurité : RPC publiques de parrainage en SECURITY INVOKER, logique privilégiée dans private ; advisor sans fonction SECURITY DEFINER exposée aux rôles anon/authenticated.

## Points non certifiés automatiquement

- GitHub Actions n'a renvoyé aucun workflow run pour les commits créés par l'intégration ; aucun résultat CI n'est revendiqué.
- Les tests navigateur complets avec comptes réels Axel, Margaux et joueur, ainsi que la recette iPhone Safari avec une vraie vidéo, ne sont pas exécutables depuis les outils disponibles.
- Le code de capacité 4 terrains et les nouveaux parcours de réservation restent sur la branche de travail ; la base TEST et la base Production ont des historiques de migration divergents et des différences de schéma.
- Les colonnes manquantes en production et les différences de nullabilité doivent être réconciliées dans une migration de convergence avant de déployer le frontend complet.
- La protection Auth contre les mots de passe compromis reste désactivée ; elle doit être activée dans le Dashboard Supabase (réglage non exposé par le connecteur).

## Production déjà sécurisée indépendamment du frontend

- Edge Function send-web-push mise à jour en production avec le même code que TEST.
- Secrets d'URL, clé anon et secret interne stockés dans Supabase Vault par environnement.
- Trigger push mis à jour pour envoyer uniquement l'identifiant de notification et le secret interne.
- RPC de vérification du secret accessible uniquement à service_role.
- RPC de parrainage durcies en production.
