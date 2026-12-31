import { EDUCATION_USER_GUIDES } from "@/lib/enterprise/education-user-guides";
import { FINANCE_USER_GUIDES, type FinanceUserGuide } from "@/lib/enterprise/finance-user-guides";
import { SECTOR_USER_GUIDES, type SectorUserGuide } from "@/lib/enterprise/sector-user-guides";
import {
  toCanonicalEnterpriseUserGuide,
  type CanonicalUserGuide,
  type LegacyEnterpriseUserGuide,
} from "@/lib/user-guides/canonical-guide";

export type EnterpriseGuideSource = FinanceUserGuide & {
  relatedModules?: SectorUserGuide["relatedModules"];
  limitations?: string[];
};

const COMMON_ENTERPRISE_USER_GUIDES: Record<string, EnterpriseGuideSource> = {
  CRM_CUSTOMERS: {
    title: "Tiers, prospects et clients",
    purpose: "Constituer le référentiel unique des personnes et organisations utilisées par le CRM, les contrats, les ventes et les achats.",
    prerequisites: ["Disposer du droit d’écriture sur le module.", "Vérifier les coordonnées minimales et la nature Personne ou Organisation."],
    steps: ["Cherchez d’abord la personne ou l’organisation : le nombre de chaque vue suit la recherche.", "Touchez Nouvelle fiche et ajoutez les rôles utiles.", "Renseignez les contacts et adresses.", "Examinez les doublons proposés avant de confirmer.", "Depuis la fiche, touchez l’e-mail ou le téléphone pour contacter la personne."],
    workflow: ["Actif → Inactif → Archivé selon les actions disponibles.", "La liaison à un compte DTSC reste facultative et soumise au consentement."],
    controls: ["Aucune fusion automatique.", "Les données sont isolées par entreprise."],
    troubleshooting: ["Une personne n’apparaît pas dans un sélecteur : vérifiez que sa fiche et son rôle sont actifs."],
  },
  CATALOG: {
    title: "Catalogue produits et services",
    purpose: "Définir les articles et services réutilisables dans les devis, commandes, achats et mouvements de stock.",
    prerequisites: ["Créer les catégories et unités de mesure utiles."],
    steps: ["Créez une catégorie et une unité de mesure, depuis leur vue ou depuis « … ».", "Touchez Nouvel article.", "Renseignez prix, devise, fiscalité et statut. « Prix à renseigner » signale un article sans prix.", "Pour une liste entière, ouvrez « … » puis Importer des articles, et partez du modèle."],
    workflow: ["Brouillon ou actif selon le formulaire, puis désactivation contrôlée."],
    controls: ["Les lots et données sectorielles restent dans leurs modules spécialisés."],
    troubleshooting: ["Article absent d’un devis : vérifiez son statut actif et son prix de vente."],
  },
  SITES_WAREHOUSES: {
    title: "Sites, entrepôts et emplacements",
    purpose: "Structurer les lieux utilisés par le stock, les actifs et les opérations logistiques.",
    prerequisites: ["Créer d’abord le site parent."],
    steps: ["Créez un site.", "Rattachez un entrepôt.", "Ajoutez zones et emplacements.", "Contrôlez la hiérarchie affichée."],
    workflow: ["Les références actives peuvent être utilisées par les opérations autorisées."],
    controls: ["Une référence appartenant à une autre entreprise est refusée."],
    troubleshooting: ["Emplacement absent : vérifiez son entrepôt parent et son statut."],
  },
  CRM_PIPELINE: {
    title: "CRM et pipeline",
    purpose: "Suivre les prospects, opportunités, responsables et prochaines actions jusqu’à la conversion.",
    prerequisites: ["Disposer d’un responsable et, pour une opportunité, d’un tiers actif."],
    steps: ["Dans Prospects, ajoutez un prospect.", "Affectez un responsable et une prochaine action. En retard, elle s’affiche en rouge.", "Dans Pipeline, chaque étape donne son nombre et sa valeur par devise. Faites avancer le dossier depuis sa fiche ou « … ».", "Convertissez un prospect qualifié vers une fiche existante ou nouvelle.", "« Modifier, notes et historique » garde le suivi de l’opportunité."],
    workflow: ["Nouveau → Contacté → Qualifié → Proposition → Négociation → Gagné ou Perdu."],
    controls: ["Un montant n’est jamais additionné entre deux devises.", "Une opportunité perdue garde son motif."],
    troubleshooting: ["Transition refusée : complétez le motif ou la prochaine action exigée par l’étape."],
  },
  CONTRACTS: {
    title: "Contrats commerciaux",
    purpose: "Créer, faire réviser, approuver, activer et suivre un contrat avec sa contrepartie, ses commentaires et ses documents.",
    prerequisites: ["Disposer d’une contrepartie active.", "Choisir un validateur différent du demandeur.", "Préparer les pièces contractuelles à téléverser dans Documents."],
    steps: ["Créez le contrat et sélectionnez la contrepartie.", "Renseignez période, montant, renouvellement, clauses et responsable.", "Choisissez le validateur puis soumettez.", "Le validateur approuve, refuse ou demande une correction.", "Ajoutez les commentaires et téléversez les versions signées depuis Documents."],
    workflow: ["Brouillon → En attente de validation → Approuvé → Actif.", "Une demande de correction renvoie le contrat en brouillon avec le motif conservé.", "Actif → Suspendu, Renouvelé, Résilié ou Archivé selon les règles."],
    controls: ["Seul le validateur assigné décide pendant la validation.", "Les commentaires sont modifiables ou supprimables uniquement par leur auteur.", "« À renouveler » réunit les contrats actifs qui se terminent sous 30 jours ou dont la date est passée. Leur statut ne change pas tout seul."],
    troubleshooting: ["Actions de validation absentes : vérifiez que vous êtes le validateur sélectionné et ouvrez le lien de notification.", "Document absent : ouvrez Documents liés puis utilisez Téléverser une version."],
  },
  SALES_QUOTES_ORDERS: {
    title: "Devis, commandes et livraisons",
    purpose: "Préparer un devis, le faire accepter, le convertir en commande et suivre les livraisons.",
    prerequisites: ["Client actif, article ou service actif et prix configuré.", "Entrepôt requis pour une livraison de produit stocké."],
    steps: ["Touchez Nouveau devis.", "Choisissez le client, la devise et les lignes.", "Enregistrez puis envoyez le devis.", "Marquez la décision du client. « Validité dépassée » signale un devis à relancer.", "Convertissez le devis accepté : la commande s’ouvre dans la vue Commandes.", "Enregistrez les livraisons partielles ou complètes. « En retard » signale une date prévue dépassée.", "Touchez … pour les montants par statut et les exports."],
    workflow: ["Devis : Brouillon → Envoyé → Accepté ou Refusé → Converti.", "Commande : Confirmée → Partiellement livrée → Livrée → Clôturée."],
    controls: ["Le total affiché pendant la saisie est une estimation ; il est recalculé à l’enregistrement.", "Un devis envoyé dont la date est passée se clôt avec « Marquer expiré ».", "Une livraison renvoyée après une coupure du réseau n’est comptée qu’une fois."],
    troubleshooting: ["Bouton Nouveau devis ou action absente : vérifiez votre droit d’écriture.", "Livraison impossible : contrôlez les quantités restantes et l’entrepôt."],
  },
  SUPPLIERS_PURCHASES: {
    title: "Fournisseurs, achats et réceptions",
    purpose: "Gérer les fournisseurs, demandes d’achat, commandes, réceptions et écarts sans créer de dette financière automatique.",
    prerequisites: ["Fournisseur actif, catalogue et entrepôts configurés."],
    steps: ["Dans Fournisseurs, créez le fournisseur ou vérifiez qu’il est actif.", "Dans Commandes, touchez Nouvel achat. Le total estimé suit la saisie.", "Depuis la fiche, soumettez l’achat au validateur, puis marquez-le commandé une fois approuvé.", "Enregistrez la réception réelle, en une ou plusieurs fois. « En retard » montre ce qui aurait déjà dû arriver.", "Dans « … », Enregistrer la facture ouvre Finance avec le fournisseur et l’achat choisis."],
    workflow: ["Brouillon → Soumis → Approuvé ou Retourné → Commandé → Partiellement reçu → Reçu."],
    controls: ["Une réception renvoyée après une coupure du réseau ne compte le stock qu’une fois.", "La facture fournisseur reste une étape financière distincte.", "Suspendre ou archiver un fournisseur demande le droit de gestion et une confirmation."],
    troubleshooting: ["Article absent : vérifiez le catalogue actif.", "Réception bloquée : la quantité ne peut dépasser le restant commandé.", "Achat refusé : le motif est en haut de sa fiche. Touchez Corriger, enregistrez, puis soumettez de nouveau."],
  },
  INVENTORY_LOGISTICS: {
    title: "Stock, lots, transferts et inventaires",
    purpose: "Consulter les quantités, suivre les lots et les péremptions, transférer, compter et soumettre les ajustements à validation.",
    prerequisites: ["Catalogue, sites, entrepôts et emplacements actifs."],
    steps: ["Consultez Stock : la quantité disponible est sur chaque ligne, et « Stock faible » garde les articles à commander.", "Dans Lots, ouvrez une alerte de péremption ou de rappel, puis un lot pour voir ses mouvements. Les règles de chaque article sont dans Règles par article.", "Créez un transfert entre deux entrepôts distincts.", "Choisissez un approbateur indépendant.", "Créez une campagne d’inventaire et saisissez les quantités comptées.", "Soumettez les écarts ou ajustements.", "Le menu « … » de la liste donne les totaux par unité et les exports."],
    workflow: ["Transfert : En attente → Validé → En transit → Clôturé.", "Inventaire : Ouvert → Comptage → Validation → Clôturé."],
    controls: ["Le stock négatif est bloqué.", "Chaque mouvement est traçable et n’est enregistré qu’une fois."],
    troubleshooting: ["Onglets invisibles : faites glisser horizontalement le rail.", "Quantités anciennes : touchez Actualiser.", "Ajustement refusé : vérifiez le motif, la quantité et l’approbateur.", "Boutons Valider ou Refuser absents : seule la personne désignée comme validateur les voit."],
  },
  HUMAN_RESOURCES: {
    title: "Ressources humaines",
    purpose: "Tenir les dossiers des personnes, faire valider leurs contrats, enregistrer les départs et voir qui travaille où.",
    prerequisites: ["Départements et postes créés dans la vue Organisation.", "Un autre membre autorisé à approuver Ressources humaines."],
    steps: ["Ouvrez Collaborateurs et ajoutez la personne.", "Depuis sa ligne, choisissez Nouveau contrat, puis un validateur.", "Le validateur est averti. Il approuve, ou refuse avec un motif.", "Un contrat refusé revient en brouillon : ouvrez-le, corrigez et renvoyez.", "Pour une fin de contrat ou un départ, choisissez Terminer le contrat ou Enregistrer le départ, puis le dernier jour et le motif."],
    workflow: ["Contrat : Brouillon → En attente de validation → Actif → Terminé.", "Personne : Actif → Parti, avec un retour possible."],
    controls: ["Les salaires ne s’affichent que dans les fiches, pour les personnes autorisées.", "Un départ ne retire pas l’accès au logiciel : retirez-le dans Administration entreprise.", "La paie utilise le contrat en vigueur pendant la période."],
    troubleshooting: ["Personne absente d’un sélecteur : vérifiez qu’elle n’est pas dans Partis.", "Aucun validateur : donnez à un autre membre le droit d’approuver Ressources humaines.", "Contrat à archiver encore actif : terminez-le d’abord."],
  },
  TIME_ATTENDANCE: {
    title: "Congés, présence et feuilles de temps",
    purpose: "Demander et décider les congés, déclarer le temps travaillé, noter les présences et prévoir les horaires. Chacun fait ses propres demandes dans Mon espace RH.",
    prerequisites: ["Employé actif, relié à son compte pour Mon espace RH, et validateur différent du déclarant."],
    steps: ["Ouvrez Congés, Feuilles de temps, Présences ou Horaires.", "Choisissez Demander un congé ou Déclarer du temps.", "Renseignez les dates, l’activité et le validateur, puis envoyez.", "Le validateur ouvre la demande depuis sa notification, puis approuve ou refuse avec un motif.", "Une feuille refusée se corrige et se renvoie depuis sa fiche."],
    workflow: ["Soumis → Approuvé ou Refusé.", "Un congé approuvé peut être annulé par la personne jusqu’à la veille de son premier jour, par les RH à tout moment.", "Une feuille encore en attente peut être reprise par son auteur."],
    controls: ["Le motif d’un congé est lu par la personne, son validateur et les responsables RH seulement.", "Un pointage oublié se termine avec l’heure réelle du départ et un motif, 24 heures au plus.", "Une présence mal notée se corrige sur place : l’ancienne valeur reste dans l’historique.", "Deux congés ou deux feuilles ne peuvent pas couvrir les mêmes jours."],
    troubleshooting: ["Temps refusé : ouvrez la feuille, lisez le motif, puis choisissez Corriger et renvoyer.", "Impossible de commencer un pointage : terminez d’abord celui qui est resté ouvert."],
  },
  PAYROLL_OPERATIONS: {
    title: "Paie opérationnelle",
    purpose: "Préparer une paie à partir des contrats en vigueur, la faire approuver, publier les bulletins, la comptabiliser et la payer.",
    prerequisites: ["Un contrat en vigueur pour chaque personne pendant la période, une période ouverte et un validateur différent de l’auteur."],
    steps: ["Créez la période de paie.", "Choisissez Préparer une paie : les personnes qui peuvent être payées sont déjà cochées.", "Ajoutez une prime ou une retenue avec son motif.", "Envoyez la paie à son validateur.", "Après l’approbation, comptabilisez-la, puis choisissez Payer."],
    workflow: ["Préparée → En attente de validation → Approuvée ou Refusée.", "Une paie approuvée se comptabilise, puis se paie en une ou plusieurs fois dans Finance.", "La période se clôture seule quand chaque personne sous contrat a une paie approuvée ; elle peut être clôturée ou rouverte à la main."],
    controls: ["Une paie approuvée n’est pas automatiquement payée.", "Une paie par devise peut être préparée dans la même période, mais personne n’y est payé deux fois.", "Approuver ou refuser une paie demande de confirmer son identité, aussi depuis Validations.", "Le salaire du contrat est repris en entier : une arrivée ou un départ en cours de mois est signalé, et c’est à vous d’ajouter une retenue."],
    troubleshooting: ["Une personne n’est pas proposée : elle n’a pas de contrat en vigueur, ou elle est déjà dans une paie de la période.", "La paie est encore chez son validateur : choisissez Reprendre la paie pour la corriger."],
  },
  PROJECTS_SERVICES: {
    title: "Projets, équipes, jalons et risques",
    purpose: "Planifier un projet, affecter une équipe, suivre jalons, livrables, risques et avancement jusqu’à sa clôture.",
    prerequisites: ["Client ou sponsor, responsable et collaborateurs actifs selon le projet."],
    steps: ["Créez le projet avec son responsable, ses dates et son équipe.", "Ajoutez depuis sa fiche les jalons, livrables, risques et incidents.", "Planifiez puis démarrez le projet.", "Envoyez à valider les jalons qui le demandent.", "Lisez Avant de terminer, réglez ce qui reste, puis choisissez Terminer."],
    workflow: ["Brouillon → Planifié → Actif → Terminé → Clôturé.", "Un projet actif peut être signalé à risque ou bloqué, puis repris. Un projet terminé peut être rouvert."],
    controls: ["Un jalon ou un livrable retiré reste dans l’historique et ne compte plus dans l’avancement.", "Les factures du projet s’affichent par devise, selon vos droits Finance. Ce n’est pas une marge.", "Un projet clôturé ou annulé ne se rouvre pas."],
    troubleshooting: ["Terminer est grisé : la fiche dit ce qui manque.", "Les dates sont refusées : un jalon ou un livrable tombe en dehors, déplacez-le d’abord.", "Membre absent : vérifiez que le collaborateur est actif dans Ressources humaines."],
  },
  TIME_DELIVERABLES: {
    title: "Livrables",
    purpose: "Suivre ce que chaque projet doit remettre, le faire relire et garder la trace de l’acceptation ou des corrections demandées.",
    prerequisites: ["Un projet ouvert et un chef de projet."],
    steps: ["Créez le livrable, avec son responsable et son échéance.", "Rattachez le document s’il existe.", "Envoyez-le pour revue : le chef de projet est prévenu.", "Une autre personne l’accepte, demande des corrections ou le refuse.", "Corrigez puis renvoyez la même fiche."],
    workflow: ["Brouillon → Soumis → Accepté.", "Corrections demandées ou Refusé → corrigé → Soumis."],
    controls: ["Personne ne juge un livrable qu’il a créé ou envoyé.", "Les heures approuvées viennent des feuilles de temps ; elles ne créent ni facture ni paie."],
    troubleshooting: ["Accepter n’apparaît pas : vous êtes l’auteur du livrable, ou vous l’avez envoyé.", "Vous l’avez envoyé trop tôt : choisissez Reprendre avant la décision."],
  },
  ASSETS_MAINTENANCE: {
    title: "Actifs, affectations et maintenance",
    purpose: "Enregistrer les actifs professionnels, leur emplacement, leurs affectations, retours, incidents et opérations de maintenance.",
    prerequisites: ["Catégorie d’actif et site ou emplacement configurés."],
    steps: ["Créez l’actif avec sa référence, sa catégorie, son état et son emplacement.", "Ouvrez sa fiche et choisissez « Confier » : la personne est prévenue et le voit dans Mon espace RH.", "Enregistrez le retour ; la liste « À récupérer » montre les retours dépassés.", "Déclarez un incident depuis « Ajouter », puis « Planifier la réparation ».", "Terminez la maintenance avec son coût, l’état de l’actif et le prochain entretien.", "Quand l’actif est vendu, perdu ou hors d’usage, choisissez « Sortir du parc » et son motif."],
    workflow: ["Disponible → Confié → Disponible.", "Un incident grave le met hors service ; des travaux démarrés le mettent en maintenance.", "Sorti du parc, avec un motif ; il peut être remis tant que sa cession n’est pas comptabilisée."],
    controls: ["Créer un actif ne crée pas automatiquement une immobilisation comptable.", "Une cession comptabilisée dans Immobilisations sort l’actif du parc.", "Les affectations et retours restent historisés, comme les anciennes valeurs de chaque modification."],
    troubleshooting: ["Impossible de confier un actif : il doit être disponible et le collaborateur actif.", "Actif absent de la liste : il est peut-être sorti du parc, choisissez ce statut dans les filtres."],
  },
  RELATIONSHIP_BENEFITS: {
    title: "Relations & avantages",
    purpose: "Créer et publier des avantages destinés aux personnes dont la relation DTSC avec l’entreprise est active, sans leur ouvrir le tenant ERP.",
    prerequisites: ["Disposer du module Relations & avantages dans le plan actif.", "Disposer d’au moins une relation active pour les attributions manuelles.", "Pour un effet automatique Retail, disposer de Retail POS et d’un client réellement relié au compte DTSC."],
    steps: ["Créez l’avantage en français et en anglais.", "Choisissez le ciblage automatique, manuel ou hybride.", "Définissez période, quotas, devise, montant minimum et conditions contrôlées.", "Pour une remise ou un prix fixe Retail automatique, choisissez Retail POS et aucune demande manuelle.", "Publiez l’avantage.", "Traitez les demandes non automatiques dans l’onglet Demandes."],
    workflow: ["Brouillon → Actif → Suspendu ou Archivé.", "Demande membre → Approuvée ou Refusée ; elle ne devient appliquée qu’après un effet métier vérifié.", "Retail automatique → calcul serveur → vente → usage appliqué ; annulation du ticket → usage annulé."],
    controls: ["Le serveur revérifie relation, audience, module, devise, conditions et quotas avant l’effet.", "Une relation active ne donne aucun membership implicite.", "Un module sans adaptateur d’exécution reste request-only.", "Les promotions, la fidélité et les avoirs Retail ne sont jamais dupliqués."],
    troubleshooting: ["Avantage absent : vérifiez relation ACTIVE, plan, module, audience, période, conditions et quota.", "Remise Retail absente : vérifiez client actif, devise, montant minimum, cible Retail POS et absence d’override manuel.", "Demande approuvée non appliquée : l’effet métier correspondant n’a pas encore été exécuté."],
  },
};

export function getEnterpriseGuideSource(code: string): EnterpriseGuideSource | null {
  const normalized = code.trim().toUpperCase();
  return COMMON_ENTERPRISE_USER_GUIDES[normalized] || FINANCE_USER_GUIDES[normalized] || EDUCATION_USER_GUIDES[normalized] || SECTOR_USER_GUIDES[normalized] || null;
}

export function getCanonicalEnterpriseUserGuide(code: string, locale?: string | null): CanonicalUserGuide | null {
  const source = getEnterpriseGuideSource(code);
  if (!source) return null;
  return toCanonicalEnterpriseUserGuide(code.trim().toUpperCase(), source as LegacyEnterpriseUserGuide, locale);
}
