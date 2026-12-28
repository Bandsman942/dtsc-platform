# 2026-11-01 — DTSC Payments PAY-1 (#372) — socle en cours

## Livrable technique isolé

- Six modules de base dans `lib/payments/` ; aucune table `DtscPayment` ni écriture dans `EnterprisePayment`.
- `Payment` SaaS : création transactionnelle de paiement/abonnement personnel ou entreprise, et rattachement transactionnel d'un paiement à une facture émise.
- Référence stable par scope, tenant et requestId ; détection de rejeu conflictuel (propriétaire, provider, devise, montant et plan) ; contrainte unique PostgreSQL existante.
- Transitions explicites `PENDING`/`ACCEPTED`/`PAID`/`FAILED`/`CANCELED`, avec retry explicite et CAS (`updateMany` sur statut attendu).
- Contrôles d'accès : session signée à nouveau vérifiée lors des mutations, origine identique, limite async, compte actif, organisation active, membership OWNER/ADMIN, contexte interne DTSC et capacité ou validateur RH actif.
- Facturation SaaS accessible même à une entreprise **dont l'abonnement a expiré** ; interdiction de réutiliser une entitlement ERP pour verrouiller le renouvellement.
- Pages de paiement bornées à 100 lignes, filtre date/statut ; résumé par couple devise/statut sans addition des devises.
- Lecture HTTP réelle (aucune mutation) : `GET /api/billing/payments` et `GET /api/billing/invoices/{id}/payment`, contrôles session/tenant/OWNER/ADMIN, limite async, Zod et ApiLog ; aucun ID de tenant accepté dans les paramètres, facture étrangère masquée en `404`. Complément PAY-1 du 02/11 : résumé de paiements interne distinct du grand livre dans [le changelog suivant](2026-11-02-pay1-internal-finance-summary.md).
- ApiLog/AuditLog transactionnels lors des créations, annulations et retries. Les décisions manuelles délèguent au finaliseur déjà en place (puis aux routes auditées existantes).
- QA : `pnpm qa:dtsc-payments-core`, tests unitaires état/idempotence, RBAC/tenant à dépôt simulé et contrats HTTP GET simulés, régression globale.

## Limitations réelles et suite

- Seules les lectures API indiquées ici et dans le complément du 02/11 sont branchées ; les mutations `checkout`, `organization-checkout`, `manual-subscription-payments` et callbacks PSP restent sur leurs services existants.
- `markPaymentPaid` **ne peut pas finaliser un paiement non soldé** ; il vérifie uniquement un règlement et sa facture déjà consolidés. L'activation/facture/trésorerie atomique sera traitée avec PAY-2/PAY-3/PAY-4, après preuve de signature, montant et devise du provider.
- La preuve bancaire textuelle `externalReference` **n'est pas un document uploadé**. Le justificatif privé avec accès RBAC est réservé à PAY-2.
- Le flux manuel continue d'utiliser les contrôles historiques du validateur, son transactionnel dédié et les notifications de route ; il reste à raccorder au service et à renforcer l'audit transactionnel unique.
- Tests DB de concurrence, tests HTTP authentifiés, E2E client/Console, provider réel et `OWNER_E2E` requis avant de certifier PAY-1. Ni Preview ni Production depuis cette branche.
- Les liens comptables DTSC `HrcfoExpense` et les ERP clients `EnterprisePayment` restent inchangés. Aucun remboursement/solde partiel multi-factures inventé.

## Revenir en arrière

Revert de ce service sans changement de schéma ou de données. Aucun backfill ni migration ; `main` demeure l'unique source de déploiement Production.


### 28/12/2026 — Réconciliation sur main v1.81.1

L’historique de ce dossier décrit les preuves du précédent SHA, non transférables au candidat courant. Le résolveur refuse explicitement le contexte absent, COMMUNITY, DTSC_INTERNAL sur les GET clients ; la lecture facture est filtrée avant accès, la liaison à l’abonnement du même tenant est requise (SetNull ne rend pas un ancien paiement entreprise personnel), et les réponses de succès sont `no-store`. L’ancienne autorisation de lecture Console via l’endpoint client est retirée. Le finaliseur manuel reçoit l’attestation et le compte requis ; les opérations d’annulation/retry locales restent interdites pour MAISHAPAY (PSP en vol non détectable par simple absence de trace). Les mutations internes historiques ne sont branchées à aucune route. Tests locaux : analyse syntaxique 11 TS/MJS, 7 cas réels du résolveur pur. Reste à effectuer CI, QA de base réelle, durcissement transactionnel des mutations, upload, intégration canonique et OWNER_E2E.

### 28/12/2026 — Lectures transactionnelles client

Le service de lecture réel utilise désormais un instantané PostgreSQL RepeatableRead pour la vérification du compte actif et, en contexte entreprise, du membership OWNER/ADMIN, puis la consultation des paiements, le total et l’état de la facture. Les attributs tenant/abonnement et montants/devises restent contrôlés avant restitution ; projection minimale de la facture. La décision de capacité interne Console reste séparée de l’instantané des agrégats. QA du vrai service ajoutée avec un double de transaction, sans prétendre reproduire PostgreSQL ni certifier les mutations ; CI complète et tests authentifiés/concurrents restent requis.

### 28/12/2026 — Consolidation des routes PAY-1

Le candidat `12b6e221230cb5cfdcad65bd5be8e18f0e26e30a` a réussi le test du vrai service de lecture avec transaction simulée, QA PAY-1, type-check, migrations et build dans le run 52359174069 ; le contrôle ROUTES-01 a refusé 876 fichiers source (39 économisés, seuil 40). Les deux GET clients conservent exactement leurs URL et handlers, délégués par un seul point d’entrée à liste blanche ; les autres segments donnent 404, aucune mutation exposée, aucune modification des routes littérales ni du résumé interne. Le delta retire une source route, budget attendu 875 / 40 économisées ; les seuils, tests historiques et politiques ne sont pas modifiés. Les réalisations historiques restent attachées à leur SHA ; nouvelle CI, build, preuve PostgreSQL et recettes authentifiées à exécuter.
