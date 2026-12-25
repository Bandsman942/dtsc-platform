# Clôture financière professionnelle

## Parcours

`Préparation → Contrôles → Corrections → Soumission → Approbation → Clôture → Verrouillage`

La préparation calcule une checklist et les blocages connus : écritures en brouillon ou déséquilibrées, approbations pendantes, opérations non comptabilisées, rapprochements, taxes, paie, amortissements, stock et autres contrôles réellement disponibles dans le moteur.

## Règles

- la clôture est transactionnelle ;
- les préconditions sont recalculées avant la décision ;
- le demandeur et l’approbateur sont séparés ;
- l’acteur et l’heure sont audités ;
- une période fermée protège ses écritures ;
- aucune clôture ne supprime l’historique.

## Réouverture

La réouverture exige : permission dédiée, motif explicite, acteur indépendant et audit. Elle ne supprime ni les écritures de clôture ni les versions publiées. Après les ajustements autorisés, la période doit être refermée selon le même processus.

## Utilisation mobile

La checklist est présentée en blocs lisibles et les actions principales restent accessibles sans tableau horizontal illisible.

## Écran depuis #1392

- Chaque blocage mène à l’écran qui le règle. « Vérifier et soumettre » refait le contrôle.
- Le validateur approuve ou refuse avec un motif (`REJECT`). Une clôture refusée se prépare de nouveau.
- Réévaluation des devises et clôture de l’exercice : `/enterprise-modules/FINANCE_CLOSE/operations`.
- La séparation des personnes ne change pas : qui soumet n’approuve pas. Une entreprise d’une seule personne ne peut pas clôturer seule.
