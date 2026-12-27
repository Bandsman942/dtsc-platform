# SCALE-4D — Diffusions admin asynchrones

Issue: #453
Parent: #357

## But

Retirer Zoho Mail et son fallback webhook du chemin interactif `POST /api/admin/broadcast` sans toucher aux emails critiques (OTP, récupération de compte, signup, invitations, etc.).

## Contrat livré

- `POST /api/admin/broadcast` valide l'ADMIN et le payload, charge les utilisateurs actifs puis remet la diffusion à une transaction durable.
- La transaction crée ensemble :
  - les notifications internes autorisées par `notifyBroadcastEnabled` ;
  - leurs événements Web Push SCALE-4C ;
  - un payload email maître ;
  - les jobs de livraison email.
- La réponse HTTP est `202 Accepted` et n'attend aucun appel réseau Zoho.
- L'API distingue explicitement `queued=true` de la livraison provider et ne prétend jamais qu'un email a déjà été envoyé au moment du `202`.
- L'écran Admin présente le même contrat avec « mise en file » dans la confirmation et le CTA.
- Si aucun utilisateur actif n'est trouvé, aucun payload ni job email vide n'est créé et les compteurs restent à zéro.
- Sans `{user}`, un job groupé conserve l'envoi broadcast/CCI du provider sortant.
- Avec `{user}`, un job par destinataire permet un retry et une DLQ indépendants sans dupliquer le corps HTML dans chaque ligne : les jobs référencent le payload maître.

## Worker

Endpoint interne : `/api/internal/admin-broadcast-email/process?batch=50`
Cadence : chaque minute.
Secrets acceptés : `CRON_SECRET` ou `WORKFLOW_WORKER_SECRET`.

Le worker :

- réclame uniquement `PLATFORM_ADMIN_BROADCAST_EMAIL_DELIVERY` ;
- utilise `FOR UPDATE SKIP LOCKED` ;
- récupère les leases périmées ;
- traite au maximum 50 jobs par invocation avec concurrence réseau bornée à 5 ;
- essaie Zoho outbound puis le webhook de secours existant ;
- applique backoff exponentiel et `DEAD` après 5 tentatives ;
- normalise les échecs fournisseur en codes internes stables avant persistance dans `lastError` ;
- expose seulement des compteurs et la pression de file, jamais les emails ni le contenu.

Les workers workflows, legacy et isolé, excluent explicitement cet `eventType` afin qu'aucune famille de workers ne vole les jobs d'une autre.

## Limites assumées

Ce lot réduit la latence interactive et rend les diffusions rejouables. Il ne certifie pas le débit email nécessaire à 5 000 utilisateurs et ne modifie pas les limites du fournisseur Zoho. Ces chiffres doivent être mesurés pendant les étapes de charge ultérieures du programme SCALE.

## QA

`scripts/qa-scale4d-admin-broadcast-email.mjs` verrouille le contrat : transaction, absence d'appel Zoho dans la requête interactive, vérité de l'état « mis en file », audience vide, cron, claim multi-instance, concurrence bornée, retries/DLQ, erreurs fournisseur normalisées, observabilité et isolation des workers.

## Correctif 13/11/2026 — Diffusion globale (candidat v1.16.2)

L'API a échoué avec Prisma P2003 sur `EnterpriseDomainEvent_organizationId_fkey` :
le payload maître et les jobs e-mail utilisaient le faux ID
`__DTSC_PLATFORM__`. Ils utilisent désormais l'organisation réelle `dtsc-internal`
(`DTSC_INTERNAL_ORGANIZATION_ID`) dans la transaction ; une contrainte
CHECK empêche d'attacher des jobs e-mail globaux à un tenant client.
La FK et l'unique composite Prisma restent inchangées. Erreur publique expurgée
avec référence d'incident ; pas de promesse de livraison avant le worker.
Voir `docs/HOTFIX_GLOBAL_OUTBOX_SCOPE_20261113.md`.

## Contenu après l’envoi (#1428)

| Donnée de la file | Tant que l’e-mail peut partir | Envoyé | En échec (`DEAD`) |
| --- | --- | --- | --- |
| Adresse et nom | Gardés | Effacés dans l’écriture qui passe la ligne à `PROCESSED` | Gardés 7 jours, puis effacés |
| Message | Gardé | Effacé après le dernier destinataire | Gardé avec l’échec |
| Objet et nombre de destinataires | Gardés | Gardés pour le bilan | Gardés pour le bilan |

- La ligne et sa clé `platform:admin-broadcast-email:…` restent. Une ligne `PROCESSED` n’est jamais reprise : vider un contenu ne peut pas provoquer un second envoi. Ne jamais supprimer ces lignes.
- `lib/mail/sent-content.ts` vide les diffusions terminées après chaque lot, puis chaque nuit avec `?notificationRetention=1` : diffusions antérieures, échecs de plus de `FAILED_BROADCAST_CONTENT_DAYS` jours, et `PendingRegistration` dont le code a expiré depuis plus d’un jour. Preuve : `MAIL_CONTENT_ERASED` dans `AuditLog`, avec les nombres seulement.
- `lib/mail/broadcast-summary.ts` donne le bilan à la Console sans lire d’adresse. `PATCH /api/admin/broadcast` relance seulement les lignes `DEAD` qui ont encore leur contenu : administrateur, identité confirmée, trace `CONSOLE_BROADCAST_RETRIED`.
- Limite inchangée : si le fournisseur accepte un e-mail et que la réponse se perd, l’essai suivant peut l’envoyer deux fois.

### Recette propriétaire (#1428)

- [ ] Console, Paramètres globaux, « Dernières diffusions » : objet, date, auteur et résultat sont clairs.
- [ ] Après une vraie diffusion : « Envoi en cours », puis « E-mails envoyés » avec le bon nombre après Actualiser.
- [ ] Avec `{user}` dans l’objet : le nom apparaît dans l’e-mail reçu.
