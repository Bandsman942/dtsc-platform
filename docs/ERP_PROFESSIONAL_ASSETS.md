# ERP professionnel — Actifs et maintenance

## Périmètre

Module canonique : `ASSETS_MAINTENANCE`.

Le module porte le registre opérationnel des actifs, leurs affectations, retours, maintenances et incidents.

## Fiche actif

- Référence, catégorie, nom, description et numéro de série.
- Fournisseur et achat d’origine éventuels.
- Date d’acquisition, valeur indicative, devise et garantie.
- Site, emplacement et responsable.
- État, statut, affectations, incidents, maintenances et historique.

Les références catégorie, fournisseur, achat, site, emplacement et responsable sont revalidées côté serveur dans la même entreprise. Si un achat et un fournisseur sont indiqués ensemble, leur cohérence est contrôlée.

## Cycle d’affectation

```text
Disponible → Confié → Rendu → Disponible
```

Une seule affectation active est permise. Une affectation possède une cible métier valide et conserve les dates, l’état initial, l’état au retour et les notes. Le retour est révisionné afin d’empêcher une seconde restitution concurrente du même enregistrement.

## Statut opérationnel

Le statut global est recalculé à partir des faits actifs selon cette priorité :

```text
incident grave ouvert
> maintenance en cours
> affectation active
> disponible
```

Une maintenance ou un incident ne supprime donc pas l’information d’affectation. La fin d’une maintenance ou la résolution d’un incident ne remet pas l’actif disponible lorsqu’une autre condition active l’empêche.

## Maintenance

- Préventive ou corrective.
- Priorité, responsable et fournisseur éventuel.
- Date prévue, échéance, coût indicatif et notes.
- Cycle contrôlé : planifiée → en cours → terminée. Un travail déjà fait se termine sans avoir été démarré. Une annulation demande un motif.
- Transitions révisionnées et auditées côté serveur.

## Incidents

- Type, titre, description et gravité.
- Date, déclarant et responsable.
- Statut ouvert ou résolu.
- Résolution conservée dans l’historique.
- Un incident grave ouvert peut placer l’actif hors service sans effacer ses autres faits opérationnels.

## Référentiels liés

Les achats et fournisseurs restent gérés dans leur module source. Les sites et emplacements restent gérés dans leurs référentiels propres. Le registre d’actifs ne crée pas automatiquement un achat ou un mouvement de stock lorsqu’une référence est ajoutée.

Le registre opérationnel ne remplace pas le module financier chargé des immobilisations.

## UX et sécurité

- Registre paginé, recherchable et filtrable.
- Formulaires dans la fenêtre commune des registres, boutons toujours visibles.
- Revues explicites pour maintenance et résolution d’incident.
- États `saving/disabled`, feedback local et toast global.
- Aucun `window.prompt`, `window.alert` ou `window.confirm` dans le parcours métier.
- Isolation stricte par `organizationId` et revalidation serveur des références liées.
- Contrôle de révision, same-origin, validation des payloads, rate limit et audit sur les mutations sensibles.

## Règles #1501

- **Un actif se corrige.** Référence, nom, lieu, achat, garantie : les anciennes valeurs restent dans l’historique. Un compte sans droit sur les achats ne voit ni le fournisseur ni l’achat, et sa modification les conserve.
- **L’état suit les faits.** Il ne se choisit pas : incident grave, travaux en cours, remise à une personne, sinon disponible.
- **Sortir du parc** demande un motif : vendu, hors d’usage, perdu, volé, donné, enregistré par erreur ou autre. La remise en cours prend fin, les maintenances à venir sont annulées, les incidents ouverts sont fermés. L’actif quitte la liste ; le filtre « Sorti du parc » et la recherche le retrouvent.
- **Remettre dans le parc** est possible tant que la cession n’est pas comptabilisée. Ce qui a été annulé ne revient pas.
- **Finance.** Une cession comptabilisée dans Immobilisations sort l’actif du parc. Une sortie du parc ne crée aucune écriture : l’écran rappelle d’enregistrer la cession quand l’actif est encore dans les comptes.
- **Confier et récupérer** reviennent à la direction du module. Un retour ne peut précéder la remise ni être daté dans le futur.
- **Maintenance et incident.** La personne nommée responsable les traite si elle peut écrire dans le module. Terminer un travail enregistre le coût final, l’état de l’actif, l’incident réparé et, si une date est donnée, l’entretien suivant.
- **Qui est prévenu.** La personne qui reçoit un actif, le responsable nommé, et l’auteur d’un incident résolu. La notification ne donne pas de détail d’incident.
- **Mon espace RH** montre à chacun le matériel qu’il détient, sans droit sur le module.

Limites : pas de rappel automatique avant une échéance, pas de plan d’entretien périodique. Les cessions comptabilisées avant cette version n’ont pas sorti leur actif du parc : il faut le faire à la main.

## Recette #1501

1. Créer un actif, le corriger, le confier à un collaborateur avec une date de retour passée : « À récupérer » le compte.
2. Avec le compte du collaborateur, ouvrir la notification : l’actif est dans « Matériel confié ».
3. Déclarer un incident critique : l’actif passe hors service. Planifier la réparation, la terminer avec un coût, l’incident résolu et un prochain entretien.
4. Enregistrer le retour, sortir l’actif du parc avec un motif, le retrouver avec le filtre « Sorti du parc », le remettre.
5. Ouvrir « Maintenances » : « En retard » et « Les miennes ».
6. Dans Immobilisations, comptabiliser une cession : l’actif n’est plus dans la liste des actifs.

## Rollback

Un rollback applicatif ne supprime jamais les affectations, retours, maintenances ou incidents déjà enregistrés. Le hotfix n’introduit pas de migration destructive.

## Maturité

`PROFESSIONAL_READY` sous réserve des Quality Gates du head livré. `OWNER_E2E` reste obligatoire avant merge pour `ASSETS_MAINTENANCE`.
