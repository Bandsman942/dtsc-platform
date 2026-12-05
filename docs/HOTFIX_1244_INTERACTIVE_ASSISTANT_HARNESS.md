# Hotfix #1244 — harnais IA et Rich Response Engine

Base main vérifiée : `3f4474b828fe3e9862d8d925fba8c3b967848305` (merge #1248, Production release success).
Statut : développement, NON certifié. Aucun déploiement de branche.

## Inventaire
- Les deux harnais possèdent déjà projets, recherche de titres, épinglage, archives, préférences serveur modèle/effort/sources, export Markdown et rendu Streamdown.
- L'Assistant Entreprise possède déjà édition/suppression des messages, sources indexées et feedback serveur ; ne pas dupliquer ces historiques.
- Tranche initiale : lecteur UTF-8 partagé, arrêt local explicite, abort à la navigation/démontage, garde des réponses tardives, brouillons mémoire par conversation. Aucun nouveau modèle Prisma. Pas d'auto-retry après interruption, aucun état fournisseur inventé. Les routes transmettent déjà req.signal ; l'ack serveur d'arrêt reste à certifier.

## Suite obligatoire avant OWNER_E2E
- Protocole typé négocié et rétrocompatible, événements issus de véritables exécutions, annulation/reprise avec reçus serveur, variantes et édition/régénération autorisées.
- Rich Response Engine borné et validé : tableaux, graphiques, KPI, diagrammes, chronologies, math, code, calendriers, cartes métier, formulaires/confirmations, alertes, comparateurs, aperçu. Aucun outil/action issue du texte non fiable.
- Panneaux responsive, sources prouvées, fichiers/images/dictée selon capacités et politique, isolation et validation des pièces jointes.
- Contrat Design 2.0 D2-01..D2-07 : primitives existantes, FR/EN, clair/sombre, 320–1440, clavier, précision/devise et exports fidèles sans agrégation inventée.
- Recette réelle des deux assistants, non-régression, RBAC, isolation, erreurs, interruptions et réconciliation. L'E2E propriétaire est obligatoire avant fusion.
- Les artefacts éditables avancés et Deep Research restent #1245 ; intelligence métier avancée #1246.

## Preuves initiales
QA lecteur UTF-8/abort ajoutée à la gate de régression. Exécution CI et validation navigateur restent NOT_EXECUTED au moment du commit. Aucun nouveau secret ni migration. Rollback par PR revert conforme à la gouvernance.

## Extension Mes collaborateurs — OWNER 05/12/2026 (PR #1249)

L'ancien rail de pièces jointes en position absolue chevauchait l'action IA. La mise en forme occupait une ligne même fermée et les plafonds de hauteur étaient concurrents. Le tableau dans un rail horizontal était forcé à 100%, comprimant les mots.

- Pièce jointe, brouillon privé, formatage, IA et vocal/envoi dans le flux normal, cibles distinctes nommées ; formatage dépliable horizontalement.
- Zone initiale d'une ligne, croissance plafonnée à 144px, scroll interne au-delà, retour à la taille initiale au vidage, adaptation à la largeur et conservation des contrats clavier/IME.
- Tableaux à largeur intrinsèque et colonnes lisibles dans un rail local, sans changement de contenu, d'API ni de RBAC.
- QA #295 et recette navigateur Rich Messenger renforcées pour la géométrie des actions, le plafond de saisie, le scroll horizontal local et le viewport. CI, mobile tactile réel, direct/groupe, FR/EN, clair/sombre, fichier et IA : NOT_EXECUTED.
- Version candidate 1.25.0 (minor exigé pour feat depuis 1.24.9). Aucun déploiement ni migration. Le reste du Hotfix 2 demeure ouvert.
