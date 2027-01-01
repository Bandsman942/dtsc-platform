# Console Support globale

Le moteur canonique `SupportTicket` est réutilisé. La file est paginée et filtrable. L’assignation est limitée aux collaborateurs DTSC actifs autorisés.

Les SLA reposent sur des échéances persistées de première réponse et de résolution. La première réponse, l’escalade, la pause, la reprise, la résolution, la clôture et la réouverture sont auditées. Les conversations générales ne deviennent jamais des tickets sans relation explicite.

## Règles (#1508)

| Règle | Où |
| --- | --- |
| « À traiter » : ouvert ou en traitement, sans attente. « Attend le client » : délai suspendu (`slaPausedAt`) | `supportWhere`, `supportView` dans `lib/console/console-support.ts` |
| Ordre : première réponse tant qu’elle est due, sinon résolution, la plus proche d’abord | `supportDueAt` dans `lib/support-sla.ts` |
| La réponse du client relance les délais, repoussés du temps d’attente | `POST /api/support/tickets/[id]/messages` |
| Elle rouvre un ticket résolu jusqu’à l’auto-clôture (`supportAutoCloseDays`) ; ensuite, `409 TICKET_FINISHED` | `supportStatusNow` |
| Suite d’une réponse de DTSC : `after` vaut `WAIT`, `KEEP` ou `RESOLVE`. Sans valeur : `KEEP` | même route |
| Répondre à un ticket sans responsable l’attribue à son auteur | même route |
| Note interne : `internal: true`, gardée dans `SupportTicketEvent`, lue avec le droit de gestion seulement | même route |

- L’auto-clôture se calcule à la lecture : aucun programme de nuit, et changer le réglage a un effet immédiat. Un ticket `RESOLVED` dépassé s’affiche « Clos ».
- Une note ne part ni dans une notification, ni dans le journal d’audit, ni dans le contexte de l’assistant. La notification d’une personne citée porte l’objet du ticket, pas le texte.
- Un client qui envoie `internal` reçoit `403` ; `after` est ignoré.
- Notifications : la personne chargée du ticket si elle peut encore le traiter, sinon les administrateurs et le support (`lib/support-notify.ts`).
- Fichiers : dix par ticket (`SUPPORT_FILE_LIMIT`), du client et de DTSC ensemble.
- Une recherche ou un lien vers une entreprise montre tous les tickets, pas seulement ceux à traiter.

Contrôles : `pnpm qa:console-messages-content` rejoue la route, `tests/e2e/issue-1508-console-messages-content.spec.mjs` rejoue l’écran.

## Voir l’espace du client

Depuis #1546, un ticket permet de demander un [accès d’assistance](STANDARD_DTSC_ASSISTANCE_ACCESS.md). Le client accepte, choisit la durée et relit ce qui a été ouvert.
