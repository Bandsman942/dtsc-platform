# Guide utilisateur — Demandes internes
> **Contrat de guide DTSC v2** — Fonctionnalités réellement déployées, interface FR/EN, permissions serveur et parcours mobile.

## Objectif et périmètre

Le module **Demandes internes** formalise un besoin adressé à un collaborateur ou à une équipe dans l’organisation active. Ce guide décrit le cycle canonique réellement persisté.

## Créer une demande

Choisissez le type, un titre, ce que vous demandez, puis un destinataire, une échéance et une priorité si besoin. **Envoyer la demande** l’envoie aussitôt. Sans destinataire, le responsable du département ou, à défaut, les administrateurs sont prévenus.

Une demande peut être gardée en brouillon : personne d’autre ne la voit, pas même les administrateurs.

## Statuts, validations et traçabilité

Les seuls états métier persistés sont :

- **Brouillon** (`DRAFT`) ;
- **Soumise** (`SUBMITTED`) ;
- **En revue** (`IN_REVIEW`) ;
- **Approuvée** (`APPROVED`) ;
- **Rejetée** (`REJECTED`) ;
- **Traitée** (`FULFILLED`) ;
- **Annulée** (`CANCELLED`).

Les actions de coordination n’introduisent pas une seconde machine d’état. Demander une information ou répondre conserve la demande dans son état canonique de revue, tandis que les échanges, versions, motifs, acteurs et transitions restent historisés séparément.

## Prise en charge et échanges

Trois vues : **À traiter**, **Mes demandes** et **Toutes** pour qui y a accès. Les urgentes sont en premier, puis les plus anciennes.

**Prendre en charge** vous désigne. **Demander une précision** prévient le demandeur, qui voit « Votre réponse est attendue » et répond dans la fiche. Depuis la demande, on peut créer une tâche ou demander une validation. Une demande qui attend une validation ne se traite qu’après cette décision.

## Résolution, clôture et réouverture

**Marquer comme traitée** demande ce qui a été fait ; le demandeur est prévenu et le lit dans la fiche. Une demande traitée, refusée ou annulée peut être rouverte, avec un motif. L’état « clôturée » n’est plus proposé à l’écran : il n’ajoutait rien à une demande traitée. L’API l’accepte encore.

## Validation et correction

Une validation liée utilise le module **Validations**. Si une correction est demandée, la validation passe dans son cycle de correction et la demande revient en brouillon pour être modifiée, puis resoumise. Le statut `CORRECTION_REQUESTED` appartient à la validation, pas à la demande.

## Actions sensibles

Les annulations, clôtures, réouvertures et autres actions nécessitant un contexte utilisent un motif professionnel. Le motif est conservé dans les commentaires ou événements opérationnels.

## Accès et permissions

- Le demandeur contrôle son brouillon et les actions qui lui sont explicitement réservées.
- Le responsable ou l’assigné traite la demande selon son état et ses permissions.
- Les contrôles serveur restent l’autorité finale, indépendamment de l’affichage UI.

## Sécurité et confidentialité

Les demandes, assignations, départements et validations liées restent strictement limitées à l’organisation active. Les références externes sont rejetées côté serveur, les permissions sont revérifiées à chaque mutation et les motifs ou commentaires sensibles ne doivent jamais devenir visibles à un autre tenant.

## Expérience guidée

Les formulaires utilisent le catalogue de types FR/EN et les dialogues éditeur adaptés au mobile. Les erreurs sont affichées sans effacer la saisie en cours.

## Dépannage

Si une action devient indisponible, vérifiez l’état actuel, l’assignation et la révision de la demande. Actualisez la fiche après un conflit de révision avant de réessayer.
