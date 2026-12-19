# Coach In — rapprochement des migrations Supabase et GitHub

**Date du contrôle :** 19 décembre 2026  
**Projet interrogé :** préproduction `whyylgiscrpqoahdzdkv`  
**Branche GitHub comparée :** `chore/autonomous-quality-foundation`  
**Nature des opérations :** lecture seule du registre distant et de l'arbre GitHub ; aucune migration rejouée.

## 1. Résultat quantifié

| Contrôle | Nombre |
|---|---:|
| Versions présentes dans le registre Supabase préproduction | 230 |
| Fichiers SQL de migration suivis dans le dépôt (hors tests et rollback) | 209 |
| Versions distantes ayant un fichier local avec le même préfixe de version | 131 |
| Versions distantes sans correspondance exacte de préfixe | 99 |
| Parmi ces 99 : même nom normalisé, mais préfixe local différent | 40 |
| Parmi ces 99 : candidat sémantique fort par nom, à vérifier par contenu | 6 |
| Sources retrouvées dans la PR #218, hors branche main | 4 |
| Parmi ces 99 : aucune correspondance fiable établie après cette découverte | 49 |

Ces chiffres décrivent la traçabilité des versions et des noms, pas le nombre de migrations réellement manquantes. Une migration distante peut être renommée, réhorodatée, fusionnée, spécifique à la préproduction ou provenir d'un fichier qui n'est plus suivi.

## 2. Correspondances par nom exact, mais version différente

Les 40 couples ci-dessous ont le même nom normalisé dans le registre distant et dans un fichier SQL local, mais pas le même préfixe de version. **Ce sont des candidats de correspondance, pas une preuve d'identité du contenu SQL.** Il faut comparer les corps SQL et l'historique Git avant toute correction de nom.

| Version du registre | Nom distant | Fichier local candidat |
|---|---|---|
| 20261115231533 | separate_coach_followups | supabase/006_separate_coach_followups.sql |
| 20261115231711 | notification_rpc_permissions | supabase/007_notification_rpc_permissions.sql |
| 20261115231811 | private_session_notes_and_invoker_views | supabase/008_private_session_notes_and_invoker_views.sql |
| 20261115232146 | booking_reminders_24h | supabase/009_booking_reminders_24h.sql |
| 20261115232549 | 010_primary_admin_account | supabase/010_primary_admin_account.sql |
| 20261115232621 | 011_admin_helper_permissions | supabase/011_admin_helper_permissions.sql |
| 20261115232907 | 012_coach_weekly_availability | supabase/012_coach_weekly_availability.sql |
| 20261115233130 | 013_coach_player_messaging | supabase/013_coach_player_messaging.sql |
| 20261115233400 | 014_messages_realtime_publication | supabase/014_messages_realtime_publication.sql |
| 20261115233531 | 015_seed_confirmed_partial_criteria | supabase/015_seed_confirmed_partial_criteria.sql |
| 20261119074216 | combined_coach_admin_account | supabase/migrations/018_combined_coach_admin_account.sql |
| 20261119074243 | challenge_tracking_mode | supabase/20261116170001_challenge_tracking_mode.sql |
| 20261119142041 | add_group_course_cancellations | supabase/migrations/20261119150000_add_group_course_cancellations.sql |
| 20261122230653 | shared_court_occupancy | supabase/006_shared_court_occupancy.sql |
| 20261122231214 | shared_court_booking_conflicts | supabase/007_shared_court_booking_conflicts.sql |
| 20261123135746 | shared_coach_player_schedule_sync | supabase/20261123141000_shared_coach_player_schedule_sync.sql |
| 20261124153837 | coach_player_realtime_sync_and_security | supabase/migrations/20261124170000_coach_player_realtime_sync_and_security.sql |
| 20261124161415 | personalized_player_and_club_notifications | supabase/migrations/20261124173000_personalized_player_and_club_notifications.sql |
| 20261125071502 | enforce_30_minute_private_booking_lead_time | supabase/migrations/20261125090000_enforce_30_minute_private_booking_lead_time.sql |
| 20261125072513 | fix_push_subscription_registration_rls | supabase/migrations/20261125110000_fix_push_subscription_registration_rls.sql |
| 20261125111008 | align_coach_b_booking_blocks_with_season | supabase/migrations/20261125140000_align_coach_b_booking_blocks_with_season.sql |
| 20261126105836 | integrate_coach_a_annual_group_schedule | supabase/20261123143500_integrate_coach_a_annual_group_schedule.sql |
| 20261127162711 | enforce_booking_rules_and_linked_schedule_access | supabase/migrations/20261127162922_enforce_booking_rules_and_linked_schedule_access.sql |
| 20261127214936 | shared_club_court_capacity | supabase/migrations/20261127230000_shared_club_court_capacity.sql |
| 20261127221529 | shared_activity_and_coach_series | supabase/migrations/20261127233000_shared_activity_and_coach_series.sql |
| 20261202121142 | harden_coach_referral_rpc_wrappers | supabase/migrations/20261202133000_harden_coach_referral_rpc_wrappers.sql |
| 20261202121631 | capacity_aware_private_booking_requests | supabase/migrations/20261202155815_capacity_aware_private_booking_requests.sql |
| 20261202122235 | group_courses_count_courts_without_assignment | supabase/migrations/20261128110908_group_courses_count_courts_without_assignment.sql |
| 20261202150657 | remove_duplicate_half_hour_booking_guard | supabase/migrations/20261202150000_remove_duplicate_half_hour_booking_guard.sql |
| 20261202150853 | canonical_private_booking_date_guard | supabase/migrations/20261202151000_canonical_private_booking_date_guard.sql |
| 20261204072956 | reliable_push_delivery_and_reminders | supabase/migrations/20261204090000_reliable_push_delivery_and_reminders.sql |
| 20261208140601 | notify_player_on_video_analysis_transfer | supabase/migrations/20261208153000_notify_player_on_video_analysis_transfer.sql |
| 20261209161734 | message_content_push_notifications | supabase/migrations/20261209161808_message_content_push_notifications.sql |
| 20261209174736 | complete_booking_trigger_validation | supabase/migrations/20261209175205_complete_booking_trigger_validation.sql |
| 20261209192957 | sync_coach_weekly_availability | supabase/migrations/20261209203000_sync_coach_weekly_availability.sql |
| 20261216174334 | coach_season_reset_from_scratch | supabase/migrations/20261216190000_coach_season_reset_from_scratch.sql |
| 20261216203100 | allow_private_bookings_during_school_holidays | supabase/migrations/20261216120000_allow_private_bookings_during_school_holidays.sql |
| 20261216210500 | 20261216210000_allow_court_four_during_child_stages | supabase/migrations/20261216210000_allow_court_four_during_child_stages.sql |
| 20261217235550 | private_coach_profile_photos | supabase/migrations/20261218100000_private_coach_profile_photos.sql |
| 20261217235620 | fix_private_coach_photo_filename_validation | supabase/migrations/20261218101500_fix_private_coach_photo_filename_validation.sql |

## 3. Candidats sémantiques, non confirmés

Six autres entrées ont un fichier local dont le nom est proche, sans correspondance exacte. Le score de nom ne prouve pas l'équivalence SQL.

| Version du registre | Nom distant | Fichier local candidat |
|---|---|---|
| 20261119074323 | harden_multi_coach_access_and_sharing_compatible_view_order | supabase/migrations/20261116211000_harden_multi_coach_access_and_sharing.sql |
| 20261119074341 | use_invoker_views_and_guard_player_access_compatible_notes_table | supabase/migrations/20261116212000_use_invoker_views_and_guard_player_access.sql |
| 20261119074347 | revoke_anon_evaluation_column_access_compatible_notes_table | supabase/migrations/20261116212500_revoke_anon_evaluation_column_access.sql |
| 20261125171927 | preprod_move_privileged_rpcs_to_private | supabase/20261123153000_move_privileged_rpcs_to_private_schema.sql |
| 20261127215642 | shared_club_court_capacity_final_review | supabase/migrations/20261127230000_shared_club_court_capacity.sql |
| 20261202123129 | enforce_booking_half_hour_start | supabase/migrations/20261128064928_enforce_half_hour_booking_start_times.sql |

## 4. Entrées sans source locale identifiée

| Version | Nom enregistré |
|---|---|
| 20261115185403 | secure_rpc_and_fix_booking_profile_policies |
| 20261115185614 | secure_player_views_with_invoker_rls |
| 20261115185629 | make_profile_role_immutable |
| 20261124090809 | add_push_subscriptions |
| 20261124091127 | enqueue_push_notifications |
| 20261124091202 | secure_vapid_secret_access |
| 20261125165403 | planning_agent_read_only_suggestions |
| 20261125165409 | planning_agent_read_only_suggestions |
| 20261125165452 | planning_agent_invoker_security |
| 20261125165515 | planning_agent_profile_role_rls_fix |
| 20261125165735 | planning_agent_align_zone_b_holidays |
| 20261125171756 | preprod_restore_missing_app_schema |
| 20261125171806 | preprod_fix_player_color_palette |
| 20261125171946 | preprod_align_constraints_and_default_grants |
| 20261125172005 | preprod_fix_restored_table_grants |
| 20261125172047 | preprod_tighten_participant_rls |
| 20261125172327 | preprod_finish_fk_indexes_and_push_rls |
| 20261126104055 | planning_agent_use_shared_occupancy_only |
| 20261127215156 | capacity_guard_fix_test_only |
| 20261127215236 | capacity_rpc_cast_test_fix |
| 20261127215309 | capacity_same_coach_guards_test_only |
| 20261127215719 | capacity_confirmed_counts_test_only |
| 20261127215743 | capacity_rpc_invoker_wrapper |
| 20261127215830 | capacity_b_only_confirmed_counts |
| 20261202111339 | enforce_private_booking_school_holidays_and_coach_absences |
| 20261202121314 | enforce_private_booking_school_holidays_and_coach_absences |
| 20261202121426 | correct_zone_b_return_dates_and_easter_collective_guard |
| 20261202122921 | get_player_other_coach_occupancy |
| 20261205071417 | restore_player_card_settings_and_secure_coach_access |
| 20261205102507 | allow_coach_a_children_collective_days |
| 20261205103018 | restore_collective_weekday_constraint_before_schedule_confirmation |
| 20261205115513 | allow_margaux_monday_shared_plateau_split |
| 20261205115531 | allow_margaux_monday_split_first_half |
| 20261205115551 | allow_margaux_monday_split_series |
| 20261205115612 | restore_coach_b_schedule_validators |
| 20261209215322 | repair_player_card_settings_legacy_columns |
| 20261209215336 | remove_legacy_integer_player_card_rpc |
| 20261209215456 | align_remaining_coach_role_and_booking_triggers |
| 20261211083057 | add_player_card_tennis_identity_fields |
| 20261216160116 | align_test_constraints_with_production_20261216 |
| 20261216160125 | align_test_player_color_palette_with_production_20261216 |
| 20261216160340 | align_test_booking_schedule_and_player_card_rpcs_with_production_20261216 |
| 20261216160441 | sync_test_function_definitions_with_production_20261216 |
| 20261216160455 | align_test_function_execute_grants_with_production_20261216 |
| 20261216160737 | move_player_card_definer_into_private_schema_20261216 |
| 20261216161127 | align_test_notification_and_shared_occupancy_indexes_cron_20261216 |
| 20261216161139 | align_test_player_lookup_indexes_with_production_20261216 |
| 20261217163030 | revoke_public_execute_from_trigger_functions_20261217 |
| 20261217171403 | revoke_remaining_trigger_only_function_execute_20261217 |
| 20261219125759 | atomic_group_series_creation_and_coach_schedule_identity |
| 20261219130804 | group_series_creation_idempotency |
| 20261219130943 | group_course_creation_idempotency |
| 20261219131347 | restore_group_series_creation_idempotency |

Plusieurs entrées portent explicitement le préfixe `preprod_` ou `planning_agent_` ; elles peuvent correspondre à des corrections propres à la préproduction ou à un travail de l'agent de planning. Les quatre migrations du 19/12/2026 qui concernaient la création atomique et l'idempotence des séries/séances ont depuis été retrouvées dans la branche de la PR #218 ; elles restent absentes de `main` tant que cette PR n'est pas fusionnée.

## 5. Contrôle en lecture seule des quatre migrations du 19 décembre

Le registre distant contient :

- `20261219125759 atomic_group_series_creation_and_coach_schedule_identity`
- `20261219130804 group_series_creation_idempotency`
- `20261219130943 group_course_creation_idempotency`
- `20261219131347 restore_group_series_creation_idempotency`

Les quatre sources ont été retrouvées dans la PR #218 (`feat/coach-managed-group-courses`, tête `a1d4e94aa1530e29aa7f77b76e615fb96fdd70b2`) :
- `20261219125759_atomic_group_series_creation_and_coach_schedule_identity.sql` (fichier renommé et enrichi) ;
- `20261219130804_group_series_creation_idempotency.sql` ;
- `20261219130943_group_course_creation_idempotency.sql` (marqueur de compatibilité sans opération SQL) ;
- `20261219131347_restore_group_series_creation_idempotency.sql`.

La PR #218 est ouverte, en brouillon et non fusionnée. Ses trois workflows observés ont réussi, mais la PR est actuellement signalée non mergeable ; aucun merge n'a été tenté. Ces quatre fichiers ne sont donc pas encore dans `main`.

La définition actuelle de `public.create_group_course_series_with_sessions(p_request_id, p_series, p_sessions)` a été lue dans la base de préproduction. Elle vérifie la session coach et l'identifiant de tentative, crée la série et ses séances, puis traite une répétition de la même tentative en recherchant la série existante et en comparant son contenu. Une réutilisation de la clé avec un contenu différent est rejetée. Le code de la migration finale retrouvée dans la PR #218 correspond à cette logique.

Le schéma actuel expose également :
- `group_course_series.creation_request_id` ;
- un index unique partiel `(coach_id, creation_request_id)` lorsque l'identifiant n'est pas nul ;
- un index unique partiel `group_sessions(series_id, session_date)` lorsque la série n'est pas nulle.

Cela confirme la présence des mécanismes d'idempotence dans le schéma préproduction actuel. Cela **ne permet pas** d'attribuer chaque objet à un fichier ou à une version précise, ni de reconstituer le SQL original de ces quatre migrations. Le code SQL de la fonction a été inspecté en lecture seule ; aucun test de création ou d'écriture n'a été exécuté dans cette étape.

## 6. Éléments historiques qui confirment le risque de décalage de versions

L'historique Git comporte déjà des corrections explicites de version de migration :
- PR #187 : alignement du fichier `use_stable_coach_profile_ids_for_schedule_guards` sur la version enregistrée en production `20261217110341`, en précisant que la préproduction ne l'avait pas reçue ;
- PR #211 : alignement du nom de la migration de garde d'absence coach sur la version production `20261217150540`, afin d'éviter une seconde application sous un autre horodatage.

Ces précédents confirment que les décalages de préfixes peuvent être des renommages intentionnels. Ils ne valident pas automatiquement les 40 autres couples.

## 7. Décision de sécurité et plan de reconstruction

Ne pas :
- renommer en masse les fichiers SQL pour faire correspondre les numéros du registre ;
- lancer `supabase migration repair`, `db push` ou `db reset` sur la préproduction ou la production pour résoudre le décalage ;
- rejouer les quatre migrations du 19 décembre ;
- inventer le SQL source à partir de la seule définition actuelle du schéma.

Avant un bootstrap local fidèle, établir pour chacune des 230 versions :
1. le fichier SQL source exact, ou la preuve qu'il s'agit d'une migration propre à un environnement ;
2. le commit Git qui contient ce fichier ;
3. son contenu et idéalement son hash ;
4. la relation de dépendance avec les autres migrations ;
5. le statut de la migration dans le projet cible (préproduction ou production).

Priorité : préserver les quatre sources retrouvées dans la PR #218 et vérifier leur cohérence avec la base préproduction, sans fusionner automatiquement la PR. Ensuite, documenter les 40 candidats par nom et vérifier leurs contenus. Les 49 entrées restantes doivent être qualifiées une à une.

**Conclusion :** les quatre sources du 19/12/2026 ont été retrouvées dans une PR distincte, mais elles ne sont pas encore dans `main`. Le dépôt dispose donc d'une source candidate pour ces changements ; la chaîne globale de traçabilité reste incomplète pour les 49 autres entrées non rapprochées. Aucun changement distant, merge ou déploiement n'a été effectué.


### Précaution spécifique à la migration 20261219125759

Le fichier retrouvé initialise les préférences `coach_schedule_type` des profils de test à partir de deux adresses e-mail de comptes de test, puis les gardes runtime utilisent la relation stable `coach_settings.coach_id`. Cette initialisation par e-mail est explicitement décrite comme une étape pour les profils TEST existants. Elle ne doit pas être promue telle quelle en production sans vérifier les UUID réels des coachs et adapter la migration à l'environnement cible. La présence de cette logique dans la PR #218 est une raison supplémentaire de ne pas fusionner ou déployer automatiquement.


### Vérification finale de l'état courant en préproduction (lecture seule)

- La fonction exposée est bien `public.create_group_course_series_with_sessions(p_request_id uuid, p_series jsonb, p_sessions jsonb)` et `prosecdef=false` (SECURITY INVOKER).
- La table temporaire `public.group_course_creation_requests` n'existe plus.
- Les préférences des coachs actifs contiennent exactement un `coach_a` et un `coach_b`.

Ces observations sont cohérentes avec la migration finale retrouvée dans la PR #218 et avec la séparation des identités de planning. Elles restent des contrôles d'état, pas un test de concurrence ou un essai d'écriture. Aucun enregistrement n'a été modifié.


## 8. Complément de rapprochement production / préproduction — 19/12/2026, 17 h 25 (Europe/Paris)

Un nouveau contrôle **en lecture seule** du registre Supabase a été effectué sur les deux projets :

| Contrôle | Préproduction `whyylgiscrpqoahdzdkv` | Production `hniguulywwoakfqfxgrh` |
|---|---:|---:|
| Entrées du registre Supabase | 230 | 195 |
| Fichiers sous `supabase/migrations/` dans la branche auditée | 182 | 182 |
| Versions ayant un fichier avec le même préfixe exact | 131 | 105 |
| Versions sans préfixe exact dans ce dossier | 99 | 90 |

Le dossier horodaté `supabase/migrations/` contient 182 fichiers suivis sur la branche auditée. Les scripts historiques placés directement sous `supabase/` sont comptés séparément et ne doivent pas être confondus avec ces 182 fichiers.

Les 99 entrées préproduction sans préfixe exact restent classées selon l'analyse précédente : 40 candidats au même nom normalisé, 6 candidats sémantiques, 4 sources retrouvées dans la PR #218 et 49 entrées sans source fiable identifiée. Pour la production, les 90 entrées sans préfixe exact n'ont pas encore été classées individuellement ; les 40/6/4/49 de la préproduction ne doivent pas être transposés à la production sans rapprochement propre.

### État des PR après correction du conflit

- PR #218, branche `feat/coach-managed-group-courses`, tête `cfe8f79056e45cf563a098f7ccd295cd0ff0482d` : ouverte, en brouillon, non fusionnée et signalée mergeable par GitHub après alignement de la ligne conflictuelle de `src/views/pages.js`.
- Les workflows `Coach In tests`, `Coach In automated tests` et `Coach In QA campaign` sur cette tête sont tous terminés avec succès, y compris les tests navigateur Chromium et WebKit iPhone.
- PR #219 reste ouverte, en brouillon et non fusionnée. Ses tests Node et navigateur observés sont réussis. Le workflow de sauvegarde sur pull request valide le YAML et le script d'export, mais saute volontairement la sauvegarde/restauration ; il ne constitue donc pas une exécution réelle de pgTAP.

Aucun merge, déploiement, replay de migration ou changement de schéma/données sur Supabase n'a été effectué pendant ce contrôle. La reconstruction locale fidèle reste bloquée tant que les sources manquantes et l'ordre complet ne sont pas établis. La prochaine étape sûre est de qualifier séparément les 90 versions production sans préfixe exact et de rechercher les sources des 49 entrées préproduction non rapprochées, sans renommer ni rejouer de migration.


### Précision sur le périmètre des fichiers de production

Le comptage précédent de 105 correspondances exactes / 90 sans préfixe exact porte uniquement sur le dossier `supabase/migrations/` (182 fichiers). Un contrôle complémentaire de l'arbre Git complet sous `supabase/` trouve 211 fichiers SQL au total, dont 2 fichiers de test/rollback ; les 209 autres sont les sources SQL hors ces deux catégories.

En incluant aussi les scripts historiques placés directement sous `supabase/`, le registre production de 195 versions présente **111 correspondances de préfixe exact** et **84 versions sans préfixe exact**. Les deux vues ne se contredisent pas : six correspondances supplémentaires se trouvent hors de `supabase/migrations/`. Ce résultat reste un rapprochement de noms et de versions, pas une comparaison de hash ou de contenu SQL.


## 9. Récupération des 49 sources depuis le registre Supabase — 19/12/2026

Une inspection en lecture seule de la table `supabase_migrations.schema_migrations` a révélé que le registre conserve aussi le tableau `statements`, pas seulement les versions et les noms.

Résultat pour les **49 migrations préproduction** qui n'avaient pas de source fiable dans l'arbre Git audité :

- **49/49** possèdent un tableau `statements` non vide ;
- **336 721 caractères** de SQL ont été récupérés ;
- 49 copies d'archives ont été ajoutées dans `supabase/recovered_registry/` ;
- les copies portent le suffixe `.sql.recovered.txt`, hors du dossier CLI `supabase/migrations/` et ne sont donc pas des migrations exécutables par la CLI ;
- avant commit, les identifiants spécifiques à l'environnement ont été masqués : 1 JWT et son jeton Bearer, 5 UUID, 20 adresses e-mail et les références de projet détectées.

**Correction importante du diagnostic précédent :** les 49 migrations n'étaient pas irrécupérables. Elles étaient absentes du dépôt, mais leur SQL était encore stocké dans le registre de préproduction. Les archives sont des copies de travail expurgées, pas des sources canoniques byte-à-byte : elles doivent être comparées aux candidats Git et aux fonctions/tables actuelles avant tout usage. Elles ne doivent pas être rejouées sur un projet distant.

Le registre complet comporte par ailleurs 8 migrations sans tableau `statements` non vide (versions du 09–10/12/2026). Aucune de ces 8 entrées ne fait partie des 49 archives récupérées. Leur source doit être retrouvée dans l'historique Git ou reconstituée à partir des états historiques, sans prétendre qu'un dump actuel est le SQL original.

Le manifeste détaillé et la liste des 49 archives sont dans `supabase/recovered_registry/README.md`.


## 10. Récupération des sources de production — 19/12/2026

Le même contrôle a été effectué sur le registre production `hniguulywwoakfqfxgrh`. Parmi les 30 versions sans préfixe exact et sans fichier de même nom normalisé dans l'arbre Git audité :

- **30/30** possèdent un tableau `statements` non vide ;
- **76 629 caractères** de SQL ont été récupérés ;
- 30 copies d'archives ont été ajoutées sous `supabase/recovered_registry/production/` ;
- les copies sont expurgées et suffixées `.sql.recovered.txt`, donc hors du chemin des migrations Supabase CLI ;
- les redactions couvrent 1 JWT et son jeton Bearer, 6 UUID, 4 adresses e-mail et la référence du projet production lorsqu'elle apparaît.

Ces 30 sources sont maintenant récupérables comme archives de travail, mais certaines sont explicitement des migrations `prod_compat` ou des ajustements propres à l'environnement. Elles ne doivent pas être intégrées au manifeste canonique sur la seule base du nom.

### Bilan corrigé des sources absentes de l'arbre Git

- Préproduction : les 49 sources sans fichier local fiable ont toutes été récupérées depuis le registre ; 49/49 avec SQL.
- Production : les 30 sources sans fichier local fiable ou candidat de même nom ont toutes été récupérées depuis le registre ; 30/30 avec SQL.
- Les 54 versions production restantes sans préfixe exact ont un candidat local de même nom normalisé ; leur équivalence doit être établie par comparaison de contenu.
- Huit versions du registre (communes aux deux projets) n'ont aucun tableau `statements` non vide. Elles ne font pas partie des 49/30 sources récupérées et restent à retrouver dans l'historique Git ou à reconstituer séparément.

Les archives sont expurgées : elles ne sont pas byte-à-byte identiques aux tableaux distants et ne doivent pas être exécutées. Le manifeste est dans `supabase/recovered_registry/README.md`.


## 10. Récupération des sources manquantes du registre de production — 19/12/2026

La même lecture du registre a été effectuée en production, sans modification de données ni de schéma.

- 30 migrations sans fichier à préfixe de version exact ni candidat de même nom normalisé ont été identifiées.
- **30/30** possèdent un tableau `statements` non vide.
- **76 629 caractères** de SQL ont été archivés dans `supabase/recovered_production_registry/`.
- Les fichiers ont le suffixe `.sql.recovered.txt` et sont hors du dossier des migrations CLI.
- Les identifiants propres à l'environnement détectés ont été expurgés avant commit.

Ces copies constituent des archives de travail expurgées et ne sont pas les originaux byte-à-byte. Elles ne doivent pas être rejouées sur aucun projet. Voir `supabase/recovered_production_registry/README.md`.

**État actualisé du rapprochement :** pour les 195 entrées du registre de production, 111 ont un fichier à préfixe de version exact dans l'arbre SQL audité ; 54 autres ont un candidat au nom normalisé identique ; les 30 restantes ont maintenant une copie SQL archivée depuis le registre. Ces trois catégories ne prouvent pas à elles seules l'équivalence sémantique ou byte-à-byte. La validation doit comparer le SQL, les dépendances, les objets actuels et les éventuelles valeurs expurgées.


## 11. Finding de sécurité — clé privée VAPID dans l'historique de migration

Une revue ciblée du SQL de la migration de production `20261124150928_enable_production_web_push_delivery` a détecté une valeur privée fournie en littéral à `vault.create_secret`.

Vérification en lecture seule :
- la valeur extraite du registre de migration de production correspond à la valeur actuellement stockée dans `vault.decrypted_secrets` sous `coach_in_vapid_private_key` ;
- la même valeur n'a pas été retrouvée dans les statements du registre de préproduction ;
- les deux copies d'archives de cette migration ont été corrigées et le littéral a été remplacé par `REDACTED_VAPID_PRIVATE_KEY`.

**Risque :** la clé privée VAPID active est présente dans l'historique SQL de production. Il faut considérer ce secret comme exposé dans le périmètre d'accès au registre de migrations et planifier sa rotation.

**Aucune rotation n'a été effectuée.** Je n'ai modifié ni le secret Vault, ni la clé publique VAPID, ni les abonnements push, ni les Edge Functions. Une rotation coordonnée devra vérifier les variables et le code qui utilisent la clé publique, puis anticiper la réinscription éventuelle des navigateurs. La migration historique en base ne doit pas être réécrite.


## 11. Comparaison des candidats de même nom — 19/12/2026

Les tableaux `statements` des registres distants ont été comparés aux fichiers SQL locaux candidats. La comparaison supprime les commentaires et espaces SQL, puis compare les flux de jetons en conservant les littéraux, identifiants, opérateurs et ponctuation. Elle vérifie une identité lexicale, mais ne remplace pas un parseur PostgreSQL ni une revue de dépendances.

| Projet | Candidats même nom | Flux de jetons identiques | Différents |
|---|---:|---:|---:|
| Préproduction | 40 | 32 | 8 |
| Production | 54 | 47 | 7 |

- Les **8 divergences préproduction** et les **6 candidats sémantiques** ont été archivés depuis le registre sous `supabase/recovered_registry/preprod_divergent/`.
- Les **7 divergences production** ont été archivées sous `supabase/recovered_registry/production_divergent/`.
- Pour la version production `20261217235303 update_coach_profile_securely`, deux fichiers locaux candidats existent ; les deux ont le même flux de jetons que le registre.
- Les huit versions sans `statements` non vide (communes aux deux projets) possèdent chacune un fichier local avec le préfixe de version exact.

### Bilan de traçabilité

Les 99 versions préproduction sans préfixe exact sont maintenant couvertes par 40 candidats de même nom (dont 32 identiques et 8 divergents), 6 candidats sémantiques archivés, 4 sources de la PR #218 et 49 sources récupérées depuis le registre. Les 84 versions production sans préfixe exact sont couvertes par 54 candidats de même nom (dont 47 identiques et 7 divergents) et 30 sources récupérées depuis le registre.

Il reste à examiner les **21 paires candidates divergentes** pour décider quelle version doit être considérée comme canonique et si les fichiers locaux ont été enrichis, modifiés ou ont divergé après application. Les archives sont expurgées et ne sont pas exécutables. Aucun renommage, replay, merge ou déploiement n'a été effectué.
