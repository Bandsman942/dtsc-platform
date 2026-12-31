# Gaming — encaissement, feedback HTTP et convergence Design 3.0 (#985)

Base 7aa690603a53c89fd30b3ef0df4cf8d0d27e11c1. Reprise ciblée de #987 sans restaurer l'ancien arbre. Scope : feedback checkout et style de cette surface, pas refonte complète des autres modules Gaming. #938 demeure le programme transverse de migration.

## Recette OWNER_E2E

- Deux entreprises Gaming et deux profils réellement autorisés/limités. Tester création, approbation, encaissement et remboursement dans un environnement de test, téléphone et ordinateur, FR/EN, clair/sombre, clavier et focus.
- Simuler les refus 400/401/403/409/422/429/500, saisies requises et montant supérieur au solde. Le refus ne déclenche aucun succès, conserve le formulaire et annonce une erreur contextualisée, même après tentative répétée. Aucun détail technique ni donnée sensible n'est affiché.
- Après POST/PATCH confirmé, simuler le seul GET échoué : confirmation de l'écriture, avertissement de relecture et fiche périmée fermée ; aucune répétition automatique. Vérifier la liste avant nouvelle écriture.
- Panne de lecture et données de référence inaccessibles : afficher l'indisponibilité, ne pas ouvrir un formulaire vide inutilisable. Vérifier la non-régression du reçu et du parcours Finance.

QA ciblée `node --experimental-strip-types scripts/qa-ux-985-gaming-checkout-feedback.mjs`. La TypeScript intégrale, CI et validation propriétaire sont des preuves distinctes ; aucun déploiement de branche.


**Reconciliation 28/12/2026** — candidat v1.81.1 depuis main `3654d07f` (#1437). Le delta métier ci-dessus est conservé ; CI et OWNER_E2E doivent être rejoués sur le nouveau SHA. Les mentions antérieures de version et de base décrivent l'historique.
