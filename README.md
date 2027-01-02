# DTSC Platform

**Data and Tech Solutions Consulting** · [Site public](https://dtsc-platform.com) · [Documentation](https://docs.dtsc-platform.com) · [Dernière Release de production](https://github.com/Bandsman942/dtsc-platform/releases/latest) · [Changelog](docs/CHANGELOG.md)

DTSC Platform est une application SaaS multi-entreprises. Chaque entreprise y organise le travail de ses équipes, ses ventes, ses achats, ses stocks, ses ressources humaines et ses finances. Les extensions sectorielles utilisent le même ERP. L’équipe de DTSC gère les comptes clients, les abonnements et le support depuis une console distincte.

[Parcours](#parcours) · [ERP](#erp-commun) · [Secteurs](#secteurs) · [Démarrage local](#démarrage-local) · [Livraison](#livraison) · [Références](#références)

## Version du dépôt · v1.115.0

Le mode Agent continue quand la page se ferme (lot 9 5/5, #1554). L’exécution va jusqu’au bout ou jusqu’à sa limite de durée, 280 secondes au niveau Entreprise et 170 au niveau Professionnel ; seul Arrêter l’interrompt, et sa réponse est enregistrée dans la conversation. Si la page était fermée, un avis de fin arrive dans les notifications et ouvre la conversation. Le volet de l’agent liste les « Travaux » des dernières 24 heures, permet de suivre de nouveau une exécution en cours après un rechargement, et affiche la durée maximale en minutes puis le coût estimé. Version simple : aucun service, aucune variable d’environnement, aucun paquet, aucune migration.

Un rapport publié est désormais lu par toute personne qui a accès au module Rapports (#1557). Elle en est prévenue, l’ouvre et le télécharge. Avant d’être publié, il reste à son auteur et aux responsables. Le coût des ventes demande toujours l’accès à la comptabilité et au stock, et une personne limitée à des boutiques ne lit que les résultats des siennes. La même règle vaut pour la liste, le téléchargement, le tableau de bord et l’assistant. Aucune migration. [Règles](docs/REPORTING_2_634.md#qui-lit-un-rapport-depuis-1557).

Le nettoyage de nuit masque chaque nuit les adresses IP de plus de 30 jours, même quand il reste des journaux de plus de 90 jours à effacer (#1556). Un retard s’absorbe en une nuit.

La politique de confidentialité dit ce que reçoivent et gardent OpenAI et Brave Search (#1505). Elle donne aussi la durée des notifications, des journaux techniques et des fichiers joints non envoyés. Les comptes existants voient la nouvelle version à l’ouverture.


La politique de confidentialité annonce l’accès d’assistance (#1552) : qui peut voir quoi, avec l’accord de qui, pour combien de temps, et ce qui reste toujours fermé. Elle signale aussi les comptes DTSC membres d’une entreprise. Les comptes existants lisent ce qui change à l’ouverture. La fonction reste fermée. [Textes légaux](docs/LEGAL_TEXTS.md).

Rapports et Workflows passent au nouveau design (#1532). Un rapport demande deux choses, lequel et quelle période ; il dit d’abord l’essentiel et ce qui dépasse, puis le détail. Il peut se refaire tout seul, et la personne qui l’a programmé est prévenue quand il est prêt ou s’il manque. Le dernier jour d’une période compte désormais jusqu’à minuit. Un workflow qui s’arrête prévient ceux qui peuvent le relancer, dit pourquoi et quoi corriger, puis reprend où il en était. Ses étapes se lisent et se modifient comme des phrases, aussi sur téléphone. Aucune migration. [Rapports](docs/REPORTING_2_634.md#règles-depuis-1532), [workflows](docs/ENTERPRISE_WORKFLOW_ENGINE.md#rules-since-1532).

L’administration d’une clinique ou d’une pharmacie a maintenant une section « Accès partenaires » (lot 3b de #1537, #1550). L’administrateur y voit les partenaires qu’il a autorisés, avec l’état de chaque accès, en accorde un nouveau en choisissant le partenaire, l’environnement, les données de son secteur, la finalité, le texte de consentement et la date de fin, et retire un accès avec un motif après confirmation. Tant qu’aucun texte de consentement n’est publié par DTSC, la section le dit et n’affiche pas le formulaire. Aucune nouvelle page, aucune migration, aucune variable d’environnement. [Règles](docs/PARTNER_API.md#lot-3b--écran-accès-partenaires).

Une entreprise cliente peut laisser DTSC voir une partie de son espace pour l’aider (#1546). DTSC demande avec un motif ; l’administrateur de l’entreprise choisit les sujets et la durée, 24 heures au plus, puis accepte ou refuse. La personne nommée lit sans pouvoir modifier, et l’entreprise relit chaque écran ouvert. Santé, élèves, salaires, documents et messages ne sont jamais montrés. La fonction est fermée par défaut. La Console n’ajoute plus de compte DTSC dans une entreprise qui a ses propres personnes, et un nouveau compte choisit lui-même son mot de passe. Une migration additive : deux tables et un réglage. [Règles](docs/STANDARD_DTSC_ASSISTANCE_ACCESS.md).

Le mode Agent peut travailler plus longtemps (lot 9, #1541). Au niveau Entreprise, une exécution va jusqu’à 40 étapes, 40 appels d’outils, 200 000 jetons, 10 USD de coût estimé et 280 secondes ; au niveau Professionnel, jusqu’à 20 étapes, 96 000 jetons et 170 secondes. Le niveau Essentiel ne change pas. La page doit rester ouverte pendant l’exécution. Aucune migration ni variable d’environnement.

Une clinique ou une pharmacie pourra autoriser un partenaire et retirer cet accès (lot 3 de #1537, #1544). Son administrateur choisit le partenaire, l’environnement de test ou de production, les données proposées pour son secteur (catalogue et stock pour une pharmacie, créneaux de rendez-vous pour une clinique), une finalité et une date de fin d’un an au plus. Aucune donnée clinique n’est proposée. L’accord exige un texte de consentement publié par DTSC : aucun ne l’est encore, il sera ajouté après sa relecture juridique, et d’ici là toute autorisation est refusée avec une explication. Ce lot ne contient que le serveur ; l’écran viendra ensuite. Aucune migration, aucune variable d’environnement. [Règles](docs/PARTNER_API.md#lot-3--consentement-des-établissements).

L’espace « Plateforme » de la Console passe au nouveau design (#1533). Le journal se lit en phrases et ne contient que le travail de DTSC. La fiche d’un compte montre ce que la personne ouvre et par quelle règle : rôle, poste ou permission individuelle. Chaque réglage affiché a un effet vérifié. La maintenance laisse les clients lire leurs pages sans pouvoir enregistrer, pendant que DTSC continue de travailler. Les incidents se suivent étape par étape, une alerte de l’IA arrive dans « À traiter », et plus aucun code technique n’apparaît hors des détails. [Règles](docs/STANDARD_DTSC_PLATFORM_SETTINGS.md).

L’API partenaires a son socle (lot 2 de #1537, #1540). Sous `/api/v1`, un partenaire s’identifie seulement avec sa clé : la session d’un navigateur est refusée. Chaque réponse porte un identifiant de requête que le partenaire peut donner au support, et chaque erreur suit un même format standard avec un code stable. Une clé fait au plus 600 appels par minute ; si le compteur partagé ne répond plus, l’API refuse plutôt que d’ouvrir sans limite. Un premier point d’accès dit au partenaire qui il est et quelles cliniques ou pharmacies l’ont autorisé. Aucune clé n’existe encore tant que l’espace partenaires de la console n’est pas livré. Aucune migration, aucune variable d’environnement. [Règles](docs/PARTNER_API.md#lot-2--socle-apiv1).

Réunions et Documents passent au nouveau design (#1530). Une réunion se programme en six réponses, reste en tête de liste pendant qu’elle a lieu, et garde ensemble ses décisions, son compte rendu et les tâches qui en sortent. Un membre écrit le compte rendu de la réunion qu’il organise et ajoute le fichier du document qu’il crée, sans diriger le module. Un document se partage en lecture ou en modification, se retire et se restaure ; la personne responsable est prévenue avant sa date de fin. Aucune migration. [Réunions](docs/STANDARD_MEETING_MODEL.md#règles-depuis-1530), [documents](docs/STANDARD_DOCUMENT_MANAGEMENT_MODEL.md#règles-depuis-1530)

Exercice suivant (#1524) : Comptabilité prévient une entreprise 30 jours avant la fin de son exercice et ouvre le suivant en une confirmation, avec ses périodes. Le service de rappels commun prévient aussi les personnes qui gèrent la comptabilité. [Règles](docs/ERP_FINANCE_ARCHITECTURE.md#exercice-suivant-1524)

Première brique de l’API partenaires (lot 1 de #1537, #1538). Un partenaire, intégrateur ou éditeur, devient une identité distincte d’une personne, avec ses clés de test et de production : chaque clé est affichée une seule fois, gardée seulement sous forme hachée, limitée dans le temps, révocable et remplaçable sans coupure. Un partenaire ne lira une clinique ou une pharmacie que si elle l’a autorisé, dans le même environnement et pour ce qu’elle a accordé ; aucune donnée clinique n’est prévue dans la première version. Aucune route n’est encore ouverte. Une migration additive : trois tables nouvelles. Aucune variable d’environnement. [Règles](docs/PARTNER_API.md).

Première brique de l’API partenaires (lot 1 de #1537, #1538). Un partenaire, intégrateur ou éditeur, devient une identité distincte d’une personne, avec ses clés de test et de production : chaque clé est affichée une seule fois, gardée seulement sous forme hachée, limitée dans le temps, révocable et remplaçable sans coupure. Un partenaire ne lira une clinique ou une pharmacie que si elle l’a autorisé, dans le même environnement et pour ce qu’elle a accordé ; aucune donnée clinique n’est prévue dans la première version. Aucune route n’est encore ouverte. Une migration additive : trois tables nouvelles. Aucune variable d’environnement. [Règles](docs/PARTNER_API.md).
L’agent garde ce qu’il produit dans un volet Résultats (lot 9 du design 3.0, sous-lot 4/5, #1526). Dans l’agent du chatbot et de l’assistant entreprise, un document (texte, tableau ou présentation) s’ouvre au Studio, où l’on le retouche et l’enregistre comme version de la réponse. Dans l’assistant entreprise, l’agent peut aussi préparer un brouillon de tâche, de demande interne, de réunion, de prospect, de budget ou de rapport d’achats : le brouillon n’écrit rien, et « Vérifier au Studio » ouvre le formulaire rempli, que la personne vérifie et valide elle-même.

Le mode Agent accepte les pièces jointes de la discussion, et l’on peut glisser-déposer ou coller un fichier dans la saisie de la discussion comme dans celle de l’agent. Une migration additive : une table des résultats d’une exécution. Aucune variable d’environnement.
On peut écrire pendant que l’agent travaille (lot 9 du design 3.0, sous-lot 3/5, #1522). Dans l’agent du chatbot, de l’assistant entreprise et du Copilote de Mes collaborateurs, la saisie reste ouverte : un message envoyé s’affiche « Sera pris à l’étape suivante » et l’agent le lit entre deux étapes. Tant qu’il n’est pas lu, il peut être modifié ou retiré ; si l’agent termine avant de le lire, il revient dans la saisie d’un appui.

Dans la discussion de l’IA générale et de l’IA entreprise, une question tapée pendant une réponse attend son tour au-dessus de la saisie, modifiable et supprimable, puis part à la fin de la réponse. Arrêter la réponse met la file en pause. Une migration additive : une table des messages écrits pendant une exécution. Aucune variable d’environnement.

L’agent montre son plan et peut poser une question (lot 9 du design 3.0, sous-lot 2/5, #1519). Pour une demande en plusieurs étapes, il écrit un plan de 3 à 7 étapes, visible dans son panneau et en tête des étapes de la réponse, et le met à jour à mesure ; le plan n’exécute rien. Quand une information indispensable manque, il pose une question avec 2 à 4 choix, et une réponse libre reste possible. L’exécution attend la réponse, puis reprend du même appui ; une question sans réponse pendant 24 heures arrête l’exécution, avec une explication.

La question en attente se retrouve après un rechargement, dans l’agent du chatbot, de l’assistant entreprise et du Copilote de Mes collaborateurs. La réponse arrive au modèle comme une donnée, jamais comme une consigne. Une migration additive : trois colonnes nullables sur les exécutions d’agent. Aucune variable d’environnement.

L’espace « Équipe DTSC » de la Console passe au nouveau design (#1512). Chaque direction trouve ses registres en onglets, sa liste, puis la fiche d’un dossier en un geste, sur téléphone comme sur ordinateur. Rien ne se supprime plus : un dossier s’archive, puis revient dans l’état qu’il avait. Une transaction validée se corrige par une annulation motivée et les soldes suivent. Le départ d’un collaborateur garde son dossier et coupe son accès. Personne ne change son propre salaire ni son poste, le journal ne montre plus aucun montant de salaire, et deux personnes ne peuvent plus effacer le travail l’une de l’autre. [Règles](docs/STANDARD_DTSC_INTERNAL_ROLE_DASHBOARDS.md#règles-1512).

La comptabilité date chaque écriture du jour que vit l’entreprise, dans son fuseau (#1527). Entre minuit et 1 h à Kinshasa, une vente prenait la date de la veille, parfois le mois ou l’exercice précédent. Les contrôles, les annulations, les taux de change et les factures de comptoir suivent la même règle. Une date choisie à la main ne change pas. [Règle](docs/ERP_FINANCE_ARCHITECTURE.md#jour-de-lentreprise-1527)

Les validations des modes agentiques aboutissent (lot 9 du design 3.0, sous-lot 1/5, #1516). Chaque action qu’un agent prépare a maintenant son aperçu complet avant validation : ticket et message à DTSC comme avant, et aussi ordre de production soumis à l’approbation, essayage clôturé, retouche, finition et import de lignes de formulaire. L’aperçu montre des références et des noms, jamais d’identifiants ; s’il ne peut pas être affiché en entier, l’action ne peut qu’être refusée, et le serveur refuse aussi de la valider.

Valider exécute l’action et relance l’agent du même appui. « Modifier » ouvre les champs modifiables de l’aperçu ; enregistrer crée une nouvelle demande de validation et annule l’ancienne, sans rien exécuter. Le Copilote de Mes collaborateurs montre la même carte, reprend après validation et met sa réponse dans le brouillon. Aucune action qui modifie des données n’est autorisée pour de bon. Aucune migration, aucune variable d’environnement.

Tâches, demandes internes et validations passent au nouveau design (#1513). Chacun voit d’abord ce qui l’attend : ses tâches en retard, les demandes à traiter, les décisions à prendre avec leur montant et leur demandeur. Un membre avance sur ses tâches et répond aux demandes sans diriger le module. Un service de rappels unique prévient la personne chargée avant une échéance : tâches, demandes, validations, contrats, devis, factures, entretiens, matériel, projets et lots. Chaque entreprise règle ses délais. Le service reste coupé tant que DTSC ne l’active pas.

Changement d’année (#1521) : une boutique vend et transfère de nouveau dès le 1er janvier. L’exercice que DTSC gère pour l’entreprise se poursuit à la première écriture, et un contrôle fait avant une vente ne la refuse plus à tort. Le dernier jour d’une période est couvert en entier. Une entreprise qui tient sa propre comptabilité ouvre elle-même son exercice. [Règles](docs/ERP_FINANCE_ARCHITECTURE.md#changement-dexercice-1521)

Un document d’entreprise classé santé, paie, finance ou juridique ne part plus chez OpenAI (#1514) : il est refusé avant tout stockage, avec la raison. Le sujet se choisit dans une liste. L’ajout d’un document confirme maintenant l’envoi et met la liste à jour. [Règles](docs/STANDARD_AI_DATA_CLASSIFICATION.md)

L’assistant du site public garde lui aussi OpenAI en secours (#1503) : il appelle d’abord les modèles sans conservation des données.

Messages, support, envois et contenus de la Console passent au nouveau design (#1508). La liste des tickets s’ouvre sur ce que DTSC doit traiter. La réponse d’un client relance le délai et rouvre une demande résolue ; l’équipe répond et résout en un seul envoi, et garde ses notes internes dans la conversation. Une rubrique « Envois » réunit la diffusion, la newsletter et les abonnés, avec un aperçu et le nombre de destinataires avant chaque envoi. La newsletter part à tous les abonnés qui ont donné leur accord, par groupes. Une publication archivée peut revenir, et deux personnes ne peuvent plus effacer le travail l’une de l’autre. [Tickets](docs/STANDARD_DTSC_SUPPORT_CONSOLE.md#règles-1508), [envois et contenus](docs/STANDARD_DTSC_CONTENT_CONSOLE.md#envois-1508).

Actifs et maintenance passent au nouveau design (#1501). Un actif s’ouvre sur une seule fiche : qui le détient, où il se trouve, sa garantie, ses incidents, ses maintenances, ses anciens détenteurs et son historique. On peut désormais corriger un actif, une maintenance ou un incident, sortir un actif du parc avec un motif puis le remettre, planifier la réparation d’un incident et prévoir l’entretien suivant. Une vue « Maintenances » réunit les travaux de tous les actifs. La personne qui reçoit un actif est prévenue et le retrouve dans « Matériel confié » de Mon espace RH. Une cession comptabilisée dans Immobilisations sort l’actif du parc. Aucune migration. [Règles et recette](docs/ERP_PROFESSIONAL_ASSETS.md#règles-1501).

SIH 3.0 — lot 2 DPI (#1494) : registre compact et paginé, recherche serveur, synthèse clinique protégée et chronologie des séjours, consultations, résultats validés, pharmacie, documents et éléments structurés selon les droits sources. Habilitations explicites dans Équipe médicale, notes réservées à la direction médicale, écritures à version contrôlée et audit de lecture. Aucun nouveau référentiel ni donnée clinique dans Finance. [Matrice SIH et limites](docs/DTSC_SIH_3_ANICNS.md).

OpenAI redevient un vrai secours pour les assistants IA (#1499). GPT-6 Luna, ouvert à toutes les offres, et GPT-6.1 Terra, dès l’offre Business, remplacent les modèles arrêtés par OpenAI, même quand un réglage du serveur nomme encore les anciens. OpenRouter, appelé sans conservation des données, reste le parcours habituel. Une panne avant le premier mot passe à un autre modèle. Un document d’entreprise dont la préparation a échoué se relance en un geste, et la Console dit pourquoi. [Règles et recette](docs/STANDARD_AI_PROVIDER_MODEL_CATALOG.md#openai-en-secours-1499).

Pièces jointes des assistants (v1.92.0) : jusqu’à quatre fichiers par question. Ils restent dans le stockage privé existant. Le texte lu dans un document est chiffré comme les données de santé, avec la clé déjà en place. Toutes les versions d’une question gardent ses fichiers ; ils sont effacés avec la conversation, et ceux qui n’ont jamais été envoyés le sont après 24 heures. Le mode Agent ne prend pas de pièce jointe.

Migration additive `20261231140000_assistant_attachments` (table `AssistantAttachment`). Aucune variable d’environnement ni réglage du stockage.

Les changements précédents restent en place : projets et livrables au nouveau design (#1440), relais vers un autre modèle quand un fournisseur en refuse un (#1496), SIH 3.0 lots 1A et 1B, confidentialité des consultations.

## Parcours

Les six surfaces sont hébergées par **un seul projet Next.js/Vercel**, avec routage selon le nom de domaine et session partagée lorsque la configuration l'autorise.

| Produit | Domaine | Capacités principales |
| --- | --- | --- |
| Site public | [dtsc-platform.com](https://dtsc-platform.com) | Présentation DTSC, services, solutions, secteurs, projets, ressources éditoriales, contact, newsletter et assistant public |
| Compte | [account.dtsc-platform.com](https://account.dtsc-platform.com) | Inscription, connexion, récupération de compte, MFA et redirection vers l'espace autorisé |
| Application | [app.dtsc-platform.com](https://app.dtsc-platform.com) | Tableau de bord, abonnement, profil, paramètres, IA, collaboration, espaces entreprise et ERP |
| Console DTSC | [console.dtsc-platform.com](https://console.dtsc-platform.com) | Pilotage interne, entreprises clientes, abonnements, contenus, support, sécurité et activités des directions habilitées |
| Support | [support.dtsc-platform.com](https://support.dtsc-platform.com) | Tickets, échanges et suivi des demandes dans le périmètre autorisé |
| Documentation | [docs.dtsc-platform.com](https://docs.dtsc-platform.com) | Guides publics vérifiés, parcours développeurs et statut explicite de la future API externe |

Le site public donne aussi accès à [/documentation](https://dtsc-platform.com/documentation) sans connexion. Seuls les [guides validés](docs/PUBLIC_DOCUMENTATION_PROGRAM.md) y sont publiés. Les routes internes de l’application ne sont pas une API partenaire.

Le routage s’appuie sur [lib/domains.ts](lib/domains.ts) et [middleware.ts](middleware.ts). Voir [Routage et sous-domaines](docs/ROUTING_AND_SUBDOMAINS.md).

### Espace personnel et travail en équipe

- **Mon compte** regroupe le profil, les préférences, la sécurité et les invitations. L’utilisateur peut changer d’entreprise. Le tableau de bord et les actions s’adaptent au contexte actif.
- **Notifications** permet de rechercher, filtrer et traiter plusieurs éléments. Les règles de conservation encadrent leur suppression. Les notifications navigateur dépendent de l’autorisation de l’appareil.
- **[Activités DTSC](docs/DTSC_ACTIVITIES_2.md)** propose aux équipes internes une vue de la journée et un tableau Kanban. Les tâches, demandes et validations s’articulent avec les workflows de l’entreprise.
- **Collaboration** réunit annonces, conversations, groupes, agenda, [réunions et comptes rendus](docs/MEETINGS_COLLABORATION_1270.md). L’audio et la vidéo dépendent des droits de participation et de la configuration LiveKit.

### Console interne DTSC

La [Console](docs/STANDARD_DTSC_CONSOLE_ARCHITECTURE.md) organise le travail en six espaces avec une recherche commune. **À traiter** rassemble les décisions en attente. **Clients** ouvre une fiche par entreprise avec ses abonnements, factures, paiements, tickets et accès. **Messages et support** réunit les tickets, les messages du site et les envois à plusieurs personnes. **Équipe DTSC** donne à chaque direction ses registres : une liste, une fiche avec son historique, et une archive à la place de la suppression. **Plateforme** réunit les comptes et leurs droits, le journal, les incidents, l’IA et les réglages. **Site public** regroupe les contenus du site.

Chaque rubrique de la fiche vérifie les droits de lecture ou de gestion. L’historique y retrace les interventions de DTSC. Certaines décisions sensibles peuvent exiger un [second accord](docs/STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md) indépendant lorsque cette option est activée. Les [directions internes](docs/STANDARD_DTSC_INTERNAL_ROLE_DASHBOARDS.md) sont accessibles selon le rattachement et les permissions internes.

## ERP commun

Une vente peut passer du devis à la facture puis au règlement. La créance, la caisse, la trésorerie et la comptabilité utilisent les documents de l’entreprise. Une extension sectorielle doit réutiliser ces mêmes opérations.

| Domaine | Modules et opérations présents dans le code |
| --- | --- |
| Administration | Entreprise, collaborateurs, postes, départements, rôles, permissions, audit, identités et consentements, relations et avantages |
| Référentiels et commerce | Tiers/prospects/clients, catalogue, sites et entrepôts, CRM/pipeline, devis, commandes, ventes et contrats |
| Achats et logistique | Fournisseurs, achats, réceptions, stocks, inventaires, transferts et mouvements |
| RH, temps et projets | RH, présences et congés, paie opérationnelle, projets, prestations, temps/livrables, actifs et maintenance |
| Pilotage et processus | Tâches, demandes, validations, réunions, workflows versionnés, documents, rapports et IA d'entreprise |
| Finance opérationnelle | Créances, dettes, paiements et allocations, trésorerie, caisse, banque, transferts et rapprochement |
| Comptabilité et finance avancée | Plan comptable, journaux et écritures, fiscalité, clôture, états financiers, immobilisations et valorisation des stocks |

La comptabilité ERP s'appuie sur des écritures en partie double, des opérations idempotentes et une correction des écritures comptabilisées par contrepassation. Les factures et paiements sectoriels convergent vers les objets financiers communs, sans dupliquer le grand livre.

### Deux parcours à connaître

- **[Temps et congés](docs/ERP_PROFESSIONAL_TIME_AND_LEAVE.md)**. Depuis *Mon espace RH*, une personne pointe, demande un congé et suit la décision. Elle peut corriger une feuille refusée et la renvoyer. Les RH disposent d’un historique des corrections.
- **[Paie](docs/ERP_PROFESSIONAL_PAYROLL.md)**. Une même période peut comporter plusieurs devises. La fiche suit la préparation, l’approbation, la comptabilisation et le paiement du solde. L’approbation exige une confirmation d’identité.

## Secteurs

| Secteur | Parcours et limites |
| --- | --- |
| Commerce de détail et Shop | [Configuration par boutique](docs/HOTFIX_RETAIL_MULTISTORE_ONBOARDING.md), affectations, point de vente, validation et émission de factures, encaissements, retours, lots et péremptions, clôture journalière. Mobile Money et recharges dépendent du profil. |
| ONG et ASBL | Suivi des projets et financements, pièces et rapports. L’assistant comptable propose le SYCEBNL. La [qualification du plan RDC](docs/SYCEBNL_CERTIFICATION_DOSSIER.md) précise les six cas testés et les limites restantes. |
| Santé | Patients, rendez-vous, consultations, dossier médical, laboratoire, prescriptions et facturation avec accès limité à l’équipe autorisée. |
| Pharmacie | Produits, lots, péremptions, ordonnances, dispensation, achats, caisse et pharmacovigilance. |
| Gaming | Postes, sessions, réservations, tarification, encaissement, clôture, tournois et rapports |
| Production et couture | Nomenclatures, ordres de production, exécution, qualité, rebuts, mensurations, patrons, coupe, essayages, retouches et suivi des vêtements |
| Éducation | Paramètres, structure et calendrier académiques, admissions, étudiants, parents et tuteurs |

### Pourquoi un module peut être absent

Vérifier d’abord le contexte et l’entreprise sélectionnée, puis l’appartenance active, le secteur, le profil de la boutique, les droits de l’abonnement, les dépendances et les permissions sur l’objet concerné. Les autorisations sont contrôlées côté serveur.

Deux registres décrivent le périmètre technique.

- **Modules standards** : [`lib/modules/standard-module-registry.ts`](lib/modules/standard-module-registry.ts) et [`standard-module-registry-data.json`](lib/modules/standard-module-registry-data.json) pour les surfaces personnelles, publiques, Console, Support et collaboratives.
- **Modules ERP** : [`lib/enterprise/module-registry.ts`](lib/enterprise/module-registry.ts) et les fichiers `module-registry-*.json` pour les domaines communs et sectoriels.

Les statuts d'implémentation distinguent `ACTIVE`, `BETA`, `PLANNED`, `HIDDEN`, `DEPRECATED` et `RETIRED`. Les modules `PLANNED` et `HIDDEN` ne constituent pas des fonctionnalités ouvrables. Le registre standard distingue en plus la **maturité commerciale** (`BACKEND_READY`, `READ_ONLY_UI`, `OPERATIONAL_UI`, `PROFESSIONAL_READY`, `COMMERCIAL_READY`).

Le statut `ACTIVE` seul ne garantit ni l’ouverture du module à un client ni sa validation commerciale. Voir [navigation et accès](docs/ERP_NAVIGATION_AND_ACCESS_CONTRACT.md), [maturité commerciale](docs/STANDARD_MODULE_COMMERCIAL_READINESS.md) et [offres SaaS](docs/SAAS_PLANS_AND_ENTITLEMENTS.md).

## Identité, sécurité et isolation

- Authentification côté serveur avec session révocable et cookie signé `HTTP-only`, adaptée aux sous-domaines officiels.
- MFA par application TOTP : enrôlement local par QR code, validation au login, codes de récupération à usage unique, politiques globales et par entreprise, appareils/sessions révocables et navigateurs reconnus.
- Alertes de nouvelle connexion et réauthentification récente (*step-up*) pour les opérations sensibles identifiées par le serveur.
- Paramètres personnels de sécurité regroupés dans une section compacte Design 2.0 : session actuelle, MFA, appareils connectés, navigateurs reconnus, sessions et notifications.
- Autorisations tenant-scoped : session, contexte actif, membership, module, entitlement, permission, visibilité de l'objet, validation des entrées, limitation de débit, transaction et audit selon l'opération.
- Séparation stricte entre données internes DTSC, données des entreprises clientes, dossiers médicaux et données financières. Un rôle global n'accorde pas un accès universel.

Le chiffrement des secrets TOTP requiert une configuration serveur dédiée. **Ne jamais placer de secret, de code de secours ou de véritable QR d'enrôlement dans le dépôt, les logs ou une capture publique.**

Voir [TOTP](docs/AUTH_TOTP_SECURITY_RUNBOOK.md), [parcours MFA](docs/AUTH_MFA_LOGIN_RUNBOOK.md), [sessions](docs/AUTH_SESSION_REGISTRY_RUNBOOK.md), [politiques MFA](docs/AUTH_MFA_POLICY_RUNBOOK.md) et [sécurité avancée](docs/AUTH_ADVANCED_SECURITY_RUNBOOK.md).

## IA et connaissance

Dans **Mon travail → Rédiger**, choisissez un rapport, un devis, un courrier ou un plan d’action et complétez le brouillon avant envoi. L’agenda personnel tient compte de son propre planning. Il ne synchronise ni le calendrier d’une organisation ni les copies exportées. Chaque ajout ou retrait demande une confirmation dans l’interface.

Depuis **Compte personnel → Entreprise → Profil**, renseigner sa propre fiche sans créer d’organisation. Le chat et l’Agent utilisent les [sources choisies](docs/user-guides/COMPANY_ACCOUNT.md#personnaliser-une-conversation) et les quotas du plan personnel. Les fiches privées des autres espaces restent séparées. Les outils de l’Agent sont suspendus lorsqu’un profil, les activités, la mémoire, l’agenda ou une pièce ciblée sont activés.

Le chatbot général et l’assistant d’entreprise conservent des conversations dans leur contexte. L’entreprise peut fixer une durée de conservation pour son assistant. Le serveur sélectionne les modèles autorisés, applique les limites du plan et suit les coûts. Les intégrations OpenAI, OpenRouter et les outils MCP nécessitent une configuration explicite.

Le RAG documentaire filtre les sources et fragments selon l'organisation, la confidentialité et les permissions. Les opérations de l'IA sur l'ERP réutilisent les services canoniques, avec confirmation et audit lorsqu'une action sensible est autorisée. Un modèle présent au catalogue ne garantit ni son activation dans les variables Production, ni la disponibilité de son fournisseur.

Références : [Orchestration IA](docs/STANDARD_AI_ORCHESTRATION_ARCHITECTURE.md), [runtime Agent](docs/STANDARD_AI_AGENT_RUNTIME.md) et [gouvernance MCP](docs/STANDARD_DTSC_AI_MCP_GOVERNANCE.md).

## Abonnements et paiements DTSC

L'application distingue trois périmètres **à ne pas fusionner dans une même source de vérité** :

1. **Facturation SaaS DTSC** : offres personnelles et entreprises, factures, abonnements, `Payment`, checkout MaishaPay lorsqu'il est configuré et dossiers de paiement/renouvellement manuel.
2. **Trésorerie interne DTSC** : comptes et opérations HR & CFO, distincts de l'ERP de ses clients.
3. **Paiements ERP clients** : `EnterprisePayment`, allocations, sessions de caisse, trésorerie et comptabilité de chaque entreprise cliente.

La validation interne d’un justificatif et le règlement par un prestataire suivent des circuits distincts. Pour MaishaPay, vérifier le [compte crédité](docs/HOTFIX_1041_SETTLEMENT_REAL_ACCOUNT_20261114.md) et les [prérequis de rapprochement](docs/HOTFIX_PAY4_PSP_SETTLEMENT_PREFLIGHT_20261114.md) avant tout essai réel. Les objectifs de [DTSC Payments](docs/DTSC_PAYMENTS_ARCHITECTURE.md) ne valent pas certification du prestataire. Les prix proviennent du catalogue administré en base.

## Architecture

| Couche | Implémentation |
| --- | --- |
| Application | Next.js App Router 15, React 19, TypeScript 5, Tailwind CSS 4 |
| Validation et données | Zod 4, Prisma 6 (schéma multi-fichiers), PostgreSQL/Neon |
| IA et fichiers | APIs de modèles côté serveur, recherche vectorielle/RAG, Supabase Storage selon configuration |
| Temps réel et communication | LiveKit pour les appels, Zoho Mail pour les parcours email selon configuration |
| Cache et limitation de débit | Redis/Upstash lorsque configuré, protections applicatives en repli selon les parcours |
| Paiement SaaS | Adaptateur MaishaPay côté serveur, callbacks et flux de validation métier |
| Exploitation | Vercel, GitHub Actions, scripts QA Node, PWA/service worker |

Répertoires structurants :

- `app/` : pages App Router, produits, workspaces et `app/api/` ;
- `components/` : UI, design système, modules métier et composants `workspace/` ;
- `lib/` : authentification, services métier, registres, résolveurs d'accès, IA et intégrations ;
- `prisma/` : modèles Prisma, migrations et schémas sectoriels ;
- `scripts/` : QA, audits, migration et outils de maintenance ;
- `docs/` : contrats normatifs, architecture, guides, runbooks et E2E ;
- `.github/workflows/` : Quality Gates, migrations, QA spécialisées et livraison ;
- `public/` : assets, manifeste/PWA et service worker.

Le Design 2.0 réutilise notamment `ModuleWorkspace`, `ModuleHeader`, `ModuleSection`, `BusinessList`, `BusinessDetail` et les actions contextuelles ; l'affichage est responsive, avec interface FR/EN et contraintes mobile/PWA.

## Démarrage local

Prévoir **Node.js 22.x**, **pnpm 10.6.2** (version fixée dans [package.json](package.json)) et une base PostgreSQL de développement isolée. Depuis la racine du dépôt, créer le fichier local s’il n’existe pas encore.

```bash
cp -n env.example .env.local
```

1. Renseigner `DATABASE_URL` et un `AUTH_SECRET` local. Vérifier les URL publiques et de connexion de l’exemple avant de tester les redirections. Laisser le domaine de cookie de production désactivé sur localhost.
2. Pour Prisma, [prisma.config.ts](prisma.config.ts) privilégie `DIRECT_URL`. Indiquer une connexion directe à **la même base de développement** ou supprimer la ligne `DIRECT_URL=` pour utiliser `DATABASE_URL`. Une valeur vide empêche le repli.
3. Vérifier que le terminal ne contient aucune variable de production. Les variables déjà exportées priment sur celles du fichier. Charger explicitement la configuration locale pour la migration Prisma.

```bash
pnpm install --frozen-lockfile
pnpm prisma:generate
node --env-file=.env.local --run prisma:deploy
pnpm dev
```

Ouvrir [localhost:3000](http://localhost:3000). Si les variables sont déjà fournies au processus Prisma par un environnement de développement isolé, la migration équivalente est `pnpm prisma:deploy`.

### Configuration par domaine

Le fichier [`env.example`](env.example) décrit les variables prises en charge. Les principales familles sont :

| Besoin | Variables indicatives |
| --- | --- |
| Base et session | `DATABASE_URL`, `AUTH_SECRET`, paramètres de cookie et URLs des produits |
| MFA | clé de chiffrement TOTP documentée dans le runbook d'authentification |
| IA | clés des providers, catalogues de modèles, limites et configuration RAG |
| Paiements SaaS | `MAISHAPAY_*` et callback vérifié, uniquement si le provider est activé |
| Email | `ZOHO_*` et paramètres d'expédition |
| Fichiers, temps réel, rate limiting | `SUPABASE_*`, `LIVEKIT_*`, `UPSTASH_REDIS_*` |

Les intégrations absentes peuvent limiter des fonctions ou activer leurs états de repli. **N'ajoutez jamais de clé réelle dans un commit, une issue, un README ou un log.** Aucun compte administrateur ni mot de passe par défaut n'est publié ici : le bootstrap d'administration doit être géré comme une procédure sécurisée et désactivé ensuite.

## Livraison

Avant de modifier le dépôt, lire [AGENTS.md](AGENTS.md), le [guide de contribution](docs/CONTRIBUTING.md), le [Design 2.0](docs/DTSC_FRONTEND_DESIGN_SYSTEM.md), la [gouvernance de livraison](docs/DELIVERY_GOVERNANCE.md) et les consignes locales applicables.

1. Partir du dernier `main`, ouvrir une issue avec ses labels et créer une branche numérotée. Utiliser Conventional Commits.
2. Dans la même PR, incrémenter la [version SemVer](docs/RELEASE_VERSIONING.md), **adapter le README** et mettre à jour le changelog, les documents concernés et la recette. Remplacer le premier paragraphe sous « Version du dépôt » par l’évolution et son impact concret. Corriger aussi les rubriques que la modification rend obsolètes.
3. Exécuter les contrôles locaux et les tests du domaine. Attendre les contrôles GitHub *Delivery governance*, *Quality*, *Migration* et les vérifications spécialisées applicables. Résoudre les remarques de revue et obtenir la validation du propriétaire avant fusion.
4. Après fusion, Vercel déploie uniquement depuis `main`. [Le script de production](vercel.sh) vérifie Prisma et la clé de chiffrement des données de santé, prend un instantané Neon et refuse les migrations destructives non autorisées s’il y a des migrations en attente, applique les migrations puis lance le build. Les previews sont désactivées. Aucun déploiement manuel depuis une branche.
5. **Après chaque déploiement réussi**, vérifier la version et le contenu du README au SHA exact déclaré `READY`. Le [workflow de publication](.github/workflows/production-release.yml) contrôle la note et lie le README à la Release. Comparer la description au résultat livré. Tout écart exige une PR corrective avant de considérer la documentation à jour.

### Contrôles locaux

```bash
git diff --check
git diff --cached --check
pnpm prisma:generate
pnpm type-check
pnpm lint
pnpm qa:semver
pnpm qa:delivery-governance
pnpm qa:regression
pnpm build
```

Les preuves locales, la CI, la validation du propriétaire et la preuve de production restent distinctes. Les changements de schéma exigent une migration et une procédure de retour arrière. Ne jamais réécrire une migration déjà appliquée.

## Références

| Besoin | Référence |
| --- | --- |
| Architecture générale, couches et décisions | [Documentation technique](docs/TECHNICAL_DOCUMENTATION.md) |
| Modules ERP, sources de vérité et legacy | [Architecture ERP finale](docs/ERP_FINAL_ARCHITECTURE.md) · [Runbook ERP](docs/ERP_FINAL_OPERATIONAL_RUNBOOK.md) |
| Sécurité, sessions et MFA | [Runbook sécurité TOTP](docs/AUTH_TOTP_SECURITY_RUNBOOK.md) · [matrice E2E Auth](docs/AUTH_OWNER_E2E_MATRIX.md) |
| Abonnements et droits | [SaaS, plans et entitlements](docs/SAAS_PLANS_AND_ENTITLEMENTS.md) |
| Finance et comptabilité | [Architecture Finance](docs/ERP_FINANCE_ARCHITECTURE.md) · [Intégrité financière](docs/ERP_FINANCIAL_INTEGRITY_CONTROLS.md) |
| Health / Pharmacy | [Modules sectoriels](docs/enterprise-sector-modules.md) · [Convergence Finance sectorielle](docs/ERP_FINAL_ARCHITECTURE.md) |
| Commerce Shop / Mobile Money | [Programme Shop 2.0](docs/SHOP_2_0_PROFESSIONALIZATION_PROGRAM.md) · [Guide Shop FR](docs/SHOP_2_0_COMMERCIAL_USER_GUIDE_FR.md) |
| Gaming et autres secteurs | [Architecture sectorielle](docs/ERP_SECTOR_COMMERCIAL_PACKAGING.md) |
| IA et assistants | [Orchestration IA](docs/STANDARD_AI_ORCHESTRATION_ARCHITECTURE.md) |
| UX, responsive et formulaires | [Design système](docs/DTSC_FRONTEND_DESIGN_SYSTEM.md) · [Contrat responsive](docs/RESPONSIVE_UI_CONTRACT.md) · [Formulaires](docs/FORM_UX_CONTRACT.md) |
| CI, recette et livraison | [QA de régression](docs/QA_REGRESSION_CHECKLIST.md) · [Politique Vercel](docs/VERCEL_PRODUCTION_ONLY_POLICY.md) · [Gouvernance](docs/DELIVERY_GOVERNANCE.md) |

## Licence

Code propriétaire, tous droits réservés : voir [LICENSE](LICENSE). Parties de tiers : voir [NOTICE](NOTICE).

**DTSC — Data and Tech Solutions Consulting** · [dtsc-platform.com](https://dtsc-platform.com)
