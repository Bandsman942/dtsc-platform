# ERP professionnel — Temps, présence et congés

## Périmètre

Module canonique : `TIME_ATTENDANCE`.

## Concepts séparés

```text
disponibilité
≠ absence
≠ présence
≠ temps déclaré
≠ temps approuvé
≠ paie
```

L’interface rapproche ces informations sans les fusionner.

## Congés

- Type de congé.
- Période complète ou demi-journée.
- Motif et approbateur.
- Soumission, approbation, refus et annulation : voir [Règles](#règles-1431).
- Contrôle des chevauchements.
- Intégration au calendrier sans transformer le congé en présence.

## Feuilles de temps

- Collaborateur et période.
- Projet ou activité.
- Date et durée.
- Pause, caractère facturable, description et notes.
- Soumission à un approbateur distinct.
- Temps approuvé verrouillable pour la paie.

## Présence

Les présences sont notées par les RH, à l’heure du site de la personne. Les pointages viennent de Mon espace RH ; les RH les lisent et terminent ceux qui ont été oubliés (#1431).

## Règles (#1431)

| Geste | Qui | Jusqu’à quand |
| --- | --- | --- |
| Demander un congé, déclarer une journée | Chacun pour soi dans Mon espace RH ; les personnes habilitées pour un collègue | — |
| Annuler un congé en attente ou approuvé | La personne, ou qui a fait la demande | La veille du premier jour s’il est approuvé |
| Annuler un congé | Droit `manage` | À tout moment, avec un motif |
| Reprendre une feuille | Son auteur, ou `manage` | Avant la décision |
| Corriger et renvoyer une feuille refusée | Son auteur | Même fiche, même référence |
| Corriger une présence | Droit `manage` | À tout moment, avec un motif |
| Terminer un pointage oublié | La personne, ou `manage` | 24 heures au plus après le début |

- Le motif d’un congé est lu par la personne, qui a fait la demande, le validateur et `manage`. Les autres lecteurs du module ne voient ni la demande ni son nombre.
- Un pointage est dit « oublié » après 14 heures.
- Une présence ne peut pas être notée pendant un congé approuvé d’une journée entière.
- Annuler un congé approuvé garde l’approbation dans l’historique et prévient l’autre partie.
- Une notification ne contient ni le type ni le motif d’un congé. Celle de la personne ouvre Mon espace RH, qui ne demande aucun droit sur le module.

## Écran (#1431)

Quatre vues avec leur adresse : Congés, Feuilles de temps (`?tab=TIMESHEETS`), Présences (`?tab=ATTENDANCE`, pointages `&source=CLOCKS`), Horaires (`?tab=SCHEDULES`). `?leave=` et `?timesheet=` ouvrent une fiche. Une seule liste est chargée par vue. L’ancien onglet Mon espace RH mène à `/enterprise-modules/my-hr`.

## Recette (#1431)

- [ ] Mon espace RH : demander un congé. Le validateur est prévenu ; la notification ouvre la demande, sans son motif dans le texte.
- [ ] L’approuver : la personne est prévenue, ouvre son congé, l’annule. Le validateur en est averti.
- [ ] Refuser une feuille de temps avec un motif : son auteur la corrige et la renvoie. La référence ne change pas.
- [ ] Laisser un pointage ouvert plus de 14 heures : le bouton devient « Indiquer l’heure de départ ».
- [ ] Corriger une présence ; terminer un pointage oublié depuis Présences, Pointages.
- [ ] Avec un compte qui consulte seulement les RH : aucun congé d’un collègue.
- [ ] Refuser puis annuler une demande depuis Validations : la fiche suit.
- [ ] iPhone, ordinateur, clair, sombre, français, anglais, 320 px.

## UX mobile

- Formulaires plein écran.
- Sélecteurs métier.
- Saisie de durée avec clavier numérique.
- Listes tactiles et statuts localisés.
- Aucun UUID ni enum brute.

## Sécurité

- Collaborateur, projet et approbateur validés dans la même entreprise.
- Périodes verrouillées non modifiables.
- Approbation indépendante.
- Audit des décisions.

## Maturité

`PROFESSIONAL_READY` avec validation E2E manuelle encore en attente.
