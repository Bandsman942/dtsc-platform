# Modèle de notifications et rappels — coordination du travail

## Principe

Les domaines de coordination utilisent le moteur canonique `notifyUser` et les préférences de notifications déjà consolidées. Ils ne créent pas de deuxième centre de notifications.

## Événements couverts

Les services peuvent notifier :

- affectation d'une tâche ou d'une demande ;
- blocage et résolution ;
- demande d'information ;
- soumission et validation attendue ;
- correction demandée et nouvelle soumission ;
- approbation ou refus ;
- délégation de validation ;
- invitation ou modification de réunion ;
- publication d'un compte rendu ;
- création d'une action de suivi ;
- changement d'étape ou erreur de workflow ;
- document lié ou nouvelle version ;
- mention ou commentaire autorisé.

## Contenu minimal

Une notification contient :

- un type stable ;
- un titre professionnel ;
- un résumé sans secret ;
- l'utilisateur destinataire ;
- l'organisation lorsque nécessaire ;
- un lien profond interne vers l'objet exact.

Le corps ne doit pas contenir le contenu intégral d'un document, une donnée médicale, un secret, un jeton ou une condition de workflow sensible.

## Destinataires

Les destinataires sont résolus côté serveur : assigné, demandeur, validateur, organisateur, participants ou acteurs de workflow. Un identifiant utilisateur fourni par le client est revérifié comme membre actif et acteur autorisé.

## Rappels

`EnterpriseWorkReminder` porte :

- l'organisation et l'utilisateur ;
- le type et l'identifiant de l'objet ;
- le type de rappel ;
- la date `remindAt` ;
- l'état ;
- une clé d'idempotence ;
- les dates d'envoi ou d'annulation.

Une clé d'idempotence empêche l'envoi répété du même rappel. Le service métier annule ou ignore un rappel lorsque l'objet est terminé, annulé, archivé ou devenu inaccessible.

## Web Push

Web Push respecte le consentement, les préférences et la validité de l'abonnement. L'absence de Push ne bloque pas la notification interne. Le clic ouvre le même lien profond contrôlé.

## Accès révoqué

Une notification déjà reçue ne garantit pas l'accès. Le module cible revérifie le membership et affiche un état sûr si l'accès a été retiré.

## Observabilité

Les logs peuvent inclure le type, le destinataire, l'organisation, l'objet, la clé de déduplication et le résultat. Ils ne contiennent pas le payload sensible complet ni les URLs signées documentaires.

## Limites

- Les rappels planifiés nécessitent un worker ou une tâche planifiée opérationnelle ; le modèle de données seul n'est pas présenté comme un service d'envoi complet.
- Les escalades automatiques sont disponibles uniquement lorsqu'un workflow ou un SLA réel les configure.


### Rappels Réunions #1270 (candidat)

Le formulaire expose un rappel facultatif 15/30/60 min ou 24 h. EnterpriseWorkReminder (type MEETING_START_1270) utilise la clé tenant/réunion/destinataire/début/délai, et l'envoi atomique avec Notification + Web Push outbox ne contient aucun titre de réunion. Réévaluation des droits et annulation si obsolète. Le transport interne /api/internal/workflows/process?meetingReminders=1 exige MEETING_REMINDER_WORKER_SECRET et MEETING_REMINDER_WORKER_ENABLED=true. Planification effective à configurer et certifier avant commercialisation ; aucune reprise des rappels historiques.

Cron Vercel candidat : /api/internal/workflows/process?meetingReminders=1 toutes les minutes, exige les deux flags MEETING_REMINDER_WORKER_ENABLED et MEETING_REMINDER_CRON_ENABLED et CRON_SECRET pour GET. Ne pas activer sans validation ; secret manuel distinct pour dispatch contrôlé. Les rappels déjà dus restent valides jusqu'au début, aucune création tardive.

## Règles depuis #1513

### Notices de travail

`tellWork` écrit la notification et l’envoi au téléphone dans la même transaction, dans la langue de la personne, avec un lien vers la fiche. Une même étape n’est dite qu’une fois. Un motif, un client ou un montant n’y figure jamais. Le titre d’un document et la décision d’une réunion non plus (#1530). Depuis #1532, un workflow arrêté est dit à ceux qui peuvent le relancer, avec son seul nom ; un rapport publié, à ceux qui peuvent l’ouvrir, donc à toute personne qui a accès aux rapports depuis #1557 ; un rapport programmé prêt ou non préparé, à la personne qui l’a programmé.

### Service de rappels

`lib/enterprise/reminders` rappelle quatorze sortes de dates : tâche, demande sans réponse, validation en attente, document à renouveler (#1530), contrat, contrat de travail et essai, devis, facture à encaisser, facture à payer, entretien, retour de matériel, jalon ou livrable, lot proche de la péremption, exercice comptable suivant à ouvrir (#1524).

- Passage toutes les 15 minutes (`/api/internal/workflows/process?workReminders=1`) ; une entreprise est lue une fois par jour, entre 7 h et 20 h chez elle.
- Une date est dite une fois avant et, si elle est dépassée depuis moins de 7 jours, une fois après. Une attente est rappelée trois fois au plus. Une date qui change est rappelée de nouveau.
- Plusieurs dates de même sorte font une seule notification. Les droits sont relus au moment de l’envoi.
- `EnterpriseWorkReminder` garde ce qui est parti (`WORK_DATE_1513`) et le jour déjà lu (`WORK_DATE_DAY_1513`). Aucune migration.
- Réglage par entreprise : `Organization.settingsJson.reminders`, par `GET` et `PATCH /administration/reminders`, réservé au propriétaire et aux administrateurs.
- Réunions et calendrier gardent leurs rappels à l’heure. L’alerte quotidienne des lots à moins de 30 jours reste en place.

Désactivé par défaut. Pour l’activer en Production : `WORK_REMINDER_WORKER_ENABLED=true` et `WORK_REMINDER_CRON_ENABLED=true`, avec le `CRON_SECRET` existant. `WORK_REMINDER_WORKER_SECRET`, facultatif et différent, permet un passage manuel.
