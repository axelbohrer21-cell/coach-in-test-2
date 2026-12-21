# Coach In — architecture de suivi du squelette — cible opérationnelle 30 i/s

Date : 21 décembre 2026  
Statut : architecture technique initiale, intégration progressive à réaliser  
Branche : `feature/video-analysis-20s-targeted`

## Décision validée

- Cadence opérationnelle actuelle : **30 détections de pose demandées par seconde**. Le profil 50 i/s reste disponible pour un benchmark ultérieur.
- 30 i/s est le réglage actif ; 50 i/s n'est pas activé par défaut et ne sera envisagé qu'après validation sur iPhone.
- La priorité reste la continuité et la fiabilité du squelette, pas le nombre affiché.
- Aucun squelette ne doit être dessiné pendant une perte de suivi, une sortie de cadre ou une détection insuffisante.
- La vitesse de balle n'est pas dans le périmètre prioritaire.
- Aucune interpolation ne peut être comptée comme une détection réelle.

## Architecture en couches

```text
Vidéo locale (fichier privé, <= 20 s)
        |
        v
Décodage / horodatage des images (mediaTime)
        |
        v
Ordonnanceur de cadence (cible active 30 i/s ; profils 50/30/24)
        |
        v
MediaPipe PoseLandmarker local
        |
        v
Validation de chaque observation
  - 33 points présents
  - visibilité par articulation
  - cohérence temporelle
  - horodatage monotone
        |
        +------> état TRACKED
        |          squelette autorisé
        |
        +------> état LOW_VISIBILITY / LOST / OUT_OF_FRAME
                   squelette masqué immédiatement
        |
        v
Historique temporel brut + diagnostics de couverture
        |
        +------> événements de frappe (travail distinct)
        +------> classification coup droit/revers (preuve requise)
        |
        v
Lecture synchronisée : mediaTime -> observation valide la plus proche
        |
        v
Squelette SVG superposé à la vidéo
```

## 1. Acquisition et cadence

- Lire les timestamps réels de la vidéo, pas un compteur de frames supposé.
- Générer une grille d'échantillonnage à 30 Hz par défaut, dans la fenêtre réellement analysée.
- Ne pas analyser deux fois la même image décodée.
- Conserver les échantillons manqués comme des échecs explicites : seek, décodage, timeout ou inférence.
- Utiliser une file bornée et un seul worker d'inférence par vidéo pour éviter l'accumulation de tâches.
- Mesurer le temps de décodage et d'inférence sur l'appareil.
- Si le budget n'est pas tenu durablement, réduire la cadence réellement demandée à 30 puis 24 i/s ; ne jamais ralentir la lecture ni fabriquer des points intermédiaires.
- Enregistrer la cadence cible, la cadence réellement obtenue et la cause des baisses.

## 2. Contrat d'une observation

Chaque observation doit comporter :
- `timestamp_ms` issu de la vidéo ;
- `tracking_status` : `tracked`, `low_visibility`, `lost`, `out_of_frame`, `decode_error` ou `inference_error` ;
- `landmarks` (33 points MediaPipe uniquement si réellement retournés) ;
- visibilité individuelle des points ;
- durée d'inférence et cadence effective ;
- version du modèle et du pipeline.

Un statut autre que `tracked` ne fournit aucun squelette visible. Ne pas conserver les dernières coordonnées comme si le joueur était encore détecté.

## 3. Continuité et règles d'affichage

- Afficher le squelette uniquement pour une observation valide et suffisamment visible.
- Si le joueur sort du cadre ou si la détection échoue : masquer le squelette à la première image de lecture située dans la zone non couverte.
- Le réafficher uniquement après une nouvelle observation valide.
- Ne pas interpoler à travers un échantillon `lost`, `out_of_frame` ou `low_visibility`.
- Une interpolation visuelle très courte entre deux observations valides peut être envisagée pour l'animation, mais elle doit rester identifiée comme interpolation et ne doit jamais augmenter le taux de couverture mesuré.
- Ne jamais extrapoler avant la première observation ni après la dernière.

## 4. Synchronisation de lecture

- La vidéo est la référence temporelle.
- Préférer `requestVideoFrameCallback` et son `mediaTime` lorsque disponible.
- Pour chaque image présentée, sélectionner les observations qui encadrent ce temps.
- Vérifier les statuts des deux observations et l'absence de trou non autorisé avant tout rendu.
- Prévoir un fallback `timeupdate` / `requestAnimationFrame` sans prétendre qu'il garantit 50 mises à jour/s.
- Nettoyer les callbacks et l'overlay à la pause, au seek, à la fin et au changement de vidéo.

## 5. Mesure de qualité — critères d'acceptation

À calculer pour chaque vidéo :
- nombre d'images attendues, tentées, réellement inférées et valides ;
- cadence effective (médiane et percentiles) ;
- taux de couverture = observations valides / observations attendues ;
- plus longue interruption de suivi ;
- nombre et durée des pertes de suivi ;
- temps d'inférence p50/p95 ;
- nombre d'images sautées et motifs.

Ne pas annoncer « suivi continu » sur la seule base de la cadence demandée. La validation doit s'appuyer sur les données réelles.

## 6. Dégradation contrôlée

1. Démarrer à 30 i/s. Le profil 50 i/s reste réservé aux essais comparatifs après validation.
2. Sur fenêtre glissante, mesurer la cadence effective et la latence.
3. Si la file grossit ou si la cadence effective passe sous le seuil de tenue, réduire la cible à 30 i/s.
4. Si 30 i/s ne tient pas, réduire à 24 i/s.
5. En cas de pertes de détection, ne pas compenser par interpolation ; enregistrer la perte.
6. Si le modèle ou le navigateur ne peut pas fournir une mesure fiable, afficher un état explicite plutôt qu'une animation trompeuse.

Les seuils numériques de déclenchement de la dégradation doivent être validés par benchmark sur iPhone réel avant d'être figés.

## 7. Plan de mise en œuvre

- Étape A — contrat de cadence, statuts et métriques de couverture.
- Étape B — remplacer l'échantillonnage fixe 24 Hz par un ordonnanceur horodaté 50 Hz, avec budget adaptatif.
- Étape C — rendre les pertes explicites dans l'historique et interdire l'interpolation à travers ces pertes.
- Étape D — synchroniser l'overlay sur les timestamps réellement analysés.
- Étape E — tests unitaires, tests navigateur, puis benchmark sur iPhone réel à 24/30 i/s, puis 50 i/s si les résultats le justifient.
- Étape F — seulement après validation du suivi : améliorer séparément la détection des frappes et la distinction coup droit/revers.

## Hors périmètre

- Pas de mesure de vitesse de balle.
- Pas de classification coup droit/revers sans preuve suffisante.
- Pas d'envoi de vidéo à un service d'IA externe.
- Pas de modification de la base de production, de merge ou de déploiement production dans ce jalon.
