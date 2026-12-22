# Archive des migrations Supabase

Ce dossier conserve les sources de migrations sorties du flux actif. Elles ne doivent pas être exécutées automatiquement.

| Fichier archivé | Motif | Décision |
|---|---|---|
| 20261129074118_fix_private_booking_cancellation_paris_timezone.sql | Même fonction `private.cancel_private_booking(uuid)` que la migration 20261128064804 ; celle-ci est la version déjà tracée dans Production et Test. La différence porte sur les commentaires. | Doublon fonctionnel non enregistré : conservé ici comme archive. |
| 20261128110000_restrict_player_coach_unavailability_to_linked_coaches.sql | Effet de sécurité repris par 20261202160429_secure_player_coach_unavailability_rpc.sql, présente dans les deux historiques. | Migration supersédée, non enregistrée : conservée ici. |
| 20261205100000_align_coach_schedule_availability_and_private_date_rules.sql | Cible de disponibilité absente et RPC get_private_booking_suggestions(uuid,date,integer) absente dans les deux environnements lors de l'audit. | Migration abandonnée/non applicable : ne pas exécuter. |
| 20261205110000_reconcile_coach_group_course_court_counts.sql | Migration de données ponctuelle et spécifique à des UUID de séries de cours ; absente des historiques. Les effets visés étaient déjà constatés dans Test, sans preuve de son exécution. | Mise en quarantaine pour éviter une modification de données accidentelle. Ne pas rejouer. |

## Règles de conservation

- Les migrations déjà enregistrées dans `supabase_migrations.schema_migrations` restent dans `supabase/migrations`, même si leur SQL est identique à une autre migration.
- Les migrations dont l'effet est déjà présent mais dont l'enregistrement n'est pas établi ne sont pas supprimées automatiquement.
- Aucun historique Supabase, aucune donnée et aucun environnement n'a été modifié par ce nettoyage de fichiers.
