import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { getSession } from "@/lib/auth";
import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import type { EnterpriseFinanceAction, EnterpriseFinanceModuleCode } from "@/lib/enterprise/accounting/constants";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { companyWideFinanceAllowed } from "@/lib/enterprise/finance-company-scope";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { isValidEnterpriseActivityCivilDate } from "@/lib/enterprise/enterprise-activity-civil-date";

const FINANCE_ERROR_MESSAGES: Record<string, string> = {
  FINANCE_GLOBAL_ACCESS_REQUIRED: "Cet écran montre les comptes de toute l’entreprise. Demandez au propriétaire de vous donner l’accès à toutes les finances, dans Administration entreprise.",
  TREASURY_ACCOUNT_SITE_REQUIRED: "Choisissez l’une de vos boutiques pour ce compte. Un compte central est réservé aux personnes qui ont accès à toutes les finances.",
  SYCEBNL_WORKING_INPUT_INVALID: "Vérifiez les rubriques et justificatifs de la feuille de travail.",
  SYCEBNL_CASH_FLOW_LIMIT: "La revue dépasse 2 000 écritures de trésorerie. Aucun résultat tronqué n’a été produit.",
  SYCEBNL_MIGRATION_SOURCE_CHANGED: "Le grand livre ou le référentiel a changé. Rechargez la période et préparez un nouveau dossier.",
  SYCEBNL_MIGRATION_REVIEW_INCOMPLETE: "Toutes les propositions doivent être valides et les totaux équilibrés avant soumission.",
  SYCEBNL_MIGRATION_REVIEW_NOT_FOUND: "Ce dossier de préparation est introuvable.",
  SYCEBNL_MIGRATION_REVIEW_CONFLICT: "Le dossier a changé. Actualisez avant de poursuivre.",
  SYCEBNL_MIGRATION_SELF_REVIEW_FORBIDDEN: "Un autre gestionnaire comptable doit examiner le dossier.",
  SYCEBNL_LEDGER_REVIEW_LIMIT: "La revue dépasse 2 000 couples compte/devise. Une analyse comptable dédiée est nécessaire ; aucune donnée n’a été tronquée.",
  CASH_VARIANCE_CANONICAL_PROOF_REQUIRED: "Cette opération ne justifie pas cet écart. Vérifiez la source confirmée et comptabilisée, le compte, la devise, le montant, les dates et l’indépendance du réviseur.",
  CASH_VARIANCE_CANONICAL_ALREADY_USED: "Cette opération justifie déjà un autre écart. Ne créez pas de double correction.",
  CASH_VARIANCE_CANONICAL_LINK_ACTIVE: "Cette opération justifie un écart de caisse. Faites retirer cette liaison par un réviseur indépendant avant toute correction de la source.",
  SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED: "La TVA non récupérable exige une réception et une valorisation d'origine entièrement rapprochées, sans consommation ni opération ouverte. Vérifiez les pièces et la période avant de poursuivre.",
  INVENTORY_ACQUISITION_COST_DOMAIN_CORRECTION_REQUIRED: "Ce coût de stock intègre une taxe non récupérable. Un avoir ou une contrepassation isolée déséquilibrerait le stock et la comptabilité. Utilisez une correction coordonnée lorsqu’elle sera disponible.",
  INVENTORY_ACQUISITION_COST_HISTORY_REQUIRED: "Cette date exige une reconstitution historique du stock valorisé. Consultez un état déjà enregistré ou la valorisation actuelle ; aucun nouvel état historique approximatif n’a été créé.",
  FINANCE_PERIOD_CLOSED: "Cette période financière est fermée. Choisissez une période ouverte ou demandez une réouverture autorisée.",
  FINANCE_INPUT_INVALID: "Certaines informations sont invalides ou incomplètes. Corrigez les champs signalés puis réessayez.",
  RETAIL_INVOICE_NOT_FULLY_PAID: "La facture Retail doit être intégralement réglée avant de déclencher sa sortie de stock.",
  RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED: "Cette facture est liée à une vente Retail. Un avoir direct ne réconcilierait pas le stock et les paiements ; utilisez le circuit de retour et remboursement Retail lorsqu'il sera activé.",
  RETAIL_INVOICE_REFUND_SITE_ACCESS_DENIED: "Vous ne pouvez pas effectuer un remboursement pour cette boutique. Demandez une autorisation Finance ou une affectation valide à cette boutique.",
  RETAIL_INVOICE_CASH_SESSION_SITE_MISMATCH: "La session de caisse ne correspond pas à la boutique de cette facture. Choisissez une caisse ouverte dans la bonne boutique.",
  RETAIL_SITE_ACCESS_DENIED: "Vous n’êtes pas autorisé à consulter ou à modifier les données de cette boutique.",
  CASH_ACCOUNT_SITE_MISMATCH: "Cette caisse doit utiliser le site réellement associé à son compte financier. Choisissez un compte de la bonne boutique.",
  RETAIL_STOCK_LOT_REQUIRED: "Sélectionnez le lot de stock de la boutique avant de préparer ou solder la facture.",
  RETAIL_STOCK_LOT_INVALID: "Le lot choisi n’est plus disponible dans cette boutique.",
  RETAIL_STOCK_LOT_EXPIRED: "Le lot choisi est périmé et les règles de la boutique interdisent sa vente.",
  RETAIL_FEFO_LOT_REQUIRED: "Les règles de la boutique imposent d’utiliser d’abord le lot dont l’échéance est la plus proche.",
  FINANCE_DECISION_REASON_TOO_SHORT: "Le motif de cette décision doit contenir au moins 4 caractères.",
  FINANCE_DECISION_REASON_TOO_LONG: "Le motif de cette décision ne peut pas dépasser 1 000 caractères.",
  PAYMENT_NOT_FOUND: "Ce paiement n’existe pas ou n’est plus disponible dans cette entreprise.",
  PAYMENT_REVISION_CONFLICT: "Ce paiement a changé entre-temps. Actualisez les données avant de réessayer.",
  PAYMENT_TRANSITION_INVALID: "Cette action n’est pas autorisée dans l’état actuel du paiement. Actualisez le paiement puis vérifiez son statut.",
  PAYMENT_SUBMITTER_MISMATCH: "Seule la personne qui a préparé ce paiement peut le soumettre à validation.",
  PAYMENT_CANCEL_ACTOR_FORBIDDEN: "Seule la personne qui a préparé ce paiement peut l’annuler tant qu’il est en cours de validation.",
  SALES_INVOICE_NOT_FOUND: "Cette facture client n’existe pas ou n’est plus disponible dans cette entreprise.",
  SALES_INVOICE_REVISION_CONFLICT: "Cette facture client a changé entre-temps. Actualisez les données avant de réessayer.",
  SALES_INVOICE_TRANSITION_INVALID: "Cette action n’est pas autorisée dans l’état actuel de la facture. Actualisez la facture puis vérifiez son statut.",
  SALES_INVOICE_SUBMITTER_MISMATCH: "Seule la personne qui a préparé cette facture peut la soumettre à validation.",
  INVOICE_EDIT_AUTHOR_ONLY: "Seule la personne qui a préparé cette facture peut la modifier.",
  INVOICE_NOT_EDITABLE: "Cette facture est déjà en validation, approuvée ou comptabilisée : elle ne peut plus être modifiée.",
  INVOICE_MANAGED_BY_SOURCE: "Cette facture vient d’un autre module (caisse, pharmacie, santé ou gaming). Corrigez-la dans ce module.",
  CASH_REJECTION_REASON_REQUIRED: "Indiquez un motif de refus d’au moins 4 caractères.",
  CASH_COUNT_TOTAL_MISMATCH: "Le total du comptage physique ne correspond pas au montant de clôture saisi. Vérifiez les coupures et quantités.",
  RECONCILIATION_COUNT_ROWS_INVALID: "Vérifiez les coupures, quantités entières, devise, compte et total du comptage physique.",
  RECONCILIATION_CASH_SESSIONS_UNRESOLVED: "Clôturez et régularisez les sessions et écarts de caisse avant le comptage global.",
  RECONCILIATION_CASH_SNAPSHOT_CHANGED: "Le compte ou les sessions ont changé depuis le comptage. Un nouveau contrôle est nécessaire.",
  RECONCILIATION_BOOK_BALANCE_UNVERIFIED: "Le solde des mouvements ne correspond pas au solde attendu. Vérifiez les écritures avant le rapprochement.",
  RECONCILIATION_HISTORICAL_REVERSAL_REVIEW_REQUIRED: "Une ancienne contrepassation nécessite une revue des mouvements de cette période.",
  RECONCILIATION_SELF_APPROVAL_FORBIDDEN: "Le préparateur ne peut pas valider son propre comptage.",
  RECONCILIATION_LEGACY_REVIEW_REQUIRED: "Ce dossier historique doit être audité avant toute nouvelle allocation ou annulation.",
  RECONCILIATION_PAYMENT_RESERVED: "Ce paiement est lié à un rapprochement. Libérez la réservation ou faites vérifier le rapprochement validé avant de poursuivre.",
  RECONCILIATION_CANCEL_FAILED: "Impossible d’annuler ce dossier. Actualisez et vérifiez son statut.",
  RECONCILIATION_EVIDENCE_REQUIRED: "Le rapprochement exige des justificatifs et des correspondances vérifiées pour toutes les opérations du périmètre.",
  RECONCILIATION_PERIOD_MISMATCH: "La période et la devise doivent correspondre exactement au relevé sélectionné.",
  RECONCILIATION_STATEMENT_ALREADY_USED: "Ce relevé est déjà utilisé dans un rapprochement. Retrouvez la session existante.",
  RECONCILIATION_AMOUNT_EXCEEDS_TRANSACTION: "Le montant dépasse le reste à rapprocher de la transaction ou du paiement.",
  RECONCILIATION_PARTIAL_NOT_SUPPORTED: "Le montant ne correspond pas intégralement à la ligne et à l’opération. La correspondance partielle doit être traitée séparément.",
  RECONCILIATION_DIRECTION_MISMATCH: "Le sens du mouvement ne correspond pas au relevé.",
  RECONCILIATION_DUPLICATE_MATCH: "Cette écriture est déjà liée à une correspondance de cette session.",
  CASH_HANDOVER_PENDING: "Une passation attend une décision. Acceptez, refusez ou annulez-la avant de clôturer.",
  CASH_HANDOVER_CONFLICT: "La passation ou la session a changé. Actualisez avant de poursuivre.",
  CASH_HANDOVER_INVALID: "Les deux caissiers doivent avoir des sessions distinctes du même compte et de la même boutique.",
  CASH_HANDOVER_FORBIDDEN: "Seul le caissier concerné peut effectuer cette décision.",
  CASH_HANDOVER_INSUFFICIENT: "Le montant dépasse le solde théorique de la session source.",
  CASH_HANDOVER_FAILED: "La passation n’a pas été enregistrée.",
  CASH_OPENING_AMOUNT_INVALID: "Le fonds d’ouverture ne peut pas être négatif.",
  CASH_OPENING_FUNDS_RESERVED: "Le fonds demandé dépasse les fonds disponibles non affectés aux autres sessions. Vérifiez la trésorerie et les sessions en cours.",
  CASH_CUSTODY_REVIEW_REQUIRED: "Une session présente un solde incohérent. Vérifiez sa situation avant de réaffecter des fonds.",
  CASH_VARIANCE_QUALIFICATION_REQUIRED: "Qualifiez d’abord l’écart dans la session de caisse source.",
  CASH_VARIANCE_REVIEW_REQUIRED: "Régularisez l’écart depuis sa session de caisse, pas depuis une écriture isolée.",
  CASH_VARIANCE_REVIEW_CONFLICT: "Le dossier a changé ou ses montants ne concordent pas. Actualisez et vérifiez les pièces.",
  CASH_VARIANCE_REVIEW_FORBIDDEN: "Une personne autorisée et indépendante de la clôture doit régulariser l’écart.",
  CASH_VARIANCE_CORRECTED_COUNT_MISMATCH: "Le montant corrigé doit correspondre au solde théorique de la session.",
  CASH_VARIANCE_LEGACY_PROOF_REQUIRED: "La pièce historique ou ses mouvements ne permettent pas une correction automatique sûre. Faites vérifier le dossier.",
  BANK_STATEMENT_AMOUNT_INVALID: "Un montant du relevé est invalide ou dépasse la précision autorisée.",
  BANK_STATEMENT_PERIOD_INVALID: "La fin de période doit être postérieure au début.",
  BANK_STATEMENT_LINE_OUTSIDE_PERIOD: "Une opération est en dehors de la période du relevé.",
  BANK_STATEMENT_LINE_ORDER_INVALID: "Classez les opérations par date croissante dans l’ordre du relevé.",
  BANK_STATEMENT_LINE_DIRECTION_INVALID: "Chaque ligne doit avoir un débit ou un crédit positif, jamais les deux.",
  BANK_STATEMENT_FILE_INVALID: "Le fichier est invalide, endommagé ou dépasse les limites autorisées.",
  BANK_STATEMENT_UNSAFE_CELL: "Les formules et liens ne sont pas autorisés dans les données importées.",
  BANK_STATEMENT_TEMPLATE_COLUMNS_INVALID: "Les colonnes ne correspondent pas au modèle DTSC.",
  BANK_STATEMENT_ROW_INVALID: "Une ligne du relevé comporte des données incorrectes.",
  BANK_STATEMENT_CLOSING_BALANCE_MISMATCH: "Le solde final ne correspond pas aux mouvements du relevé.",
  BANK_STATEMENT_RUNNING_BALANCE_MISMATCH: "Le solde courant ne correspond pas aux mouvements précédents.",
  BANK_STATEMENT_PERIOD_OVERLAP: "Un relevé couvre déjà tout ou partie de cette période pour ce compte. Vérifiez le relevé existant avant tout nouvel import.",
  BANK_STATEMENT_DUPLICATE_LINE: "Une ligne identique référencée est répétée.",
  CASH_DISCREPANCY_REASON_REQUIRED: "Un motif est obligatoire lorsqu’un écart de caisse est constaté.",
  ACCOUNTING_APPROVAL_CONFLICT: "Cette validation a déjà changé. Actualisez les données avant de prendre une nouvelle décision.",
  JOURNAL_ENTRY_UNBALANCED: "Le total des débits doit être égal au total des crédits avant la comptabilisation.",
  POSTING_RULE_NOT_FOUND: "Aucune règle comptable active ne correspond à cette opération. Vérifiez la configuration Finance.",
  POSTING_MAPPING_MISSING: "Un compte comptable requis n’est pas configuré pour cette opération.",
  CHART_OF_ACCOUNTS_NOT_FOUND: "Ce plan comptable n’existe pas dans cette entreprise.",
  CHART_OF_ACCOUNTS_REVISION_CONFLICT: "Ce plan comptable a changé entre-temps. Actualisez-le avant de recommencer.",
  CHART_OF_ACCOUNTS_CODE_LOCKED: "Le code du plan est structurel dès qu’il contient des groupes ou des comptes. Vous pouvez encore modifier ses libellés.",
  CHART_OF_ACCOUNTS_DELETE_BLOCKED: "Ce plan ne peut pas être supprimé. Seul un plan personnalisé brouillon et totalement vide peut l’être.",
  TEMPLATE_LEDGER_ACCOUNT_IMMUTABLE: "Ce compte provient du template comptable officiel. Créez un sous-compte personnalisé au lieu de modifier le compte réglementaire.",
  LEDGER_ACCOUNT_STRUCTURE_IN_USE: "Ce compte est déjà utilisé. Ses éléments structurels ne peuvent plus être modifiés ; conservez l’historique ou désactivez le compte si nécessaire.",
  SUPPLIER_RETURN_COMPENSATION_CAPACITY_RESERVED: "Une compensation déjà soumise réserve cette créance ou cette dette. Actualisez les disponibilités avant de saisir une autre opération.",
  SUPPLIER_PAYABLES_SITE_SCOPE_REQUIRED: "La dette fournisseur n’est pas rattachée à une boutique identifiable. Consultez-la avec une permission Finance sur l’ensemble de l’entreprise.",
  SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT: "Le brouillon de compensation ne correspond plus à la demande ou à sa révision. Actualisez le dossier avant de recommencer.",
  SUPPLIER_RETURN_COMPENSATION_NOT_FOUND: "Ce brouillon de compensation n’est pas disponible.",
  SUPPLIER_RETURN_COMPENSATION_PLAN_INVALID: "La compensation proposée ne correspond plus au montant disponible, à une date comptable autorisée ou aux comptes historiques. Vérifiez la dette, la créance et la configuration comptable.",
  SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED: "La créance fournisseur ou la preuve du remboursement bancaire est incomplète. Vérifiez le dossier et sa comptabilisation.",
  SUPPLIER_RETURN_REFUND_AMOUNT_INVALID: "Le remboursement dépasse la créance disponible ou ne correspond pas au tiers, à la devise ou à la date du dossier.",
  SUPPLIER_RETURN_REFUND_DOMAIN_WORKFLOW_REQUIRED: "Ce remboursement doit être traité par son circuit dédié de créance fournisseur.",
  SUPPLIER_RETURN_REFUND_REFERENCE_CONFLICT: "Cette référence bancaire est déjà utilisée pour un remboursement fournisseur.",
  SUPPLIER_RETURN_CLAIM_MAPPING_INVALID: "Choisissez un sous-compte personnalisé inutilisé du 409 dans le plan SYSCOHADA actif, sans date d’effet manuelle.",
  ACCOUNT_MAPPING_KEY_INVALID: "Cette règle comptable n’existe pas dans le registre sémantique autorisé.",
  ACCOUNT_MAPPING_ACCOUNT_INVALID: "Le compte cible n’est plus actif ou n’appartient pas à cette entreprise.",
  ACCOUNT_MAPPING_CHART_MISMATCH: "Le compte cible doit rester dans le même plan comptable que cette règle.",
  ACCOUNT_MAPPING_TEMPLATE_MANAGED: "Cette règle est gérée par un template comptable publié et ne peut pas être modifiée manuellement.",
  ACCOUNT_MAPPING_CHART_NOT_CONFIGURABLE: "Le plan comptable lié à cette règle n’est plus dans un état configurable.",
  ACCOUNT_MAPPING_ACCOUNT_TYPE_INCOMPATIBLE: "Le type du compte cible n’est pas compatible avec la règle comptable choisie.",
  ACCOUNT_MAPPING_ACCOUNT_SUBTYPE_INCOMPATIBLE: "Le sous-type du compte cible n’est pas compatible avec la règle comptable choisie.",
  ACCOUNT_MAPPING_ACTIVE_EXISTS: "Une règle active de cette nature existe déjà dans ce plan. Modifiez ou désactivez-la au lieu d’en créer une seconde.",
  ACCOUNT_MAPPING_RECORD_NOT_FOUND: "Cette règle comptable n’existe plus dans cette entreprise.",
  ACCOUNT_MAPPING_REVISION_CONFLICT: "Cette règle comptable a changé entre-temps. Actualisez-la avant de recommencer.",
  ACCOUNT_MAPPING_DATE_RANGE_INVALID: "La date de fin d’une règle ne peut pas précéder sa date de début.",

  DUPLICATE_POSTING_ATTEMPT: "Cette opération a déjà été comptabilisée. Aucune seconde écriture n’a été créée.",
  POSTING_BATCH_ALREADY_EXISTS: "Cette opération a déjà été traitée. Le lot comptable existant a été conservé.",
  ACCOUNT_IN_USE: "Ce compte est déjà utilisé dans des écritures. Désactivez-le au lieu de le supprimer.",
  SELF_APPROVAL_FORBIDDEN: "Une autre personne autorisée doit approuver cette opération.",
  JOURNAL_ENTRY_SELF_REVERSAL_FORBIDDEN: "La contrepassation doit être effectuée par une autre personne autorisée.",
  JOURNAL_ENTRY_ALREADY_REVERSED: "Cette écriture a déjà été contrepassée. Aucune seconde contrepassation n’a été créée.",
  JOURNAL_REVERSAL_INCONSISTENT: "Cette écriture est marquée comme contrepassée mais le lien de contrepassation est incomplet. Faites vérifier son historique avant de poursuivre.",
  ONLY_POSTED_ENTRY_CAN_BE_REVERSED: "Seule une écriture comptabilisée peut être contrepassée.",
  PERIODIC_ACCOUNTING_TEMPLATE_CODE_EXISTS: "Un modèle comptable périodique utilise déjà ce code dans l’entreprise.",
  PERIODIC_ACCOUNTING_TEMPLATE_NOT_FOUND: "Ce modèle comptable périodique n’existe pas dans cette entreprise.",
  PERIODIC_ACCOUNTING_TEMPLATE_VERSION_CONFLICT: "Terminez ou annulez la version de travail actuelle avant de créer une nouvelle version.",
  PERIODIC_ACCOUNTING_TEMPLATE_REVISION_CONFLICT: "Ce modèle a été modifié entre-temps. Rechargez-le avant de recommencer.",
  PERIODIC_ACCOUNTING_TEMPLATE_TRANSITION_INVALID: "Cette action n’est pas autorisée dans l’état actuel du modèle périodique.",
  PERIODIC_ACCOUNTING_TEMPLATE_SELF_APPROVAL_FORBIDDEN: "Le créateur du modèle ne peut pas approuver lui-même un modèle nécessitant une validation indépendante.",
  PERIODIC_ACCOUNTING_TEMPLATE_NOT_ACTIVE: "Activez le modèle périodique avant de l’exécuter.",
  PERIODIC_ACCOUNTING_TEMPLATE_APPROVAL_REQUIRED: "Ce modèle doit être approuvé par un validateur indépendant avant son exécution.",
  PERIODIC_ACCOUNTING_FUNCTIONAL_CURRENCY_REQUIRED: "Les traitements périodiques C4 doivent utiliser la devise fonctionnelle de l’entreprise.",
  PERIODIC_ACCOUNTING_BEFORE_START_DATE: "La date choisie précède la date de début du modèle périodique.",
  PERIODIC_ACCOUNTING_CADENCE_MISMATCH: "La date choisie ne correspond pas à la cadence configurée pour ce modèle.",
  PERIODIC_ACCOUNTING_DATE_OUTSIDE_TEMPLATE: "La date choisie se trouve en dehors de la période de validité du modèle.",
  PERIODIC_ACCOUNTING_ALLOCATION_UNBALANCED: "La répartition périodique ne produit pas un débit et un crédit égaux. Vérifiez les pourcentages d’allocation.",
  PERIODIC_ACCOUNTING_AUTO_REVERSAL_PERIOD_REQUIRED: "Aucune période comptable future ouverte n’est disponible pour la contrepassation automatique. Ouvrez la période suivante avant d’exécuter ce modèle.",
  INVENTORY_ACCOUNTING_NEGATIVE_STOCK_FORBIDDEN: "La sortie dépasse les quantités comptables valorisées disponibles.",
  INVENTORY_COST_LAYER_PRECISION_INVALID: "Les quantités des couches de coût ne peuvent pas être réparties avec la précision comptable autorisée. Faites vérifier les données de valorisation avant de poursuivre.",
  INVENTORY_TRANSFER_DOMAIN_REVERSAL_REQUIRED: "Cette écriture participe à un transfert valorisé. Une contrepassation isolée dissocierait le stock et la comptabilité. Utilisez une correction métier coordonnée.",
  INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED: "Un transfert interne ne constitue ni un achat ni une vente. La valorisation doit conserver le coût d’origine dans un circuit de transfert dédié. Ne valorisez pas séparément les deux mouvements.",
  ASSET_DEPRECIATION_NOT_ELIGIBLE: "Cette échéance d’amortissement n’est pas éligible à la comptabilisation.",
  FINANCIAL_CLOSE_BLOCKED: "La période contient encore des blocages. Corrigez-les avant la clôture.",
  FINANCIAL_CLOSE_SELF_APPROVAL_FORBIDDEN: "La clôture doit être approuvée par une autre personne autorisée.",
  FINANCE_EXCHANGE_RATE_REQUIRED: "Aucun taux de change applicable n’existe pour cette paire et cette date. Configurez un taux avant la conversion.",
  FINANCE_EXCHANGE_RATE_INVALID: "Le taux de change doit être strictement positif.",
  FINANCE_EXCHANGE_RATE_PAIR_INVALID: "La devise source et la devise cible doivent être différentes.",
  FINANCE_EXCHANGE_RATE_ACTIVE_VERSION_EXISTS: "Un taux actif existe déjà pour cette paire à cette date. Désactivez-le avec un motif avant de publier une correction.",
  FINANCE_EXCHANGE_RATE_NOT_FOUND: "Ce taux de change n’existe pas dans cette entreprise.",
  FINANCE_EXCHANGE_RATE_CONFLICT: "Le taux a changé pendant l’opération. Rechargez l’historique avant de recommencer.",
  FINANCE_CURRENCY_NOT_CONFIGURED: "Cette devise n’est pas active dans le référentiel de l’entreprise. Ajoutez-la ou activez-la avant de continuer.",
  FINANCE_CURRENCY_INACTIVE: "Cette devise est désactivée dans le référentiel de l’entreprise. Réactivez-la avant de continuer.",
  FINANCE_CURRENCY_DUPLICATE: "Cette devise existe déjà dans le référentiel de l’entreprise.",
  FINANCE_CURRENCY_NOT_FOUND: "Cette devise n’existe pas dans le référentiel modifiable de l’entreprise.",
  FINANCE_CURRENCY_IN_USE: "Cette devise est encore utilisée par la configuration Finance, un compte financier ou un taux actif. Retirez d’abord ces dépendances avant de la désactiver.",
  FINANCE_CURRENCY_INPUT_INVALID: "Vérifiez le code, le nom, la précision et la règle d’arrondi de la devise.",
  FINANCE_AMOUNT_MUST_BE_POSITIVE: "Le montant doit être strictement supérieur à zéro.",
  PAYMENT_AMOUNT_INVALID: "Le montant du paiement doit être strictement positif.",
  EXPENSE_NOT_READY_FOR_SETTLEMENT: "Cette dépense n’est pas encore comptabilisée en charge directe. Terminez la comptabilisation avant de préparer son règlement, ou utilisez Dettes fournisseurs pour une facture d’achat.",
  EXPENSE_PAYMENT_SOURCE_REQUIRED: "Un règlement de dépense doit être sortant et lié à une dépense comptabilisée, avec un compte financier actif. Ne renseignez pas un tiers ou une paie distincte.",
  EXPENSE_PAYMENT_TYPE_REQUIRED: "Choisissez le type de règlement de dépense pour payer cette charge. Les paiements fournisseurs utilisent le circuit Dettes fournisseurs.",
  EXPENSE_PAYMENT_CURRENCY_MISMATCH: "La devise du règlement doit correspondre à celle de la dépense. Préparez d’abord une conversion de trésorerie si nécessaire.",
  EXPENSE_PAYMENT_SITE_MISMATCH: "Le compte choisi appartient à une autre boutique. Sélectionnez un compte de la boutique concernée ou un compte général autorisé.",
  EXPENSE_PAYMENT_EXCEEDS_REMAINING: "Le montant dépasse le solde de dépense restant à régler, en tenant compte des ordres déjà préparés. Actualisez le dossier.",
  EXPENSE_PAYMENT_INSUFFICIENT_FUNDS: "Ce compte ne possède pas assez de fonds disponibles pour confirmer le règlement. Approvisionnez-le ou choisissez un autre compte autorisé.",
  EXPENSE_SETTLEMENT_NOT_POSTABLE: "Le règlement ne peut pas être comptabilisé : vérifiez la dépense source, l’écriture initiale et le compte financier.",
  EXPENSE_REQUIRES_SPECIALIZED_ACCOUNTING: "Cette dépense doit être comptabilisée par le circuit Factures fournisseurs, Stocks, Immobilisations ou Fiscalité. Une simple dépense budgétaire ne suffit pas.",
  EXPENSE_EMPLOYEE_TREATMENT_MISMATCH: "Pour rembourser un collaborateur, sélectionnez un bénéficiaire et le traitement comptable « Remboursement au personnel ».",
  EXPENSE_BUDGET_ACCOUNT_NOT_POSTABLE: "Le compte de charge associé à la ligne budgétaire n’est pas actif ou ne peut pas recevoir cette écriture. Corrigez son imputation comptable.",
  PAYMENT_FINANCIAL_ACCOUNT_REQUIRED: "Sélectionnez un compte financier actif avant de confirmer ce paiement.",
  PAYMENT_FINANCIAL_ACCOUNT_INVALID: "Le compte financier sélectionné n’est plus actif ou ne correspond pas à ce paiement.",
  PAYMENT_METHOD_ACCOUNT_MISMATCH: "Le type du compte financier ne correspond pas au moyen de paiement sélectionné.",
  OPEN_CASH_SESSION_REQUIRED: "Aucune caisse ouverte compatible n’est disponible pour ce paiement en espèces. Ouvrez une caisse sur le compte sélectionné puis réessayez.",
  PAYMENT_CASH_SESSION_INVALID: "La caisse rattachée à ce paiement ne correspond plus au compte financier attendu. Ouvrez une caisse compatible puis réessayez.",
  PAYMENT_CASH_SESSION_AMBIGUOUS: "Plusieurs caisses sont ouvertes sur ce compte. Utilisez la caisse du confirmateur ou fermez les caisses concurrentes avant de confirmer ce paiement.",
  PAYMENT_CASH_SESSION_PENDING_VALIDATION: "La caisse précédemment liée à ce paiement est en attente de validation de clôture. Ouvrez une nouvelle caisse compatible sur le même compte puis confirmez à nouveau.",
  PAYMENT_CASH_SESSION_CLOSING: "La caisse précédemment liée à ce paiement est en cours de clôture. Terminez la clôture ou ouvrez une nouvelle caisse autorisée sur le même compte, puis réessayez.",
  PAYMENT_CASH_SESSION_CLOSED: "La caisse précédemment liée à ce paiement est fermée. Ouvrez une nouvelle caisse compatible sur le même compte puis réessayez.",
  PAYMENT_NOT_APPROVED: "Ce paiement doit être approuvé avant sa confirmation. Rechargez-le et vérifiez son statut.",
  RETAIL_INVENTORY_COST_LAYER_REQUIRED: "Les articles vendus n’ont pas de couche de coût valorisée. Régularisez le coût réel d’acquisition dans le stock avant de confirmer.",
  RETAIL_INVOICE_STOCK_INSUFFICIENT: "Le stock disponible ne permet pas de livrer cette facture. Vérifiez les réservations et les quantités.",
  RETAIL_INVOICE_PAYMENT_EXCEEDS_OUTSTANDING: "Le solde de la facture ou de la créance ne couvre plus le paiement. Actualisez la facture.",
  RETAIL_INVOICE_FINANCIAL_ACCOUNT_SITE_MISMATCH: "Le compte financier sélectionné ne correspond pas à la boutique de la facture.",
  INVENTORY_COST_LAYER_REQUIRED: "Ce stock n'est pas valorisé avec un coût d'acquisition disponible.",
  NGO_ACCOUNTING_FRAMEWORK_REQUIRED: "Le référentiel SYCEBNL publié et applicable est requis. Aucun plan commercial ne sera installé automatiquement. Consultez la préparation comptable.",
  FINANCE_CONFIGURATION_NOT_READY: "Une configuration comptable nécessaire manque pour cette écriture. Vérifiez les comptes associés, le journal et la période.",
  POSTING_ACCOUNT_MAPPING_REQUIRED: "Une correspondance vers un compte comptable actif est nécessaire pour enregistrer l'écriture.",
  RETAIL_INVENTORY_VALUATION_CURRENCY_AMBIGUOUS: "La valorisation utilise plusieurs devises de coût incompatibles avec cette facture.",
  PAYMENT_SELF_CONFIRMATION_FORBIDDEN: "La confirmation doit être effectuée par une troisième personne autorisée, différente de l’initiateur et du validateur du paiement.",
  REFUND_PAYMENT_SELF_CONFIRMATION_FORBIDDEN: "La confirmation du remboursement doit être effectuée par une troisième personne autorisée, différente de l’initiateur et du validateur.",
  REFUND_FINANCIAL_INVERSE_NOT_READY: "Ce remboursement n’est pas encore prêt à être décaissé. L’inversion de l’encaissement et l’avoir client doivent d’abord être finalisés.",
  REFUND_ALLOCATION_INVERSE_REQUIRED: "L’encaissement d’origine doit d’abord être inversé de façon contrôlée avant de confirmer ce remboursement.",
  REFUND_ALLOCATION_REVERSAL_CONFLICT: "Ce remboursement a déjà été réservé pour une autre créance ou un autre montant. Rechargez le dossier et vérifiez la référence d’origine.",
  REFUND_CREDIT_NOTE_NOT_READY: "L’avoir client correspondant doit être comptabilisé avant de confirmer ce remboursement.",
  REFUND_FINANCIAL_INVERSE_CONFLICT: "La préparation financière de ce remboursement ne correspond plus à l’avoir attendu. Rechargez les données et faites vérifier le dossier.",
  REFUND_SPECIALIZED_CONFIRMATION_REQUIRED: "Ce remboursement doit être confirmé par le workflow de remboursement client afin de préserver la créance, la trésorerie et la comptabilité.",
  RETAIL_INVOICE_REFUND_ACCOUNT_SITE_MISMATCH: "Le compte de remboursement doit appartenir à la même boutique et utiliser la même devise que la facture Retail d’origine.",
  RETAIL_INVOICE_REFUND_CUSTOMER_CURRENCY_MISMATCH: "Le remboursement ne correspond pas au client ou à la devise de la facture Retail d’origine.",
  RETAIL_INVOICE_REFUND_PAYMENT_REQUIRED: "La facture Retail nécessite un remboursement Finance identifié avant toute inversion d’encaissement.",
  PAYMENT_CASH_SESSION_BINDING_REQUIRED: "Ce paiement en espèces récent n’est rattaché à aucune caisse. Créez-le depuis une caisse ouverte ou corrigez son rattachement avant de confirmer.",
  PAYMENT_TREASURY_TRANSACTION_MISSING: "La transaction de trésorerie confirmée liée à ce paiement est introuvable. Faites vérifier l’historique financier avant de contrepasser le paiement.",
  PAYMENT_TREASURY_TRANSACTION_INCONSISTENT: "Plusieurs transactions de trésorerie confirmées sont liées à ce paiement. La contrepassation est bloquée pour éviter une correction de solde incorrecte.",
  PAYMENT_CASH_MOVEMENT_INCONSISTENT: "Les mouvements de caisse liés à ce paiement sont incomplets ou ambigus. La contrepassation est bloquée jusqu’à vérification de l’historique.",
  PAYMENT_JOURNAL_INCONSISTENT: "Plusieurs écritures comptables actives sont liées à ce paiement. La contrepassation est bloquée jusqu’à vérification comptable.",
  PAYMENT_GAMING_SCOPE_INVALID: "Ce paiement ne correspond plus au client ou à la devise de l’encaissement Gaming lié. Rechargez les données avant de continuer.",
  PAYMENT_GAMING_CONVERGENCE_FAILED: "Le paiement est confirmé, mais la mise à jour de l’encaissement Gaming n’a pas pu être terminée. Réessayez la confirmation pour relancer la synchronisation.",
  PAYMENT_COUNTERPARTY_AMBIGUOUS: "Un paiement ne peut pas cibler simultanément un tiers et un collaborateur.",
  PAYMENT_COUNTERPARTY_INVALID: "Le tiers sélectionné ne correspond pas au type ou au sens de ce paiement.",
  PAYMENT_EMPLOYEE_INVALID: "Le collaborateur sélectionné n’est plus actif dans cette entreprise.",
  PAYABLE_ALLOCATION_SCOPE_OR_AMOUNT_INVALID: "Ce paiement fournisseur ne correspond pas au fournisseur, à la devise ou au solde de la dette sélectionnée.",
  RECEIVABLE_ALLOCATION_SCOPE_OR_AMOUNT_INVALID: "Cet encaissement ne correspond pas au client, à la devise ou au solde de la créance sélectionnée.",
  PAYROLL_RUN_REQUIRED: "Sélectionnez une paie approuvée pour créer un paiement de paie.",
  PAYROLL_PAYMENT_TYPE_REQUIRED: "Une référence de paie ne peut être utilisée que pour un paiement de paie.",
  PAYROLL_PAYMENT_DIRECTION_INVALID: "Un paiement de paie doit être un décaissement sortant.",
  PAYROLL_PAYMENT_COUNTERPARTY_INVALID: "Le paiement d’une paie globale doit référencer la paie elle-même, sans tiers ni collaborateur individuel.",
  PAYROLL_RUN_NOT_PAYABLE: "La paie sélectionnée n’est pas approuvée ou n’est plus payable.",
  PAYROLL_PAYMENT_CURRENCY_MISMATCH: "La devise du paiement doit être identique à celle de la paie approuvée.",
  PAYROLL_PAYMENT_EXCEEDS_REMAINING: "Le paiement dépasse le solde restant de cette paie. Vérifiez les paiements déjà préparés ou confirmés.",
  SUPPLIER_PARTY_INVALID: "Ce fournisseur n’est pas relié à un tiers fournisseur actif. Corrigez la fiche fournisseur avant de poursuivre.",
  SALES_INVOICE_FULFILLMENT_ORDER_REQUIRED: "Une livraison facturée doit être reliée à sa commande client.",
  SALES_INVOICE_FULFILLMENT_INVALID: "La livraison sélectionnée n’appartient pas à cette commande ou n’est pas encore facturable.",
  SALES_INVOICE_CONTRACT_INVALID: "Le contrat sélectionné n’est pas actif pour ce client.",
  SALES_INVOICE_PROJECT_INVALID: "Le projet sélectionné n’est pas actif dans cette entreprise.",
  SALES_INVOICE_ORDER_CURRENCY_MISMATCH: "La devise de la facture doit correspondre à celle de la commande client.",
  SALES_INVOICE_CONTRACT_CURRENCY_MISMATCH: "La devise de la facture doit correspondre à celle du contrat sélectionné.",
  SUPPLIER_INVOICE_RECEIPT_PURCHASE_REQUIRED: "Une réception fournisseur doit être reliée à son achat d’origine.",
  SUPPLIER_INVOICE_PROJECT_INVALID: "Le projet sélectionné n’est pas actif dans cette entreprise.",
  SUPPLIER_INVOICE_ASSET_INVALID: "L’actif sélectionné n’est pas disponible pour cette facture fournisseur.",
  SUPPLIER_INVOICE_ASSET_SUPPLIER_MISMATCH: "L’actif sélectionné est rattaché à un autre fournisseur.",
  SUPPLIER_INVOICE_ASSET_PURCHASE_MISMATCH: "L’actif sélectionné est rattaché à un autre achat.",
  SUPPLIER_INVOICE_ASSET_CURRENCY_MISMATCH: "La devise de la facture ne correspond pas à celle de l’actif sélectionné.",
  SALES_CREDIT_NOTE_EXCEEDS_OPEN_RECEIVABLE: "Le montant de l’avoir dépasse le solde client encore ouvert. Rechargez la créance avant de comptabiliser l’avoir.",
  INVENTORY_RETURN_RECOVERY_DOMAIN_REVERSAL_REQUIRED:"Cette écriture est liée à une récupération de stock exécutée. Une correction coordonnée du stock et de sa valorisation est nécessaire.",
  SUPPLIER_RETURN_DOMAIN_REVERSAL_REQUIRED: "Cette écriture appartient à un retour fournisseur expédié ou rapproché. Une correction coordonnée du stock et de la dette est nécessaire.",
  SUPPLIER_RETURN_PAYABLE_RESERVED: "Une partie de cette dette est réservée à un avoir fournisseur en attente de rapprochement. Réduisez le montant affecté ou comptabilisez d’abord l’avoir lié.",
  SUPPLIER_RETURN_CREDIT_REFERENCE_REQUIRED: "Renseignez ensemble le retour expédié et la référence de l’avoir reçu du fournisseur.",
  SUPPLIER_RETURN_FX_RECONCILIATION_PENDING: "Un retour fournisseur multidevise expédié attend son avoir comptabilisé. Terminez ce rapprochement avant toute écriture affectant ses comptes et dimensions historiques.",
  SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED: "Cette facture est liée à un retour fournisseur expédié. Rapprochez l’avoir de ce retour avant toute comptabilisation.",
  SUPPLIER_RETURN_CREDIT_REPLACEMENT_INVALID: "Le remplacement exige le document rejeté actuel, sa révision et une nouvelle référence fournisseur. Un document remplacé ne peut plus être soumis. Actualisez les données.",
  SUPPLIER_CREDIT_NOTE_EXCEEDS_OPEN_PAYABLE: "Le montant de l’avoir fournisseur dépasse le solde de dette encore ouvert. Rechargez la dette avant de comptabiliser l’avoir.",
  SALES_CREDIT_NOTE_CURRENCY_MISMATCH: "La devise de l’avoir ne correspond plus à celle de la créance.",
  SUPPLIER_CREDIT_NOTE_CURRENCY_MISMATCH: "La devise de l’avoir ne correspond plus à celle de la dette.",
  TREASURY_LEDGER_ACCOUNT_INVALID: "Le compte comptable sélectionné n’est plus disponible dans cette entreprise.",
  TREASURY_LEDGER_SUBTYPE_MISMATCH: "Le compte comptable choisi ne correspond pas au type de compte financier.",
  TREASURY_LEDGER_CURRENCY_MISMATCH: "La devise du compte comptable ne correspond pas à la devise du compte financier.",
  TREASURY_RESPONSIBLE_USER_INVALID: "Le responsable sélectionné n’est pas un membre actif de cette entreprise.",
  TREASURY_SITE_INVALID: "Le site sélectionné n’est pas actif dans cette entreprise.",
  TREASURY_ACCOUNT_NOT_FOUND: "Ce compte financier n’existe pas ou a déjà été archivé.",
  TREASURY_ACCOUNT_CONFLICT: "Ce compte a été modifié entre-temps. Rechargez-le avant de recommencer.",
  TREASURY_ACCOUNT_BALANCE_NOT_ZERO: "Ce compte conserve un solde. Transférez ou régularisez ce solde avant de l’archiver.",
  TREASURY_ACCOUNT_ACTIVE_CASH_SESSION: "Une session de caisse est encore ouverte sur ce compte. Clôturez-la avant l’archivage.",
  TREASURY_ACCOUNT_PENDING_TRANSFER: "Un transfert non terminé utilise encore ce compte. Terminez ou annulez ce transfert avant l’archivage.",
  TRANSFER_ACCOUNTS_INVALID: "Sélectionnez deux comptes financiers actifs et différents de cette entreprise.",
  TRANSFER_INSUFFICIENT_OPERATIONAL_BALANCE: "Le solde disponible du compte source est insuffisant pour ce transfert.",
  TRANSFER_NOT_FOUND: "Ce transfert n’existe pas dans cette entreprise.",
  TRANSFER_NOT_APPROVED: "Ce transfert doit être approuvé avant son exécution.",
  TRANSFER_JOURNAL_REQUIRED: "Aucun journal comptable actif ne permet de comptabiliser ce transfert.",
  TRANSFER_APPROVER_NOT_ELIGIBLE: "Le validateur sélectionné n’est plus autorisé pour ce transfert. Choisissez un validateur proposé par DTSC.",
  TRANSFER_APPROVAL_NOT_ASSIGNED: "Aucun validateur n’est encore affecté à ce transfert.",
  TRANSFER_APPROVER_NOT_ALLOWED: "Ce transfert est affecté à un autre validateur autorisé.",
  TRANSFER_SELF_APPROVAL_FORBIDDEN: "L’auto-validation n’est pas autorisée pour ce transfert. Un administrateur entreprise peut l’autoriser uniquement lorsqu’aucun autre validateur n’est disponible.",
  TRANSFER_APPROVAL_CONFLICT: "La validation de ce transfert a changé entre-temps. Rechargez les données avant de recommencer.",
  TRANSFER_CONFLICT: "Ce transfert a changé entre-temps. Rechargez les données avant de recommencer.",
  FUNDING_OPERATION_NOT_FOUND: "Ce financement n’existe pas ou n’est plus disponible dans cette entreprise.",
  FUNDING_OPERATION_CONFLICT: "Ce financement a changé entre-temps. Actualisez les données avant de réessayer.",
  FUNDING_OPERATION_NOT_APPROVED: "Ce financement doit être approuvé avant sa confirmation.",
  FUNDING_OPERATION_NOT_REVERSIBLE: "Ce financement n’est plus dans un état permettant sa contrepassation.",
  FUNDING_FINANCIAL_ACCOUNT_INVALID: "Le compte de trésorerie choisi n’est plus actif ou ne correspond plus à ce financement.",
  FUNDING_CASH_SESSION_REQUIRED: "Ouvrez une session de caisse sur le compte sélectionné avant de recevoir ce financement en espèces.",
  FUNDING_CASH_SESSION_INVALID: "La session de caisse choisie n’est plus ouverte ou ne correspond pas au compte destinataire.",
  FUNDING_CASH_SESSION_AMBIGUOUS: "Plusieurs sessions de caisse sont ouvertes sur ce compte. Choisissez explicitement celle qui reçoit les fonds.",
  FUNDING_CASH_SESSION_NOT_ALLOWED: "Une session de caisse ne peut être liée qu’à un financement reçu sur un compte Caisse.",
  FUNDING_COUNTERPART_ACCOUNT_REQUIRED: "Choisissez le compte de passif qui porte la dette envers l’associé.",
  FUNDING_COUNTERPART_ACCOUNT_INVALID: "Le compte de contrepartie doit être un compte de passif actif et comptabilisable de cette entreprise.",
  FUNDING_COUNTERPART_NOT_ALLOWED: "Un compte de dette d’associé ne doit être renseigné que pour une avance d’associé.",
  FUNDING_APPROVER_NOT_ELIGIBLE: "Le validateur sélectionné n’est pas autorisé à valider ce financement.",
  FUNDING_APPROVAL_NOT_ASSIGNED: "Aucun validateur n’est affecté à ce financement.",
  FUNDING_APPROVER_NOT_ALLOWED: "Ce financement est affecté à un autre validateur autorisé.",
  FUNDING_SELF_APPROVAL_FORBIDDEN: "Une autre personne autorisée doit approuver ce financement.",
  FUNDING_APPROVAL_CONFLICT: "La validation de ce financement a changé entre-temps. Actualisez les données.",
  FUNDING_CONFIRMATION_ACTOR_FORBIDDEN: "La confirmation doit être effectuée par une troisième personne autorisée, différente de l’initiateur et du validateur.",
  FUNDING_REVERSAL_ACTOR_FORBIDDEN: "La contrepassation doit être effectuée par une autre personne autorisée, indépendante des acteurs précédents.",
  FUNDING_REVERSAL_INSUFFICIENT_BALANCE: "Le solde actuel du compte est insuffisant pour contrepasser ce financement sans créer un solde négatif.",
  FUNDING_IDEMPOTENCY_CONFLICT: "Cette demande a déjà été utilisée avec des informations différentes. Rechargez puis recommencez.",
  FUNDING_CONFIRMATION_INCONSISTENT: "Ce financement est confirmé mais ses effets financiers sont incomplets. Aucune écriture en double n’a été créée.",
  FUNDING_POSTED_ENTRY_MISSING: "L’écriture comptable d’origine de ce financement est introuvable ; la contrepassation est bloquée.",
  FUNDING_OPERATION_NOT_POSTABLE: "Ce financement n’est pas dans un état permettant sa comptabilisation.",
  CASH_SESSION_NOT_FOUND: "Cette session de caisse n’existe pas dans cette entreprise.",
  CASH_SESSION_ALREADY_ACTIVE: "Une caisse est déjà ouverte ou en cours de clôture sur ce compte pour ce caissier. Utilisez cette caisse ou terminez sa clôture avant d’en ouvrir une autre.",
  SALES_INVOICE_CANCEL_ACTOR_FORBIDDEN: "Seule la personne qui a créé cette facture peut l’annuler.",
  SUPPLIER_INVOICE_CANCEL_ACTOR_FORBIDDEN: "Seule la personne qui a créé cette facture peut l’annuler.",
  CASH_SESSION_NOT_OWNED: "Seul le caissier qui a ouvert cette session peut la clôturer.",
  CASH_RECOUNT_STORE_CLOSE_PENDING: "La clôture journalière de la boutique attend encore une décision. Attendez-la avant de recompter cette caisse.",
  BANK_STATEMENT_ACCOUNT_INVALID: "Choisissez un compte bancaire actif, dans la devise du relevé.",
  FUNDING_TYPE_INVALID: "Choisissez la nature du financement.",
  RECONCILIATION_ACCOUNT_INVALID: "Ce compte n’est pas disponible pour un rapprochement. Choisissez un compte actif de vos boutiques.",
  RECONCILIATION_STATEMENT_INVALID: "Ce relevé n’est pas encore complètement importé, ou il est déjà rapproché.",
  RECONCILIATION_STATEMENT_NOT_READY: "Ce relevé n’est pas encore complètement importé, ou il est déjà rapproché.",
  RECONCILIATION_DIFFERENCE_UNRESOLVED: "Le solde du relevé et celui de vos comptes ne sont pas encore égaux. Rapprochez ou enregistrez les opérations manquantes, puis soumettez.",
  RECONCILIATION_AMOUNT_EXCEEDS_BANK_LINE: "Le montant dépasse ce qui reste à rapprocher sur cette ligne du relevé.",
  RECONCILIATION_AMOUNT_INVALID: "Saisissez un montant supérieur à zéro.",
  RECONCILIATION_BANK_LINE_INVALID: "Cette ligne du relevé est déjà rapprochée ou hors de la période. Choisissez-en une autre.",
  RECONCILIATION_TRANSACTION_INVALID: "Ce mouvement est déjà rapproché, ou n’appartient pas au compte ou à la période.",
  RECONCILIATION_PAYMENT_INVALID: "Ce paiement n’est pas confirmé, ou n’appartient pas au compte ou à la période.",
  RECONCILIATION_LINKED_PAYMENT_INVALID: "Le paiement de ce mouvement n’est pas confirmé, ou sa date est hors de la période.",
  RECONCILIATION_JOURNAL_ENTRY_INVALID: "Cette écriture ne correspond pas au mouvement choisi.",
  RECONCILIATION_MATCH_TARGET_CONFLICT: "Le paiement choisi n’est pas celui de ce mouvement.",
  RECONCILIATION_MATCH_TARGET_REQUIRED: "Choisissez la ligne du relevé et le mouvement qui lui correspond.",
  RECONCILIATION_SESSION_NOT_FOUND: "Ce rapprochement est introuvable ou n’appartient pas à vos boutiques.",
  RECONCILIATION_NOT_FOUND: "Ce rapprochement est introuvable ou n’appartient pas à vos boutiques.",
  RECONCILIATION_SESSION_NOT_OPEN: "Ce rapprochement n’est plus ouvert aux modifications.",
  RECONCILIATION_SUBMITTER_MISMATCH: "Seule la personne qui a préparé ce rapprochement peut le soumettre ou l’annuler.",
  CASH_SESSION_CONFLICT: "Cette caisse a changé entre-temps. Rechargez les données avant de recommencer.",
  ACCOUNTING_APPROVER_NOT_ELIGIBLE: "Le validateur sélectionné n’est plus autorisé pour cette clôture. Choisissez un validateur proposé par DTSC.",
  ACCOUNTING_APPROVAL_NOT_ASSIGNED: "Aucun validateur n’est encore affecté à cette clôture. Affectez-en un avant de prendre une décision.",
  ACCOUNTING_APPROVAL_ALREADY_PENDING: "Cette clôture possède déjà un validateur actif. Rechargez les données pour voir l’affectation actuelle.",
  ACCOUNTING_APPROVER_NOT_ALLOWED: "Cette clôture est affectée à un autre validateur autorisé.",
  ACCOUNTING_SELF_APPROVAL_FORBIDDEN: "L’auto-validation n’est pas autorisée pour cette clôture. Choisissez un autre validateur autorisé.",
  CASH_SESSION_APPROVER_ASSIGNMENT_FAILED: "Le validateur n’a pas pu être affecté à cette clôture. Rechargez les données puis réessayez.",
  FINANCE_DUPLICATE: "Une donnée identique existe déjà dans cette entreprise.",
};

function financeServerErrorMessage(code: string) {
  if (FINANCE_ERROR_MESSAGES[code]) return FINANCE_ERROR_MESSAGES[code];
  if (code.includes("REVISION_CONFLICT") || code.endsWith("_CONFLICT")) {
    return "Cette opération a changé entre-temps. Actualisez les données avant de réessayer.";
  }
  if (code.includes("TRANSITION_INVALID") || code.endsWith("_NOT_SUBMITTED")) {
    return "Cette action n’est pas autorisée dans l’état actuel de l’opération. Actualisez les données puis vérifiez son statut.";
  }
  if (code.includes("SUBMITTER_MISMATCH")) {
    return "Seule la personne qui a préparé cette opération peut la soumettre à l’étape suivante.";
  }
  if (code.includes("REJECTION_REASON_REQUIRED")) {
    return "Indiquez un motif de refus d’au moins 4 caractères.";
  }
  if (code.endsWith("_NOT_FOUND")) {
    return "L’élément financier demandé est introuvable ou n’est plus disponible.";
  }
  if (code.includes("FORBIDDEN")) {
    return "Vous ne disposez pas de l’autorisation nécessaire pour cette action.";
  }
  if (code.includes("REQUIRED")) {
    return "Une information ou une configuration requise manque pour terminer cette opération.";
  }
  if (code.includes("INVALID")) {
    return "Certaines informations de cette opération sont invalides ou ne correspondent plus à son contexte.";
  }
  return "L’opération financière n’a pas pu être terminée. Vérifiez les données et le statut de l’opération.";
}

/** Reading is part of the work: opening an invoice form alone reads seven lists. Every write keeps its own, lower limit. */
const FINANCE_READS_PER_HOUR = 1200;

export async function authorizeFinanceRequest(
  req: Request,
  organizationId: string,
  moduleCode: EnterpriseFinanceModuleCode,
  action: EnterpriseFinanceAction,
  options?: { mutation?: boolean; limit?: number; windowMs?: number },
) {
  if (options?.mutation && !isSameOriginRequest(req)) return { ok: false as const, response: NextResponse.json({ error: "Forbidden", message: "Cette action doit être lancée depuis DTSC Platform." }, { status: 403 }) };
  const session = await getSession();
  if (!session) return { ok: false as const, response: NextResponse.json({ error: "Unauthorized", message: "Votre session a expiré. Reconnectez-vous pour continuer." }, { status: 401 }) };
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-finance:${moduleCode}:${action}:${session.userId}`), options?.limit || (action === "view" && !options?.mutation ? FINANCE_READS_PER_HOUR : 120), options?.windowMs || 3600000);
  if (!limited.ok) return { ok: false as const, response: NextResponse.json({ error: "Too many requests", message: "Trop de tentatives ont été effectuées. Réessayez plus tard." }, { status: 429 }) };
  const access = await getEnterpriseAccountingAccess({ session, organizationId, moduleCode, action });
  if (!access) return { ok: false as const, response: NextResponse.json({ error: "Forbidden", message: "Vous ne disposez pas de la permission Finance nécessaire pour cette action." }, { status: 403 }) };
  if (!await companyWideFinanceAllowed(organizationId, session.userId, moduleCode)) return { ok: false as const, response: NextResponse.json({ error: "FINANCE_GLOBAL_ACCESS_REQUIRED", message: FINANCE_ERROR_MESSAGES.FINANCE_GLOBAL_ACCESS_REQUIRED }, { status: 403 }) };
  return { ok: true as const, session, access };
}

export function financeValidationErrorResponse(error: ZodError, fallbackCode = "FINANCE_INPUT_INVALID") {
  const firstIssue = error.issues[0];
  const field = firstIssue?.path?.length ? String(firstIssue.path[0]) : undefined;
  const reasonTooShort = field === "reason" && (
    firstIssue?.code === "invalid_type"
    || firstIssue?.code === "too_small"
    || firstIssue?.code === "custom"
  );
  const reasonTooLong = field === "reason" && firstIssue?.code === "too_big";
  const code = reasonTooLong
    ? "FINANCE_DECISION_REASON_TOO_LONG"
    : reasonTooShort
      ? "FINANCE_DECISION_REASON_TOO_SHORT"
      : fallbackCode;
  const message = FINANCE_ERROR_MESSAGES[code] || FINANCE_ERROR_MESSAGES.FINANCE_INPUT_INVALID;
  const fieldErrors = error.issues.slice(0, 12).map((issue) => ({
    field: issue.path.length ? issue.path.map(String).join(".") : "form",
    validation: issue.code,
  }));
  return NextResponse.json({ error: code, message, details: { fieldErrors } }, { status: 400 });
}

export function financeErrorResponse(error: unknown, fallback = "FINANCE_OPERATION_FAILED") {
  if (error instanceof EnterpriseAccountingError) {
    return NextResponse.json({ error: error.code, message: financeServerErrorMessage(error.code), details: error.details }, { status: error.status });
  }
  if (error && typeof error === "object" && "code" in error && error.code === "P2002") return NextResponse.json({ error: "FINANCE_DUPLICATE", message: FINANCE_ERROR_MESSAGES.FINANCE_DUPLICATE }, { status: 409 });
  console.error(fallback, error);
  return NextResponse.json({ error: fallback, message: financeServerErrorMessage(fallback), details: undefined }, { status: 500 });
}

export function financeListParams(req: Request) {
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") || 25) || 25));
  return { page, pageSize, search: url.searchParams.get("search")?.trim() || undefined, status: url.searchParams.get("status")?.trim() || undefined };
}

/** Strict civil-day validation before UTC-normalized query boundaries for Finance lists. */
export function financeBusinessDateRange(req: Request) {
  const params = new URL(req.url).searchParams;
  const fromText = params.get("dateFrom") || "";
  const toText = params.get("dateTo") || "";
  const valid = (value: string) => {
    if (!value) return true;
    return isValidEnterpriseActivityCivilDate(value);
  };
  if (!valid(fromText) || !valid(toText) || (fromText && toText && fromText > toText)) {
    return { ok: false as const, response: NextResponse.json({ error: "FINANCE_DATE_RANGE_INVALID", message: "Vérifiez les dates : utilisez un calendrier valide et une date de fin postérieure ou égale au début." }, { status: 400 }) };
  }
  return { ok: true as const, from: fromText ? new Date(`${fromText}T00:00:00.000Z`) : null, to: toText ? new Date(`${toText}T23:59:59.999Z`) : null };
}
