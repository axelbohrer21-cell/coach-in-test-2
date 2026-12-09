# Coach In — état de l’audit final du 9 décembre 2026

Ce document consigne les vérifications effectuées après les correctifs de planning et de capacité. Il distingue les actions réalisées des opérations bloquées par l’absence d’un outil d’administration adapté.

## 1. Historique des migrations Supabase — non réconcilié

Inventaire lu directement sur les deux projets :

- Production `hniguulywwoakfqfxgrh` : **161** migrations enregistrées.
- Test `whyylgiscrpqoahdzdkv` : **189** migrations enregistrées.
- Noms strictement communs : **89**.
- Noms présents uniquement en Production : **72**.
- Noms présents uniquement en Test : **100**.
- Dépôt `main` : **157** fichiers de migration.

Après normalisation du préfixe horodaté des fichiers, 122 fichiers locaux ont un nom correspondant à une entrée de Production et 125 à une entrée de Test. Cinq fichiers locaux n’ont pas de correspondance par nom dans les deux historiques :

- `restrict_player_coach_unavailability_to_linked_coaches`
- `align_coach_schedule_availability_and_private_date_rules`
- `reconcile_coach_group_course_court_counts`
- `primary_coach_messaging_threads`
- `save_primary_coach_for_existing_players`

L’absence d’un nom ne prouve pas que le SQL n’a pas été appliqué : plusieurs fonctions et tables existent sous des versions ou des noms différents. Exemple vérifié : `private.get_player_coach_unavailability(uuid[])` existe dans les deux bases. La fonction de création de compte `handle_new_user()` présente toutefois des différences de comportement entre Test et Production concernant la création des liens et conversations coach/joueur.

### Décision de sécurité

Aucun `supabase db push`, aucune commande de réparation d’historique et aucune écriture directe dans `supabase_migrations.schema_migrations` n’ont été exécutés.

L’intégration Supabase disponible expose la lecture et l’application de migrations, mais pas la commande officielle `supabase migration repair`. L’exécuter via une modification SQL artisanale contournerait le mécanisme de versionnement et pourrait faire croire à tort que des migrations sont appliquées. Il faut d’abord rapprocher chaque migration locale de son effet réel dans les deux bases, puis utiliser le Supabase CLI authentifié et les commandes officielles de réparation. Les sauvegardes et un contrôle des schémas/fonctions/données doivent précéder toute écriture du journal.

**Statut : inventaire réalisé ; réparation effective bloquée par l’absence d’un environnement CLI authentifié et d’une correspondance vérifiée migration par migration.**

## 2. Fonctions Edge — test durci

Les trois fonctions Test ont été redéployées depuis les versions vérifiées de Production, avec une liste CORS adaptée au domaine de preview QA et une vérification JWT activée :

| Fonction | Version Test après intervention | JWT |
|---|---:|---|
| `analyze-tennis-video` | 16 | requis |
| `manage-coaches` | 5 | requis |
| `send-web-push` | 11 | requis |

Les origines autorisées comprennent le domaine de preview QA actuel, son alias de branche et les domaines de production déjà autorisés. Le wildcard CORS a été supprimé de ces trois fonctions Test.

La fonction Test supplémentaire `register-push-subscription` n’a pas été supprimée ni modifiée : elle n’a pas d’équivalent Production dans l’inventaire et son usage doit être évalué séparément.

Aucune fonction Production n’a été redéployée ou modifiée.

## 3. Vérifications navigateur et caméra

Le déploiement Preview QA répond en HTTP 200 et affiche le formulaire de connexion. Son endpoint de configuration pointe vers le projet Supabase Test ; l’endpoint de configuration de Production pointe vers le projet Supabase Production.

La campagne GitHub Actions du commit QA `d2bd104204b50f8314441d66bab2a2b1b42ceb94` est réussie :

- Tests métier Node 20 et Node 22 : succès.
- Tests navigateur Chromium et WebKit configuré avec le profil iPhone 13 : **26 tests réussis**.
- Les scénarios couvrent notamment connexion, création de compte joueur, séparation des rôles, navigation mobile et règles de réservation.

Cette campagne utilise un navigateur WebKit simulant un iPhone ; elle ne constitue pas un essai sur un iPhone physique et ne valide pas l’autorisation réelle de caméra, le capteur, l’enregistrement matériel ou la compatibilité des codecs propres à l’appareil.

Le site renvoie une politique de permissions autorisant la caméra pour sa propre origine (`camera=(self)`). Le code demande la caméra arrière via `getUserMedia` et utilise `MediaRecorder`, avec import vidéo en solution de repli.

**Statut : smoke tests WebKit iPhone réussis ; validation physique de la caméra Safari encore à effectuer sur un iPhone réel.**

## Protection des environnements

- Aucun compte, lien coach/joueur, réservation ou historique de joueur n’a été modifié dans le cadre de cet audit.
- Les déploiements des trois Edge Functions ont ciblé uniquement le projet Supabase Test.
- La Production Vercel reste sur le commit `94585b86e35444ed47cc401f643e934a2b9a6ce1`.
