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

Les quatre buckets inspectés (`coach-in-attachments`, `coach-in-videos`, `coach-profile-photos`, `player-card-photos`) sont configurés en privé. Le test effectif de lecture des objets a porté sur le bucket `coach-in-attachments`; les autres buckets ont été inspectés au niveau de leur configuration et de leurs policies, mais pas testés par insertion/lecture d'objet synthétique.

### Nettoyage et limites

Après les transactions, une vérification séparée a confirmé **0 fixture restante** dans `profiles`, `coach_players`, `booking_requests`, `coach_player_messages` et `storage.objects`. Les données synthétiques n'ont donc pas été conservées.

Les règles métier de réservation (calendrier, disponibilités exactes, cours collectifs, conflits inter-coachs, occupation des quatre terrains et délai minimum de 30 minutes) sont présentes dans le corps du RPC et ont été relues. Les tests fonctionnels positifs d'une réservation complète et les tests de collision concurrente ne sont pas couverts par cette campagne SQL ciblée.

## Risques et limites restants

1. **Réservation :** les cas de lecture, isolation coach, annulation inter-joueur, validations de durée/créneau/lien coach et refus d'insertion directe sont testés. Restent les tests positifs de bout en bout, les conflits concurrentiels et les parcours réels d'acceptation/annulation.
2. **Messagerie et pièces jointes :** les contrôles d'isolation des conversations et la lecture des pièces jointes du bucket principal sont testés. Restent les tests d'upload, suppression et autres buckets par objets synthétiques.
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

## Statut

- Audit catalogue RLS / vues / privilèges / fonctions : effectué.
- Tests d'isolation Coach A / Coach B / joueur sur la préproduction : 16/16 réussis.
- Tests ciblés réservation / messagerie / RPC / stockage : 22/22 réussis.
- Fixtures : transactions annulées ; vérification post-rollback concluante (aucune fixture restante dans les tables contrôlées).
- Tests complets de concurrence réservation et upload/suppression sur chaque bucket : non exécutés.
- Deuxième projet Supabase : audit catalogue effectué, test d'isolation non exécuté.
- Correctifs SQL, migration, déploiement : aucun.
