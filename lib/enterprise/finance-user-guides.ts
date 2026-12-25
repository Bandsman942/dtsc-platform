export type FinanceUserGuide = {
  title: string;
  purpose: string;
  prerequisites: string[];
  steps: string[];
  workflow: string[];
  controls: string[];
  troubleshooting: string[];
  updatedAt?: string;
  locales?: { en: Omit<FinanceUserGuide, "locales"> };
};

export const FINANCE_USER_GUIDES: Record<string, FinanceUserGuide> = {
  FINANCE_OVERVIEW: {
    title: "Vue d’ensemble Finance",
    purpose: "Configurer les prérequis financiers de l’entreprise, suivre les indicateurs opérationnels et accéder aux actions recommandées sans créer une seconde comptabilité.",
    prerequisites: [
      "Disposer du droit de consultation Finance ; le droit d’administration Finance est requis pour modifier la configuration.",
      "Préparer la devise fonctionnelle, l’exercice, le plan comptable, les journaux et au moins un compte financier.",
    ],
    steps: [
      "Ouvrez l’Assistant de configuration et traitez les étapes dans l’ordre proposé.",
      "Définissez la devise fonctionnelle et la devise de présentation avant les premières écritures.",
      "Créez ou sélectionnez l’exercice, puis ouvrez la période de travail autorisée.",
      "Vérifiez le plan comptable, les journaux de ventes et d’achats, les taxes et les règles de comptabilisation.",
      "Ajoutez au moins un compte bancaire, une caisse ou un portefeuille financier.",
      "Consultez la checklist, les alertes et les actions recommandées pour rejoindre le module concerné.",
    ],
    workflow: [
      "Configuration incomplète → Prête pour les opérations lorsque toutes les étapes obligatoires sont validées.",
      "Période ouverte → Fermée → Verrouillée selon les permissions et contrôles comptables disponibles.",
    ],
    controls: [
      "La devise fonctionnelle ne peut pas être changée dangereusement après comptabilisation.",
      "Les indicateurs ne mélangent pas silencieusement des devises différentes.",
      "Une période fermée ou verrouillée refuse les nouvelles mutations financières.",
    ],
    troubleshooting: [
      "Une étape reste incomplète : ouvrez son action recommandée et vérifiez l’objet actif attendu.",
      "Une modification de devise est refusée : des écritures existent déjà ; conservez la devise historique.",
      "Une action n’est pas visible : vérifiez votre permission Finance et l’activation du module dans l’entreprise.",
    ],
  },
  FINANCE_RECEIVABLES: {
    title: "Factures clients",
    purpose: "Créer, soumettre, approuver, émettre et suivre les factures clients, leurs créances, échéances, paiements et avoirs.",
    prerequisites: [
      "Client actif dans le référentiel des tiers et lignes de produit ou service disponibles.",
      "Période financière ouverte, devise autorisée et validateur différent du préparateur lorsque l’approbation est requise.",
    ],
    steps: [
      "Touchez Nouvelle facture et sélectionnez le client, la source éventuelle, la devise et les dates.",
      "Ajoutez les lignes, quantités, prix, remises et taxes ; les totaux sont recalculés côté serveur.",
      "Enregistrez le brouillon, liez les justificatifs privés et ajoutez les commentaires utiles.",
      "Depuis la fiche, soumettez la facture au validateur. Si elle est refusée, le motif est en haut de la fiche et vous pouvez la soumettre de nouveau.",
      "Émettez et comptabilisez la facture pour produire une créance unique.",
      "Enregistrez les paiements dans Paiements, puis affectez-les partiellement ou totalement à la créance.",
      "Après émission, utilisez un avoir, un remboursement ou une contrepassation contrôlée au lieu de modifier silencieusement la facture.",
    ],
    workflow: [
      "Brouillon → En attente d’approbation → Approuvée → Émise/Comptabilisée.",
      "Créance ouverte → Partiellement payée → Payée.",
      "Correction après émission → Avoir distinct et traçable.",
    ],
    controls: [
      "L’auto-approbation est refusée lorsque la séparation des responsabilités est exigée.",
      "Une source commerciale ne peut pas être surfacturée et une facture ne crée qu’une créance commune.",
      "Les allocations ne dépassent ni le paiement disponible ni le solde de la facture.",
    ],
    troubleshooting: [
      "Client ou source absent : vérifiez son statut actif et son appartenance à la même entreprise.",
      "Soumission refusée : contrôlez les lignes, la période, la devise et le validateur.",
      "Solde inattendu : consultez les allocations confirmées et les avoirs liés, qui constituent la source du solde ouvert.",
    ],
  },
  FINANCE_PAYABLES: {
    title: "Factures fournisseurs",
    purpose: "Enregistrer les factures fournisseurs, contrôler la commande, la réception et la facture, puis suivre la dette et son règlement.",
    prerequisites: [
      "Fournisseur actif et, lorsqu’ils existent, commande et réception appartenant à la même entreprise.",
      "Période ouverte, compte comptable et validateur indépendant disponibles.",
    ],
    steps: [
      "Touchez Nouvelle facture et choisissez le fournisseur.",
      "Liez la commande et la réception lorsque la facture provient d’un achat existant.",
      "Saisissez les lignes et vérifiez les quantités commandées, reçues et facturées ainsi que les écarts de prix.",
      "Corrigez l’écart ou saisissez une justification lorsque votre permission autorise une dérogation.",
      "Ajoutez les documents et commentaires, puis soumettez la facture à approbation.",
      "Après approbation et comptabilisation, suivez la dette dans la vue À payer ; le filtre En retard montre les échéances dépassées.",
      "Créez le paiement fournisseur dans Paiements et affectez-le à la dette.",
    ],
    workflow: [
      "Brouillon → En attente d’approbation → Approuvée → Comptabilisée.",
      "Dette ouverte → Partiellement payée → Payée.",
      "Correction après comptabilisation → Avoir fournisseur, remboursement ou contrepassation.",
    ],
    controls: [
      "La référence fournisseur dupliquée est refusée dans le périmètre de l’entreprise.",
      "La réception reste distincte de la facture et la facture reste distincte du paiement.",
      "Toute dérogation au contrôle commande-réception-facture conserve le motif, l’écart original et l’audit.",
    ],
    troubleshooting: [
      "Commande ou réception absente : vérifiez le fournisseur, le statut et les quantités restantes.",
      "Approbation bloquée : le préparateur ne peut pas être son propre approbateur lorsque la politique l’interdit.",
      "Dette non visible : vérifiez que la facture a bien été approuvée et comptabilisée.",
    ],
  },
  FINANCE_PAYMENTS: {
    title: "Paiements et allocations",
    purpose: "Préparer, faire approuver, confirmer et affecter les encaissements clients, paiements fournisseurs, paiements de paie et remboursements autorisés.",
    prerequisites: [
      "Compte financier actif, tiers ou source compatible et devise correspondante.",
      "Créance ou dette ouverte pour une allocation immédiate ; un paiement peut aussi être confirmé sans affectation.",
    ],
    steps: [
      "Touchez Nouveau paiement et choisissez le type, le compte, le tiers ou la source, la date, la devise et le montant.",
      "Ajoutez la référence, les justificatifs privés et les commentaires nécessaires.",
      "Enregistrez puis soumettez le paiement à l’approbateur indépendant.",
      "Après approbation, confirmez le paiement pour rendre son montant disponible à l’affectation.",
      "Dans le filtre À affecter, ouvrez le paiement et touchez Affecter le paiement. Choisissez la créance ou dette compatible et saisissez le montant à affecter.",
      "Répétez l’affectation si le paiement doit couvrir plusieurs objets, sans dépasser le disponible.",
      "Utilisez la contrepassation ou le remboursement prévu au lieu de supprimer un paiement confirmé.",
    ],
    workflow: [
      "Brouillon → Soumis → Approuvé → Confirmé → Partiellement ou totalement affecté.",
      "Rejeté ou annulé avant confirmation ; contrepassé ou remboursé après confirmation selon les actions disponibles.",
    ],
    controls: [
      "Le serveur refuse l’auto-approbation, le double clic, la double allocation et les liens inter-entreprises.",
      "Une allocation est limitée par le montant non affecté du paiement et par le solde de la facture.",
      "Une paie approuvée peut préparer un paiement, mais n’est jamais payée automatiquement.",
    ],
    troubleshooting: [
      "Facture absente de l’affectation : vérifiez le tiers, la devise, le statut et le solde ouvert.",
      "Montant refusé : réduisez-le au minimum entre le disponible du paiement et le solde de la facture.",
      "Paiement introuvable : recherchez-le dans Non affectés ou vérifiez son statut de confirmation.",
    ],
  },
  FINANCE_TREASURY: {
    updatedAt: "2026-12-25",
    locales: { en: {
      title: "Treasury, funding and transfers",
      purpose: "Manage financial accounts, receive external funding and transfer existing funds between controlled accounts.",
      prerequisites: ["Configure the chart, currencies and required account mappings.", "Use active accounts; cash funding requires an open session on the receiving account.", "A transfer requires two distinct accounts and an independent approver."],
      steps: ["Create an account with its type, currency, ledger account and responsible person. Enter any external reference once; subsequent displays remain masked.", "Under Funding, choose a capital contribution, shareholder advance or loan, the receiving account and the approver.", "For a shareholder advance choose the liability account; for cash choose the open session receiving the funds.", "After approval, a third authorized person confirms funding. Inspect the treasury movement and posted journal.", "Use a transfer for money already held by the enterprise. Review both amounts and the actual historical exchange rate when currencies differ.", "Submit for independent approval, then confirm and verify the resulting journal. A source linked to a cash variance requires an independent unlink before correction."],
      workflow: ["Funding: prepared, approved, confirmed; correction uses the controlled reversal workflow.", "Transfers: draft, approved, confirmed and posted. Account changes preserve history."],
      controls: ["Funding is not sales revenue.", "Never use the same account on both sides or add different currencies together.", "References remain masked; retries must not create duplicate movements or journals."],
      troubleshooting: ["Missing account: check status, currency and permissions.", "Cash funding refused: select a compatible open session on the receiving account.", "Shareholder advance refused: choose an active postable liability account.", "Unexpected balance: inspect confirmed sources and their journals before any adjustment."],
    } },
    title: "Trésorerie, financements et transferts",
    purpose: "Gérer les comptes bancaires, caisses, portefeuilles et comptes de transit, recevoir des financements externes puis effectuer des transferts contrôlés entre comptes.",
    prerequisites: [
      "Plan comptable et devises configurés.",
      "Compte financier actif pour recevoir un financement ; pour une Caisse, session ouverte sur ce même compte.",
      "Deux comptes financiers actifs et distincts pour un transfert.",
    ],
    steps: [
      "Touchez Nouveau compte et choisissez le type, la devise, le compte comptable et le responsable.",
      "Saisissez la référence bancaire ou externe ; l’interface ne réaffiche ensuite qu’une version masquée.",
      "Dans Financements, choisissez Apport en capital, Avance d’associé ou Emprunt reçu, puis le compte destinataire et le validateur.",
      "Pour une avance d’associé, choisissez le compte de passif qui porte la dette ; pour une Caisse, choisissez la session ouverte qui reçoit physiquement les fonds.",
      "Après approbation, faites confirmer le financement par une troisième personne autorisée et contrôlez le mouvement de trésorerie et l’écriture liée.",
      "Pour déplacer des fonds déjà présents dans l’entreprise, ouvrez Transferts, touchez Transférer et choisissez les comptes source et cible.",
      "Saisissez le montant source. Si les devises diffèrent, l’aperçu montre le taux du jour et le montant reçu.",
      "Dans Historique, filtrez par compte, par type ou par date, puis ouvrez la pièce d’origine d’un mouvement.",
      "Soumettez le transfert à une personne différente lorsque l’approbation indépendante est requise.",
    ],
    workflow: [
      "Compte financier : Actif → Inactif ou Archivé selon les actions autorisées.",
      "Financement : Préparé → Approuvé → Confirmé ; une correction confirmée passe par une contrepassation.",
      "Transfert : Brouillon → Soumis → Approuvé → Exécuté/Confirmé → Comptabilisé.",
    ],
    controls: [
      "Un financement augmente la trésorerie mais ne constitue pas du chiffre d’affaires.",
      "Le même compte ne peut pas être utilisé comme source et destination d’un transfert.",
      "Les références sensibles restent masquées et les créations de financement/transfert sont protégées contre les doublons.",
      "Les devises différentes exigent les montants et le taux historique réellement appliqué.",
    ],
    troubleshooting: [
      "Compte absent : vérifiez son statut, sa devise et votre permission sur le module.",
      "Financement Cash refusé : ouvrez ou sélectionnez une session de caisse compatible sur le compte destinataire.",
      "Avance d’associé refusée : vérifiez qu’un compte de passif actif et comptabilisable a été choisi.",
      "Transfert refusé : contrôlez les comptes distincts, le montant, la devise, le taux et l’approbateur.",
      "Solde inattendu : consultez les financements, transferts, opérations confirmées et écritures sans additionner des devises différentes.",
    ],
  },
  FINANCE_CASH: {
    updatedAt: "2026-12-25",
    locales: { en: {
      title: "Cash sessions and variance review",
      purpose: "Manage each cashier's custody, count cash and obtain an independent closing and evidence review.",
      prerequisites: ["An active cash account, authorized cashier and known opening funds.", "A separate closing approver and an independent financial reviewer with the required permissions."],
      steps: ["Open a session and select its account and opening amount. Opening funds already reserved by other cashiers are unavailable.", "Record receipts and disbursements through their original financial workflows. A physical handover requires the receiving cashier's acceptance and does not create an account transfer.", "At closing, review this session's opening funds and net movements, then enter the actual denomination counts and explain any difference.", "Submit to the designated independent approver. Approval alone does not post unexplained income.", "For a counting error or a justified real variance, an independent reviewer checks the evidence and confirms the corresponding review decision.", "For omitted funding, a transfer or payment, first confirm and post the correction through its original workflow. Select Link a confirmed omitted operation in the variance review, verify the exact account, currency, direction, amount and session dates, and provide the original count, evidence, reason and attestation.", "This evidence link preserves the closing snapshot and creates no extra movement or journal. A different independent reviewer may remove it before an account reconciliation is prepared; the variance then requires review again."],
      workflow: ["Open session, count, submit, independent approval, then financial qualification when needed.", "The original count and closing remain historical evidence. A linked operation and any later unlink retain their audits."],
      controls: ["Cashiers cannot reuse opening funds or approve their own closing.", "A matching amount alone is insufficient; the source must be confirmed after the count and have its own canonical posted journal.", "An operation already counted or used elsewhere cannot explain the same difference again. Historical, ambiguous and partial source evidence requires separate review."],
      troubleshooting: ["Opening refused: check existing sessions and available unreserved funds.", "No eligible source: check the original workflow, confirmation and posting, dates, account, currency, exact amount and reviewer independence.", "Refused closing: open the session, read the reason and choose Count the till again. The store closing that holds it must be decided first.", "Missing action: check the designated approver and independent financial permissions. Never choose a real variance simply to clear an identified source."],
    } },
    title: "Caisse",
    purpose: "Ouvrir une session de caisse, enregistrer les opérations, effectuer le comptage physique et obtenir une clôture validée indépendamment.",
    prerequisites: [
      "Caisse active, caissier autorisé et solde d’ouverture connu.",
      "Validateur distinct disponible pour la clôture lorsque la politique l’exige.",
    ],
    steps: [
      "Touchez Ouvrir une caisse, choisissez la caisse et saisissez le solde d’ouverture.",
      "Enregistrez les encaissements et décaissements autorisés avec leur source et leur justificatif.",
      "À la fin du service, ouvrez votre session et touchez Clôturer la caisse.",
      "Vérifiez les opérations, saisissez les dénominations ou le total physique et comparez-le au théorique.",
      "Expliquez tout écart, puis soumettez la clôture.",
      "Le validateur indépendant approuve ou refuse la clôture avec un motif.",
      "Une clôture refusée est dans À recompter : lisez le motif, touchez Recompter la caisse et soumettez de nouveau. Le premier comptage reste dans l’historique.",
      "Un écart approuvé reste à qualifier ; ne comptabilisez jamais comme produit une entrée de fonds identifiée. Orientez un apport vers Financement, un transfert vers Trésorerie, un paiement oublié vers son circuit financier d’origine.",
      "Après confirmation et comptabilisation de la correction dans son circuit d’origine, un réviseur indépendant peut choisir Lier une opération oubliée confirmée, vérifier compte, devise, sens, montant exact et dates, puis attester le comptage et le justificatif. Aucun mouvement ni écriture supplémentaire n’est créé.",
      "Un autre réviseur indépendant peut retirer une liaison avant préparation d’un rapprochement du compte ; la qualification est rouverte et les deux décisions restent auditées. Les preuves historiques, ambiguës ou partielles restent à examiner séparément.",
    ],
    workflow: [
      "Session ouverte → En comptage → En attente de validation → Validée/Clôturée.",
      "Une clôture retournée conserve l’écart, le motif et l’historique avant correction.",
    ],
    controls: [
      "Une seule session active compatible par caissier et compte ; le total des fonds réservés ne dépasse pas les fonds disponibles.",
      "Le caissier ne peut pas auto-valider sa clôture lorsque la séparation des rôles est requise.",
      "Les écarts et mouvements ne sont jamais supprimés silencieusement.",
    ],
    troubleshooting: [
      "Ouverture refusée : une session active existe peut-être déjà pour cette caisse.",
      "Clôture bloquée : complétez le comptage et la justification de l’écart.",
      "Recomptage refusé : la clôture du magasin qui contient cette caisse doit d’abord être décidée.",
      "Bouton de validation absent : connectez-vous avec le validateur autorisé, différent du caissier.",
    ],
  },
  FINANCE_BANK: {
    updatedAt: "2026-12-25",
    locales: { en: {
      title: "Bank and operator statements",
      purpose: "Preview and privately import CSV or Excel statements, inspect their lines and prepare reconciliation.",
      prerequisites: ["An active account in the statement currency.", "CSV up to 5 MB or XLSX up to 2 MB, with no more than 10,000 lines. Use the selected account's template."],
      steps: ["Select the account and download its CSV or Excel template.", "For Mobile Money, use the operator wallet's references and balances; physical cash counts are separate evidence.", "Preview the account, currency, exact period, opening and closing balances and line continuity. Correct invalid columns or values before submission.", "Confirm the import and inspect its lines. Above 250 lines, follow durable processing until the complete statement is available.", "Open Reconciliation to match eligible lines to confirmed payments or treasury movements."],
      workflow: ["Selected file, preview, confirmation, durable processing when required, imported statement, reconciliation.", "A failed or incomplete import cannot be reconciled."],
      controls: ["Duplicate and overlapping statements are refused without deleting existing evidence.", "Formula-like values are neutralized; private references and full statement data do not enter application logs.", "Files remain in the private import workflow; never use a public file link as evidence of authorization."],
      troubleshooting: ["File refused: use the supported CSV format or the account's XLSX template and respect size and row limits.", "Unknown columns: use the preview's canonical headers.", "Duplicate import refused: open the existing statement and verify its period before trying a new file."],
    } },
    title: "Banque et relevés",
    purpose: "Importer un relevé bancaire ou opérateur CSV/XLSX, contrôler sa prévisualisation, consulter ses lignes et préparer le rapprochement.",
    prerequisites: [
      "Compte bancaire actif dans la bonne devise.",
      "Fichier CSV de 5 Mo ou XLSX de 2 Mo maximum, 10 000 lignes maximum ; utilisez le modèle du compte.",
    ],
    steps: [
      "Touchez Importer un relevé et sélectionnez le compte concerné.",
      "Téléchargez le modèle CSV ou Excel ; pour un compte Mobile Money utilisez les références et les soldes du portefeuille opérateur, jamais les espèces physiques.",
      "Examinez la prévisualisation, la période, la devise, les soldes et les premières lignes.",
      "Corrigez le fichier si une colonne obligatoire ou une valeur est invalide.",
      "Confirmez l’import puis ouvrez le relevé pour consulter ses lignes et leur statut de rapprochement.",
      "Touchez Rapprocher ce relevé : le compte et la période sont déjà remplis.",
    ],
    workflow: [
      "Fichier sélectionné → Prévisualisé → Confirmé/Importé → Partiellement ou totalement rapproché.",
      "Au-delà de 250 lignes, suivez le traitement durable jusqu’à l’import complet ; un échec ne peut pas être rapproché.",
    ],
    controls: [
      "Les doublons sont bloqués sans effacer la preuve du relevé existant.",
      "Les valeurs pouvant être interprétées comme des formules sont neutralisées.",
      "Les références bancaires complètes et les données privées ne sont pas exposées dans les logs applicatifs.",
    ],
    troubleshooting: [
      "Fichier refusé : utilisez le format CSV réellement supporté ou le modèle XLSX du compte, et respectez les limites de taille et de lignes.",
      "Colonnes non reconnues : utilisez les en-têtes du modèle CSV ou Excel.",
      "Date illisible : écrivez les dates 31/12/2026 ou 2026-12-31.",
      "Réimportation bloquée : ouvrez le relevé déjà importé au lieu de créer un doublon.",
    ],
  },
  FINANCE_RECONCILIATION: {
    updatedAt: "2026-12-25",
    locales: { en: {
      title: "Cash, bank and operator reconciliation",
      purpose: "Compare dated account evidence with confirmed operations and submit an explainable reconciliation for independent approval.",
      prerequisites: ["An imported statement and confirmed operations in the same enterprise, account and currency; or fully closed cash sessions with all differences qualified.", "An authorized independent approver and evidence for the selected period."],
      steps: ["Create a reconciliation for the account and exact period.", "For cash, enter denomination counts or download and reimport the account's physical-count workbook. Verify the computed total and count-report reference.", "For a bank or operator statement, inspect suggestions by amount, date, reference, account and currency. Accept only unambiguous evidence.", "Allocate amounts without exceeding either the statement line or the source transaction; partial and grouped matches remain reserved until approval.", "Review remaining lines and unresolved differences, then submit to the designated independent approver.", "If a physical snapshot becomes stale, cancel it with a reason and prepare a new count. Approval certifies the evidence without creating another cash movement."],
      workflow: ["Prepared, in progress, submitted, independently approved and completed.", "Completed evidence is immutable. Cancelling a draft releases its reservations and preserves the reason."],
      controls: ["A line or amount cannot be consumed twice; ambiguous suggestions are never automatically approved.", "Keep currencies and inclusive account periods separate.", "Each match retains its author, criteria, amount and audit. An unreconciled account is distinct from a certified zero balance."],
      troubleshooting: ["No suggestion: check dates, currency, account, reference, exact amount and confirmation status.", "Allocation refused: inspect reservations and the remaining line and transaction amounts.", "Missing reconciliation: you see those of your shops' accounts, those you prepared and those awaiting your decision.", "Submission refused: match every line, resolve all differences, qualify cash sessions and refresh any stale count evidence."],
    } },
    title: "Rapprochement bancaire",
    purpose: "Comparer les lignes de relevé aux paiements et mouvements financiers, enregistrer des correspondances explicables et clôturer une session contrôlée.",
    prerequisites: [
      "Relevé bancaire/opérateur importé et opérations financières confirmées dans la même entreprise et la même devise, ou caisse intégralement comptée après clôture et qualification de toutes ses sessions.",
      "Validateur autorisé pour la soumission et la clôture selon la politique de l’entreprise.",
    ],
    steps: [
      "Touchez Nouveau et choisissez le compte. Pour une caisse : saisissez les coupures ou téléchargez puis réimportez le modèle Excel de comptage du compte, vérifiez le total et renseignez la référence du procès-verbal.",
      "Ouvrez une ligne bancaire et examinez les suggestions ainsi que leurs critères : montant, date, référence, tiers, compte et devise.",
      "Confirmez les correspondances exactes proposées, puis touchez Rapprocher sur chaque ligne restante.",
      "Saisissez le montant rapproché sans dépasser la ligne ni l’opération sélectionnée.",
      "Traitez les lignes restantes et vérifiez la différence ainsi que les éléments non résolus.",
      "Quand toutes les lignes ont leur opération, touchez Envoyer à la validation et choisissez la personne. Un refus vous revient avec son motif.",
    ],
    workflow: [
      "Préparé → En cours → Soumis → Validé → Clôturé.",
      "Les allocations restent réservées jusqu’à l’approbation indépendante. Une session clôturée devient immuable. Un comptage physique devenu périmé doit être annulé puis repris.",
    ],
    controls: [
      "Une ligne ou un montant déjà rapproché ne peut pas être utilisé deux fois.",
      "Une suggestion ambiguë n’est jamais validée automatiquement.",
      "Chaque correspondance conserve son auteur, ses critères, son montant et son audit.",
    ],
    troubleshooting: [
      "Aucune suggestion : vérifiez la devise, le compte, la période, le montant et le statut confirmé des opérations.",
      "Correspondance refusée : réduisez le montant ou sélectionnez une opération non déjà consommée.",
      "Rapprochement absent : vous voyez ceux des comptes de vos boutiques, ceux que vous avez préparés et ceux qui attendent votre décision.",
      "Clôture impossible : résolvez ou justifiez les écarts et terminez les validations requises.",
    ],
  },
};
