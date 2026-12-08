# Hotfix #1253 — Harnais IA Assistant Entreprise
Baseline main 288e9af4e73cffe8c12419818a70b696cc9c3920. Périmètre approuvé : quatre maquettes desktop/mobile, refonte UX uniquement, version patch 1.27.1. Réutilisation du composer, du Dialog, des services existants, des tokens, dictionnaires FR/EN et confirmations du Radar. Aucun nouveau service ou contrôle d'accès, aucune migration.

## Recette propriétaire (à exécuter après CI)
- Desktop : ouvrir l'assistant, réduire/agrandir le rail, nouvelle conversation, rechercher, filtrer épinglées/archives, projets et actions existants ; accès Sources/Historique/Usage/Paramètres. Vérifier une conversation existante, rédaction, arrêt, mémoire, sources, outils, ouverture Studio.
- Mobile : ouvrir le menu, naviguer entre rubriques et retourner au chat ; clavier et boutons visibles à 320/360/375/390/414/768/1024/1440 px, zoom 200 %, thèmes et FR/EN.
- Paramètres : vérifier catégories, valeurs serveur, changement puis annulation, sauvegarde autorisée, droits lecture seule, erreur et réessai ; Radar : état, confirmation, lecture et révocation.
- Non-régression : Chatbot personnel et autres modules ; aucune nouvelle action ERP.

Rollback : revert via PR. Production seulement depuis main après CI et OWNER_E2E. D2-01/02/07 concernés, D2-03..06 sans impact métier. Preuves CI à reporter dans la PR ; ne pas assimiler maquettes à une recette.

Correction recette CI : à 320 px le header ERP interceptait le bouton de retour. Le viewport immersif entreprise réserve les hauteurs mesurées du chrome supérieur/inférieur, avec mesures mises en cache lors des changements de taille (ResizeObserver) et nettoyage au démontage, sans mesure sur le scroll VisualViewport, sans changer le chatbot personnel. Le sélecteur de dimensionnement cible directement le workspace entreprise, pas le dock agent. Le scénario conserve le clic réel et vérifie les limites du viewport.

La recette de régression CI #295 impose la conservation explicite de la géométrie VisualViewport historique hors espace entreprise : le mode personnel/collaborateurs conserve ses affectations initiales ; seul le mode entreprise réserve le chrome ERP. Aucun test assoupli. Le runner CI complet run-regression-qa-ci.mjs est requis en plus de pnpm qa:regression.
