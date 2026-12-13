import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { NextResponse } from "next/server";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";

const BUSINESS_ERROR_MESSAGES: Record<string, { fr: string; en: string }> = {
  NGO_IN_KIND_POSITION_ALREADY_EXISTS:{fr:"Une position de stock existe déjà. Sélectionnez-la dans les positions existantes.",en:"A stock balance already exists. Select it under existing positions."},
  NGO_IN_KIND_ACCESS_DENIED:{fr:"Droits Conventions et Stock requis.",en:"Agreement and Inventory permissions required."},
  NGO_IN_KIND_APPROVAL_REQUIRED:{fr:"La réception doit être confirmée dans le registre des dons par un gestionnaire distinct.",en:"Receipt must be confirmed in the donation register by a different manager."},
  NGO_IN_KIND_ESTIMATE_INVALID:{fr:"Vérifiez quantité, référence, devise et justification de l’estimation.",en:"Check quantity, reference, currency and estimate basis."},
  NGO_DISTRIBUTION_ACCESS_DENIED: {fr:"Droits Tiers, Projets et Stock requis.",en:"Parties, Projects and Inventory permissions required."},
  NGO_DISTRIBUTION_NOT_FOUND: {fr:"Demande de distribution introuvable.",en:"Distribution request not found."},
  NGO_DISTRIBUTION_STOCK_INVALID: {fr:"Stock ou unité non admissible. Actualisez la sélection avant de confirmer.",en:"Ineligible stock or unit. Refresh the selection before confirming."},
  NGO_DISTRIBUTION_APPROVAL_REQUIRED: {fr:"Confirmez la remise via le dossier de distribution et un gestionnaire distinct.",en:"Confirm delivery through the distribution record with a different manager."},
  NGO_DISTRIBUTION_VALUATION_REQUIRED: {fr:"Sortie bloquée : le traitement comptable ONG du stock valorisé doit être configuré et validé.",en:"Issue blocked: NGO accounting treatment of valued stock must be configured and validated."},
  NGO_PROGRAM_CLOSED: {fr:"Ce programme est clôturé. Réactivez-le avant une nouvelle inscription ou affectation.",en:"This program is closed. Reopen it before a new enrollment or assignment."},
  NGO_PROGRAM_BUDGET_CLOSURE_REQUIRED:{fr:"Régularisez les engagements budgétaires de tous les projets du programme avant la clôture. Contactez le gestionnaire financier.",en:"Resolve budget commitments across all program projects before closure. Contact the finance manager."},
  NGO_FIELD_ISSUE_TYPE_INVALID:{fr:"Ce type de retour terrain est réservé aux projets non lucratifs des ONG/ASBL actives.",en:"This field feedback type is restricted to nonprofit projects in active NGOs."},
  NGO_RETURN_REQUEST_INVALID:{fr:"Demande de restitution invalide ou introuvable.",en:"Return request invalid or not found."},
  NGO_RETURN_REQUEST_LIMIT:{fr:"Vérifiez la convention, les crédits rapprochés et les demandes déjà en cours.",en:"Check the agreement, reconciled credits and existing requests."},
  NGO_RETURN_DECISION_FORBIDDEN:{fr:"Seul le demandeur peut retirer sa demande. Les autres décisions exigent un gestionnaire indépendant.",en:"Only the requester may withdraw. Other decisions require an independent manager."},
  NGO_RETURN_EVIDENCE_IN_USE:{fr:"Cette preuve est utilisée par une demande. Rouvrez la demande avant de corriger la preuve.",en:"This evidence is linked to a request. Reopen the request before correcting the evidence."},
  NGO_BANK_RETURN_INVALID:{fr:"Preuve bancaire de restitution invalide ou déjà attribuée.",en:"Invalid or already attributed return bank evidence."},
  NGO_BANK_RETURN_LIMIT:{fr:"La restitution excède les crédits rapprochés attribués ou les sources sont incohérentes.",en:"Return exceeds attributed reconciled credits or sources are inconsistent."},
  NGO_GOVERNANCE_BODY_INVALID:{fr:"Organe statutaire actif introuvable dans cette organisation.",en:"Active statutory body not found in this organization."},
  NGO_GOVERNANCE_BODY_DUPLICATE:{fr:"Un organe de même nom existe déjà. Consultez aussi les archives.",en:"A body with this name already exists. Check archived bodies too."},
  NGO_GOVERNANCE_BODY_MANDATES_ACTIVE:{fr:"Terminez ou révoquez les mandats en cours ou à venir avant d’archiver cet organe.",en:"End or revoke current or upcoming mandates before archiving this body."},
  NGO_RENEWAL_INVALID:{fr:"Renouvellement invalide : vérifiez le profil statutaire, l’adhésion et les dates.",en:"Invalid renewal: check statutory profile, membership and dates."},
  NGO_RENEWAL_PENDING:{fr:"Une demande de renouvellement est déjà en attente.",en:"A renewal request is already pending."},
  NGO_RENEWAL_DECISION_FORBIDDEN:{fr:"La décision doit être prise par un autre gestionnaire; seul le demandeur peut retirer sa demande.",en:"Another manager must decide; only the requester may withdraw."},
  NGO_STATUTORY_PROFILE_INVALID:{fr:"Vérifiez les dates de renouvellement par rapport à l’adhésion et à la date de l’entreprise.",en:"Check renewal dates against membership and the business date."},
  NGO_PROGRAM_REASSIGNMENT_ACTIVE:{fr:"Résolvez les admissions, interventions, distributions et missions actives avant de changer le programme du projet.",en:"Resolve active admissions, interventions, distributions and assignments before changing the project program."},
  NGO_PROJECT_OUTSTANDING_CLOSURE_REQUIRED:{fr:"Régularisez les créances, dettes et dépenses directes rattachées au projet avant sa clôture définitive. Contactez Finance.",en:"Resolve receivables, payables and direct expenses linked to the project before final closure. Contact Finance."},
  NGO_PROGRAM_OUTSTANDING_CLOSURE_REQUIRED:{fr:"Régularisez les créances, dettes et dépenses directes rattachées aux projets du programme avant sa clôture. Contactez Finance.",en:"Resolve receivables, payables and direct expenses linked to program projects before closure. Contact Finance."},
  NGO_PROJECT_BUDGET_CLOSURE_REQUIRED:{fr:"Les engagements budgétaires du projet doivent être réalisés ou libérés et les incohérences régularisées avant sa clôture définitive. Contactez le gestionnaire financier.",en:"Project budget commitments must be realized or released and discrepancies resolved before final closure. Contact the finance manager."},
  NGO_PROJECT_DEPENDENCIES_ACTIVE:{fr:"Traitez les admissions, inscriptions, interventions, distributions et missions bénévoles encore ouvertes avant de terminer, clôturer ou annuler le projet.",en:"Resolve open admissions, enrollments, interventions, distributions and volunteer assignments before completing, closing or cancelling the project."},
  NGO_PROGRAM_DEPENDENCIES_ACTIVE: {fr:"Traitez les projets, inscriptions, offres, demandes, interventions, distributions et missions bénévoles encore ouverts avant de clôturer le programme.",en:"Resolve open projects, enrollments, offers, requests, interventions, distributions and volunteer assignments before closing the program."},
  NGO_BANK_CREDIT_ACCESS_DENIED: { fr: "Droits Contrats et Banque requis.", en: "Contracts and Bank permissions required." },
  NGO_BANK_CREDIT_INVALID: { fr: "Crédit bancaire ou convention non admissible. Vérifiez montant, devise, statut et qualification.", en: "Ineligible credit or agreement. Check amount, currency, status and classification." },
  NGO_BANK_CREDIT_ALREADY_LINKED: { fr: "Cette ligne possède déjà un rattachement à une autre convention.", en: "This line already has an attribution to another agreement." },
  NGO_BANK_CREDIT_LIMIT: { fr: "Les crédits attribués dépasseraient le montant contractuel.", en: "Attributed credits would exceed the contractual amount." },
  NGO_VOLUNTEER_ASSIGNMENT_ACCESS_DENIED: { fr: "Droits de gestion Projets et Association requis.", en: "Project and association management permissions required." },
  NGO_VOLUNTEER_ASSIGNMENT_MEMBER_INVALID: { fr: "Une affiliation bénévole valide est requise.", en: "A valid volunteer affiliation is required." },
  NGO_VOLUNTEER_ASSIGNMENT_PROJECT_INVALID: { fr: "Projet non lucratif introuvable ou non admissible.", en: "Nonprofit project not found or ineligible." },
  NGO_VOLUNTEER_ASSIGNMENT_INVALID: { fr: "Vérifiez les statuts et le motif de la mission bénévole.", en: "Check the volunteer assignment status and reason." },
  NGO_VOLUNTEER_ASSIGNMENTS_ACTIVE: { fr: "Clôturez les affectations bénévoles actives avant de terminer l’affiliation.", en: "Close active volunteer assignments before ending the affiliation." },
  NGO_GROUP_NOT_FOUND: { fr: "Groupe introuvable.", en: "Group not found." },
  NGO_GROUP_MEMBERSHIP_INVALID: { fr: "Le statut du groupe ou du dossier est incompatible avec ce rattachement.", en: "Group or record status is incompatible with this membership." },
  NGO_GROUP_ACTIVE_MEMBERSHIPS: { fr: "Clôturez les rattachements actifs avant de désactiver le groupe.", en: "Close active memberships before deactivating the group." },
  NGO_BENEFICIARY_ACTIVE_GROUPS: { fr: "Clôturez les rattachements aux ménages ou communautés avant de désactiver ce dossier.", en: "Close household or community memberships before deactivating this record." },
  NGO_ADMISSION_PAYMENT_REVIEW_INVALID: { fr: "Contrôle financier impossible dans cet état. Vérifiez le justificatif, la décision et le motif.", en: "Payment review unavailable in this state. Check the receipt, decision and reason." },
  NGO_INDICATOR_PROJECT_INVALID: { fr: "Projet non lucratif introuvable ou archivé.", en: "Nonprofit project not found or archived." },
  NGO_INDICATOR_NOT_FOUND: { fr: "Indicateur introuvable.", en: "Indicator not found." },
  NGO_INDICATOR_BASELINE_INVALID:{fr:"Choisissez une période initiale terminée avant le début de l’objectif et avant la date métier actuelle.",en:"Choose a completed baseline period before the target starts and before the current business date."},
  NGO_INDICATOR_PERIOD_IMMUTABLE: { fr: "Le type et la période d’un indicateur sont immuables. Créez un nouvel objectif.", en: "Indicator type and period are immutable. Create a new target." },
  NGO_INDICATOR_DUPLICATE: { fr: "Un objectif existe déjà pour cet indicateur et cette période.", en: "A target already exists for this indicator and period." },
  NGO_INDICATOR_INPUT_INVALID: { fr: "Vérifiez les dates et l’objectif.", en: "Check the dates and target." },
  NGO_MANDATE_MEMBER_INVALID: { fr: "Un membre statutaire actif est requis.", en: "An active statutory member is required." },
  NGO_MANDATE_DATE_INVALID: { fr: "Vérifiez les dates du mandat et de l’affiliation.", en: "Check the mandate and affiliation dates." },
  NGO_MANDATE_OVERLAP: { fr: "Ce membre a déjà un mandat de même fonction sur cette période.", en: "This member already has a mandate for this role during the period." },
  NGO_MANDATE_ACTIVE: { fr: "Révoquez d’abord les mandats en cours ou à venir avant de terminer l’affiliation.", en: "Revoke current or upcoming mandates before ending the affiliation." },
  NGO_MANDATE_NOT_FOUND: { fr: "Mandat introuvable.", en: "Mandate not found." },
  NGO_INTERVENTION_ENROLLMENT_INVALID: { fr: "Inscription ou projet non admissible pour cette intervention.", en: "Enrollment or project ineligible for this intervention." },
  NGO_INTERVENTION_DATE_INVALID: { fr: "La date doit être comprise entre l’inscription et la date métier actuelle.", en: "Date must be between enrollment and the current business date." },
  NGO_INTERVENTION_NOT_FOUND: { fr: "Intervention introuvable.", en: "Intervention not found." },
  NGO_INTERVENTION_STATE_INVALID: { fr: "Cette intervention ne peut pas faire l’objet de cette décision.", en: "This intervention cannot be reviewed in this state." },
  NGO_INTERVENTION_REASON_INVALID: { fr: "Sélectionnez le motif d’annulation.", en: "Select a void reason." },
  NGO_AFFILIATION_ACTIVE: { fr:"Terminez les affiliations associatives actives avant de désactiver ce tiers.", en:"End active association affiliations before deactivating this party." },
  NGO_STATUTORY_MEETING_ACCESS_DENIED:{fr:"Droits de gouvernance et Réunions requis.",en:"Governance and Meetings permissions required."},
  NGO_STATUTORY_MEETING_INVALID:{fr:"Réunion terminée accessible ou inscription statutaire introuvable.",en:"Accessible completed meeting or statutory registration not found."},
  NGO_ASSOCIATION_ACCESS_DENIED: { fr:"Droits Tiers et Administration requis pour le registre associatif.", en:"Parties and Administration permissions required for the association roster." },
  NGO_AFFILIATION_PARTY_INVALID: {fr:"Personne du référentiel non admissible à cette affiliation.",en:"Directory person is not eligible for this affiliation."},
  NGO_AFFILIATION_STATE_INVALID: {fr:"Statut ou motif d’affiliation invalide.",en:"Invalid affiliation status or reason."},
  NGO_ADMISSION_ORG_NOT_FOUND: {fr:"Aucune ONG/ASBL active ne correspond à ce code.",en:"No active NGO matches that code."},
  NGO_ADMISSION_CLOSED: {fr:"Les inscriptions ne sont plus ouvertes.",en:"Admissions are closed."},
  NGO_ADMISSION_CAPACITY: {fr:"Capacité atteinte ou inférieure aux inscriptions actives.",en:"Capacity reached or below active enrollments."},
  NGO_ADMISSION_DUPLICATE: {fr:"Une demande ou inscription existe déjà pour ce projet.",en:"An application or enrollment already exists for this project."},
  NGO_ADMISSION_PROOF_REQUIRED: {fr:"Confirmez l’appel préalable et joignez une preuve JPEG/PNG valide (1 Mo) avec la référence de paiement.",en:"Confirm the prior call and attach a valid JPEG/PNG receipt (1 MB) and transaction reference."},
  NGO_ADMISSION_PAYMENT_CONFIG: {fr:"Renseignez le numéro autorisé, l’opérateur et le destinataire.",en:"Enter the authorized number, provider and recipient."},
  NGO_ADMISSION_FINANCE_REQUIRED: {fr:"Droits de gestion Budgets/Finances requis pour les admissions payantes.",en:"Budget/Finance management rights required for paid admissions."},
  NGO_ADMISSION_PENDING_TERMS: {fr:"Les modalités de paiement ne peuvent pas changer tant que des demandes sont en attente.",en:"Payment terms cannot change while applications are pending."},
  NGO_ADMISSION_VERIFY_PAYMENT: {fr:"Vérifiez effectivement la transaction avant d’accepter cette inscription.",en:"Verify the actual transaction before approving admission."},
  NGO_ADMISSION_DECISION_INVALID: {fr:"Décision ou motif invalide.",en:"Invalid decision or reason."},
  NGO_ADMISSION_NOT_FOUND: {fr:"Demande introuvable.",en:"Application not found."},
  NGO_ENROLLMENT_PROJECT_INVALID: { fr: "Projet non lucratif introuvable ou non admissible.", en: "Nonprofit project not found or ineligible." },
  NGO_ENROLLMENT_STATE_INVALID: { fr: "Vérifiez le statut du bénéficiaire et du projet avant de modifier cette inscription.", en: "Check beneficiary and project status before changing this enrollment." },
  NGO_BENEFICIARY_ACTIVE_ENROLLMENTS: { fr: "Clôturez les inscriptions actives avant de désactiver ce dossier.", en: "Close active enrollments before deactivating this record." },
  NGO_ENROLLMENT_REASON_INVALID: { fr: "Sélectionnez un motif de clôture.", en: "Select a closure reason." },
  NGO_BENEFICIARY_ACCESS_DENIED: { fr: "Droits Tiers et Projets requis pour ce registre.", en: "Parties and Projects permissions required for this registry." },
  NGO_BENEFICIARY_NOT_FOUND: { fr: "Dossier bénéficiaire introuvable.", en: "Beneficiary record not found." },
  NGO_BENEFICIARY_MANAGED_SEPARATELY: { fr: "Ce dossier pseudonymisé doit être géré dans le registre des bénéficiaires.", en: "Manage this pseudonymous record in the beneficiary registry." },
  NGO_BUDGET_ALLOCATION_ACCESS_DENIED: { fr: "Droits Contrats, Projets et Budgets requis.", en: "Contracts, Projects and Budgets permissions required." },
  NGO_BUDGET_ALLOCATION_PARENT_REQUIRED: { fr: "Ventilez d’abord le financement au projet.", en: "Allocate the funding to the project first." },
  NGO_BUDGET_LINE_INVALID: { fr: "Ligne budgétaire non admissible : vérifiez le projet, le statut et la devise.", en: "Ineligible budget line: check project, status and currency." },
  NGO_BUDGET_PARENT_LIMIT: { fr: "Le montant dépasse l’enveloppe du projet.", en: "Amount exceeds the project envelope." },
  NGO_BUDGET_LINE_LIMIT: { fr: "Le financement cumulé dépasserait le montant prévu de la ligne.", en: "Combined funding would exceed the planned line amount." },
  NGO_BUDGET_ALLOCATIONS_EXIST: { fr: "Libérez d’abord les ventilations budgétaires concernées.", en: "Release the affected budget allocations first." },
  NGO_ALLOCATION_ACCESS_DENIED: { fr: "Accès aux ventilations refusé : droits Contrats et Projets requis.", en: "Allocation access denied: Contracts and Projects permissions required." },
  NGO_ALLOCATION_UNCLASSIFIED: { fr: "Qualifiez d'abord le financement.", en: "Classify funding first." },
  NGO_ALLOCATION_PROJECT_INVALID: { fr: "Projet non lucratif non admissible.", en: "Ineligible nonprofit project." },
  NGO_ALLOCATION_CURRENCY_INVALID: { fr: "Devise du projet incompatible avec la convention.", en: "Project currency differs from the agreement." },
  NGO_ALLOCATION_LIMIT_EXCEEDED: { fr: "La ventilation dépasserait le montant contractuel.", en: "Allocation would exceed the contractual envelope." },
  NGO_RESTRICTION_ALLOCATED: { fr: "Libérez les ventilations et les attributions bancaires actives avant de modifier les restrictions.", en: "Release active allocations and bank credit links before changing restrictions." },
  NGO_RESTRICTION_NOTE_INVALID: { fr: "Décrivez les restrictions du financement affecté, ou laissez la note vide pour un financement non affecté.", en: "Describe the restrictions for restricted funding, or leave the note empty for unrestricted funding." },
  NGO_TRANCHE_ACCESS_DENIED: { fr: "Accès à l’échéancier refusé.", en: "Schedule access denied." },
  NGO_TRANCHE_CONTRACT_INVALID: { fr: "Convention de financement introuvable ou non admissible à cette opération.", en: "Funding agreement not found or ineligible for this operation." },
  NGO_TRANCHE_DATE_OUTSIDE_AGREEMENT: { fr: "La date de la tranche doit se situer dans la période contractuelle.", en: "Tranche due date must be inside the agreement period." },
  NGO_TRANCHE_LIMIT_EXCEEDED: { fr: "Le total planifié dépasserait le montant de la convention.", en: "Scheduled total would exceed the agreement amount." },
  NGO_TRANCHE_IDEMPOTENCY_CONFLICT: { fr: "Cette tentative a déjà été utilisée avec des données différentes.", en: "This request key was already used with different data." },
  NGO_TRANCHE_NOT_FOUND: { fr: "Tranche introuvable.", en: "Tranche not found." },
  NGO_AGREEMENT_SECTOR_INVALID: { fr: "Convention réservée aux ONG/ASBL.", en: "Agreement restricted to NGOs/nonprofits." },
  NGO_AGREEMENT_COMMERCIAL_SOURCE_INVALID: { fr: "Une convention ONG ne peut provenir d'un devis ou d'une opportunité commerciale.", en: "An NGO agreement cannot originate from a commercial quote or opportunity." },
  NGO_AGREEMENT_PARTY_INVALID: { fr: "Sélectionnez un bailleur actif (ou un partenaire pour une convention de partenariat).", en: "Select an active donor (or a partner for a partnership agreement)." },
  NGO_AGREEMENT_DATES_INVALID: { fr: "La date de fin doit suivre la date de début.", en: "End date must follow start date." },
  NGO_AGREEMENT_AMOUNT_REQUIRED: { fr: "Renseignez un montant contractuel valide, à deux décimales maximum, et sa devise. Un financement doit être positif.", en: "Enter a valid contractual amount, at most two decimal places, and its currency. Funding must be positive." },
  NGO_AGREEMENT_TYPE_CHANGE_INVALID: { fr: "Une convention ONG ne peut être convertie en contrat commercial, ni l'inverse.", en: "An NGO agreement cannot be converted into a commercial contract or vice versa." },
  NGO_AGREEMENT_PROJECT_TYPE_INVALID: { fr: "Cette convention doit être liée à un projet non lucratif.", en: "This agreement must be linked to a nonprofit project." },
  NGO_PROGRAM_ACCESS_DENIED: { fr: "Accès au programme refusé.", en: "Program access denied." },
  NGO_PROJECT_ZONE_ACCESS_DENIED:{fr:"La consultation des zones nécessite l’accès aux sites et entrepôts.",en:"Zone access requires Sites and Warehouses access."},
  NGO_PROJECT_ZONE_INVALID:{fr:"Zone invalide : sélectionnez un site actif de votre entreprise, distinct du site principal.",en:"Invalid zone: select an active site in your organization, distinct from the primary site."},
  NGO_PROJECT_ZONE_LIMIT:{fr:"Périmètre de zones trop volumineux. Affinez la recherche.",en:"Zone scope too large. Narrow the search."},
  NGO_PROGRAM_NOT_FOUND: { fr: "Programme introuvable dans cette organisation.", en: "Program not found in this organization." },
  NGO_PROGRAM_PROJECT_TYPE_INVALID: { fr: "Seuls les projets non lucratifs peuvent être rattachés à un programme ONG.", en: "Only nonprofit projects can be assigned to an NGO program." },
  PROJECT_TYPE_SECTOR_INCOMPATIBLE: { fr: "Ce type de projet est réservé aux organisations ONG/ASBL.", en: "This project type is reserved for NGO/nonprofit organizations." },
  INVENTORY_PHYSICAL_QUANTITY_PRECISION: { fr: "La quantité dépasse la capacité du stock ou ses six décimales maximales. Corrigez la quantité sans l’arrondir.", en: "The quantity exceeds stock capacity or its maximum of six decimal places. Correct the quantity without rounding it." },
  INVENTORY_UNIT_QUANTITY_PRECISION: { fr: "La quantité ne respecte pas la précision de l’unité du catalogue. Utilisez une quantité compatible avec cette unité.", en: "The quantity does not match the catalog unit precision. Use a quantity compatible with this unit." },
  INVENTORY_UNIT_CONVERSION_REQUIRED: { fr: "L’unité du document diffère du catalogue ou n’est pas prouvée. Vérifiez l’unité historique et la conversion avant de continuer.", en: "The document unit differs from the catalog or is unproven. Verify the historical unit and conversion before continuing." },
  CATALOG_CONVERSION_REFERENCE_UNAVAILABLE: { fr: "L’article ou l’unité de référence n’est pas disponible dans votre entreprise.", en: "The item or reference unit is not available in your organization." },
  CATALOG_CONVERSION_REVISION_CONFLICT: { fr: "Une nouvelle version de conversion existe. Actualisez les données avant de poursuivre.", en: "A new conversion version exists. Refresh the data before continuing." },
  INVENTORY_UNIT_CONVERSION_INVALID: { fr: "La conversion d’unité n’est pas valide. Vérifiez les unités et leur facteur de conversion.", en: "The unit conversion is invalid. Check the units and their conversion factor." },
  INVENTORY_RETURN_CUSTODY_NOT_FOUND:{fr:"Retour isolé introuvable.",en:"Isolated return not found."},
  INVENTORY_RETURN_CUSTODY_STATUS_INVALID:{fr:"Cette opération ne correspond plus au statut du retour isolé.",en:"This action no longer matches the isolated return status."},
  INVENTORY_RETURN_CUSTODY_APPROVER_REQUIRED:{fr:"La preuve de destruction exige un administrateur distinct de l’inspecteur, du demandeur et du liquidateur.",en:"Disposal evidence requires an administrator independent of the inspector, requester and settler."},
  STOCK_TRANSFER_ISOLATED_RECEIPT_INVALID:{fr:"La réception isolée doit correspondre exactement à un transfert expédié et à son lot de départ.",en:"An isolated receipt must match a dispatched transfer and its original batch."},
  INVENTORY_RESERVATION_CONCURRENT:{fr:"Une réservation concurrente a modifié le stock. Actualisez les disponibilités.",en:"A concurrent reservation modified stock. Refresh availability."},
  INVENTORY_LOT_RECALLED:{fr:"Ce lot est rappelé. Sa remise en circulation ou sa recréation est interdite.",en:"This batch is recalled. It cannot be released or recreated."},
  INVENTORY_LOT_RECALL_FORBIDDEN:{fr:"Le rappel multisite exige le droit d’administration globale du stock.",en:"A multi-site recall requires company-wide stock administration."},
  INVENTORY_LOT_QUALITY_REASON_REQUIRED:{fr:"Renseignez le constat qualité ou le motif du changement de statut.",en:"Provide the quality findings or reason for the status change."},
  INVENTORY_LOT_RELEASE_FORBIDDEN:{fr:"La levée de quarantaine exige un autre administrateur du stock et des dates inchangées.",en:"Release requires another inventory administrator and unchanged dates."},
  INVENTORY_LOT_RELEASE_LOSS_PENDING:{fr:"Une demande de perte est en cours pour ce lot. Traitez-la avant toute remise en vente.",en:"A loss request is pending for this batch. Resolve it before release."},
  INVENTORY_LOT_DATES_INVALID:{fr:"Vérifiez les dates : elles doivent exister et la date de début ne peut pas dépasser la date de fin.",en:"Check the dates: they must be valid and the start date cannot be later than the end date."},
  INVENTORY_LOT_DATES_LOCKED:{fr:"Les dates d’un lot déjà mouvementé sont verrouillées. Une correction documentée est nécessaire.",en:"Dates on a batch with movement history are locked. A documented correction is required."},
  INVENTORY_LOT_CONFLICT:{fr:"Le lot a changé ou une opération concurrente a été détectée. Actualisez avant de réessayer.",en:"The batch has changed or a concurrent operation occurred. Refresh and retry."},
  INVENTORY_RETURN_RECOVERY_PRECISION_UNSUPPORTED:{fr:"La valeur approuvée ne peut pas être représentée exactement au coût unitaire. Retirez la proposition et soumettez une estimation compatible.",en:"The approved amount cannot be represented exactly as a unit cost. Withdraw and submit a compatible estimate."},
  INVENTORY_RETURN_RECOVERY_ACTIVE:{fr:"Une expertise de récupération est active. Annulez ou retirez cette expertise avant d’engager la destruction.",en:"A recovery appraisal is active. Cancel or withdraw it before requesting disposal."},
  INVENTORY_RETURN_RECOVERY_CONFLICT:{fr:"L’expertise ou son dossier a changé. Actualisez avant de reprendre la revue.",en:"The appraisal or its custody record changed. Refresh before reviewing."},
  INVENTORY_RETURN_RECOVERY_INDEPENDENT_REQUIRED:{fr:"L’expert et le validateur doivent être distincts entre eux, de l’inspecteur initial et du liquidateur.",en:"The appraiser and reviewer must be distinct from each other, the original inspector and the settlement officer."},
  INVENTORY_RETURN_RECOVERY_AMOUNT_INVALID:{fr:"La valeur nette estimée doit être positive et ses montants valides, sans dépasser six décimales.",en:"The estimated net value must be positive and its amounts valid, with at most six decimal places."},
  INVENTORY_RETURN_RECOVERY_REASON_REQUIRED:{fr:"Indiquez le motif du rejet de l’expertise.",en:"Enter the reason for rejecting the appraisal."},
  INVENTORY_RETURN_RECOVERY_PERMISSION_REQUIRED: { fr: "Le diagnostic exige les droits de consultation Stocks et Valorisation ainsi que la gestion du dépôt concerné.", en: "The diagnostic requires Inventory and Valuation read permissions and authority over the source warehouse." },
  INVENTORY_RETURN_RECOVERY_CUSTODY_INVALID: { fr: "Seul un retour isolé en quarantaine, sans destruction engagée, peut être examiné.", en: "Only an isolated quarantined return with no disposal underway can be assessed." },
  INVENTORY_RETURN_RECOVERY_ORIGIN_INVALID: { fr: "La provenance n’est pas suffisamment certaine pour estimer la récupération. Rapprochez les pièces et les quantités d’origine.", en: "Provenance is not sufficiently certain to estimate recovery. Reconcile original documents and quantities." },
  INVENTORY_RETURN_RECOVERY_LOT_UNSAFE: { fr: "Le lot est rappelé, bloqué, périmé ou insuffisamment documenté. Aucune remise en circulation n’est autorisée.", en: "The batch is recalled, blocked, expired or insufficiently documented. No release is authorized." },
  INVENTORY_RETURN_RECOVERY_SECTOR_REQUIRED: { fr: "Cet article relève d’un registre sectoriel spécialisé. Utilisez le circuit de contrôle correspondant.", en: "This item belongs to a specialized sector register. Use its dedicated control workflow." },
  INVENTORY_RETURN_RECOVERY_VALUATION_REQUIRED: { fr: "Les preuves de valorisation et les comptes ne permettent pas de calculer un plafond fiable. Sollicitez Finance.", en: "Valuation evidence and accounts do not support a reliable ceiling. Contact Finance." },
  SUPPLIER_RETURN_QUANTITY_INVALID: { fr: "Renseignez une quantité positive, au maximum six décimales, dans la quantité encore détenue et libre.", en: "Enter a positive quantity with at most six decimal places, within the remaining unreserved stock." },
  SUPPLIER_RETURN_ORIGIN_INVALID: { fr: "La réception d’origine ou le lot n’est pas admissible pour ce circuit. Vérifiez le fournisseur, le dépôt et les pièces d’achat.", en: "The original receipt or batch is not eligible for this workflow. Check the supplier, warehouse and purchase documents." },
  SUPPLIER_RETURN_ISOLATE_FIRST: { fr: "Bloquez ou mettez le lot en quarantaine avant de vérifier un retour fournisseur.", en: "Block or quarantine the batch before checking a supplier return." },
  SUPPLIER_RETURN_PROVENANCE_AMBIGUOUS: { fr: "La provenance du lot est ambiguë (plusieurs entrées, transfert ou sortie antérieure). Une réconciliation de traçabilité est nécessaire.", en: "The batch provenance is ambiguous (multiple receipts, a transfer or a previous issue). Traceability reconciliation is required." },
  SUPPLIER_RETURN_FX_RECONCILIATION_PENDING: { fr: "Un retour fournisseur multidevise est expédié et son avoir reste à rapprocher. Demandez à Finance de terminer ce dossier avant tout nouveau mouvement ou engagement de cet article.", en: "A foreign-currency supplier return has been dispatched and its credit is awaiting reconciliation. Ask Finance to complete it before any new movement or commitment of this item." },
  SUPPLIER_RETURN_OPEN_OPERATIONS: { fr: "Clôturez les réservations, factures en cours de consommation, ajustements, transferts ou inventaires ouverts pour cet article dans ce dépôt.", en: "Resolve open reservations, invoice stock commitments, adjustments, transfers or counts for this item in this warehouse." },
  SUPPLIER_RETURN_VALUATION_REQUIRED: { fr: "La valorisation et les écritures d’origine ne permettent pas encore ce circuit de retour. Vérifiez les coûts, la devise et les comptes avec Finance.", en: "The original valuation and journals do not yet support this return workflow. Review costs, currency and accounts with Finance." },
  SUPPLIER_RETURN_INVOICE_REQUIRED: { fr: "Ce circuit exige une facture fournisseur comptabilisée et rapprochée correspondant exactement à la réception. Tout avoir antérieur doit provenir d’un retour déjà rapproché sur cette même réception.", en: "This workflow requires a posted, matched supplier invoice exactly matching the receipt. Any earlier credit must belong to a reconciled return of that same receipt." },
  SUPPLIER_RETURN_TAX_PROOF_REQUIRED: { fr: "Seules les applications de TVA standard récupérable indépendantes, sur la base HT et vérifiées sur la facture d’origine, sont prises en charge. Faites vérifier les instantanés fiscaux, le registre et les écritures par Finance.", en: "Only independent standard recoverable VAT on the net base, verified on the original invoice, is supported. Ask Finance to review the tax snapshots, tax register and journals." },
  SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED: { fr: "La TVA non récupérable fait partie du coût d’acquisition. Avant ce retour, Finance doit rapprocher l’écriture de stock et les couches de valorisation du lot, y compris le coût fiscal non récupérable. Aucun stock ni avoir n’a été modifié.", en: "Nonrecoverable VAT is part of acquisition cost. Before this return, Finance must reconcile the inventory journal and the batch cost layers, including nonrecoverable tax. No stock or credit was changed." },
  SUPPLIER_RETURN_WITHDRAWAL_NOT_ALLOWED: { fr: "Seul un retour approuvé et non expédié peut être annulé. Actualisez le dossier avant de réessayer.", en: "Only an approved, undispatched return can be withdrawn. Refresh the record before trying again." },
  SUPPLIER_RETURN_DISPATCH_DENIED: { fr: "Seul le demandeur habilité à la valorisation peut enregistrer l’expédition après validation indépendante.", en: "Only the requester authorized to value inventory can record dispatch after independent approval." },
  SUPPLIER_RETURN_COMPENSATION_RESERVED: { fr: "Une compensation fournisseur réserve déjà cette dette. Finance doit terminer ou rejeter cette compensation avant un nouveau retour.", en: "A supplier compensation already reserves this payable. Finance must complete or reject that compensation before a new return." },
  SUPPLIER_RETURN_PAYABLE_INSUFFICIENT: { fr: "Le solde fournisseur ne permet pas de rapprocher cette valeur. Finance doit traiter le remboursement ou l’écart avant expédition.", en: "The open payable cannot cover this value. Finance must resolve the refund or difference before dispatch." },
  SUPPLIER_RETURN_VALIDATIONS_REQUIRED: { fr: "Activez Validations et vérifiez les droits de consultation et de soumission des deux participants.", en: "Enable Approvals and verify that both participants can view and act there." },
  SUPPLIER_RETURN_INDEPENDENT_REQUIRED: { fr: "Le retour exige un validateur indépendant. Le demandeur ne peut pas approuver sa propre demande.", en: "A supplier return requires an independent approver. Requesters cannot approve their own request." },
  SUPPLIER_RETURN_CONFLICT: { fr: "La demande ou ses justificatifs ont changé. Actualisez et vérifiez le lot avant de continuer.", en: "The request or its proof has changed. Refresh and check the batch before continuing." },
  SUPPLIER_RETURN_ALREADY_OPEN: { fr: "Un retour fournisseur est déjà en cours pour cette facture. Traitez-le avant une nouvelle demande.", en: "A supplier return is already open for this invoice. Resolve it before a new request." },
  SUPPLIER_RETURN_REASON_REQUIRED: { fr: "Un motif de rejet est obligatoire.", en: "A rejection reason is required." },
  SUPPLIER_RETURN_PERMISSION_DENIED: { fr: "La vérification de retour fournisseur exige les droits Achats, Stocks et Finance correspondants.", en: "Supplier return verification requires the relevant Procurement, Inventory and Finance permissions." },
  STOCK_LOSS_BATCH_REQUIRED: {fr:"Sélectionnez un article suivi et un lot identifié.",en:"Select a tracked item and identified batch."},
  STOCK_LOSS_NOT_EXPIRED: {fr:"Ce lot n’est pas encore périmé. Vérifiez le motif de perte.",en:"This batch has not expired. Check the loss reason."},
  STOCK_LOSS_ISOLATE_FIRST: {fr:"Bloquez ou mettez le lot en quarantaine avant de soumettre sa destruction.",en:"Block or quarantine the batch before submitting disposal."},
  STOCK_LOSS_INDEPENDENT_APPROVAL: {fr:"La destruction exige un validateur indépendant du demandeur.",en:"Disposal requires an independent approver."},
  STOCK_LOSS_IDEMPOTENCY_CONFLICT: {fr:"Cette référence de demande correspond à une autre opération.",en:"This request key belongs to another operation."},
  STOCK_LOSS_APPROVAL_REQUIRED: {fr:"Une demande de perte approuvée est obligatoire.",en:"An approved loss request is required."},
  STOCK_LOSS_VALUATION_REQUIRED: {fr:"Vérifiez les couches de coût, la devise, les comptes Stock et Charges ainsi que la période comptable. Aucune sortie n’a été enregistrée.",en:"Check cost layers, currency, Inventory and Expense mappings and accounting period. No stock was removed."},
  STOCK_LOT_EXPIRED: { fr: "Ce lot suivi est périmé. Il ne peut pas être vendu, réintégré en stock vendable ou consommé en production.", en: "This expiry-tracked batch has expired and cannot be sold, restocked for sale or consumed in production." },
  INVENTORY_RESERVATION_FULFILLMENT_EXCEEDED: { fr: "Les quantités réservées ne suffisent pas pour cette livraison. Réservez les lots nécessaires dans le dépôt sélectionné.", en: "Reserved quantities are insufficient for delivery. Reserve the required batches in the selected warehouse." },
  INVENTORY_RESERVATION_TRACKED_ITEM_REQUIRED: { fr: "Choisissez un article actif suivi par lots ou par péremption.", en: "Select an active batch- or expiry-tracked item." },
  INVENTORY_RESERVATION_RETAIL_MANAGED: { fr: "Cette commande est pilotée par RETAIL. Utilisez ses opérations pour modifier les réservations.", en: "This order is managed by RETAIL. Use its workflow to change reservations." },
  INVENTORY_RESERVATION_ACCOUNTING_NOT_READY: { fr: "La valorisation comptable du stock n’est pas prête. Vérifiez les comptes et les coûts avant de confirmer la livraison.", en: "Stock valuation is not ready. Check accounts and costs before confirming delivery." },
  INVENTORY_RESERVATION_PERMISSION_DENIED: { fr: "Un droit d’écriture Stock est nécessaire pour la livraison des lots.", en: "Inventory write permission is required to deliver tracked batches." },
  INVENTORY_RESERVATION_PRODUCT_DELIVERY_REQUIRED: { fr: "Pour livrer un article suivi par lots, choisissez une livraison de produits et le dépôt réservé.", en: "Choose product delivery and the reserved warehouse for batch-tracked items." },
  INVENTORY_RESERVATION_SECTOR_AUTHORITY: { fr: "Cet article dépend d’un registre sectoriel. Utilisez son circuit de traçabilité spécialisé.", en: "This item belongs to a sector ledger. Use its specialized traceability workflow." },
  RESERVATION_EXCEEDS_ORDER_REMAINING: { fr: "La quantité déjà livrée ou réservée et cette demande dépassent la quantité commandée.", en: "Delivered and reserved quantities plus this request exceed the order quantity." },
  INVENTORY_RESERVATION_EXPIRY_INVALID: { fr: "La date de fin de réservation doit être future.", en: "The reservation expiry must be in the future." },
  INVENTORY_RESERVATION_INSUFFICIENT: { fr: "Quantité vendable insuffisante après déduction des réservations, retenues et lots indisponibles.", en: "Insufficient sellable quantity after reservations, holds and unavailable batches." },
  INVENTORY_RESERVATION_STOCK_HELD: { fr: "Ce stock est réservé à une commande client. Réduisez la quantité ou utilisez un autre lot.", en: "This stock is reserved for a customer order. Reduce the quantity or use another batch." },
  INVENTORY_RESERVATION_REALLOCATION_REQUIRED: { fr: "Le lot réservé n'est plus utilisable ou la réservation n'a pas de lot identifié. Libérez le reliquat puis réservez des lots valides.", en: "A reserved batch is no longer usable or the reservation has no identified batch. Release the remainder and reserve eligible batches again." },
  INVENTORY_RESERVATION_ALLOCATION_INVALID: { fr: "La réservation par lot doit correspondre aux quantités physiques. Actualisez ou contactez le support si elle est incohérente.", en: "Batch reservation quantities must match physical stock. Refresh or contact support if inconsistent." },
  STOCK_RECLASS_ALLOCATION_INVALID: { fr: "Vérifiez les numéros réels, dates et quantités de lots, sans doublon.", en: "Check actual batch numbers, dates and quantities, without duplicates." },
  STOCK_RECLASS_QUANTITY_MISMATCH: { fr: "La répartition doit couvrir exactement le stock historique sélectionné.", en: "The allocation must exactly match the selected historical balance." },
  STOCK_RECLASS_SOURCE_INVALID: { fr: "Ce stock historique ou son dépôt n’est plus disponible.", en: "This historical balance or its warehouse is unavailable." },
  STOCK_RECLASS_SOURCE_CHANGED: { fr: "Le stock ou les règles ont changé. Actualisez avant une nouvelle demande.", en: "Stock or rules changed. Refresh before submitting again." },
  STOCK_RECLASS_VALIDATIONS_REQUIRED: { fr: "Activez le module Validations dans votre abonnement et vérifiez que le demandeur et le validateur désigné peuvent le consulter et y agir avant de soumettre cette régularisation.", en: "Enable Approvals in your subscription and ensure the requester and designated approver can view and act in it before submitting this allocation." },
  STOCK_RECLASS_PERMISSION_DENIED: { fr: "La régularisation exige une autorisation globale de stock et un validateur distinct.", en: "Reclassification requires company-wide stock access and an independent approver." },
  STOCK_RECLASS_SECTOR_AUTHORITY: { fr: "Cet article dépend d’un registre sectoriel. Utilisez son circuit de traçabilité spécialisé.", en: "This item belongs to a sector ledger. Use its specialized traceability workflow." },
  STOCK_RECLASS_OPEN_OPERATIONS: { fr: "Clôturez les opérations, réservations ou retenues de cet article avant sa répartition.", en: "Resolve stock operations, reservations or holds for this item before allocation." },
  STOCK_RECLASS_LOT_CONFLICT: { fr: "Le lot existe avec des coordonnées ou des dates incompatibles. Vérifiez sa fiche.", en: "The batch already exists with incompatible coordinates or dates. Review its details." },
  STOCK_RECLASS_IDEMPOTENCY_COLLISION: { fr: "Ce numéro de demande est déjà utilisé pour une autre opération.", en: "This request key has already been used for another operation." },
  STOCK_RECLASS_ALREADY_PENDING: { fr: "Une répartition est déjà en attente de validation pour ce stock.", en: "An allocation is already awaiting approval for this balance." },
  STOCK_RECLASS_REASON_REQUIRED: { fr: "Précisez le motif du rejet.", en: "Enter a reason for rejection." },
  RECEIPT_BATCH_LINE_INVALID: { fr: "Les lots doivent correspondre à des lignes de cette réception, sans doublon.", en: "Batches must match receipt lines, without duplicates." },
  RECEIPT_BATCH_SERVICE_INVALID: { fr: "Une prestation de service ne possède pas de lot physique.", en: "A service does not have a physical batch." },
  RECEIPT_BATCH_REQUIRED: { fr: "Renseignez les lots réellement reçus pour cet article.", en: "Enter the batches actually received for this item." },
  RECEIPT_BATCH_POLICY_REQUIRED: { fr: "Activez le suivi des lots dans Stock & logistique avant cette réception.", en: "Enable batch tracking in Inventory & logistics before receiving this item." },
  RECEIPT_BATCH_QUANTITY_INVALID: { fr: "La somme des quantités par lot doit correspondre à la quantité reçue, sans numéro en double.", en: "The total batch quantities must match the received quantity, without duplicate batch numbers." },
  RECEIPT_BATCH_EXPIRY_REQUIRED: { fr: "La date réelle de péremption est obligatoire pour chaque lot.", en: "The actual expiry date is required for every batch." },
  RECEIPT_BATCH_DATES_INVALID: { fr: "La date de fabrication doit précéder ou correspondre à la péremption.", en: "The production date must be on or before the expiry date." },
  RECEIPT_BATCH_RECALLED: { fr: "Ce lot est rappelé. Ne validez pas sa réception commerciale : isolez la marchandise, puis demandez son remplacement ou retour au fournisseur. La commande reste à recevoir.", en: "This batch is recalled. Do not accept the commercial receipt: isolate the goods and arrange replacement or return to the supplier. The order remains open." },
  RECEIPT_BATCH_METADATA_CONFLICT: { fr: "Ce lot existe avec des dates, un emplacement ou un statut différent. Vérifiez sa fiche dans Stock & logistique.", en: "This batch already exists with different dates, location or status. Review it in Inventory & logistics." },
  INVENTORY_TRANSFER_COST_POOL_UNPROVEN: {fr:"Le coût et le stock physique de ce transfert ne sont pas réconciliés. Vérifiez les réceptions valorisées, les quantités et la devise des deux dépôts.",en:"Transfer cost and physical stock are not reconciled. Check valued receipts, balances and currency in both warehouses."},
  INVENTORY_TRANSFER_COST_NOT_EXACT: {fr:"La valeur du transfert ne peut pas être conservée à la précision comptable. Une régularisation de coût est nécessaire.",en:"The transfer value cannot be preserved at accounting precision. Cost reconciliation is required."},
  INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED: {fr:"La valorisation exige le circuit de transfert approuvé et des preuves comptables valides.",en:"Valuation requires the approved transfer workflow and valid accounting evidence."},
  INVENTORY_TRANSFER_FINANCE_NOT_READY: {fr:"La comptabilité ne permet pas de valoriser ce transfert. Vérifiez les prérequis Finance et la période comptable.",en:"Accounting cannot value this transfer. Check Finance prerequisites and the accounting period."},
  STOCK_TRANSFER_NOT_IN_TRANSIT: { fr: "Ce transfert ne peut pas être réceptionné : il n'est pas en cours de transport ou il a déjà été reçu.", en: "This transfer cannot be received: it is not in transit or has already been received." },
  STOCK_TRANSFER_REVISION_CONFLICT: { fr: "Ce transfert a changé depuis votre dernière lecture. Actualisez sa fiche.", en: "This transfer changed since you last viewed it. Refresh its details." },
  STOCK_TRANSFER_SOURCE_LOT_NOT_FOUND: { fr: "Le lot d'origine de ce transfert est introuvable. Contactez le responsable du stock avant réception.", en: "The original transfer batch is missing. Contact the stock manager before receiving." },
  STOCK_TRANSFER_DESTINATION_LOT_CONFLICT: { fr: "Un lot du même numéro existe à destination avec des dates différentes. Vérifiez les lots avant de réceptionner.", en: "A batch with this number exists at the destination with different dates. Check the batches before receiving." },
  EMPLOYMENT_CONTRACT_NOT_FOUND: { fr: "Ce contrat n’est plus disponible dans cette entreprise. Actualisez la liste.", en: "This contract is no longer available in your company. Refresh the list." },
  EMPLOYMENT_CONTRACT_ARCHIVE_NOT_FOUND: { fr: "Ce contrat n’est plus archivé. Actualisez les archives avant de le restaurer.", en: "This contract is no longer archived. Refresh the archive before restoring it." },
  EMPLOYMENT_CONTRACT_ACTIVE_ARCHIVE_FORBIDDEN: { fr: "Un contrat actif ne peut pas être archivé. Terminez-le par le processus RH avant l’archivage.", en: "An active contract cannot be archived. End it through the HR process first." },
  EMPLOYMENT_CONTRACT_ACTIVE_RESTORE_FORBIDDEN: { fr: "Un contrat actif historique ne peut pas être restauré sans nouveau circuit de validation.", en: "A historical active contract cannot be restored without a new approval workflow." },
  EMPLOYMENT_CONTRACT_ARCHIVE_FAILED: { fr: "L’archivage du contrat a échoué. Vérifiez son état et sa révision, puis recommencez.", en: "Contract archiving failed. Check its status and revision, then try again." },
  EMPLOYMENT_CONTRACT_RESTORE_FAILED: { fr: "La restauration du contrat a échoué. Actualisez l’archive et réessayez.", en: "Contract restore failed. Refresh the archive and try again." },
  EMPLOYEE_NOT_FOUND: { fr: "Ce dossier collaborateur est introuvable ou n’est plus disponible dans cette entreprise. Actualisez le registre RH.", en: "This employee record is unavailable in your company. Refresh the HR register." },

  EMPLOYEE_SELF_LINK_REQUIRED: { fr: "Votre compte n’est pas encore associé à un dossier salarié actif. Demandez au service RH de vérifier votre rattachement.", en: "Your account is not linked to an active employee record. Ask HR to verify the association." },
  EMPLOYEE_CLOCK_ALREADY_RUNNING: { fr: "Un pointage est déjà en cours. Terminez-le avant de commencer une nouvelle session.", en: "A clock-in is already running. Stop it before starting another session." },
  EMPLOYEE_CLOCK_NOT_RUNNING: { fr: "Aucune session de travail active à clôturer. Actualisez votre suivi de temps.", en: "No active work session to stop. Refresh your time tracking." },
  EMPLOYEE_CLOCK_FAILED: { fr: "Le pointage n’a pas pu être enregistré. Actualisez vos sessions et réessayez.", en: "The clock entry could not be saved. Refresh your sessions and try again." },
  EMPLOYEE_WORK_REPORT_FAILED: { fr: "Le rapport de travail n’a pas été soumis. Vérifiez les périodes, le validateur et les heures déclarées.", en: "The work report was not submitted. Check dates, approver and declared minutes." },
  EMPLOYEE_TIMESHEET_NOT_OWNED: { fr: "Vous ne pouvez soumettre une feuille de temps que pour votre propre dossier salarié.", en: "You can submit a timesheet only for your own employee record." },
  EMPLOYEE_ARCHIVE_NOT_FOUND: { fr: "Ce dossier ne se trouve plus dans les archives. Actualisez les dossiers archivés.", en: "This employee record is no longer archived. Refresh the archived records." },
  EMPLOYEE_ARCHIVE_DEPENDENCIES: { fr: "L’archivage est bloqué : clôturez les contrats actifs, faites traiter les feuilles de temps en attente et réaffectez les collaborateurs encadrés.", en: "Archiving is blocked: close active contracts, resolve pending timesheets and reassign direct reports." },
  EMPLOYEE_CANNOT_MANAGE_SELF: { fr: "Un collaborateur ne peut pas être son propre responsable. Sélectionnez un autre responsable.", en: "An employee cannot be their own manager. Select another manager." },
  EMPLOYEE_MANAGER_CYCLE: { fr: "Cette affectation créerait une boucle hiérarchique. Choisissez un responsable qui ne dépend pas de ce collaborateur.", en: "This assignment would create a reporting cycle. Select a manager who does not report to this employee." },
  EMPLOYEE_MANAGER_HIERARCHY_TOO_DEEP: { fr: "La chaîne hiérarchique est trop longue pour être vérifiée. Réorganisez les responsables avant de réessayer.", en: "The reporting hierarchy is too deep to validate. Reorganize managers before trying again." },
  EMPLOYEE_POSITION_NOT_FOUND: { fr: "Le poste sélectionné n’est plus actif. Actualisez les postes puis choisissez un poste officiel.", en: "The selected position is no longer active. Refresh positions and select an official position." },
  EMPLOYEE_DEPARTMENT_NOT_FOUND: { fr: "Le département sélectionné n’est plus actif. Actualisez la liste des départements.", en: "The selected department is no longer active. Refresh the department list." },
  EMPLOYEE_POSITION_DEPARTMENT_MISMATCH: { fr: "Le poste ne correspond pas au département choisi. Utilisez le département du poste ou sélectionnez un autre poste.", en: "The position does not match the department. Use the position's department or choose another position." },
  MANAGER_EMPLOYEE_NOT_FOUND: { fr: "Le responsable choisi n’est plus un employé actif de cette entreprise. Actualisez la liste des collaborateurs.", en: "The selected manager is not an active employee of this company. Refresh the employee list." },
  EMPLOYEE_MEMBER_ALREADY_LINKED: { fr: "Un dossier RH est déjà associé à ce collaborateur de l’entreprise. Ouvrez le dossier existant.", en: "An HR record is already associated with this company member. Open the existing record." },
  RETAIL_FULFILLMENT_ACCOUNTING_NOT_READY: { fr: "La livraison a été annulée sans mouvement de stock : sa valorisation comptable est incomplète. Vérifiez les couches de coût, les comptes de stock et de coût des ventes, ainsi que la configuration Finance, puis réessayez.", en: "Delivery was cancelled with no stock movement: inventory valuation is not ready. Check cost layers, Inventory and Cost of Sales accounts, and Finance configuration before retrying." },
  ORGANIZATION_NOT_ACTIVE: { fr: "Cette entreprise n’est pas active. Réactivez-la ou choisissez une autre entreprise.", en: "This organization is not active. Reactivate it or select another organization." },
  ORGANIZATION_TIMEZONE_INVALID: { fr: "Le fuseau horaire de cette entreprise est invalide. Corrigez-le dans Administration entreprise avant de continuer.", en: "This organization has an invalid timezone. Correct it in Company administration before continuing." },
  ENTERPRISE_CURRENCY_CONFIGURATION_REQUIRED: { fr: "La devise fonctionnelle de l’entreprise n’est pas configurée. Configurez Finance et le référentiel des devises avant de continuer.", en: "The organization's functional currency is not configured. Configure Finance and the currency registry before continuing." },
  ORGANIZATION_MEMBER_NOT_FOUND: { fr: "Le collaborateur sélectionné n’est plus actif dans Administration entreprise. Actualisez les collaborateurs puis choisissez une personne ayant accepté l’invitation.", en: "The selected collaborator is no longer active in Company administration. Refresh collaborators and select someone who accepted the invitation." },
  EMPLOYEE_NOT_ACTIVE: { fr: "Le dossier RH lié à ce collaborateur n’est plus actif. Vérifiez son statut dans Administration entreprise et la gouvernance RH avant de créer le contrat.", en: "The HR record linked to this collaborator is no longer active. Check the collaborator in Company administration and HR governance before creating the contract." },
  EMPLOYMENT_CONTRACT_POSITION_NOT_FOUND: { fr: "Le poste officiel sélectionné n’est plus actif. Actualisez les postes de l’entreprise puis choisissez un poste disponible.", en: "The selected official position is no longer active. Refresh company positions and select an available position." },
  EMPLOYMENT_CONTRACT_DEPARTMENT_NOT_FOUND: { fr: "Le département sélectionné n’est plus actif. Actualisez les départements de l’entreprise puis réessayez.", en: "The selected department is no longer active. Refresh company departments and try again." },
  EMPLOYMENT_CONTRACT_POSITION_DEPARTMENT_MISMATCH: { fr: "Le poste officiel et le département sélectionné ne correspondent pas. Conservez le département du poste ou choisissez une affectation cohérente.", en: "The official position and selected department do not match. Keep the position department or choose a consistent assignment." },
  BUSINESS_PARTY_NOT_FOUND: { fr: "Le tiers sélectionné est introuvable ou n’est plus actif. Actualisez la liste puis réessayez.", en: "The selected business party is unavailable or inactive. Refresh the list and try again." },
  BUSINESS_PARTY_NOT_COMMERCIAL: { fr: "Ce tiers n’est pas encore classé comme prospect ou client actif. Mettez à jour ses rôles dans Tiers, prospects et clients avant de démarrer une prospection.", en: "This business party is not yet classified as an active prospect or customer. Update its roles in Business parties, prospects and customers before starting prospecting." },
  LEAD_ACTIVE_ALREADY_EXISTS: { fr: "Une prospection active existe déjà pour ce tiers. Ouvrez le lead existant dans CRM et pipeline au lieu d’en créer un second.", en: "An active prospecting process already exists for this business party. Open the existing lead in CRM and pipeline instead of creating another one." },
  LEAD_CANONICAL_PARTY_REQUIRES_SELECTION: { fr: "Un tiers correspondant existe déjà. Utilisez la fiche existante pour démarrer la prospection afin d’éviter un doublon d’identité.", en: "A matching business party already exists. Use the existing record to start prospecting and avoid creating a duplicate identity." },
  UNIT_OF_MEASURE_NOT_FOUND: { fr: "L’unité de mesure sélectionnée n’est plus disponible. Actualisez le catalogue puis choisissez-en une autre.", en: "The selected unit is no longer available. Refresh the catalog and choose another one." },
  CATALOG_CATEGORY_NOT_FOUND: { fr: "La catégorie sélectionnée n’est plus disponible. Actualisez la liste puis réessayez.", en: "The selected category is no longer available. Refresh the list and try again." },
  CATALOG_PARENT_CATEGORY_NOT_FOUND: { fr: "La catégorie parente sélectionnée n’est plus disponible. Actualisez la liste puis réessayez.", en: "The selected parent category is no longer available. Refresh the list and try again." },
  CATALOG_ITEM_NOT_FOUND: { fr: "Un produit ou service sélectionné est introuvable ou inactif. Actualisez le catalogue puis réessayez.", en: "A selected product or service is unavailable or inactive. Refresh the catalog and try again." },
  SITE_NOT_FOUND: { fr: "Le site sélectionné est introuvable ou inactif. Actualisez les sites puis réessayez.", en: "The selected site is unavailable or inactive. Refresh sites and try again." },
  SITE_MANAGER_NOT_MEMBER: { fr: "Le responsable du site n’est plus un collaborateur actif de cette entreprise. Actualisez les collaborateurs puis réessayez.", en: "The site manager is no longer an active member of this organization. Refresh members and try again." },
  WAREHOUSE_NOT_FOUND: { fr: "L’entrepôt sélectionné est introuvable ou inactif. Actualisez les entrepôts puis réessayez.", en: "The selected warehouse is unavailable or inactive. Refresh warehouses and try again." },
  RETAIL_SITE_ACCESS_DENIED: { fr: "Vous n’avez pas l’autorisation requise pour cette boutique. Demandez au responsable de vérifier votre affectation et vos droits.", en: "You do not have the required permission for this store. Ask the manager to check your assignment and access." },
  RETAIL_SITE_REQUIRED: { fr: "Cette opération doit être associée à une boutique autorisée. Vérifiez le site de destination.", en: "This operation must belong to an authorized store. Check its destination site." },
  RECEIPT_IDEMPOTENCY_KEY_CONFLICT: { fr: "Cette référence de réception a déjà été utilisée pour une autre opération. Actualisez puis réessayez.", en: "This receipt reference was already used for a different operation. Refresh and try again." },
  WAREHOUSE_MANAGER_NOT_MEMBER: { fr: "Le responsable de l’entrepôt n’est plus un collaborateur actif de cette entreprise. Actualisez les collaborateurs puis réessayez.", en: "The warehouse manager is no longer an active member of this organization. Refresh members and try again." },
  STORAGE_LOCATION_NOT_FOUND: { fr: "L’emplacement de stockage sélectionné est introuvable ou inactif. Actualisez les emplacements puis réessayez.", en: "The selected storage location is unavailable or inactive. Refresh storage locations and try again." },
  PARENT_STORAGE_LOCATION_NOT_FOUND: { fr: "L’emplacement parent sélectionné est introuvable ou incohérent avec cet entrepôt. Actualisez les emplacements puis réessayez.", en: "The selected parent storage location is unavailable or inconsistent with this warehouse. Refresh storage locations and try again." },
  OPPORTUNITY_NOT_FOUND: { fr: "L’opportunité sélectionnée est introuvable. Actualisez le CRM puis réessayez.", en: "The selected opportunity was not found. Refresh CRM and try again." },
  REVISION_CONFLICT: { fr: "Cette fiche a été modifiée par un autre utilisateur. Actualisez-la avant de réessayer.", en: "This record was changed by another user. Refresh it before trying again." },
  SELF_APPROVAL_FORBIDDEN: { fr: "Vous ne pouvez pas valider votre propre demande. Choisissez un autre approbateur autorisé.", en: "You cannot approve your own request. Select another authorized approver." },
  CONTRACT_APPROVER_NOT_MEMBER: { fr: "L’approbateur sélectionné n’est plus un collaborateur actif de cette entreprise.", en: "The selected approver is no longer an active member of this organization." },
  LEAD_DUPLICATE_PARTY_REQUIRES_SELECTION: { fr: "Une fiche similaire existe déjà. Sélectionnez-la ou confirmez explicitement la création d’une nouvelle fiche.", en: "A similar record already exists. Select it or explicitly confirm creation of a new record." },
};

const PLAIN_DOMAIN_ERROR_STATUS: Record<string, number> = {
  BUSINESS_PARTY_NOT_FOUND: 404,
  UNIT_OF_MEASURE_NOT_FOUND: 404,
  CATALOG_CATEGORY_NOT_FOUND: 404,
  CATALOG_PARENT_CATEGORY_NOT_FOUND: 404,
  CATALOG_ITEM_NOT_FOUND: 404,
  SITE_NOT_FOUND: 404,
  WAREHOUSE_NOT_FOUND: 404,
  STORAGE_LOCATION_NOT_FOUND: 404,
  PARENT_STORAGE_LOCATION_NOT_FOUND: 404,
  OPPORTUNITY_NOT_FOUND: 404,
  SITE_MANAGER_NOT_MEMBER: 409,
  WAREHOUSE_MANAGER_NOT_MEMBER: 409,
  REVISION_CONFLICT: 409,
};

const DUPLICATE_ERRORS: Record<string, { code: string; fr: string; en: string }> = {
  BUSINESS_PARTY_CREATE_FAILED: { code: "BUSINESS_PARTY_DUPLICATE", fr: "Un tiers avec le même code ou les mêmes informations uniques existe déjà.", en: "A business party with the same code or unique information already exists." },
  CATALOG_ITEM_CREATE_FAILED: { code: "CATALOG_ITEM_DUPLICATE", fr: "Un produit ou service avec le même code ou SKU existe déjà dans ce catalogue.", en: "A product or service with the same code or SKU exists in this catalog." },
  LEAD_CREATE_FAILED: { code: "LEAD_DUPLICATE", fr: "Un prospect avec les mêmes informations uniques existe déjà dans le pipeline.", en: "A lead with the same unique information exists in the pipeline." },
  LEAD_ONBOARDING_FAILED: { code: "LEAD_DUPLICATE", fr: "Une prospection ou une identité similaire existe déjà. Vérifiez les tiers et leads existants avant de réessayer.", en: "A similar prospecting process or identity already exists. Check existing business parties and leads before trying again." },
  OPPORTUNITY_CREATE_FAILED: { code: "OPPORTUNITY_DUPLICATE", fr: "Une opportunité avec la même référence existe déjà.", en: "An opportunity with the same reference already exists." },
  QUOTE_CREATE_FAILED: { code: "QUOTE_DUPLICATE", fr: "Un devis avec le même numéro existe déjà.", en: "A quote with the same number already exists." },
  CONTRACT_CREATE_FAILED: { code: "CONTRACT_DUPLICATE", fr: "Un contrat avec le même numéro existe déjà.", en: "A contract with the same number already exists." },
};

function requestLocale(request?: Request) {
  return request?.headers.get("accept-language")?.toLowerCase().startsWith("en") ? "en" : "fr";
}

export function enterpriseSupportReference(request?: Request) {
  const raw = request?.headers.get("x-request-id")
    || request?.headers.get("x-vercel-id")
    || request?.headers.get("cf-ray")
    || "";
  const normalized = raw.replace(/[^A-Za-z0-9:._/-]/g, "").slice(0, 160);
  return normalized || null;
}

function reportUnexpectedEnterpriseError(error: unknown, fallbackCode: string, request?: Request) {
  const errorName = error instanceof Error ? error.name : typeof error;
  const prismaCode = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
  const requestPath = request ? new URL(request.url).pathname : null;
  const requestId = enterpriseSupportReference(request);
  // Do not log the raw Prisma message here: validation errors can contain form values.
  console.error("[enterprise-domain] unexpected operation failure", { fallbackCode, errorName, prismaCode, requestPath, requestId });
}

export function enterpriseValidationErrorResponse(
  error: ZodError,
  code = "ENTERPRISE_INPUT_INVALID",
  request?: Request,
) {
  const locale = requestLocale(request);
  const firstIssue = error.issues[0];
  const firstMessage = typeof firstIssue?.message === "string" ? firstIssue.message.trim() : "";
  const looksFrench = /[àâçéèêëîïôùûüœ]|\b(?:doit|doivent|obligatoire|invalide|requis|requise|sélectionnez|renseignez)\b/i.test(firstMessage);
  const message = BUSINESS_ERROR_MESSAGES[firstMessage]?.[locale] || (firstMessage && (locale === "fr" || !looksFrench)
    ? firstMessage
    : locale === "en"
      ? "Some information is invalid. Review the highlighted fields and try again."
      : "Certaines informations sont invalides. Vérifiez les champs concernés puis réessayez.");
  return NextResponse.json({
    error: code,
    message,
    details: {
      fieldErrors: error.issues.map((issue) => ({
        field: issue.path.map(String).join(".") || "_root",
        validation: issue.code,
      })),
    },
  }, { status: 400 });
}

export function enterpriseDomainErrorResponse(error: unknown, fallbackCode = "ENTERPRISE_OPERATION_FAILED", request?: Request) {
  const locale = requestLocale(request);
  if (error instanceof EnterpriseDomainError) {
    const safeMessage = BUSINESS_ERROR_MESSAGES[error.code]?.[locale]
      || (locale === "en" ? "The operation cannot be completed with the current information. Check the form and try again." : "L’opération ne peut pas être terminée avec les informations actuelles. Vérifiez le formulaire puis réessayez.");
    return NextResponse.json({ error: error.code, message: safeMessage }, { status: error.status });
  }
  if (error instanceof Error && BUSINESS_ERROR_MESSAGES[error.message]) {
    return NextResponse.json({
      error: error.message,
      message: BUSINESS_ERROR_MESSAGES[error.message][locale],
    }, { status: PLAIN_DOMAIN_ERROR_STATUS[error.message] || 400 });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const duplicate = DUPLICATE_ERRORS[fallbackCode];
    return NextResponse.json({
      error: duplicate?.code || "DUPLICATE",
      message: duplicate?.[locale] || (locale === "en" ? "A record with the same unique information already exists. Check existing records before trying again." : "Une fiche portant les mêmes informations uniques existe déjà. Vérifiez les fiches existantes avant de réessayer."),
    }, { status: 409 });
  }
  reportUnexpectedEnterpriseError(error, fallbackCode, request);
  const supportReference = enterpriseSupportReference(request);
  return NextResponse.json({
    error: fallbackCode,
    message: locale === "en"
      ? "The service could not save this operation right now. Your entries were kept. Please try again shortly or contact support if the problem persists."
      : "Le service n’a pas pu enregistrer cette opération pour le moment. Vos saisies sont conservées. Réessayez dans quelques instants ou contactez le support si le problème persiste.",
    ...(supportReference ? { supportReference } : {}),
  }, { status: 500 });
}
