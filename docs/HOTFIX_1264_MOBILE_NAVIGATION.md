# Hotfix #1264 — navigation et retour iOS

Base vérifiée : `2db57585d4f0b7d3083fdcb9cf5f3ccdffa6d10f`. Version candidate 1.28.1. Issue #1264, priorité P1, impact high.

## Contrat
- Les groupes du registre existant conservent ordre, destinations, droits et i18n. Les sous-groupes non vides sont rendus sans interaction préalable; les avantages relationnels restent conditionnés au resolver existant.
- Variante launcher de ModuleNavigationGrid; autres consommateurs conservent leur variante carte. Trois colonnes sous 360 px, quatre dès 360 px, davantage sur desktop; libellés complets, focus visible, accents décoratifs stables.
- ModuleSection : fermeture locale inchangée, dock sticky en bas sur mobile, safe areas, haut sur desktop. Le retour contextuel des pages ordinaires reste en bas à gauche au-dessus de la navigation, ou plus bas quand celle-ci est masquée. Les sections ouvertes et la saisie au clavier masquent le retour global pour prévenir les conflits. Aucune modification de RBAC, schéma, API, paiement, module ERP ni polling.
- D2-01/02 concernés : densité, focus, responsive, safe areas. D2-03 à D2-06 non concernés : aucune donnée ni export modifié. D2-07 : QA automatique et OWNER_E2E distinctes.

## QA obligatoire
- Quality gates : governance, Prisma generate/migration, type-check, lint, responsive, standard experience, regression, build, SemVer. Test ciblé : `tests/e2e/issue-1264-mobile-navigation.spec.mjs` sur environnement isolé, Chromium/WebKit si disponibles. Aucun résultat déclaré sans exécution.
- OWNER_E2E : sur iPhone Safari et PWA, Android et desktop : ouvrir chacun des quatre groupes; vérifier icônes visibles, aucune case vide, droits d'un membre vs admin, FR/EN, clair/sombre, 320/360/375/390/414/768/1024/1440 px, zoom 200 %, focus. Ouvrir Entreprise → Abonnement → Renouvellement entreprise; défiler, utiliser Retour depuis le dock, vérifier fermeture locale et retour au groupe. Ouvrir un formulaire, vérifier clavier et confirmation de sortie; comparer le hub flottant, deep link, retour et scroll. Vérifier aussi Support et DTSC interne si autorisé.

## Régression #783 et preuve navigateur
La QA historique de découvrabilité contrôlait la forme de l'ancien bloc d'actions. Elle vérifie désormais l'insertion conditionnelle du raccourci résolu dans le sous-groupe COMPANY, sa transmission au launcher et le lien canonique responsive. Aucun contrôle d'autorisation supprimé. Le test navigateur utilise le propriétaire ERP synthétique (pas le compte personnel non membre) et est branché sur la gate authentifiée pour les PR area:mobile en Chromium et WebKit. Il vérifie la présence du raccourci canonique et la zone réellement cliquable du retour, avant et après scroll. La recette sur iPhone physique reste distincte.

## Réconciliation de la recette #657
Les scénarios mobile sombre FR et desktop clair EN de #657 vérifient désormais la grille ERP_ENTRY directement visible, l'absence d'accordéon, les trois sous-groupes canoniques et l'unique entrée catalogue ERP avec son libellé, son href et sa destination inchangés. Aucun contrôle de non-duplication du catalogue ni de débordement n'est supprimé. Sur 0710c76b, Quality et Migration réussies, la recette ciblée Chromium/WebKit réussie; l'ancien sélecteur summary de #657 échouait. La nouvelle CI doit confirmer les preuves sur le commit courant.

## Isolation du budget d'authentification CI
Sur 0710c76b, les 18 tests ciblés (9 Chromium + 9 WebKit) et les 3 tests Rich Messenger ont réussi. Le neuvième appel de connexion prévisible sur le même runner (2 appels navigation + 4 Rich Messenger/runtime + 3 Studio) a échoué dans QA1255 avant le rendu Studio; la limite réelle est de huit tentatives par IP sur quinze minutes. Le statut HTTP exact n'est pas présent dans les logs. La CI rétablit le budget Redis jetable après la suite mobile et avant Rich Messenger, sous garde stricte CI, endpoints locaux, base synthétique et jeton du run. Aucun changement du rate limiter, aucune remise à zéro de Redis de production, aucun test ignoré. La CI doit confirmer le diagnostic sur le nouveau SHA.

## Livraison / rollback
Aucune preview ni déploiement feature; attendre CI verte et validation explicite du propriétaire. Revert de la PR si nécessaire, aucune migration ou donnée à restaurer. Recalculer SemVer si main avance.
