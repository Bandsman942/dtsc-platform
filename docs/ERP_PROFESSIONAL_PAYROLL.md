# ERP professionnel — Paie opérationnelle

## Périmètre

Module canonique : `PAYROLL_OPERATIONS`.

Chaîne : période → population → contrats en vigueur → temps approuvé → variables → calcul → contrôle → soumission → approbation → bulletins.

## Frontières

- Paie calculée ≠ paiement effectué.
- Bulletin ≠ transaction bancaire.
- Temps approuvé ≠ paie.
- Annulation ≠ suppression.

## Assistant de paie

1. Ouvrir ou sélectionner une période.
2. Sélectionner la population éligible.
3. Charger le contrat en vigueur de chaque personne pendant la période (#1416) : actif, ou terminé après le début de la période.
4. Charger le temps approuvé.
5. Ajouter primes et retenues justifiées.
6. Calculer côté serveur.
7. Examiner les anomalies.
8. Soumettre à un approbateur distinct.
9. Approuver ou rejeter.
10. Générer les bulletins privés.

## Contrôles serveur

- Aucun contrat en vigueur pendant la période.
- Personne partie avant le début de la période. Le mois de son départ se paie encore.
- Devise incohérente.
- Personne déjà dans une paie active de la période, ou d’une période qui couvre les mêmes jours (#1431).
- Doublon de collaborateur.
- Retenue supérieure au brut disponible.
- Auto-approbation interdite.
- Révision concurrente.

## Annulation et recréation

Une paie `CANCELLED` ou `REJECTED` reste conservée mais ne bloque pas une nouvelle paie pour les mêmes personnes. Une paie approuvée ne s’annule pas.

## Règles (#1431)

- Une paie porte une devise. Plusieurs paies vivent dans la même période ; `alreadyPaidDuring` interdit qu’une personne soit dans deux d’entre elles.
- La période se clôture seule quand chaque personne sous contrat est dans une paie approuvée et qu’aucune paie n’attend. `POST /payroll-periods/{id}/transition` la clôture ou la rouvre à la main, avec le droit `manage`.
- `POST /payroll-runs/{id}/withdraw` reprend une paie envoyée et non décidée : son auteur, ou `manage`.
- Approuver ou refuser demande une identité confirmée depuis moins de cinq minutes, en Paie comme dans Validations (`requiresApprovalStepUp`).
- Le salaire du contrat est repris en entier. Une arrivée ou un départ en cours de période est signalé ; la retenue est décidée par la personne qui prépare la paie.
- La date de paiement prévue ne précède pas la fin de la période.
- Une notification ne contient aucun montant.

## Écran (#1431)

Deux vues : Paies et Périodes (`?tab=PERIODS`). `?payroll=` ouvre une paie, `?view=TO_POST` celles qui restent à comptabiliser. La fiche montre cinq étapes : préparée, envoyée, approuvée, comptabilisée, payée. « Payer » ouvre Paiements avec la paie et son reste à payer. Le rapport imprimable et les bulletins sont dans la fiche.

## Recette (#1431)

- [ ] Préparer une paie en USD, puis une en CDF, dans la même période. Une personne déjà dans la première n’est plus proposée.
- [ ] Envoyer, reprendre, renvoyer.
- [ ] Approuver depuis Validations : le mot de passe est demandé.
- [ ] Après la dernière approbation, la période est clôturée. La rouvrir.
- [ ] Comptabiliser, puis « Payer » : la paie et le reste à payer sont déjà remplis.
- [ ] Télécharger un bulletin : nom de l’entreprise et motifs des primes et retenues.
- [ ] iPhone, ordinateur, clair, sombre, français, anglais, 320 px.

## Bulletins

- Isolés par entreprise et collaborateur.
- Accessibles uniquement aux permissions autorisées.
- Conservés après révocation selon les obligations applicables.
- Non accessibles via un compte dont la relation a été révoquée.

## Maturité

`PROFESSIONAL_READY` après Quality Gates et déploiement. `COMMERCIAL_READY` uniquement après validation fonctionnelle manuelle du propriétaire.
