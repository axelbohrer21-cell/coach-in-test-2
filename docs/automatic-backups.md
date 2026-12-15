# Sauvegardes automatiques Coach In

Ce workflow réalise une sauvegarde quotidienne chiffrée du projet Supabase de production
(`hniguulywwoakfqfxgrh`). Il est planifié à 01:00 UTC : 02:00 en France en heure d'hiver,
03:00 en heure d'été.

## Secrets GitHub à configurer

Dans **Settings → Secrets and variables → Actions → New repository secret**, créer :

- `SUPABASE_DB_URL` : chaîne de connexion PostgreSQL du projet de production (depuis Supabase → Connect). Si tu utilises le **Session pooler** partagé, copie l'URI complète fournie par Supabase : le nom d'utilisateur doit inclure la référence du projet (`postgres.<project-ref>`), et non simplement `postgres`. Le workflow vérifie ce format sans afficher l'URL ni le mot de passe.
- `SUPABASE_URL` : URL du projet Supabase.
- `SUPABASE_SERVICE_ROLE_KEY` : clé service_role du projet, à garder strictement secrète.
- `BACKUP_ENCRYPTION_PASSPHRASE` : phrase secrète longue et unique pour le chiffrement GPG AES-256.

Ne jamais placer ces valeurs dans le code, dans un ticket ou dans une conversation.
Conserver la phrase de chiffrement hors de GitHub dans un gestionnaire de mots de passe :
sans elle, les archives ne pourront pas être déchiffrées.

## Contenu et limites

Le workflow exporte :
- schéma, données et rôles applicatifs du schéma `public` ;
- données des schémas gérés `auth` et `storage` via `pg_dump` ;
- configuration des buckets et fichiers binaires Storage via l'API Storage.

L'archive est chiffrée avant d'être téléversée comme artefact GitHub Actions, avec une
rétention de 30 jours. L'étape de contrôle vérifie que l'archive peut être déchiffrée et
que les fichiers essentiels sont présents.

**Important :** ce contrôle d'intégrité ne constitue pas un test de restauration complet.
Les schémas gérés par Supabase peuvent nécessiter une procédure de restauration adaptée
à la plateforme. Une restauration réelle doit être testée sur un projet isolé avant de
considérer le plan de reprise comme validé. Les paramètres Auth (fournisseurs OAuth, SMTP,
secrets JWT, redirections) et les Edge Functions doivent aussi être sauvegardés/configurés
séparément selon les besoins du projet.

## Activation

Le workflow ne tourne automatiquement qu'après fusion de cette PR dans `main` et
configuration des quatre secrets. Avant cela, il est possible de le lancer manuellement
depuis l'onglet **Actions** pour vérifier la configuration ; sans secrets, il s'arrêtera
volontairement avec un message explicite.
