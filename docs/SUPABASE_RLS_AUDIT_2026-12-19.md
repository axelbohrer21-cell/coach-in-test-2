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

## Risques et limites restants

1. **Réservations :** les demandes doivent être testées avec deux coachs et deux joueurs, en lecture, insertion, modification, annulation et changement de coach.
2. **Messagerie :** tester les conversations entre coach et joueur partagé, et empêcher l'autre coach d'accéder au fil privé du premier.
3. **RPC SECURITY DEFINER :** tester l'usurpation d'identité et la manipulation d'identifiants de joueur, coach, réservation, message et évaluation. Ne pas retirer globalement SECURITY DEFINER : certaines fonctions de trigger ou d'accès contrôlé en dépendent.
4. **Tables sans policy :** leur absence de policy semble volontairement restrictive au vu des privilèges directs absents. Confirmer les flux de parrainage et de notifications avant toute modification. Ne pas ouvrir ces tables par défaut.
5. **Protection des mots de passe compromis :** paramètre à activer après validation de l'impact sur les connexions et le parcours de changement de mot de passe.
6. **Deuxième projet :** son rôle exact et sa correspondance avec Vercel restent à confirmer. Aucun test avec fixture n'y a été exécuté.

## Prochaines étapes

- Étendre les tests RLS à la réservation, la messagerie, aux RPC et aux fichiers.
- Ajouter ces scénarios à une suite pgTAP reproductible sur une base de test isolée.
- Déterminer le rôle du second projet et la base réellement utilisée par la production.
- Ne corriger aucune policy tant qu'un défaut concret n'est pas reproduit.
- Ne lancer aucune migration ni aucun déploiement de production sans autorisation explicite.

## Statut

- Audit catalogue RLS / vues / privilèges / fonctions : effectué.
- Tests d'isolation Coach A / Coach B / joueur sur la préproduction : 16/16 réussis.
- Fixtures : transaction annulée ; vérification post-rollback concluante.
- Tests réservation / messagerie / RPC / stockage : non exécutés.
- Deuxième projet Supabase : audit catalogue effectué, test d'isolation non exécuté.
- Correctifs SQL, migration, déploiement : aucun.
