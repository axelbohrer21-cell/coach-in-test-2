# Campagne QA — actualisation des disponibilités de réservation

Cette branche reprend exactement le contenu de la PR de correction de l'actualisation des disponibilités et déclenche la campagne automatisée sur une branche QA isolée.

Périmètre :
- tests métier Node 20 et 22 ;
- vérification de syntaxe JavaScript ;
- parcours E2E Chromium et WebKit/iPhone ;
- recalcul immédiat des terrains et durées lorsque le joueur change la date ou l'heure ;
- conservation de la sélection quand le créneau reste valide.

Aucune base réelle, aucun compte réel et aucune réservation réelle ne sont utilisés.
