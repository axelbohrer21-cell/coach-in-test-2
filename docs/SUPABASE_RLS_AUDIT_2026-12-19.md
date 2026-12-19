# Coach In — audit de sécurité Supabase (19 décembre 2026)

## Périmètre et méthode

Audit des deux projets Supabase accessibles :
- `Coach In test` — `whyylgiscrpqoahdzdkv`, identifié comme préproduction dans `supabase/ORDRE_INSTALLATION.md`.
- `axelbohrer21-cell's Project` — `hniguulywwoakfqfxgrh`, dont le rôle exact reste à confirmer.

Le catalogue RLS, les privilèges, les vues et les fonctions ont été examinés en lecture seule. Un test d'isolation a ensuite été exécuté uniquement sur le projet de préproduction `whyylgiscrpqoahdzdkv`, avec quatre identités synthétiques, des lignes temporaires et une transaction explicitement annulée par `ROLLBACK`. Les triggers ont été neutralisés uniquement pendant la création des fixtures, puis réactivés avant les requêtes sous le rôle `authenticated`. Aucun envoi de notification ni effet externe n'a été déclenché par les fixtures.

Le test a été exécuté avec des claims JWT synthétiques via `request.jwt.claim.sub`. Il vérifie les politiques PostgreSQL effectives, mais ne remplace pas un test de bout en bout de l'application avec de vrais comptes Auth.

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
- Les vues publiques recensées (`coach_player_invitation_inbox`, `player_evaluation_criteria`, `player_evaluations`, `player_sessions`, `player_video_analyses`) ont l'option `security_invoker=true`. Aucune n'accorde SELECT au rôle `anon`.
- Les policies examinées sur `coach_players`, `training_sessions`, `evaluations`, `coach_weekly_availability`, `booking_requests` et `profiles` utilisent des conditions liées à `auth.uid()`, aux rôles et/ou aux relations coach-joueur. Les suivis de séances et notes privées de coach sont filtrés par l'identité du coach auteur et le lien coach-joueur.
- La fonction `public.update_coach_profile(text,text,text)` est signalée par l'advisor car elle est `SECURITY DEFINER` et exécutable par `authenticated`. Son corps vérifié refuse les appels non authentifiés, valide les champs et met à jour uniquement le profil coach dont l'identifiant est `auth.uid()`. L'alerte est à couvrir par test, mais l'audit n'a pas établi de vulnérabilité exploitable.
- La protection Supabase contre les mots de passe compromis est désactivée sur les deux projets.

## Test d'isolation réellement exécuté — préproduction

<badge>16/16 réussis</badge>

Le test a créé temporairement :
- Coach A ;
- Coach B ;
- un joueur partagé entre A et B ;
- un joueur non associé ;
- une séance, une évaluation et une note privée par coach pour le joueur partagé.

Résultats :

| Scénario | Résultat |
|---|---:|
| Coach A ne lit que ses séances | Réussi |
| Coach A ne lit que ses notes privées | Réussi |
| Coach A ne voit que son lien joueur | Réussi |
| Coach A ne peut pas modifier la séance de B | Réussi |
| Coach A ne peut pas modifier la note de B | Réussi |
| Coach A ne voit pas le joueur non associé | Réussi |
| Coach B ne lit que ses séances | Réussi |
| Coach B ne lit que ses notes privées | Réussi |
| Coach B ne peut pas modifier la séance de A | Réussi |
| Coach B ne peut pas modifier la note de A | Réussi |
| Le joueur partagé voit les deux séances publiées | Réussi |
| Le joueur partagé voit les deux bilans publiés | Réussi |
| Le joueur ne voit aucune note privée de séance | Réussi |
| La vue joueur n'expose pas `coach_private_notes` | Réussi |
| Le joueur non associé ne voit aucune séance partagée | Réussi |
| Le joueur non associé ne voit aucun bilan partagé | Réussi |

**Contrôle après rollback :** 0 utilisateur fixture, 0 séance fixture, 0 évaluation fixture et 0 note fixture restant dans la base.

### Conclusion fonctionnelle

Sur la préproduction auditée, les tests confirment l'isolation des suivis et notes privés de Coach A et Coach B, y compris lorsqu'ils partagent un même joueur. Le joueur partagé voit les séances et bilans publiés des deux coachs, mais pas les notes privées. Un joueur non associé ne voit ni ces séances ni ces bilans.

Ce résultat valide ces scénarios RLS précis sur cette base et son schéma actuels. Il ne certifie pas encore les réservations, la messagerie, les RPC `SECURITY DEFINER`, le stockage des pièces jointes, les parcours Auth réels ou le deuxième projet Supabase.

## Extension des tests — réservations, messagerie, RPC et stockage

<badge>22/22 contrôles ciblés réussis</badge>

Ces tests ont été exécutés uniquement sur la préproduction, avec des identités et des lignes synthétiques, dans des transactions annulées par `ROLLBACK`. Les appels RPC ont été exercés sous le rôle `authenticated` avec des claims JWT synthétiques.

### Réservations et RPC

| Scénario | Résultat |
|---|---:|
| Coach A ne lit que ses demandes de réservation | Réussi |
| Coach B ne lit que ses demandes de réservation | Réussi |
| Coach A ne peut pas accepter la demande de Coach B | Réussi |
| Coach B ne peut pas accepter la demande de Coach A | Réussi |
| Un joueur partagé voit ses demandes auprès des deux coachs | Réussi |
| Un joueur non associé ne voit aucune demande | Réussi |
| Un joueur ne peut pas annuler la réservation appartenant à un autre joueur | Réussi |
| Le RPC de réservation refuse une durée non autorisée | Réussi |
| Le RPC refuse un départ au quart d'heure | Réussi |
| Le RPC refuse un coach auquel le joueur n'est pas lié | Réussi |
| Une insertion directe dans `booking_requests` est refusée par RLS | Réussi |

### Messagerie

| Scénario | Résultat |
|---|---:|
| Coach A ne lit que ses messages | Réussi |
| Coach B ne lit que ses messages | Réussi |
| Le joueur partagé voit les messages de ses deux conversations | Réussi |
| Le coach A ne peut pas marquer comme lu un message du coach B | Réussi |
| Un joueur destinataire peut marquer son message comme lu | Réussi |
| Un joueur non associé ne voit aucun message | Réussi |
| Un joueur non associé ne peut pas marquer comme lu un message | Réussi |

### Stockage des pièces jointes

| Scénario | Résultat |
|---|---:|
| Coach A lit une pièce jointe de sa conversation | Réussi |
| Coach B ne lit pas la pièce jointe de Coach A | Réussi |
| Le joueur partagé lit la pièce jointe de sa conversation | Réussi |
| Un joueur non associé ne lit pas la pièce jointe | Réussi |

Les quatre buckets inspectés (`coach-in-attachments`, `coach-in-videos`, `coach-profile-photos`, `player-card-photos`) sont configurés en privé. Des lectures et uploads synthétiques ont été testés sur les quatre buckets. Les suppressions effectives restent non testées, car le trigger Supabase interdit les DELETE SQL directs et l'API Storage n'était pas disponible dans cette session.

### Nettoyage et limites

Après les transactions, une vérification séparée a confirmé **0 fixture restante** dans `profiles`, `coach_players`, `booking_requests`, `coach_player_messages` et `storage.objects`. Les données synthétiques n'ont donc pas été conservées.

Les règles métier de réservation (calendrier, disponibilités exactes, cours collectifs, conflits inter-coachs, occupation des quatre terrains et délai minimum de 30 minutes) sont présentes dans le corps du RPC et ont été relues. Des demandes positives et des conflits de chevauchement ont été testés sous transaction, mais pas la concurrence réelle à deux connexions.

## Extension complémentaire — parcours positifs de réservation et Storage

<badge>26/26 assertions ciblées conformes</badge>

Toujours sur la préproduction, avec fixtures synthétiques et rollback :

### Réservations

| Scénario | Résultat |
|---|---:|
| Un joueur lié peut créer une demande sur une disponibilité publiée valide | Réussi |
| Une seconde demande chevauchant celle du même coach est refusée | Réussi |
| Coach A peut obtenir une demande sur un terrain libre | Réussi |
| Coach B ne peut pas réserver simultanément le même terrain au même horaire | Réussi |

Le RPC sérialise les décisions de terrain par date avec un verrou transactionnel consulté dans le code. Les tests exécutés confirment les refus de chevauchement sur le même coach et le conflit inter-coachs sur un même terrain. Ils ne constituent pas une simulation de deux transactions réellement concurrentes lancées depuis deux connexions.

### Cycle positif de réservation

Trois tests supplémentaires ont parcouru un cycle complet dans la même transaction de test :

| Scénario | Résultat |
|---|---:|
| Le joueur crée une demande valide | Réussi |
| Le coach associé accepte sa propre demande | Réussi |
| Le joueur annule son propre cours accepté, à plus de 24 h du début | Réussi |

Le statut a bien évolué `pending → accepted → cancelled`. La transaction a été annulée après vérification ; aucune demande n'a été conservée.

### Storage — lecture et upload

| Scénario | Résultat |
|---|---:|
| Coach lit sa vidéo et sa photo de profil | Réussi |
| Coach lit la photo de fiche d'un joueur qui lui est lié | Réussi |
| Un autre coach ne lit ni la vidéo ni la photo privée du premier coach | Réussi |
| Un autre coach ne lit pas la photo de fiche d'un joueur auquel il n'est pas lié | Réussi |
| Le joueur lit la photo de sa fiche | Réussi |
| Le joueur ne lit pas la photo de profil du coach | Réussi |
| Le joueur lit une vidéo explicitement partagée par son coach | Réussi |
| Le joueur ne lit pas une vidéo non partagée | Réussi |
| Un joueur non associé ne lit pas la vidéo partagée | Réussi |
| Un joueur non associé ne lit pas la photo de fiche | Réussi |
| Coach peut téléverser une pièce jointe dans sa conversation | Réussi |
| Joueur peut téléverser une pièce jointe dans sa conversation | Réussi |
| Coach peut téléverser une vidéo pour son joueur lié | Réussi |
| Coach peut téléverser sa photo de profil | Réussi |
| Coach peut téléverser la photo de fiche de son joueur lié | Réussi |
| Un joueur non associé ne peut pas téléverser dans une conversation tierce | Réussi |

Les tests d'upload ont été effectués sous le rôle `authenticated` et les policies RLS de `storage.objects`, pas en appelant l'API HTTP Storage. Les quatre buckets restent privés.

### Suppression — limite identifiée

La suppression directe d'une ligne de `storage.objects` par SQL est bloquée par le trigger de protection Supabase (`storage.protect_delete()`), qui impose de passer par l'API Storage. Aucun outil Storage API compatible n'était disponible dans cette session : **les suppressions effectives n'ont donc pas été testées**.

À la lecture des policies, `coach-in-attachments` ne possède pas de policy DELETE pour `authenticated`. Les autres buckets ont des policies DELETE limitées au coach propriétaire/coach associé selon le chemin de l'objet. Il faut confirmer si l'absence de suppression des pièces jointes est voulue avant de modifier quoi que ce soit. Aucun changement de policy n'a été effectué.

Toutes les fixtures de cette extension ont été créées dans des transactions annulées. Aucun fichier ni compte synthétique n'a été conservé.

## Risques et limites restants

1. **Réservation :** les tests positifs de demande, les conflits de chevauchement même coach et de même terrain entre coachs sont validés. Restent les tests réellement concurrents depuis deux connexions, les conflits sur les quatre terrains, et les parcours réels d'acceptation/annulation.
2. **Messagerie et pièces jointes :** isolation des conversations et upload des pièces jointes par coach et joueur associés validés. La suppression des pièces jointes n'a pas été testée via l'API Storage ; aucune policy DELETE n'est définie pour le bucket `coach-in-attachments`.
3. **RPC SECURITY DEFINER :** les RPC de réservation et de lecture message ont été testés sur des scénarios ciblés. Étendre l'audit aux autres RPC exposées et aux cas de concurrence. Ne pas retirer globalement SECURITY DEFINER : certaines fonctions de trigger ou d'accès contrôlé en dépendent.
4. **Tables sans policy :** leur absence de policy semble volontairement restrictive au vu des privilèges directs absents. Confirmer les flux de parrainage et de notifications avant toute modification. Ne pas ouvrir ces tables par défaut.
5. **Protection des mots de passe compromis :** paramètre à activer après validation de l'impact sur les connexions et le parcours de changement de mot de passe.
6. **Deuxième projet :** son rôle exact et sa correspondance avec Vercel restent à confirmer. Aucun test avec fixture n'y a été exécuté.

## Prochaines étapes

- Ajouter les scénarios SQL validés à une suite pgTAP reproductible sur une base de test isolée.
- Compléter les tests de réservation positifs/concurrents et les tests d'upload/suppression sur chaque bucket.
- Déterminer le rôle du second projet et la base réellement utilisée par la production.
- Ne corriger aucune policy tant qu'un défaut concret n'est pas reproduit.
- Ne lancer aucune migration ni aucun déploiement de production sans autorisation explicite.

## Vérifications CI GitHub — branche d'audit

Sur le commit de tête audité `4119e53cb247a40483ecab4595e977a5c9eb70be`, les trois workflows GitHub Actions associés à la PR ont terminé avec succès :

- `Coach In QA campaign` : réussi. Les tests de domaine Node 20 et Node 22 ainsi que les tests navigateur Chromium et WebKit/iPhone sont passés.
- `Coach In tests` : réussi.
- `Coach In automated tests` : réussi.

**Portée à ne pas surinterpréter :** les tests navigateur remplacent le client Supabase par un stub local et ne se connectent pas à un projet Supabase réel. Ils vérifient les parcours d'interface et les appels simulés, pas l'authentification réelle ni l'application effective des policies RLS par l'API. Les tests RLS décrits plus haut restent des tests SQL ciblés exécutés séparément sur la préproduction.

Le dépôt ne contient pas encore de configuration Supabase CLI locale ni de fichiers pgTAP dans `supabase/tests`, et l'extension pgTAP n'est pas installée sur la préproduction inspectée. Une suite pgTAP CI reproductible nécessitera donc une configuration locale dédiée et une base éphémère reconstruite depuis les migrations. Aucun changement de schéma ni installation d'extension n'a été effectué sur la préproduction pour cette étape.

## Première suite pgTAP versionnée — contrat de catalogue

Une première suite de **18 assertions pgTAP** a été ajoutée dans `supabase/tests/rls_catalog.test.sql`, avec son guide d'exécution dans `supabase/tests/README.md`. Elle couvre l'activation RLS des tables sensibles, les cinq vues en `security_invoker`, l'absence de privilèges directs sur les notes privées et les tables de parrainage/push, ainsi que la présence des policies principales.

**Cette suite est versionnée mais pas encore exécutée.** Le dépôt ne contient pas encore de configuration Supabase CLI locale complète et reproductible ; elle n'est donc pas branchée à GitHub Actions. Le guide impose une base locale isolée, interdit son exécution sur un projet distant et documente la commande psql. Les tests de comportement multi-identités, la concurrence et les suppressions Storage restent des étapes séparées.

## Statut

- Audit catalogue RLS / vues / privilèges / fonctions : effectué.
- Tests d'isolation Coach A / Coach B / joueur sur la préproduction : 16/16 réussis.
- Tests ciblés réservation / messagerie / RPC / stockage : 22/22 réussis.
- Fixtures : transactions annulées ; vérification post-rollback concluante (aucune fixture restante dans les tables contrôlées).
- Extension : 26/26 assertions ciblées supplémentaires conformes (cycle de réservation, collisions inter-coachs, lectures et uploads Storage).
- Suite pgTAP catalogue : 18 assertions écrites et versionnées, non exécutées à ce stade.
- Suppression via API Storage et concurrence réelle multi-connexion : non testées.
- Deuxième projet Supabase : audit catalogue effectué, test d'isolation non exécuté.
- Correctifs SQL, migration, déploiement : aucun.


## Vérification du bootstrap local — 19 décembre 2026

Une inspection complémentaire du dépôt a précisé pourquoi la suite pgTAP ne peut pas encore être exécutée de façon reproductible :

- Aucun fichier `supabase/config.toml` n'est présent à la tête de la branche auditée.
- Les scripts historiques `001_initial_schema.sql` à `015_seed_confirmed_partial_criteria.sql` se trouvent directement dans `supabase/`, alors que les migrations horodatées se trouvent dans `supabase/migrations/`.
- Les préfixes ne définissent pas une séquence univoque : deux fichiers commencent par `006` (`006_separate_coach_followups.sql` et `006_shared_court_occupancy.sql`) et deux par `007` (`007_notification_rpc_permissions.sql` et `007_shared_court_booking_conflicts.sql`). Les dépendances fonctionnelles diffèrent : les droits de notification suivent le script de séparation des suivis, tandis que les conflits de réservation dépendent des objets d'occupation partagée.
- Le dossier horodaté commence par `018_combined_coach_admin_account.sql` et poursuit les changements du schéma initial ; les scripts de base ne peuvent donc pas être ignorés lors d'une reconstruction.
- `supabase/ORDRE_INSTALLATION.md` est une procédure d'installation manuelle partielle, pas un manifeste exhaustif ordonnant sans ambiguïté tous les scripts historiques et migrations ultérieures.
- L'environnement de travail ne dispose pas de Docker, Supabase CLI ou psql. Aucun serveur PostgreSQL local compatible n'est donc disponible pour exécuter la suite dans cette session.

**Conséquence :** aucun fichier de configuration CLI, déplacement/renommage de migration, workflow CI ou script de bootstrap n'a été créé sur la base d'hypothèses. Aucun script SQL n'a été exécuté sur la préproduction ou la production pour cette étape. La suite pgTAP reste versionnée et non exécutée.

### Conditions préalables à la prochaine étape

1. Établir le graphe de dépendances réel des scripts historiques et migrations horodatées, puis obtenir un manifeste ordonné validé.
2. Choisir un bootstrap local Supabase CLI qui reproduit les services requis (Auth, rôles, Storage, Realtime, extensions et schéma).
3. Démarrer une base locale isolée, appliquer le manifeste et vérifier les migrations avant d'exécuter pgTAP.
4. Brancher GitHub Actions seulement après qu'un bootstrap propre fonctionne de bout en bout.



## Écart du registre de migrations préproduction — 19 décembre 2026

Une lecture seule de `supabase_migrations.schema_migrations` via le registre Supabase du projet `whyylgiscrpqoahdzdkv` a retourné 230 versions. La branche d'audit contient 211 fichiers SQL sous `supabase/` (dont des tests et un rollback). La comparaison des préfixes de version donne 131 correspondances exactes ; 99 versions distantes n'ont pas de fichier local portant le même préfixe. Parmi ces 99, 40 ont un nom normalisé identique à un fichier local avec un autre préfixe/version ; 6 ont un candidat sémantique ; 4 sources ont été retrouvées dans la PR #218 ; 49 restent sans source fiable identifiée.

Ce résultat n'autorise pas à conclure que 99 migrations manquent : il montre que le registre distant et les fichiers du dépôt ne sont pas directement traçables par version. Certaines migrations ont été renommées/réhorodatées ou sont des corrections spécifiques à la préproduction. Les quatre migrations du 19/12/2026 figurent dans la branche `feat/coach-managed-group-courses` de la PR #218, mais pas encore dans `main` puisque cette PR est ouverte et non fusionnée.

**Conséquence pour le bootstrap :** un simple tri alphabétique des fichiers, ou l'exécution de tous les SQL présents, ne reconstituerait pas nécessairement la base préproduction. Il faut établir pour chaque version distante son fichier source exact, son commit et idéalement son hash, identifier les migrations préproduction-only, puis valider un manifeste de reconstruction isolé. Le registre a été consulté en lecture seule ; aucun script n'a été exécuté sur la base distante.


## Rapprochement détaillé du registre de migrations — 19 décembre 2026

Le rapport dédié `docs/SUPABASE_MIGRATION_RECONCILIATION_2026-12-19.md` contient le rapprochement version par version et ses limites. Contrôle : 230 versions distantes ; 209 fichiers SQL de migration suivis (hors tests et rollback) ; 131 correspondances exactes de préfixe ; parmi les 99 autres, 40 correspondances de nom normalisé avec un autre préfixe, 6 candidats sémantiques, 4 sources retrouvées dans la PR #218 et 49 entrées sans source fiable identifiée. Les correspondances de nom ne prouvent pas que les corps SQL sont identiques.

La définition actuelle de `public.create_group_course_series_with_sessions`, les colonnes `creation_request_id` et les index uniques partiels associés ont été inspectés en lecture seule sur la préproduction. Cela confirme que le schéma courant possède des garde-fous d'idempotence pour la création de séries/séances. Les quatre fichiers sources correspondants ont été retrouvés dans la PR #218 ; la dernière version de la fonction y concorde avec la logique observée dans la préproduction. Ces sources ne sont pas encore dans `main` et la PR #218 est actuellement signalée non mergeable.

Aucune migration n'a été exécutée ou réparée sur un projet distant. Aucun changement de schéma, aucune donnée modifiée, aucun merge ou déploiement.


## Retrouvaille des sources du 19 décembre dans la PR #218

La recherche dans les PR ouvertes a permis de retrouver les quatre fichiers SQL des versions `20261219125759`, `20261219130804`, `20261219130943` et `20261219131347` dans la branche `feat/coach-managed-group-courses` de la PR #218 (tête `a1d4e94aa1530e29aa7f77b76e615fb96fdd70b2`). La première est un fichier renommé/enrichi ; la deuxième ajoute l'identifiant de requête et l'index unique partiel ; la troisième est un marqueur de compatibilité no-op ; la quatrième restaure la fonction canonique et retire la table temporaire.

La PR #218 reste ouverte, en brouillon et non fusionnée, et est signalée non mergeable au dernier contrôle. Ses trois workflows étaient réussis. Les quatre sources ne sont donc pas encore dans `main`. Le rapport de rapprochement a été corrigé : sur les 99 versions sans préfixe local exact dans la branche auditée, 40 ont un nom normalisé identique, 6 ont un candidat sémantique, 4 sources ont été retrouvées dans la PR #218 et 49 restent sans source fiable identifiée. Aucun merge n'a été tenté.

La fonction courante de création de série et ses index idempotents observés en préproduction concordent avec la logique de la dernière migration retrouvée. Aucun SQL n'a été appliqué sur la préproduction ou la production durant cette recherche.


### Précaution spécifique à la migration 20261219125759

Le fichier retrouvé initialise les préférences `coach_schedule_type` des profils de test à partir de deux adresses e-mail de comptes de test, puis les gardes runtime utilisent la relation stable `coach_settings.coach_id`. Cette initialisation par e-mail est explicitement décrite comme une étape pour les profils TEST existants. Elle ne doit pas être promue telle quelle en production sans vérifier les UUID réels des coachs et adapter la migration à l'environnement cible. La présence de cette logique dans la PR #218 est une raison supplémentaire de ne pas fusionner ou déployer automatiquement.


### Vérification finale de l'état courant en préproduction (lecture seule)

- La fonction exposée est bien `public.create_group_course_series_with_sessions(p_request_id uuid, p_series jsonb, p_sessions jsonb)` et `prosecdef=false` (SECURITY INVOKER).
- La table temporaire `public.group_course_creation_requests` n'existe plus.
- Les préférences des coachs actifs contiennent exactement un `coach_a` et un `coach_b`.

Ces observations sont cohérentes avec la migration finale retrouvée dans la PR #218 et avec la séparation des identités de planning. Elles restent des contrôles d'état, pas un test de concurrence ou un essai d'écriture. Aucun enregistrement n'a été modifié.
