## 2027-01-02 — v1.115.0 candidate — Harnais IA lot 9 5/5 : l’agent continue page fermée (#1554)

- `lib/ai/agent/runtime.ts` : la fermeture de la page ne marque plus l’exécution annulée (`CLIENT_DISCONNECTED` n’est plus écrit). La boucle continue dans la limite de durée du run ; seule une demande Arrêter persistée l’interrompt. Une écriture vers une page fermée ne fait jamais échouer le run.
- `lib/ai/agent/background.ts` : `after()` de Next.js garde la fonction en vie jusqu’à la fin de la boucle (au plus 280 s, sous les 300 s des routes). Avis de fin `AI_AGENT` seulement si la page était fermée, une fois par exécution et par état, vers la conversation.
- `GET /api/ai/agent/runs/active?view=work` (`lib/ai/agent/work-list.ts`, sans nouvelle route) : « Travaux », les exécutions des dernières 24 heures de la personne dans l’espace actif, en lecture seule. La récupération après rechargement (`/runs/active`) garde sa règle.
- Volet de l’agent : liste « Travaux » (Suivre, Ouvrir), avis « Vous pouvez fermer la page », durée maximale en minutes, coût estimé à la fin. FR/EN. `scripts/qa-ai-agent-background-lot9-5.mjs` ajouté à `qa:regression`, contrat `AI_HARNESS.agentBackground`.
- Une exécution restée « en cours » sans progrès depuis 6 minutes (coupure du serveur, redéploiement) s’affiche arrêtée dans « Travaux » et dans le suivi, sans rien réécrire en base.
- Aucun service, aucune variable d’environnement, aucun paquet, aucune migration.

## 2027-01-02 — v1.114.0 candidate — Rapports publiés ouverts aux lecteurs du module (#1557)

- Décision du propriétaire : un rapport publié est lu et téléchargé par toute personne qui a accès à Rapports. Non publié, il reste à son auteur et aux responsables. Les rapports déjà publiés suivent la même règle.
- La notification de publication va à ces mêmes lecteurs, sans titre ni montant. La fenêtre « Publier » le dit avant de confirmer.
- Restent fermés, même publiés : le coût des ventes sans accès à la comptabilité et au stock ; les résultats des autres boutiques pour une personne limitée à des boutiques (#1392).
- Une seule règle pour la liste, la fiche, l’export, le tableau de bord, l’assistant, l’analyse, les commentaires et Gaming. L’assistant et les commentaires ne vérifiaient pas l’accès demandé par le coût des ventes.
- Sur un téléphone de 320 px, un montant ne se coupe plus au milieu de sa devise.
- Aucune migration. [Règles](REPORTING_2_634.md#qui-lit-un-rapport-depuis-1557).

## 2027-01-02 — v1.113.2 candidate — Adresses IP masquées chaque nuit après 30 jours (#1556)

- Le nettoyage de 3 h 40 UTC s’arrêtait à 100 000 lignes par étape, et le masquage sautait sa nuit quand l’effacement atteignait ce plafond. Le temps disponible est désormais la seule limite, avec une part réservée au masquage.
- Durées inchangées : adresse IP raccourcie et navigateur effacé après 30 jours, ligne effacée après 90 jours.
- Aucune migration, aucune variable d’environnement.

## 2027-01-02 — v1.113.1 candidate — Politique de confidentialité : ce que reçoivent OpenAI et Brave (#1505)

- Le texte dit qu’OpenAI garde les échanges jusqu’à 30 jours dans ses journaux de sécurité et reçoit le texte entier des documents ajoutés aux sources.
- Brave Search est cité pour la recherche sur le Web. Durées ajoutées : notifications, journaux techniques, fichiers joints non envoyés.
- Nouvelle version des textes, `2027-01-03`, proposée aux comptes existants. Chaque ajout est relié au code dans `qa-legal-texts-1355`.
- Aucune migration.

## 2027-01-02 — v1.113.0 candidate — Politique de confidentialité : accès d’assistance (#1552)

- Le texte dit qu’une personne de DTSC peut lire une partie de l’espace d’une entreprise pour l’aider : accord d’un administrateur de cette entreprise, personne nommée, lecture seule, 24 heures au plus, arrêt à tout moment.
- Il cite ce qui peut être vu et ce qui reste fermé : dossiers de patients et d’élèves, ordonnances, salaires, documents, messages et conversations.
- Il signale qu’un compte DTSC peut être membre de l’espace d’une entreprise, avec la mention « Compte DTSC », et donne la durée de la liste des écrans ouverts.
- Nouvelle version des textes, `2027-01-02`, en français et en anglais, proposée aux comptes existants. Les conditions d’utilisation et la politique des cookies ne changent pas.
- `qa-legal-texts-1355` relie ces phrases au code : durée, sujets, lecture seule, personne nommée et mention affichée.
- Aucune migration. Le réglage reste fermé.

## 2027-01-01 — v1.112.0 candidate — Rapports et Workflows au nouveau design (#1532)

- Rapports : la liste d’abord, puis un formulaire de deux questions. La fiche dit l’essentiel par devise, ce qui dépasse, la répartition, le détail et la source des chiffres.
- Achats et réceptions du dernier jour : comptés jusqu’à minuit, à l’heure de l’entreprise. Ils l’étaient jusqu’à la première minute. Le rapport d’achats du Studio suit la même règle et l’annonce. Les rapports déjà préparés ne changent pas.
- Un rapport demandé reste visible sur tous les appareils pendant sa préparation. Un échec dit sa cause et garde les réponses.
- Rapports programmés : dans le même formulaire, avec notification quand ils sont prêts ou manquent. Un échec n’arrête plus les suivants. « 7 » et « 30 derniers jours » sont des jours entiers.
- La publication d’un rapport ne prévient plus que les personnes qui peuvent l’ouvrir.
- Workflows : « À corriger » en premier, avec la cause et quoi faire. Un arrêt prévient ceux qui peuvent relancer, une fois, avec le seul nom du workflow.
- Un refus métier garde sa raison et se relance après correction. Il restait « à rapprocher » sans fin.
- Éditeur par étapes, en phrases, utilisable au téléphone et au clavier ; enregistrement immédiat, vingt changements annulables. Le plan à déplacer à la souris et la configuration en JSON disparaissent ; les positions déjà enregistrées sont conservées.
- Une entreprise crée un workflow depuis un modèle ou de zéro, sans écrire de code.
- Passages nommés d’après leur fiche ; un participant ne lit que son étape.
- Le lien d’un passage vers son activité d’origine, les mots et les formulaires sont partagés avec les autres modules. Aucune migration. Règles : [rapports](REPORTING_2_634.md#règles-depuis-1532), [workflows](ENTERPRISE_WORKFLOW_ENGINE.md#rules-since-1532).

## 2027-01-02 — v1.111.0 candidate — API partenaires lot 3b : écran « Accès partenaires » (#1550)

- `components/enterprise/enterprise-partner-access-panel.tsx` : section « Accès partenaires » de l’administration entreprise, branchée sur `GET` et `POST /api/enterprise/[organizationId]/partner-access` (lot 3). Liste des autorisations avec leur état, formulaire d’accord (partenaire, environnement, portées du secteur, finalité, texte de consentement, date de fin), retrait avec confirmation et motif.
- Sans portée accordable pour le secteur, sans texte de consentement publié ou sans partenaire inscrit, la section l’explique et n’affiche pas le formulaire. Aucune clé partenaire n’est affichée.
- Section ajoutée au menu de l’administration et à l’adresse `?section=partners`, sans nouvelle page (budget ROUTES-01 inchangé). Composants partagés, `Select` partagé, français et anglais.
- `scripts/qa-partner-access-screen-1550.mjs` dans `qa:regression`. Aucune migration, aucune variable d’environnement. [Règles](PARTNER_API.md#lot-3b--écran-accès-partenaires).
## 2027-01-02 — v1.110.0 candidate — Console : accès d’assistance (#1546)

- Support et fiche d’une entreprise : « Demander un accès », avec un motif et des sujets. L’administrateur de l’entreprise retire un sujet, choisit 1, 4 ou 24 heures, puis accepte ou refuse.
- Lecture seule, pour la personne nommée, à partir d’une liste fermée : réglages et droits, ventes, achats, stock, finance. Un bandeau rappelle l’heure de fin des deux côtés.
- « Ce que cette personne peut ouvrir » dit, module par module, pourquoi un collaborateur de l’entreprise ne voit pas un écran. « Refus récents » montre ce que la plateforme a refusé depuis 30 jours.
- Compte rendu dans Administration → Accès d’assistance : chaque écran et chaque dossier ouverts. L’entreprise arrête l’accès quand elle veut.
- Santé, pharmacie, assurance, éducation et secteur non précisé ne montrent que leurs réglages. Salaires, documents, messages et conversations ne sont jamais lus.
- Fonction fermée par défaut (Plateforme → Réglages). La fermer arrête tous les accès.
- Les comptes DTSC membres d’une entreprise sont signalés à l’entreprise et sur sa fiche. La Console n’en ajoute plus à une entreprise qui a ses propres personnes.
- Création d’un compte : la personne reçoit un lien et choisit son mot de passe. Le mot de passe temporaire disparaît.
- Migration `20270102090000_assistance_access` : deux tables et un réglage, aucune ligne existante modifiée. [Règles](STANDARD_DTSC_ASSISTANCE_ACCESS.md).

## 2027-01-01 — v1.109.0 candidate — Plafonds du mode Agent relevés (#1541)

- `lib/ai/agent/policy.ts` : `SERVER_LIMITS` passe, pour `ENTERPRISE`, à 40 étapes, 40 appels d’outils, 200 000 jetons, 10 USD et 280 s ; pour `BUSINESS`, à 20 étapes, 96 000 jetons et 170 s (10 outils et 1 USD inchangés). `STARTER` ne change pas. Les plafonds de la Console ne font toujours que baisser ces valeurs.
- Routes `/api/chat/agent`, `/api/enterprise/ai/agent`, `/api/collaborators/ai/agent`, `/api/ai/agent/runs/[id]/resume` et `/answer` : `maxDuration` passe de 60 à 300 s, au-dessus du plafond le plus long et dans la limite de tous les plans Vercel.
- `scripts/qa-standard-ai-agent-budgets.mjs` fixe les nouvelles valeurs (ordre strict Essentiel < Professionnel < Entreprise gardé) et vérifie les cinq routes. Guides du mode Agent FR/EN mis à jour. Aucune migration ni variable d’environnement.

## 2027-01-01 — v1.108.0 candidate — API partenaires lot 3 : consentement des établissements (#1544)

- `lib/partner-api/consent.ts` : portées accordables par secteur (pharmacie : catalogue et stock ; clinique : créneaux de rendez-vous ; jamais `partner:read` ni une portée clinique), registre des textes de consentement publiés (vide : un texte n’y entre qu’après relecture juridique), autorisation d’un an au plus, vue de l’organisation (partenaires actifs, ses autorisations et leur état).
- `GET` et `POST /api/enterprise/[organizationId]/partner-access` (`action` `grant` ou `revoke`, un seul fichier de route pour tenir le budget ROUTES-01) : administrateur de l’organisation active (`ADMIN_DASHBOARD`, `manage`), même origine, limite `enterprise-partner-access:` en `security-critical`, Zod strict, `ApiLog` ; l’`AuditLog` est écrit par `lib/partner-api/access.ts`.
- `scripts/qa-partner-api-consent-postgres-1544.mjs` dans les Quality gates. Aucune migration, aucune variable d’environnement. [Règles](PARTNER_API.md#lot-3--consentement-des-établissements).
## 2027-01-01 — v1.107.0 candidate — Console : Plateforme au nouveau design (#1533)

- Journal : des phrases à la place des codes, en français et en anglais, avec l’auteur, la personne concernée et ce qui a changé. Le code, la requête et les données restent dans « Détails techniques ».
- Le journal, l’accueil et l’export ne contiennent que les actions nommées dans `lib/console/audit-catalog.ts`. Le travail d’une entreprise cliente reste dans son propre journal.
- Comptes : une liste et une fiche pour tous les écrans. La fiche montre les rubriques ouvertes, le niveau (gère, consulte, fermé) et l’origine du droit, avec les mêmes règles que les pages.
- Droits d’accès : trois vues, « Rôles », « Permissions individuelles » et « Second accord ». Les changements sont annoncés avant l’enregistrement. Les droits portent les noms du menu.
- Réglages : chaque réglage dit son effet et s’enregistre seul, avec un motif. Un contrôle échoue si un réglage affiché n’est lu nulle part.
- Mode maintenance : les clients lisent leurs pages, l’enregistrement est refusé avec un message clair, et un bandeau les prévient. Connexion, compte, support et paiements déjà commencés restent ouverts.
- Les limites par défaut de l’assistant ne concernent plus que l’équipe DTSC : un client suit la limite de son offre.
- L’écran « Fonctionnalités » et ses routes disparaissent : aucun code ne lisait ces interrupteurs. La table reste.
- Sécurité : incidents en liste et fiche avec leur chronologie ; règle de double authentification avec le nombre de comptes déjà protégés ; connexions en cours lisibles.
- Intelligence artificielle : mots courants à la place des noms de tables et de codes. Une alerte atteinte ces dernières 24 heures arrive dans « À traiter ».
- Délais de traitement : déplacés dans Équipe DTSC → Opérations.
- Aucun changement de base de données. [Règles](STANDARD_DTSC_PLATFORM_SETTINGS.md).

## 2027-01-01 — v1.106.0 candidate — API partenaires lot 2 : socle /api/v1 (#1540)

- `lib/partner-api/http.ts` (pur) : identifiant de requête `req_…`, erreurs `application/problem+json` (RFC 9457) avec code stable, `WWW-Authenticate`, `Retry-After`, en-têtes `RateLimit-*`, pagination par curseur opaque (`limit` 1 à 100, paramètres inconnus refusés).
- `lib/partner-api/request.ts` : `runPartnerRequest` (clé dans `Authorization: Bearer` seulement, cookie de session refusé et jamais lu, limite de 600 appels par minute et par clé, fermée si le limiteur est injoignable, portée de la clé, `ApiLog` avec requête, partenaire, préfixe, environnement et organisation, sans la clé) et `handlePartnerMe`.
- `GET /api/v1/me` ; toute autre adresse sous `/api/v1` répond `NOT_FOUND` en problem+json. Règle de limite `partner-api:` en `security-critical`.
- `scripts/qa-partner-api-v1-postgres-lot2.mjs` dans les Quality gates. Aucune migration, aucune variable d’environnement. [Règles](PARTNER_API.md#lot-2--socle-apiv1).
## 2027-01-01 — v1.105.0 candidate — Réunions et Documents au nouveau design (#1530)

- Réunions : « À venir », « À répondre » et « Passées », jour par jour, avec « En ce moment » en tête. Une réunion commencée ne disparaît plus des listes. Créer une réunion demande six réponses ; le reste est dans « Plus d’options ».
- Un membre qui organise une réunion écrit son ordre du jour et son compte rendu : le serveur le lui refusait. Le texte en cours survit à l’ouverture d’une autre fenêtre.
- « Marquer comme tenue » termine une réunion que personne n’a démarrée. Une tâche née d’une décision garde le jour saisi.
- Documents : « Tous », « À moi », « Partagés avec moi » et « À renouveler ». Le fichier d’abord, qui donne son nom au document.
- Un membre ajoute le fichier du document qu’il crée : le serveur le lui refusait.
- Partage en lecture ou en modification, avec notification sans titre, et retrait à tout moment. Le droit « Modifier » est maintenant effectif.
- La liste ne montre plus de titres qui ne s’ouvrent pas. Un document peut être lié aux seules fiches que l’on peut ouvrir. L’emplacement de stockage d’un fichier ne sort plus du serveur.
- Un fichier s’ouvre aussi sur iPhone. Un document archivé se restaure.
- Service de rappels : treizième sorte de date, les documents à renouveler.
- Formulaires et outils remplacés retirés du code. Aucune migration. Règles : [réunions](STANDARD_MEETING_MODEL.md#règles-depuis-1530), [documents](STANDARD_DOCUMENT_MANAGEMENT_MODEL.md#règles-depuis-1530).

## 2027-01-01 — v1.104.0 candidate — Exercice comptable suivant : annonce et ouverture guidée (#1524)

- Comptabilité annonce la fin de l’exercice 30 jours avant, puis signale en rouge un exercice qui manque.
- Une seule confirmation ouvre l’exercice suivant avec ses périodes, mois par mois ou en une fois. Un brouillon déjà créé est complété. L’exercice précédent reste ouvert.
- Le service de rappels commun (#1513) prévient les personnes qui gèrent la comptabilité, avant la fin puis quand l’exercice manque. Délai réglable par entreprise, 30 jours par défaut. Aucune nouvelle tâche planifiée.
- Rien ne s’affiche quand DTSC gère le calendrier : l’exercice se poursuit seul.
- Aucune migration. [Règles](ERP_FINANCE_ARCHITECTURE.md#exercice-suivant-1524)

## 2027-01-01 — v1.103.0 candidate — API partenaires lot 1 : identité partenaire et clés d’accès (#1538)

- `lib/partner-api/keys.ts` (pur) : clés `dtsc_<test|live>_<id>_<secret>` de 256 bits, SHA-256 stocké, préfixe unique en clair, comparaison en temps constant, lecture de `Authorization: Bearer`.
- `lib/partner-api/scopes.ts` (pur) : catalogue fermé de quatre portées en lecture, sans donnée clinique ; une portée s’utilise seulement si la clé et l’établissement la donnent.
- `lib/partner-api/access.ts` : authentification d’une clé, contrôle d’accès à une organisation, création et suspension d’un partenaire, émission, rotation avec délai de grâce et révocation d’une clé, consentement et retrait d’un établissement ; chaque changement audité sans la clé. Aucune route ne l’appelle encore.
- Migration `20270101180000_partner_api_identity` : `ApiPartner`, `ApiPartnerCredential`, `ApiPartnerGrant`, contraintes de format ; additive. Aucune variable d’environnement.
- Tests : `scripts/qa-partner-api-keys-1538.mjs` dans la régression, `scripts/qa-partner-api-access-postgres-1538.mjs` dans les Quality gates. [Règles](PARTNER_API.md).

## 2027-01-01 — v1.102.0 candidate — Harnais IA lot 9 4/5 : ce que l’agent produit (#1526)

- `lib/ai/agent/run-outputs.ts` : deux outils de contrôle de la boucle, `AGENT_DOCUMENT_CREATE` (titre de 120 caractères, format `TEXT`, `TABLE` ou `PRESENTATION`, Markdown de 20 000 caractères au plus) et `AGENT_ACTION_DRAFT_PREPARE` (une des six actions d’entreprise du Studio, arguments vérifiés par le même schéma `enterpriseActionInputs`). Trois documents et trois brouillons au plus par exécution. Hors du Tool Gateway : un brouillon n’écrit aucune donnée métier. Proposés seulement à côté d’outils métier et avec une conversation ; les brouillons seulement si la personne peut préparer des actions (`canUseActionDrafts`) et sans profil spécialiste.
- Boucle d’agent : un document ou un brouillon accepté est gardé (`saveAiAgentRunOutput`) avec l’étape `SYSTEM` `DOCUMENT_CREATED` ou `DRAFT_PREPARED` (sinon `OUTPUT_REFUSED`) ; la réponse finale de l’exécution, directe ou après reprise, porte ses résultats (`attachAiAgentRunOutputs`). `GET /api/ai/agent/runs/[id]` renvoie `outputs`.
- Pièces jointes en mode Agent : `attachmentIds` (quatre au plus) sur `/api/chat/agent` et `/api/enterprise/ai/agent`, liés au message de la personne comme dans la discussion (`409 ATTACHMENTS_UNAVAILABLE`) ; `lib/ai/agent/attachment-turn.ts` les donne au modèle, et une image demande un modèle de vision. La reprise relit les fichiers de la conversation. Refusées avec un profil spécialiste.
- Interface : `AgentResults` (volet Résultats, Copier, « Ouvrir au Studio », « Vérifier au Studio ») dans le panneau de l’agent ; l’événement `dtsc:agent-open-studio` ouvre le Studio de la conversation affichée, avec `initialDocument` (le document remplit l’éditeur de la dernière version, Enregistrer crée une version) ou `initialAction` (le formulaire d’action s’ouvre rempli). `fileTransferHandlers` : glisser-déposer et coller dans la saisie de la discussion et de l’agent ; bouton Joindre dans l’agent.
- Migration `20270101170000_agent_run_outputs` : table `AiAgentRunOutput`, supprimée avec son exécution ; la conservation de l’assistant entreprise l’efface avec la conversation ; supprimer une conversation personnelle efface ses résultats et les messages écrits à son agent. Contrat `AI_HARNESS.agentResults`, `scripts/qa-ai-agent-results-lot9-4.mjs` dans la régression. Aucune variable d’environnement.

## 2027-01-01 — v1.101.0 candidate — Harnais IA lot 9 3/5 : écrire pendant le travail (#1522)

- `lib/ai/agent/run-notes.ts` (pur) : un message de 2 000 caractères au plus, cinq en attente par exécution, accepté en `PENDING`, `RUNNING`, `RETRYING`, `WAITING_CONFIRMATION` et `READY_TO_RESUME` ; vue `PENDING`, `READ` ou `UNREAD` (exécution terminée avant lecture).
- Boucle d’agent : avant chaque tour du modèle, `claimAiAgentRunNotes` marque lus les messages en attente et rend leur texte en une seule instruction SQL ; ils entrent comme message de la personne, et l’étape `NOTE` `READ` est enregistrée. La reprise après validation ou réponse garde les messages déjà lus.
- `POST /api/ai/agent/runs/[id]/notes`, `PATCH` et `DELETE /api/ai/agent/runs/[id]/notes/[noteId]` : même origine, session, limite de débit, appartenance active, Zod ; seuls les messages non lus de sa propre exécution se modifient ou se retirent (`409 AGENT_NOTE_ALREADY_READ`) ; AuditLog `AI_AGENT_NOTE_ADDED`, `UPDATED`, `REMOVED` sans le texte. `GET /api/ai/agent/runs/[id]` renvoie `notes` et `acceptsNotes`.
- Interface : `AgentNotes` dans le panneau de l’agent ; dans l’agent de /chat et de l’IA entreprise, la saisie de l’objectif écrit à l’agent pendant son travail ; le Copilote a sa saisie dans le panneau. Discussion : `useQueuedQuestions` (trois questions, dans la page seulement) et la file au-dessus de `AssistantComposer`, avec Modifier, Retirer et « Envoyer maintenant » après un arrêt.
- Migration `20270101160000_agent_run_notes` : table `AiAgentRunNote`, supprimée avec son exécution ; la conservation de l’assistant entreprise l’efface avec la conversation. Contrat `AI_HARNESS.writeWhileWorking`, `scripts/qa-ai-agent-notes-lot9-3.mjs` dans la régression. Aucune variable d’environnement.

## 2027-01-01 — v1.100.0 candidate — Harnais IA lot 9 2/5 : plan visible et questions (#1519)

- `lib/ai/agent/plan-questions.ts` (pur) : deux outils de contrôle de la boucle d’agent, `AGENT_PLAN_UPDATE` (3 à 7 étapes `PENDING`, `IN_PROGRESS` ou `DONE`) et `AGENT_ASK_USER` (une question, 2 à 4 choix distincts, réponse libre jusqu’à 2 000 caractères, 24 heures pour répondre). Hors du Tool Gateway : ils ne lisent et n’écrivent aucune donnée métier, et ne sont proposés qu’à côté d’outils métier.
- `lib/ai/agent/runtime.ts` : le plan est enregistré et renvoyé au modèle ; une question met l’exécution en `WAITING_INPUT` (`QUESTION_ASKED`) et compte dans son budget. `resumeAiAgentRun` reprend une question répondue (`claimAiAgentAnswerResume`) et donne la réponse au modèle comme résultat de la question, marquée comme donnée.
- `POST /api/ai/agent/runs/[id]/answer` : même origine, session, limite de débit, appartenance active, Zod, une seule réponse par question non expirée de la personne, AuditLog `AI_AGENT_QUESTION_ANSWERED` (longueur seulement), puis reprise en flux (`X-AI-Execution: AGENT_ANSWER_V1`). `GET /api/ai/agent/runs/[id]` renvoie `plan`, `question` et `questionExpired` ; une question expirée arrête l’exécution (`QUESTION_EXPIRED`). `/runs/active` retrouve une question en attente.
- Interface : plan en liste ordonnée dans `AgentRunPanel`, `AgentQuestionCard` (choix, réponse libre, envoyer) dans l’agent de /chat et de l’IA entreprise et dans le Copilote ; étapes `AGENT_PLAN` et `AGENT_QUESTION` dans la réponse ; état « En attente de votre réponse ».
- Migration `20270101150000_agent_plan_questions` : `AiAgentRun.planJson`, `pendingQuestionJson`, `questionExpiresAt`, nullables. La conservation de l’assistant entreprise efface le plan, la question et sa réponse avec le reste du contenu. Contrat `AI_HARNESS.planQuestions`, `scripts/qa-ai-agent-plan-lot9-2.mjs` dans la régression ; `qa-ai-agent-capability-guidance` et `qa-ai-agent-approvals-lot9-1` acceptent le nouvel état d’attente sans contrôle retiré. Aucune variable d’environnement.

## 2027-01-01 — v1.99.0 candidate — Console : Équipe DTSC au nouveau design (#1512)

- Une page commune pour les sept directions : registres en onglets, recherche, filtres « Échéance passée » et « Archivés » dans l’adresse, liste paginée, fiche à côté sur ordinateur et à la place de la liste sur téléphone.
- La suppression définitive disparaît des registres internes et de leurs routes. Un dossier s’archive, puis revient dans son état d’avant. Ce qui sert encore ne s’archive pas : la raison est donnée.
- Transactions : une écriture validée ne change plus de montant. « Annuler la transaction » demande un motif et l’identité, garde l’écriture et recalcule les soldes. Une écriture de la paie ou d’un abonnement se corrige à sa source.
- Collaborateurs : « Mettre fin à la collaboration » demande un motif, coupe l’accès interne et garde le dossier, les paies et les prestations. La reprise est possible.
- Personne ne change son propre salaire, son poste ou son dossier, administrateur compris. La liste ne montre pas les salaires, et le journal ne garde que le nom des champs modifiés.
- Deux modifications simultanées ne s’effacent plus : la seconde personne garde sa saisie et choisit.
- Formulaires : l’essentiel d’abord, le reste dans « Plus de détails ». Seuls les champs changés sont envoyés. Un refus montre le champ à corriger, et le retour du téléphone demande avant de perdre une saisie.
- Paie et validations : proposées seulement au titulaire du poste. La masse salariale ne compte plus les personnes parties.
- Libellés : les 338 états et choix des formulaires ont leurs mots en français et en anglais ; 248 en manquaient.
- Migration `20270101100000_dtsc_record_archive` : une table nouvelle, aucune donnée existante modifiée. [Règles](STANDARD_DTSC_INTERNAL_ROLE_DASHBOARDS.md#règles-1512).

## 2027-01-01 — v1.98.1 candidate — Écritures datées du jour de l’entreprise (#1527)

- Entre minuit et 1 h à Kinshasa, les écritures automatiques prenaient la date de la veille : ventes, retours, mobile money, recharges, stock, factures et paiements de comptoir, annulations. Elles prennent le jour de l’entreprise, dans son fuseau.
- Le contrôle fait avant une vente, l’annulation et l’écriture donnent le même verdict sur la période.
- Le taux de change saisi pour un jour sert dès la première minute de ce jour.
- Une date choisie par une personne ne change pas. L’heure exacte reste sur l’opération.
- Les écritures déjà comptabilisées ne bougent pas.
- Aucune migration.

## 2027-01-01 — v1.98.0 candidate — Harnais IA lot 9 1/5 : validations qui aboutissent (#1516)

- `lib/ai/tools/confirmation-preview-contract.ts` (pur : `PREVIEWED_CONFIRMATION_TOOLS`, `buildConfirmationPreview`, `formImportTable`, `applyConfirmationEdits`, `editableConfirmationFields`) et `lib/ai/tools/confirmation-preview.ts` (`resolveConfirmationPreview`, lectures Prisma bornées à l’organisation active). Sept outils ont un aperçu : `SUPPORT_TICKET_CREATE`, `DTSC_CONTACT_EMAIL_SEND`, `ERP_MANUFACTURING_ORDER_SUBMIT`, `ERP_TAILORING_FITTING_COMPLETE`, `ERP_TAILORING_ALTERATION_UPDATE`, `ERP_TAILORING_FINISHING_UPDATE`, `ENTERPRISE_FORM_BATCH_IMPORT`. Les champs `subject`, `message` et `priority` des lots 7 et 8 restent dans l’aperçu.
- `GET /api/ai/tools/pending` renvoie `preview.fields`, `preview.table` et `preview.edit` ; `POST /api/ai/tools/confirm` refuse une action sans aperçu complet (`409 CONFIRMATION_PREVIEW_INCOMPLETE`) avant toute transition.
- `POST /api/ai/tools/revise` (« Modifier ») : même origine, session, limite de débit, appartenance active, Zod, champs modifiables seulement, schéma d’entrée de l’outil, autorisation de l’outil, puis `reviseAiToolConfirmation` (une transaction : ancienne confirmation `CANCELLED`, nouvelle `PENDING`, `pendingConfirmationId` du run suivi). Étape `CONFIRMATION` `REVISED`, AuditLog `AI_TOOL_CONFIRMATION_REVISED`, ApiLog. Rien n’est exécuté.
- Interface : `ApprovalDecision` (carte, Modifier, formulaire) partagé par l’agent de /chat et de l’IA entreprise, le fil des deux assistants et le Copilote. `ApprovalCard` reçoit `table`, `onEdit` et `editing`. Dans l’agent, Valider confirme puis appelle `/resume` du même appui ; le bouton « Continuer l’agent » ne reste qu’après un rechargement ou une reprise en échec.
- Copilote : la route `/api/collaborators/ai/agent` garde `metadata.copilot` (`groupId`, consigne) dans le run pour la reprise, effacé à la fin de l’exécution ou au refus (`forgetAiAgentRunCopilotInstruction`). `resumeAiAgentRun` reconstruit le tour par `lib/ai/agent/copilot-turn.ts` après une nouvelle vérification du groupe. `/api/ai/agent/runs/active?variant=chatbot` ignore les runs sans conversation.
- Contrat `AI_HARNESS.approvals`, `scripts/qa-ai-agent-approvals-lot9-1.mjs` dans la régression ; `qa-ai-harness-thread-1470` et `qa-ai-agent-capability-guidance` suivent la carte partagée et l’aperçu serveur, sans contrôle retiré. Aucune migration, aucune variable d’environnement.

## 2027-01-01 — v1.97.0 candidate — Tâches, demandes et validations au nouveau design, et rappels (#1513)

- Tâches : « Mes tâches », « Équipe » et « Projets ». En retard, aujourd’hui et bloquées en un geste. Tableau à glisser sur ordinateur. Une tâche terminée se rouvre.
- Un membre peut cocher les points de sa tâche, signaler un blocage et répondre à une demande : le serveur le lui refusait.
- Demandes : envoyées dès leur création. Sans destinataire, quelqu’un est toujours prévenu. Un brouillon n’est lu que par son auteur. Une validation en attente bloque aussi « Marquer comme traitée ».
- Validations : nature, nom, montant, demandeur et ancienneté dans la liste. Quatre familles. La version à juger est figée à l’ouverture, sans étape de plus. Budget restant et collègues absents dans la fiche. Une facture client peut y être décidée.
- Le détail d’une validation n’est plus lisible par une personne sans accès au module d’origine.
- Retirer une demande d’argent ou de stock se fait dans son écran : la retirer ici laissait la fiche en attente.
- Notifications dans la langue de chacun, avec un lien vers la fiche, sans motif ni montant.
- Service de rappels pour douze sortes de dates, réglable par entreprise dans Administration › Paramètres. Désactivé tant que la plateforme ne l’active pas. Un devis s’ouvre depuis son rappel.
- Aucune migration. [Règles](STANDARD_WORK_COORDINATION_NOTIFICATION_MODEL.md#règles-depuis-1513).

## 2027-01-01 — v1.96.3 candidate — Changement d’année : ventes et transferts acceptés (#1521)

- Le contrôle fait avant une vente refusait toute vente sans exercice déjà créé. Il suit maintenant la règle de l’écriture : l’exercice géré par DTSC se crée à la première écriture.
- Même continuité pour les transferts de trésorerie, les contre-passations, les écritures périodiques et l’annulation d’une compensation fournisseur.
- Le dernier jour d’un exercice ou d’une période est couvert jusqu’à minuit, y compris dans la clôture, la réévaluation et les états par période.
- Un exercice tenu par l’entreprise n’est jamais créé, ouvert ni remplacé à sa place.
- Aucune migration.

## 2027-01-01 — v1.96.2 candidate — Documents d’entreprise sensibles : plus d’envoi à OpenAI (#1514)

- Un document classé santé, paie, finance ou juridique est refusé avant stockage. Le contrôle se répète au dernier point avant le fournisseur, pour l’ajout, la relance et la question.
- Le sujet se choisit dans une liste, avec l’explication avant l’envoi. Les anciens modules écrits en français sont reconnus : paie, RH, comptabilité, juridique.
- Un document sensible déjà enregistré ne se relance plus. Un document restauré est « prêt » seulement s’il a un contenu préparé.
- Corrigé : après l’envoi d’un document, la confirmation s’affiche et la liste se met à jour.
- Aucune migration.

## 2026-12-31 — v1.96.1 candidate — Site public : OpenAI reste en secours pour l’assistant (#1503)

- L’assistant du site public prenait les premiers modèles de la liste, avec GPT-6 Luna en tête depuis la v1.93.1. Il appelle maintenant deux modèles OpenRouter, puis un modèle de secours.
- `listAvailableAiModels()` place les modèles de secours à la fin, pour tous ses usages. Un modèle choisi dans la Console pour le site public garde sa place.
- Aucune migration.

## 2026-12-31 — v1.96.0 candidate — Console : messages, support, envois et contenus au nouveau design (#1508)

- Tickets : la liste s’ouvre sur « À traiter », l’échéance la plus proche en premier. « Attend le client », « En retard », « À moi », « Sans responsable » et « Terminés » en un geste.
- La réponse du client relance un délai suspendu et rouvre un ticket résolu. « Auto-clôture support » a maintenant un effet : passé ce nombre de jours, un ticket résolu est clos et le client ouvre une nouvelle demande.
- Répondre, puis attendre le client, garder à traiter ou résoudre, en un seul envoi. « Prendre en charge » en un geste. DTSC peut joindre des fichiers ; dix au plus par ticket.
- Notes de l’équipe dans la conversation, jamais envoyées au client. Un collègue cité est prévenu. Notifications dans la langue de chacun, pour la personne chargée du ticket ou, à défaut, pour l’équipe.
- Nouvelle rubrique « Envois » (administrateurs) : diffusion, newsletter et abonnés. Aperçu, nombre de destinataires et essai avant l’envoi ; historique commun.
- Newsletter : plus de limite à 5 000 abonnés, et qualifier un prospect ne le retire plus de la liste. Envoi par groupes de 90, comme la diffusion, car Zoho Mail refuse un e-mail trop chargé. Chaque newsletter dit comment ne plus la recevoir.
- Publications : langue du texte, adresse proposée, « Mettre en ligne » et « Retirer du site ». L’archivage se défait. Deux modifications simultanées ne s’effacent plus. Reprendre une ancienne version ne retire plus une page du site.
- Bannières : visible, prévue, terminée ou en pause, selon ce que voient les utilisateurs. Aperçu et mots courants.
- Migration de données `20261231160000_newsletter_leavers_consent` : l’accord des personnes désabonnées est retiré. Aucun changement de structure. [Tickets](STANDARD_DTSC_SUPPORT_CONSOLE.md#règles-1508), [envois et contenus](STANDARD_DTSC_CONTENT_CONSOLE.md#envois-1508).

## 2026-12-31 — v1.95.0 candidate — Actifs et maintenance au nouveau design (#1501)

- Une liste et une fiche par actif : « À récupérer », « Maintenance en retard » et « Hors service » en un geste, filtres par catégorie et par site. Une vue « Maintenances » pour les travaux de tous les actifs.
- Modifier un actif, une maintenance ou un incident, avec les anciennes valeurs dans l’historique. Rouvrir un incident. Créer, renommer ou ne plus proposer une catégorie.
- Sortir un actif du parc avec un motif : la remise en cours prend fin, les maintenances à venir sont annulées et les incidents fermés. Il peut être remis dans le parc, sauf si sa cession est comptabilisée.
- Une cession comptabilisée dans Immobilisations sort l’actif du parc dans la même transaction.
- Terminer une maintenance enregistre le coût final, l’état de l’actif, l’incident réparé et l’entretien suivant.
- La personne nommée responsable d’une maintenance ou d’un incident peut le traiter sans diriger le module. Elle est prévenue, comme la personne qui reçoit un actif et celle qui a déclaré un incident résolu.
- Mon espace RH montre le « Matériel confié ».
- Finance : enregistrer une facture modifiée aussitôt après l’avoir ouverte n’envoie plus un fournisseur ou un client vide.
- Aucune migration. [Règles et recette](ERP_PROFESSIONAL_ASSETS.md#règles-1501).

## 2026-12-31 — v1.94.0 candidate — SIH 3.0 lot 2 : DPI longitudinal (#1494)

- Registre DPI compact FR/EN, recherche et pagination serveur, patient éligible recherché et parcours direct depuis la fiche patient, sans dupliquer le dossier principal.
- Chronologie à curseur et références canoniques des sources médicales autorisées, masquage des résultats laboratoire non validés, lecture minimale administrative ; pas de copie clinique dans ERP Finance.
- Classification du dossier appliquée dans les routes DPI, note direction médicale uniquement, droits création/modification/archivage assignables explicitement. Version attendue, verrou du dossier, protection des transitions, historique des actes et audit des lectures.
- Chiffrement étendu aux nouveaux motifs d’archivage et résumés d’événements ; reprise éventuelle des anciens contenus par le mécanisme #1455 autorisé, pas de backfill automatique. Aucun changement de schéma ni dépendance. QA dédiée et PostgreSQL isolé ; recette propriétaire requise.

## 2026-12-31 — v1.93.1 candidate — IA : OpenAI de nouveau en secours, avec GPT-6 Luna et Terra (#1499)

- GPT-6 Luna (toutes les offres) et GPT-6.1 Terra (dès Business) remplacent `gpt-5-nano`, `gpt-5-mini` et, le 14 janvier 2027, `gpt-4.1-mini`. Le successeur prend la place même si `OPENAI_MODEL_IDS` nomme encore l’ancien modèle.
- OpenAI direct répond si OpenRouter ne le peut pas, ou si la personne choisit un de ses modèles. Raison : OpenAI garde des journaux de sécurité jusqu’à 30 jours.
- Une erreur du fournisseur avant le premier mot passe à un autre modèle. Avant, la réponse s’arrêtait.
- Un crédit épuisé ou un plafond de dépense n’est plus confondu avec une limite de débit, pour les réponses comme pour les documents.
- Entreprise, Sources internes : un document en échec l’explique en clair et propose « Relancer la préparation », sans nouvel envoi. Les codes `FAILED`, `INTERNAL` et `READY` deviennent des mots.
- Console, Intelligence artificielle : rôle de secours d’OpenAI, successeur des modèles qui s’arrêtent, motifs des documents en échec.
- Tarifs de Luna, Terra et `gpt-4.1-mini` connus du catalogue. Aucune migration. [Règles et recette](STANDARD_AI_PROVIDER_MODEL_CATALOG.md#openai-en-secours-1499).

## 2026-12-31 — v1.93.0 candidate — Projets et livrables au nouveau design (#1440)

- Une liste et une fiche par projet : filtres en un geste, « Avant de terminer », jalons, livrables, risques, équipe, factures et historique. Livrables : mêmes gestes, même fiche.
- Modifier un projet, un jalon, un livrable, un risque, un incident ou un rôle dans l’équipe, avec les anciennes valeurs dans l’historique. Rouvrir un projet terminé ; retirer un jalon ou un livrable avec un motif.
- Un livrable refusé se corrige et se renvoie. Personne ne juge un livrable qu’il a créé ou envoyé. Un jalon envoyé peut être repris.
- Responsables, chef de projet, auteurs et validateurs sont prévenus ; la notification ouvre la bonne fiche et ne contient jamais le motif.
- Factures du projet par devise, selon les droits Finance. Totaux, retards et export calculés sur toute la sélection.
- Aucune migration. [Projets](ERP_PROFESSIONAL_PROJECTS.md#règles-1440), [livrables](ERP_PROFESSIONAL_DELIVERABLES.md#écran-et-recette-1440).

## 2026-12-31 — v1.92.0 candidate — Harnais IA lot 8 4/4 : pièces jointes (#1484)

- `lib/ai/assistant-attachment-contract.ts` (limites, types, signature des images, `assistantAttachmentPrompt`) et `lib/ai/assistant-attachments.ts` (`uploadAssistantAttachment`, `linkAssistantAttachments`, `loadAssistantAttachmentContext`, `listAssistantAttachmentViews`, `discardAssistantAttachment`, `sweepAssistantAttachments`).
- `POST /api/ai/attachments` (multipart, `surface` `CHAT` ou `ENTERPRISE`) et `DELETE /api/ai/attachments/[id]` : même origine, session, limite de débit, Zod, accès IA entreprise, ApiLog, AuditLog `ENTERPRISE_AI_ATTACHMENT_UPLOADED`. Documents lus par `extractKnowledgeText` ; images refusées si leurs premiers octets ne correspondent pas au type, ou si aucun modèle autorisé ne lit les images (`IMAGE_MODEL_UNAVAILABLE`).
- `POST /api/chat/v2` et `POST /api/enterprise/ai/chat` acceptent `attachmentIds` (4 au plus, nouvelle question seulement, hors mode Agent) ; les fichiers sont joints dans la transaction qui écrit la question, tous ou aucun (`409 ATTACHMENTS_UNAVAILABLE`). Ils appartiennent à la première version de la question.
- Le modèle reçoit le texte des documents de la branche affichée comme donnée (48 000 caractères au plus) et, pour un modèle qui lit les images (`requiredCapabilities.vision`), les quatre dernières images. Étape `ATTACHMENTS` en tête de la réponse.
- `AssistantAttachment.extractedText` ajouté à `HEALTH_ENCRYPTED_FIELDS` ; fichiers sous `assistant-attachments/` dans le bucket privé existant. Effacement des fichiers orphelins à la suppression d’une conversation, à l’envoi d’un fichier et pendant la rétention de l’IA entreprise.
- Interface : « Joindre un fichier » dans le menu « + », puces dans la saisie et sous la question envoyée, statut annoncé poliment. Contrat `AI_HARNESS.attachments`, `scripts/qa-ai-attachments-lot8-4.mjs` dans la régression. Migration additive `20261231140000_assistant_attachments`.
- CI : le job « Authenticated browser acceptance » passe de 30 à 40 minutes au plus ; il dure environ 26 minutes et a été coupé deux fois à sa limite sur un exécuteur plus lent, toutes ses étapes déjà réussies.

## 2026-12-31 — v1.91.1 candidate — Assistant IA : un modèle refusé laisse la place à un autre (#1496)

- Un modèle refusé par son fournisseur (403) n’arrête plus la réponse : un autre modèle permis par l’offre et les règles de données répond. L’étape « Un autre modèle a répondu » l’indique, dans le chat, l’IA entreprise et l’Agent.
- Clé invalide (401) ou crédit épuisé (402) : on passe directement à un autre fournisseur. Demande refusée pour son contenu : elle n’est envoyée à aucun autre modèle.
- Deux refus de suite mettent le modèle en pause une heure, pour toutes les entreprises.
- Le motif est gardé sous forme de code (`upstreamReason`) avec le statut HTTP. Le texte du fournisseur n’est ni enregistré ni affiché.
- Console, Modèles : « Modèles à surveiller », réponses et échecs sur sept jours. L’alerte « Échecs des appels IA » compte aussi les demandes sans réponse.
- Modèles arrêtés par OpenAI (`gpt-5-nano`, `gpt-5-mini`…) retirés à la date annoncée ; `gpt-4.1-mini` partira le 14 janvier 2027.
- Question restée sans réponse : elle peut être modifiée ou suivie d’une autre aussitôt. Sur téléphone, le bouton flottant ne couvre plus « Vérifier l’historique ».
- Correction : « crée un ticket » dans le chat passe par le même choix de modèle que le reste.
- Migration additive : deux colonnes facultatives. [Règles et recette](STANDARD_AI_OPENROUTER_INTEGRATION.md#refus-dun-modèle-1496).

## 2026-12-31 — v1.91.0 candidate — SIH 3.0 lot 1B : séjours, lits et transferts (#1492)

- Registre hospitalier et lits paginés, recherche serveur, compteurs d’occupation, états techniques, unités actives du référentiel départements ERP.
- Affectation, transfert et libération automatique à la clôture : historique immuable dans le parcours, révision de séjour, clé de requête, verrous ordonnés, contraintes uniques partielles et FK composites ; audit transactionnel.
- Fiche patient : recherche de correspondances exactes locales, sans fusion ni validation INS ; UI FR/EN, navigation contextuelle, erreurs et réessai.
- Migration additive et QA de concurrence sur PostgreSQL isolé. Recette propriétaire et CI sur SHA final requises. [Dossier de preuve](DTSC_SIH_3_ANICNS.md).
- Sécurité de la chaîne de dépendances : verrouillage de ws 7.x à 7.5.16 (dépendance transitive de webpack-bundle-analyzer 4.10.1, compatible avec ^7.3.1). Corrige [GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w) et [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525). Aucun changement du contrôle ni des exceptions.

## 2026-12-31 — v1.90.0 candidate — SIH 3.0, tranche initiale (#1489)

- Admission hospitalière locale, création idempotente, historique paginé et clôture à révision contrôlée, audit et FK tenant. UI FR/EN dans la fiche patient et filtre du registre, libellés de navigation sectoriels partagés avec la logique ONG/ASBL. INS non vérifié, pas de certification ANICNS.
- Contrat commun de validation pharmacien VALIDATED dans le flux stock et la convergence financière. Flags inchangés.
- [Matrice SIH et preuves restantes](DTSC_SIH_3_ANICNS.md). QA ciblée et intégration PostgreSQL ajoutées ; recette finale en attente.

## 2026-12-30 — v1.89.1 candidate — Confidentialité des motifs de consultation (#1487)

- Ajout de `HealthConsultation.reason` au chiffrement existant AES-256-GCM ; les deux motifs restent lisibles par les soignants habilités. Reprise idempotente par le worker existant, sans migration. Ne pas retirer la lecture chiffrée ou les clés lors d’un retour arrière.
- Les GET Consultations liste/détail masquent les deux motifs, allergies et traitements pour un lecteur non clinique, et ne chargent pas les rendez-vous auxiliaires pour ce lecteur. Activité du personnel : les motifs sont sélectionnés uniquement avec les permissions cliniques des modules concernés. Réponses privées non mises en cache.
- QA PostgreSQL #1468 renforcée : rôles, tenant voisin, révocation, conversion, écriture et reprise du motif détaillé ; données fictives uniquement. #1146/#1456/#1467 restent distincts.

## 2026-12-30 — v1.89.0 candidate — Harnais IA lot 8 3/4 : commandes « / », style dans la saisie, citations cliquables

- `lib/ai/assistant-commands.ts` (`AssistantCommand`, `assistantCommandQuery`, `filterAssistantCommands`) et `components/chat/assistant-commands.tsx` (`buildAssistantCommands`, `useAssistantMemoryTemplates`) : quatre groupes (modes, sources, style et longueur, mémoire), filtre sans accents.
- `AssistantComposer` : `commands` et `onCommandsOpen`. Le champ devient `combobox` (`aria-expanded`, `aria-controls`, `aria-activedescendant`, `aria-autocomplete="list"`) et le menu `listbox` à options groupées ; flèches, Entrée ou Tab, Échap ; une commande efface « /… » et prépare la saisie ou un réglage, jamais d’envoi. Les mêmes commandes s’ajoutent au menu « + ».
- Chatbot et IA entreprise : mode Agent, Studio de la dernière réponse, sources, style et longueur enregistrés comme réglages de la conversation, note de mémoire personnelle ou de l’entreprise et mémoire partagée insérées comme modèle.
- Réglages de la conversation : modèle, style, longueur et raisonnement dans le sélecteur commun (`AssistantSettingSelect`) ; libellés traduits (`aiHarness.style*`, `aiHarness.length*`), « Executive » devient « Synthèse pour la direction ».
- IA entreprise : chaque citation est un bouton de 44 px qui ouvre Sources sur la source citée, mise en évidence, avec la page et la section. Contrat `AI_HARNESS.commands`, `scripts/qa-ai-commands-lot8-3.mjs` dans la régression. Aucun changement de serveur ni de base.

## 2026-12-30 — v1.88.0 candidate — Harnais IA lot 8 2/4 : étapes visibles dans la réponse

- `lib/ai/assistant-steps.ts` : une étape est un enregistrement fermé (`kind`, `status`, `count` facultatif) écrit par le serveur : `TIME`, `WEB`, `NEWS`, `DOCUMENTS`, `SOURCES`, `BUSINESS_TOOLS`, `AGENT_MODEL`, `AGENT_TOOL`, `AGENT_APPROVAL`. Aucun texte du fournisseur, aucun raisonnement.
- Flux v1 : nouvel événement `{"type":"step","step":{…}}`, envoyé avant le texte (`createAuditedAiTextStream({ steps })`, `completedAssistantResponse(…, steps)`), lu strictement par `readAssistantResponse(…, onStep)` ; une étape qui porterait du texte est refusée. Le format texte n’en porte pas.
- Chatbot : l’outil public (heure, Web, actualités) et la lecture des documents personnels deviennent des étapes, enregistrées dans `Message.stepsJson`. IA entreprise : sources et outils métier, déjà enregistrés avec la réponse. Agents (Chatbot et IA entreprise, reprise comprise) : `stepsJson` reprend les étapes de l’exécution (`AiAgentStep`).
- `AssistantStepsBlock` (`assistant-thread-ui.tsx`) en tête de `AssistantMessage` : bouton « N étapes » avec `aria-expanded`, une `ToolCallRow` par étape, ouvert pendant la réponse puis replié ; « Voir le détail » vers le panneau d’agent du Chatbot. Pas d’annonce supplémentaire.
- Migration additive `20261230150000_assistant_message_steps` (`stepsJson` sur `Message` et `EnterpriseAiMessage`). Contrat `AI_HARNESS.steps`, `scripts/qa-ai-answer-steps-lot8-2.mjs` dans la régression.

## 2026-12-30 — v1.87.0 candidate — Harnais IA lot 8 1/4 : régénérer et modifier, avec versions (#1479)

- `lib/ai/message-versions.ts` : une nouvelle version pointe vers la première par `versionOfId` ; la version mise de côté et tout ce qui la suivait reçoivent `supersededAt` et `supersededBranchOfId` (la version dont c’est la branche). Afficher une autre version met de côté la version affichée et sa suite, puis rend exactement la branche de la version choisie, avec ses propres choix de versions imbriquées.
- Chatbot : `/api/chat/v2` accepte `editMessageId` (nouvelle version de la question, transaction verrouillée sur la conversation) et `regenerateMessageId` (dernière réponse affichée seulement) ; toutes les réponses passent par `createGlobalChatAnswer`. Une régénération compte dans la limite quotidienne. `GET /api/conversations/[id]` ne renvoie que la branche affichée et `version` (`index`, `total`, `previousId`, `nextId`) ; `PATCH` accepte `action: "select-version"` (refusé si la conversation est archivée).
- IA entreprise : `/api/enterprise/ai/chat` accepte les mêmes champs hors mode Agent ; `PATCH /api/enterprise/ai/messages/[id]` accepte `select-version` et répond `410 Gone` à l’ancienne action `edit` (réécriture silencieuse), après contrôle d’accès et audit. La liste des conversations renvoie la branche affichée et `version`.
- Le modèle ne reçoit que la branche affichée : routes de discussion, agents, reprise d’agent, ancienne route `/api/chat` et partage de conversation filtrent `supersededAt: null`.
- Interface commune : `AssistantVersionSwitcher` (« ‹ 2/3 › », boutons de 44 px nommés) et `AssistantInlineEdit` (édition dans le message, Entrée envoie, Échap annule) dans `assistant-conversation-ui.tsx`. « Réutiliser » (`AssistantReusePrompt`) et la fenêtre « Modifier le message » de l’IA entreprise sont retirés.
- Migration additive `20261230140000_assistant_message_versions` (3 colonnes, 3 index et une clé étrangère `ON DELETE SET NULL` par table). Contrat `AI_HARNESS.conversation`, QA #1479 dans la régression, tests #1244 adaptés à la même intention.

## 2026-12-30 — v1.86.1 candidate — Santé : une entreprise qui a des dossiers médicaux ne peut plus être supprimée (#1476)

- Migration `20261230120000_health_retention_guard` : déclencheur `BEFORE DELETE` sur `Organization`, qui refuse la suppression (`HEALTH_DATA_RETENTION`, code SQL 23001) si l’entreprise a encore des lignes dans `HealthPatient` ou `HealthDocument`. Les 56 tables santé et pharmacie liées à `Organization` en `ON DELETE CASCADE` ne peuvent donc plus être vidées par une suppression manuelle.
- L’application n’est pas modifiée : elle archive déjà les entreprises (`deletedAt`, statut `ARCHIVED`), les patients (`ARCHIVED`, `DECEASED`) et les dossiers médicaux, et ne supprime aucune entreprise.
- Purge voulue : `SET LOCAL dtsc.allow_health_purge = 'on'` dans la transaction de suppression ; le réglage ne dure que cette transaction. Les tests `qa-health-field-encryption-postgres-1455` et `-1468` l’utilisent pour leur nettoyage.
- Test : `qa-health-retention-guard-postgres-1476` (refus par Prisma et par SQL, réglage limité à sa transaction, entreprise sans données supprimée comme avant, purge voulue), ajouté aux Quality Gates.

## 2026-12-29 — v1.86.0 candidate — Harnais IA : saisie compacte du mode Agent et éditeur riche du Studio (#1474)

- Mode Agent intégré (`AiAgentRunDock inline`) : objectif dans une carte `rounded-group border-input` comme la saisie de la Discussion, champ d’une ligne qui grandit jusqu’à 160 px, lancement par un bouton rond de 44 px nommé (Entrée sur ordinateur, Maj+Entrée pour une nouvelle ligne), libellé gardé pour les lecteurs d’écran.
- Suggestions (« Vérifier mes applications », « Gérer les connexions ») en puces sur une ligne, seulement quand le champ est vide ; rappel de sécurité sur une ligne dépliable (`data-agent-safety`) à la place de l’encart ; la zone de suivi n’existe que s’il y a une exécution, une réponse, une validation ou un message, plafonnée à 45 % de la hauteur (fin du bloc fixe de 55 %). La fenêtre de l’IA entreprise garde sa disposition.
- Studio : `AssistantRichDocument` (Tiptap, déjà présent dans le dépôt) ouvert par défaut, barre de 14 actions de 44 px qui disent leur état, collage HTML nettoyé, taille maximale du document respectée. `lib/ai/assistant-rich-markdown.ts` convertit le Markdown du document dans les deux sens ; tableaux, HTML, images, code indenté et blocs `dtsc-*` restent des blocs conservés en lecture seule. Un document que l’éditeur réécrirait l’annonce avant toute modification. Source (barre Markdown et aperçu) et Blocs visuels restent disponibles.
- Contrat `AI_HARNESS.followup`, QA #1474 dans la régression (dont les allers-retours Markdown exacts), test du Studio adapté et étendu à l’éditeur riche. Aucun changement d’API, de droits ni de schéma.

## 2026-12-29 — v1.85.0 candidate — Harnais IA 3/3 : agent, résultats et graphiques du design 3.0 (#1472)

- `AgentRunPanel` (`components/chat/assistant-agent-panel.tsx`) commun à l’agent général, à l’agent de l’IA entreprise et au Copilote des collaborateurs : `StatusBadge` des neuf états du cahier, Arrêter dans l’en-tête, étapes en `ToolCallRow` repliées à la fin de l’exécution, avancement en étapes, durée et jauge `dtsc-info`, jetons au lieu de « t » et « tokens », annonce polie de chaque état.
- Une seule action par état : Reprendre, Réessayer (relance la même demande), Continuer avec une nouvelle demande (budget atteint), Voir le résultat (amène le fil à la réponse finale).
- Copilote de Mes collaborateurs : la fenêtre bloquante devient un panneau dans la page (Échap le ferme et rend le focus) ; son agent se suit sous la saisie grâce à `X-AI-Agent-Run-Id` et `/api/ai/agent/runs/[id]`, déjà présents, et Arrêter interrompt le flux et annule l’exécution. Une seule action principale par vue.
- Profil d’agent de l’IA entreprise avec le sélecteur commun ; plus d’ambre, de rose ni de petits textes dans l’agent.
- `Dialog` accepte `presentation="panel"` : panneau à droite à partir de 1024 px, feuille sur téléphone. Le Studio d’artefacts l’utilise.
- Tokens `--dtsc-chart-1` à `--dtsc-chart-6` (clair et sombre, contraste mesuré d’au moins 3 contre la surface) pour les graphiques des réponses riches ; alertes des réponses en rôles `dtsc-warning` et `dtsc-danger`.
- Contrat `AI_HARNESS.agent`, QA #1472 dans la régression, tests adaptés à la même intention. Aucun changement d’API, de droits ni de schéma.

## 2026-12-29 — v1.84.0 candidate — Harnais IA 2/3 : fil, saisie, outils et validation du design 3.0 (#1470)

- Messages : bulle `dtsc-soft` sans ombre pour vos messages (fin de la bulle marine), réponses sans bulle en `text-body` sur 45 rem, repère de 24 px en `dtsc-accent`, chaque message est un article nommé « Vous » ou par l’assistant, actions de 44 px nommées et traduites, visibles au survol et au focus.
- Saisie commune (`AssistantComposer`) : carte `dtsc-surface` au bord de champ, menu « + » (mémoire, sources, applications connectées), modèle et réglages en `ActionMenu`, contextes actifs en `ContextChip` avec retrait nommé, Envoyer de 44 px remplacé au même endroit par Arrêter, Échap arrête la réponse, hauteur jusqu’à 240 px.
- Fil en `role="log"` silencieux ; une région polie annonce « Réponse en cours » puis « Réponse terminée ».
- Validations : `ApprovalCard` dans le fil (badge « À valider », aperçu intégral, conséquence en une ligne, Valider désactivé si l’aperçu d’un ticket ou d’un message est incomplet), repli en « Validé à … » ou « Refusé », rappel dans l’en-tête. Suppression de `ai-tool-confirmation-dock.tsx` et de la carte flottante `enterprise-ai-tool-confirmation-bridge.tsx` ; l’encart ambre de l’agent utilise la même carte. Les actions préparées dans le Studio restent validées dans le Studio (le serveur les refusait déjà hors de lui).
- `ToolCallRow` pour les actions réellement exécutées et les outils métier lus ; citations de l’IA entreprise en puces numérotées.
- Renommer et Partager utilisent le sélecteur commun ; typographie des harnais à 12 px au moins et graisse 600 au plus (compteurs `aiHarnessBlackWeight` et `aiHarnessTextUnder12px` à zéro).
- Contrat `AI_HARNESS.thread`, QA #1470 dans la régression, tests adaptés à la même intention. Aucun changement d’API, de droits ni de schéma.

## 2026-12-29 — v1.83.0 candidate — Harnais IA 1/3 : coquille, rail et couleurs du design 3.0 (#1463)

- Le Chatbot et l’Assistant IA entreprise partagent une seule coquille (`AssistantShell`) : rail de 280 px, fil au centre, feuille plein écran sur téléphone avec Échap et retour du focus.
- Rail commun : « Nouvelle conversation » seule action principale, recherche, filtres en `FilterChip`, groupes sans capitales, lignes de 44 px, conversation ouverte en `dtsc-selected`.
- IA entreprise : repère de l’entreprise dans son accent, rubriques en lignes du rail, en-tête `ModuleHeader` dont Actualiser recharge l’assistant ; l’accueil maison est remplacé par l’état vide commun.
- Bascule Discussion / Agent en `ViewSwitch` ; plus de `bg-slate-900` ni de cyan dans les 14 fichiers des harnais, liens des réponses en `dtsc-blue`.
- Suppression de `components/chat/chat-workspace.tsx`, qui n’était plus importé ; règles CSS fragiles de la coquille mobile retirées.
- Contrat `AI_HARNESS` dans `scripts/lib/design-contract.mjs`, compteurs `aiHarness*` dans `config/design-drift-baseline.json`, QA #1463 dans la régression. Aucun changement d’API, de droits ni de schéma.

## 2026-12-29 — v1.82.1 candidate — Santé : chiffrement des consultations et des résultats de laboratoire (#1468)

- `HEALTH_ENCRYPTED_FIELDS` couvre désormais 31 champs cliniques de `HealthConsultation`, 7 de `HealthLabRequest` (indication, notes médicales, notes de prélèvement, résultat, interprétation, notes internes et du laboratoire) et 2 de `HealthLabRequestItem` (résultat, interprétation), avec la même extension et la même clé que #1455.
- Restent lisibles pour les filtres et les statistiques : numéros, type, priorité, statut, motif administratif (`reason`), code et certitude du diagnostic, libellé de l’examen, unité, valeurs de référence, niveau d’anomalie.
- La recherche de `GET /healthcare/consultations` ne filtre plus sur le motif chiffré, seulement sur le numéro, le nom et le numéro du patient. La recherche dans l’écran filtre toujours sur le motif des consultations chargées.
- Les valeurs en clair existantes sont chiffrées par le traitement de nuit déjà activé (`HEALTH_DATA_ENCRYPTION_BACKFILL_ENABLED`). Aucune migration, aucune nouvelle variable, aucune nouvelle route.
- Test : `qa-health-field-encryption-postgres-1468` (Postgres migré, écritures imbriquées, lecture par relation, reprise), ajouté aux Quality Gates.

## 2026-12-28 — v1.82.0 candidate — registres commerciaux Retail (#1466, tranche #1112)

- Recherche paginée : annulation des requêtes dépassées, relecture des filtres en cours après mutation, sélection Design 3.0 neutre. Lecture indisponible distincte d'un résultat vide, pagination et export désactivés jusqu'à reprise, filtre conservé.
- Tri stable par identifiant en cas d’égalité, export borné avec refus des incohérences détectables, en-têtes et filtres FR/EN, montants source conservés et information absente non convertie en zéro.
- QA ciblée `qa:retail-register-1112`. Les cinq lots et certifications matérielles restent ouverts. Aucun changement Prisma ou de déploiement.

## 2026-12-28 — v1.81.3 candidate — Gaming : feedback fiable des encaissements (#985)

- Refus de lecture et mutation selon le statut et le code HTTP, messages FR/EN, erreurs de champ adjacentes et résumé accessible, sans détails internes.
- Le formulaire reste ouvert et les saisies restent disponibles sur refus ; un nouveau retour peut être annoncé à chaque tentative.
- Une écriture confirmée ne devient pas un échec à cause du rafraîchissement : la fiche périmée est fermée et un avertissement distinct invite à consulter la liste avant de recommencer.
- Reprise des rôles de couleur et de typographie Design 3.0 pour les retours d'encaissement ; aucun changement de droits, de transaction ni de schéma.
- QA #985 dans la régression ; recette Gaming/Finance avec deux tenants requise.

## 2026-12-28 — v1.81.2 candidate — fiabilité accessible des sections (#1413)

- Les sections plein écran dont le titre est un texte localisé disposent d’un nom accessible stable en vue fermée et ouverte. Le guide Finance/Retail ne dépend plus de la correspondance d’identifiants de titre générés lors de l’hydratation.
- Les titres ReactNode riches conservent la relation au titre visible. Aucun changement de navigation, style, données ou droit serveur.
- Régression #1226 : nom accessible sur la section et le dialogue, retour clavier Escape/focus, réouverture puis retour au module exact, en FR/EN. Le test historique par rôle reste obligatoire ; preuve CI à acquérir.

## 2026-12-28 — v1.81.1 candidate — Finance : fiabilité du rapprochement après confirmation (#989)

- Le rapprochement, la libération d'une correspondance et la préparation restent confirmés si seule la relecture de la fiche échoue. Une information distincte invite à consulter la liste ; aucune répétition automatique.
- Les lectures Banque et Rapprochement conservent les codes et statuts HTTP, sans message technique du serveur ; l'erreur réseau de lecture est distinguée d'une écriture incertaine.
- Préservation du debounce, des totaux, de la pagination, de l'actualisation et de l'isolation des sources de Design 3.0 ; messages FR/EN avec locale explicite.
- QA #989 intégrée à la régression ; pas de migration, de changement d'API ni de droits.

## 2026-12-28 — v1.81.0 candidate — Offres : le nom et la description en anglais se modifient dans la Console (#1339)

- « Modifier l’offre commerciale » montre les textes français et anglais côte à côte. Un rappel s’affiche si le français change sans l’anglais.
- Tarifs, Abonnement, espace personnel, Console et assistant lisent les mêmes textes. Avant, une offre reformulée repassait en français sur la page anglaise, et Abonnement restait en français.
- Sans texte anglais, le français s’affiche et reste déclaré comme français. La carte de l’offre porte « Anglais manquant ».
- « Historique des versions » montre les dernières versions dans les deux langues, avec le prix et le motif.
- Correction : le journal d’audit garde aussi la description modifiée.
- Correction : en anglais, la Console traduit le public visé, le rôle de l’assistant et les modules de chaque offre.
- Migration additive : quatre colonnes facultatives, remplies avec les traductions déjà affichées. [Règles et recette](SAAS_PLANS_AND_ENTITLEMENTS.md#deux-langues-1339).

## 2026-12-28 — v1.80.2 candidate — Santé : chiffrement des données cliniques du patient et du dossier médical (#1455)

- Nouveau module `lib/health-field-crypto.ts` : AES-256-GCM avec un IV par valeur, enveloppe `hfe1.<clé>.<iv>.<tag>.<texte chiffré>`, modèle et champ liés au chiffré (une valeur copiée ailleurs ne se déchiffre pas), rotation par `HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS`.
- Extension du client Prisma partagé (`lib/health-field-encryption.ts`) : les champs listés sont scellés à l’écriture, y compris dans les écritures imbriquées, et ouverts à la lecture, y compris dans les relations incluses. Les services santé n’ont pas changé.
- Champs chiffrés : `HealthPatient` (allergies, antécédents, traitements chroniques, notes médicales), `HealthMedicalRecord` (8 synthèses), antécédents, allergies, traitements en cours, alertes et notes confidentielles du dossier.
- Une recherche, un tri ou un regroupement sur un champ chiffré est refusé (`HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE`) ; le contrôle d’absence de valeur reste permis. Aucun code actuel ne filtre sur ces champs.
- En production, écrire sans clé est refusé, et `vercel.sh` arrête le build si `HEALTH_DATA_ENCRYPTION_KEY` manque ou n’a pas 32 octets (`scripts/check-health-encryption-key.mjs`).
- Les valeurs en clair écrites avant restent lisibles. `?healthEncryption=1` sur `workflows/process` les scelle par lots (cron 03:50 UTC), éteint tant que `HEALTH_DATA_ENCRYPTION_BACKFILL_ENABLED` n’est pas `true` ; `dryRun=1` compte sans écrire. Aucune migration, aucune nouvelle route.
- Le tableau de maturité commerciale (composant client) importait `lib/commercial-maturity-governance.ts`, qui lit la base : ses niveaux et sa règle de transition passent dans `lib/commercial-maturity-levels.ts`, et la QA vérifie qu’aucun composant client n’atteint `lib/prisma.ts`.
- Tests : `qa-health-field-encryption-1455` (sans base, dans `qa:regression`) et `qa-health-field-encryption-postgres-1455` (Postgres migré, services réels, reprise et rotation).
- Hors périmètre, PR suivantes : consultations, suppression logique, région des données.
## 2026-12-28 — v1.80.1 candidate — Pharmacie : finitions (aide, devises, date locale) (#1460)

- **Aide des champs** : le point d’interrogation est un bouton, qui s’ouvre au toucher, au clic ou au clavier, placé hors du libellé pour que toucher le libellé place toujours le curseur dans le champ. Les ordonnances n’affichent plus d’aide générique sur chaque champ, seulement là où un texte existe ; l’aide de la substitution générique est écrite sous la case.
- **Date du jour** : la vente part du jour ouvré de l’organisation (fuseau de l’organisation), les ordonnances, la caisse, les achats, les réceptions et les inventaires de l’horloge locale. Avant, entre minuit et 1 h à Kinshasa, la veille était proposée.
- **Devises** : la vente propose les devises actives de la pharmacie, devise principale en tête ; un nouveau produit part de la devise de la pharmacie au lieu de USD.
- **Ordonnances** : « Demander une information » exige un motif.
- Le menu « Plus » et le bouton d’aide sont traduits en anglais. Le reste des libellés codés en dur reste suivi dans #399.
- Contrôle `scripts/qa-pharmacy-ux-lot3.mjs` ajouté à `qa:regression`. Aucune migration ni changement de droits.

## 2026-12-28 — v1.80.0 candidate — IA générale 2.2 (#1458)

- Mémoire volontaire et agenda autorisables par conversation, recherche ciblée sur une pièce indexée et références enrichies.
- Mon travail regroupe six trames, les priorités issues de la fiche et des activités, un agenda individuel et son export iCalendar. Les trames utilisent la génération et l’éditeur existants.
- Les créneaux suggérés restent des propositions. Aperçu valable cinq minutes, confirmation explicite, contrôle de conflit et journal d’audit sans intitulé.
- Migration additive des préférences et de l’agenda. Aucun passage vers les données d’organisation. [Guide](user-guides/COMPANY_ACCOUNT.md#mon-travail) et [recette](QA_REGRESSION_CHECKLIST.md#ia-generale-22-1458).

## 2026-12-27 — v1.79.0 candidate — Assistant professionnel personnel (#1444)

- Discussion et Agent partagent six réglages par conversation. Le profil du compte, la fiche professionnelle et les activités exigent chacun une autorisation explicite dans le compte personnel.
- Les suggestions s’adaptent aux choix. L’Agent suspend ses outils en présence de ces sources. Les notes de mémoire restent manuelles. L’ancien chat ne charge plus la fiche de l’espace actif.
- Migration additive de cinq préférences. Aucune ancienne valeur du réglage entreprise ne vaut consentement. [Guide](user-guides/COMPANY_ACCOUNT.md#personnaliser-une-conversation) et [recette](QA_REGRESSION_CHECKLIST.md#assistant-professionnel-personnel-1444).

## 2026-12-27 — v1.78.7 candidate — Stockage : un type précis pour chaque fichier envoyé (#1453)

- Nouveau module `lib/storage-content-type.ts` : extensions acceptées et types autorisés dans le bucket, en un seul endroit.
- Les envois de la base de connaissances, de l’IA d’entreprise et des documents pharmacie et santé ne partent plus en `application/octet-stream` : un type connu déclaré par le navigateur est gardé, sinon l’extension décide, sinon le fichier est refusé. La base enregistre ce type.
- Aucun fichier accepté aujourd’hui n’est refusé : le test `qa-storage-content-type-1453` le vérifie sur les listes de la base de connaissances, de la pharmacie, de la santé, des activités et des échanges.
- Étape suivante, sur accord : fixer la liste des types autorisés sur le bucket `dtsc-documents`. Aucune migration, aucune nouvelle route.

## 2026-12-27 — v1.78.6 candidate — Pharmacie : vente au comptoir plus simple et écrans plus lisibles (#1451)

- **Nouvelle vente** : les champs de taxe de chaque ligne sont repliés sous « Options fiscales », ouverts d’eux-mêmes quand une taxe est renseignée. Le produit s’affiche avec son dosage et sa forme. Un code-barres scanné, ou une recherche qui ne trouve qu’un produit, le sélectionne avec Entrée ; Entrée dans une recherche n’enregistre plus la vente par erreur.
- **Onglets** : les ventes et les ordonnances gardent 4 ou 5 onglets visibles, les autres vues sont dans le menu « Plus ». Les onglets « Nouvelle vente / dispensation » et « Nouvelle ordonnance », qui doublaient le bouton de création, sont retirés.
- **Tableaux de bord** : un groupe « À traiter » vient en tête (validations en attente, anomalies, ventes partiellement payées ; ordonnances en validation, lignes non rapprochées ou non servies, sans document), signalé tant qu’il n’est pas à zéro.
- **Statuts** : la couleur suit l’état (vert validé ou payé, orange en attente, rouge annulé ou rejeté) avec le composant `StatusBadge` du design system.
- **Montants** : montants et quantités formatés (12,50 USD au lieu de 12.5000). Le détail d’une vente montre le total, le payé, le reste, le paiement, le type, le client, l’ordonnance et la validation pharmacien.
- Nouveau module partagé `components/enterprise/pharmacy-ui.tsx`. Contrôle `scripts/qa-pharmacy-ux-lot2.mjs` ajouté à `qa:regression`. Aucune migration ni changement de droits.

## 2026-12-27 — v1.78.5 candidate — Pharmacie : recherche complète, ordonnances et ventes plus sûres

- **Produits et lots** : la recherche, les filtres, le tri et les pages passent par le serveur. Avant, seules les 100 premières lignes étaient chargées et filtrées dans le navigateur, si bien qu’un produit ou un lot au-delà restait introuvable. Le filtre de statut des lots suit le statut affiché (péremption proche, expiré, épuisé), calculé côté serveur avant la mise en pages.
- **Ordonnances** : l’onglet « Nouvelle ordonnance » ouvre un formulaire vide, comme le bouton du haut ; avant, il pouvait garder les données du patient précédent. Chaque onglet (en validation, validées, servies, rejetées, lignes, documents, historique) est filtré, cherché et paginé par la base ; les indicateurs sont des comptages. L’onglet actif est annoncé aux lecteurs d’écran et un onglet vide le dit, sans laisser croire qu’aucune ordonnance n’existe.
- **Ventes** : « Enregistrer brouillon » se bloque pendant l’envoi, donc un double clic ne crée plus deux ventes. Le panier montre le montant de chaque ligne et un total estimé avant taxes, et une ligne se retire. « Valider et sortir du stock » demande une confirmation.
- **Archivage** : archiver un produit ou une ordonnance passe par la fenêtre de confirmation commune.
- Contrôle `scripts/qa-pharmacy-ux-lot1.mjs` ajouté à `qa:regression`. Aucune migration ni changement de droits.

## 2026-12-27 — v1.78.4 candidate — Licence propriétaire DTSC (#1446)

- `LICENSE` remplace la licence Apache 2.0 du modèle Vercel par une licence propriétaire DTSC, tous droits réservés, en français et en anglais (la version française prévaut).
- `NOTICE` garde l’avis Apache 2.0 de Vercel pour les parties reprises du modèle, comme l’exige cette licence.
- `package.json` déclare `"license": "UNLICENSED"`. Aucun changement de code applicatif, aucune migration.
- Le code publié avant ce changement reste sous Apache 2.0 pour qui l’a déjà récupéré. Le texte reste à faire relire par un juriste.

## 2026-12-27 — v1.78.3 candidate — Base : instantané avant migration et conservation des journaux d’API (#1408)

- Avant chaque `prisma migrate deploy` de Production, `vercel.sh` lance `scripts/neon-pre-migration-guard.mjs`. S’il y a des migrations en attente, le script prend un instantané Neon de la branche de production, gardé 14 jours, et refuse toute migration qui supprime une table ou une colonne, change un type, vide une table ou supprime des lignes, sauf si son nom figure dans `ALLOW_DESTRUCTIVE_MIGRATIONS`. Sans `NEON_API_KEY`, `NEON_PROJECT_ID` et `NEON_BRANCH_ID`, le build s’arrête avant de migrer.
- Nouvelle tâche quotidienne de conservation (`/api/internal/workflows/process?dataRetention=1`, 3 h 40 UTC), inactive tant que `DATA_RETENTION_WORKER_ENABLED` et `DATA_RETENTION_CRON_ENABLED` ne valent pas `true`. Après 30 jours, les journaux d’API ne gardent que les trois premiers octets de l’adresse IPv4 et perdent le navigateur ; après 90 jours, ils sont supprimés. Les jetons de réinitialisation expirés ou utilisés depuis plus de 7 jours sont supprimés. Travail par lots de 5 000, borné à 45 secondes par passage.
- Migration additive `20261227030000_api_log_created_at_index` : index sur `ApiLog.createdAt`, utilisé par la tâche et par les filtres de période de la console.
- Le 25 déc. 2026, la première activation supprimerait environ 295 000 journaux de plus de 90 jours et masquerait environ 540 000 adresses IP de 30 à 90 jours. La console d’administration n’affichera plus de journaux d’API de plus de 90 jours.

## 2026-12-27 — v1.78.2 candidate — README et suivi des livraisons (#1442)

- Le [README](../README.md) décrit les parcours actuels, les limites des intégrations et la configuration locale de Prisma.
- Chaque PR adapte la note à la version du dépôt. Après chaque succès Vercel Production, le workflow contrôle le document au SHA déployé et le lie à la Release. La [revue après livraison](RELEASE_VERSIONING.md#readme-et-production) complète le contrôle automatique.
- Aucun changement métier, de données ou de configuration de production.

## 2026-12-26 — v1.78.1 candidate — Sélection de deux notifications (#1372)

- Le test attend les 30 lignes de la page avant de sélectionner deux notifications distinctes. Il vérifie chaque case cochée, le compteur et les deux changements en base.
- Le comportement de l’application et les délais de test restent inchangés.

## 2026-12-26 — v1.78.0 candidate — Console : une page par entreprise cliente (#1438)

- **Une page par entreprise**, avec son adresse : abonnement et périodes passées, paiements et factures, tickets, accès, note interne et activité de DTSC. On l’ouvre depuis la liste, un ticket, un paiement, un abonnement ou la recherche.
- Chaque bloc suit le droit de sa rubrique. Sans ce droit, le serveur ne lit pas les données. L’activité ne montre que les actes de DTSC, jamais ceux de l’entreprise dans son espace.
- Paiements : l’entreprise et son offre sont affichées, cherchées et exportées. Les totaux sont donnés par devise et par état ; leur somme est celle de l’export. Avant, l’offre d’une entreprise restait vide.
- Paiements, tickets et comptes se filtrent sur une entreprise. Le filtre est nommé et se retire.
- Correction : le nombre de membres était faux au-delà de 20 et un administrateur pouvait être déclaré absent.
- Correction : le filtre par offre retenait les entreprises qui avaient quitté cette offre.
- Correction : supprimer une entreprise remplaçait sa note interne par le motif. Le motif va au journal, la note reste.
- Correction : une fiche modifiée par quelqu’un d’autre entre-temps n’est plus écrasée.
- Un abonnement se modifie par un seul formulaire, toujours avec un motif.
- Création d’une entreprise au nouveau design : le nom suffit, le reste est repliable.
- Aucune migration. [Règles](STANDARD_DTSC_CONSOLE_ARCHITECTURE.md#page-dune-entreprise-1438), [recette](QA_REGRESSION_CHECKLIST.md#1438--console--page-dune-entreprise-et-paiements-par-devise).
## 2026-12-26 — v1.77.0 candidate — Congés, pointage, Mon espace RH et paie au nouveau design (#1431)

- Mon espace RH : chacun demande son congé, suit la réponse et peut l’annuler jusqu’à la veille du premier jour. Le pointage vient en premier.
- Un congé approuvé peut être annulé, par la personne avant qu’il commence, par les RH à tout moment. Avant, il ne pouvait plus changer.
- Correction : une feuille de temps refusée ne pouvait pas être renvoyée. Elle se corrige maintenant dans la même fiche, avec le motif du refus sous les yeux. Son auteur peut aussi la reprendre avant la décision.
- Correction : un pointage oublié bloquait la personne. Elle indique son heure de départ, ou les RH le font ; 24 heures au plus. Les RH voient enfin les pointages.
- Une présence mal notée se corrige sur place. L’ancienne valeur reste dans l’historique.
- Paie : une paie par devise dans la même période, sans jamais payer une personne deux fois. Avant, la première paie fermait la période pour les autres.
- Paie : la période se clôture seule quand chaque personne sous contrat a une paie approuvée ; elle peut être clôturée ou rouverte à la main. Une paie envoyée peut être reprise avant sa décision.
- Paie : préparée, envoyée, approuvée, comptabilisée, payée se lisent sur une seule fiche. « Payer » ouvre le paiement déjà rempli avec le reste à payer.
- Sécurité : approuver une paie depuis Validations ne demandait pas de confirmer son identité. C’est maintenant la même règle qu’en Paie ; elle vaut aussi pour les sessions de caisse et les transferts entre comptes.
- Confidentialité : le motif d’un congé était lisible par toute personne ayant accès au module. Il se limite à la personne, à son validateur et aux responsables RH.
- Correction : annuler une demande depuis Validations laissait le congé, la feuille ou la paie en attente pour toujours.
- Correction : Validations affichait un code technique à la place d’un message. 64 messages sont ajoutés, en français et en anglais.
- Notifications : le validateur, puis la personne concernée, sont prévenus. Jamais de motif de congé ni de montant dans la notification.
- Le bulletin de paie porte le nom de l’entreprise, et le motif des primes et des retenues.
- Aucune migration. [Congés et temps](ERP_PROFESSIONAL_TIME_AND_LEAVE.md#règles-1431), [paie](ERP_PROFESSIONAL_PAYROLL.md#règles-1431).

## 2026-12-26 — v1.76.0 candidate — Console : second accord et décisions depuis « À traiter » (#1434)

- **Second accord** : donner le rôle Administrateur ou une permission, changer un salaire ou un poste, suspendre un client ou arrêter son abonnement peut attendre une seconde personne. Rien ne change avant sa réponse.
- Le CEO approuve les accès, les salaires et les postes. Le COO approuve la suspension d’un client et l’arrêt d’un abonnement. Chacun remplace l’autre quand il est l’auteur ou la personne concernée, ou quand le poste est vacant.
- L’auteur et la personne concernée n’approuvent jamais, même administrateurs. Une demande expire après 14 jours et devient caduque si le dossier a changé.
- Suspendre un compte interne ou retirer un droit reste immédiat. Le CEO et le COO en sont avertis.
- **Désactivé à la livraison.** Un administrateur l’active dans Plateforme, Droits d’accès, quand le CEO et le COO sont deux personnes avec un compte actif. Le désactiver demande aussi un second accord.
- À traiter : les demandes d’accord, les paies, les prestations, les paiements manuels et les récupérations de compte s’ouvrent et se décident sur place.
- Correction : les paiements manuels à valider et les récupérations de compte manquaient dans « À traiter ».
- Correction : « Preuves de maturité en attente » comptait des preuves alors que la liste montre des modules.
- Migration additive : une table et un réglage. [Règles](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#second-accord-1434), [recette](QA_REGRESSION_CHECKLIST.md#1434--console--second-accord-et-file-de-décisions).

## 2026-12-26 — v1.75.0 candidate — Diffusions : bilan, relance et contenu effacé après l’envoi (#1428)

- Dès qu’un e-mail de diffusion est parti, l’adresse et le nom du destinataire sont effacés de la file. Le message part avec le dernier envoi. Avant, tout restait sans limite.
- Console, Paramètres globaux : « Dernières diffusions » donne la date, l’auteur, le nombre de destinataires et le résultat. Avant, un échec ne se voyait nulle part.
- « Relancer l’envoi » reprend seulement les e-mails non partis, pendant 7 jours. Ensuite leur contenu est effacé.
- Correction : `{user}` est remplacé par le nom dans l’objet de l’e-mail, comme dans le message.
- Chaque nuit, avec les notifications : anciennes diffusions vidées, et inscriptions jamais confirmées effacées un jour après la fin de leur code.
- La trace d’audit garde les nombres, jamais une adresse. Aucune migration, aucun nouveau réglage. [Règles et recette](SCALABILITY_SCALE4D_ADMIN_BROADCAST_EMAIL.md#contenu-après-lenvoi-1428).

## 2026-12-26 — v1.74.0 candidate — Console : six espaces, une recherche commune et des listes lisibles (#1426)

- Six espaces remplacent les 22 rubriques en six groupes : À traiter, Clients, Messages et support, Site public, Équipe DTSC, Plateforme. Le menu reste visible sur ordinateur et devient la barre du bas sur téléphone.
- Une recherche commune (loupe, ou Ctrl K) trouve une entreprise, un compte, un ticket, un message, une publication ou une rubrique. Chacun ne voit que ce qu’il peut ouvrir.
- Sur téléphone, la première ligne des listes se lit sans défiler. Recherche, « Filtres » et « … » tiennent sur une ligne.
- Une entreprise et un abonnement ont leur fiche. Le retour du téléphone la ferme.
- À traiter : paies, prestations, tickets, paiements et incidents dans une seule liste. Une file à zéro disparaît.
- Les espaces de poste portent un nom de métier : « RH et finances », « Achats et logistique », « Juridique »… Le poste reste indiqué, et les droits ne changent pas.
- Les anciennes adresses mènent au bon endroit, liens des notifications compris.
- Aucune migration. [Règles](STANDARD_DTSC_CONSOLE_ARCHITECTURE.md#espaces-recherche-et-rubriques-1426), [recette](QA_REGRESSION_CHECKLIST.md#1426--console--six-espaces-recherche-et-listes).

## 2026-12-26 — v1.73.0 candidate — Ressources humaines au nouveau design : contrats, départs et paie du bon mois (#1416)

- Un contrat actif se termine enfin : dernier jour, motif, et départ de la personne si elle quitte l’entreprise. Une date à venir s’inscrit sans arrêter le contrat.
- Une personne partie va dans « Partis ». Son dossier et ses contrats restent, elle peut être réintégrée, et son dossier peut alors être archivé.
- Un contrat proche de son dernier jour, ou qui l’a dépassé, est signalé. « Contrat suivant » reprend ses conditions.
- Correction : approuver un contrat à venir empêchait de payer le mois en cours. La paie prend maintenant le contrat en vigueur pendant la période, et le mois d’un départ se paie encore.
- Correction : le motif d’un refus n’était montré nulle part, et personne n’était averti. Le validateur est prévenu d’un contrat à décider, l’auteur d’un refus avec son motif.
- Correction : un lien ou une notification vers un contrat ou une personne ouvrait la page sans la fiche.
- Correction : approuver un contrat écrivait son type à la place de la relation de travail de la personne.
- Correction : après l’archivage d’un contrat, le suivant de la même personne était refusé comme doublon.
- Correction : si l’invitation échouait, un second essai créait la personne deux fois. Seule l’invitation est renvoyée.
- Correction : dans les listes de validateurs, un propriétaire, un administrateur ou un membre s’appelait « Autre catégorie ».
- Correction : « Bimensuelle » voulait dire deux fois par mois ; la fréquence s’appelle « Toutes les deux semaines ».
- Correction : préparer une paie et envoyer une feuille de temps échouaient toujours. Même défaut corrigé pour les projets avec équipe, les soldes d’ouverture, les écritures périodiques, la nouvelle version d’un budget, la production, la réception de pharmacie, la couture et la facture médicale (#1423).
- Correction : la nouvelle version d’un budget perdait le compte de financement de ses lignes (#1423).
- Un seul écran, trois vues : Collaborateurs, Contrats, Organisation. La liste vient d’abord. Aucun salaire dans une liste ni dans son export.
- Aucune migration. [Règles et recette](ERP_PROFESSIONAL_HR.md#fin-de-contrat-départ-et-retour-1416).

## 2026-12-26 — v1.72.1 candidate — Notifications : effacer à l’échéance (#1414)

- Une notification plus ancienne que la durée réglée dans la Console est effacée chaque nuit. Avant, elle était seulement masquée dans deux écrans.
- Un favori reste tant que l’étoile est gardée. Avant, il disparaissait comme les autres.
- Correction : la pastille, le tableau de bord et les alertes à l’ouverture comptaient des notifications que la liste ne montrait plus. Tous suivent maintenant la même règle.
- Les anciennes notifications d’une entreprise quittée partent, même favorites.
- Un rappel déjà envoyé ne repart pas : sa trace d’envoi reste, sans contenu.
- Console, Paramètres globaux : notifications au-delà de la durée et dernier effacement. Raccourcir la durée annonce d’abord le nombre effacé.
- Chaque passage laisse une trace d’audit, avec le nombre et la durée seulement.
- Éteint en Production jusqu’à l’accord du propriétaire (`NOTIFICATION_RETENTION_CRON_ENABLED`). Aucune migration. [Règles et recette](NOTIFICATIONS_ACTION_CENTER_2.md#conservation-et-effacement-1414).

## 2026-12-26 — v1.72.0 candidate — Console : consulter ou gérer, et une confirmation pour les actions sensibles (#1424)

- HR & CFO, SCO, COO, CEO, MPO, CTO et LA : deux permissions individuelles, « Consulter l’espace » et « Gérer l’espace ». Le titulaire du poste garde tous ses gestes.
- **À vérifier après la mise en production** : une permission « Accéder à » déjà donnée à une personne sans le poste devient une simple consultation. Pour lui rendre l’écriture, donnez-lui « Gérer l’espace ».
- Les actions sensibles demandent votre mot de passe dans une même fenêtre : droits, réglages, abonnement ou suspension d’un client, envoi à tous, suppression d’un dossier. La confirmation vaut cinq minutes et votre saisie reste en place.
- Les diffusions et les newsletters sont écrites dans le journal d’audit, avec leur auteur.
- Le dernier administrateur reste protégé quand deux retraits arrivent en même temps.
- La Console lit vos permissions une seule fois par page.
- Aucune migration. [Règles](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#consulter-et-gérer-un-espace-de-poste-1424), [recette](QA_REGRESSION_CHECKLIST.md#1424--console--consulter-gérer-confirmer).

## 2026-12-26 — v1.71.0 candidate — Nouveaux textes légaux : informer les comptes existants (#1411)

- Quand un texte légal change, chaque personne qui a déjà un compte voit à l’ouverture de DTSC ce qui change, et peut accepter. Avant, seule l’inscription recueillait un accord.
- Un compte créé par un administrateur reçoit la même demande à sa première ouverture.
- « Plus tard » laisse travailler. La fenêtre revient à la prochaine ouverture.
- Chaque accord ajoute une preuve avec la phrase affichée, la langue, la version et la date. Les anciennes preuves restent.
- Paramètres, Compte : la version acceptée, sa date et les deux textes.
- Aucune migration. [Règles et recette](LEGAL_TEXTS.md#comptes-existants-1411).

## 2026-12-26 — v1.70.1 candidate — Console : une seule règle d’accès partout (#1420)

- Un refus individuel prévaut maintenant sur les droits du rôle et du poste, dans toutes les rubriques. Il ne s’applique pas à un administrateur.
- Comptes : seul un administrateur donne, modifie ou suspend un accès administrateur. Créer un compte administrateur demande votre mot de passe et, si elle est active, la double authentification. Personne ne change son propre rôle.
- Les abonnements des entreprises se gèrent avec la permission « Administrer abonnements et facturation ». Un manager sans cette permission les consulte.
- Chaque refus explique sa raison, en français et en anglais.
- La liste des comptes charge seulement les colonnes affichées.
- Aucune migration. [Règles d’accès](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#ordre-de-décision-1420), [recette](QA_REGRESSION_CHECKLIST.md#1420--console--règle-daccès).

## 2026-12-26 — v1.70.0 candidate — IA d’entreprise : effacer à l’échéance choisie (#1361)

- La durée de conservation choisie par une entreprise est appliquée chaque nuit : une conversation est effacée quand elle n’a reçu aucun message depuis cette durée. Avant, le réglage n’avait aucun effet.
- Correction : une conversation ou un message supprimé était seulement masqué. Il est maintenant effacé définitivement sous 30 jours.
- Les copies partent aussi : consignes, avis, résultats d’outils, documents du Studio. Les opérations faites dans l’ERP et leur reçu restent.
- Paramètres : la règle en clair, les conversations concernées et le dernier effacement. Raccourcir la durée annonce d’abord le nombre de conversations effacées.
- « Infos » d’une conversation donne la date d’effacement prévue et un statut lisible.
- Chaque passage laisse une trace d’audit par entreprise, sans titre ni texte. Un changement de durée garde l’ancienne et la nouvelle valeur.
- Politique de confidentialité : durées de l’assistant d’entreprise, en français et en anglais. Nouvelle version : 26 décembre 2026.
- Retiré : une seconde durée, enregistrée avec les réglages de l’entreprise sans écran ni usage.
- Éteint en Production jusqu’à l’accord du propriétaire (`ENTERPRISE_AI_RETENTION_CRON_ENABLED`). Aucune migration. Suite : notifications (#1414). [Règles et recette](enterprise-ai-assistant.md#conservation-et-effacement-1361).

## 2026-12-26 — v1.69.1 candidate — Changement d’entreprise : le dernier choix est gardé (#1401)

- Correction : après un changement d’entreprise, un renouvellement de session en cours pouvait ramener la personne dans l’entreprise précédente. Le registre des sessions garde maintenant le dernier choix, et chaque lecture de session le suit.
- Correction : un onglet resté ouvert sur l’ancienne entreprise enregistrait dans la nouvelle sans le dire. Il demande maintenant dans laquelle continuer. « Revenir » garde le texte en cours de saisie.
- Correction : le même croisement pouvait effacer la preuve de double authentification donnée à l’instant, et déconnecter la personne.
- L’avertissement de fin de session s’affiche aussi en anglais.
- Une migration additive : quatre colonnes sur `AuthSession`. Les sessions ouvertes continuent sans reconnexion.

## 2026-12-26 — v1.69.0 candidate — Inscription : la phrase acceptée est celle qui est enregistrée (#1356)

- La case affiche la phrase exacte que DTSC enregistre, avec un lien vers les Conditions et un vers la Politique de confidentialité, dans la langue de la page. Avant, la preuve portait une autre phrase, dans la langue du navigateur.
- La preuve garde la phrase entière, sa langue, sa version et la date. Les preuves déjà enregistrées ne changent pas. Aucune migration.
- Si un texte légal change pendant une inscription, aucun compte n’est créé : la page montre la nouvelle phrase et demande un nouvel accord.
- Un champ oublié ou une case non cochée s’explique à côté du champ. Avant, un seul message disait « informations incomplètes ».
- Inscription, connexion, mot de passe oublié et nouveau mot de passe suivent le choix FR/EN. Les messages d’erreur, le code et le lien envoyés par e-mail aussi.
- Un compte créé en anglais s’ouvre en anglais.
- Étape du code : « Modifier mes informations » revient au formulaire sans tout ressaisir. [Règles et recette](LEGAL_TEXTS.md#accord-donné-à-linscription-1356).

## 2026-12-25 — v1.68.0 candidate — Comptabilité & conformité au nouveau design, accès aux finances choisi par le propriétaire (#1392)

- Trésorerie et Banque : un collaborateur affecté à des boutiques ne voit et ne déplace que l’argent de ses boutiques. Le propriétaire et les administrateurs de l’entreprise gardent tous les droits sur toutes les boutiques.
- Administration entreprise : le propriétaire choisit les collaborateurs qui voient toutes les finances, y compris les comptes centraux. Chaque choix est tracé.
- Comptabilité, Clôture, États financiers, Immobilisations et Valorisation du stock montrent toute l’entreprise : ils ne s’ouvrent qu’aux personnes qui voient tous les comptes.
- Un refus est annoncé une fois à l’auteur, avec son motif : écriture, paiement, transfert, financement, clôture, rapprochement, facture, avoir, modèle périodique, règle de taxe.
- Une écriture en brouillon ou refusée se corrige par son auteur et s’annule. Un paiement, une clôture et un modèle périodique se refusent. Une cession en brouillon s’annule.
- Comptabilité : À faire, Écritures, Grand livre, Balance, Anomalies et Réglages. Taxes, Clôture, États, Immobilisations, Valorisation, comptabilité périodique, opérations de clôture et cessions s’ouvrent sur leur liste.
- Correction : un taux de taxe saisi 16 était refusé ou mal compris ; il se saisit en pourcentage.
- Correction : l’aperçu d’un transfert montrait le solde d’un compte que la personne ne voit pas.
- Correction : la quantité d’une entrée sans coût était arrondie à trois décimales.
- Correction : 51 opérations comptables portaient le nom « Autre catégorie », et 62 refus un message général. Chacun a sa phrase, en français et en anglais.
- Une migration additive : la table des accès aux finances, vide à la livraison.

## 2026-12-25 — v1.67.0 candidate — Messages du site : lire, répondre, suivre (#1393)

- Administration DTSC → Clients, revenus et service → « Messages du site ». La liste s’ouvre sur les messages à traiter. Avant, la Console ne montrait que leur nombre.
- Répondre depuis la fiche : appel, WhatsApp ou e-mail, avec les premiers mots déjà écrits.
- Marquer traité, avec la suite donnée. L’historique garde qui, quand et quoi.
- Correction : si l’e-mail d’un message ne partait pas, personne ne le savait. L’envoi essaie maintenant deux chemins, garde son résultat, prévient les administrateurs dans l’application et peut être relancé.
- Correction : le site renvoyait au navigateur du visiteur le motif technique d’un envoi raté, pour un message comme pour une inscription à la newsletter.
- Le visiteur n’attend plus la fin de l’envoi pour lire « C’est noté ».
- Accueil de la Console : « Messages du site à traiter » dans les décisions en attente, et l’état des e-mails mesuré sur les envois réels du site.
- Réservé aux administrateurs, comme les prospects de la newsletter. Migration additive, aucune nouvelle route. [Règles et recette](STANDARD_DTSC_CONTENT_CONSOLE.md#messages-du-site-1393).

## 2026-12-25 — v1.66.5 candidate — Base : index, unicités et clés étrangères manquants

- Une migration crée les 67 contraintes d’unicité, 171 index et 69 clés étrangères que le schéma Prisma déclarait mais qu’aucune migration n’avait créés (CRM, ventes, RH, paie, stock, projets, immobilisations). Deux devis, bulletins ou matricules ne peuvent plus porter la même référence dans une entreprise, et une ligne ne peut plus pointer vers un employé, un article ou un entrepôt d’une autre entreprise.
- La migration est idempotente. Les 5 clés étrangères que les migrations créaient déjà sous un autre comportement restent dans la dette. Les données de production ont été contrôlées le 25 déc. 2026 : aucun doublon, aucune ligne orpheline.
- `prisma/migration-drift-baseline.sql` perd les 307 écarts corrigés (1 283 → 976 lignes de dette).
- Le schéma Prisma déclare maintenant ce que la base contient déjà : les tables `McpUserOAuthConnection` et `McpUserOAuthState` (lues en SQL brut par `lib/ai/mcp/oauth-store.ts`), 160 clés étrangères comme relations nommées, 5 index et 2 unicités. Les 5 clés étrangères redéfinies prennent `onUpdate: NoAction`, comme en base. Aucune migration pour cette partie : la base ne change pas.
- La dette passe de 976 à 797 lignes. Restent les renommages d’index, les valeurs par défaut et les 2 index vectoriels `ivfflat`, que Prisma ne sait pas décrire.
- `lib/enterprise/identity-links/service.ts` type la mise à jour des liens d’identité avec `EnterpriseIdentityLinkUncheckedUpdateManyInput`, car `userId` et `reviewedByUserId` sont désormais des relations. Pas d’autre changement de code applicatif, aucune nouvelle route.

## 2026-12-25 — v1.66.4 candidate — Correctif : clics et actualisations sans effet depuis Next.js 15.5 (#1402)

- Depuis la version 1.66.1, choisir un filtre pouvait rester sans effet ou ramener en haut de la page, et un écran pouvait garder l’ancienne donnée après un enregistrement. Corrigé partout.
- Les écrans de chargement par route sont retirés : ils déclenchaient le défaut. La barre de navigation de l’application annonce toujours l’ouverture d’une page.
- Next.js reste en 15.5.31, avec ses corrections de sécurité. Aucune migration, aucune nouvelle route.

## 2026-12-25 — v1.66.3 candidate — Sécurité lot C : sessions, migrations, erreurs serveur et fichiers (#1403)

- Une page lit la session en base une seule fois par affichage, même quand plusieurs composants la demandent. Les contrôles de révocation, de compte suspendu et de MFA ne changent pas, et les lectures indépendantes partent en même temps.
- La CI compare désormais la base créée par les migrations au schéma Prisma. L’écart qui existe aujourd’hui (index, clés étrangères et valeurs par défaut absents des migrations) est figé dans `prisma/migration-drift-baseline.sql` comme dette à réduire ; tout nouvel écart bloque la PR.
- Chaque erreur serveur non rattrapée laisse une ligne JSON dans les journaux Vercel : route type, méthode, nom et message de l’erreur nettoyé des e-mails, jetons, adresses, identifiants et longs numéros.
- Fichiers d’opérations : un fichier sans type déclaré n’est plus accepté quelle que soit son extension ; l’extension doit faire partie de la liste et correspondre au type. Les fichiers autres que PDF et images se téléchargent au lieu de s’ouvrir, et un chemin contenant `..` est refusé.
- Aucune migration, aucune nouvelle route.

## 2026-12-25 — v1.66.2 candidate — Sécurité lot B : dépendances, CSP, mots de passe et configuration (#1399)

- Dépendances : zod 4.6, parse5 8.1 pour le nettoyage du HTML, et des versions corrigées de 13 paquets indirects (dompurify, postcss, cross-spawn, minimatch, js-yaml et d’autres). Il ne reste aucune faille critique ni élevée hors de trois exceptions documentées.
- La CI bloque désormais toute nouvelle faille critique ou élevée dans le fichier de verrouillage (`pnpm qa:dependency-advisories`).
- En production, la politique de sécurité du contenu n’autorise plus `eval` dans les scripts.
- L’enregistrement des visites du site public est limité par adresse ; au-delà, la visite n’est pas comptée et la page ne voit aucune erreur.
- Les nouveaux mots de passe sont hachés avec 600 000 itérations. Un mot de passe plus ancien reste valable et passe à la nouvelle règle à la connexion suivante.
- `env.example` documente les secrets des tâches planifiées et la clé de chiffrement MFA, et ne répète plus la clé HIRMS.
- Aucune migration, aucune nouvelle route.

## 2026-12-25 — v1.66.1 candidate — Sécurité lot A : paiements, Next.js et sessions (#1396)

- Paiements MaishaPay : sans secret configuré, chaque notification est refusée. Avant, une notification sans secret pouvait activer un abonnement.
- Une notification de paiement dont le montant ou la devise diffère du paiement attendu est rejetée et n’active rien. Elle reste visible dans les webhooks de la console, sans nouvel essai automatique.
- Les secrets des webhooks MaishaPay et Zoho sont comparés en temps constant ; l’en-tête `x-dtsc-webhook-secret` est lu avant le paramètre d’adresse, qui reste accepté.
- Next.js passe de 15.3.8 à 15.5.31 : corrige les failles publiées de l’optimiseur d’images et du middleware. sharp suit en 0.35.
- Un changement de rôle global ou de rôle dans une organisation met fin aux sessions ouvertes avec l’ancien rôle. La personne se reconnecte.
- `env.example` ne propose plus de mot de passe administrateur, et documente que le secret MaishaPay est obligatoire.
- Vercel installe exactement le fichier de verrouillage testé par la CI.
- Aucune migration, aucune nouvelle route.

## 2026-12-25 — v1.66.0 candidate — Refonte du site public, lot 5 : contact, ressources et contrôle final (#1391)

- Contact : une seule feuille. La phrase qui ressemble au client, son nom, puis un téléphone ou un e-mail. Avant, une personne sans e-mail ne pouvait pas écrire à DTSC.
- WhatsApp s’ouvre avec le message déjà commencé.
- Administration DTSC → Paramètres → Identité : horaires et délai de réponse, en français et en anglais. Vides, ils n’apparaissent nulle part.
- « Site public » : questions fréquentes de la page Contact, photo du dossier « Data en Afrique ».
- Ressources et articles : lecture au nouveau design, inscription aux prochaines publications, catégories vides masquées. Sur les pages anglaises, dates, réactions et commentaires passent en anglais.
- Data en Afrique : un dossier à lire, deux chiffres avec leur source. Les photos de banque d’images et les visuels défilants sont retirés du site.
- Documentation, textes légaux, assistant et page hors ligne au même design. Le contenu des textes légaux ne change pas.
- Correction : une adresse inconnue proposait seulement « Retour au dashboard ». Le visiteur retrouve le site.
- Un seul vocabulaire : les assistants décrivent les services avec les mots de leurs pages, et reconnaissent les questions sur la caisse, le stock ou les factures.
- Migration additive : l’e-mail d’un message du site devient facultatif. Aucune nouvelle route. [Règles et recette](PUBLIC_NAVIGATION_V2.md#pages-de-la-relation-1391).

## 2026-12-25 — v1.65.0 candidate — Trésorerie, Caisse, Banque et Rapprochements au nouveau design, factures annulables (#1389)

- Une facture client ou fournisseur en brouillon ou refusée s’annule, avec un motif, par la personne qui l’a créée. Son numéro est conservé. La dépense qu’elle retenait redevient libre.
- Une facture créée par une caisse, une pharmacie ou un dossier de santé s’annule dans ce module. Avant, l’API laissait toute personne autorisée à soumettre annuler la facture client d’un collègue.
- Rapprochements : une personne limitée à certaines boutiques ne voit que les comptes de ses boutiques, les rapprochements qu’elle a préparés et ceux dont la décision lui est confiée. La règle vaut pour la liste, la fiche, les lignes, les commentaires et la Vue d’ensemble.
- Correction : une clôture de caisse refusée n’avait plus aucune suite, et le compte ne pouvait plus jamais être rapproché. Le caissier la recompte.
- Trésorerie, Caisse, Banque et Rapprochements : la liste s’affiche à l’ouverture, avec des vues dont chaque nombre est celui de sa liste, et une seule étape suivante par fiche.
- Banque : la fiche montre les lignes du relevé et mène à son rapprochement, déjà rempli. La période vient du relevé.
- Rapprochements : les correspondances exactes d’abord, puis chaque ligne à rapprocher avec son montant proposé.
- Correction : un relevé CSV écrit en français était mal lu, à cause des virgules décimales, des dates jour/mois/année et des en-têtes accentués.
- Correction : un relevé Mobile Money ne pouvait pas être importé depuis l’écran, alors que la plateforme l’acceptait.
- Correction : dans l’historique de trésorerie, trois filtres sur six ne trouvaient jamais rien, et les ventes en caisse s’appelaient « Autre catégorie ».
- Correction : refuser un transfert affichait un message d’échec ; soumettre, approuver ou refuser un rapprochement affichait trois fois « terminé ».
- Correction : le lien d’une décision de rapprochement n’ouvrait pas la fiche.
- Correction : les erreurs de rapprochement disent ce qui manque, au lieu de « a changé entre-temps ».
- La référence d’un compte bancaire est masquée partout, y compris dans la fiche d’un relevé.
- Les règles comptables ne changent pas. Aucune migration.

## 2026-12-25 — v1.64.0 candidate — Refonte du site public, lot 4 : réalisations, secteurs, équipe (#1387)

- Réalisations : les travaux de DTSC et les projets de clients, avec le problème, le travail fait et le résultat, puis les projets que l’on peut nous confier, présentés comme des propositions.
- Secteurs : sept secteurs, un seul ouvert à la fois, chacun avec son adresse. L’accueil et la page Contact s’en servent.
- À propos : pourquoi DTSC existe, ses règles de travail, son équipe.
- Administration DTSC → Site public, quatre sections de plus : « Réalisations » (300 au plus, affichées par six, triées par service), « Projets proposés », « Équipe » (portrait, fonction, présentation, profil professionnel) et « Photos des pages ».
- Un projet de client ou un membre de l’équipe ne s’affiche qu’avec la date de l’accord écrit. Sans membre, la page garde les fonctions de DTSC. Sans photo, aucun emplacement vide.
- Les photos de banque d’images et les visuels défilants de ces trois pages sont retirés.
- Aucune migration, aucune nouvelle route. [Règles et recette](PUBLIC_NAVIGATION_V2.md#pages-des-preuves-1387).

## 2026-12-25 — v1.63.0 candidate — Vue d’ensemble, Budgets et dépenses au nouveau design, factures en brouillon ou refusées modifiables (#1384)

- Une facture client ou fournisseur en brouillon ou refusée se modifie, par la personne qui l’a créée. Elle garde son numéro et redevient un brouillon : la validation recommence entière.
- Une facture créée par une caisse, une pharmacie, un dossier de santé ou un tournoi se corrige dans ce module, pas dans Finance.
- Une facture fournisseur refusée n’est plus sans issue. La dépense retirée d’une facture redevient libre.
- Correction : « Rapprochements à valider » restait toujours à zéro. Le compteur cherchait un statut qu’aucun rapprochement ne porte.
- Correction : les validations du retour des factures fournisseurs, des avoirs et des virements manquaient dans le total « Opérations à valider ».
- Correction : une personne limitée à certaines boutiques voyait des totaux calculés sur toutes les boutiques dans la Vue d’ensemble. Un chiffre dont la liste lui est fermée ne s’affiche plus.
- Vue d’ensemble : ce qui attend la personne d’abord, dont les créances et les dettes en retard, puis la situation. Une étape de configuration manquante passe en tête ; le reste de l’assistant est à un geste.
- Correction : le lien « Configurer » ouvrait parfois un formulaire vide, avant la lecture des devises.
- Budgets et dépenses : la liste s’affiche à l’ouverture, avec « À valider », « À comptabiliser », « Sans budget » et « Brouillons ». Chaque nombre est celui de sa liste.
- Budgets et dépenses : un brouillon se modifie depuis l’écran. Le serveur le permettait, aucun bouton ne le proposait.
- Correction : une prévision vidée s’efface. Un budget dont les lignes n’ont pas changé garde ses alertes.
- Correction : les liens de Validations et des autres modules ouvrent le budget ou la dépense.
- Correction : annuler, geler ou clore demande une confirmation. Ces actions partaient en un geste.
- Correction : la liste des responsables contient toutes les personnes de l’entreprise, 500 au plus, au lieu des 20 dernières.
- Correction : un nouveau budget prend la devise de l’entreprise, plus « USD » d’office.
- Les achats et dépenses affichés dans une fiche budget suivent les droits de leurs propres listes.
- Les règles comptables ne changent pas. Aucune migration.

## 2026-12-24 — v1.62.0 candidate — Refonte du site public, lot 3 : services, DTSC Platform et tarifs (#1383)

- Services : une page courte, sept phrases de clients, chacune mène à son service.
- Sept pages de service, une par service : ce qui change dans la semaine du client, ce qu’il reçoit, un exemple marqué « données fictives », les questions avant d’appeler. « Demander une proposition » ouvre le formulaire avec le sujet déjà écrit.
- DTSC Platform a sa page : écrans réels avec des données d’exemple, une journée d’utilisation, les modules, les données, trois étapes pour commencer.
- Tarifs : une entrée pour l’entreprise, une pour une personne, les mêmes lignes côte à côte. Les prix et les limites viennent toujours du catalogue. Les textes des offres perdent leur jargon.
- Administration DTSC → Site public → « Repères des services » : délai habituel, prix de départ et exemple réel de chaque service, avec aperçu, motif et versions. Un repère vide n’apparaît pas sur le site.
- Les questions fréquentes peuvent aussi aller sur la page DTSC Platform.
- « Solutions », « BI et KPI » et « IA en entreprise » n’existent plus : leur adresse mène pour de bon à la page qui les remplace, en français et en anglais.
- Aucune migration. [Règles et recette](PUBLIC_NAVIGATION_V2.md#pages-de-loffre-1383).

## 2026-12-24 — v1.61.0 candidate — Factures et paiements au nouveau design, correction d’un achat refusé (#1377)

- Factures clients, Factures fournisseurs et Paiements affichent leur liste à l’ouverture. Chaque ligne nomme le client ou le fournisseur, avec le montant, l’échéance et le reste à régler.
- « À valider », « En retard », « À émettre », « À comptabiliser », « À confirmer », « À affecter » et « Brouillons » comptent ce que leur liste contient. La recherche trouve le nom du client ou du fournisseur.
- Correction : un paiement entièrement affecté garde son montant ; il s’affichait à 0,00.
- Correction : une créance ou une dette porte le numéro de sa facture, dans la liste et dans l’export. Elle s’appelait « Opération financière » à l’écran, et son identifiant technique partait dans l’export.
- Correction : les liens de Validations et des autres modules ouvrent la facture, l’avoir, le solde ou le paiement.
- Correction : « Actualiser » relit les listes de Finance.
- Correction : une recherche ne lit la liste qu’une fois, à la fin de la saisie. La limite de lecture de Finance passe de 120 à 1 200 par heure et par personne ; les écritures gardent leurs limites.
- Correction : une personne limitée à certains magasins ne voit plus de totaux calculés sur tous les magasins dans ces écrans.
- Facture : lignes et totaux dans la fiche, motif du refus en haut, total avant taxes pendant la saisie. Une facture client refusée peut être soumise de nouveau.
- Achats : un achat refusé se corrige. L’enregistrer en fait un brouillon, à soumettre à une nouvelle validation. L’avis de refus ouvre l’achat.
- Correction : modifier un achat qui a un fournisseur ou une ligne budgétaire renvoyait une erreur interne et n’enregistrait rien. Le lien déjà connu annulait l’enregistrement.
- Achats : « Enregistrer » attend que les articles et leurs unités soient lus. Avant, un enregistrement trop rapide restait sans effet ou parlait à tort de la quantité.
- Exports : les colonnes d’avant sont inchangées ; s’ajoutent le client ou le fournisseur, et le reste à régler ou à affecter.
- Les règles comptables et les données envoyées ne changent pas. Aucune migration.

## 2026-12-24 — v1.60.0 candidate — Refonte du site public, lot 2 : édition depuis Administration DTSC (#1379)

- Nouvel espace « Site public » dans Administration DTSC, Contenus et engagement : registres défilants, clients et partenaires, témoignages, questions fréquentes.
- Aperçu sur téléphone et sur ordinateur, en français et en anglais, avant de publier. La publication demande un motif et se voit tout de suite.
- Les dix dernières versions se reprennent depuis la même page, comme les registres d’origine. Deux personnes ne peuvent pas s’écraser.
- Un logo ou un témoignage sans date d’accord écrit ne peut pas s’afficher. Cette date reste dans la Console.
- Une section vide n’apparaît pas sur le site. Les logos défilent à partir de six, avec un bouton Pause.
- Une version anglaise manquante est signalée ; la page en anglais montre alors le texte français.
- Correction : une image envoyée depuis Safari, qui n’écrit pas le format WebP, n’est plus refusée. Vaut aussi pour les annonces.
- Migration additive : table `DtscPublicSiteContent`. Aucune nouvelle route. [Règles et recette](STANDARD_DTSC_CONTENT_CONSOLE.md#site-public-1379).

## 2026-12-24 — v1.59.0 candidate — Refonte du site public, lot 1 : accueil, menu et pied de page (#1374)

- Nouvel accueil « Le registre » : trois registres d’exemple qui défilent, avec pause et réglage à la main, puis huit phrases de clients reliées au bon service.
- Une seule action principale dans le premier écran, contre cinq boutons avant. DTSC Platform a sa section, avec un écran réel et des données d’exemple.
- Menu : sept pages visibles tout de suite, sans rubrique à ouvrir. Même liste sur téléphone et dans le pied de page. Les pages de service se lisent depuis l’accueil et Services, « Data en Afrique » depuis Ressources.
- Chaque page se termine par une invitation à parler à DTSC, par écrit ou sur WhatsApp. Le formulaire est sur la page Contact.
- Les consignes internes affichées aux clients sont retirées de toutes les pages.
- Corrections : titres rognés, flèches posées sur le texte des images, défilement sans pause, bouton de l’assistant qui couvrait la page sur téléphone, rangées de cartes incomplètes, filigrane introuvable.
- Couleurs institutionnelles, polices et modèles de section décrits dans le design system, en clair et en sombre. L’application, la connexion et Support ne changent pas.
- Logos de clients, témoignages et photos arrivent avec leur édition dans la Console (lot 2). Aucune migration, aucune nouvelle page.

## 2026-12-24 — v1.58.0 candidate — Achats au nouveau design, renouvellement d’un contrat actif (#1373)

- Correction : modifier un brouillon n’efface plus sa ligne budgétaire quand la personne ne peut pas lire les budgets. Même règle pour le fournisseur, l’acheteur, le département et la demande d’origine.
- Correction : tous les fournisseurs actifs peuvent être choisis, au-delà des 50 premiers. Une liste qui ne se lit pas se dit dans le formulaire.
- Correction : la fiche d’un fournisseur ne renvoie que les achats que la personne a le droit de voir.
- Correction : « Actualiser » relit aussi Achats, Tâches, Demandes, Validations, Réunions, Documents, Budgets et Rapports.
- Achats et Fournisseurs affichent leur liste à l’ouverture. « À valider », « En retard », « À recevoir » et « Brouillons » comptent ce que leur liste contient. La recherche trouve le nom du fournisseur.
- La fiche d’un achat porte la prochaine étape, le retard, le motif d’un refus et un historique lisible. Celle d’un fournisseur montre ses derniers achats.
- Notifications et liens des autres modules ouvrent l’achat, le fournisseur, le contrat, le prospect ou l’opportunité.
- « Enregistrer la facture… » ouvre Finance avec le fournisseur et l’achat choisis, pour les personnes qui peuvent créer une facture.
- Suspendre et archiver un fournisseur demandent une confirmation. Ces actions et « Activer » ne s’affichent que pour les personnes que le serveur accepte.
- Le total s’affiche pendant la saisie, comme une estimation ; le serveur le recalcule à l’enregistrement.
- Contrats : « Renouveler » est proposé sur un contrat actif, en premier quand sa fin approche ou est passée.
- Tests : si la sélection de Notifications échoue de nouveau en CI, le journal dit ce que la page a reçu (#1372).
- Les règles métier, les colonnes exportées et les données envoyées ne changent pas, sauf les choix désormais conservés. Aucune migration.

## 2026-12-24 — v1.57.0 candidate — Clients, Opportunités, Contrats et Catalogue au nouveau design (#1370)

- Les quatre écrans affichent leur liste à l’ouverture : trois lignes entières sur téléphone, contre aucune avant.
- Compteurs exacts : le total d’une vue est celui de la liste qu’elle ouvre, recherche et filtres compris. Une lecture en échec n’affiche plus zéro.
- Pipeline complet : nombre et valeur par étape et par devise, sur toutes les opportunités filtrées. Les étapes se lisent de haut en bas sur téléphone.
- La prochaine action et son retard se voient dans la liste. Notes, historique et modification s’ouvrent depuis l’opportunité.
- Correction : une notification de prospect, d’opportunité ou de contrat ouvre sa fiche, où qu’elle soit dans la liste.
- Contrats : « À renouveler » montre les contrats actifs qui se terminent sous 30 jours ou dont la date est passée. « Votre décision est requise » ne s’affiche que pour le validateur.
- Catalogue : prix en évidence, « Prix à renseigner » signalé, une seule action principale. L’import et ses modèles tiennent dans une fenêtre.
- Devis : « Marquer expiré » clôt un devis envoyé dont la date est passée. Le total s’affiche pendant la saisie, comme une estimation ; le serveur le recalcule à l’enregistrement.
- Stock : « Valider », « Refuser » et « Confirmer la réception » ne s’affichent que pour les personnes que le serveur accepte.
- Puces de statut de Télécom et de Mobile Money : couleur de sélection du design system et 44 px.
- Les données envoyées, les règles métier et les colonnes exportées ne changent pas. Aucune migration.

## 2026-12-24 — v1.56.0 candidate — Ventes au nouveau design et deux corrections de Stock (#1368)

- Ouvrir Devis et commandes montre les devis : trois lignes entières à l’ouverture sur téléphone, contre aucune avant. Chaque ligne donne le client, le montant et le statut.
- Deux vues avec leur adresse, Devis et Commandes. Un point signale ce qui attend dans l’autre vue.
- « Validité dépassée » et « En retard » se voient dans la liste. La date de livraison prévue est enfin affichée.
- Les cinq indicateurs deviennent des puces qui filtrent. Les montants par statut et par devise, et les exports, s’ouvrent depuis « … ».
- Fiche : une seule action principale, une seule impression, les livraisons déjà enregistrées.
- Correction : filtrer les devis ne fausse plus le total des commandes et n’envoie plus de requête refusée.
- Correction : sans droit d’écriture, seules la lecture et l’impression sont proposées.
- Correction : « Commandes clients », depuis le point de vente, ouvre les commandes.
- Stock, correction : les exports des inventaires et des ajustements ont leurs propres colonnes, avec les unités. Les colonnes toujours à 0 disparaissent.
- Stock, correction : les boutons de création sont masqués sans droit d’écriture. Un responsable de magasin garde les siens.
- Les calculs, les données envoyées, les documents imprimés et les colonnes exportées de Ventes ne changent pas. Aucune migration.

## 2026-12-24 — v1.55.0 candidate — Stock et onglets de l’ERP au nouveau design (#1366)

- Ouvrir Stock montre le stock : trois articles entiers à l’ouverture sur téléphone, contre aucun avant. La quantité disponible est en évidence, et seules les lignes à surveiller portent un badge.
- Cinq vues avec leur adresse : Stock, Lots, Transferts, Inventaires, Ajustements. Une seule action principale, celle de la vue ouverte.
- Les filtres sont juste au-dessus de la liste. Les exports et les totaux par unité s’ouvrent à la demande.
- Lots : les alertes d’abord, puis les lots. Les règles de chaque article ont leur propre volet. La traçabilité est écrite en clair.
- Correction : un lien de validation ouvre le transfert, l’inventaire ou l’ajustement concerné, prêt à être validé ou refusé.
- Correction : « Actualiser » relit les listes de tous les écrans ERP qui utilisent la lecture commune.
- Correction : une recherche ne fausse plus les totaux des autres onglets. Une lecture en échec n’affiche plus zéro. Un inventaire à valider ne s’appelle plus « Autre catégorie ».
- Correction : les quantités des transferts, inventaires et ajustements affichent leur unité. Les fichiers exportés nomment leurs filtres.
- Onglets et puces de statut de l’ERP : couleur de sélection et 44 px, plus jamais la couleur de l’action principale. Un menu « … » seul reste au bout de sa ligne sur téléphone.
- Les calculs, les droits, les données envoyées et les colonnes exportées ne changent pas. Aucune migration.

## 2026-12-24 — v1.54.0 candidate — Textes légaux enrichis et identité de DTSC modifiable (#1354, #1355, #1357, #1365)

- Conditions d’utilisation, confidentialité et cookies réécrits à partir de ce que fait DTSC Platform et du Code du numérique de la RDC. Chaque article cite la loi appliquée.
- Nouveau contenu : responsables, prestataires, hébergement hors de la RDC, durées, délais de réponse, rétractation, paiement, IA, santé, mineurs et évolutions prévues. Chaque cookie est listé avec sa durée.
- Page propre aux textes légaux : l’essentiel, sommaire, articles numérotés, contact et lois citées. Version anglaise sous `/en`, le français s’applique.
- L’inscription enregistre la version `2026-12-24`. Les comptes existants gardent la version acceptée. [Règles et recette](LEGAL_TEXTS.md).
- Administration DTSC, Paramètres : nouveau bloc « Identité de DTSC ». Nom, slogan, contacts, siège, mentions légales et réseaux sociaux se modifient sans livraison technique, en français et en anglais. Motif obligatoire, historique avant/après, conflit signalé.
- Le site public, les textes légaux, les données des moteurs de recherche, les assistants, les e-mails, les PDF et la page hors ligne lisent cette source unique. Avant, l’identité était recopiée à plus de 15 endroits. Une mention vide ne s’affiche pas.
- Le numéro WhatsApp du pied de page s’ouvre d’un toucher. [Règles et recette](STANDARD_DTSC_PLATFORM_SETTINGS.md#identité-de-dtsc-1365).
- Migration additive : table `DtscPublicIdentity`, vide au départ. Sans modification dans la Console, le site garde ses valeurs ; seul le pays s’écrit désormais en entier dans le pied de page.

## 2026-12-24 — v1.53.0 candidate — Tableau de bord au nouveau design (#1363)

- Ce qui attend une action passe en premier : au moins trois lignes entières à l’ouverture sur téléphone, contre aucune avant. La page passe de 12 à 5 écrans de haut.
- Les filtres rejoignent les indicateurs : trois périodes en un geste, le reste dans un panneau. Un choix appliqué s’affiche et se retire d’un geste.
- Six indicateurs d’abord, les autres à la demande. Un retard, une rupture ou un lot expiré prend sa couleur d’alerte. Un montant ne se coupe plus dans sa devise.
- Six applications, favoris en tête ; la recherche porte sur toutes. « Personnaliser » se trouve en bas de page.
- Toute la ligne s’ouvre et porte le nom de l’élément. Les rôles s’affichent en français. L’alerte d’abonnement donne la date.
- Correction : le bouton « Actualiser » de l’en-tête relit aussi les indicateurs. Les droits, les calculs et les préférences enregistrées ne changent pas. Aucune migration.

## 2026-12-24 — v1.52.0 candidate — Notifications au nouveau design (#1359)

- La liste passe en premier : sur téléphone, au moins trois notifications entières à l’ouverture, contre aucune avant. Recherche, filtres et dates tiennent sur une ligne ; le panneau Filtres garde les 27 choix.
- Chaque type de notification a un libellé en français et en anglais. Avant, 33 types sur 37 montraient leur code, comme « Enterprise Task ».
- Les cases à cocher apparaissent après « Sélectionner ». « Vider les notifications » passe dans le menu « … » et demande toujours une confirmation. Nouveau : marquer la page affichée comme lue.
- « À traiter » suit la même composition. Toute la ligne s’ouvre et porte le nom de la tâche. Une échéance ne supprime plus la catégorie choisie.
- Le bleu marine ne sert plus d’onglet ni de filtre dans ce module. Les droits, les alertes, la conservation et les liens ne changent pas. Aucune migration.

## 2026-12-24 — v1.51.0 candidate — Accent de couleur par entreprise (#1351)

- Administration entreprise, Paramètres : chaque entreprise choisit sa couleur exacte, avec un aperçu en clair et en sombre, et peut revenir à l’accent DTSC. Avant, huit couleurs seulement.
- La couleur s’ajuste seule quand elle se verrait mal. Elle marque le menu, la barre mobile, les onglets d’administration, les compteurs et les progressions, y compris dans les fenêtres. Les boutons et les couleurs d’état ne changent pas.
- Une entreprise qui a déjà un logo peut de nouveau enregistrer ses paramètres sans le renvoyer.
- Le serveur n’accepte qu’une vraie couleur, et le journal d’audit garde l’ancienne et la nouvelle. Une entreprise qui n’a rien choisi retrouve l’accent DTSC. [Règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#accent-dune-entreprise). Aucune migration.

## 2026-12-24 — v1.50.0 candidate — Adresses anglaises du site public (#1349)

- Chaque langue a son adresse : `/services` en français, `/en/services` en anglais. Les adresses françaises ne changent pas.
- Les liens, la recherche et le bouton FR / EN gardent ou changent la langue sans quitter la page. L’accueil suit la préférence du visiteur, les autres pages proposent la version anglaise.
- Référencement : adresse canonique, version dans l’autre langue et aperçu de partage propres à chaque page, plan du site dans les deux langues. Les pages légales ne se déclarent plus comme copies de l’accueil.
- [Règles et recette](PUBLIC_CONTENT_LANGUAGES.md). Une règle de routage de plus, connexion et droits inchangés. Aucune migration.

## 2026-12-24 — v1.49.0 candidate — Navigation et retour dans l’en-tête (#1347)

- Le bouton Retour est en haut à gauche, dans l’en-tête, sur téléphone et ordinateur. Il ne couvre plus le contenu, reste accessible au défilement et pendant la saisie, et évite l’encoche des iPhones.
- En-tête mobile d’une seule rangée : retour, entreprise active, recherche, notifications et compte. Le menu du compte réunit le changement d’espace, le profil, l’actualisation, le thème et la déconnexion.
- Barre du bas au bord de l’écran, avec des libellés plus grands. En paysage, plus rien ne passe sous l’encoche.
- Chatbot sur téléphone : les actions rapides ne couvrent plus le bouton « Envoyer ».
- Console RH, SCO, COO, CEO, MPO et CTO : un seul bouton Retour. Administration d’entreprise, modules sectoriels et Santé : les onglets restent visibles sous l’en-tête.
- Déconnexion sur téléphone : l’appareil cesse de recevoir les notifications du compte et les autres onglets se ferment aussi. [Règles](DTSC_FRONTEND_DESIGN_SYSTEM.md). Aucune migration.

## 2026-12-24 — v1.48.0 candidate — Toutes les pages commerciales en anglais (#1343)

- Secteurs, Projets, À propos, Contact, BI et KPI, IA en entreprise et Data en Afrique suivent la langue choisie, titres et formulaire compris.
- À propos : missions de l’équipe en anglais, photos sans texte français pour les visiteurs anglophones.
- L’avis « page en français » ne reste que sur les pages légales. Les textes français ne changent pas. [Règles et recette](PUBLIC_CONTENT_LANGUAGES.md).
- Libellés du formulaire de contact et langue des articles : #1344. Aucune migration.

## 2026-12-23 — v1.47.0 candidate — Composants partagés du nouveau design (#1340)

- Boutons principaux identiques partout, y compris en Pharmacie et en Santé, où ils se voyaient mal en mode sombre.
- Champs de saisie et listes déroulantes : bord bien visible en clair et en sombre, dans toute l’application.
- Titres, indicateurs, lignes, fiches et badges plus calmes : sans capitales, sans filet coloré, avec un texte de 12 px au minimum. Un long montant tient sur une ligne.
- Sur un téléphone lent, un appui sur le dernier lien d’une page n’est plus perdu pendant le chargement.
- Boîtes de dialogue à la hauteur de leur contenu. [Règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#boutons-et-champs). Aucune migration.

## 2026-12-23 — v1.46.0 candidate — Accueil, Services, Solutions et Tarifs en anglais (#1338)

- Ces quatre pages, leurs titres, les formulaires de contact et de newsletter et l’assistant de l’accueil suivent la langue choisie.
- Tarifs : prix, unités et milliers au format anglais. Le vocabulaire interne disparaît aussi en français. La page a son titre et figure dans le plan du site.
- Les pages encore en français l’annoncent aux visiteurs anglophones et déclarent leur langue aux lecteurs d’écran.
- Accueil : les liens vers Audit, Marketing et Imprimerie arrivent sur leur section. [Règles et recette](PUBLIC_CONTENT_LANGUAGES.md). Offres reformulées dans la Console : #1339. Aucune migration.

## 2026-12-23 — v1.45.0 candidate — Socle du nouveau design (#1336)

- Interface neutre et calme en clair et en sombre, sans halo coloré derrière les écrans. Une seule couleur pour l’action principale : bleu marine en clair, presque blanche en sombre.
- Focus clavier visible partout, avec le même anneau bleu. L’ancien anneau cyan se voyait mal sur fond blanc.
- Badges et messages : succès, attention, danger et information ont chacun leur couleur, lisible dans les deux thèmes. Bords des champs plus visibles.
- La couleur d’une entreprise marque ses repères et ne colore plus ses boutons. Un seul accent pour les cinq produits DTSC.
- [Rôles, styles de texte, rayons et ombres](DTSC_FRONTEND_DESIGN_SYSTEM.md) disponibles comme classes, avec contrastes calculés à chaque contrôle. Aucune migration.
- Contrepassation d’une écriture : la date proposée est celle du jour local, et non la veille après minuit.

## 2026-12-23 — v1.44.6 candidate — Menus d’actions de l’espace connecté (#1331)

- Administration d’entreprise, commerce et comptabilité : les menus « … » et « Exporter » se ferment avec Échap, au clic dehors et après un choix. Ils restent entièrement visibles sur téléphone.
- Fuseau horaire : taper sans choisir ne vide plus le champ. Échap ferme la liste sans fermer la fenêtre ni perdre la saisie.
- Actions rapides : clavier complet, fermeture par Échap et au clic dehors.
- Tous les menus « … » de l’application : le clavier y entre toujours, même sur un appareil lent.
- Promotions : code et dates affichés sur la carte. Péremptions : lien direct vers les stocks. [Règle des menus](DTSC_FRONTEND_DESIGN_SYSTEM.md). Aucune migration.

## 2026-12-23 — v1.44.5 candidate — Largeurs respectées et design system de référence (#1328)

- Dialogues, filtres et formulaires reprennent la largeur prévue. Un dialogue sans largeur déclarée mesure 672 px sur ordinateur au lieu de tout l’écran. Boutons d’icône d’au moins 44 px de large.
- Sur mobile, les menus d’actions Retail s’ouvrent sous leur bouton, avec des libellés lisibles, et la barre de mise en forme des notes défile.
- Une seule [référence de design](DTSC_FRONTEND_DESIGN_SYSTEM.md), alignée sur le code. Un contrôle automatique refuse toute nouvelle dérive. Les tests partagent une seule description de l’apparence des composants. Décisions Design 3.0 suivies dans #1329. Aucune migration.

## 2026-12-23 — v1.44.4 candidate — Navigation et recherche du site public (#1330)

- Menus du site : le premier clic, le premier appui et Entrée ouvrent toujours. Le survol donne un aperçu, le clic le fixe. La tabulation n’ouvre plus rien et Échap revient au bouton.
- En-tête : les rubriques ne recouvrent plus la loupe et le choix de langue entre 1280 et 1920 px.
- Recherche : visible en entier sur ordinateur, avec le champ prêt à la saisie. Tarifs et Documentation y figurent.
- Menu mobile, en-tête et pied de page : mêmes rubriques partout, en français et en anglais. Le menu mobile s’ouvre sur la rubrique de la page.
- Ressources : un filtre garde la place dans la page. Documentation : liste de tous les guides à côté de chaque guide. Assistant de l’accueil fermé par Échap. [Règles et recette](PUBLIC_NAVIGATION_V2.md). Aucune migration.

## 2026-12-23 — v1.44.3 candidate — Factures demandées au clic seulement (#1326)

- Abonnement : l’affichage de l’historique ne lance plus jusqu’à 10 demandes de facture. La facture s’ouvre toujours dans un nouvel onglet.
- Dépôt : retrait de `dump.rdb`, fichier d’une base de test locale. Un contrôle refuse ces fichiers et les liens Next.js préchargés vers `/api/`. Aucune migration.

## 2026-12-23 — v1.44.2 candidate — Contraste des textes colorés (#1324)

- Intitulés, messages, montants et états en cyan, ambre, vert, rouge, rose et violet lisibles en clair et en sombre, dans toute l’application.
- Inscription en mode sombre : le texte du panneau de présentation est de nouveau visible. Accueil des services : titre du carrousel lisible. [Règle des couleurs](DTSC_FRONTEND_DESIGN_SYSTEM.md). Aucune migration.

## 2026-12-23 — v1.44.1 candidate — Couleurs du design system et composants de l’Administration (#1322)

- Boutons et liens d’action de nouveau visibles en mode clair : 133 d’entre eux affichaient un texte blanc sans fond, sur le site public et dans les espaces connectés.
- Survols, focus, transparences et séparateurs DTSC actifs dans toute l’application. Pastilles cyan lisibles en mode sombre.
- Administration : états, écrans vides et boutons par les composants communs, contrôles d’au moins 44 px. Champs de saisie communs à 44 px.
- Accueil public : l’assistant et les actions rapides ne se superposent plus. [Règle des couleurs](DTSC_FRONTEND_DESIGN_SYSTEM.md). Aucune migration.

## 2026-12-23 — v1.44.0 candidate — Lisibilité de l’Administration DTSC (#1320)

- Libellés métier à la place des codes dans les filtres, les cartes et les droits. Écrans de la Console traduits en anglais, avec un contrôle automatique.
- Comptes utilisateurs en liste puis fiche plein écran sous 768 px. Le bouton Retour ferme la fiche, puis le registre, puis le panneau, sans perdre une saisie ouverte.
- Boutons d’action lisibles en mode sombre. Permission individuelle : la liste se recharge après l’enregistrement et la révocation passe par une confirmation. [Détails et recette](ADMINISTRATION_DTSC_2.md). Aucune migration.

## 2026-12-23 — v1.43.1 candidate — Fiabilité de l’Administration DTSC (#1318)

- Compteurs et montants des directions agrégés par le serveur sur toutes les lignes, par devise. Paie validée renseignée.
- Newsletter protégée contre le double envoi, confirmation avant toute diffusion, texte conservé si l’envoi n’est pas confirmé.
- Coupures réseau signalées, période active visible, heures de l’accueil au fuseau du compte. [Détails et recette](ADMINISTRATION_DTSC_2.md). Aucune migration.

## 2026-12-21 — v1.43.0 candidate — Administration DTSC 2.0 (#1316)

- Décisions par poste, droits des 17 blocs et transitions d’entreprise motivées.
- Abonnements filtrés, historique paginé, exports par source et synthèse de direction par devise.
- Registres internes, prestations, paie, factures et accès aux pièces depuis les notifications.
- [Guide et recette Administration DTSC](ADMINISTRATION_DTSC_2.md). Aucune migration.

## 2026-12-20 — v1.42.0 candidate — Activités DTSC 2.0 (#1314)

- Ma journée, liste et Kanban paginés, agenda, pilotage PDF et Excel, prestations et documents RH séparés.
- Planification par prérequis, estimation de durée, checklist et décision indépendante. Migration additive.

## 2026-12-20 — v1.41.0 candidate — Espace professionnel (#1312)

- Entreprise et Relations partagent une fiche, les accès autorisés et les décisions. Recherche, favoris locaux, profil guidé et suivi de l’indexation. [Recette](COMPANY_2.md).
- Support attend le positionnement initial du fil avant d’activer le chargement des commentaires précédents, y compris depuis une notification.

## 2026-12-19 — v1.40.0 candidate — Support 2.0 (#1310)

- Portail et Console partagent une file paginée, les filtres, les pièces et les fils longs. Suivi par notification, guides et rédaction assistée.
- Délais, transferts, avis et historique avec notes internes. Migration additive SupportTicketEvent. Voir [la fiche Support](SUPPORT_2.md).

## 2026-12-18 — v1.39.1 candidat — Hotfix #1308

- Chatbot mobile : l'espace réservé aux barres DTSC est récupéré lorsqu'elles sont masquées par les gestes ou le focus. Leur réapparition réserve de nouveau leur hauteur ; prise en compte du clavier, du viewport et des safe areas. Composer compact, commandes conservées dans le menu d'outils. Lecture et composer dimensionnés par le conteneur, sans second calcul de hauteur concurrent.
- Test géométrique QA1306 : bas/haut, zone de lecture et composer, navigation visible/masquée et viewport réduit. CI et OWNER_E2E restent à qualifier ; pas de changement API, droits, DB, animation IA ou déploiement de branche.

## 2026-12-18 — v1.39.0 candidat — Chatbot IA générale 2.0 (#1306), candidat

- Navigation mobile compacte, titre lisible, projets identifiés par ID et projets vides visibles, filtre explicite.
- Mode Agent général intégré au chat, réutilisation du runtime et de l'historique personnels ; périmètre IA Entreprise inchangé.
- Fenêtre de contexte des modèles : estimation du volume d'entrée et réserve de réponse, détection structurée des refus fournisseurs, notice persistée dans le fil, distincte du quota quotidien. Garde applicative 256 messages / 4 Mio ; brouillon de continuation partiel et éditable, sans envoi ni transfert automatique.
- Menu de l'historique : renommage/classement et suppression confirmée sans changer le fil actif ; recette historique QA1258 adaptée au nouvel onglet (huit largeurs, thèmes, brouillon).
- Agent : source du prompt conservée dans le run, reprise confinée à ce tour ; migration additive de la colonne Message.noticeCode, sans suppression de données. Recette authentifiée isolée ajoutée à la CI.
- Titre du fil créé explicitement initialisé au premier message si générique ; aucune migration.
- Tranche 2 : recherche serveur dans titre, projet et messages autorisés, pagination de 40, regroupement civil et actions directes épingler/archiver/restaurer.
- Avertissement non bloquant, FR/EN, lorsque le dernier tour du modèle sélectionné approchait sa fenêtre estimée (80 % avec réserve de sortie), persistant après rechargement en Discussion et Agent. Indépendant du quota et de la limite d’historique.
- Indicateur de préparation de réponse animé en Discussion et Agent général, réduit à un état statique selon la préférence d’accessibilité ; disparition au premier texte ou à la fin de la demande, sans requête ni dépendance supplémentaire.
- Candidat partiel : vraie limite token, audit DB et rendu, CI et OWNER_E2E à compléter.

## 2026-12-18 — v1.38.3 candidat — Hotfix #1304

- Annonces : zoom de l’image à 200 % en touchant le pourcentage, pincement sur mobile et déplacement dans l’image agrandie. La visionneuse réutilise la source existante ; les vidéos conservent leur lecteur natif.

- Les actions secondaires d’un en-tête s’ouvrent sous celui-ci sans comprimer le titre sur mobile. Le déclencheur « … » est sans contour sur les menus partagés et hérités, avec cible tactile et focus visibles.
- « Actualiser » redemande la route sans quitter le module. Notifications relit liste et compteurs ; les disponibilités internes suivent les nouvelles données serveur après actualisation ou mutation, sans réinitialiser les brouillons et filtres. Les caches serveur et les modules à chargement propre ne sont pas invalidés globalement.

## 2026-12-17 — v1.38.2 candidat — Hotfix #1302

- Retour flottant canonique rétabli pour les modules standards, y compris headers compacts, desktop et fallback ; dégagement mesuré de la barre basse, safe areas, exceptions modales et immersives. Tests #1264/#1292 actualisés sans retrait des assertions métier, archive visuelle dédiée. CI à qualifier.

## 2026-12-17 — v1.38.1 candidat — Finition Relations 2.0 (#1292)

- Tranche 5 : sections inline sans rail cyan, KPI sans préchargement anticipé, sélecteurs ONG robustes, preuve exhaustive de pagination et cibles tactiles. CI à qualifier.

- Tranche 4 : correction du total historique après expiration, liste admin prioritaire, accès invitation compact, tests de lecture ONG et administration sur session isolée. Nouvelle CI à certifier.

- Tranche 3 : fiche à sections selon statut, avantages chargés à la demande, historique direct, divulgations ONG accessibles et recette réseau/onglets. CI non certifiée.

- Tranche 2 : administration inline, détails CRM et ONG allégés, recette Axe complète du compte dans quatre combinaisons et navigation KPI au clavier. Aucune preuve d’exécution déclarée.

- Première tranche : en-tête compact, retour dans le flux, indicateurs navigables, listes directes, vie associative secondaire, surfaces détail/avantages allégées ; recette historique adaptée sans retrait des assertions métier. CI à certifier.

## 2026-12-17 — v1.38.0 candidat — Abonnement 2.0 (#1299)

- Tranche 10 : correction du contraste WCAG du sélecteur d'offres et recette Axe des deux états actifs/inactifs dans les deux thèmes.

- Tranche 9 : correction du ciblage des fixtures PDF et extension des assertions exactes de périmètre personnel et dates UTC.

- Tranche 8 : correction du test mobile historique #1264 pour la navigation inline ; recette multi-tenant et zoom navigateur natif 200% ajoutés à #1299.

- Tranche 7 : correction du typage renouvellement, comparateur mobile, synchronisation filtres et recette navigateur isolée #1299 intégrée à la CI.

- Tranche 6 : suivi fiable des demandes de renouvellement, soumission protégée, états et dates partagés, tests de seuils exécutables, limites ERP non mesurées signalées.

- Tranche 5 : capacités IA Entreprise mensuelles et stockage IA avec contrôles d'accès, jauges partagées, traductions et simplification des libellés historiques, validation dates/retours paiement.

- Tranche 4 : graphiques de paiements confirmés par devise sur six mois, jauges membres/modules, cartes d'offres compactes, messages de paiement bilingues et garde de soumission locale. CI du nouveau SHA à certifier.

- Tranche 3 : historique SaaS filtré et paginé côté serveur, sous-totaux exacts par devise et statut, source Payment distincte du registre historique, échéance et jours restants. QA en attente.

- Tranche 2 : comparateur interactif des offres publiées, répartition serveur des factures par statut, sections visibles sans accordéon, raccourcis et statuts colorés ; CI à certifier.

- Tranche 1 : en-tête compact, état de l’offre, échéance, jauges d’usage IA individuelles, raccourcis, correction de la source de comptage des messages et contrôle d’adhésion avant lectures organisation. Les dossiers financiers organisation ne sont plus listés sans rôle de gestion, sauf factures appartenant à l’utilisateur.
- Aucun changement de prix, paiement, activation MaishaPay, migration ou nouvelle dépendance. Historique complet, comparateur, métriques collectives, parité i18n résiduelle et recette à poursuivre. CI et OWNER_E2E non exécutés au commit.

## 2026-12-17 — v1.37.1 candidat — SCALE-7 Dashboard (#788)

- Chevauchement des lectures indépendantes du Dashboard sans changement d’accès ni d’interface ; agrégats exacts messages/jetons dans un seul parcours de `UsageLog`. Les seuils du test demeurent inchangés.
- Tranche candidate : gain P95 en production et origine des transactions inactives non certifiés. Aucun palier au-delà de 500 autorisé par ce changement.

## 2026-12-17 — v1.37.0 candidat — Calendrier 2.0 (#1294)

- Première tranche : contrat normatif D2-08 Impeccable, navigation civile jour/semaine/mois/année/agenda, projection serveur bornée légère avec états explicites, réutilisation des services et primitives existants. CI/OWNER_E2E non exécutés.

## 2026-12-16 — v1.36.0 candidat — Relations entreprise 2.0 (#1292)

- Correctif transversal : reprise bornée des conflits de sérialisation de la réconciliation ERP avec relecture transactionnelle du contexte commercial. Recette navigateur concurrente ajoutée, non certifiée.

- Liste Relations : pagination et recherche serveur par vue, totaux du filtre, deep links hors page revalidés par utilisateur. CI non exécutée.
- Première tranche : projection explicite des invitations privées, détail relation dérivé de la dernière réponse serveur et vue synchronisée après décision ; aucune nouvelle permission.
- Annonces : extrait textuel de 320 caractères maximum environ, quatre lignes, lien Voir plus vers la publication complète ; le fil ne monte plus les médias/tableaux du corps des publications publiées. Recette #1283 renforcée. CI/OWNER_E2E non exécutés.

## 2026-12-16 — v1.35.0 candidat — Paramètres 2.0 (#1290)

- Notifications mobile : lignes compactes, largeur texte préservée, un seul accès aux détails et actions secondaires, heure courte, sélection et effacement regroupés. Lien Paramètres actualisé. Recette géométrique et actions à certifier.
- Navigation à sept rubriques, formulaires partiels, sécurité et notification séparées, recherche sessions serveur, audit atomique des écritures ciblées et mot de passe protégé. Prévisualisation locale audio/vidéo, recette dédiée responsive/FR-EN/Axe. CI non certifiée.

- Tranche 1 : contrat PATCH ciblé, strict, sans valeurs implicites ni écriture des autres rubriques ; Push par appareil exclu, contrôle IA canonique conservé, compatibilité de l'API historique. Recette synthétique API ajoutée, non exécutée. Interface et certification à poursuivre.

## 2026-12-16 — v1.34.0 candidat — Notifications & Action Center 2.0 (#1288)

- Tranche 1 : fil directement visible, recherche et filtres serveur, pagination unique, totaux toutes pages, DTO minimal, FR/EN, dates selon fuseau utilisateur, retour d'erreur et verrou de mutation. Révalidation du membership actif et durcissement des cibles internes. CI et recette non exécutées à ce stade. Lots métier, favoris/archives, synchronisation et qualification encore ouverts.

## 2026-12-15 — v1.33.0 candidat — Profil 2.0 (#1286)

- Profil : recette de cloisonnement entre deux entreprises et compte personnel, partage révocable, états clair/sombre et disponibilité explicite du profil partagé. Non certifié.
- Profil : correctif du contrat QA historique du recadrage, revalidation du tenant avant partage et réessai couverture. Non certifié.
- Profil : recadrage interactif des images, limites de saisie et erreurs FR/EN, tests navigateur du cadrage et validation média. Non certifié.
- Profil : consolidation des trois routes candidates sans modification du budget ; couverture et avatar partagé gardent leurs contrôles dédiés. Non certifié.
- Profil : historique privé filtrable par type/jour, pagination par curseur, extrait de publication texte sécurisé. Non certifié.
- Profil : affectations professionnelles contextualisées, aperçu des publications avec médias protégés et compteurs réels, recette navigateur dédiée. Non certifié.
- Couverture personnalisable et profil partagé authentifié : consentement par champ, migration additive, accès par contact ou organisation active, aucune ouverture publique par défaut. Non certifié.
- Sécurité : mutations de profil et avatar protégées, audit atomique, uploads privés à chemin unique et cache avatar non partagé. Qualification CI et stockage réel en attente.
- Première tranche : identité sociale contextuelle, onglets, compteurs réels, contacts paginés, projection Annonces, activité privée et édition mobile. Non certifiée, aucune livraison.

## 2026-12-15 — v1.32.0 candidat — Annonces 2.0 (#1283)

- Tranches 4–6 non certifiées : autosave durable, planification conditionnelle, favoris, lecteurs uniques, réactions optimistes, historique privé, décisions de modération, Tiptap multimédia, registre de protection des anciennes images, agrégats et lecture compacte. Migrations additives engagement, programmation, révisions et médias historiques. Recette dédiée intégrée à la CI ; aucun E2E final acquis.
- Troisième tranche non certifiée : publication transactionnelle anti-doublon, politique d'audience serveur, pagination/recherche serveur et commentaires à la demande, quatre espaces éditoriaux et publication de brouillons, profil Article Tiptap, nouvelles images privées avec liaison AnnouncementMedia. Régression locale réussie sur 183d3e8 ; CI de tête, E2E, migration historique des médias et lots restants obligatoires.
- Candidat non livré : correction de la publication, limites provisoires, retours FR/EN, réduction des conteneurs et contrôles de copie/transfert. Compteurs de transfert et notifications atomiques ; retrait des vues artificielles du fil.
- Tiptap 3.35.2 et Bundle Analyzer 15.3.8 épinglés avec lockfile pnpm 10.6.2 généré et vérifié. Le moteur éditorial structuré reste à intégrer ; rapport de bundles opt-in via `ANALYZE=true`.
- Reste à certifier : onze lots, CI complète et OWNER_E2E. Aucun déploiement ni release.

## 2026-12-15 — v1.31.1 candidat — Réunions P0 (#1280)

- Activation production opt-in avec périmètre explicite, limite initiale, worker cron et arrêt indépendant de l'admission. Recette LiveKit déclarée par le propriétaire; prérequis production et CI du SHA final à vérifier.

- Arrêt sûr des admissions du sandbox et recette Cloud opt-in à deux comptes (mesures RTP, webhook, révocation, fermeture). Exécution réelle et activation production non certifiées.

- Choix d'appel filtrés selon autorisation et configuration serveur; conservation des réunions historiques, lecture privée sans cache et aide de disponibilité. Aucune activation production.

- Première tranche : libellés FR/EN des appels planifiés, salle d’attente, rappels et répétitions simplifiés; alternative par lien externe indiquée sans prétendre que les appels sont disponibles.
- Le verrou média de production reste intact. Activation contrôlée, disponibilité réelle dans les choix, refonte et certification audio/vidéo restent obligatoires avant livraison. CI et OWNER_E2E non acquis.

## 2026-12-13 - v1.31.0 candidat - ERP ONG/ASBL (#1273)

- Réconciliation avec le tableau de bord 1.30.0 et recette du circuit de revue SYCEBNL sur données de test. Les visas de recette portent sur le dossier de préparation.
- Le SYCEBNL est recommandé par défaut dans l’assistant comptable ONG/ASBL. La grille de revue couvre les 56 clés ERP, avec export CSV des comptes candidats et des décisions à documenter.

## 2026-12-13 — ONG/ASBL #1273 (rapprochements groupés)

- Rapprochements fractionnés et groupés, conservation des allocations, tests PostgreSQL et attente de refus Finance après révocation. CI requise.

## 2026-12-13 — SYCEBNL #1273 (génération du plan)

- Export de revue complète, génération de brouillon contrôlée, validations de couverture, source, hiérarchie et correspondances; tests et documentation.

## 2026-12-13 — SYCEBNL #1273 (dossier comparatif)

- Dossier comparatif des associations et contrôles de préparation, suivi des décisions propriétaire, correction TS MEAL. CI requise.

## 2026-12-13 — ONG/ASBL #1273 (preuve de rapprochement)

- Qualification des rapprochements exacts, diagnostic FR/EN et CSV, correction du test de rapport figé via transition canonique. CI requise.

## 2026-12-13 — ONG/ASBL #1273 (rapports figés)

- Captures versionnées et immuables des bilans MEAL, droits et exports, correction du lint des zones, QA.

## 2026-12-13 — ONG/ASBL #1273 (candidat clôture)

- Contrôles de dossiers financiers en cours avant clôture; QA PostgreSQL enrichie, correctif du simulateur Sites. Nouvelle CI requise.

## 2026-12-13 — ONG/ASBL #1273 (candidat zones)

- Zones d'intervention multi-sites, registre versionné, portefeuille opérationnel des projets, risques, incidents, jalons, livrables, droits et QA. Recette requise.

## 2026-12-13 — ONG/ASBL #1273 (candidat restitution)

- Demandes et décisions indépendantes de restitution, plafonds documentaires, preuve bancaire unique et réouverture auditée, API/UI FR/EN et QA. Aucune exécution financière automatique.

## 2026-12-13 — ONG/ASBL #1273 (candidat analytique)

- Ventilation historique du grand livre par projet et compte proposé; intégrité de la source, rapprochement par devise, UI FR/EN et export CSV. Certification requise.

## 2026-12-13 — ONG/ASBL #1273 (candidat SYCEBNL)

- Validation propriétaire du choix de référentiel enregistrée; empreinte détaillée du grand livre et contrôle des anomalies par écriture. Les anciens dossiers sont à resoumettre. Publication/posting restent sous garde.

## 2026-12-13 — ONG/ASBL #1273 (candidat MEAL)

- Cadre de résultats, hypothèses, référence initiale calculée et figée, audit, exports agrégés et tests PostgreSQL. Certification requise.

## 2026-12-13 — ONG/ASBL #1273 (candidat clôture)

- Clôture financière : périmètre des lignes de facture, sous-ledgers manquants/incohérents, compteurs protégés, tests PostgreSQL et mise à jour du contrat de régression MEAL groupé. Certification requise.

## 2026-12-13 — ONG/ASBL #1273 (candidat gouvernance)

- Registre des organes statutaires, liens aux mandats et réunions, migration additive, contrôles tenant, archivage et tests PostgreSQL. Certification requise.

## 2026-12-13 — ONG/ASBL #1273 (candidat MEAL)

- Consolidation des objectifs actifs de projet/programme, résultats vérifiés, période entière, pagination, CSV, borne explicite et tests PostgreSQL ajoutés. Traçabilité API des renouvellements statutaires. Certification requise.

## 2026-12-13 — ONG/ASBL #1273 (candidat)

- Correction du formulaire de catégorie statutaire : sélection des libellés existants dans l'organisation, conservation de la valeur historique, nouvelle saisie explicite et tests d'isolation ajoutés. CI et recette requises.

## 2026-12-12 - v1.30.0 - Tableau de bord adaptatif (#1275)

- Première composition Design 2.0 avec indicateurs métier, accès par module, filtres temporels, file de travail, agenda et disposition persistée par compte et espace. Voir [le contrat et la recette](ADAPTIVE_DASHBOARD_DESIGN_2.md).
- Aperçus des réunions et conversations, nouveaux indicateurs RH et santé, flux des paiements par devise et marge brute comptabilisée Retail.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 36 candidat)

- Reprise autorisée des revues exactes bloquées et clôture des circuits supplantés par le worker commun, reçus historiques préservés ; QA PostgreSQL renforcée et contrats historiques #814/#863 adaptés sans supprimer les neuf parcours manuels. Certification requise.

## 2026-12-11 — v1.29.0 — Meetings #1270 (points 34–35 candidats)

- Circuit de revue indépendante versionnée, modèle et interface dédiés, QA moteur réel ajoutée. Certification requise.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 33 candidat)

- Fondation de la revue versionnée : politique figée, preuve d'approbation exacte et indépendante avant publication; contrat testé par reçus synthétiques. Source workflow non activée à ce stade.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 32 candidat)

- Vérification transversale de la visibilité des réunions dans Workflows et Validations, avant projection et décisions ; QA de non-invité.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 31 candidat)

- Vérification consultative des conflits de toute la série, mêmes règles civiles que la création, résultats par occurrence et limites dédiées ; QA de confidentialité et deuxième occurrence.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 30 candidat)

- Références privées Studio à une version enregistrée, accès revérifié et aperçu explicite sans copie ou partage ; migration additive, QA et recette requises.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 29 candidat)

- Correction de la fixture CI d'invitation ; passerelle IA contextualisée avec droits et demandes explicites, contrôle média au retour/reconnexion. Aucun envoi ou publication automatique, aucune activation production ; CI et recette requises.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 28 candidat)

- Contexte IA par lien exact, métadonnées de documents liées opt-in et confidentialité ; tests ciblés, CI requise.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 27 candidat)

- Documents ERP contextuels, prédicat de détail partagé et ACL réunion lors de la création de lien ; QA de confidentialité, CI à certifier.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 26 candidat)

- Main levée et synchronisation éphémère entre participants connectés, état du microphone audio issu du SDK, erreurs FR/EN, contrôles statiques et documentation ; aucune activation média production ni preuve Cloud réelle.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 24 complément)

- Coordination ERP dans le host persistant, roster technique LiveKit, chat audio éphémère, noms invités scoped et réponses sans cache. Aucun média production activé, CI et recette requises.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 24 candidat)

- Éditeur visuel restreint et aperçu des versions structurées, format canonique explicite, export partiellement formaté ; migration additive et QA. Correction CI préalable sur le prédicat de test et type nullable. Certification requise.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 23 complément)

- Suivi des demandes et validations liées, états canoniques en lecture seule dans la coordination et l'IA avec droits indépendants et limites explicites. QA et documentation ; CI requise.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 23 candidat)

- Brouillon de préparation privé persistant, reprise et suppression, consommation transactionnelle avec la programmation simple/récurrente. Migration additive et QA ciblée ; certification requise.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 22 complément)

- Demande interne de suivi en brouillon à partir d'une décision, contrôle transactionnel des droits et protection des doublons sur le parcours dédié. CI à certifier.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 22 candidat)

- Correction i18n TypeScript des délais de rappel, programmation rapide et duplication de préparation sans invitations copiées. CI à certifier.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 21 complément)

- Cron des rappels explicitement opt-in, correction de la fenêtre de rappel dû et confinement du worker média au tenant de recette ; aucun changement de configuration en production.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 21 candidat)

- Correction du contrat QA obsolète en conservant le refus d'émission média production ; rappels facultatifs dans EnterpriseWorkReminder et dispatch interne idempotent. Migration additive, tests ciblés et CI à certifier.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 20 candidat)

- Fermeture globale durable du média après retrait attesté des identités ; vérification fournisseur de l'absence, reprise des échecs et migration additive. Aucun appel réel certifié ni activation production.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 19 candidat)

- Raccordement HTTP média uniquement en recette isolée, host persistant audio/vidéo en mémoire, vérification continue et révocation des admissions ; correction du grant DeleteRoom. CI et vraie recette fournisseur encore requises.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 18 candidat)

- Faits techniques de connexion sur webhook signé, déduplication et projection d'intervalles sans présence synthétique. Rapport scoped organisateur/participant et locales FR/EN ; migration additive, aucune activation fournisseur.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 17 candidat)

- Contrat interne de grant média court et révocation durable sous contrôle du tenant, retries fournisseur avec lease, préparation du worker interne distinct. Aucun média activé ; tests synthétiques et migration à certifier.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 16 candidat)

- Récurrence finie quotidienne, hebdomadaire ou mensuelle, transaction unique, idempotence et conversion de fuseau sans glissement silencieux. Migration additive et QA ciblée ; certification en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 15 candidat)

- Recherche IA littérale et contexte écrit explicitement demandé, sources et droits filtrés ; modèles textuels de compte rendu FR/EN, compteur et conservation du texte. QA DB et documentation ; certification du nouveau SHA en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 14 candidat)

- Contrôle serveur LiveKit Cloud limité à la salle et refus des erreurs de révocation ; aucune activation média. Autorité de l'organisateur vérifiée en transaction, RSVP préservés, tâche issue de décision liée atomiquement. QA et documentation renforcées.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 13 candidat)

- Consolidation du transport HTTP des notes personnelles dans la coordination, sans affaiblir la limite de routes. Replay durable et contrôle de collision des sauvegardes/publications de comptes rendus. Migration additive et QA renforcée ; certification en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 12 candidat)

- Suivi des tâches liées : contrôle du module et des droits de lecture objet, statut et échéance dans le panneau commun et projection IA bornée sans identifiants. Contrôle transactionnel de liaison/retrait et QA renforcée. Certification en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 11 candidat)

- Notes personnelles séparées des comptes rendus, privées par auteur, garde de révision et accès ERP/groupe. Retrait explicite de demande d'admission en attente. Migration additive, QA PostgreSQL et navigateur renforcées ; certification en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 10 candidat)

- Assistant de créneaux : indisponibilités déclarées visibles, ACL calendrier, fuseau de l'entreprise, récurrence bornée, statut prudent et interface FR/EN. QA renforcée. Certification en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 9 candidat)

- Notifications de réunion neutres et bilingues, destinataires actifs invités, persistance transactionnelle avec l'outbox Push et clés déterministes. Aucun envoi de brouillon. Audit des exports publiés. QA PostgreSQL renforcée ; certification et média effectif toujours en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 8 candidat)

- Salle d'attente : la file de modération ne contient que les demandes en attente ; réouverture explicite après rétablissement de l'éligibilité, sans rouvrir un refus de modération. QA PostgreSQL étendue. Média non activé, certification en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 7 candidat)

- Secrétaire et coorganisateur : rédaction de brouillons et modération de la salle selon les droits délégués, sans élévation des permissions.
- Exports Word/PDF des versions publiées, préparation des prochaines réunions par l'assistant entreprise et conflits de calendrier visibles. Tests de confidentialité et de non-régression étendus. Candidat non livré, média natif non activé.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 6 candidat)

- Réaffectation contrôlée d'une réunion programmée à un groupe existant ou nouveau groupe privé, avant ouverture de la salle. Réinitialisation des invitations et traçabilité. Test historique de vérité des releases isolé du budget de contexte sans altérer les preuves archivées. Certification en attente.

## 2026-12-11 — v1.29.0 — Meetings #1270 (point 5 candidat)

- Historique consultable et protection des comptes rendus contre les modifications concurrentes ; correctif du faux positif du contrat i18n historique, sans baisse des seuils. Tests et certification en cours, pas de release.

## 2026-12-11 — v1.29.0 — Meetings & Collaboration #1270 (point 4 candidat)

- Correctifs TypeScript multilingues ; contrôle des conflits ERP visibles avant programmation, sans divulguer les titres de réunion ; préparation locale caméra/micro dans la salle d'attente. QA renforcée, aucune activation média ni release.

## 2026-12-11 — v1.29.0 — Meetings & Collaboration #1270 (point 2 candidat)

- Convergence ERP/Collaboration : groupe obligatoire API et action IA confirmée, création/replay transactionnel, programmation depuis le groupe, filtres RSVP et en cours, indicateurs agrégés, modes de conférence distincts.
- Coordination partagée : versions publiées canoniques lues et rédigées sur les deux surfaces, confidentialité des brouillons, publication sérialisée et déduplication de la dernière demande identique.
- Salles ERP natives distinctes, réservation interne transactionnelle, exclusion des routes et flux historiques ; connexion et révocation média non activées. QA PostgreSQL ajoutée ; pas de release, fusion, déploiement ni OWNER_E2E.

## 2026-12-11 — v1.29.0 — Meetings & Collaboration 2.0 #1270 (candidat)

- Première intégration ERP/groupe : sélection des groupes internes gérés ou création privée avec invitations en attente ; migration additive. Réponse individuelle aux invitations, liens profonds, présences déclarées explicitement, registre de groupe et projection des comptes rendus publiés. Garde atomique de connexion aux appels existants.
- Périmètre incomplet, aucune fusion ni release ; contrôles DB, CI, navigateur et OWNER_E2E requis. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

## 2026-12-11 — Meetings & Collaboration 2.0 #1270 (candidat non livré)

- Première tranche : le lecteur IA ne restitue que le dernier compte rendu publié et daté, sans exposer le champ de compatibilité pouvant contenir un brouillon. Les anciennes réunions sans version publiée ne sont pas modifiées ; le compte rendu est indisponible à l'IA.
- Huit lots restant à certifier, aucun changement UI, migration, entitlement ou déploiement. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

## 2026-12-11 — v1.28.3 — Hotfix #1268 (candidat)

- Contacts acceptés : conversation directe privée canonique globale, sans modifier les groupes internes.
- Accusés de livraison explicites et lecture des bulles visibles pour les conversations de contacts; liens profonds et garde des participants renforcés.
- Migration additive, recette isolée à deux comptes, réconciliation historique contrôlée.

## 2026-12-11 — v1.28.2 — Hotfix #1266 (candidat)

- Lanceur partagé : largeur adaptative au conteneur, mots indivisibles, libellés complets et couleurs existantes.
- Catalogue ERP : accès direct aux modules autorisés, groupes et sous-groupes Finance visibles, accès RH canonique, recherche, favoris et retour préservés.
- Relations avec les entreprises : suppression de l’en-tête redondant, guide déplacé dans l’en-tête partagé, actions et consentements conservés.
- QA historique adaptée au nouveau DOM; tests Chromium/WebKit des mots entiers, destinations et débordements. Aucune migration ni modification de permission.

## 2026-12-11 — v1.28.1 — Hotfix #1264 (candidat)

- Hub des modules : groupes autorisés directement visibles, icônes compactes multicolores, légendes et séparateurs; aucun accordéon ni emplacement fictif. Les liens, conditions d’accès et le registre restent canoniques.
- Retour mobile : dock de fermeture local des sections plein écran, safe areas iOS, retour contextuel accessible en bas à gauche et navigation primaire conservée sur les pages ordinaires. Desktop inchangé.
- Aucun changement Prisma, API, entitlement ni déploiement depuis la branche. Recette propriétaire et CI requises; voir `docs/HOTFIX_1264_MOBILE_NAVIGATION.md`.

## 2026-12-09 — v1.28.0 — Studio privé #1258 (candidat)

- Incrément 1 : édition par blocs (déplacement/duplication), signature textuelle des présentations dans le PPTX natif, formulaires privés e-mail/heure/choix multiples, aide et progression.
- Incrément 2 : BI privée des sessions de caisse avec filtre boutique vérifié, agrégats canoniques, provenance et export enrichi ; tests PostgreSQL et HTTP.
- Incrément 3 : adaptateurs Studio CRM prospect et budget DRAFT confirmés, services canoniques transactionnels, reçu et correction de la double publication du budget ; preuves QA PostgreSQL.
- Incrément 4 : rapport des achats canonique via Studio avec période UTC inclusive, devise, contrôle des sources dans la transaction, confirmation et reçu ; événement de génération unique.
- Voir docs/changelog/2026-12-09-studio-1258-candidate.md. Périmètre #1258 non clôturé, aucun déploiement.

## 2026-12-09 — v1.27.4 — Vérité des releases IA #1259 (candidat)

- Distingue build candidat, release Production confirmée et notes historiques ; la confirmation repose sur version et SHA complets, pas le seul numéro de package.
- Réconciliation de 197 notes historiques et 73 releases officielles. Les limites métier restent visibles et aucun accès opérationnel n'est déduit des notes.
- Publication native : lecture unique des références Git par préfixe, délai maximum des requêtes et refus explicite si la lecture des tags échoue.

## 2026-12-09 — v1.27.3 — Hotfix #1252 (candidat)
> Statut historique — note incluse dans la release Production v1.27.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.27.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Studio compact, reprise privée des brouillons, formatage multi-paragraphes et tableur interactif.
- Recherche ERP privée à dix sources, projections financières autorisées et Radar à la demande.
- Profils métier en lecture seule et confirmation explicite : tâche personnelle, brouillon de demande et réunion physique sans invités.
- Dictionnaires FR/EN partagés pour la confirmation, le Radar et la recherche ERP ; toasts métier, filtre d’affichage par devise/effectif et export CSV correspondant.
- Formulaires : bornes numériques exactes, dates minimales/maximales et longueur maximale facultative, rétrocompatibles.
- Vérification transactionnelle des droits, de l’expiration, de l’idempotence et du reçu ; aucun paiement, notification ou soumission automatique.
- Candidat non certifié intégralement : autres adaptateurs et fonctions avancées selon le périmètre #1252, CI distante et OWNER_E2E obligatoires.

## 2026-12-08 — v1.27.2 — Hotfix #1255 (candidat)
> Statut historique — note incluse dans la release Production v1.27.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.27.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.
- Stabilisation du rail de conversations, scroll indépendant, pied de menu séparé et retour ERP.
- Mode immersif mobile, compositeur compact en bas et actions rapides repositionnées.
- QA1255 : données volumineuses, huit largeurs, scroll et géométrie.
- Aucun changement métier ou migration. OWNER_E2E obligatoire.

## 2026-12-08 — v1.27.1 — Hotfix #1253 : harnais IA Assistant Entreprise (candidat)
> Statut historique — note incluse dans la release Production v1.27.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.27.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Sidebar de conversation rétractable sur desktop, menu mobile via Dialog partagé, navigation persistante entre Chat, Sources, Historique, Usage et Paramètres.
- Accueil conversationnel avec composer canonique centré et suggestions existantes ; aucune nouvelle capacité IA.
- Paramètres par catégories, politique lisible, état lecture seule, contrôles accessibles, annulation et sauvegarde ; Radar séparé, consentement et lecteurs existants conservés.
- Aucun changement de route, Prisma, entitlement, RBAC ou moteur. Recette navigateur et validation propriétaire requises.

## 2026-12-06 — v1.27.0 — Enterprise Intelligence & AI Studio Premium (candidat en développement)
> Statut historique — note incluse dans la release Production v1.27.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.27.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Certification (candidat)
- Correction de la fixture UX-06 : compte ERP autorisé, session réelle, refus explicite du non-membre, limites visuelles et WCAG inchangées.

### BI commerciale (candidat)
- Traçabilité financière IA Retail : six métriques canoniques indépendantes, droits exécutifs et modules source, snapshot transactionnel ; aucun total combiné artificiel.
- Clôtures magasins IA : filtres boutique/devise/dates du registre, compteurs par statut et écarts approuvés séparés par signe, devise et type de compte.
- Mobile Money et Télécom : filtres boutique, devise et dates civiles, droits et agrégats sur un instantané unique ; types d’opérations Mobile Money séparés et principal distinct du revenu.
- Filtres IA CRM et devis/commandes par devise et dates civiles dans le fuseau de l’entreprise ; aucune somme exploitable sans devise, identité d’exécution liée à la session.
- Agrégats IA CRM, devis et commandes sur toutes les lignes filtrées, par devise et statut ; montants des devis et commandes séparés, sans assimilation au chiffre d’affaires. Compteurs globaux et filtrés distincts.

### Sécurité (premières tranches)
- Instantané transactionnel commun des droits, détails et agrégats des créances/paiements IA ; masquage des références de comptes historiques et vérification de l’identité Finance/Comptabilité.
- Lectures IA Retail, Stock, Sites, Créances et Paiements : périmètres autorisés appliqués aux données et aux agrégats.
- Quantités de stock en décimal exact ; limites des détails et couverture des totaux explicites.
- Lectures financières globales indisponibles pour les opérateurs à périmètre boutique tant que leurs projections spécifiques ne sont pas certifiées. Aucun montant fictif ni zéro de substitution.

### Studio et décision (candidat)
- Imports CSV et XLSX dans le brouillon privé, export CSV par feuille depuis une version enregistrée et export XLSX natif du classeur.
- Radar d’entreprise à la demande avec consentement administrateur, cinq lectures ERP et périmètre de résultat visible.

Le suivi du périmètre et des preuves est documenté dans [le dossier du hotfix #1246](HOTFIX_1246_ENTERPRISE_INTELLIGENCE_STUDIO.md).

## 2026-12-05 — v1.26.0 — Mémoire volontaire (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Note personnelle ou professionnelle privée, consultable, modifiable et supprimable, avec insertion explicite dans un brouillon vide.

## 2026-12-05 — v1.26.0 — Partage de versions (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Partage explicite d’une copie textuelle enregistrée dans un groupe privé admissible, avec contrôle des destinataires et journalisation.

## 2026-12-05 — v1.26.0 — Présentations (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Studio de diapositives textuelles versionnées et export PowerPoint natif éditable.

## 2026-12-05 — v1.26.0 — Tableaux éditables (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Modifiez les cellules, en-têtes et lignes des tableaux structurés directement dans le Studio, puis enregistrez une version et exportez-la en Excel.

## 2026-12-05 — v1.26.0 — PDF et édition assistée (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Export PDF textuel paginé, barre de mise en forme et aperçu, comparaison de couverture des recherches publiques.

## 2026-12-05 — v1.26.0 — Recherche entreprise et exports (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Recherche publique contrôlée dans le Studio Entreprise, Word natif éditable et export Excel des tableaux structurés sauvegardés.

## 2026-12-05 — v1.26.0 — Recherche publique structurée (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Le Studio personnel propose deux recherches publiques confirmées, avec résultats réels du gateway Brave, états partiels et rapport éditable à enregistrer. Les extraits ne sont pas des faits vérifiés.

## 2026-12-05 — v1.26.0 — Sources et preuves (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Consultez les références documentaires associées à une réponse de l’assistant Entreprise dans le Studio : versions concordantes ou modifiées, dates de vérification et sources indisponibles selon vos droits actuels.

## 2026-12-05 — v1.26.0 — Mes collaborateurs (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Corrigé
- Édition multiligne des messages avec aperçu et conservation des marqueurs, éditeur visuel lorsque la conversion est fidèle. Images jointes affichées directement dans le fil, agrandissement et réessai, sans exposer les médias à des utilisateurs non autorisés.

## 2026-12-05 — v1.26.0 — Hotfix 3 (candidat)
> Statut historique — note incluse dans la release Production v1.26.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.26.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Ajouté
- Studio de documents privé : depuis une réponse enregistrée de chaque assistant, créer une copie de travail textuelle, enregistrer des versions et relire/exporter une version en Markdown, texte ou JSON. L'historique source demeure intact.

## 2026-12-05 — #1244 Livraison essentielle (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Compositeur des assistants à hauteur adaptative et réutilisation d'une question enregistrée comme nouveau brouillon modifiable, sans écraser l'historique. Sélecteur calendrier déterministe et recette navigateur étendue.

## 2026-12-05 — #1244 Réconciliation manuelle de l’historique (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Les deux assistants distinguent arrêt local, fin confirmée et état inconnu ; une relecture explicite de l'historique évite un renvoi automatique. Garde des réponses tardives, libellés FR/EN. Pas de garantie de reprise fournisseur durable.

## 2026-12-05 — #1244 Stabilisation calendrier et recette navigateur (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Validation des dates civiles sans conversion naïve UTC ; tests limites grégoriennes. Ajout d'une recette navigateur authentifiée des dix widgets dans les deux assistants avec données synthétiques isolées. Certification réelle encore requise.

## 2026-12-05 — #1244 Rich Response Engine v2 (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Calendrier mensuel avec sélection de date locale, diagrammes linéaires, comparateurs multicritères, formules MathML bornées et aperçus de texte repliables. Dix types de présentation en lecture seule au total, sans mutation ni promesse d'action.
- Tests de calendrier et de schémas étendus, langues FR/EN. CI et OWNER_E2E requis.

## 2026-12-05 — #1244 Rich Response Engine v1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Rendu partagé des blocs de présentation IA bornés : KPI, graphiques en barres signés, tableaux défilants, chronologies et alertes. Données en lecture seule, vérification à la source explicite, Markdown historique conservé ; aucune action ou agrégation automatique.
- QA de validation et sécurité ajoutée ; CI et recette navigateur des deux assistants requises. Les autres types de widgets et fonctionnalités du Hotfix 2 restent ouverts.

## 2026-12-05 — #1244 Protocole de réponse assistant v1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Négociation NDJSON versionnée pour les deux harnais, delta textuel inerte et terminal serveur après persistance/audit, compatibilité text/plain. Flux incomplet, événement invalide, interruption et échec ne sont plus traités comme une fin normale par le lecteur v1.
- QA protocole renforcée. CI et recette authentifiée requises ; reprise durable, variantes, multimodal et widgets restent en développement.

## 2026-12-05 — #1244 Mes collaborateurs : composer et tableaux (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Actions dans le flux normal sans superposition, formatage repliable, saisie d'une ligne puis croissance à 144px maximum et scroll interne. Tableaux à largeur intrinsèque défilant dans la bulle.
- QA #295 et Rich Messenger renforcées. CI et OWNER_E2E requis. Version candidate 1.25.0 (SemVer de la PR feat), sans livraison Production.

## 2026-12-05 — #1244 harnais interactifs IA (DRAFT)
> Statut historique — note incluse dans la release Production v1.25.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.25.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Ouverture du Hotfix 2 : lecteur UTF-8 commun aux deux assistants, arrêt local explicite du flux via AbortController, conservation des réponses partielles et brouillons mémoire par conversation. L'arrêt client ne constitue pas un accusé de cancellation serveur ; une relecture de l'historique peut être nécessaire. Aucun stockage navigateur durable des prompts.
- Première tranche en cours de certification ; protocole d'événements typés, moteur de widgets interactifs, multimodal, variantes, reprise et certification complète restent dans #1244.

## 2026-12-05 — #1243 reçu de session navigateur (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- La connexion UI réelle réussit sur `05bb2878`, mais Chromium libère sa réponse lors de la navigation. La recette exige maintenant une session enregistrée courante via le GET serveur protégé après navigation, sans simuler la connexion ni changer la sécurité.
- Isolation du budget Redis jetable entre les tests ERP (onze connexions au total, huit autorisées par IP/fenêtre), avec gardes CI/loopback/base/organisation/jeton strictes ; aucun changement de la limite du produit ni des données métier.
- Alignement de la recette département sur les noms accessibles avec aides et vérification de l'ouverture automatique du détail après création, avant de conserver le parcours liste → détail → désactivation.

## 2026-12-05 — #1243 alignement de la recette ERP sur la connexion sécurisée (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Après réussite de Rich Messenger, Time et des lectures ERP sur `935f3077` (run 47532631080), correction du helper historique : identifiants complets, découverte explicite des espaces, choix de l'espace et vérification du reçu de connexion. Aucun comportement produit ni contrôle de sécurité modifié ; nouvelle CI requise.

## 2026-12-04 — #1243 recette native IA (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Ajout de tests d'intégration réels Time MCP et lectures ERP natives, reçus PostgreSQL, isolation, outils désactivés et séparation des devises ; preuve de synthèse fournisseur et Brave live distincte.

## 2026-12-04 — #1243 correction du build de recette (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Alignement du build navigateur authentifié sur le contrat CI Quality déjà obligatoire (8 GiB, non-duplication TypeScript/ESLint), après OOM du checker à 6 GiB. Aucun test fonctionnel retiré.

## 2026-12-04 — #1243 formules bornées (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Formules MathML à grammaire fermée, bouton d'insertion et recette enrichie. Aucun moteur LaTeX complet.

## 2026-12-04 — #1243 brouillons privés (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Sauvegarde/restauration/suppression explicites du texte par membership, migration additive, conflit de version et contrôle d'accès, test navigateur étendu.

## 2026-12-04 — #1243 durcissement de la recette (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Contrat transversal de non-rejeu étendu aux sites d'exécution autorisés, lecture de risque Télécom incluse et réduction des lectures répétées. Validation CI requise.

## 2026-12-04 — #1243 édition visuelle (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Mode visuel restreint dans la primitive RichTextEditor existante, conversion textuelle bornée et confirmation explicite, sans persistance HTML. Recette navigateur étendue.

## 2026-12-04 — #1243 recette navigateur (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Ajout de la recette Rich Messenger authentifiée sur tenant synthétique et branchement au job CI existant pour les PR collaboration. Aucun résultat E2E affirmé.

## 2026-12-04 — #1243 tranche 6 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Palette textuelle limitée et collage enrichi conservateur via template inerte, fallback texte. Aucun changement de seuil de performance stock.

## 2026-12-04 — #1243 tranche 5 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Soulignage, surlignage, checklist, annuler/rétablir ; durcissement des recherches Brave et de la détection horaire. Recette et certification encore nécessaires.

## 2026-12-04 — #1243 tranche 4 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Aperçu partagé avec le rendu des messages, éditeur visuel borné de tableaux et validation de taille, numérotation conservée. Le moteur d'édition riche complet et la certification restent à terminer.

## 2026-12-04 — #1243 tranche 3 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Reçus structurés des lectures planifiées, QA de non-rejeu renforcée ; brouillons par discussion, rejet des résultats obsolètes et commandes titres/listes/citations/code. Certification en attente.

## 2026-12-04 — #1243 tranche 2 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Plan initial de lectures métier autorisées pour les diagnostics de risque, commandes de mise en forme et collage TSV borné, corrections de récupération réseau entreprise et collaboration. Recette complète toujours requise.

## 2026-12-04 — #1243 Conversational Experience, fondations (DRAFT, candidat v1.24.9)
> Statut historique — note incluse dans la release Production v1.24.9 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.9 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Première tranche : reconnaissance d'une question d'actualité publique, récupération de l'état du chat après une interruption réseau, rendu conservateur de tableaux et emphases dans les messages existants. Pas de migration, pas de nouveaux droits, pas de certification live. Hotfix 1 incomplet ; voir le contrat conversationnel.

## 2026-12-04 — HEALTH-01 #1237 (v1.24.8 candidate)
> Statut historique — note incluse dans la release Production v1.24.8 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.8 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Garde de révision atomique des demandes et actions de laboratoire, relations patient-consultation-dossier cohérentes avant prélèvement, conflits 409 et recette PostgreSQL isolée. Historique de corrections et formulaires obsolètes restent #1236.

## 2026-12-04 — HEALTH-01 #1234 (v1.24.7 candidate)
> Statut historique — note incluse dans la release Production v1.24.7 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.7 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Ferme les projections imbriquées trop larges du laboratoire, masque les réponses de mutation et exclut les affectations suspendues des permissions médicales. Aucune migration ni activation externe ; CI et recette propriétaire requises.

## 2026-12-04 — #1212 lot 2D.4b.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Factorise et renforce la preuve des acquisitions historiques indépendantes pour préparer la relecture après expédition ; aucune nouvelle activation.

## 2026-12-04 — #1212 lot 2D.4a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Étend le premier parcours FX aux dettes de charges indépendantes, sous preuve immuable et contrôle de concurrence.

## 2026-12-04 — #1212 lot 7 / 2D.3u (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Valorisation historique FX visible dans le préflight, la version soumise et l'historique autorisé.

## 2026-12-04 — #1212 lot 2D.3t (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Correction du champ obligatoire `createdByUserId` dans la fixture du fournisseur indépendant ; aucune assertion modifiée.

- Projection du taux historique et recette de réservation, isolation et reprise des opérations financières après rapprochement FX.

## 2026-12-04 — #1212 lot 2D.3s (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Recette FX isolée et validation immuable des conditions historiques par l'approbateur.

## 2026-12-04 — #1212 lot 2D.3r (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Correction de chronologie du retour FX le jour de réception et ajout du scénario réel de rapprochement historique.

## 2026-12-03 — #1212 lot 2D.3q (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Retour fournisseur FX : préflight, décision et dispatch avec autorité historique dans la transaction canonique (premier cas isolé).

## 2026-12-03 — #1212 lot 2D.3p (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Préservation des périodes ouvertes et de la configuration comptable historique pendant rapprochement FX.

## 2026-12-03 — #1212 lot 2D.3o (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Garde des écritures intercalaires intersectant les comptes et dimensions historiques d'un retour fournisseur FX expédié.

## 2026-12-03 — #1212 lot 2D.3n (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Protection de la réévaluation de clôture pendant le rapprochement FX d'un retour expédié.

## 2026-12-03 — #1212 lot 2D.3m (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Garde des engagements de stock et message contextualisé en attente de rapprochement historique FX.

## 2026-12-03 — #1212 lot 2D.3l (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Garde canonique des mouvements physiques d'un article en attente d'avoir FX historique, sans modifier les soldes ni le rejeu.

## 2026-12-03 — #1042 concurrence de préparation facture (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Retry transactionnel borné à cinq tentatives, délai progressif ; refus métier inchangés. Nouvelle CI requise.

## 2026-12-03 — #1212 lot 2D.3k (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Préparation du préflight historique FX pour la décision indépendante ; lecture seule, refus des intentions divergentes ou concurrentes.

## 2026-12-03 — #1212 lot 2D.3j (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Protection de la dette contre une allocation intercalaire pendant la réconciliation FX ; projection et mutation partagent la capacité canonique. Aucune activation.

## 2026-12-03 — #1212 lot 2D.3i (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Préflight FX : rejet anticipé des journaux inversés ou ambigus et dimensions analytiques non prises en charge par la preuve durable ; QA étendue, aucune activation.

## 2026-12-03 — #1212 lot 2D.3h (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Raccordement de l'avoir FX au moteur comptable canonique et contrôle final de l'allocation, du journal et des projections avant réconciliation. Préflight et certification restent nécessaires.

## 2026-12-03 — #1212 lot 2D.3g (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Bridge de préparation de l'avoir fournisseur FX à partir de preuve durable, paire fournisseur/GRNI et snapshot historique immuable. Pas d'activation.

## 2026-12-03 — Correctif TS7022 #1212

- Typage Prisma explicite du snapshot historique post-dispatch ; contrôles inchangés.

## 2026-12-03 — #1212 lot 2D.3f (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Preuve physique et décision immuable post-dispatch FX ; harmonisation du périmètre isolé au gel de la preuve, sans activation utilisateur.

## 2026-12-03 — #1212 lot 2D.3e (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Lecture durable de la preuve multidevise de l'avoir après expédition : snapshots, facture, mouvement et trois journaux, périmètre comptable isolé. Aucune activation.

## 2026-12-03 — #1212 lot 2D.3d (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Raccordement interne du taux historique d'expédition au writer canonique avec preuve transactionnelle et snapshot d'événement ; refus générique FX et période ouverte. Correction du fixture de remapping.

## 2026-12-03 — #1212 lot 2D.3c (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Adaptateur interne de préparation du posting de retour fournisseur multidevise, à partir du taux historique gelé et des preuves de source. Aucune activation de mutation.

## 2026-12-03 — #1212 lot 4B.2 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Validation civile canonique de la date de correction et test d'intégration du calcul de solde daté, sans changement de la gate #670.

## 2026-12-03 — #1212 reprise QA #324 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Espacement canonique de la déclaration d'action dans l'interface historique ; aucune assertion retirée.

## 2026-12-03 — #1212 lot 4B.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Rapprochement borné des corrections de remboursements erronés de même date comptable, avec preuve canonique et garde maintenue pour les inverses hors périmètre.

## 2026-12-03 — #1212 reprise QA i18n (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Catalogue central FR/EN des corrections bancaires et gate #324 étendue aux capacités et aux traductions des deux workspaces.

## 2026-12-03 — #1212 lot 3A.6 / 4 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Protection croisée des rapprochements et des preuves de contrepassation fournisseur : paiement, mouvement et deux journaux ; pas de mutation des historiques.

## 2026-12-03 — #1212 lot 3A.5 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Interface de correction bancaire FR/EN dans les deux workspaces, capacité indicative serveur et politique step-up centrale ; test statique conservé et renforcé.

## 2026-12-03 — #1212 lot 3A.4 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Action dédiée de correction d'un remboursement fournisseur bancaire via la transition sécurisée des paiements, avec step-up et recette HTTP/PostgreSQL étendue.

## 2026-12-03 — #1212 lot 3A.3b (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Transaction interne d'inverse bancaire, preuve historique avant restauration de capacité, protection des journaux, replay exact. Pas d'API activée ; certification requise.

## 2026-12-03 — #1212 lot 3A.3a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Préparation interne de l'inverse bancaire : verrous, approbation, site, période, capacité et projection exacte ; aucune mutation activée.

## 2026-12-03 — #1212 reprise CI (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Sessions authentifiées par tenant réutilisées dans les scénarios isolés ; conserve le rate limiter réel et toutes les assertions.

## 2026-12-02 — #1212 reprise CI (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Corrige les fixtures #1228 et sectorielles de rappel, conserve les contraintes et ajoute une régression de rappel par couple article/lot.

## 2026-12-02 — #1212 lot 3A.2 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Preuve historique de contrepassation bancaire : journal opposé, trésorerie, événement de paiement et séparation des acteurs. QA ajoutée ; aucune mutation ni libération de capacité activée.

## 2026-12-02 — #1212 correctif CI qualité (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Résolution de l'alias quantity-display dans le VM de QA rappel ; assertions conservées. CI requise.

## 2026-12-02 — #1212 lot 3A.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Preuve source partagée du remboursement bancaire et prérequis interne de contrepassation, lecture seule et QA négative. Aucune mutation activée ni migration.

## 2026-12-02 — #1212 lots 6H / 7 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Registre des lots : cohérence des rappels, filtres et métriques, quantités historiques exactes et unité, export enrichi, garde des modifications et recettes HTTP. Aucune migration.

## 2026-12-02 — #1212 lot 6G / 5 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Exclusion des familles de lots rappelés de la disponibilité, des totaux et des nouvelles allocations, QA et recettes sectorielles ajoutées. Aucune migration.

## 2026-12-02 — #1212 lot 2D.3b.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Liaison du gel FX à la version de soumission et à la décision d'approbation exactes, contrôles de concordance et QA négative. Aucune migration ni activation.

## 2026-12-02 — #1212 lot 2D.3b (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Prérequis interne de gel du taux historique à partir des sources authentifiées et de la demande approuvée, sans nouvelle migration ni activation de posting. QA ajoutée.

## 2026-12-02 — #1212 lot 2D.3a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Contrôles GL indépendants des acquisitions secondaires et aperçu des journaux FX historiques équilibrés, avec contrôle des comptes aux dates des opérations et refus des écarts non prouvés. QA ajoutée, aucune mutation activée ni migration.

## 2026-12-02 — #1212 lot 2D.2b.2b (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Attribution de factures d'achats distinctes sur les comptes collectifs avec preuves de réception et de journal, QA ajoutée. Pas de mutation ni migration.

## 2026-12-02 — #1212 lot 2D.2b.2a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Attribution de dettes distinctes sur compte collectif pour le lecteur FX, avec vérification des sources, snapshots et soldes, QA ajoutée. Lecture seule, aucune migration.

## 2026-12-01 — #1212 correctif QA 2D.2b.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Fixture FX autonome pour éliminer le ReferenceError de la CI, sans modification du moteur métier ni suppression de tests.

## 2026-12-01 — #1212 lot 2D.2b.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Garde de preuve GL isolé pour une acquisition FX intacte, contrôle des dimensions historiques et des lignes supplémentaires sur toutes dates/devises. QA ajoutée, aucune mutation ni migration. CI requise.

## 2026-12-01 — #1212 lot 2D.2a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Preuve transactionnelle initiale des sources FX, garde des écarts GRNI non rapprochés, précision du taux conforme au schéma. QA ajoutée, lecture seule, aucune migration. CI requise.

## 2026-12-01 — #1212 lot 2D.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Plan pur FX de retour fournisseur à coût historique, conservation des bases fonctionnelles et résidus cumulés, QA ajoutée. Pas de posting ni migration, CI à certifier.

## 2026-12-01 — #1212 lot 2C.4b.2b (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Activation des retours successifs après historique achat/perte/retours prouvé ; refus des expéditions non réconciliées et des dépassements physiques/comptables. Recette HTTP ajoutée, aucune migration. CI à certifier.

## 2026-12-01 — #1212 lot 2C.4b.2a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Preuve transactionnelle des retours historiques réconciliés dans le replay achat/perte, avec rapprochement des avoirs et comptes historiques. QA de délégates ajoutée ; pas de mutation nouvelle ni migration. CI à certifier.

## 2026-12-01 — #1212 lot 2C.4b.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Replay chronologique des pertes CUMP et retours successifs sur couche d'acquisition identifiée ; tests ajoutés, aucune mutation activée ni migration. CI requise.

## 2026-12-01 — #1212 lot 2C.4a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Préflight du premier retour fournisseur après perte CUMP prouvée, conservation de la valeur et double borne physique/comptable ; recette HTTP ajoutée, aucun schéma. CI à certifier.

## 2026-12-01 — #1212 lot 2C.3b (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Adaptateur transactionnel de preuve achat/perte CUMP, contrôle des pièces, journaux et approbations avant replay ; QA de délégates ajoutée, aucun posting ni migration. CI à certifier.

## 2026-12-01 — #1212 lot 2C.3a (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Relecture chronologique pure des achats et pertes CUMP, rapprochement indépendant des soldes physiques et des couches comptables ; QA ajoutée. Aucune mutation activée ni migration. CI à certifier.

## 2026-12-01 — #1212 lot 2C.2 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Factorisation du calcul de sortie CUMP et preuve arithmétique d'une allocation historique exacte ; QA ajoutée. Aucun changement de formule de posting voulu, aucun retour après consommation activé ni migration. CI à certifier.

## 2026-12-01 — #1212 lot 2C.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Préflight retour : les couches épuisées de coût différent ne contournent plus la preuve de pool hétérogène ; QA de détection ajoutée, aucun posting ni migration. CI à certifier.

## 2026-12-01 — #1212 lot 2B.4 / 4 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Vérification des comptes et montants historiques de l'avoir avant réouverture du pool hétérogène ; QA positive et négative ajoutée, sans nouvelle migration. CI à certifier.

## 2026-12-01 — #1212 lots 2B.3 / 4 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- QA : preuve historique après le second retour, intégrité du journal et des couches ; contrôle syntaxique anticipé des specs Shop 2. Aucun changement métier ou migration. CI à certifier.

## 2026-12-01 — #1212 lot 2B.3 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Réconciliation résiduelle par couche après retours d'acquisition antérieurs prouvés ; ventes, pertes et transferts restent exclus. QA et HTTP/DB à certifier.

## 2026-12-01 — #1212 lot 2B.2 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Premier retour d'acquisition identifié dans un pool hétérogène intact, preuve physique et comptable de toutes les couches. Aucun coût moyen de consommation appliqué au retour d'achat ; pools consommés toujours refusés. CI à certifier.

## 2026-12-01 — #1212 lot 2B.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Preuve historique de conversion d'un journal à partir du snapshot canonique, sans taux courant ; corrections de la recette précédente. Aucun retour multidevise activé. CI non certifiée.

## 2026-12-01 — #1212 lot 2A (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Preuve des bases historiques de valorisation : contrôle des journaux et des montants transactionnels/fonctionnels à taux unitaire, non-contrepassation, QA négative. Aucun FX activé ; CI non certifiée.

## 2026-12-01 — #1212 lot 1H.3 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Créances successives sur lots frères d’une même ligne de réception prouvée ; contrôle des journaux de valorisation et des coordonnées physiques distinctes. Recette HTTP/DB étendue et QA négative. CI non certifiée.

## 2026-12-01 — #1212 lot 1H.2 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Créances successives sur une même réception : preuve cumulée des montants reconnus, même après règlement, et distinction entre avoir TTC et réduction de dette. Recette HTTP/DB et QA renforcées ; CI à certifier.

## 2026-12-01 — #1212 lot 1H.1 (DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Refus des retours sur dette réservée par compensation et contrôle du compte d’avance pour chaque allocation historique. Message FR/EN, QA de non-mutation, contrôle des montants invalides et preuve de deux allocations historiques d'un même paiement. Aucun schéma modifié ; CI globale non certifiée.

## 2026-12-01 — #1212 reprise Inventory & Lot Traceability 2.0 (candidat v1.24.6, DRAFT)
> Statut historique — note incluse dans la release Production v1.24.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Réconciliation ciblée de la PR #1215 (140 commits historiques, 101 commits de retard) sur main f7213bbc ; conservation des quantités commerciales et conversions exactes, des totaux filtrés Finance, du registre canonique de posting et des qualifications d'écart caisse.
- Réintégration des preuves fournisseur, créances, remboursements, compensations/inverses et alertes/gardes globales de rappel de lot ; six migrations additives reprises sans modification des migrations historiques.
- Tests QA et E2E historiques réintégrés sans suppression de couverture ; adaptation des points de jonction à main. Nouvelle CI obligatoire, aucune preuve historique transférée au nouveau SHA.
- Restent les réserves métier des huit lots (multi-origines, FX, valorisation, fiscalité, contrepassations hors compensation, rapprochement, secteurs, UX/exports et recette globale). Aucun OWNER_E2E final ni déploiement. Voir docs/HOTFIX_1212_INVENTORY_FINAL_COMPLETION.md.

## 2026-11-25 — HOTFIX #1228 — Data Intelligence & Consistency 2.0 (v1.24.5 candidate DRAFT)
> Statut historique — note incluse dans la release Production v1.24.5 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.5 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Transferts valorisés. Une couche au coût total conserve la valeur exacte du stock au départ, pendant le transit et à la réception. Les écritures utilisent cette valeur enregistrée.
- Ventes. Un devis peut utiliser un conditionnement catalogue versionné. La commande et ses livraisons gardent l’unité commerciale et les réservations sortent la quantité correspondante en stock.
- Achats. La commande et la réception conservent l’unité du fournisseur. Les lots et mouvements utilisent l’unité de stock et le facteur catalogue enregistré sur la ligne de commande.
- Valorisation. Une réception existante peut être valorisée au coût total justifié. Lorsque le taux unitaire arrondi ne restitue pas le montant, les sorties et retours Retail répartissent la valeur enregistrée. Le journal, la valorisation courante et l’historique vérifié utilisent cette valeur.
- Factures fournisseurs. Le rapprochement compare les quantités, le prix et la taxe par ligne de commande dans la réception sélectionnée. Le détail présente les écarts et les lignes sans correspondance.
- Commandes clients. Une unité catalogue modifiée est signalée avant toute réservation ou livraison d’une ligne dont l’unité d’origine est enregistrée.
- Budgets. Les totaux du registre et des exports distinguent la devise, le statut, le scénario et la version. Les positions affichées reprennent les engagements restants et les dépenses approuvées du détail.
- Facturation médicale. Recherche, dates et statuts filtrés côté serveur. Montants séparés par devise et statut sur toutes les pages, et exports du registre limités aux colonnes financières autorisées.
- Devis et commandes directes. Calcul décimal des montants et cohérence entre les montants des lignes et ceux du document, y compris lorsqu’un centime suit une ligne de montant élevé.
- SYSCOHADA. Empreinte de l’édition signée et aperçu du candidat marchandises dans la mise en service comptable. La comparaison indique les conflits de codes et l’historique comptabilisé ou contrepassé de l’entreprise.
- Stock. Les transferts peuvent utiliser une conversion catalogue versionnée. La quantité saisie et la quantité de stock restent accessibles depuis la demande jusqu’à la réception.
- Comptabilité. Les lignes du grand livre, de la balance et du détail conservent les fractions de la devise fonctionnelle à l’écran.
- Caisse. Compteurs toutes pages, flux exacts par devise et écarts des clôtures validées. Scopes général autorisé, filtres actifs et page, avec colonnes d’export concordantes.
- Grand livre. Recherche des désignations et codes du catalogue pour les libellés stock historiques reconnus. Les totaux exacts de débit et de crédit suivent la recherche toutes pages et la devise fonctionnelle. Les écritures conservent leur libellé enregistré.
- Télécom. Le registre et les exports utilisent les mêmes ventes, coûts opérateur et marges, groupés par devise et statut dans le périmètre boutique autorisé. Les lignes conservent la précision décimale et masquent les téléphones.
- Mobile Money connecté. La caisse, le float, la session et les soldes sont vérifiés avant la transmission à l’opérateur. Une référence rejouée reste liée au même caissier et à la même opération.
- Contrepassations Mobile Money et change. Les mouvements de caisse et de float et l’écriture de contrepassation sont enregistrés ensemble. Un refus comptable annule toute la tentative.
- Confirmation Mobile Money connectée. La réponse distingue une confirmation de l’opérateur d’un enregistrement local encore en attente. La reprise utilise la demande confirmée et ne renvoie pas l’opération à l’opérateur.
- Trésorerie. L’historique affiche et exporte le solde opérationnel vérifié d’un compte à la date demandée, dans le fuseau de l’entreprise. Le solde est indiqué comme indisponible si l’historique ne permet pas de le confirmer.
- POS. Le pas de saisie des quantités suit l’unité du produit. L’aperçu tarifaire, la vente et la préparation de facture refusent les fractions incompatibles avant tout mouvement de stock.
- Reprise des conversions Mobile Money historiques. Le contrôle des deux wallets et la finalisation du journal utilisent la même transaction. Une tentative bloquée conserve le diagnostic, sans rejouer les mouvements.
- Avoirs Retail. Le formulaire de retour et les quantités par lot suivent la précision de l’unité catalogue. Le cumul et la comparaison des lots conservent les micro-unités.
- Immobilisations. Le registre et ses exports distinguent coûts d’acquisition, amortissements comptabilisés et valeur nette comptable par devise et statut. Les totaux nécessitant une vérification sont signalés.
- Clôture magasin. Le rapport journalier lit les mouvements et les quantités dans un même instantané PostgreSQL. Il distingue la page, le résultat filtré et le total de la boutique sans recherche.
- Facturation Retail. Le panier de préparation affiche l’unité du catalogue et conserve la saisie exacte jusqu’à l’aperçu et au brouillon. L’encaissement direct conserve la clé des tentatives en cours.
- Stock : la saisie des transferts, comptages et ajustements suit la précision de l’unité catalogue. Lecture exacte des valeurs historiques et contrôle de la précision du produit lors des conversions.
- Trésorerie : sous-totaux de l’historique par devise, statut et sens, avec comparaison du filtré, du général et de la page. Filtres et synthèses des exports partagent les calculs serveur.
- Dépenses : sous-totaux et exports par devise et statut, calculés dans le périmètre autorisé du registre.
- Paie : compteurs filtrés et montants exacts de brut, primes, retenues et net, groupés par statut et devise dans le périmètre autorisé du registre et de ses exports.
- Achats et réceptions : précision catalogue des formulaires et lots, reliquat exact après réceptions partielles, contrôle de l’unité de la commande et quantités exactes dans l’aperçu A4.

- Suite à l’inspection des captures #1228 : en-tête de registre mobile non comprimé par le compteur/action ; langue active propagée au document et aux notifications globales, intitulés/fermeture cohérents, slogan/footer AppShell FR/EN. Rails d’indicateurs accessibles au clavier et valeurs longues sans perte de chiffres. Assertions navigateur et matrice de 32 captures de quantité maximale ajoutées ; CI/inspection du nouveau SHA requises.

- Stock : physique/réservé/vendable sur toutes les pages, général autorisé et page, par unité ; même calcul FEFO pour lignes et agrégats, lecture RepeatableRead et lots de 200 sans limite silencieuse. Compteurs mouvements/dépôts selon filtres, contexte général distinct. Exports complets avec gardes de cohérence et synthèse générale même pour résultat filtré vide. Fixture 501 articles et seuil de performance ajoutés, CI à vérifier.

- Régression FEFO reproduite à la capacité 21 chiffres : la précision Decimal globale de 20 chiffres pouvait rendre vendable la dernière micro-unité réservée. Contexte physique local de 48 chiffres dans le planificateur, snapshots de réservations/factures/retours, gardes de sortie, réservations, holds et projection stock ; configuration monétaire globale inchangée. Tests de capacité et de non-consommation des holds ajoutés, ainsi qu’un round-trip PostgreSQL vers FEFO.

- Devis, commandes directes et conversion de devis : contrôle serveur groupé des quantités selon la précision 0–6 de l’unité catalogue ; unité effective enregistrée sur les nouvelles lignes. Unité étrangère/archivée et changement d’unité sans conversion vérifiée refusés, historique et replays conservés. Le formulaire de devis et le contrat catalogue partagent maintenant la précision effective, messages FR/EN. Couverture comportementale des sept précisions et scénario API navigateur ajoutés ; nouvelle CI requise.

- Devis, commandes et achats : compteurs et montants selon les filtres serveur, agrégats exacts par devise/statut en lecture cohérente, distinction général autorisé/toutes pages filtrées/page. Affichage FR/EN et synthèse générale dans CSV/Excel/PDF ; refus d'export si un agrégat change entre les pages. Chargement achats protégé contre réponses tardives et annulation ; aucun ancien total présenté comme actuel pendant le chargement ou en erreur. Tests comportementaux ajoutés, certification navigateur du nouveau SHA encore requise.
- Retours Retail/fournisseur : cas historiques de rejet à quatre décimales remplacés par frontière sept décimales et cas positifs six décimales ; garde monétaire minimale conservée. Échecs CI du SHA 825315ef documentés, sans supprimer d'assertion métier.

- Reprise Work : élargissement non destructif de 110 colonnes physiques, capacité entière conservée, garde-fous FEFO/réservations/retours/transferts alignés à six décimales, validation des mouvements et réservations selon l’unité catalogue, arithmétique exacte des soldes et inventaires, suppression d’arrondis à trois décimales en achats/production. Tests unitaires et contrôle PostgreSQL ajoutés ; migration et parcours complets à certifier sur le SHA final.
- La nouvelle fixture PostgreSQL révèle une FK composite stock→catalogue absente physiquement ; une seconde migration ajoute/valide la contrainte déjà décrite dans Prisma. Toute référence historique invalide bloque la validation plutôt qu’être réécrite ; test inter-tenant conservé.
- Audit SYSCOHADA sourcé et fingerprint du guide : distinction achats/variations, CUMP comptable et FEFO physique. Le mapping de sortie 601/311 de la baseline publiée ne suffit pas au schéma de variation d’une marchandise en inventaire permanent ; politique versionnée coordonnée et rapprochement de la pièce utilisateur encore bloquants. Voir `AUDIT_1228_SYSCOHADA_INVENTORY.md` et `MIGRATION_1228_PHYSICAL_QUANTITIES.md`. Aucun changement de journal historique ou activation de référentiel.
- Contrat Design 2.0 normatif, préflight obligatoire, cadrage exhaustif ; précision catalogue sur les trois premières surfaces, agrégat de valorisation par devise et export journalier numérique dans les limites Excel ; libellés de nouveaux postings de stock à partir du catalogue. Enrichissement non destructif des libellés historiques stock dans le grand livre et le détail. Tranches candidates, non certifiées ; autres agrégations, sources de libellés et recette à terminer. Voir `docs/HOTFIX_1228_DATA_INTELLIGENCE_CONSISTENCY.md`.

## 2026-11-25 — HOTFIX #1226 — liaison canonique candidate
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Liaison indépendante d’un écart à une source Financement/Transfert/Paiement confirmée et comptabilisée ; contrôle exact compte/devise/sens/montant/date et de la clé de posting canonique, sans second mouvement ni écriture. Unicité en base, audit, retrait indépendant conditionnel et blocage de la contrepassation d’une source liée. Sources historiques/ambiguës exclues ; certification du nouveau SHA requise.
- Sélecteur et explications FR/EN, capacités de revue par acteur et lien profond vers la source ; compatibilité du lien canonique de transfert. Matrice de captures navigateur ajoutée pour les huit largeurs et les deux thèmes/langues ; une capture rendue reste à inspecter.
- Recette propriétaire actualisée. Intégration Supabase réelle bloquée faute d’environnement isolé ; pas de GO, fusion ou déploiement.
- Le libellé accessible et l’infobulle de fermeture du dialogue partagé suivent la locale canonique. La recette utilise cinq acteurs et un amorçage par session à zéro. Les scénarios réutilisent leurs authentifications réelles pour respecter la limite de connexion, sans désactiver ni réinitialiser cette protection.

## 2026-11-24 — HOTFIX #1226 — tranches H/I candidates
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Répartition contrôlée des fonds d’ouverture, solde individuel POS et Mobile Money, révision de clôture, passation contradictoire et mouvements de garde équilibrés. Non livré.

## 2026-11-24 — HOTFIX #1226 — tranches F/G candidates
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Réservations avant approbation, annulation motivée, contrepassation métier avec mouvement inverse et audit borné en lecture seule. Non livré.

## 2026-11-24 — HOTFIX #1226 — tranche D2 candidate
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Modèle Excel natif et aperçu protégé, contrôles de continuité et de doublons du relevé, prévisualisation paginée CSV/XLSX. Non certifié; pas de production.

## 2026-11-24 — HOTFIX #1226 — tranche D1 candidate
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Allocations partielles et groupées bornées, contrôle des totaux de couverture, proposition exacte avec fuseau métier et affichage du reste. Non certifié ; pas de production.

## 2026-11-24 — HOTFIX #1226 — tranche C2 candidate
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Qualification indépendante et sécurisée d’un écart, correction de comptage, contrepassation historique sous preuve et ajustement atomique d’un écart réel. Historique préservé et lien source exact. Non certifié et non livré.

## 2026-11-24 — HOTFIX #1226 — tranche C1 candidate
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Rétablissement du contrat d'erreur #580, propositions exactes et non ambiguës de rapprochement, confirmation explicite, QA spécifique intégrée aux régressions. Non livré.

## 2026-11-24 — HOTFIX #1226 — tranche B2 candidate
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Garde conservatoire du rapprochement, état jamais rapproché, masquage des références. Rapprochements partiels/groupés, physique et historique à terminer. Pas de livraison.

## 2026-11-24 — HOTFIX #1226 — tranche B1 candidate
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Séparation de la validation du comptage et de la comptabilisation des écarts ; statut à qualifier sans posting automatique. Non livré, workflow de régularisation encore à terminer.

## 2026-11-24 — HOTFIX #1226 — Intégrité financière (v1.24.4 candidate DRAFT)
> Statut historique — note incluse dans la release Production v1.24.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Tranche A : détail comptable et capacités d’action, lien profond, comptage par session et garde de fraîcheur, attribution analytique des écarts.
- Non certifié, travaux de qualification/régularisation/rapprochement et Design 2.0 restant à implémenter. Aucune mutation de données historiques. Voir `docs/HOTFIX_1226_FINANCIAL_INTEGRITY.md`.

## 2026-11-23 — RETAIL #1224 — Reprise guidée des retours historiques et filtrage des factures (candidat DRAFT)
> Statut historique — note incluse dans la release Production v1.24.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Registre POS : filtre des 11 statuts Finance, requête validée au serveur avant pagination, compatible boutique/recherche/dates, FR/EN.
- Indication simultanée du statut de facture et du statut de retour : une facture ISSUED avec retour APPROVED n'est pas considérée comme annulée/comptabilisée.
- Vue « Reprise des retours historiques » : recherche RIR/INV/CN, étapes SUBMITTED→INSPECTED→APPROVED→FINANCE_PENDING→REFUND_PENDING, indication de la prochaine action, boutique et droits cloisonnés, et lien direct vers le circuit existant. Aucun double avoir/paiement ou mouvement de stock.
- File d'analyse en lecture seule : les politiques STANDARD des dossiers existants restent immuables et leurs validations Finance indépendantes ne sont jamais contournées. Stock non livré libéré uniquement au statut COMPLETED ou REFUND_PENDING.
- Tests dédiés QA ajoutés aux Quality Gates. Documentation et matrice C01–C22 : `docs/HOTFIX_1224_RETAIL_HISTORICAL_RETURNS.md`.
- **Non certifié :** E2E et validation propriétaire en attente. Aucune fusion ni production sur cette branche.

## 2026-11-23 — RETAIL #1222 — Politique simplifiée et provenance des avoirs (v1.24.2 candidate, DRAFT)
> Statut historique — note incluse dans la release Production v1.24.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.24.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Nouveau contrat de politique tenant-scoped et interface Administration entreprise FR/EN, modification à rôle propriétaire/admin + step-up et AuditLog ; mode STANDARD conservé par défaut.
- Snapshot par demande et inspection SELF_ATTESTED limitée au demandeur owner/admin/gérant habilité ; validateur désigné et contrôles serveur requis ; migration additive, sans backfill.
- Finance : origine RETAIL liée à la facture et à la demande de retour, suppression de l'action directe Comptabiliser sur ces avoirs et lien vers le dossier RETAIL ; absence de lien signalée sans fabrication de correspondance.
- **Candidat codé, non certifié** : orchestration express atomique NOW (CASH uniquement, remise réelle attestée) ou LATER (dette de remboursement en attente), clôture différée après paiement Finance externe indépendamment confirmé, plafond cumulatif de 100 USD au taux Finance daté, retour de stock/lots et avoir de factures impayées (livrées ou non). Les 33 scénarios E2E et les régressions complètes restent à certifier. PR DRAFT non fusionnable à ce stade ; aucun déploiement.
- QA de politique et zéro-encaissement ajoutée, résultat CI requis.

## 2026-11-17 / 18 — Hotfix stock/lots #1212 — v1.23.4 candidate (DRAFT)
> Statut historique — note incluse dans la release Production v1.23.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.23.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Recette sectorielle #1212 : quatre tenants isolés, sélecteur et lot sans quantité, disponibilité hors périmés/quarantaine, refus références étrangères et absence d'écriture des autorités sectorielles; certification CI à exécuter.
- Logistique #1212 : contraintes responsives du formulaire natif et pagination, recette Playwright du premier lot sans solde, FR/EN clair/sombre, recherche indépendante et absence de quantité/valorisation. CI requise.
- Correctif TypeScript de la présentation de TVA non récupérable optionnelle sur le retour fournisseur; nouvelle CI requise.
- Retour fournisseur TTC sur couche capitalisée isolée et avoir lié : allocation historique HT/TVA/TTC, GRNI TTC sans double crédit INVENTORY, preuve et UI FR/EN, recette de rapprochement PostgreSQL. CI à certifier.
- Capitalisation initiale non récupérable activée dans le posting canonique, sur pool strictement intact; journaux/taxe/coût/dette atomiques. Refus des avoirs/contrepassations génériques et des lectures historiques non prouvées; recette PostgreSQL ajoutée, CI à certifier. Retours TTC et autres cas complexes restent bloquants.
- Primitive interne de capitalisation acquisition : provenance et journaux exacts, période ouverte, compare-and-set de couche et preuve dans la transaction appelante; recette isolée, non raccordée au posting opérationnel tant que les gardes inverses et historiques ne sont pas certifiées.
- 18e migration candidate : preuve de supplément d'acquisition tenant-aware, contraintes HT/TTC exactes et préflight CUMP isolé en lecture seule. Aucun backfill, aucune activation de posting ou de retour non récupérable. CI à certifier.
- Preuve préparatoire de coût non récupérable : calcul TTC exact à partir d'une preuve fiscale historique INPUT_NONRECOVERABLE unique, sans mutation de stock ni activation du retour; QA isolée ajoutée, CI à certifier. #1212 reste bloquant.
- Sélecteur indépendant, garde de politique historique, réceptions et réservations FEFO, factures POS et retours multi-lots; régularisation historique sans changement de valeur.
- Pertes approuvées avec valorisation distincte, contrôle qualité et rappel multisite, traçabilité par mouvements, réception isolée des rappels en transit, registre des retours non revendables et attestation de destruction, filtres et interface enrichie. Onze migrations additives en candidat, dont le registre de garde des retours isolés, le suivi des notifications qualité, la demande de retour fournisseur, ses preuves d'expédition et son rapprochement d'avoir. Recettes commandes ERP et Finance multi-lots vertes sur c7c4e8a uniquement; nouvelle CI et autres certifications obligatoires.
- Régularisations historiques : contrôle préalable des droits effectifs des deux participants au module commun Validations, erreur contextualisée FR/EN, aucune demande inaccessible ni activation automatique. Recette négative sans mutation et preuve CI à renouveler.
- Baseline `4a3d706` : 18/18 workflows CI réussis. Fiche achat : registre de provenance des réceptions physiques (chaque lot réel, quantité reçue, bon, dépôt, dates et qualité), recherche/pagination serveur et double droit Achats/Stocks. Ce registre est en lecture seule, distinct du retour fournisseur et du stock actuellement retournable ; certification du nouveau SHA requise.
- Baseline `4e07ce9` : 18/18 workflows CI réussis. Retour fournisseur : diagnostic en lecture seule sur le lot réceptionné, contrôles Achats/Stocks/Finance, engagement et provenance, rapprochement coût et comptes d'origine, facture comptabilisée et rapprochée. Quantité encore détenue et montant indicatif FR/EN ; aucune mutation ni création d'avoir. Nouvelle recette CI en attente, sortie physique et rapprochement d'avoir non implémentés.
- Retour fournisseur : demande motivée et validation indépendante sur la provenance exacte, coûts et facture d’origine; revue immuable, contrôle des droits, idempotence, unique dossier actif par facture. Fiche achat et Validations FR/EN, lien direct vers la réception. Accord préalable seulement, aucune sortie ni écriture, aucune dette ou avoir modifiés. CI f3fb862 17/18 : fixture corrigée (créateur obligatoire du rôle fournisseur), nouvelle campagne à certifier.
- Correction CI du diagnostic (87f40f5) : la quantité GET utilise désormais le validateur canonique. Moteur interne d'expédition après accord indépendant : retrait physique et couche de coût exacte, journal stock dédié contre réception à rapprocher, preuve et rejeu idempotent. Aucun changement de dette, avoir générique interdit sur expédition. Service non exposé avant rapprochement d'avoir, protection des paiements et recette PostgreSQL ; tests isolés ajoutés, résultats CI à obtenir.
- Baseline `a71b7cd` : 18/18 CI vertes (diagnostic et validation HTTP, moteur d'expédition en QA isolée). Nouveau candidat : expédition et avoir lié FR/EN dans la fiche Achat, dossier rapproché après posting de l'avoir indépendant dans Finance, réserve de dette pour empêcher l'affectation excédentaire de paiement, protection des écritures liées. Exemple de recette HTTP ajouté : 2 unités × 7 = 14, stock 4→2, dette 70→56 seulement après avoir. Nouvelle CI requise ; annulation après approbation, cas complexes et certification finale toujours bloquants.
- Reprise après CI b7a4173 : corrections des dates civiles au fuseau entreprise et collisions lexicales de la recette, visibilité Finance des réserves (listes, détails, exports, lien vers avoir et source), masquage de l'avoir générique. Recette HTTP étendue au rollback sur période clôturée, dispatch concurrent et projections avant/après avoir. Nouvelle certification obligatoire, onze migrations inchangées.
- CI fff158d : deux causes corrigées (espace terminal et signature TS des exports). Retour fournisseur approuvé : retrait motivé avant remise, attestation requise, décision historique conservée, audit et notification, formulaire et affichage FR/EN, possibilité de nouvelle demande sans modifier stock, couche de coût, dette ou journal. Douzième migration additive et recette HTTP ajoutées ; nouvelle certification obligatoire.
- Retour isolé : diagnostic de récupération en lecture seule (preuve de sortie et de valuation comptabilisée, lot et droits de dépôt, plafond de coût historique, refus rappel/péremption/secteur/provenance mixte), présenté dans le registre FR/EN. Aucune expertise signée, réintégration ou reconnaissance comptable à ce stade. Correctif du gate i18n #313 du panneau Validations. Douze migrations inchangées ; nouvelle recette nécessaire.
- Expertise de récupération : treizième migration additive, valeur nette plafonnée au coût d'origine, constat et rapport référencé, attestation physique et décision indépendante sur version immuable, formulaire et registre FR/EN, candidates et lien exact dans Validations. Tests isolés de prudence, indépendance, rejeu et révision périmée ajoutés. Aucune reconnaissance comptable ou remise en stock ; certification PostgreSQL positive requise.
- Récupération des retours : retrait d'expertise approuvée et réintégration atomique après expertise indépendante, avec valeur prudente plafonnée, mouvement et valorisation distincts ; quinze migrations additives candidates. CI f7cc867 : 17/18, échec du concurrent HTTP 500 après une exécution réussie. Correction ciblée des conflits SQLSTATE 40001/40P01 sous Prisma P2010, QA isolée ajoutée ; recette PostgreSQL concurrente inchangée et à certifier. Aucune nouvelle migration pour ce correctif.
- CI 77e7bd8 : recette PostgreSQL/Playwright Shop 2 réussie (récupération 2 unités, valeur 11 USD, journal unique et rejeu), mais QA isolée bloquée par son mock renvoyant 400 au lieu de 409. Utilisation de la vraie erreur métier dans le test, normalisation commune des conflits de verrou entre récupération et destruction, ajout d'une demande de destruction concurrente devant être refusée. Nouvelle certification requise ; aucune migration additionnelle.
- Registre qualité des lots : rail de statuts, exports Excel/CSV/PDF filtrés (1 000 lignes maximum), identité dépôt et dates civiles, drilldown des destructions à attester sur le dépôt et rafraîchissement au retour. Assertions API ajoutées ; CI 8a03f00 interrompue par les nouveaux commits, certification du nouveau candidat nécessaire. Aucune nouvelle migration.
- Registre qualité : filtres de péremption civils exacts ou par intervalle inclusif, bornes optionnelles, erreurs FR/EN, exports et KPI alignés; exclusion explicite des lots non datés sous filtre. Recette HTTP positive/négative ajoutée, à certifier. CI 5aa4120 interrompue par nouvelles pushes (4 réussis/14 annulés). Aucune migration supplémentaire.
- Baseline 2c7abce : 18/18 workflows réussis, dont qualité, migration, build, Shop 2 et comptabilité. Nouveau lot #1212 : remplacement explicite d'un avoir fournisseur rejeté et non comptabilisé, preuve immuable tenant-aware (16e migration additive), nouvelle référence et validation indépendante, garde des références et révisions, historique navigable FR/EN. Stock et dette réservée inchangés jusqu’au posting. Recette PostgreSQL concurrente ajoutée, nouvelle CI obligatoire.
- Baseline 8ccb81d : 19/19 CI réussies, y compris remplacement d'avoir rejeté et migration-diff. Nouveau lot : concurrence paiement fournisseur/expédition, conflits PostgreSQL contrôlés (P2034, P2010/40001/40P01), affectation fournisseur et écriture atomiques, recette HTTP avec vrais paiements et deux achats distincts (57 contre disponible 56 ; limite exacte 56), rollback période fermée. Nouvelle CI requise; seize migrations additives inchangées.
- Baseline 163a2b7 : 19/19 CI réussies, y compris concurrence paiement/expédition et atomicité du journal d'affectation fournisseur. Nouveau lot TVA récupérable standard historique et vérifiée : 17e migration additive, valeur du stock HT distincte de la régularisation fiscale, réserve de dette TTC, avoir et registre INPUT_REVERSAL liés; interface Achats/Validations/Finance FR/EN. Recette 70 HT + 11,20 TVA / retour 14 HT + 2,24 TVA / avoir 16,24 et dette finale nulle, nouvelle CI requise. TVA non récupérable/composée et autres cas complexes hors périmètre.
- Baseline be4af9c : 19/19 CI réussies, TVA récupérable unique certifiée. Nouveau lot : plusieurs applications TVA standard récupérables NET indépendantes (preuve historique par code, somme et snapshots intégralement contrôlés), réserve TTC inchangée. Diagnostic FR/EN spécifique pour TVA non récupérable nécessitant un rapprochement journal/couches CUMP; aucun ajustement historique automatique. Tests multi-taxes et refus non récupérable ajoutés, nouvelle CI obligatoire. Dix-sept migrations inchangées.
- [Périmètre et recette](HOTFIX_1212_INVENTORY_LOT_TRACEABILITY.md). Les six chantiers ne sont pas clos; aucun E2E final, aucune migration de production.

## 2026-11-17 — Hotfix POS RETAIL #1210 — v1.23.3 candidate (OWNER_E2E requis)
> Statut historique — note incluse dans la release Production v1.23.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.23.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Registre des factures : raccourcis vers validation assignée ou émission autorisée, ciblage strict boutique + identifiant + numéro par les files métier serveur.
- Validation : après décision réussie, ouverture de la file d'émission de cette facture uniquement si le serveur confirme le droit d'émettre ; conservation de la séparation des tâches, révision et auto-approbation explicitement accordée.
- Émission : reçu de confirmation et lien vers les encaissements de la facture seulement après lecture canonique confirmant canCollect, checkout actif, statut émis et solde ouvert. Aucun paiement déclenché au clic.
- Aucun changement des routes immuables ROUTES-05A, Prisma, secrets ou permissions enregistrées ; QA ciblée, [contrat et recette](HOTFIX_1210_RETAIL_INVOICE_WORKFLOW_LINKS.md) et contrôle propriétaire avant fusion.

## 2026-11-16 — Hotfix POS factures → Encaissements et Finance/Reports 2.0 #1208 — v1.23.2 candidate (OWNER_E2E requis)
> Statut historique — note incluse dans la release Production v1.23.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.23.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- RETAIL POS : un lien sur chaque facture émise non soldée renvoie à l'encaissement de cette facture seulement si l'utilisateur dispose de `COLLECT_PAYMENT` sur sa boutique ; la liste RETAIL reste figée par ROUTES-05A ; recherche par numéro sur boutiques autorisées puis correspondance stricte ID + numéro en caisse, suivie des contrôles serveur de paiement (entreprise, boutique, statut, solde et affectations).
- Finance 2.0 : rails de statuts tactiles et formulaires guidés Clôture financière, États financiers, Immobilisations ; contexte de valorisation au coût moyen pondéré sans modifier le stock réel ; liens conditionnés par les permissions entre les cinq modules financiers et Rapports.
- Rapports : recherche, statut, dates de génération, pagination et exports premium ; correction des bornes dates civiles pour inclure entièrement le jour local de fin.
- Aucun nouveau moteur comptable, modèle Prisma, secret ou déploiement de branche ; QA contractuelle intégrée à la suite et dossier [runbook + OWNER_E2E](HOTFIX_20261116_RETAIL_INVOICE_FINANCE_DESIGN2.md). Fusion seulement après Quality Gates et `E2E final #PR BON`.

## 2026-11-16 — Hotfix RETAIL P0 #1205 « Clôture magasin » — v1.23.1 candidate (E2E propriétaire requis)
> Statut historique — note incluse dans la release Production v1.23.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.23.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Soumission par coupures** : le décompte d'espèces par quantités prédéfinies CDF/USD et coupure personnalisée remplace la chaîne libre ; total compté et écart calculés immédiatement, justification requise en cas de différence. Les comptes Mobile Money/Clearing conservent leur rapprochement séparé.
- **Design 2.0** : navigation compacte, indicateurs de clôture, formulaires et en-têtes harmonisés, filtres de boutique/date/statut, recherche, pagination côté serveur, export CSV de la page affichée, messages contextuels et responsive FR/EN.
- **Isolement SHOP** : les sections « Reprise de l'historique du Shop » et « Reprises enregistrées » sont masquées dans le RETAIL général ; les API de reprises historiques y répondent aussi 403.
- **Finance et sécurité** : calcul serveur, validation indépendante, audit, idempotence, protection RBAC/multi-tenant, boutique/devise et sessions de caisse conservés. Aucune migration Prisma ni variable additionnelle.
- **Recette** : QA contractuelle `qa:retail-daily-close-design2-1205`, documentation `docs/HOTFIX_1205_RETAIL_DAILY_CLOSE_DESIGN2.md` et matrice `docs/OWNER_E2E_1205_RETAIL_DAILY_CLOSE_DESIGN2.md`. PR #1206 candidate, pas de fusion ni de production avant contrôles CI et `E2E final #1206 BON` du propriétaire.

## 2026-11-16 — Design DTSC 2.0 transversal #1203 — v1.23.0 candidate (E2E propriétaire requis)
> Statut historique — note incluse dans la release Production v1.23.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.23.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Opérations** : 5 workspaces Tâches/opérations, Demandes internes, Validations, Réunions et Workflows harmonisés en Design 2.0 ; densité compacte, KPI colorés, rails de statuts, dates exactes/intervalles, exports CSV/XLSX/PDF appliquant les filtres côté API.
- **Ressources humaines** : 3 modules et leurs sous-registres (collaborateurs/contrats/organisation, horaires/présences/congés/timesheets, paie/périodes) avec status rails et calendriers ; export de métadonnées autorisées, sans bulletin individuel, clauses salariales ou motifs médicaux.
- **Activités entreprise** : demandes paginées côté serveur au-delà de l'aperçu limité aux 80 récentes, statut, recherche, date et export filtré avec contrôle d'organisation/abonnement/rôle ; actions et workflows sectoriels conservés.
- **Gouvernance** : source canonique unique, aucune migration ni variable ; validations indépendantes et séparation paie/paiement inchangées. QA `qa:operations-hr-activities-design2-1203`, guides et `docs/OWNER_E2E_1203_OPERATIONS_HR_ACTIVITIES_DESIGN2.md`.
- **Livraison** : PR candidate sur branche dédiée, aucune fusion ni déploiement Vercel avant Quality Gates vertes et `E2E final #PR BON` du propriétaire.

## 2026-11-16 — ERP communs #1200 — v1.22.0 candidate (attente E2E propriétaire)
> Statut historique — note incluse dans la release Production v1.22.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.22.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Achats et ressources** : refonte DTSC 2.0 des modules Fournisseurs et achats, Sites et entrepôts, Documents, Stocks et logistique. Registres toujours visibles, onglets compacts, KPI à couleurs sémantiques, rails de statuts, dates civiles et exports de registres CSV/Excel/PDF des résultats autorisés.
- **Projets et actifs** : refonte des modules Projets et services, Temps et livrables, Actifs et maintenance. Filtres côté serveur, pagination, exports métier avec statuts, dates, budgets indicatifs, minutes approuvées et actifs sans inventer de sources de vérité parallèles.
- **Impression fournisseur** : copie professionnelle A4 depuis l'historique et la fiche commande pour tous les statuts (brouillon, attente, approuvé, commandé, reçu partiellement, reçu, clôturé, annulé, rejeté), avec avertissements non validé/non exécutable, lignes, taxes, quantités reçues ; protection multi-tenant + RBAC + CSP.
- **Sécurité** : filtres réappliqués par les API au périmètre entreprise/boutique, métadonnées seules dans les exports Documents, aucun accès au contenu privé ni URL signée exportée ; aucune migration Prisma, nouveau secret, écriture Finance ou mouvement de stock déclenché par les exports.
- **Livraison** : nouvelle QA contractuelle `qa:erp-seven-design2-1200`, guides métier et `docs/OWNER_E2E_1200_SEVEN_ERP_DESIGN2.md`. **Pas de fusion ni déploiement avant validation E2E finale.** Limite historique de stock faible paginé et issue #1196 hors scope.

## 2026-11-16 — ERP P1 #1198 — v1.21.0 candidate, attente E2E propriétaire
> Statut historique — note incluse dans la release Production v1.21.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.21.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Hotfix devis** : corrige la `PrismaClientValidationError` `Unknown argument organizationId` dans les nested writes `EnterpriseQuoteItem` et `EnterpriseSalesOrderItem` lors de la création/conversion. La clé tenant est héritée de la relation parente et les contrôles client/catalogue restent obligatoires. QA PostgreSQL réel avec 2 lignes et total 629 100 CDF, transaction volontairement annulée.
- **Tiers, prospects et clients** : KPI colorés, statut actif/inactif, filtres dates, exports professionnels et liens CRM/contrats/devis ; gestion des consentements préservée.
- **Produits et services** : Design 2.0 produits/services, filtres date/statut, prix/SKU/catégorie, imports/templates préservés, exports CSV/XLSX/PDF ; stock, lots et péremptions exclusivement dans le module Stock.
- **Prospects et opportunités** : pipeline et statut par étape, recherche du client canonique, dates, export des prospects et opportunités avec devise, probabilité et suivi.
- **Contrats commerciaux** : 8 statuts pilotés par le serveur, dates de création, exports contrat/contrepartie/échéance/version, validation indépendante et pièces privées préservées.
- **Télécom & forfaits** : historique paginé et filtré par serveur et non échantillon dashboard, dates de recharge, statuts, exports opérateur/coût/marge par devise, téléphone masqué, sans nouveau posting Finance.
- **Sécurité et livraison** : filtrage tenant/RBAC et 1000 lignes max par export ; composant de filtre partagé Design 2.0 ; aucune migration, nouvelle variable ou double comptabilité. Documentation `docs/ERP_COMMERCIAL_DESIGN2_1198.md`, scénario `docs/OWNER_E2E_1198_COMMERCIAL_DESIGN2.md`. **Issue #1196 stock non Retail maintenue hors scope.** Pas de merge ni production avant E2E final BON et Quality Gates vertes.

## 2026-11-16 — ERP Ventes #1195 — v1.20.0 candidate (E2E propriétaire requis)
> Statut historique — note incluse dans la release Production v1.20.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.20.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Design DTSC 2.0** : registre « Devis, commandes et livraisons » compact, états colorés, barres de statuts tactiles, métriques adaptatives, recherche de clients dans le référentiel commun, dates exactes et intervalles, pagination accessible.
- **Copies commerciales premium** : aperçu A4 authentifié et imprimable pour chaque statut des devis et commandes ; identité entreprise, logo, client, devis d’origine ou commande liée, lignes, quantités livrées, remises, taxes, totaux persistés et mentions provisoire/invalide. Impression ou enregistrement PDF via navigateur, jamais assimilé à une facture fiscale.
- **Exports professionnels** : CSV/Excel/PDF de la liste filtrée et autorisée avec en-têtes d'entreprise et 1000 lignes maximum ; réutilisation du moteur d'exports DTSC existant.
- **Convergence sans double écriture** : liens d'accès vers CRM/tiers, Catalogue, Logistique et Factures clients ; conversion idempotente devis→commande, livraisons et commandes restées canoniques (limitation des mouvements de stock non Retail relevée dans #1196), facturation Finance via `salesOrderId`, sans facture/paiement/posting déclenché par la copie.
- **Sécurité** : lecture et impression `organizationId` tenant-scoped, RBAC, HTML échappé, CSP, cache privé, audit ; pas de migration ni nouvelle variable.
- **Validation** : QA ciblée `pnpm qa:sales-design2-1195` et Quality Gates ; scénario humain `docs/OWNER_E2E_SALES_DESIGN2_1195.md`. Aucun merge ni déploiement avant E2E final BON explicite.

## 2026-11-16 — RETAIL — Délégation des exceptions d’auto-validation par l’administrateur entreprise (candidat E2E)
> Statut historique — note incluse dans la release Production v1.19.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.19.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- POS > Personnel et accès par boutique : les administrateurs actifs d’entreprise (OWNER, ADMIN_ENTREPRISE, ADMIN_ENTERPRISE) disposant du droit de gestion RETAIL_POS peuvent désormais accorder, modifier et révoquer les trois exceptions d’auto-validation ; la correspondance avec le propriétaire juridique `ownerUserId` n’est plus exigée.
- Libellés FR/EN et refus utilisateur alignés ; périmètre boutique, dépendances métier, audit avant/après et séparation des validations Finance maintenus ; aucun nouveau droit automatique.
- Contrats QA #1184/#1187 adaptés ; documentation et recette E2E dans `docs/HOTFIX_RETAIL_ADMIN_SELF_APPROVAL_20261116.md`. Déploiement uniquement après validation finale et fusion `main`.

## 2026-11-15 — #1187 RETAIL avoirs partiels/services/mixte — v1.19.0 candidate (E2E requis)
> Statut historique — note incluse dans la release Production v1.19.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.19.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Séparation stricte entre **avoir comptable** et **remboursement de caisse** ; remboursement plafonné au trop-perçu déjà encaissé, absent si simple diminution de créance.
- Service sans stock, produit jamais livré (réservation libérée), produit livré (inspection puis retour physique) : conditions et libellés distincts.
- Validation Finance indépendante du contrôleur métier, génération d'avoirs et de paiements par comptes sources, règlement atomique avec stocks.
- Migration additive nullable pour montant remboursé et identité du validateur financier, régressions historiques préservées.
- Documentation `docs/HOTFIX_1187_PARTIAL_CREDIT_RETURNS.md` ; aucun merge ni déploiement avant E2E final propriétaire BON.

## 2026-11-15 — #1187 Retail FX, propriétaire et commandes fournisseurs — v1.18.3 candidate (E2E requis)
> Statut historique — note incluse dans la release Production v1.19.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.19.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Correctif d'identification du propriétaire réel dans POS > Accès du personnel, pour délégations par boutique.
- Cotation de factures Retail avec catalogues en devises mixtes et taux de Finance datés, snapshot de conversion par ligne et pro forma enrichie. Aucun taux deviné.
- Commandes fournisseurs : actions de validation assignées, revue préalable des pièces, design 2.0 avec statuts, filtres, dates et exports premium.
- **Issue #1187 non close** : les annulations de factures partiellement encaissées, les acomptes et le split avoir/remboursement requièrent un moteur transactionnel supplémentaire, sans contourner les contrôles Finance.
- Documentation `docs/HOTFIX_1187_RETAIL_FX_PROCUREMENT.md` ; aucune fusion ni mise en production avant validation.

## 2026-11-15 — HOTFIX RETAIL #1184 — v1.18.2 candidate (E2E propriétaire requis)
> Statut historique — note incluse dans la release Production v1.18.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.18.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- POS > Accès des collaborateurs : trois habilitations explicitement réservées au propriétaire et OFF par défaut, limitées à l'affectation par boutique : auto-approbation de facture, d'encaissement, et décision du gérant sur son annulation payée.
- Même service Finance canonique pour soumettre/approuver/émettre et créer/approuver/confirmer un paiement, avec contrôle serveur lors de la décision, de la confirmation et après révocation. Les écritures et affectations de créance restent atomiques et uniques.
- Les factures déjà encaissées ne sont jamais effacées : demande motivée, inspection indépendante, validation par le gérant habilité, puis préparation distincte, validation et liquidation financière (avoir/remboursement/stock), sans auto-inspection ni auto-liquidation.
- Administration entreprise > Audit et cohérence : actions, résultats, risques, motifs et exports traduits selon FR/EN, codes sources conservés et traçabilité du changement de droits.
- Contrats QA intégrés à Quality Gates ; aucun changement du schéma Prisma ni nouvelle variable d'environnement. PR + E2E propriétaire BON avant toute fusion dans main.

## 2026-11-15 — Hotfix Support, collaboration, appels et préférences (validation E2E requise)

- Support : tickets enrichis (date d'envoi, échéance SLA, ancienneté, retard réel, couleur statut/priorité), photos privées avec prévisualisation, accès serveur contrôlé et rédaction IA assistée avec aperçu avant application.
- L'outil Agent `SUPPORT_TICKET_CREATE` reste soumis à confirmation obligatoire avant envoi, y compris pour les utilisateurs DTSC internes.
- Collaboration : ouverture sur le premier message non lu (ou dernier message), suppression persistante des anciens badges non lus à la sortie de la conversation, accusés de lecture conservés.
- Appels : quatre sonneries mélodiques originales (Classique, Douce, Numérique, Mélodique), pré-écoute et préférence enregistrée ; respect des politiques audio du navigateur.
- Paramètres du compte : rubriques DTSC 2.0 avec navigation par panneaux et formulaires réels persistants, notifications push enregistrées.
- Schéma : migration additive `20261115141000_support_ticket_media_ringtone`. Aucune fusion ou mise en production sans CI et validation E2E finale.

## 2026-11-15 — UX #1178 — installation DTSC Platform depuis l'accueil public (candidat v1.18.0, NON FUSIONNÉ)
> Statut historique — note incluse dans la release Production v1.18.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.18.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Complément UI/UX : connexion Account rénovée en Design 2.0 avec photographie illustrative d'un environnement de pilotage ERP, panneau d'identification clair, repères de progression, champs/espaces compactés et mise en page mobile ; flux MFA, mots de passe, cookies et redirection inchangés.
- Rétablissement du bouton d'installation dans le hero public, d'une carte mobile/desktop et d'un lien dans la navigation publique.
- Redirection vers `app.dtsc-platform.com/install` : seul le manifeste PWA de l'application métier est proposé, jamais celui du site vitrine.
- Onboarding adapté Android Chrome/Samsung Internet, iOS/iPadOS, Windows, macOS et Linux, français/anglais, installation native si disponible et parcours manuel sinon ; suivi fiable des états `appinstalled`/standalone.
- Aucun APK/EXE fictif, aucune nouvelle API ou permission, aucune mise en cache des données privées. QA ciblée et matrice E2E mobile/desktop documentées.
- Voir `docs/PUBLIC_APP_INSTALL_ONBOARDING_20261115.md`. Fusion exclusivement après CI, E2E propriétaire et autorisation distincte.

## 2026-11-14 — P0 PAY-4 #1170 — audit privé des règlements MaishaPay (candidat v1.17.7, NON FUSIONNÉ)
> Statut historique — note incluse dans la release Production v1.17.7 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.17.7 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Outil **en lecture seule** pour détecter paiements d'abonnement organisation PAID sans écriture Finance, écritures multiples, comptes de réception synthétiques, discordances de montant/devise et preuves locales manquantes.
- Périmètre entreprise explicite, pagination bornée, agrégats sans référence sensible et tests PostgreSQL à deux tenants fictifs. Aucun callback, compte, solde ou abonnement réel n'est modifié.
- Le diagnostic ne certifie ni règlement PSP ni rapprochement bancaire ni posting comptable : parent #992 et sous-lot #1170 restent ouverts.
- Documentation : `docs/HOTFIX_PAY4_PSP_SETTLEMENT_PREFLIGHT_20261114.md`. E2E propriétaire et Quality Gates sur SHA final exigés avant fusion.

## 2026-11-14 — P0 HEALTH-05 / #1167 — préflight factures Santé / Finance (fusionnée #1169, v1.17.6)

- Outil de diagnostic uniquement en lecture seule, par entreprise, des incohérences de montants et de paiements spécialisés Santé ; valeurs précises en centimes avec `BigInt`, pagination numérique bornée et agrégats sans PHI.
- Aucune facturation ERP Finance créée, aucun paiement enregistré ni contrepassation ; `PAID` Santé ne certifie pas un ledger Finance ou un rapprochement bancaire.
- QA contractuelle et PostgreSQL localhost à deux tenants fictifs, documentation de cutover dans `docs/HOTFIX_HEALTH_05_FINANCE_PREFLIGHT_20261114.md`.
- Quality Gates #43585839432 et E2E #1169 BON ; fusion sur `main@c2cf94d4` en v1.17.6. Le parent #1150 reste OPEN.

## 2026-11-14 — P0 #1041 / #992 — compte réel de règlement manuel DTSC (fusionnée #1166, v1.17.5)

- Le valideur sélectionne le compte financier DTSC ayant effectivement reçu les fonds et confirme leur réception ; contrôle de l'attestation dans l'API **et** le service métier, MFA et séparation des fonctions préservés.
- Verrou DB et revalidation du compte réel actif, type/devise, exclusions des comptes automatiques, anomalies de rapprochement; aucune création automatique pendant l'approbation.
- Lien nullable du compte réel et horodatage nullable de l'attestation humaine sur le dossier de paiement, migration additive, aucune régularisation historique; rapprochement MaishaPay et contrôle PSP restent ouverts dans #992.
- QA contractuelle et PostgreSQL isolée + documentation, E2E propriétaire restant à valider avant fusion main.

## 2026-11-14 — HEALTH-01 / #1146 — préparation P0 données historiques (fusionnée #1163, v1.17.4)

- Script de diagnostic tenant-scoped des anciennes projections médicales, sans accès aux tables Santé canoniques et sans écriture par défaut.
- Mode d'assainissement séparé : sauvegarde Neon préalablement vérifiée, confirmation opérateur, limite de volume, garde de concurrence et compteurs sans PHI.
- QA ajoutée à `qa:health-01` et runbook `docs/HOTFIX_HEALTH_01_LEGACY_REDACTION_20261114.md` ; ne vaut ni anonymisation des données de Production ni fermeture de #1146 ; E2E final de l'outillage #1163 BON.

## 2026-11-13 — HEALTH-01→06 — candidat d'intégration des six tranches, NON FUSIONNÉ
> Statut historique — note incluse dans la release Production v1.17.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.17.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Sécurité clinique, laboratoire par examen, navigation Santé 2.0, garde des rendez-vous, pharmacie FEFO sérialisée, paiements médicaux et incidents/documents protégés.
- Version candidate 1.17.3, aucune affirmation de conformité SIH ou E2E final : matrice dans `docs/HOTFIX_HEALTH_INTEGRATED_E2E_MATRIX_20261113.md`.
- Lots #1146–#1151 ouverts, travaux supplémentaires documentés dans les dossiers individuels.

## 2026-11-13 — HEALTH-01 / #1146 — candidat v1.17.3 (NON FUSIONNÉ)
> Statut historique — note incluse dans la release Production v1.17.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.17.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Contrôles P0 : résultats laboratoire par examen, autorisation clinique distincte du rôle administratif, protections de mise à jour patient, KPI canoniques indépendants des 300 enregistrements legacy, minimisation des nouvelles projections Santé.
- QA et protocole de recette dans `docs/HOTFIX_HEALTH_01_SECURITY_20261113.md`. Régression et E2E propriétaire obligatoires avant toute fusion.

## 2026-11-13 — ROUTES-05A Retail (#1145) — v1.17.2 candidat (NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.17.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.17.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- 24 API Retail de facturation, retours/paiements, omnicanal et tarification regroupées en trois dispatchers à URL stable ; gestionnaires d’origine inchangés et collection invoices racine conservée.
- Gain source de 21 fichiers routables : 871 → 850, Retail 92 → 71 ; marge source effective sous les deux garde-fous CI : 4 → 25.
- Contrats exécutables des paramètres et flux, tests HTTP sans navigateur sur base isolée, rapport des traces de fonctions Next ; aucune estimation présentée comme compte exact de règles Vercel.
- Référence : `docs/routing/ROUTES_05A_RETAIL.md` ; parent #1140 conservé pour les lots suivants. Aucun merge ni déploiement autorisé par la validation de #1136.

## 2026-11-13 — Hotfix catalogue réimportable #1143 — v1.17.1 livrée (#1144)

- Après la fusion du routage #1136 (ROUTES-01→04), correctif isolé de l'import RETAIL/ERP : modèles CSV et Excel servis par le backend avec contrat de 12 colonnes commun au parseur ExcelJS, codes propres à l'organisation et aucun produit de démonstration.
- Prévisualisation de toutes les lignes et champs avant import avec recherche, filtres et pagination ; diagnostic des doublons SKU et nom+type, revalidation atomique `Serializable`.
- RBAC, limites 200 lignes/2 Mo, ZIP contrôlé et interdiction de formules/liens conservés ; guide FR/EN et QA de boucle téléchargement-import ajoutée à la régression.
- PR #1144 fusionnée sur `101e903abe2c8ce5f6c4428c1ee6315f2202cfe6` ; Release/tag v1.17.1 et Vercel Production READY vérifiés sur ce même SHA. Runbook historique : `docs/HOTFIX_CATALOG_ROUNDTRIP_PREVIEW_20261113.md`.

## 2026-11-13 — ROUTES-01→04 (#1135) — v1.17.0 livrée (#1136)

- Audit routage : compteur de fichiers source et preuve build Vercel séparés, baseline et garde-fou CI.
- API HIRMS et exports Console regroupés en handlers dynamiques avec allowlist ; 33 contenus d'origine inchangés (9 HIRMS/Console + 24 Gaming) et audit/RBAC conservés.
- 14 pages Finance redondantes consolidées vers le workspace dynamique existant sans changer les URLs ni les permissions.
- ADR de séparation future des builds Vercel ; aucune extraction de trafic/DNS ni déploiement depuis la branche.
- Économie de **44 fichiers de routes Next.js** (915 → 871 sur la base du snapshot main), nombre de règles Vercel à confirmer post-merge.
- Reprise PR #1136 : refus des séparateurs encodés dans un segment HIRMS ; contrôle des blobs Git compatible avec les checkouts Windows ; contrat exécutable des 47 délégations HTTP et E2E isolé des 33 URL API / 14 pages Finance.
- Protocole de validation propriétaire : `docs/qa/PR_1136_OWNER_E2E.md`. Rapport navigateur publié dans l’artefact CI `routes-1135-e2e` ; validation manuelle toujours distincte.
- Référence : `docs/ROUTING_SCALABILITY_ROUTES_01_04.md` et Issue #1135.

## 2026-11-13 — Hotfix diffusion globale DTSC / Web Push — candidat v1.16.2 (NON FUSIONNÉ)
> Statut historique — note incluse dans la release Production v1.16.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.16.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Cause racine : Prisma P2003, `EnterpriseDomainEvent_organizationId_fkey`, sentinelle `__DTSC_PLATFORM__` inexistante, transaction de diffusion annulée.
- Migration additive : CHECK garantissant la propriété DTSC des jobs e-mail globaux, sans modifier `organizationId NOT NULL`, la FK ni la clé composite Prisma.
- Services : mails groupés/personnalisés et Push globaux utilisent l'organisation interne réelle `dtsc-internal` ; Push spécifiques conservent leur tenant client ; notification globale `organizationId = NULL` inchangée.
- Console : erreur expurgée avec identifiant incident, état mise en file distinct de livraison, double soumission UI évitée, 202 conservé si journalisation échoue après commit.
- QA : contrat statique + intégration PostgreSQL Quality Gates, validation manuelle E2E requise ; pas de déploiement avant fusion `main`.
- Runbook : `docs/HOTFIX_GLOBAL_OUTBOX_SCOPE_20261113.md`.

## 2026-11-12 — Issue #1127 — Connecteurs assurances santé / HIRMS (candidat v1.16.0, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.16.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.16.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Socle générique des connecteurs d'assurance, premier adaptateur HIRMS/MSO limité à UAT ; credentials HSL chiffrés, OAuth Authentik et vérification réelle des adhérents par `VerifyMembers`.
- Interface Design 2.0 Administration entreprise, Santé et Pharmacie, isolation `organizationId`, RBAC, rate limit, historique minimal expurgé et migration additive.
- **Ni facture HSL, ni OCR, ni production, ni garantie de remboursement activés.** Précondition : OpenAPI complet, compte HSL autorisé, Quality Gates, QA et E2E propriétaire. Runbook : `docs/HEALTH_INSURANCE_CONNECTORS_HIRMS_01.md` ; PR #1128 en brouillon.

## 2026-11-12 — Issue #1124 — Fiscalité sectorielle avancée (candidat v1.15.0, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.15.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.15.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Moteur fiscal multi-taxes explicite, assiettes de même base ou séquentielles selon règle approuvée indépendamment, codes et taux tenant-scoped, justificatifs obligatoires pour traitements spéciaux ; retenues hors périmètre automatisé tant que le flux de paiement et les comptes dédiés ne sont pas qualifiés.
- Factures fournisseurs : TVA récupérable demandée, compte fiscal vérifié, preuves et revue indépendante ; taxe non récupérable imputée au coût. Comptabilisation de la taxe uniquement à la comptabilisation du document, non au brouillon.
- Avoirs clients et fournisseurs liés aux lignes d'origine avec préservation des taux et montants historiques, calcul prorata et anti-double remboursement ; contrepassation du journal fiscal.
- États fiscaux : TVA nette après avoirs, hors taxe d'entrée non récupérable, date fiscale effective et séparation par devise.
- Santé et pharmacie : blocage prudent de la conversion de taxes globales non ventilées dans les factures Finance, jusqu'à ventilation validée par ligne.
- Pré-vérification en lecture seule des données de facture pour DGI DEF/e-DEF, **sans homologation ni transmission, QR ou certificat prétendus**. Sources primaires, limites et E2E : `docs/ISSUE_1124_FISCALITY_SECTOR_DGI.md`.
- Contrat QA `pnpm qa:fiscal-sector` et Playwright `sector-tax-compliance.spec.mjs`. Branche `feat/1124-sector-tax-compliance`, PR #1125 en brouillon ; CI et E2E propriétaire obligatoires avant toute fusion `main`. Aucune migration en production à ce stade.

## 2026-11-12 — Candidat fiscalité multi-juridictions (NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.14.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.14.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Correctifs du module Taxes : catégories traduites FR/EN, filtres actifs/inactifs cohérents, fiche de détail avec taux/comptes/règles, sélecteur juridiction ISO et titre de formulaire explicite.
- Catalogue fiscal DTSC de modèles réglementaires versionnés et adoption volontaire par chaque entreprise ; première fiche de TVA normale RDC à 16 % avec source DGI et contrôle de pays.
- Paramètres fiscaux contrôlés dans Administration entreprise, double opt-in (entreprise + taxe) et moteur de résolution partagé avec POS et factures clients pour les articles explicitement imposables. Toute ambiguïté bloque l’automatisation.
- Instantanés fiscaux sur les lignes de factures, deux migrations Prisma non destructives, nouvelle QA statique intégrée à `qa:regression`, scénarios E2E et documentation. **PR en validation, pas de production, pas de certification fiscale déclarée**. Voir `docs/TAX_JURISDICTIONS_ENGINE.md`.

## 2026-11-12 — Feature #1117 — Traçabilité des 12 KPI financiers RETAIL (candidat v1.13.0)
> Statut historique — note incluse dans la release Production v1.13.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.13.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Après fusion et validation propriétaire E2E BON du POS #1118 (v1.12.0), reprise du lot Finance #1119 sur ce nouveau `main` : aucun correctif POS ni aucune QA perdue.
- Registre de lecture des 22 KPI, drill-down en lecture seule de 12 sources, contrôles multi-tenant, permissions par domaine, montants par devise native et distinction solde/flux de période.
- 16/16 workflows verts isolément pour #1119 et 16/16 tests d’intégration combinés #1120 ; les deux suites Playwright couvrent le brouillon POS/Finance et les sources des indicateurs sur PostgreSQL isolé.
- E2E final confirmé BON par le propriétaire le 12 novembre 2026. Périmètre non livré hors scope : certification de périphériques non implémentés, PWA entièrement redémarrable hors réseau, exports financiers exhaustifs asynchrones #1110 et certification fiscale/comptable externe.
- Version unifiée candidate `1.13.0` ; aucune nouvelle migration ni variable d'environnement. **Production et Release seulement après preuve Vercel READY du nouveau `main`**.

## 2026-11-12 — Feature #1116 — POS RETAIL / Finance (fusion #1118, v1.12.0)

- POS Design 2.0, sécurité IndexedDB de la file de brouillons hors connexion, suppression des tentatives d'encaissement/comptabilisation locale, validation des permissions au rejeu et fonctions de recherche/filtrage multi-boutiques.
- 16/16 workflows CI réussis et E2E final BON reçu avant squash merge `066abe732faa8ef3f047b96a1872fe3f0b12683f` sur `main`.
- Fonctionnalités futures et limites documentées en #1116 et `docs/RETAIL_POS_E2E_1116.md` ; aucune prétention de certification matérielle non testée.

## 2026-11-11 — Feature #1109 — Coût des ventes RETAIL traçable (candidat v1.11.0, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.11.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.11.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Correctif CI #1111** : E2E métier propriétaire confirmé BON ; quatre acceptations navigateur bloquées avant exécution sur Ubuntu 26.04 par une panne DNS APT. Runners épinglés à Ubuntu 24.04 LTS, Chromium Playwright installé sans `--with-deps` pour ne plus dépendre d'APT ; tests navigateur maintenus sans contournement, nouvelle CI complète exigée avant fusion.
- Accès au détail du KPI COGS depuis le pilotage entreprise et chaque boutique, rapprochement par devise entre écritures postées reliées au stock, sans lien ou ambiguës ; contrepassations signées et vues non attribuées conservées.
- Design 2.0 : filtres avancés, légendes, histogramme quotidien interactif, pagination serveur, accès séparés Comptabilité/Stock/Rapports, exports premium CSV/Excel/PDF avec limites annoncées.
- Enregistrement d'un rapport durable `RETAIL_COGS_RECONCILIATION` dans Rapports, bilan de couverture des sorties valorisées, audit des rapports et documentation E2E.
- Contrat QA `pnpm qa:retail-cogs-1109`. Aucun nouveau secret ni migration ; **owner E2E, CI, fusion main et Production encore en attente**. Détail : `docs/FEATURE_1109_RETAIL_COGS_TRACEABILITY.md`.

## 2026-11-11 — Feature #1107 — Administration entreprise Design 2.0 (candidat v1.10.0, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.10.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.10.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Lot 1 — Fiabilité et sécurité** : annuaire collaborateur tenant-scoped paginé et filtré, restauration accessible des suspendus, KPIs exacts au-delà des vues de 80 lignes, gestion des erreurs sans fermeture de formulaire, navigation `pending` et validation d’export d’audit par demandes/approbations ERP canoniques.
- **Lot 2 — UI/UX Design 2.0** : navigation compacte mobile/desktop, checklist repliable, quotas contextualisés, filtres intelligents et rails colorés, recherche, pagination, détails et états lisibles.
- **Lot 3 — Onze sections** : registres modules, postes, départements, rôles et collaborateurs enrichis ; audit avec filtres action/risque/période ; actions en cours filtrables ; fuseaux horaires IANA complets ; exports Excel/CSV/PDF premiums, périmètres précisés sans troncature silencieuse.
- **Lot 4 — Rapports & ERP** : génération manuelle d’un snapshot d’administration daté dans `EnterpriseReport` et exports professionnels depuis le module Rapports, permission dédiée `REPORTS.submit`, source serveur, audit des opérations ; pas de duplication des données métiers.
- Aucun changement Prisma, aucune migration ni variable d’environnement. Documentation, matrice E2E propriétaire et QA : [`FEATURE_1107_ENTERPRISE_ADMIN_DESIGN_2.md`](FEATURE_1107_ENTERPRISE_ADMIN_DESIGN_2.md) et `node scripts/qa-enterprise-admin-design2-1107.mjs`. **E2E final et CI encore requis, pas de merge ni production avant validation explicite.**

## 2026-11-10 — RETAIL #1105 — Pilotage exécutif multi-boutiques et gouvernance du stock (candidat v1.9.0, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.9.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.9.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- **Lot A — Données financières** : sources tenant-scoped pour factures Finance nettes d'avoirs, encaissements réellement confirmés et affectés, créances ouvertes/échues, dépenses approuvées, écritures de résultat postées, opérations Mobile Money (principal distinct des commissions/frais), marges Télécom, trésorerie, ventes historiques POS et alertes de stock. Aucune double comptabilisation ni conversion improvisée de devises ; les lignes comptables non affectées/anciennes boutiques restent dans le consolidé et sont isolées des vues par magasin.
- **Lot B — Tableau de bord 2.0** : cartes KPI métier contextualisées, signalements couleurs, courbes de période et comparaisons interactives par boutique, filtres dates civiles/fuseau, devise et site ; aide FR/EN explicitant la différence entre flux de période et soldes actuels. Les indicateurs de marge sont **provisoires, non certifiés**.
- **Lot C — Rapports & exports** : exports de direction CSV, Excel et PDF par entreprise/boutique et devise native, même modèle de chiffres et méthodologie ; génération d'un snapshot `RETAIL_EXECUTIVE` dans le registre ERP « Rapports », consultable et réexportable. La création du rapport exige le module REPORTS et ses droits propres.
- **Lot D — Paramètres administrateur** : préférences de période/graphique, seuils d'alerte créances/expiration, affichage POS historique ; contrôle OWNER/ADMIN, authentification, entitlement, origine, révision optimiste et audit ; aucune modification des politiques comptables.
- **Lot E — Stocks, lots & péremptions** : le formulaire du catalogue conserve la seule caractéristique « suivi en stock ». Seuils, quantités de réapprovisionnement, traçabilité des lots et dates de péremption sont configurés dans l'ERP Inventaire ; enregistrement/édition de lots par dépôt, recherche, pagination, garde multi-boutiques et audit. Créer un lot ne crée **aucune quantité** : l'entrée physique reste un mouvement validé. L'historique existant est conservé, aucune migration destructive.
- QA contractuelle `node scripts/qa-retail-executive-1105.mjs`, régressions #1042/#1083/#1101, type-check, lint et CI. **E2E propriétaire requis avant fusion** ; Production uniquement depuis `main`. Contrat et recette : [`FEATURE_1105_RETAIL_EXECUTIVE_AND_INVENTORY.md`](FEATURE_1105_RETAIL_EXECUTIVE_AND_INVENTORY.md). Aucune nouvelle variable d'environnement.

## 2026-11-10 — Hotfix #1102 — MCP Time/Brave Console indisponibles et conversation standard (candidat v1.8.2, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.8.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.8.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Time/Brave utilisent maintenant **un même handler MCP authentifié** depuis leurs routes Vercel et depuis les fonctions Node de DTSC. Les appels internes ne rebouclent plus par le firewall public Vercel et conservent le protocole `mcp-handler`/JSON-RPC réel, la validation d'endpoint et les secrets Bearer.
- La Console IA reste **fail-closed** : découverte réelle des outils Time/Brave via `tools/list`, pas de statut certifié sur la seule base d'une variable Vercel. Cette découverte reflète les appels internes ; l'accès HTTP externe reste sujet à la politique WAF.
- Le **chat général standard** utilise désormais le Tool Gateway existant pour les questions explicites d'heure actuelle et les recherches Brave Web/actualités ; résultat daté ou sources citées, permissions/quotas/audits conservés. Pas de donnée privée envoyée à Brave et aucun résultat inventé en cas d'échec.
- Les assistants Agent, IA Entreprise et sectoriels héritent du transport MCP corrigé avec permissions existantes ; `PUBLIC_FETCH` reste désactivé jusqu'à certification Fly.
- QA `pnpm qa:hotfix-1102` intégrée à la régression et aux Quality gates. **CI, E2E propriétaire, merge et Production non encore validés**. Procédure détaillée : `docs/HOTFIX_1102_MCP_TIME_BRAVE_CONSOLE_CHAT.md`.

## 2026-11-10 — Hotfix #1101 — RETAIL SHOP POS consolidé (candidate v1.8.1)
> Statut historique — note incluse dans la release Production v1.8.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.8.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Lot 1 : isolation des commandes et retours multicanaux, garde-fous boutique hors connexion et permissions d'administration des périphériques.
- Lot 2 : vente directe historique bloquée lorsque la facture Finance est activée ; facture refusée annulable/resoumise, réservation de stock libérée à l'annulation ; caisse et comptabilité canoniques sans duplication.
- Lot 3 : paiements Finance de factures séparés des canaux historiques et paginés ; KPI multi-boutiques et exports séparent encaissements POS/Finance par période, devise et source ; nouveaux prérequis des équipes et activations.
- Lot 4 : comptoir allégé, registre dédié, création de boutique pays/fuseau IANA, états vides équipements et filtres FR/EN.
- Aucune migration ou variable Production. QA : `node scripts/qa-hotfix-1101-retail-pos.mjs` et régressions Retail. **Branche candidate non fusionnée : E2E propriétaire, revue et CI requis.** Contrat : `docs/HOTFIX_1101_SHOP_POS_FOUR_LOTS.md`.

## 2026-11-10 — Programme documentation publique #1099 (candidat v1.8.0, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.8.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.8.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Création d'une sixième surface DTSC : `docs.dtsc-platform.com`, hébergée dans le même projet Next.js/Vercel, routage par host, URL canonique, indexation et navigation dédiée. Aucun déploiement hors `main`.
- **Intégration au site public** : accès à `/documentation` sur `dtsc-platform.com` par navigation desktop, mobile, pied de page, page d'accueil et Ressources. Les recherches et les guides conservent le domaine courant ; le sous-domaine Docs reste disponible en parallèle.
- Catalogue curé de 12 guides synthétiques en français et anglais, organisés entre utilisateurs et développeurs, recherche et filtres, interface responsive et liens vers l'aide authentifiée.
- Documentation développeurs limitée aux principes d'intégration et à la feuille de route. Les routes internes `/api/*` ne constituent **pas** une API publique partenaire ; les appels API via le domaine docs sont refusés.
- Matrice de publication `docs/PUBLIC_DOCUMENTATION_PROGRAM.md` : séparation des sources PUBLIC_CURATED, INTERNAL_ONLY, PUBLIC_AFTER_REVIEW et FUTURE_API ; pas de publication automatique des 659 entrées `docs/`.
- QA candidate : `pnpm qa:docs-1099`, contrôles responsive/qualité/type-check/lint/build, puis E2E final propriétaire avant fusion. **CI, E2E manuel et déploiement Production non encore validés dans cette branche.**

## 2026-11-09 — Hotfix #1097 — MCP hybride Time/Brave Vercel, Fetch Fly.io (candidat v1.7.5, NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.7.5 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.7.5 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Time et Brave Search sont réécrits comme serveurs MCP HTTP sans état avec `mcp-handler` 2 dans Next.js Node 22 ; Time exploite `Intl` et signale les ambiguïtés DST, Brave utilise exclusivement les API officielles web/news et sa clé dans les Secrets Vercel.
- Le pont stdio externe ne lance plus que `mcp-server-fetch` : image et configuration **un seul conteneur Fly.io**, authentification HTTPS, pare-feu egress nftables obligatoire et refus des réseaux privés/métadonnées.
- Les 3 flags de certification et les sondes Console IA sont indépendants : une panne de Fetch ne retire pas Time/Brave du catalogue, et chaque sonde vérifie les outils réellement découverts. Tool Gateway, quotas, audits, frontières de données, 5 outils READ et exclusion du site public sont préservés.
- Variables Production et étapes réelles : `docs/HOTFIX_1097_HYBRID_MCP_RUNBOOK.md`. QA nouvelle `pnpm qa:hotfix-1097` et QA #1094 adaptée sans perdre les assertions comptables/SSRF. Aucun changement Prisma, aucun secret ajouté ; #1096 reste ouvert pour provisioning et certification réelle.
- **Statut :** candidat de branche, OWNER_E2E, CI et appels live restent à prouver ; ni fusion, ni déploiement Production, ni serveur Fly ne sont déclarés réussis.

## 2026-11-09 — Hotfix #1094 — Libellés comptables bilingues et MCP global (candidate v1.7.4)
> Statut historique — note incluse dans la release Production v1.7.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.7.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Comptabilité : les libellés automatiques identifiables issus des journaux ERP (ventes, achats, sortie/entrée de stock, règlement, avance client, dépense, paie, immobilisations, écarts de change, clôture, RETAIL POS, télécom, Mobile Money, remboursements et transferts) sont rendus en **français comptable clair** ou en **anglais clair** dans les écritures, le grand livre, le détail et les exports. La base et les textes libres saisis par l'utilisateur restent intacts.
- MCP : trois serveurs stdio `time`, `fetch`, `brave` définis globalement, cinq outils publics READ préfixés, exposition via le Tool Gateway unique aux assistants de l'application avec exclusions des assistants du site public. Limite 10 appels/turn, deadline 15 s, maximum 2 tentatives, fetch ≤100 000 caractères, garde SSRF réseau privé et métadonnées cloud, audit borné et prompt-injection traitée comme donnée non fiable.
- **Déploiement sécurisé** : pont stdio permanent sur serveur dédié obligatoire ; activation **désactivée tant que** URL HTTPS, secret d'authentification et certification live réelle ne sont pas renseignés. Aucune clé Brave n'a été écrite dans le dépôt. Les tests fonctionnels live nécessitent le runner et BRAVE_API_KEY ; tests statiques ne prouvent pas la connectivité.
- Documentation : `docs/HOTFIX_1094_ACCOUNTING_MCP_RUNBOOK.md`. QA : `pnpm qa:hotfix-1094`. OWNER_E2E non exécuté, pas de fusion automatique.

## 2026-11-09 — Hotfix #1091 — Prévalidation financière et impression des factures dans tous les flux (candidat v1.7.3)
> Statut historique — note incluse dans la release Production v1.7.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.7.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Les paiements professionnels ne montrent plus « Confirmation disponible » avant un précontrôle serveur détaillé : caisse, tiers, site, compte, créance, valorisation des stocks, journal, mappings et période. Aucune mutation n'est lancée lors du diagnostic.
- Les refus de confirmation conservent un reasonCode actionnable (valorisation du stock et article concerné notamment) ; les erreurs HTTP 409 ne sont plus systématiquement présentées comme un conflit de mise à jour. Les échecs sont auditables sans secrets.
- L'aperçu A4 canonique est accessible depuis chaque statut d'un paiement associé à une vraie facture, et depuis Factures clients, Créances, Échéances et En retard. Les échéances disposent d'une liste détaillée, de filtres par ancienneté et de pagination ; l'accès par paiement reste limité à la facture réellement liée et à la boutique autorisée.
- Le module **Finance → Valorisation du stock** comporte une file consultable des mouvements entrants historiques sans couche de coût et une action sécurisée pour saisir le **coût d'achat réel justifié** et poster l'écriture sur le mouvement d'origine ; aucun stock supplémentaire ni coût fictif. Le droit de comptabiliser reste `FINANCE_INVENTORY.post`.

- Aucune couche de coût historique n'est inventée et aucun stock n'est dupliqué : les coûts réels doivent être régularisés selon le circuit officiel. QA : `pnpm qa:hotfix-1091`. E2E propriétaire non exécuté. Voir `docs/HOTFIX_1091_FINANCE_CONFIRMATION_INVOICE_PRINT.md`.

## 2026-11-09 — Hotfix #1088 — budgets, dépenses, comptabilisation et règlements (candidat v1.7.2)
> Statut historique — note incluse dans la release Production v1.7.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.7.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Les lignes de budget peuvent préciser un compte du plan comptable et un compte financier de financement **prévisionnel** : l'approbation du budget ne débite aucun fonds.
- Le formulaire transversal de dépenses distingue nature (opérations, RH, achats, stock, immobilisations, fiscalité, frais financiers), site, bénéficiaire, modalités de règlement, échéance et compte financier envisagé. Les étapes du circuit sont expliquées en français et anglais.
- Une dépense directe approuvée se comptabilise une seule fois selon ses permissions et son imputation ; les dépenses issues d'achats/fournisseurs, stocks, actifs et taxes restent dans leurs circuits spécialisés pour prévenir la double charge.
- Un ordre canonique `EXPENSE_SETTLEMENT` supporte les règlements partiels, plafonne la réservation, attend la validation indépendante et ne retire les fonds qu'à la confirmation, avec écriture équilibrée et trésorerie atomiques.
- Migration additive tenant-scoped, guides d'utilisation contextualisés et QA dédiée `node scripts/qa-hotfix-1088-finance-expense-settlement.mjs`. **E2E propriétaire nécessaire avant fusion et production depuis `main`.** Contrat : `docs/HOTFIX_1088_FINANCE_BUDGET_EXPENSE_PAYMENT.md`.

## 2026-11-09 — Hotfix #1086 — validation et émission des factures RETAIL, aperçu universel A4 (candidat v1.7.1)
> Statut historique — note incluse dans la release Production v1.7.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.7.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Le POS propose une file « À valider par moi » réservée au validateur affecté, puis une file distincte « Validées · à émettre » ; actions avec raison tracée, recherche, dates exactes/plages, boutique et pagination côté serveur.
- Un gérant `MANAGER` peut émettre nativement les factures **préalablement approuvées de ses boutiques affectées** ; un utilisateur ayant le droit de comptabilisation Finance peut également émettre dans le périmètre autorisé. Le droit d'émettre n'accorde jamais le droit d'approuver sa propre facture.
- Les décisions de validation POS, factures clients et espace commun Validations convergent vers une transaction d'approbation unique. L'émission Finance atomise facture, créance et écriture ; les encaissements utilisent toujours le circuit de paiement canonique déjà en place.
- Le registre « Factures clients » de **tous les secteurs** indique le nom du validateur désigné et propose une prévisualisation imprimable A4 premium avec logo. Tout document non émis affiche clairement sa nature provisoire. Un gérant sans accès Finance ne peut prévisualiser que ses factures RETAIL autorisées.
- QA de régression : `pnpm qa:hotfix-1086-invoice-workflow` et tests antérieurs Finance/RETAIL ; la validation E2E propriétaire de la branche **reste obligatoire** avant toute fusion ou production.
- Contrat, matrice d'accès, guide utilisateur et recette : `docs/HOTFIX_RETAIL_INVOICE_APPROVAL_1086_20261109.md`.

## 2026-11-09 — Hotfix #1084 — factures, encaissements, péremptions et KPI RETAIL (candidat v1.7.0)
> Statut historique — note incluse dans la release Production v1.7.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.7.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Validation Finance : responsable nommé à côté de « À valider », notification ciblée, recherche intelligente et dates civiles propres au fuseau de chaque boutique, pagination sur les deux registres Facturier/Caissier.
- Paiement d'une facture émise : confirmation et affectation Finance atomiques avec trésorerie, caisse, créance et comptabilisation, sans second registre ni action d'affectation oubliée.
- Impression A4 et ticket 80 mm avec logo de l'entreprise ; stock faible et lots/péremptions enregistrables au catalogue, mouvements par lot et alertes par dépôt autorisé.
- Sécurité des caisses : droit explicite `OPEN_CASH` synchronisé entre POS et Finance, identité et dates des responsables de l'ouverture et de la clôture.
- Pilotage administrateur : graphiques KPI interactifs et dates exactes/plages, filtres boutiques/devises, exports Excel/PDF premium séparant opérations et P&L provisoire.
- Contrôles locaux TypeScript et tests RETAIL ciblés exécutés ; CI PostgreSQL et `OWNER_E2E` encore requis. Voir `docs/HOTFIX_RETAIL_INVOICE_PAYMENTS_STOCK_EXPIRY_20261109.md`. Aucune fusion ni déploiement avant validation.

## 2026-11-09 — Hotfix #1080 — POS multi-boutiques et séparation facturier/caissier (candidat v1.6.6)
> Statut historique — note incluse dans la release Production v1.6.6 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.6 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Menu POS filtré par droits de boutique : écrans de gestion du réseau réservés aux propriétaires/administrateurs, URL `siteId` et API sensibles vérifiées côté serveur, aucune réouverture d'accès après révocation de boutique.
- Poste officiel unique synchronisé avec Administration entreprise ; profil d'accès « Gestionnaire/Facturier/Caissier » propre à chaque boutique, sans créer un second emploi RH.
- Vente comptoir compacte : client intégré, panier multi-articles, prix/taxes serveur, aperçu pro-forma imprimable avant préparation et facture réelle A4/80 mm après émission Finance.
- File `Encaissements au comptoir` distincte pour les factures émises et impayées de la boutique autorisée ; recherche, pagination, paiements partiels/finaux et impression via les services Finance canoniques.
- Activation du circuit conservée sous les prérequis administrés RETAIL/Finance ; compatibilité du circuit historique si non activé. Tests dédiés et scénario E2E : `docs/HOTFIX_1080_RETAIL_POS_ACCESS_AND_CASHIER.md`. Candidat **non livré** avant CI + E2E propriétaire + fusion `main`.

## 2026-11-08 — Hotfix Finance/RETAIL Design 2.0 — PR #1077, Issue #1078 (candidat v1.6.5)
> Statut historique — note incluse dans la release Production v1.6.5 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.5 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- RETAIL multi-boutiques : synchronisation de l'activation « Facturation et encaissement » avec les vérifications POSTING Finance réellement en vigueur et messages de blocage contextualisés.
- Refonte Design 2.0 transversale des 15 modules : Comptabilité & conformité, Trésorerie & encaissements, Pilotage financier et Opérations clients & fournisseurs ; actions, filtres, recherche, dates par calendrier, tableaux compacts, pagination, statuts et formulaires harmonisés.
- Exports CSV/Excel/PDF professionnels et sécurisés avec identité entreprise, résultats filtrés et PDF multipages ; modèles et imports prévisualisés/validés pour sous-comptes et codes fiscaux, modèle CSV pour relevés bancaires.
- Dates civiles préservées sans conversion automatique UTC des valeurs saisies ou des dates Excel ; QA de non-régression et compilation TypeScript validées localement.
- Déploiement **interdit tant que CI, gouvernance de branche et E2E propriétaire ne sont pas validés**. Production uniquement depuis `main` et aucune Preview Vercel. Runbook : `docs/HOTFIX_FINANCE_DESIGN2_FOUR_GROUPS_2026.md`.

## 2026-11-08 — Hotfix #1075 — Formulaires Console, import catalogue et toasts (candidat v1.6.4)
> Statut historique — note incluse dans la release Production v1.6.4 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.4 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Administration DTSC : succès/erreurs contextualisés après création d’une entreprise cliente ; fermeture du formulaire seulement après confirmation serveur et distinction entre invitation enregistrée et notification réellement créée.
- ERP Sites/Entrepôts : choix IANA de fuseau horaire par combobox cherchable, contrôlé côté serveur, FR/EN et mobile.
- ERP Catalogue : modèles CSV/Excel propres aux référentiels d’unités et catégories de chaque entreprise, import en deux étapes (prévalidation, création confirmée), lignes invalides détaillées, jusqu’à 200 articles, écriture transactionnelle réutilisant les services canoniques prix/stock.
- Stock/transferts/inventaires : notifications directes à sémantique explicite pour soumission, approbation, rejet et réception ; design global coloré et dédoublonnage de deux émissions simultanées identiques, sans bloquer les notifications ultérieures.
- Tests automatisés `scripts/qa-hotfix-1075-forms-catalog-import-toasts.mjs` dans le parcours de régression et protocole E2E `docs/HOTFIX_1075_FORMS_CATALOG_IMPORT_TOASTS.md`. Fusion et publication seulement après CI et validation E2E propriétaire, sans Preview Vercel.

## 2026-11-08 — Candidat d’intégration A+B+C — validation E2E conjointe en attente (v1.6.3)
> Statut historique — note incluse dans la release Production v1.6.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Regroupe trois hotfixes indépendants : #1067 vérité/contextualisation des IA, #1068 conversations IA DS 2.0, #1069 navigation Console DS 2.0.
- CI et E2E de branche intégrée obligatoires avant feu vert propriétaire. Aucune Preview Vercel, aucune fusion ni publication automatique depuis cette branche.
- Les sources et comportements sont contrôlés en commun ; ne considérer aucune release candidate comme livrée tant que la fusion sur main et la publication Vercel ne sont pas confirmées.

## 2026-11-08 — Hotfix #1069 — Console DS 2.0 en cartes et workspaces (candidat v1.6.3 ; révision séquentielle lors de la fusion)
> Statut historique — note incluse dans la release Production v1.6.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Navigation Administration DTSC par domaines puis sections visibles selon permissions, entrée via cartes responsive avec icônes, compteur et descriptions, sans créer de nouvelle route métier non autorisée.
- Sous-sections ouvrables par URL ?focus=id, fil d'Ariane avec retour logique et hauteur de travail optimisée, état navigateur réversible.
- Recherche et filtres serveur traduits FR/EN, vues de recherche nommées isolées par compte, pagination numérotée première/précédente/suivante/dernière et conservation du contexte d'URL.
- QA, documentation et E2E ciblé : docs/HOTFIX_1069_CONSOLE_WORKSPACE_NAVIGATION2.md. Aucun déploiement avant E2E final propriétaire A+B+C.

## 2026-11-08 — Hotfix #1068 — Conversations IA Design System 2.0 (candidat v1.6.3 ; ajustement séquentiel lors de la fusion)
> Statut historique — note incluse dans la release Production v1.6.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Chatbot général et Assistant entreprise partagent un espace conversationnel 3 zones desktop (rail global DTSC, historique permanent, conversation et composer flexible), en conservant les modèles de permissions distincts.
- Navigation de retour mobile dédiée à l'historique, liens profonds et précédent/suivant navigateur synchronisés dans l'URL sans rechargement, recherches/filtres/favoris/projets/archives maintenus.
- Styles DS 2.0 responsive FR/EN, clair/sombre, clavier, safe-area et reduced-motion, QA et E2E. Pas de fusion/Production avant validation E2E propriétaire des hotfixes A+B+C.
- Documentation : `docs/HOTFIX_1068_AI_CONVERSATION_DESIGN2.md`.

## 2026-11-08 — Hotfix #1067 — Contexte IA à jour et actions vérifiables (candidat v1.6.3)
> Statut historique — note incluse dans la release Production v1.6.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Contexte des assistants général et entreprise fondé sur la version réellement construite, le changelog le plus récent et la révision déployée ; reconnaissance des notes hotfix sans sous-rubriques.
- Aucune annonce d'envoi de courriel ou de création de ticket sans confirmation explicite et résultat vérifié par la base. Zoho envoi direct au support, erreurs d'envoi non converties en succès.
- Historique de preuves d'action tenant-scoped : état, référence et lien Support, sans exposition des arguments sensibles. Tests et rollback : `docs/HOTFIX_1067_AI_RELEASE_ACTION_TRUTH.md`.
- Pas de Production avant OWNER_E2E final des trois hotfixes A+B+C.

## 2026-11-08 — Hotfix #1064 — RETAIL Core sans Shop, packs administrés (candidat v1.6.2)
> Statut historique — note incluse dans la release Production v1.6.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Commerce de détail générique désormais indépendant de SHOP : POS et clôture accessibles selon l'abonnement, et TELCO/Mobile Money OFF par défaut pour les nouveaux tenants génériques.
- Administration DTSC : gestion sécurisée et auditée des extensions RETAIL par entreprise, ainsi que reclassification volontaire des anciens SHOP ; rétrocompatibilité sans suppression de données.
- Le rapprochement des abonnements et la réapplication des modèles respectent les opt-outs TELCO/MM. Nettoyage des libellés génériques FR/EN et guides contextuels Retail.
- Neuf sous-secteurs RETAIL prospectifs en statut PLANNED (aucun module métier facturé ou annoncé disponible).
- QA dédiée, documentation et protocole OWNER E2E dans `docs/HOTFIX_1064_RETAIL_CORE_SECTOR_PACKS.md`. Pas de fusion ni production avant validation E2E finale.

## 2026-11-08 — Hotfix #1061 — Menu desktop rétractable et collaboration immersive (candidat v1.6.1)
> Statut historique — note incluse dans la release Production v1.6.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.6.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Navigation principale desktop rétractable, inspirée du comportement de Neon : 288 px ouverte / 76 px réduite, icônes et badges actifs, infobulles, bouton accessible d'ouverture/fermeture, préférence locale par utilisateur et produit, sans modification RBAC.
- Dans « Mes collaborateurs », disposition conversationnelle à trois zones sur ordinateur : rail DTSC étroit, discussions toujours visibles, fil de messages et composer occupant toute la surface restante ; les comportements mobiles/iOS et appels restent inchangés.
- QA dédiée et E2E Playwright ; documentation [HOTFIX_1061_DESKTOP_NAVIGATION_COLLABORATORS.md](HOTFIX_1061_DESKTOP_NAVIGATION_COLLABORATORS.md). Pas de déploiement tant que CI et validation E2E du propriétaire ne sont pas confirmés.

## 2026-11-08 — Retail #1044 — Activation administrée des fonctionnalités multi-boutiques et facturation (candidat v1.4.0)
> Statut historique — note incluse dans la release Production v1.4.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.4.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Le propriétaire / administrateur entreprise dispose d'un panneau dans **Shop → Mise en service & équipements** pour piloter séparément l'isolation des boutiques puis le circuit facturation/encaissement RETAIL ; les deux options restent désactivées tant qu'une entreprise n'a pas choisi de les activer.
- Précontrôles tenant-scoped : boutiques et dépôts actifs, comptes financiers par boutique, affectations et capacités réelles des collaborateurs, comptabilité prête ; la facturation exige le cloisonnement préalablement activé. Les écarts sont affichés en FR/EN avec liens de configuration.
- Les mutations requièrent session entreprise, entitlement `RETAIL_POS`, rôle propriétaire/admin actif, même origine, limitation de débit et **vérification récente du mot de passe/MFA** ; un changement comporte une justification, une révision optimiste et un audit atomique CRITICAL. Historique paginé consultable.
- Désactivation protégée : la facturation ne peut être coupée avec factures non soldées/non postées, retours ou paiements en cours ; le cloisonnement ne peut être arrêté tant que la facturation est active ou qu'il reste des collaborateurs non administrateurs. Aucun changement automatique en Production.
- QA ciblée `pnpm qa:hotfix-1044-retail-activation` (sécurité, prérequis, collisions, réversibilité, tenant, historique, i18n). Livraison **candidate** : revue CI et `OWNER_E2E` de #1044 requis avant toute fusion dans `main`, sans Preview Vercel.

## 2026-11-08 — Retail #1042, tranche 48 — Remboursements par compte d'origine (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Migration **additive** `EnterpriseRetailInvoiceReturnRefundLeg` : un retour peut avoir plusieurs paiements de remboursement Finance canoniques (un par compte d'encaissement), chacun tenant-scoped, approuvé indépendamment et relié structurellement au retour ; l'avoir Finance et les mouvements de stock ne sont pas dupliqués. Les anciens retours à un seul paiement restent utilisables.
- Préparation atomique : regroupement exact des allocations d'origine par compte, contrôle client/devise/boutique/méthode, montants arrondis au centime, clés d'idempotence distinctes, un paiement `PENDING_APPROVAL` par compte et un avoir unique. Une méthode incompatible sur le même compte est refusée, sans inventer une réallocation.
- Liquidation sérialisable : chaque paiement approuvé doit couvrir ses allocations du même compte, soldes et droits revérifiés, contrepassations par tranche puis un avoir `POSTED`, paiements `CONFIRMED` et stock `RETURN_IN` valorisé une fois ; échec de n'importe quelle étape = rollback de toute la transaction.
- Le dialogue Retour/Avoir affiche la progression agrégée des approbations et refuse le bouton de liquidation tant qu'un paiement manque. Contre-épreuves unitaires d'un remboursement simple et d'un retour à deux comptes ; scénario PostgreSQL navigateur étendu à deux comptes, **à confirmer en CI**. Ni `OWNER_E2E` ni certification des rapports/caisses/matériel/restauration ne sont acquis. Aucune fusion, Preview ou Production, flags OFF.
- Ajustement du garde QA de schéma après retour CI : l'interdiction de balances/ledgers Retail reste imposée aux modèles de checkout ; le nouveau lien de remboursement est explicitement limité aux références Finance canoniques, sans solde financier concurrent. Les vérifications de ce garde ne sont pas retirées.
- Réparation de la fixture QA des retours après second retour CI : la projection simulée inclut maintenant les relations `refundLegs`, `refundPayment` et `salesCreditNote` réellement sélectionnées par Prisma ; assertions supplémentaires pour l'ancien paiement unique, l'attente d'une seconde approbation et la liquidation seulement après les deux approbations. L'API n'accepte aucune liquidation partielle.

## 2026-11-07 — Retail #1042, tranche 47 — Exports Excel et PDF explicites non certifiés (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- La vue de supervision multi-boutiques propose les exports **Excel (.xlsx) et PDF** en réutilisant les générateurs de rapports professionnels existants. Les boutons et documents précisent « provisoire / non certifié » en FR/EN ; les écritures sans boutique sont exportées sur des lignes séparées, pas redistribuées.
- Modèle d'export commun avec colonnes boutique, devise fonctionnelle, produits, coût des ventes, marge brute, autres charges/produits, résultat d'exploitation, nombre de lignes et état d'affectation ; aucun total consolidé inter-devises ni zéro fictif pour une boutique sans écritures. Test de contrat branché à Quality Gates.
- Ce n'est **pas** une certification E16 : l'export représente seulement le résultat comptable déjà posté. Les écritures historiques sans attribution, la complétude du posting, la fiscalité, le résultat net, l'impression sur matériel, la caisse et la restauration exigent des contre-épreuves supplémentaires. Pas de fusion/Production ; `OWNER_E2E` reste requis.
- La CI PostgreSQL de la tranche 46 a exposé un écart de classement COGS (le compte `SHOP2-COGS` existe mais sans `accountSubtype`). Le tableau provisoire accepte désormais soit le sous-type `COST_OF_SALES`, soit le **mapping canonique** `EnterpriseAccountMapping.mappingKey=COST_OF_SALES` de ce compte. Requête groupée par compte pour éviter la confusion avec d'autres charges de sous-type identique ; QA de l'ancien format ajoutée. À confirmer sur le prochain SHA.

## 2026-11-07 — Retail #1042, tranche 46 — Résultat provisoire par boutique depuis les journaux postés (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Nouvelle source groupée `retailPostedSiteLedger` : prend exclusivement les lignes de résultat liées aux écritures `POSTED` ou `REVERSED`, par entreprise, boutique, devise fonctionnelle et période. Produits, coût des ventes, autres charges/produits, marge brute et résultat d'exploitation sont calculés en décimales exactes, sans addition de devises.
- La vue propriétaire multi-boutiques affiche ces résultats avec mention **PROVISOIRE / NON CERTIFIÉ** et signale séparément les écritures sans boutique au lieu de leur attribuer arbitrairement un site. Les totaux POS et les soldes de facture Finance restent distincts.
- Contre-épreuve unitaire de classement, signes de contrepassation, séparations CDF/USD et écritures non attribuées ; scénario PostgreSQL authentifié facture payée puis remboursée attend une marge comptable redevenue nulle. Il reste à certifier l'imputation historique et l'exhaustivité des écritures, les exports PDF/XLSX, les caisses, le matériel, la restauration et l'`OWNER_E2E`. Les flags Production restent OFF et la PR en brouillon.
- Correctif de préparation du remboursement détecté à l'E2E de la tranche 45 : la création imbriquée des lignes de l'avoir ne fournit plus le `organizationId` de relation composite dans un objet Prisma enfant, conformément au chemin Finance existant. Garde régressif ajouté au test unitaire ; validation PostgreSQL du scénario retour toujours requise sur ce commit avant acceptation.

## 2026-11-07 — Retail #1042, tranche 45 — Vérification renforcée des remboursements (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- La liquidation Retail d'un retour confirmé est une mutation financière sensible : la route `/retail/invoices/*/returns/*/settle` exige désormais le même **step-up récent (mot de passe + MFA si activé)** que la confirmation d'un paiement Finance ; refus audité `428 STEP_UP_REQUIRED` avant toute écriture lorsque cette preuve manque.
- Le dialogue Retour/Avoir affiche les champs de revérification FR/EN, transmet le mot de passe et l'éventuel TOTP à l'API d'authentification avant la liquidation, et expose le message précis d'échec sans exécuter le remboursement.
- Recette navigateur à six sessions successives dont **cinq acteurs indépendants pour le retour** : un liquidateur inédit sans step-up doit être refusé, puis peut régler après vérification réelle ; retour restocké une seule fois et écriture de coût `POSTED`. Les contrôles de dimensions `siteId` du contributeur précédent sont conservés.
- La tranche 43 a montré un **403 attendu** car l'affectation de test du caissier omettait `REQUEST_INVOICE_RETURN` ; la tranche 44 l'a corrigé avec des contrôles comptables supplémentaires. Cette tranche 45 est **candidate** avant CI. `OWNER_E2E` non exécuté, flags OFF en Production, aucune fusion ni déploiement.

## 2026-11-07 — Retail #1042, tranche 44 — Dimensions de boutique dans le grand livre (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Propagation du `siteId` métier dans les lignes comptables canoniques des factures Retail, avoirs, coûts d'inventaire, retours de marchandise et dépenses directement postées. La source est vérifiée dans le tenant : checkout associé à la facture, dépôt du mouvement de stock, ou site de la dépense ; une facture Finance non Retail n'invente pas de boutique.
- Contre-épreuve navigateur sur le cycle de règlement final : toutes les lignes de vente et de coût `POSTED` doivent porter la boutique d'origine. Ce travail prépare le rapprochement par magasin, mais ne certifie pas encore les écritures historiques sans dimension, ni les rapports PDF/XLSX, ni le résultat net consolidé.

## 2026-11-07 — Retail #1042, tranche 43 — Retour client et remboursement à cinq acteurs (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Étend la recette authentifiée PostgreSQL de la tranche 41 : le **demandeur**, l'**inspecteur physique**, l'**approbateur**, le **préparateur Finance** et le **liquidateur** sont cinq utilisateurs réellement distincts. Retour d'une unité déjà payée, réception/inspection, double approbation du remboursement et de l'avoir, puis liquidation.
- Contrôle que le stock ne rentre **pas** à l'inspection ni à l'approbation, puis que le remboursement et une seule entrée `RETURN_IN` réintègrent l'unité ; événement comptable de valorisation **POSTED**, statut facture `CREDIT_NOTE`, et rejeu idempotent de la liquidation.
- La tranche 41 précédente a réussi **24/24 scénarios navigateur et 17/17 workflows GitHub** sur `3defd357`. Tranches 42 (balance comptable) et 43 (retour/remboursement) devront être certifiées sur leur propre SHA. Ne certifie pas les remboursements multi-comptes, le CASH multi-caissiers, les imprimantes ou `OWNER_E2E`. Flags OFF en Production, aucune fusion ni déploiement.

## 2026-11-07 — Retail #1042, tranche 42 — Balance comptable : exclure les journaux non postés (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Correction de la source des états financiers : la balance, puis le compte de résultat, agrègent exclusivement les lignes reliées à des journaux **POSTED/REVERSED** dans la période demandée. Auparavant, une condition portée par une seconde jointure externe pouvait laisser entrer les lignes `DRAFT` dans les sommes.
- Requête groupée par compte/tenant et contrôle statique anti-régression des écritures non postées ; aucune ligne historique modifiée ni migration. **Ce correctif ne suffit pas à certifier le résultat net par boutique** : dimensions de site et rapprochement des sources Retail, exports PDF/XLSX et OWNER_E2E restent ouverts.

## 2026-11-07 — Retail #1042, tranche 41 — Cycle Finance à trois acteurs (24/24 navigateur, 17/17 CI, PR #1043)

- Nouvelle recette navigateur authentifiée, limitée à la base synthétique PostgreSQL CI : facturier-caissier de boutique, propriétaire approbateur et administrateur financier distinct confirmateur. Une facture est créée, soumise, approuvée, émise puis payée en deux étapes, avec réelle vérification renforcée par mot de passe pour les mutations critiques.
- Le test contrôle la proposition Finance canonique, les allocations idempotentes, l'absence de consommation physique au paiement partiel, puis une seule sortie de stock et son événement comptable de coût **POSTED** au règlement intégral ; restauration du flag dans l'environnement éphémère.
- **Candidat technique, à confirmer par les Actions GitHub**. Ne couvre pas encore la totalité des retours/remboursements multi-acteurs, des caisses, impressions physiques, exports ou restaurations. `OWNER_E2E` humain non exécuté, PR en brouillon, aucune fusion/déploiement, flags OFF en Production.

## 2026-11-07 — Retail #1042, tranche 40 — Inventaires et ajustements cloisonnés par dépôt (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Fermeture des API ERP historiques de création d'inventaire et d'ajustement, ainsi que des décisions de validation/rejet, par contrôle du `warehouseId` et de la capacité `MANAGE_STOCK` du collaborateur sur la boutique propriétaire ; l'appartenance ERP générale reste requise. Absence de dépôt, affectation révoquée ou boutique étrangère refusées sous flag actif.
- Contre-épreuve PostgreSQL ajoutée pour un manager B doté de permissions ERP générales, tentant de créer ou d'approuver des inventaires/ajustements de A. Les deux drapeaux Retail restent OFF en production ; aucune signature `OWNER_E2E` sans rapports certifiés, caisse, restauration et matériel réel.

## 2026-11-07 — Retail #1042, tranche 39 — Frontières des anciennes API ERP (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Extension du cloisonnement `siteStaffIsolationEnabled` aux API communes de sites, dépôts, emplacements et mouvements de stock, y compris leurs mutations ; un collaborateur affecté à B ne peut plus exploiter un droit ERP général pour créer ou modifier un objet de A. La création/modification du référentiel des sites reste réservée aux propriétaires/administrateurs lorsque l'isolation est active.
- Transferts inter-boutiques : la demande exige une gestion autorisée du site source, la décision le droit explicite `AUTHORIZE_TRANSFER` du site source, et la réception le droit `MANAGE_STOCK` du site destinataire. Les droits et validations ERP communs restent nécessaires.
- Contre-épreuve Playwright PostgreSQL étendue à un manager B possédant volontairement les permissions ERP Sites/Inventaire, avec refus des écritures sur A et vérification de la liste et des compteurs filtrés ; contrats statiques branchés aux Quality Gates.
- **Pré-release uniquement** : garder les deux flags OFF en Production, ne pas fusionner tant que la CI de cette tranche et l'OWNER_E2E complet ne sont pas validés. Rapports de résultat net, exports, matériel réel et restauration restent à certifier.

## 2026-11-07 — Retail #1042, tranche 38 — Concurrence du dernier article (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Recette navigateur PostgreSQL à deux requêtes concurrentes de préparation de facture sur **l'unique unité disponible** d'un SKU dédié : une réservation acceptée, une refusée, zéro sortie physique avant règlement, annulation du brouillon libérant la promesse puis même demande précédemment rejetée acceptée. Le test est limité au tenant synthétique CI et restaure ses options ; aucune preuve de paiement final ni E2E propriétaire n'est déduite avant une CI verte.

## 2026-11-07 — Retail #1042, tranche 37 — Contre-épreuves inter-boutiques et CI anti-bruteforce (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Après **22/22 scénarios navigateur réussis** sur le commit `19818f1c`, tests supplémentaires avec deux identités authentifiées : filtres A/B, accès directs aux paiements et retours de la boutique opposée refusés, facture FR/A4 et EN/80 mm pour la bonne boutique, et rejeu de clé d'idempotence refusé après révocation. Impression sur imprimante physique et `OWNER_E2E` toujours non exécutés.
- Garde de non-régression pour les onze spécifications navigateur Retail : trois groupes isolés, deux réinitialisations du Redis **éphémère de CI** entre groupes, aucune modification du rate-limit applicatif de production (8 tentatives / 15 minutes).

## 2026-11-07 — Retail #1042, tranche 36 — Deux boutiques authentifiées (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Ajout de la contre-épreuve navigateur CI sur **deux sites distincts et deux utilisateurs authentifiés** : facture A créée par propriétaire, liste du facturier B isolée, impression et mutation A refusées, facture B créée, propriétaire A+B et révocation immédiate de B. Drapeaux temporaires activés uniquement sur la base éphémère `dtsc_shop2_behavioral` puis restaurés ; ce test ne vaut **ni** E2E global **ni** validation du propriétaire.
- Correction détectée par PostgreSQL : création des lignes de checkout Retail en écriture explicite avec `createMany` dans la même transaction SERIALIZABLE que la facture Finance et le lien Retail ; circuit brouillon, idempotence et annulation désormais **21/21 scénarios navigateur passés** sur le commit correctif `3e4148b9` (autres workflows à confirmer).
- Instrumentation provisoire d'erreur côté serveur retirée ; flags de production toujours OFF et PR en brouillon.

## 2026-11-07 — Retail #1042, tranche 35 — Protocole final et erreurs métier (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Protocole d'acceptation [RETAIL_1042_OWNER_E2E_SCRIPT.md](RETAIL_1042_OWNER_E2E_SCRIPT.md) : tenant isolé, deux boutiques, dix acteurs indépendants, dix-neuf contre-épreuves, 12 critères de signature, justificatifs et blocages clairement identifiés. **Document préparatoire, aucun E2E signé**.
- Messages d'erreur contextualisés pour une sortie originale non valorisée, les couches de coût/devises incompatibles et l'impossibilité d'utiliser une session de caisse pour le remboursement en espèces ; tests de présence de ces messages.
- Extension du navigateur authentifié `shop2-retail.spec.mjs` (base éphémère CI seulement) : activation temporaire de la facture en deux étapes sur le tenant synthétique, création réelle de facture, rejeu/collision, vérification qu'un brouillon ne sort aucun stock, annulation Finance et rétablissement du flag initial. **Scénario E2E passé avec 21 tests navigateur sur la branche correctrice (SHA `3e4148b9`).**
- **Toujours NON LIVRÉ** : E2E authentifié PostgreSQL multi-boutiques, fermeture de caisse, rapports financiers certifiés et exports, impression physique et restauration exigent une vérification. Flags OFF, PR brouillon.

## 2026-11-07 — Retail #1042, tranche 34 — Préparation Finance et retour atomique (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Une demande Retail inspectée et validée peut préparer en une transaction le paiement sortant REFUND et l'avoir Finance exact, chacun soumis à une approbation indépendante ; statut intermédiaire `FINANCE_PENDING` et liens uniques tenant-aware.
- Après approbation des deux pièces, une liquidation distincte réconcilie allocations et journaux, avoir, trésorerie, inventaire réintégré et valorisation d'origine dans une transaction SERIALIZABLE unique. Refus des mauvais sites, sources, comptes ou acteurs ; pas de remboursement sans preuve préalable.
- Précision HT/taxes au centime, retours partiels répétés, nouveaux états et boutons FR/EN, QA de simulation et garde empêchant les circuits Finance historiques de contourner le stock.
- Correction de la provenance du coût : le paiement final d'une facture Retail valorise désormais chaque sortie `SALE_FULFILLMENT` dans **la même transaction Finance + Stock**. Une couche de coût manquante annule la finalisation au lieu de livrer une sortie sans événement `ISSUE` ; les retours `RESTOCK` utilisent cet événement initial.
- Les routes de préparation/liquidation autorisent le vrai rôle Finance (`FINANCE_PAYMENTS` + contrôles `FINANCE_RECEIVABLES`) sans exiger artificiellement le rôle caissier `RETAIL_POS`; la révocation et l'isolation de boutique sont toujours vérifiées dans les transactions métier.
- **NON LIVRÉ** : migration PostgreSQL GitHub, tests métier multi-boutiques authentifiés, restauration, complétude des rapports et E2E final du propriétaire restent à valider ; flags OFF, PR brouillon, aucun déploiement.

## 2026-11-07 — Retail #1042, tranche 33 — Finance transactionnelle composable pour retours (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Les primitives Finance communes d'inversion partielle d'allocations et de confirmation de remboursements deviennent utilisables dans la transaction SERIALIZABLE de l'appelant, sans transactions imbriquées.
- Les enveloppes Finance publiques existantes, leurs autorisations de compte/boutique et les journaux restent inchangés. QA d'idempotence, permissions et composition par `TransactionClient`.
- L'orchestrateur de règlement complet, l'avoir et la validation E2E de deux boutiques restent à implémenter.

## 2026-11-07 — Retail #1042, tranche 32 — Traçabilité des paiements de remboursement et stock inter-dépôts (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Le préflight borne les allocations confirmées à inverser par ordre stable, client/devise/site/compte, et refuse les historiques non représentables en centimes. Aucun débit ni avoir n'est encore effectué.
- Les sorties supplémentaires dans un dépôt ou lot non conforme empêchent le retour, même lorsque le dépôt attendu semble équilibré. Message métier français pour la précision d'inventaire ; scénarios négatifs QA.
- Les preuves d'atomicité du règlement et l'E2E propriétaire restent obligatoires avant fusion.

## 2026-11-07 — Retail #1042, tranche 31 — Provenance et précision des mouvements de retour (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Refus des quantités à plus de trois décimales pour les retours physiques, cohérent avec le stockage canonique Inventory ; saisie FR/EN adaptée, sans affecter les articles non stockés.
- Précontrôle transactionnel renforcé : sortie originale de stock strictement égale à la quantité facturée, puis ventilation déterministe des portions encore retournables par mouvement, emplacement et lot ; rejette un double débit physique.
- Contrats de non-écriture et de traçabilité des dispositions (`RESTOCK`, `QUARANTINE`, `DISPOSE`). Le règlement atomique Finance/stock et l'E2E global ne sont pas encore réalisés.

## 2026-11-07 — Retail #1042, tranche 30 — Montants strictement positifs Finance/Retail (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Les contrôles `Prisma.Decimal.isPositive()` acceptaient le zéro : correction dans Finance commun (paiements, affectations, factures, remboursements, écritures d'ouverture, valorisation, trésorerie) et Retail/Inventaire (sorties, réservations, retours, store credit, fidélité).
- Les écritures d'ouverture valides à un seul côté positif sont préservées ; les paiements, journaux, stocks et remboursements zéro sont refusés. Nouvelle QA de contrat et vérification comportementale du zéro branchée à la CI.
- Aucun état de règlement Retail activé : le moteur complet d'avoir/remboursement/stock et les E2E métier restent à livrer.

## 2026-11-07 — Retail #1042, tranche 29 — Vérification des prérequis de liquidation (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Service interne en lecture vérifiant les preuves indépendantes d'inspection et validation, les montants exacts, la disponibilité des paiements Finance confirmés et l'origine des sorties de stock article/lot/dépôt ; quantités déjà retournées déduites.
- QA dédiée ajoutée aux Quality Gates, sans action UI, écriture, migration ni déploiement ; cette vérification est un prérequis, pas encore un avoir ou un remboursement.
- Le règlement atomique Finance/Inventory et les tests E2E authentifiés restent bloquants avant toute activation.

## 2026-11-07 — Retail #1042, tranche 28 — Retours à montants exacts et quantités strictes (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Correction du cas zéro en Prisma Decimal : quantité et montant de retour strictement positifs dans le formulaire serveur et la transaction, sans réservation financière factice.
- Le calcul des retours fractionnaires s'aligne sur les deux décimales Finance ; la dernière fraction récupère le reliquat de centimes, sans écart silencieux lors du futur remboursement.
- Rejet explicite des anciennes lignes monétaires non représentables et des fractions trop petites pour Finance, avec tests et messages métier. Aucun avoir, stock, décaissement ni activation de flag ; E2E final encore ouvert.

## 2026-11-07 — Retail #1042, tranche 27 — Demandes de retour dans l'interface (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Dialogue mobile et bilingue depuis les factures Retail livrées : choix des articles/quantités, traitement physique et validateur Finance indépendant ; registre paginé et contextualisé.
- Interface distincte pour le demandeur, le contrôleur physique et le validateur ; séparation visible des étapes avec refus motivé et protection des révisions concurrentes.
- Sélecteur de validateur limité aux permissions combinées de la boutique et de Finance ; liste des demandes sans clé d'idempotence, empreinte interne ni identifiants des acteurs.
- **Toujours NON LIVRÉ** : `APPROVED` n'est pas un remboursement, les retours ne réconcilient pas encore Finance et Inventory, aucun E2E client confirmé ni activation des flags, ni fusion/déploiement.

## 2026-11-07 — Retail #1042, tranche 26 — Réception et inspection indépendante (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Nouvelle étape `INSPECTED` obligatoire avant approbation d'un retour de facture Retail payée, contrôlée par un gestionnaire des stocks distinct du demandeur et du validateur Finance, avec date et notes conservées.
- Route POST d'inspection tenant/site-scoped, permission `MANAGE_STOCK`, révision optimiste, audit, erreurs métier et migration additive ; les demandes inspectées continuent de réserver les quantités retournables.
- QA dédiée étendue aux tentatives d'approbation sans inspection, auto-inspection et décisions concurrentes. Cette tranche est **sans impact immédiat** sur Finance et Stock : ni avoir, ni remboursement, ni correction de stock. Flags OFF ; E2E technique et propriétaire non exécutés ; PR brouillon et aucune Production.

## 2026-11-07 — Retail #1042, tranche 25 — Demandes de retour sur facture payée (candidat, PR #1043)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Ajout non destructif de `EnterpriseRetailInvoiceReturnRequest` et de ses lignes reliées à la facture Finance canonique par son checkout, avec clés composites interdisant toute référence à la ligne d'une autre facture ou entreprise.
- Nouveau cycle `SUBMITTED → APPROVED/REJECTED` indépendant, quantités et montants proportionnels contrôlés, motifs, dispositions de retour `RESTOCK/QUARANTINE/DISPOSE`, refus des quantités déjà réservées par une autre demande, idempotence et protections de concurrence.
- Capacités explicites par boutique `REQUEST_INVOICE_RETURN` et `APPROVE_INVOICE_RETURN`, **aucune attribution automatique**. Un validateur distinct doit disposer du droit Finance de validation et de l'affectation boutique valide.
- API de création/liste et décision par facture avec session, autorisation, same-origin, Zod, rate limiting et audit ; QA ciblée intégrée aux Quality Gates. Aucune écriture de stock, d'avoir ou de paiement à ce stade : **un retour approuvé n'est pas encore un remboursement terminé**.
- Tranche encore non commercialisable, E2E PostgreSQL multi-utilisateurs et UI Retour/Paiement à poursuivre, flags OFF, pas de merge/Production.

## 2026-11-07 — Retail #1042, tranche 24 — Caisses liées au site réel et clôtures isolées (PR brouillon #1043)

- L'ouverture de session vérifie la boutique réellement attachée au compte financier **dans sa transaction Finance**, refuse les identifiants de site contraires, vérifie la permission `CLOSE_CASH` de l'utilisateur assigné et ne permet pas qu'une ancienne affectation révoquée autorise une ouverture.
- Les listes Finance et Retail des sessions de caisse, ainsi que la liste des clôtures Retail et leurs compteurs, sont filtrées par site pour le personnel affecté. Les finance-only/propriétaires conservent leurs droits Finance réels.
- Une clôture Retail ne peut réutiliser une ancienne clé pour lire une autre boutique ni combiner les comptes de boutiques distinctes lorsque le cloisonnement est actif. Les décisions de clôture sont également contrôlées par site ; validations Finance indépendantes préservées.
- QA ciblée de l'ouverture de caisse et contrats des lectures/clôtures en CI, erreurs contextualisées. **E2E multi-caissiers, vrais avoirs/remboursements, matériels et restauration toujours à certifier ; flags OFF.**

## 2026-11-07 — Retail #1042, tranche 23 — Bloquer les avoirs sectoriels sans retour Finance/stock (PR brouillon #1043)

- Les helpers d'avoirs pour remboursements Pharmacie/Gaming ne peuvent plus créer ou rejouer un avoir sur une facture liée au checkout Retail ; la préparation partielle et exacte refusent désormais avec `RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED` avant tout effet financier.
- La transition de « contrepartie financière prête » refuse également une facture Retail sans preuve de retour/stock, empêchant qu'un remboursement soit marqué prêt alors que la sortie d'inventaire n'a pas été contrepassée.
- Le contrat `qa-hotfix-1042-retail-refund-credit-bypass.mjs` vérifie les refus en simulation et le maintien du chemin normal pour une facture non Retail ; ajouté à Quality Gates. **Ce verrou ne constitue pas le circuit de retour/remboursement fonctionnel.**
- Le circuit de correction/retour des factures Retail reste à développer et certifier, E2E PostgreSQL multi-acteurs et propriétaire non exécutés ; flags OFF, aucune fusion ni Production.

## 2026-11-07 — Retail #1042, tranche 22 en préparation — Traçabilité exhaustive et permissions de remboursement

- Matrice de réception issue du cahier original de 22 pages : 17 chapitres, RG01–RG20, huit décisions, scénarios E2E techniques et les 12 critères OWNER_E2E. Les contradictions sur les droits du gérant sont explicitement marquées, sans élargissement automatique de privilèges.
- Finance limite les remboursements de nouvelles factures Retail à la boutique permise pour un opérateur affecté, même en cas de révocation et de rejeu. Un intervenant Finance non affecté reste soumis au RBAC Finance sans restriction Retail artificielle ; la validation séparée est maintenue.
- Le circuit fonctionnel de retour/avoir, l'impression physique, le reporting complet et les E2E restent ouverts. Flags OFF, aucune fusion ni Production.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 21 — Créances Finance par boutique (PR brouillon #1043)

- Liste des créances clients et synthèses dues/en retard restreintes aux boutiques assignées pour les opérateurs Retail isolés, sans modification des créances Finance non Retail.
- Filtrage appliqué avant pagination/agrégation ; QA de contrat. E2E multi-rôles et exports non certifiés, flags OFF, PR brouillon.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 20 — Cloisonnement des lectures Finance pour personnel boutique (PR brouillon #1043)

- Les listes de factures Finance et paiements Finance filtrent leurs objets Retail et agrégats selon l'affectation de boutique lorsque l'isolation est activée. La révocation d'une affectation ne donne jamais un accès global ; les Finance-only et propriétaires restent dans leur périmètre Finance actuel.
- Le bouton de création d'avoir n'est plus proposé sur une facture Retail tant que le retour synchronisé au stock n'existe pas ; contrôle serveur conservé.
- Contrats de permissions ajoutés ; pas de certification E2E ni activation des flags. Les exports et autres chemins Finance restent à auditer.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 19 — Factures Finance par boutique sans confusion avec POS (PR brouillon #1043)

- Vue propriétaire multi-sites enrichie d'un agrégat SQL tenant-aware des factures Retail Finance émises : brut sur la période, allocations cumulées et solde à date, séparés par boutique et devise.
- Les montants POS directs et les factures Finance ne sont pas additionnés comme un chiffre d'affaires unique ; labels FR/EN sur Design 2.0. Aucun bénéfice estimé sans écritures comptables POSTED.
- QA contractuelle ; CI du HEAD, E2E et exports complets en attente. Flags OFF, aucune fusion/Production.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 18 — Concurrence PostgreSQL réellement testée en CI (PR brouillon #1043)

- QA intégrée dans `quality-gates.yml` avec PostgreSQL éphémère : deux transactions SERIALIZABLE concurrentes, conflit réel, retry borné, compteur final sans mise à jour perdue.
- Exécution interdite en dehors de `CI=true` et de la base `dtsc_quality_test` ; nettoyage de la table de test. Résultat GitHub Actions à confirmer sur le dernier commit.
- Ne constitue pas encore un E2E métier authentifié ni la preuve de remboursements Retail. Flags OFF et PR brouillon.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 17 — Protection des avoirs Finance contre les stocks Retail incohérents (PR brouillon #1043)

- Un avoir Finance sur facture Retail avec checkout est désormais refusé jusqu'à la livraison d'un circuit de retour/remboursement atomique avec stock : évite de solder une créance en laissant des quantités réservées ou sans contre-mouvement.
- Gardes de création, de prévalidation et de posting avec message utilisateur ; QA de refus positif et préservation du chemin Finance ordinaire. Le remboursement Retail n'est pas implémenté par cette protection.
- Flags OFF, pas de merge/Production, E2E authentifié et validation propriétaire toujours requis.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 16 — Résilience des propositions d'encaissement (PR brouillon #1043)

- Les propositions de paiement par caissier reprennent la transaction sérialisable entière après un conflit PostgreSQL `P2034`, avec relue systématique de la boutique, des permissions, du montant disponible et de la clé d'idempotence. Trois tentatives maximum.
- QA contractuelle : conflit transitoire, absence de double paiement Finance et épuisement borné des tentatives. Vérification CI obligatoire sur le dernier commit.
- **Non livré** : les remboursements et avoirs de la nouvelle facture Finance Retail, les E2E authentifiés PostgreSQL multi-boutiques et les tests physiques d'impression ne sont pas certifiés. Flags OFF, aucun merge/Production.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 15 — Rejeu de facture et concurrence contrôlés (PR brouillon #1043)

- La préparation de facture Finance Retail revérifie `PREPARE_INVOICE` et l'affectation active à la boutique **avant tout retour idempotent**, y compris après révocation de l'utilisateur ou lorsque le résultat est trouvé seulement dans la transaction.
- Les conflits de sérialisation PostgreSQL de la préparation sont repris par le mécanisme Retail borné existant, sans création d'une seconde facture. Contrats négatifs ajoutés pour droits révoqués, collision de clé et rejeu transactionnel.
- **Ne constitue pas un E2E PostgreSQL réel** : les avoirs, remboursements de la nouvelle facture, opérations concurrentes connectées et recette multi-rôles propriétaire restent à valider. Flags OFF, PR brouillon, aucune fusion ni Production.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 14 — Référentiels, réceptions et historique POS cloisonnés (PR brouillon #1043)

- Entrepôts, emplacements, listes et compteurs filtrés par boutique ; écritures contrôlées sous transaction avec `MANAGE_STOCK`, sans permission implicite.
- Réceptions d'achats contrôlées avant mouvement et rejeu idempotent ; une clé utilisée sur une autre réception est rejetée.
- Ventes POS et métriques, reçus, retours, comptes de remboursement et inversions protégés des accès inter-boutiques ; flux stock/Finance soumis aux droits locaux du magasin.
- QA simulées et contrats CI ajoutés. **Flag d'isolation OFF ; E2E PostgreSQL, remboursement de factures Finance et validation propriétaire toujours bloquants, aucune fusion/Production.**

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 12 — Permissions des écritures de stock (PR brouillon #1043)

- Capacité MANAGE_STOCK assignable explicitement par boutique, aucune attribution automatique au gérant, facturier ou caissier ; libellés FR/EN.
- Les mouvements directs, inventaires physiques et ajustements de stock passent une vérification de la boutique et de MANAGE_STOCK dans leur transaction canonique. L'approbation indépendante demeure obligatoire lorsqu'elle existait déjà.
- Comportement historique conservé tant que l'isolation stricte est OFF ; aucun déploiement, fusion ou E2E propriétaire déclaré. Les autres API spécialisées et rapports sont encore à auditer.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 11 — Lectures Inventory isolées par boutique (PR brouillon #1043)

- Stocks, balances, mouvements, inventaires physiques et ajustements de stock : filtrage des résultats et des compteurs sur les dépôts des boutiques autorisées. Un filtre explicite de dépôt n'élargit jamais cette portée.
- Valorisation Finance agrégée temporairement refusée aux opérateurs Retail isolés jusqu'à certification du filtrage SQL ; vue consolidée propriétaire préservée.
- Contrats QA étendus ; les mutations, rapports et exports legacy restent à auditer avant activation du cloisonnement. PR brouillon, aucune fusion, aucune production ni E2E propriétaire.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 10 — Transferts et alertes isolés par boutique (PR brouillon #1043)

- La liste des transferts ERP et ses compteurs sont filtrés par boutiques attribuées lorsque l'isolation Retail est activée ; le sélecteur de lots exige le droit de lecture du dépôt.
- Création et approbation contrôlées dans la boutique source, réception dans la boutique destinataire, par le service Inventory commun et sous transaction ; les alertes de péremption refusent les lectures transversales non autorisées.
- Tests contractuels étendus ; flag d'isolation toujours OFF en attendant l'audit des autres routes, les E2E multi-rôles et l'accord propriétaire. Aucun merge ni déploiement.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 9 — Impression des factures Retail depuis Finance (PR brouillon #1043)

- Nouvelle route d'impression A4 et ticket thermique 80 mm pour la **facture Finance canonique**, avec facture/boutique/date/facturier/client/montants/reste dû, sans donnée de contact personnelle non requise ; HTML échappé, en-têtes sans cache et 404 sur accès inter-boutiques.
- Badges explicites Brouillon/Annulée/Invalidée, double langue FR/EN, actions adaptatives Design 2.0 dans le registre de factures ; tests d'affichage, filtrage, sécurité et de contrat dans les Quality Gates.
- **Toujours en PR brouillon** : aucune activation client, impression sur matériel physique, fusion ou production avant E2E global et certification propriétaire.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 8 — Disponibilité promise par facture sans sortie anticipée (PR brouillon #1043)

- Les lignes de facture Retail en attente constituent des **promesses de stock** par boutique, dépôt et lot. La préparation tient compte des promesses existantes sans diminuer le stock réel ; l'annulation ou l'invalidation Finance libère cette disponibilité, la facturation totalement réglée la consomme atomiquement.
- Le moteur commun des mouvements sortants et la réservation des commandes consultent ces mêmes lignes afin de refuser une vente, un transfert ou une perte qui empiéterait sur un autre client. L'indicateur de disponibilité distingue explicitement les quantités promises aux factures Retail des réservations de commandes.
- Tests de contrat et de comportement isolé du résolveur, documentation et QA Quality Gates. **Activation et fusion interdites** avant vérification PostgreSQL des accès concurrents, des rôles, des remboursements/retours et validation globale OWNER_E2E.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 7 — Propositions de paiement caissier et Finance canonique (PR brouillon #1043)

- Table de rattachement minimale `EnterpriseRetailInvoicePaymentProposal` avec migration additive et unicité du paiement Finance ; émission d'un unique `EnterprisePayment DRAFT` dans une transaction sérialisable, avec montant réservé contre le reste dû et contrôles boutique/compte/session/devise/client.
- Soumission et annulation du brouillon par son caissier, approbateur Finance indépendant ; affectation de paiement **confirmé** à la seule créance source, en réutilisant le service Finance commun et son mouvement de stock uniquement après paiement intégral. Interface Design 2.0 FR/EN dédiée, historique après règlement, QA structurale #1042 intégrée aux Quality Gates.
- Correctif de date civile des lots détecté par le contrôle distant #670. **Pas de fusion, déploiement ou activation** : flags OFF, tests PostgreSQL/authentifiés multi-boutiques, retours/avoirs et OWNER_E2E global encore requis.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 6 — Soumission facturier vers approbation Finance (PR brouillon #1043)

- Le facturier Retail ne disposant pas de droits Finance globaux peut soumettre **sa propre** facture en brouillon avec version et validateur indépendant. Ce dernier est choisi parmi les collaborateurs autorisés à approuver dans `FINANCE_RECEIVABLES`, avec contrôle transactionnel du lien facture↔boutique et des permissions `PREPARE_INVOICE`.
- L'orchestration commune conserve la facture Finance, la création de l'approbation assignée et les notifications. Aucun paiement, stock ou créance n'est enregistré à la soumission ; l'approbation et l'émission restent du ressort du workflow Finance.
- Sélecteur des validateurs et confirmation dans le workbench Retail Design 2.0 bilingue ; tests des refus inter-boutiques, de l'auto-validation, du retrait de droit et des flags OFF. **Aucune activation, fusion ou livraison client** avant circuit caisse et E2E complet.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 5 — Annulation des factures Retail en brouillon (PR brouillon #1043)

- Nouvelle transition Retail `CANCEL` limitée aux **brouillons Finance**, avec version optimiste, motif obligatoire, permission `CANCEL_UNPAID_INVOICE` du site et contrôle transactionnel canonique Finance ; les autres transitions continuent de relever des validations Finance indépendantes.
- Registre Retail Design 2.0 FR/EN : action d'annulation affichée seulement si le serveur confirme le droit et le statut, dialogue de confirmation et historisation ; aucun effacement de facture ni mouvement de stock.
- Le circuit complet facturier → approbateur → caissier, les réservations, retours, remboursements, isolement des API historiques et E2E multi-acteurs restent bloquants. Les flags Retail restent désactivés et aucune fusion ni Production n'est autorisée sans E2E global.

## 2026-11-07 — Hotfix P0 Retail #1042, tranche 4 — Contrôle site Finance et interface Design 2.0 (PR brouillon #1043)

- Filtrage serveur des factures par affectation active de boutique, interdiction des consultations inter-boutiques et préparation par facturier autorisé ; double activation explicite encore désactivée.
- Avant chaque affectation de paiement Finance sur une facture Retail : vérification du droit `COLLECT_PAYMENT`, du compte financier et de la session de caisse dans **la même boutique**. Protection du canal API Finance direct et des mélanges entre boutiques.
- Workbench Retail de facturation responsive FR/EN Design 2.0, panier sur catalogue, lots, suivi de factures et soldes canoniques ; préparation visible uniquement si activée. Recherche produit et lots limités au site quand l'isolation du personnel est activée.
- **Toujours en cours** : workflow de validation Finance et caisse, réservation, remboursements et retours, RBAC transversal complet, E2E base/navigateur, OWNER_E2E global. Aucune fusion ni mise en Production.

## 2026-11-06 — Hotfix P0 Retail #1042, tranche 3 — Facture Finance canonique (PR brouillon #1043)

- Extension Retail de provenance boutique/dépôt/lot liée à la **facture Finance existante**, sans second registre de factures ni de paiements ; préparation idempotente à prix et taxes serveur, transaction atomique.
- Lors de l'allocation Finance du dernier paiement, sortie de stock seulement si la facture est totalement payée et si les lots/quantités sont valides. Allocation et mouvements dans la même transaction sérialisable ; erreurs métier explicites.
- Route propriétaire de préparation et consultation des factures Retail **désactivée par défaut**, sans activation UI. Le parcours facturier/caissier, les retours, le RBAC transversal et l'E2E multi-boutiques restent à terminer : **NON PRÊT pour livraison client**, OWNER_E2E non reçu, aucune fusion ni Production.
- QA unitaire/contrat `npm run qa:hotfix-1042-retail-invoice-finance`. Détails : [HOTFIX_1042_RETAIL_CONFIGURABLE_MULTISTORE.md](HOTFIX_1042_RETAIL_CONFIGURABLE_MULTISTORE.md).

## 2026-11-06 — v1.2.3 candidate — Feedback Finance FR/EN (#988)
> Statut historique — note incluse dans la release Production v1.2.3 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.2.3 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Caisse, Paiements et Factures : retours HTTP et réseau structurés, sûrs et traduits suivant la langue utilisateur ; les refus ne sont jamais présentés comme des succès.
- Conserve les contrôles QA précédents des PR #1025 et #1024 et leurs fonctionnalités ; aucune mutation métier, permission, devise ou migration de données modifiée.
- OWNER_E2E #988 déclaré BON le 06/11/2026 ; CI du SHA réconcilié exigée avant fusion, Production uniquement depuis main.

## 2026-11-06 — v1.2.2 candidate — Pagination serveur des registres internes (#1024)
> Statut historique — note incluse dans la release Production v1.2.2 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.2.2 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Liste complète des 35 registres avec recherche, statut, période, totaux exacts et pagination sécurisée côté serveur ; conservation des traductions FR/EN de #1025 lors de la réconciliation.
- Les résumés déjà chargés restent identifiés comme aperçus et ne sont pas présentés comme des chiffres financiers certifiés.
- OWNER_E2E #1024 déclaré BON le 06/11/2026 ; nouvelle CI obligatoire sur le SHA réconcilié, Production depuis main uniquement.

## 2026-11-06 — v1.2.1 candidate — Localisation Console (#1025, E2E propriétaire BON)
> Statut historique — note incluse dans la release Production v1.2.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.2.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Traduction FR/EN des contrôles, statuts, registres et synthèses des directions internes DTSC, sans changement des valeurs métier ni des permissions.
- `OWNER_E2E #1025` déclaré BON par le propriétaire le 06/11/2026 ; CI sur SHA réconcilié requise avant fusion. Version livrée uniquement après Vercel Production READY et Release correspondante.

## 2026-11-06 — Version candidate 1.1.0 : adoption SemVer (#1037, pré-release)
> Statut historique — note incluse dans la release Production v1.1.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.1.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- `package.json` devient l'unique source de version pour les cinq surfaces DTSC ; règles MAJOR/MINOR/PATCH et incrément de version par PR associés à Conventional Commits.
- La GitHub Release passe aux tags `vX.Y.Z` uniquement après preuve Vercel Production réussie sur SHA `main`, avec collision interdite, idempotence et conservation intégrale des anciens tags `prod-*`.
- Gate SemVer, tests de version/release, contrat contribution, gouvernance, documentation technique et runbook actualisés. **CI, merge et Production NOT_EXECUTED** avant leurs preuves ; les versions historiques ne sont pas réécrites.
- Détails : [RELEASE_VERSIONING.md](RELEASE_VERSIONING.md).

## 2026-11-06 — Hotfix #1036 : palette RH DTSC sobre (pré-release)

- Fonds et bordures uniformisés dans le libre-service RH, les sections de la fiche collaborateur, l'organigramme et les contrats ; titres/icônes bleu DTSC.
- Couleurs réservées aux statuts métier et alertes importantes, badge des feuilles de temps traduit FR/EN, sans perte des liens, de l'historique ou des sections dépliables.
- « Mon espace RH » est désormais un onglet du rail horizontal de Temps et présences, ouvert dans le même workspace plein écran que les autres ; chargement seulement à la sélection. Bulletins, sessions et rapports paginés séparément côté serveur, pointage actif toujours visible.
- Accès rapides reliés aux sections personnelles et aux onglets horaires/présences/congés/feuilles de temps, puis aux modules RH et Paie uniquement si autorisés par la navigation canonique. Hub ERP et workspace Paie réduits à des CTA ; route personnelle plein écran accessible même sans autorisation de lire tout le module Temps et présences, avec contrôles d’accès self-service.
- Aucun changement de schéma Prisma, de politique de droits, de plan, de variable ou de workflow. API privée étendue de champs/paginations additifs. QA ciblée `pnpm qa:hotfix-1036-hr-palette` ; CI et E2E visuels propriétaire **NOT_EXECUTED** tant que non prouvés. Production uniquement après fusion validée.

## 2026-11-03 — Hotfix P0 #1026 : boucle MFA Console/Account sous Chrome mobile (pré-release)

- Suppression de la redirection automatique Account → Console fondée uniquement sur un cookie signé `mfaVerifiedAt` potentiellement révoqué : `getSession()` doit confirmer registre et MFA avant redirection.
- `GET /api/auth/heartbeat` en lecture seule et sans cache ; vérification serveur et déduplication des notifications de déconnexion inter-onglets, sans navigation forcée lors d'erreurs réseau.
- Respect de `next` contrôlé par le résolveur existant, `reason=session-expired`, RBAC et exigences MFA. QA comportementale #1026 et non-régression #1022.
- **OWNER_E2E #1026 NOT_EXECUTED** : aucune fusion, Preview ni livraison Production. Voir [HOTFIX_1026_CHROME_MFA_SESSION_LOOP.md](HOTFIX_1026_CHROME_MFA_SESSION_LOOP.md).

## 2026-11-03 — Hotfix P0 #1022 : boucle de rechargement de la Console Chrome (pré-release)

- Suppression du rechargement complet forcé à chaque changement de contrôleur Service Worker ; mises à jour PWA vérifiées à fréquence bornée sans interrompre le travail.
- La reprise Chrome n'actualise le rendu serveur que si le compteur non lu change, avec regroupement des événements focus/visibilité/pageshow/online/Push.
- Navigation d'expiration idempotente sans refresh supplémentaire ; reconnexion ciblée sur Console/App/Support et respect de `reason=session-expired` si cookie signé et session serveur divergent.
- Diagnostic opt-in sans donnée personnelle ; 15 assertions QA connectées aux tests de session/régression. `/session-expired` était déjà exclu du matcher middleware, qui reste inchangé.
- **OWNER_E2E #1022 NOT_EXECUTED** : PR/CI à vérifier, aucune fusion ni production. Voir [HOTFIX_1022_CONSOLE_AUTO_RELOAD.md](HOTFIX_1022_CONSOLE_AUTO_RELOAD.md).

## 2026-10-28 — Hotfix P0 #917 : révalidation Finance/consentement avant cashback omnicanal (pré-release)

- Retrait d'audience ou d'attribution après la commande : refus de crédit malgré la preuve de livraison/paiement; entitlements, conditions et quotas revérifiés au moment de l'EARN.
- Les EARN et REVERSAL restent strictement dans les ledgers et écritures Finance canoniques.
- CI/E2E automatique et OWNER_E2E #917 **NOT_EXECUTED** à ce stade. Parents #886/#785 ouverts.

## 2026-10-31 — UX-03B #986 : erreurs Finance typées et bilingues (en validation)

- Caisse, Paiements et Factures transmettent explicitement leur langue active aux messages d'erreur métier.
- Les échecs réseau et les statuts HTTP 401/403/409/429/5xx ont des retours sûrs FR/EN, sans exposer d'erreur technique ni annoncer une opération non confirmée comme réussie.
- Le contrat HTTP, les validations et les données financières restent inchangés. QA ciblée et E2E propriétaire requis avant fusion.

## 2026-10-30 — Hotfix #965 : gouvernance unifiée des assistants IA (PR en validation)

- Ajout des profils IA globaux administrables et versionnés : culture générale du chatbot, orientations éditoriales, modèle landing prioritaire et fallback, contrôle des lectures Agent.
- L'assistant de la landing passe par le catalogue certifié OpenAI/OpenRouter, les restrictions publiques Starter/ZDR et les désactivations centrales; plus de dépendance directe à un seul endpoint OpenAI.
- Agent général isolé au contexte PERSONAL ; mode entreprise : sélection d'outils de risque ciblée et tentative de synthèse avant épuisement des appels de lecture.
- Migration additive JSONB de la politique IA, contrôle serveur/permissions, QA #965 et E2E propriétaire requis.
- **État** : branche et PR en validation; aucune fusion ni mise en Production avant CI + OWNER_E2E #965.

## 2026-10-30 — Hotfix P0 #963 : reprise IA OpenRouter et diversification ZDR (pré-release)

- Diagnostic Production : `google/gemini-2.5-flash` toujours dans le catalogue OpenRouter général mais absent de la liste ZDR ; HTTP 404 fournisseur, puis dégradation du health-check et refus de modèle. Crédits OpenRouter non en cause selon cette preuve.
- Révocation fail-closed du modèle non-ZDR dans la certification historique. Portefeuille versionné de **7 modèles alternatifs** sur cinq familles, coûts/tiers/capacités explicites, audit distant de ZDR ; activation Production exclusivement après validation et configuration de l'allowlist existante.
- Séparation de santé par contexte/tâche, exclusions des erreurs de schéma applicatif, fallback plus explicite, journalisation HTTP amont sans données confidentielles ; modèle OpenAI Responses accepté avec fonctions optionnelles, validation Zod et autorisations conservées.
- Harmonisation sélecteurs Chatbot/IA entreprise/API/Paramètres (plan réel, modèles désactivés, préférences obsolètes) ; création initiale des paramètres IA entreprise sans course P2002. QA dédiée #963 et scénario OWNER_E2E documentés.
- **Non livré** : CI complète et OWNER_E2E propriétaire non encore prouvés, PR non fusionnée, aucune variable Production ni déploiement Vercel modifiés. Voir `docs/HOTFIX_963_OPENROUTER_AI_RECOVERY.md`.

## 2026-10-28 — Hotfix P0 #916 : référentiel complet 23 relations (PR non fusionnée)
> Statut historique — note incluse dans la release Production v1.1.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.1.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- `ENTERPRISE_IDENTITY_RELATION_TYPES` est l'unique source des **23** types, dont `SUPPLIER`; la QA #786 ne conserve plus une liste incomplète de 22 entrées.
- Le resolver ne convertit plus un code de relation inconnu en `OTHER` : refus sûr, sans accès `ENTERPRISE_BENEFITS` implicite. Couverture TypeScript exhaustive de la table des capacités.
- Matrice de contrôle **23 × 15** dérivée des contrats et tests des deux contraintes SQL; distinction entre adaptateurs autorisés, demandes et refus explicites; aucune mutation Finance ni nouvelle table.
- Validation CI/E2E propriétaire et Production restent **NOT_EXECUTED** pour la branche #916. Parents #886 et #785 ouverts.

## 2026-10-28 — Hotfix P0 #914 : cashback relationnel omnicanal (pré-release, PR #915)

- Réservation de quota cashback lors de la création d'une commande Sales omnicanale réelle, sans avoir à la commande, avec contrôle relation consentie/tiers client et tarif canonique.
- Attribution `EARN` uniquement après livraison complète acceptée et facture postée entièrement réglée par allocations Finance confirmées ; événements livraison/paiement dans les deux ordres, même clé d'idempotence et verrou de commande.
- Avoir `STORE_CREDIT` et posting de la dette/charge en partie double atomiques dans le registre existant; retours remboursés avec `REVERSAL` proportionnelle et posting de contrepartie indépendant.
- QA structurelle 53 assertions et tests PostgreSQL/Playwright en cours de certification. **Non publié** : CI globale et OWNER_E2E #914 non encore établis ; PR #915 en brouillon. Voir `docs/HOTFIX_914_OMNICHANNEL_CASHBACK.md`.

## 2026-10-28 — Hotfix #912 : preuve DELIVERY relationnelle (Production READY)

- Livraison non monétaire liée à une commande Sales réellement terminée et un justificatif actif/versionné; consentement, approbation indépendante, audit et idempotence.
- OWNER_E2E #912 BON; CI GitHub 12/12 réussie et E2E Shop2 17/17; PR #913 fusionnée dans `main` au commit `1a0ea7df9da2eabfb26559c971c89db8c2fc28b4`. Vercel Production `dpl_2XMv7eNwKCaVCyyMUTBYhzJD844L` READY. Parent #886 / #785 restent ouverts.

## 2026-10-26 — Hotfix P0 #908 : cashback relationnel Retail en avoir magasin (pré-release)

- Ajout d'un compte canonique `STORE_CREDIT` par tenant, tiers client et devise (`benefitScopeKey` unique, indépendant du secret de carte cadeau). Attributions `EARN` seulement après vente POS confirmée ; consommation `REDEEM` sur un ticket ultérieur et restitution `REFUND` sur le même compte.
- Tenders et remboursements Retail acceptent une source `storedValueAccountId` sans faux compte bancaire, avec contraintes SQL exclusives, validation tenant/client/devise/solde, verrouillage et idempotence. GL : compte d'avances clients pour la dette d'avoir et charge d'exploitation pour l'attribution cashback.
- Retours partiels : reprise proportionnelle au seul montant des **lignes éligibles remboursées**, dette d'avoir signée si le crédit a déjà été consommé et libération de quota uniquement après retour intégral. Réversion de ticket interdite si un retour confirmé existe pour éviter une double annulation.
- Interface Retail POS et administration d'avantages FR/EN, consultation ciblée des avoirs actifs sans charger l'historique client, messages d'attribution et historique relationnel précis ; migration additive, QA dédiée 31 assertions, test E2E intégré à la CI Shop 2 et runbook `docs/OWNER_E2E_908_RETAIL_CASHBACK.md`.
- **Non livré** : migration sur une base de test isolée, CI distante, OWNER_E2E et merge. `CREDIT` forfaitaire et `DELIVERY` demeurent des hotfixes séparés sous #886 ; pas d'activation Production depuis cette branche.

## 2026-10-25 — Hotfix P0 #906 : fidélité relationnelle Retail POS (pré-release)

- Ajout du type `LOYALTY` dans l'administration des avantages : sélection d'un programme Retail canonique actif, devise identique, taux positif de points proportionnel au total réel de vente, sans règle concurrente `autoEarn`.
- Gain transactionnel `EnterpriseRetailLoyaltyEntry/EARN` et consommation `EnterpriseRelationshipBenefitUsage/CONSUMED` associés à une relation consentie et à un ticket POS réellement confirmé. Contrôle tenant, programme, client, devises, quotas, verrous et clé d'idempotence.
- Retours partiels et intégraux : écritures de points inversement proportionnelles, remboursement et comptabilité dans la même transaction ; le quota est libéré uniquement sur retour intégral. Réversion de vente et rejeu pris en charge.
- QA #906, scénario E2E Retail #786, formulaire FR/EN, contrats de la CI Shop 2 et documentation dédiés. **CI, E2E propriétaire et fusion sur `main` encore à réaliser.** Aucun déploiement en production n'est annoncé.
- `CASHBACK/CREDIT` sur Stored Value, `DELIVERY` et matrice des 22 relations restent ouverts sous #886/#785.

## 2026-10-24 — HOTFIX P0 #888 : réconciliation du quota après remboursement Retail intégral (pré-release)

- Reprise sur le dernier `main` des changements ciblés de la PR historique #887 : verrouillage tenant-scopé de la vente, transaction SERIALIZABLE avec retry, décompte des retours uniquement `COMPLETED` par ligne d'origine et libération conditionnelle du quota `AUTO_RETAIL` après comptabilisation du remboursement intégral.
- Un retour partiel laisse l'usage `CONSUMED` ; retour intégral et rejeu passent par la transition idempotente canonique `CONSUMED → CANCELLED`, sans réécriture d'écriture `POSTED` ni source de solde parallèle.
- QA dédiée #886 et E2E de deux retours partiels présents, intégrés au circuit Shop 2 et aux régressions. La preuve CI et l'`OWNER_E2E` du SHA réconcilié restent requis avant toute fusion ou déploiement.
- Les effets omnicanaux, cashback, crédit, fidélité et livraison demeurent explicitement ouverts sous #886/#785 ; aucune activation n'est induite par cette PR.

## 2026-10-21 — INFRA-MC-01 #892 : audit d'architecture et ADR multi-cloud (cadrage uniquement)

- Audit en lecture seule de GitHub/Vercel et métadonnées Neon/Supabase ; inventaire des routes, sous-domaines, build/migrations, huit Crons, identité et dépendances partagées.
- Création de `docs/INFRA_MC_ARCHITECTURE_AUDIT.md` : proposition **active-passive NON APPROUVÉE**, constats sourcés, SPOF/risques, RPO/RTO **à décider**, gates #892–#899, scénarios de validation et rollback.
- Écarts observés : Node 22 requis dans package.json contre Vercel 24.x annoncé ; `prisma migrate deploy` dans le build Production ; rétention historique Neon affichée 6 h qui n'est pas un RPO ; affiliation exacte des projets Neon/Supabase à la Production et régions réelles à confirmer.
- Aucun changement applicatif, migration, DNS, secret, Cron, worker, données ou Production. QA CI et OWNER_E2E restent à prouver avant merge.

## 2026-10-20 — HOTFIX P1 #889 : invitations collaborateurs / rôle administrateur dupliqué

- Administration entreprise : invitation ordinaire limitée aux trois rôles attribuables (Responsable, Collaborateur, Invité), libellés « Administrateur entreprise » en doublon retirés de la combobox. OWNER et les aliases administratifs historiques restent consultables mais non attribuables depuis l'entreprise ; la désignation d'administrateur demeure exclusivement DTSC Console.
- API des membres : validation Zod partagée entre frontend/backend, réponses `reasonCode` et `fieldErrors` par champ (email, rôle, poste, message), journalisation des codes/champs invalides sans valeur personnelle, policy default role protégée. La route PATCH refuse désormais changement de rôle privilégié (élévation ET rétrogradation) par la gestion entreprise ; la protection du dernier administrateur reste active.
- UX : dialogue et saisie préservés lors d'un refus serveur ou réseau ; erreur locale accessible + toast, garde de double soumission, fermeture uniquement après succès HTTP+métier. Succès différencié entre email effectivement envoyé et invitation interne sans email.
- Aucun changement de schéma Prisma, abonnement, module, email provider ou migration. QA `pnpm qa:hotfix-889-enterprise-invitations` dans `qa:regression`; Quality/Migration/Delivery governance puis OWNER_E2E requis. Production exclusivement depuis `main` après certification.

## 2026-10-18 — #882 : déclaration de production Manufacturing réelle (vague 2 de #878)

- Action historique `MANUFACTURING.DECLARE_PRODUCTION` redirigée sous entitlement/RBAC vers `PRODUCTION_EXECUTION` ; ouverture du journal d'exécution par intent explicite sans mutation automatique.
- Ajout d'un formulaire `RECORD_EXECUTION` sur ordre `IN_PROGRESS`, idempotence reprise, références tenant-scopées ; distinction affichée entre journal d'exécution, réception de produits finis et consommation matière.
- POST Activités reste 422. QA `qa:hotfix-882-manufacturing-execution` intégrée à `qa:regression` ; OWNER_E2E obligatoire avant mise en production.
- #878 reste ouverte pour 11 autres opérations, sans activation automatique.

## 2026-10-18 — Issue #878 (vague 1) : Activités vers les vrais modules Temps et Livrables

- Raccordement exclusif des deux anciens blocs `PROFESSIONAL_SERVICES.DECLARE_TIME_WORKED` et `PROFESSIONAL_SERVICES.SUBMIT_DELIVERABLE` vers `TIME_ATTENDANCE` et `TIME_DELIVERABLES` après vérification du module, de l'entitlement et des permissions.
- Ouverture des vrais formulaires Timesheets/Livrables seulement lorsque leurs propres API autorisent l'écriture ; pas de création implicite, retour 422 maintenu dans l'ancien POST Activités.
- 12 opérations restantes inchangées et suivies dans #878. QA `qa:hotfix-878-handoffs`, documentation et OWNER_E2E requis avant toute livraison Production.

## 2026-10-17 — Hotfix #876 : contrats explicites des Activités sectorielles

- Audit de 94 actions historiques et matrice de couverture documentée : 60 demandes sectorielles explicites, 14 opérations non conformes bloquées, 6 Hôtellerie/Gaming et 14 actions médicales/Pharmacie/clinique préservées ou filtrées.
- Suppression du fallback de formulaires par préfixe ; aucun faux enregistrement de notes, livraison, stock, paie ou fichiers sans liaison canonique.
- Validation serveur fail-closed (`ENTERPRISE_ACTIVITY_ACTION_NOT_READY`), motifs accessibles FR/EN, CTA désactivée lorsqu'aucune intégration métier n'existe.
- QA `pnpm qa:hotfix-876-sector-activities` dans `qa:regression` (14 intégrations réelles suivies dans #878); aucune activation commerciale implicite ni changement de base.
- OWNER_E2E requis avant toute fusion ou livraison Production.

## 2026-10-17 — Hotfix #877 : liaison Activités entreprise ↔ Demandes internes ↔ Workflows

- Projection en lecture du statut EnterpriseRequest et de l'exécution effective EnterpriseWorkflowRun dans « Mes demandes » ; état non configuré/non démarré explicitement, sans lancer un workflow fictif.
- Liens profonds bidirectionnels avec contrôles RBAC/tenant ; workflow automatique visible s'il est publié et autorisé.
- Département/manager admissible et distinct du demandeur ; validation uniquement dans les modules canoniques, sans changement du worker Production.
- QA ciblée `pnpm qa:hotfix-877-activity-workflow` intégrée à regression ; OWNER_E2E indispensable.

## 2026-10-17 — Hotfix #873 : Activités entreprise et Gaming

- Espace convergé vers les workspaces ERP, actions sectorielles, Gaming Lounge reconnu et références validées côté serveur.
- Aucune mutation financière implicite : demandes liées à EnterpriseRequest avec toasts et conservation des saisies.
- QA pnpm qa:hotfix-873-activities et OWNER_E2E requis.

## 2026-10-17 — Hotfix #872 : Relations VIP / consentements et contraintes SQL

- Migration non destructive des CHECK de liaison d'identité sur les 23 types canoniques (dont VIP), sans modification des consentements ou accès dérivés.
- Feedback de demande par toasts globaux et erreur locale ; journalisation Prisma limitée au type et référence d'incident, sans données du formulaire.
- QA de cohérence des types, contrôles serveur, bénéfices et migration ; OWNER_E2E requis avant fusion.

## 2026-10-17 — HOTFIX P0 #863 complément : fiche de définition workflow plein écran

- **Ouvrir** une définition affiche désormais une vue plein écran avec retour explicite aux workflows, scroll interne, gestion du focus et des modifications non enregistrées, à la place de l'ancienne seconde colonne descendant en bas de page sur téléphone.
- Les commandes existantes de lancement, duplication de version, édition et publication conservent leurs contrôles. Une exécution lancée avec succès quitte la fiche et ouvre les Exécutions et sa timeline. Aucun nouveau droit ni accès ERP.
- Regression QA #863 renforcée ; E2E propriétaire mobile/desktop, FR/EN, clair/sombre et gestion des dialogues empilés restant requis. Aucun changement Prisma, Cron ou Production.

## 2026-10-17 — HOTFIX P0 #863 : lancement manuel des neuf templates Workflows

- Correction des libellés de liens ERP trompeurs : Clôture de caisse → Caisse, Paiements fournisseurs → Paiements, Factures fournisseurs → Fournisseurs, Écritures → Comptabilité, Clôture financière → Clôture financière ; messages et statuts FR/EN sans codes Prisma.
- Le sélecteur et le POST de lancement utilisent désormais le même contrat allow-listé et tenant-scoped pour les 12 types de sources pris en charge, y compris les cinq templates Finance du #861. Le POST refuse les états, tenants, propriétaires et sous-types de paiement interdits.
- Messages distincts en fonction des droits : entreprise sans objets, objets présents mais état inéligible (supervision autorisée uniquement), objets non visibles, défaut d'accès. Caisse OPEN → soumettre une clôture en Caisse avant tout lancement.
- Tests dédiés #863 sur les neuf templates (source, état, acteur, tenant, paiement fournisseur, liens, statuts et sécurité) câblés dans Quality et Migration ; E2E propriétaire requis pour la certification opérationnelle. Aucun template auto-publié, aucune mutation comptable créée, aucune migration ni variable d'environnement.

## 2026-10-17 — HOTFIX P0 #861 : reprise workflows + contrats Finance canoniques

- Production : worker Cron protégé par WORKFLOW_WORKER_ENABLED et cutoff temporel obligatoire WORKFLOW_EVENT_CUTOVER_AT, lecture seule signée dryRun, sans réexécution du backlog historique par défaut. La configuration CRON_SECRET doit être ajoutée en Production seulement après CI, OWNER_E2E et main READY.
- Reprise idempotente des validations déjà décidées par le rapprochement des liens entreprise/workflow/étape ; ne pas rejouer de transaction ERP.
- Cinq templates Finance deviennent compatibles en suivant les approbations canoniques existantes : facture fournisseur en deux décisions (review, approval), paiement, clôture de caisse, écriture, dossier financier de clôture. Aucun CREATE_APPROVAL fictif, aucun POST/CONFIRM/CLOSE automatique : décisions et mutations restent aux services et opérateurs habilités.
- Ajout de EnterpriseFinancialClose aux types workflow et mapping de module FINANCE_CLOSE, correction de la source du template.
- QA spécialisée #861 Quality/Migration, contrats WF-01 adaptés, docs et runbook de reprise/rollback. Aucune migration ni backfill automatique. OWNER_E2E #861 requis ; #857 et #852 restent en pause.

## 2026-10-17 — HOTFIX P1 #859 : workflows template save, approbateurs et dépenses

- Validation pré-sauvegarde et API avec chemins de champs localisés FR/EN pour les brouillons, sans révélation des erreurs Zod brutes. Version publiée immuable et conflit de modification conservés.
- Formulaire guidé des étapes ASSIGN et CREATE_APPROVAL existantes : stratégie, rôle/poste, utilisateur autorisé, département. JSON avancé conservé pour les experts.
- Candidates tenant-scoped parmi les membres actifs disposant du droit ERP approve, y compris les rôles personnalisés et postes. Le moteur revalide en temps réel cette permission, conserve le validateur désigné et les protections anti-auto-validation.
- Source dépense dans Finance / Budgets et dépenses : état vide contextualisé et lien de création, sans révélation de dossiers d'autres membres.
- QA spécialisée #859 en Quality et Migration. Pas de migration ni activation de scheduler, OWNER_E2E #859 nécessaire. #857 en attente.

## 2026-10-16 — WF-06S2E3 : preuve PostgreSQL de concurrence en fixtures isolées (#857, parent #852)

- QA **réelle PostgreSQL** sur base locale de test uniquement : 12 transactions concurrentes avec `FOR UPDATE SKIP LOCKED` et CAS, une seule insertion **dans une outbox fictive `WF857OutboxFixture`** à la validation du reçu fictif.
- Vérification du ROLLBACK avant commit (aucun reçu/event fictif persisté), du commit avant ACK (replay sans doublon), de deux entreprises, d'un tenant inactif, d'une mauvaise version, des fenêtres d'échéance et d'une contention de verrou PostgreSQL tenue puis libérée.
- Les tables `WF857*` sont créées/détruites **uniquement dans la DB CI locale `*test*`** ; aucun objet Prisma/migration nouveau ni écriture dans des tables de run/outbox/receipts ERP réelles.
- CI Quality + Migration pour cette QA ; CI transverses + OWNER_E2E #857 requis avant merge. **Ce n'est pas le dispatcher de production** : acteur/source/quotas/abonnements live, vraie migration d'état, worker, kill-switch et exactly-once d'effets métier restent #852.

## 2026-10-18 — Issue #878 (vague 1) : Activités vers les vrais modules Temps et Livrables

- Raccordement exclusif des deux anciens blocs `PROFESSIONAL_SERVICES.DECLARE_TIME_WORKED` et `PROFESSIONAL_SERVICES.SUBMIT_DELIVERABLE` vers `TIME_ATTENDANCE` et `TIME_DELIVERABLES` après vérification du module, de l'entitlement et des permissions.
- Ouverture des vrais formulaires Timesheets/Livrables seulement lorsque leurs propres API autorisent l'écriture ; pas de création implicite, retour 422 maintenu dans l'ancien POST Activités.
- 12 opérations restantes inchangées et suivies dans #878. QA `qa:hotfix-878-handoffs`, documentation et OWNER_E2E requis avant toute livraison Production.

## 2026-10-17 — Hotfix #876 : contrats explicites des Activités sectorielles

- Audit de 94 actions historiques et matrice de couverture documentée : 60 demandes sectorielles explicites, 14 opérations non conformes bloquées, 6 Hôtellerie/Gaming et 14 actions médicales/Pharmacie/clinique préservées ou filtrées.
- Suppression du fallback de formulaires par préfixe ; aucun faux enregistrement de notes, livraison, stock, paie ou fichiers sans liaison canonique.
- Validation serveur fail-closed (`ENTERPRISE_ACTIVITY_ACTION_NOT_READY`), motifs accessibles FR/EN, CTA désactivée lorsqu'aucune intégration métier n'existe.
- QA `pnpm qa:hotfix-876-sector-activities` dans `qa:regression` (14 intégrations réelles suivies dans #878); aucune activation commerciale implicite ni changement de base.
- OWNER_E2E requis avant toute fusion ou livraison Production.

## 2026-10-17 — Hotfix #877 : liaison Activités entreprise ↔ Demandes internes ↔ Workflows

- Projection en lecture du statut EnterpriseRequest et de l'exécution effective EnterpriseWorkflowRun dans « Mes demandes » ; état non configuré/non démarré explicitement, sans lancer un workflow fictif.
- Liens profonds bidirectionnels avec contrôles RBAC/tenant ; workflow automatique visible s'il est publié et autorisé.
- Département/manager admissible et distinct du demandeur ; validation uniquement dans les modules canoniques, sans changement du worker Production.
- QA ciblée `pnpm qa:hotfix-877-activity-workflow` intégrée à regression ; OWNER_E2E indispensable.

## 2026-10-17 — Hotfix #873 : Activités entreprise et Gaming

- Espace convergé vers les workspaces ERP, actions sectorielles, Gaming Lounge reconnu et références validées côté serveur.
- Aucune mutation financière implicite : demandes liées à EnterpriseRequest avec toasts et conservation des saisies.
- QA pnpm qa:hotfix-873-activities et OWNER_E2E requis.

## 2026-10-17 — Hotfix #872 : Relations VIP / consentements et contraintes SQL

- Migration non destructive des CHECK de liaison d'identité sur les 23 types canoniques (dont VIP), sans modification des consentements ou accès dérivés.
- Feedback de demande par toasts globaux et erreur locale ; journalisation Prisma limitée au type et référence d'incident, sans données du formulaire.
- QA de cohérence des types, contrôles serveur, bénéfices et migration ; OWNER_E2E requis avant fusion.

## 2026-10-17 — HOTFIX P0 #863 complément : fiche de définition workflow plein écran

- **Ouvrir** une définition affiche désormais une vue plein écran avec retour explicite aux workflows, scroll interne, gestion du focus et des modifications non enregistrées, à la place de l'ancienne seconde colonne descendant en bas de page sur téléphone.
- Les commandes existantes de lancement, duplication de version, édition et publication conservent leurs contrôles. Une exécution lancée avec succès quitte la fiche et ouvre les Exécutions et sa timeline. Aucun nouveau droit ni accès ERP.
- Regression QA #863 renforcée ; E2E propriétaire mobile/desktop, FR/EN, clair/sombre et gestion des dialogues empilés restant requis. Aucun changement Prisma, Cron ou Production.

## 2026-10-17 — HOTFIX P0 #863 : lancement manuel des neuf templates Workflows

- Correction des libellés de liens ERP trompeurs : Clôture de caisse → Caisse, Paiements fournisseurs → Paiements, Factures fournisseurs → Fournisseurs, Écritures → Comptabilité, Clôture financière → Clôture financière ; messages et statuts FR/EN sans codes Prisma.
- Le sélecteur et le POST de lancement utilisent désormais le même contrat allow-listé et tenant-scoped pour les 12 types de sources pris en charge, y compris les cinq templates Finance du #861. Le POST refuse les états, tenants, propriétaires et sous-types de paiement interdits.
- Messages distincts en fonction des droits : entreprise sans objets, objets présents mais état inéligible (supervision autorisée uniquement), objets non visibles, défaut d'accès. Caisse OPEN → soumettre une clôture en Caisse avant tout lancement.
- Tests dédiés #863 sur les neuf templates (source, état, acteur, tenant, paiement fournisseur, liens, statuts et sécurité) câblés dans Quality et Migration ; E2E propriétaire requis pour la certification opérationnelle. Aucun template auto-publié, aucune mutation comptable créée, aucune migration ni variable d'environnement.

## 2026-10-17 — HOTFIX P0 #861 : reprise workflows + contrats Finance canoniques

- Production : worker Cron protégé par WORKFLOW_WORKER_ENABLED et cutoff temporel obligatoire WORKFLOW_EVENT_CUTOVER_AT, lecture seule signée dryRun, sans réexécution du backlog historique par défaut. La configuration CRON_SECRET doit être ajoutée en Production seulement après CI, OWNER_E2E et main READY.
- Reprise idempotente des validations déjà décidées par le rapprochement des liens entreprise/workflow/étape ; ne pas rejouer de transaction ERP.
- Cinq templates Finance deviennent compatibles en suivant les approbations canoniques existantes : facture fournisseur en deux décisions (review, approval), paiement, clôture de caisse, écriture, dossier financier de clôture. Aucun CREATE_APPROVAL fictif, aucun POST/CONFIRM/CLOSE automatique : décisions et mutations restent aux services et opérateurs habilités.
- Ajout de EnterpriseFinancialClose aux types workflow et mapping de module FINANCE_CLOSE, correction de la source du template.
- QA spécialisée #861 Quality/Migration, contrats WF-01 adaptés, docs et runbook de reprise/rollback. Aucune migration ni backfill automatique. OWNER_E2E #861 requis ; #857 et #852 restent en pause.

## 2026-10-17 — HOTFIX P1 #859 : workflows template save, approbateurs et dépenses

- Validation pré-sauvegarde et API avec chemins de champs localisés FR/EN pour les brouillons, sans révélation des erreurs Zod brutes. Version publiée immuable et conflit de modification conservés.
- Formulaire guidé des étapes ASSIGN et CREATE_APPROVAL existantes : stratégie, rôle/poste, utilisateur autorisé, département. JSON avancé conservé pour les experts.
- Candidates tenant-scoped parmi les membres actifs disposant du droit ERP approve, y compris les rôles personnalisés et postes. Le moteur revalide en temps réel cette permission, conserve le validateur désigné et les protections anti-auto-validation.
- Source dépense dans Finance / Budgets et dépenses : état vide contextualisé et lien de création, sans révélation de dossiers d'autres membres.
- QA spécialisée #859 en Quality et Migration. Pas de migration ni activation de scheduler, OWNER_E2E #859 nécessaire. #857 en attente.

## 2026-10-16 — WF-06S2E2 : contrat logique de lease / fencing, sans activation (#855, parent #852 / #843)

- Contrat pur d'intention `INERT_LEASE_PLAN_ONLY` : clé locale tenant/schedule/version/date/heure identique à WF-06A, validation du reçu RESERVED intact, fenêtre 24h, révision attendue et tentative bornée.
- Décision `INERT_LEASE_FENCE_ONLY` sur un reçu CLAIMED **hypothétique** : refus de token erroné/périmé, bail expiré, nombre de tentatives dépassé ou effet run/outbox déjà lié. Aucune exposition du token ni mutation SQL.
- Tests déterministes : 12 propositions de CAS simulées (pas une preuve de concurrence DB), DST New York fall-back, deux tenants, révision/version, expiry/replay; intégrés aux pipelines Quality et Migration.
- **Aucune modification de l'état RESERVED imposé par PostgreSQL #850**, du cron, worker, API, schéma, permissions commerciales, ni création de run/outbox. Le dispatcher transactionnel réel, les droits live sous verrou et le kill-switch restent #852. OWNER_E2E #855 requis avant merge.

## 2026-10-16 — WF-06S2E1 : inventaire verrouillé mais inerte des occurrences (#853, parent #852 / #843)

- Nouveau probe SQL multi-tenant strictement **SELECT FOR UPDATE SKIP LOCKED**, borné à 20 occurrences dues dans une fenêtre de 24 h, sur entreprise CLIENT active. Le verrou est libéré en fin de transaction; aucune écriture.
- Les informations retournées sont seulement l'identifiant d'occurrence et des métadonnées d'horaire, clairement **NON EXÉCUTABLES**; aucun acteur, document, paiement, source ERP ou droit d'exécution n'est exposé.
- QA PostgreSQL de 3 tenants, 25 occurrences dues, compétition de verrous et 0 effet dans Quality/Migration. Aucun changement de migration, schéma, route, Cron, worker ni statut DB. OWNER_E2E #853 requis; #852 reste ouvert pour le dispatcher atomique réel.

## 2026-10-16 — WF-06S2D : reçus d'exécution inertes (#850, parent #843)

- Migration additive des champs de claim/lease/tentative/run/outbox sur les occurrences ; relations tenant-aware vers les objets canoniques et unicité en base.
- Deux CHECKs PostgreSQL maintiennent le statut RESERVED et interdisent toute utilisation anticipée des champs d'exécution.
- QA PostgreSQL two-tenants intégrée à Quality/Migration. Aucun Cron, aucun worker, aucune API ou activation ; E2E propriétaire #850 requis avant fusion.

## 2026-10-16 — WF-06S2C : préflight inertiel de scheduler (#848, parent #843 / #819)

- Service serveur strictement **lecture seule** pour horaires `DISABLED` : revalidation live du tenant/acteur/entitlement WORKFLOWS/source ERP/version publiée, validation DST SKIP/FIRST et curseur canonique.
- Garde de rattrapage **24 heures** et plafonds anti-flood **50 horaires/entreprise, 10/définition** (techniques, non quotas commerciaux) ; retour `INERT_READINESS_ONLY` sans données privées ni autorisation d'exécution.
- QA PostgreSQL multi-tenant, révocations, DST et plafonds dans Quality/Migration. **Aucun worker, nouvelle API publique, status ENABLED, run ou effet métier** ; OWNER_E2E #848 distinct avant fusion.

## 2026-10-16 — WF-06S2B : attestation métier inerte source et acteur (#846, parent #843)

- PATCH sécurisé d'un mandat pour un horaire strictement DISABLED ; source ERP persistée vérifiée par adaptateur tenant-scoped et acteur personnel revalidé sans compte système implicite.
- Migration additive de quatre colonnes nullable et contrainte CHECK tout-ou-rien ; version courante PUBLISHED, CAS revision, membership actif, same-origin, rate-limit et audit.
- Tests PostgreSQL sur deux entreprises et API contrôlée dans Quality/Migration. L'activation, les quotas, l'outbox, les retries et le worker restent exclusivement à réaliser dans #843 ; OWNER_E2E #846 avant toute fusion.

## 2026-10-16 — WF-06S2A : préparation serveur des horaires désactivés (#844, parent #843 / #819)

- Création et lecture paginée d'horaires `DISABLED` depuis une API entreprise vérifiant session, membership, permission WORKFLOWS, entitlement/source ERP, same-origin et audit ; aucun statut d'activation client.
- Le service conserve la définition ACTIVE et la version PUBLISHED courante sous contrôle tenant, enregistre le prochain curseur selon DST SKIP/FIRST et ne produit **aucun run, événement, reçu ou effet ERP**.
- QA PostgreSQL réelle pour source/version/tenant/membership/DST et refus ENABLED, ajoutée à Quality/Migration ; activation réelle, acteur/source et outbox restent dans #843. OWNER_E2E #844 et CI avant fusion.

## 2026-10-16 — WF-06S1 : ledger des horaires inactif par défaut (#841, parent #819)

- Schéma Prisma/PostgreSQL additif pour horaires et occurrences tenant-scoped ; FK composites définition/version et index uniques par date/heure locale et clé d'occurrence.
- Réservation transactionnelle du reçu et progression CAS du curseur sous verrou PostgreSQL `FOR UPDATE SKIP LOCKED`, refus de dates DST incohérentes et d'exécutions sur versions non courantes.
- QA PostgreSQL 12 concurrents, isolation tenant, reprise/replay et absence d'effet métier intégrée aux gates Quality/Migration. **Aucune API, aucun scheduler, aucun run ou event activé** ; OWNER_E2E #841 requis avant merge.

## 2026-10-16 — WF-06B : conditions AND/OR et mapping typé non activés (#839 / #819)

- Schéma récursif strict (profondeur 4, 24 feuilles, 31 nœuds), prévalidation intégrale des branches et évaluation via adapter conditionnel canonique.
- Mapping de variables bornées à 16 champs / 4 Ko, chaque source exige l'allow-list métier et une permission de projection séparée. Valeurs scalaires, nombres exacts sous forme de chaîne, aucune entrée arbitraire.
- Rejet des sources cross-tenant avant lecture et borne pré-parsing d'arbres récursifs (même profondeur extrême), pour éviter une saturation de pile.
- QA ciblée intégrée à la régression ; RFC sécurité et rollback documentés. **Pas d'activation dans le moteur, aucune migration, OWNER_E2E #839 requis avant merge**.

## 2026-10-16 — WF-06A : contrat horaire déterministe non activé (#837 / #819)

- Tranche pure : planificateur DAILY/WEEKLY à fuseau IANA, fenêtres bornées, clé tenant/version/date locale, politiques DST SKIP/FIRST explicites et testées.
- RFC de la suite : scheduler/outbox/UNIQUE et variables, branches parallèles, loops, sous-workflows, quotas et compatibilité V1.
- Ne crée aucune table, aucun Cron, aucun déclencheur et aucune automation client active. OWNER_E2E et Quality/Migration Gates exigés avant fusion.

## 2026-10-16 — WF-05 : studio visuel interactif en PR DRAFT (#818)
> Statut historique — note incluse dans la release Production v1.1.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.1.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Ajout d'une projection pure graphe canonique ↔ coordonnées visuelles versionnées, sans moteur parallèle, migration ou effets métier.
- QA sur 10 nœuds et métadonnées conservant conditions, branches, ordre et configs ; ADR sur le choix futur de canvas et l'accessibilité.
- Intégration d'un studio React/SVG sur la branche : positions par pointeur/clavier, zoom, connexions typées, édition de libellés, undo/redo, fallback liste sur mobile et sauvegarde canonique des métadonnées visuelles.
- Duplication contrôlée d'étape non terminale, édition des configurations avancées validée par schéma métier et garde serveur transactionnelle contre écrasement d'un brouillon concurrent.
- Deux QA obligatoires : projection/éditeur 10 nœuds et conflit de sauvegarde avec verrou et refus des éditions cross-tenant/publiées.
- #816/#817 sont fusionnés en Production ; l'éditeur visuel de #818 reste **non déployé**, dans l'attente des tests navigateur et de OWNER_E2E #818.

## 2026-10-16 — WF-04 : diagnostics workflow par périmètre et latences (#817)

- Ajout d'échantillons p50/p95/p99 et d'âges d'attente, avec horodatage, fenêtre de 30 jours, limite explicite de 500 exécutions et null pour données manquantes.
- Les mesures restent limitées aux exécutions autorisées au membre/tenant/module.
- Les deux workers remontent le nombre de leases expirées du outbox interne (pas de confusion avec un KPI tenant).
- Nouveau runbook d'incident et QA de calcul/visibilité intégrée à la régression ; aucun nouveau stockage ni secret.
- Dépend de #816 avant toute fusion ; OWNER_E2E #817 restant à effectuer.

## 2026-10-16 — WF-03 : publication immuable et démarrage manuel (#816)

- Blocage serveur des modifications de déclencheurs, type métier et autorisation de lancement après première publication ; transaction de publication avec revue et contrôle de concurrence SERIALIZABLE.
- Correction du catalogue Workflows d’Activités : statut de définition ACTIVE avec version PUBLISHED, sans reprise legacy.
- Sélection d’objets ERP tenant/actor-scoped pour sept familles certifiées et lancement manuel depuis le module Workflows ; liens profonds runId.
- Exécutions désormais paginées et filtrables côté interface ; nouvelle QA de régression WF-03.
- Aucun changement Prisma et aucun secret ; validation OWNER_E2E #816 encore requise avant livraison.

## 2026-10-15 — WF-02 : autorisations et visibilité des workflows (#815)

- verrouille les routes Workflows derrière le module et l'entitlement canonique, sans bypass MANAGER/DTSC ;
- vérifie les modules ERP sources pour les opérations de définition et d'exécution ;
- limite les métriques au même périmètre visible que les runs et filtre les détails des étapes non assignées ;
- bloque le mandat d’exécution révoqué sans choisir silencieusement un autre acteur ;
- ajoute une QA de sécurité obligatoire et le contrat docs/WORKFLOW_SECURITY_POLICY.md ;
- OWNER_E2E #815 reste requis avant fusion et Production.

## 2026-10-15 — WF-01 : contrats ERP des workflows (#814)

- unifie les contrôles de compatibilité du catalogue et de publication avec les capacités des adaptateurs et leurs services de validation canoniques ;
- signale les cinq modèles financiers incompatibles en FR/EN et refuse leur création/publication sans activer de décision financière automatique ;
- vérifie les champs, types, résultats possibles, priorités et branches de repli de toutes les transitions ;
- recharge l’objet après action métier, contrôle son tenant/identité/révision et choisit la branche sur l’état courant ;
- réutilise les correspondances ERP transverses et le registre canonique pour les dix-sept objets sources ; aucune migration ni conversion du catalogue historique ;
- ajoute les tests de contrat et d’intégration PostgreSQL obligatoires ; dépend de #813 et reste soumis à OWNER_E2E avant fusion.

## 2026-10-15 — WF-00 : reprise durable des workflows (#813)

- conserve l’échéance des attentes et protège la reprise/finalisation par bail et révision atomiques ;
- récupère les événements PROCESSING expirés dans les deux workers, avec retries bornés et état DEAD ;
- enregistre les nouvelles tâches et leur reçu dans une transaction, réconcilie les validations/notifications prouvées et bloque les effets indéterminés ;
- protège l’annulation contre les finalisations tardives et retire les jetons d’exécution des API ;
- ajoute des messages de récupération FR/EN, une QA comportementale PostgreSQL obligatoire en CI et un runbook ;
- migration additive ; OWNER_E2E requis avant fusion, aucune livraison Production revendiquée par cette entrée.

## 2026-10-13 — SCALE-7K-A : isoler la dérive de latence et classifier l'idle-in-transaction (#795)

- ajoute les P95/P99 globaux et Dashboard par fenêtres écoulées de 5 minutes dans k6 durant le soak, sans changer les seuils ;
- enrichit l'observabilité PostgreSQL existante de comptages anonymes des attentes idle en transaction (Client / Lock / autre), sans nouvelle requête ;
- archive un résumé temporel borné des événements dans la certification et une QA comportementale fail-closed ;
- maintient toutes les protections et SLO, la dérogation Dashboard limitée au 10 novembre et la progression OWNER ;
- le gain de capacité n'est pas revendiqué avant une nouvelle certification de charge, avec remédiation runtime encore suivie en #788.

## 2026-10-10 — SCALE-7J-B : réduire les lectures d'accès ERP redondantes (#793)

- le résolveur de modules réutilise la liste des modules et le sous-secteur déjà présents dans les entitlements, au lieu de refaire deux requêtes indépendantes ;
- conserve les refus et la précédence des modules canoniques/aliases et un repli restrictif en cas de snapshot absent ;
- dans les tâches Collaboration, lance les deux vérifications membership/capabilities en parallèle sans en omettre aucune ;
- ajoute une QA d'indexation canonique et de conservation des garde-fous RBAC/SLO, avec aucune migration ni nouvelle Preview ;
- impact P95/P99 Production à déterminer par un nouveau 500-ramp OWNER après livraison.

## 2026-10-10 — SCALE-7J : diagnostics Shop/Collaboration et session Dashboard (#788)

- réutilise la session déjà vérifiée du Dashboard pour AppShell sans toucher aux permissions ;
- mesure access/data dans les GET Shop/Collaboration autorisés et les agrège sans secrets dans le rapport k6 ;
- garde les SLO globaux, sectoriels, la politique temporaire #789 et la gate idle-in-transaction zéro inchangés ;
- ajoute une QA comportementale ; le gain réel et le 500-ramp restent à vérifier en Production.

## 2026-10-10 — SCALE-7 : P99 Dashboard temporaire daté (#789)

- adapte exclusivement le seuil P99 du Dashboard à **<2 500 ms** pour le palier de **500 utilisateurs virtuels**, jusqu'au **10 novembre 2026 00:00 UTC** exclu ; retour automatique à **<2 000 ms** ensuite ;
- partage une politique JSON versionnée entre k6 et le rapport de certification et archive le seuil effectif avec la preuve ;
- préserve P95 Dashboard et tous les autres SLO, isolation multi-tenant, DB/Redis et gate idle-in-transaction **strictement zéro** ;
- garde la certification 500-ramp de #779 ouverte tant que le résultat officiel n'est pas PASS ; dette P99 et transaction suivie par #788 ;
- ne modifie ni runtime produit, ni Prisma, ni secrets ; aucun déploiement Vercel Preview.

## 2026-10-08 — Hotfix #786 : Enforcement serveur des avantages relationnels

- donne un contrat `ENTERPRISE_BENEFITS` explicite aux 22 types de relation configurables ;
- ajoute un resolver serveur unique pour audience, rôle, attribution, dates, devise, montant minimum, conditions contrôlées, cible module, cumul et quotas ;
- refuse les conditions JSON inconnues, revalide les références site/article/catégorie dans le tenant et refuse toute cible métier non couverte par un adaptateur certifié ;
- refuse tout contexte transactionnel fourni par le navigateur dans les demandes/décisions : seuls les adaptateurs serveur peuvent attester un contexte d’exécution ;
- ajoute un ledger de preuve d’effet métier et interdit le faux statut `CONSUMED` sans exécution vérifiée ;
- applique réellement les remises/prix fixes relationnels compatibles dans le moteur Retail POS avant persistance de la vente ;
- lie atomiquement l’effet au vrai `EnterpriseRetailSale` et au vrai `businessPartyId`, avec idempotence et verrouillage ;
- rétablit le quota lors de l’annulation d’un ticket ;
- conserve promotions, fidélité et stored value Retail comme moteurs/ledgers canoniques distincts ;
- ajoute un aperçu serveur des avantages dans le POS avant encaissement et désactive les avantages automatiques lors d’un override manuel ;
- OWNER_E2E requis avant fusion.

## 2026-10-08 — Hotfix #783 : Découvrabilité de Relations & avantages

- corrige **Administration entreprise → Modules → Ouvrir le module** pour consommer la destination canonique réellement autorisée au lieu de reconstruire `/enterprise-modules/<code>` ;
- ajoute un raccourci **Relations & avantages** dans **Entreprise & ERP** lorsque le module est renvoyé par le resolver de navigation ;
- ajoute le même accès dans le rail secondaire de **Administration entreprise**, sans exposer le raccourci lorsqu’il est refusé ;
- conserve le registre ERP et `getEnterpriseNavigationModules()` comme sources de vérité uniques ;
- ajoute `qa:hotfix-783-relationship-benefits-navigation` à la régression ;
- aucun changement Prisma ni migration ;
- OWNER_E2E requis avant fusion.

## 2026-10-07 — Hotfix #781 : Relations & avantages client–entreprise

- ajoute le module canonique `RELATIONSHIP_BENEFITS`, BUSINESS+, avec migration additive et isolation par `organizationId` ;
- étend les types de relation sectoriels sans modifier les relations historiques ;
- ajoute catalogue, audiences, attributions explicites et usages idempotents avec quotas ;
- garde `EnterpriseIdentityLink` et le résolveur serveur comme autorité avant affichage et avant utilisation ;
- transforme le détail d’une relation active dans `/enterprise-links` en façade d’avantages utilisables sans membership tenant ;
- agrège fidélité et avoirs Retail depuis les ledgers existants, sans dual-write ;
- ajoute notifications, audit, rate limiting, contrôle same-origin et transitions concurrentes protégées ;
- OWNER_E2E documenté dans `docs/HOTFIX_781_RELATIONSHIP_BENEFITS.md` et encore NOT_EXECUTED avant validation propriétaire.

## 2026-10-06 — SCALE-7I Dashboard workspace overlap (#779)

- part du 500-ramp Production `37466782724` sur `c839d19a1f65710b46cc7205e9f5257bf7f25eb4`, où le Dashboard reste le principal résidu de latence ;
- supprime une barrière séquentielle artificielle dans `getPersonalWorkspaceSummary()` ;
- démarre memberships, relations, support, conversations, usage billing et résumé commercial en parallèle ;
- conserve les lectures notifications après résolution des memberships car leur scope de visibilité en dépend ;
- ne modifie aucune donnée, permission, entitlement, SLO ou règle multi-tenant ;
- ajoute `qa:scale7i-dashboard-workspace-barrier` à la régression canonique.

## 2026-10-06 — SCALE-7H Dashboard/Collaboration tail (#777)

- part du 500-ramp Production `37426549774` sur `312033fab1ea8603df3bf15453c4046cee031ad3` : global P95/P99 930,24 / 2 148,25 ms, Dashboard 1 198,10 / 2 261,27 ms, Collaboration 898,56 / 2 114,48 ms ;
- réutilise dans l’AppShell les memberships et le compteur de relations déjà calculés par le Dashboard ;
- enrichit le snapshot workspace avec logo et branding déjà présents dans la même lecture membership ;
- remplace le calcul Collaboration non-lu en deux requêtes par un unique COUNT relationnel conservant le scope tenant et les exclusions existantes ;
- conserve strictement les SLO SCALE-7, le pool Prisma maximal à 9 et la gate idle-in-transaction à zéro ;
- ajoute `qa:scale7h-dashboard-collaboration-tail` à la régression canonique.

## 2026-10-04 — SCALE-7G AppShell Dashboard tail hardening (#775)

- part du 500-ramp Production `37162367435` sur `f725fe1ff149ceac11f00ffed6824e256806181a`, où les gates globales passent mais Dashboard reste à P95/P99 1 034,01 / 2 525,42 ms ;
- réutilise dans l’AppShell les compteurs Dashboard exacts déjà calculés pour les notifications et invitations au lieu de les relire ;
- ne charge le dossier collaborateur interne que dans le contexte `DTSC_INTERNAL` où il est effectivement consommé ;
- résout navigation ERP et décision Administration depuis un unique snapshot d’accès canonique ;
- évite les vérifications bloc par bloc pour un administrateur entreprise déjà vérifié, tout en réutilisant la décision d’entitlement canonique ;
- enrichit l’observabilité idle-in-transaction avec des classes d’âge agrégées non sensibles sans modifier la gate stricte zéro ;
- conserve les SLO, l’isolation tenant, le pool Prisma maximal à 9 et l’absence de cache RBAC/commercial ;
- ajoute `qa:scale7g-appshell-tail` à la régression canonique.

## 2026-10-02 — SCALE-7F 500-soak Dashboard tail hardening (#771)

- réutilise le timeout de session signé dans le JWT au lieu de relire systématiquement la préférence en DB ;
- réduit les identity-links workspace à un seul round-trip avec jointure Organization ;
- fusionne abonnement personnel, usage du jour et nombre de documents dans une projection DB exacte ;
- conserve les notifications, RBAC, isolation et entitlements canoniques inchangés ;
- conserve les SLO workload P95/P99 et la gate idle-in-transaction zéro ;
- ajoute `qa:scale7f-soak-dashboard-tail` à la régression canonique ;
- aucun cache RBAC, aucune migration, aucun pool Prisma >9.

## 2026-10-02 — Hotfix #773 : session de caisse visible dans les financements

- corrige le faux état « aucune session » utilisé auparavant comme simple placeholder du select ;
- conserve le filtrage strict par organisation, compte financier exact et statut `OPEN` ;
- pré-sélectionne uniquement l’unique session compatible lorsque le résultat initial n’est pas filtré ;
- conserve un choix explicite lorsqu’il existe plusieurs sessions compatibles ;
- rend la recherche par numéro de session effective dans le lookup Trésorerie ;
- ajoute une QA ciblée #773 à la régression canonique et prépare l’OWNER_E2E du parcours Caisse → Financement ;
- aucune migration, aucun relâchement RBAC/multi-tenant et aucun changement d’entitlement.

## 2026-10-02 — SCALE-7E CI-proven staged progression (#768)

- remplace le registre statique vide comme verrou d'exécution par des preuves `CI_PROVEN` GitHub Actions ;
- accepte uniquement les résultats `SCALE7_RESULT_JSON` publiés par `github-actions[bot]` sur l'Issue #360 ;
- recoupe le run, le workflow, la conclusion et le SHA via l'API Actions ;
- autorise la réutilisation d'un PASS parent uniquement à travers un diff SCALE-7 strictement gouvernance/QA/documentation ;
- invalide automatiquement une preuve antérieure si un fichier applicatif/runtime a changé ;
- conserve le registre versionné comme archive CTO distincte ;
- aucun SLO, pool Prisma, schéma ou secret modifié.

## 2026-10-02 — SCALE-7D Dashboard workload and report alignment (#764)

- parallélise les lectures memberships/identity-links du Dashboard ;
- borne la seconde rafale du workspace à neuf tâches DB-backed ;
- remplace les entitlements ERP complets par un résumé commercial minimal pour le Dashboard ;
- ajoute les gates P95/P99 par workload au rapport SCALE-7 sanitizé ;
- publie les percentiles workloads dans le résultat OWNER ;
- ajoute `qa:scale7d-dashboard-workload-report` à la régression canonique ;
- aucun SLO abaissé, aucune migration, aucun pool Prisma >9.

## 2026-10-02 — SCALE-7C 500-ramp tail/isolation/transaction hardening (#760)

- réutilise la session déjà vérifiée du Dashboard et parallélise les lectures utilisateur/préférence de session sans changer le contrat métier ;
- retire une relecture `Organization` du GET business-context après membership actif validé ;
- ajoute une reprise transport-only aux probes cross-tenant tout en gardant isolation = 100 % ;
- enrichit la preuve SCALE-7 avec le nombre et l’âge maximal des sessions idle-in-transaction, gate zéro inchangée ;
- ajoute `qa:scale7c-tail-isolation-transaction` à la régression canonique ;
- aucun changement de SLO, Prisma >9, migration, secret ou Preview Vercel.

## 2026-10-01 — SCALE-7B #754 : réduction des read-paths 500-ramp et IA Entreprise représentative

### Corrigé

- Le Dashboard réutilise une seule lecture `OrganizationMember` pour les organisations actives, invitations et règles de visibilité des notifications, au lieu de relire trois fois le même périmètre utilisateur.
- La projection des relations d’identité du Dashboard ne charge plus `EnterprisePersonIdentity` lorsque la page n’utilise que la relation et l’organisation.
- La résolution des entitlements organisation parallélise contexte commercial, modules organisation et sous-type métier au lieu d’attendre le contexte commercial avant les autres lectures.
- Le GET Retail ventes peut demander uniquement la décision `read`; il n’exécute plus les résolutions `write` et `manage` dont cette route ne consomme aucun résultat. Le comportement par défaut des autres routes reste inchangé.
- SCALE-7 utilise désormais `POST /api/enterprise/ai/chat` avec l’`organizationId` du tenant synthétique courant, `useKnowledge=false`, `useTools=false` et raisonnement AUTO.
- Le chatbot général `/api/chat/v2`, volontairement PERSONAL, n’est plus utilisé comme proxy de capacité IA Entreprise et ne mesure donc plus artificiellement les plafonds d’admission STARTER/personal.
- Une QA dédiée `qa:scale7b-readpath-ai-latency` protège ces réductions de fan-out et reste incluse dans la régression canonique.

### Preuve de départ

- Run Production `36906230174` : 500 VU / 740 s / 35 704 requêtes.
- HTTP 0.6218%, checks 99.376%, isolation 100%, DB 6.99%, Redis OK et aucun `P2024`.
- P95 global 1 190.43 ms / P99 3 118.61 ms.
- Dashboard 1 950.49 / 3 504.73 ms ; Retail 1 206.44 / 2 598.60 ms ; Collaboration 871.71 / 2 284.22 ms.
- Les 222 échecs de checks correspondent aux requêtes IA non-2xx ; les lectures Dashboard/Notifications/Enterprise/Shop/Tasks n’ont pas d’échec fonctionnel.

### Contraintes

- Aucun SLO n’est abaissé.
- `connection_limit=9` reste le maximum autorisé dans ce lot.
- Aucun Preview Vercel.
- Le 500-ramp Production doit être rejoué après merge + READY ; aucun 500-soak n’est autorisé avant PASS.

## 2026-10-01 — SCALE-7A #751 : métrique d’isolation correcte et candidat Prisma 9
> Statut historique — note incluse dans la release Production v1.1.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.1.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

### Corrigé

- Les sondes cross-tenant 403/404 de SCALE-7 utilisent désormais un `responseCallback` k6 par requête avec `http.expectedStatuses(403, 404)`.
- Cette correction ne change ni le check explicite d’isolation ni le gate `tenant_isolation_pass == 1`; elle empêche seulement ces refus attendus d’alimenter artificiellement `http_req_failed`.
- Aucun 4xx n’est marqué globalement comme attendu : seules les deux sondes `tenant-isolation` utilisent ce callback.
- Le défaut Prisma Neon pooled passe de `connection_limit=5` à `9`, uniquement lorsque l’opérateur n’a pas fourni de valeur explicite.
- `pool_timeout=5` et `connect_timeout=10` restent inchangés.
- L’observabilité continue d’exposer la valeur effective sans révéler DSN, hôte, rôle ou identifiants.

### Preuve de départ

- SCALE-7 run `36899333815` : 500 VU, 35 586 requêtes, checks 99.797%, isolation 100%, P95 1 502.52 ms, P99 5 079.16 ms.
- 1 158 des 1 230 `http_req_failed` provenaient des 403/404 d’isolation pourtant validés.
- PostgreSQL restait à 43 / 901 connexions max (4.77%), mais des `P2024` Prisma apparaissaient avec `connection_limit=5`.
- #416 avait pré-autorisé 9 comme prochain et dernier candidat sans nouvelle décision.

### Validation requise

- CI complète avant merge.
- Production uniquement depuis `main`, sans Preview Vercel.
- Rerun obligatoire `RUN_SCALE7_500_RAMP`; 500-soak reste interdit tant que le ramp n’est pas PASS.

## 2026-10-01 — SCALE-7D #720 : délégation middleware exacte pour l’observabilité OIDC

### Corrigé

- Le run Production `36894170660` a confirmé que le pool OIDC restait opérationnel (**2 tenants / 50 identités**), mais que `middleware.ts` renvoyait `401` sur `/api/admin/scalability/observability` avant l’exécution du handler OIDC.
- Le middleware délègue désormais uniquement l’URL exacte `/api/admin/scalability/observability` lorsqu’un header `Authorization: Bearer ...` est présent.
- Cette délégation n’authentifie personne : le handler conserve la vérification GitHub Actions OIDC complète, l’audience `dtsc-scale7`, le workflow/ref exacts et l’Origin same-origin.
- Toutes les autres routes `/api/admin/*` continuent d’exiger la session DTSC interne dans le middleware.
- Les QA SCALE-7 et SCALE-0B interdisent explicitement un bypass par préfixe `/api/admin/scalability/*`.

### Validation requise

- CI complète avant merge.
- Après Production READY, relancer `RUN_SCALE7_500_RAMP`; #720 reste ouverte tant que le run n’a pas franchi provisioning + observabilité et atteint k6.

## 2026-10-01 — SCALE-7D #720 : observabilité de certification gouvernée par OIDC

### Corrigé

- Le provisioning GitHub Actions OIDC de SCALE-7, déjà livré par #721, est conservé comme autorité du pool synthétique multi-tenant.
- La lecture `/api/admin/scalability/observability` accepte désormais le même OIDC **uniquement** pour le workflow officiel SCALE-7 sur `main`, avec audience, repository, ref, workflow, event et signature déjà vérifiés par le validateur canonique.
- Le chemin humain Administration DTSC reste inchangé et continue d’exiger `SECURITY_READ`.
- Le workflow SCALE-7 ne dépend plus de `SCALE7_CTO_SESSION_COOKIE` ni du fallback `SCALE1_CTO_SESSION_COOKIE`, qui peuvent expirer avant une certification.
- Les snapshots initiaux et live utilisent un bearer OIDC court avec `Origin` exact ; pendant les profils longs, le token est renouvelé avant expiration.
- Aucun token OIDC, cookie, tenant ou secret n’est ajouté aux artefacts de certification.

### Preuve ayant motivé le correctif

- Run Production `36701057542` : provisioning OIDC **SUCCESS**, pool **2 tenants / 50 identités**, progression 500-ramp autorisée.
- Le même run s’est arrêté avant k6 sur un `401` du snapshot CTO hérité ; #720 supprime ce dernier prérequis humain.

### Données et sécurité

- Aucune migration Prisma, aucun backfill, aucun nouvel entitlement.
- Aucun accès OIDC aux autres routes Administration DTSC.
- `VERCEL_AUTOMATION_BYPASS_SECRET` reste inchangé et aucune nouvelle valeur secrète n’est requise.

### Validation

- `qa:scale7-staged-certification` protège l’authentification OIDC du pool **et** de l’observabilité.
- La clôture de #720 exige un vrai run Production 500-ramp qui franchit provisioning + observabilité et atteint k6.

## 2026-10-01 — Hotfix #728 : remboursements Pharmacy vers Finance commun

### Corrigé

- Les nouveaux remboursements monétaires Pharmacy restent `SUBMITTED` jusqu’à validation indépendante ; la configuration legacy ne peut plus auto-valider un remboursement monétaire.
- La validation prépare un `EnterprisePayment` commun de type `REFUND`, direction `OUTBOUND`, lié durablement par `PharmacyRefundExtension`.
- Le paiement, l’avoir, la facture, la créance, le tiers, la devise, le compte financier et la caisse restent dans le même tenant et utilisent les mappings communs existants.
- Les remboursements CASH utilisent la caisse Finance exactement mappée à la caisse Pharmacy et échouent avant les inverses si elle n’est plus `OPEN`.
- Les remboursements partiels inversent uniquement le montant réellement remboursé ; l’allocation restante est repostée avec une nouvelle version comptable au lieu de rouvrir toute la créance.
- Le montant libéré par une inversion est réservé au remboursement et ne peut pas être réalloué à une autre créance ; après confirmation du REFUND, cette disponibilité est consommée de façon idempotente. Le flux Gaming existant utilise le même verrou commun.
- L’avoir est borné au montant encore remboursable et les deux chemins de posting refusent tout montant qui rendrait la créance négative.
- Le statut Pharmacy `PAID` n’est écrit qu’après avoir posté et après confirmation du remboursement commun dans Treasury/Cash et `CUSTOMER_REFUND_CONFIRMED`.
- Le parcours monétaire direct `PharmacySaleRefund` depuis Ventes est retiré et redirige vers **Caisse, factures & paiements**.
- Les remboursements historiques sans lien déterministe vers la facture/paiement commun sont marqués `LEGACY_UNMAPPED` pour réconciliation manuelle ; aucun backfill n’invente leur histoire.
- L’interface Pharmacy affiche l’état du paiement Finance commun et distingue validation de **Payer le remboursement**.
- Les KPI de caisse ne comptabilisent comme remboursé que les remboursements réellement `PAID`.

### Sécurité

- Le demandeur, le validateur et le payeur sont séparés.
- Les permissions Pharmacy n’accordent aucun droit Finance implicite : les capacités `FINANCE_PAYMENTS` / `FINANCE_RECEIVABLES` requises sont vérifiées avant les transitions communes.
- Toutes les recherches et mappings sont bornés au même `organizationId`.

### Données

- Migration additive `20261001110000_pharmacy_refund_finance_convergence`.
- Nouveau mapping durable `PharmacyRefundExtension`.
- Aucune suppression de `PharmacyRefund` / `PharmacySaleRefund` et aucune réécriture des écritures `POSTED`.

### Validation

- Nouvelle QA ciblée : `qa:hotfix-728`.
- Régression canonique et Accounting acceptance exécutent le contrat #728.
- Un Playwright dédié couvre partiel, total, Cash fermé, retry, séparation des acteurs et isolation tenant.
- OWNER_E2E reste requis avant merge.

## 2026-10-01 — Hotfix #745 : convergence UI/UX des garde-fous Finance

### Corrigé

- Le workspace **Paiements** reflète désormais avant clic les préconditions de confirmation calculées côté serveur.
- Un initiateur ou validateur ne voit plus une confirmation présentée comme disponible ; le détail indique qu’une troisième personne autorisée est requise.
- Un paiement CASH récent sans rattachement durable à une caisse, ou lié à une caisse fermée/en clôture/en attente de validation, expose un état bloqué avec une explication métier FR/EN.
- Les paiements historiques antérieurs au cutover `20260929083000_payment_cash_session_binding` conservent la récupération #700/#704 et affichent un avertissement non bloquant lorsque la liaison doit être récupérée.
- Le frontend ne recalcule pas le cutover : l’API renvoie `confirmation.ready`, `blockerCode` et `noticeCode` dérivés de la politique Finance serveur.
- Les garde-fous backend restent obligatoires et continuent de valider la confirmation au moment de la mutation.
- Les projections Health/Pharmacy conservent les libellés Catalog contrôlés introduits par #742.

### Données

- Aucune migration Prisma.
- Aucun backfill.
- Aucun changement d’autorité financière.

### Validation

- Nouvelle QA ciblée : `qa:hotfix-745`.
- La QA est intégrée à la régression canonique, à Accounting acceptance et à Gaming Lounge.
- OWNER_E2E reste requis avant merge.

## 2026-10-01 — Hotfix #741 : consolidation des anciennes PR Finance

### Corrigé

- La confirmation d’un remboursement client et son posting comptable sont désormais atomiques dans la même transaction Prisma, y compris lors d’un retry d’un remboursement déjà confirmé.
- Les remboursements appliquent la même séparation initiateur / approbateur / confirmateur que les paiements communs.
- La récupération ou le rebinding automatique d’une session Cash est désormais réservé aux paiements créés avant le cutover `20260929083000_payment_cash_session_binding`; les paiements récents échouent en mode fail-closed si leur rattachement Cash manque ou si leur session n’est plus ouverte.
- Les capacités de la liste Paiements n’exposent plus `Confirmer` à l’initiateur ni à l’approbateur.
- Les projections Finance Health utilisent le nom contrôlé du Catalog commun au lieu de recopier une description clinique libre.
- Les projections Finance Pharmacy utilisent le nom métier du Catalog commun au lieu d’un identifiant produit technique.
- Couture expose Ventes, Créances, Paiements et valorisation de stock comme intégrations recommandées, sans créer de moteur financier parallèle.
- La QA de confidentialité Health couvre explicitement antécédents, allergies, prescriptions et valeurs/interprétations de laboratoire.
- Les contrats Gaming/Couture/Retail et la symétrie des inverses sont documentés dans la matrice financière sectorielle.

### Dette historique

- Les PR #726, #727 et #729 sont remplacées par ce hotfix consolidé sur le `main` courant.
- La convergence des remboursements Pharmacy legacy reste volontairement suivie séparément par #728.
- Aucune migration ni suppression d’historique.

### Validation

- `qa:hotfix-741`, la régression canonique, Gaming acceptance et Accounting acceptance doivent être verts avant fusion.
- OWNER_E2E reste requis.

## 2026-09-30 — Hotfix #738 : navigation Finance structurée

### Corrigé

- Le groupe **Finances** du hub ERP n’est plus présenté comme une liste plate.
- Les modules financiers visibles sont regroupés en six sous-sections : Pilotage financier, Opérations clients & fournisseurs, Trésorerie & encaissements, Comptabilité & conformité, Rapports & analyse, Finance sectorielle.
- Les extensions de secteur autorisées restent dans le groupe Finances mais sont séparées visuellement du moteur financier commun.
- `REPORTS` est présenté dans une section d’analyse distincte plutôt que comme un moteur comptable.
- Le filtrage canonique `getEnterpriseNavigationModules()` reste exécuté avant tout regroupement : aucun droit, abonnement ou filtre sectoriel n’est contourné.
- Les compteurs globaux et par sous-section reposent uniquement sur les destinations effectivement visibles.
- La QA `qa:hotfix-738` protège l’ordre canonique, l’absence de doublons et le fallback Finance sectorielle.

### Données et sécurité

- Aucune migration ni modification de données.
- Aucun changement d’entitlement, permission, route ou source financière.

### Validation

- CI doit être rejouée après correction de la gouvernance PR ; OWNER_E2E reste requis avant fusion.

## 2026-09-30 — Hotfix #732 : RBAC Finance budgets et convergence Couture

### Corrigé

- `FINANCE_BUDGETS` utilise désormais `POSITION_PERMISSION` dans le registre entreprise, en cohérence avec le resolver backend et le registre standard.
- Le resolver `POSITION_PERMISSION` est désormais fail-closed : hors rôles administrateurs d’entreprise explicitement prévus, l’absence de permission position/rôle n’est plus remplacée par un fallback automatique `MEMBER`/`MANAGER`.
- Le profil `TAILORING_APPAREL` BUSINESS matérialise désormais la chaîne commune `SALES_QUOTES_ORDERS` → `FINANCE_RECEIVABLES` / `FINANCE_PAYMENTS` / `FINANCE_TREASURY` et `SUPPLIERS_PURCHASES` → `FINANCE_PAYABLES`.
- Le profil Couture ne requiert plus l'entitlement du workspace `FINANCE_ACCOUNTING` ENTERPRISE pour être opérationnel au niveau BUSINESS ; le moteur comptable commun reste l'autorité interne.
- Les guides FR/EN décrivent explicitement la frontière : aucune facture, paiement, caisse ni comptabilité Couture parallèle.
- Les E2E Gaming #698/#704 utilisent désormais un troisième acteur authentifié pour la confirmation Finance et la récupération Cash, conformément au maker/checker/settler livré par #731.
- La QA `qa:hotfix-704` suit cette séparation des rôles et `qa:hotfix-732` verrouille la politique d'accès Budget et les contrats de convergence Finance sectoriels.

### Données et sécurité

- Aucune migration ni backfill.
- Aucun droit Finance ajouté ; la politique devient plus restrictive et cohérente avec les capacités positionnelles.
- Les sources Gaming, Health et Pharmacy communes restent inchangées.

### Validation

- CI et OWNER_E2E restent à produire sur le SHA rebasé ; aucune preuve antérieure n'est réutilisée sans réexécution.

## 2026-09-30 — Finance #735 : audit historique des contrepassations de paiements

> Outil préparatoire suivi par l’Issue #737 ; l’audit réel des données reste suivi par #735.

### Ajouté

- Ajout d’un audit **strictement en lecture seule** pour vérifier les comptes financiers et les paiements `REVERSED` déjà persistés avant le hotfix #731.
- L’audit recalcule `openingBalance + Treasury CONFIRMED` et compare le résultat à `operationalBalance`.
- Il détecte les paiements inversés qui conservent une Treasury confirmée, une écriture source encore `POSTED` sans contrepassation, ou un mouvement Cash non compensé.
- Chaque anomalie est classée `AUTO_REPAIR_SAFE`, `AMBIGUOUS` ou `NO_ACTION` en fonction de la cardinalité et de la cohérence des sources.
- L’option `--organization=<id>` permet de limiter le rapport à un tenant et `--fail-on-findings` permet d’utiliser l’audit comme gate sans effectuer aucune écriture.

### Sécurité

- Aucun `create`, `update`, `upsert`, `delete` ni SQL d’écriture n’est autorisé dans le script d’audit.
- Le rapport ne contient que des identifiants techniques, montants de contrôle et statuts nécessaires au diagnostic ; aucun nom client, libellé métier ou contenu clinique n’est projeté.
- Aucune réparation automatique n’est exécutée : même `AUTO_REPAIR_SAFE` reste uniquement une classification de rapport.

### Validation

- Ajout de `qa:finance-historical-reversal-audit` à la régression canonique pour empêcher qu’une mutation soit introduite dans cet outil.

## 2026-09-30 — Hotfix #730 : intégrité transverse des paiements Finance

### Corrigé

- La confirmation d’un paiement et son posting comptable utilisent désormais la même transaction Prisma via `postBusinessEventTx` pour les événements postables.
- Les nouveaux paiements `CASH` exigent une session de caisse `OPEN` au moment de leur création ; la récupération cross-caissier reste réservée aux paiements historiques déjà persistés sans liaison.
- La confirmation applique une séparation maker/checker/settler : le confirmateur doit être distinct de l’initiateur et du validateur.
- La contrepassation d’un paiement restaure le solde opérationnel du compte, inverse les transactions Treasury confirmées, ajoute des mouvements Cash compensateurs et contre-passe l’écriture comptable source dans la même transaction.
- Une transaction Treasury manquante bloque désormais la contrepassation en mode fail-closed avec un message métier sûr.
- La contrepassation échoue aussi en mode fail-closed lorsque les sources Treasury, Cash ou journal sont ambiguës (plusieurs impacts actifs pour le même paiement), afin d’éviter toute double compensation.
- La QA `qa:hotfix-730` protège l’atomicité, la séparation des fonctions et les contrats Finance canoniques utilisés par Gaming, Health et Pharmacy.

### Données et sécurité

- Aucune migration Prisma et aucun backfill.
- Aucun entitlement ni permission élargi.
- Isolation par `organizationId`, devise du compte, idempotence de posting et historique des écritures restent autoritatifs.
- Aucun contenu clinique Health n’est ajouté aux événements Finance.

### Validation

- CI et OWNER_E2E restent à produire ; aucune preuve d’exécution n’est déclarée par inspection statique.

# Changelog DTSC Platform

Ce document suit en français professionnel les améliorations apportées à DTSC Platform. Chaque entrée doit préciser ce qui a été ajouté, modifié, corrigé, supprimé ou amélioré afin de conserver une lecture claire de l'évolution du produit.

## 2026-09-30 — SCALE-7B : pool d’identités synthétiques gouverné par OIDC

### Amélioré

- Le workflow de certification SCALE-7 n’exige plus la création manuelle d’un secret contenant des dizaines ou centaines de cookies.
- En l’absence d’override opérateur, GitHub Actions obtient un jeton OIDC à audience `dtsc-scale7` et l’application provisionne deux organisations synthétiques dédiées ainsi qu’un pool de 50 / 100 / 250 / 500 identités selon le palier.
- Les sessions sont générées à la demande par DTSC Platform, restent dans l’environnement du runner et ne sont jamais archivées dans les artifacts, Issues ou rapports.
- Les lectures de charge couvrent réellement ERP, Retail, Collaboration et IA, avec une sonde cross-tenant qui doit rester 403/404.

### Sécurité

- L’endpoint de provisioning vérifie la signature GitHub OIDC, l’issuer, l’audience, le repository, la branche `main`, le workflow exact et l’événement autorisé.
- Les comptes synthétiques utilisent des emails réservés `.invalid`, aucun mot de passe produit valide et aucune donnée client.
- Le secret historique `SCALE7_AUTH_CONTEXTS_JSON` reste accepté uniquement comme override explicite.

### Qualité

- Le contrat `qa:scale7-staged-certification` vérifie désormais le chemin OIDC, la topologie synthétique, le dimensionnement du pool et l’absence de création d’un plan commercial parallèle.

## 2026-09-30 — Hotfix #694 : convergence Finance Santé / Pharmacie

### Corrigé

- Les créations de factures communes Santé et Pharmacie ne transmettent plus manuellement `organizationId` dans les lignes `EnterpriseSalesInvoiceItem` créées en nested write.
- La relation composite de la facture parente fournit désormais exclusivement `organizationId` et `salesInvoiceId`, conformément au contrat Prisma canonique déjà utilisé par les autres flux Finance.
- Les projections de lignes utilisent `Prisma.EnterpriseSalesInvoiceItemCreateWithoutSalesInvoiceInput`, ce qui empêche compile-time la réintroduction des clés de relation dans le payload imbriqué.

### Données et sécurité

- Aucune migration, aucun backfill et aucune réécriture de facture existante.
- Les contrôles `organizationId`, les extensions sectorielles, les mappings Catalogue/Business Party et les transactions sérialisables restent inchangés.
- Le correctif retire uniquement deux champs invalides des nested writes ; aucune permission ni règle de confidentialité Santé/Pharmacie n’est assouplie.

### Qualité

- Ajout de `qa:hotfix-694` à la régression canonique.
- Le gate vérifie Santé et Pharmacie, le type Prisma checked des lignes et la relation composite parent → lignes.

## 2026-09-29 — Hotfix #714 : convergence des KPI de clôture Gaming

### Corrigé

- `Sessions terminées` reste fondé sur les sessions dont `endedAt` appartient à la journée métier.
- `Sessions payées` compte désormais les sessions Gaming soldées par un paiement confirmé/réconcilié de la journée, y compris lorsque la session s’est terminée un jour antérieur.
- `Remboursés` suit les remboursements confirmés/réconciliés de la journée sur des checkouts effectivement remboursés.
- `Encaissements en attente` devient le backlog Gaming encore non soldé au moment de la soumission, limité aux sessions déjà terminées avant la fin de la journée métier.
- Les KPI et les lignes financières sont calculés dans la même transaction de soumission et utilisent le même périmètre Gaming/site.
- Les KPI ne dépendent plus des seuls comptes financiers manuellement déclarés dans le formulaire de clôture.
- La journée métier est affichée comme une date sans heure locale parasite dans le détail de clôture.

### Données et sécurité

- Aucun nouveau modèle Prisma, aucune migration et aucun backfill.
- Les clôtures restent des snapshots immuables après soumission ; aucune actualisation asynchrone ne réécrit l’historique.
- L’isolation `organizationId`, le scope site, les permissions Finance/Gaming et le workflow maker/checker #710 restent inchangés.

### Qualité

- Ajout de `qa:hotfix-714` à la régression canonique.
- L’E2E Gaming couvre une session terminée la veille mais soldée par un paiement confirmé le jour de la clôture : le montant financier et `paidSessionCount` doivent converger.

## 2026-09-29 — Hotfix #710 : validateur assigné et détail de clôture Gaming responsive

### Corrigé

- Une nouvelle clôture Gaming exige désormais un validateur explicite issu des candidats autorisés du module `GAMING_DAILY_CLOSE`.
- Le validateur désigné est persisté sur la clôture et seul cet utilisateur peut valider ou rejeter la décision, avec revalidation serveur de sa permission `approve`.
- L’auto-validation du soumissionnaire reste interdite.
- Les clôtures historiques déjà `SUBMITTED` sans validateur disposent d’un chemin de récupération : leur soumissionnaire peut désigner un validateur avant décision.
- Le motif d’une validation reste facultatif et peut être court ; seul le rejet exige au moins 8 caractères.
- Les erreurs de validation ne projettent plus les messages Zod techniques au client.
- Le détail de clôture utilise des cartes sur mobile et un tableau desktop plus large, scrollable localement, avec espacements et en-têtes non compressés.

### Données et sécurité

- Migration additive `20260929143500_gaming_daily_close_assigned_approver` : ajout nullable de `approverUserId` pour compatibilité des clôtures historiques, plus index tenant/validateur/statut.
- Aucun backfill arbitraire : les anciennes clôtures restent fail-closed jusqu’à affectation explicite par leur soumissionnaire.
- L’isolation `organizationId`, les permissions module et la séparation maker/checker restent inchangées.

### Qualité

- Ajout de `qa:hotfix-710` à la régression canonique.
- L’E2E Gaming couvre la persistance du validateur, la récupération d’une clôture historique sans validateur, le refus de l’auto-validation, la validation par l’utilisateur assigné avec le motif court « Parfait » et le rejet d’un motif de rejet trop court.

## 2026-09-29 — Hotfix #706 : création des clôtures Gaming et erreur de soumission explicite

### Corrigé

- La création d’une clôture Gaming ne transmet plus manuellement `organizationId` dans le nested create des lignes ; Prisma propage désormais les clés de la relation composite depuis la clôture parente.
- Les lignes de clôture utilisent le type Prisma `EnterpriseGamingDailyCloseLineCreateWithoutDailyCloseInput`, ce qui transforme ce contrat en garde compile-time.
- Une clôture sans écart peut être soumise avec un motif d’écart vide, conformément au contrat métier existant.
- Le fallback `GAMING_DAILY_CLOSE_CREATE_FAILED` possède désormais un message FR/EN dédié indiquant qu’aucune nouvelle clôture n’a été créée avant validation et demandant de recharger puis réessayer.
- Les détails Prisma restent exclusivement dans les logs protégés et la référence support reste corrélable côté client.

### Sécurité et qualité

- Aucun changement de schéma Prisma, aucune migration, aucun backfill et aucun assouplissement RBAC/multi-tenant.
- Ajout de `qa:hotfix-706` dans la régression canonique pour empêcher le retour du payload nested invalide.
- L’acceptance authentifiée vérifie la création réelle d’une clôture, la ligne CDF persistée, les montants attendu/déclaré et la propagation de `organizationId`.

## 2026-09-29 — Hotfix #704 : récupération Cash cross-caissier et devise de caisse canonique

### Corrigé

- Un paiement Cash historique déjà `APPROVED` peut désormais récupérer une session `OPEN` compatible du même compte même lorsque le caissier actuel diffère de l’initiateur historique.
- La résolution reste déterministe : session liée ouverte, caisse du caissier historique, caisse du confirmateur, puis unique caisse ouverte compatible ; plusieurs caisses compatibles sans choix sûr produisent un refus explicite.
- Les événements `CASH_SESSION_RECOVERED` et `CASH_SESSION_REBOUND` conservent les identifiants de session et de caissier utiles à l’audit.
- La confirmation revalide la devise du compte financier par rapport au paiement.
- Les sessions de caisse projettent explicitement la devise de leur compte financier dans les listes Finance.
- Le formatter financier générique ne transforme plus silencieusement une devise inconnue en USD ; une caisse CDF reste affichée en CDF avant et après ouverture du détail.

### Sécurité et qualité

- Aucun contournement des règles d’indépendance Finance : l’initiateur ne peut toujours pas confirmer son propre paiement.
- Aucune création automatique de caisse, aucune modification d’entitlement et aucune migration Prisma.
- En cas de plusieurs caisses `OPEN` compatibles et sans préférence sûre, le serveur échoue en mode fail-closed.
- L’E2E #704 couvre la récupération d’un paiement Gaming historique sur la caisse d’un autre utilisateur autorisé et la projection CDF dans la collection des caisses.
- Ajout de `qa:hotfix-704` à la régression canonique.

## 2026-09-29 — Hotfix #700 : rattachement des paiements Cash aux sessions et récupération historique

### Corrigé

- Les paiements Cash mémorisent désormais la session de caisse exacte lorsqu’elle est ouverte au moment de leur création.
- Une ancienne caisse `PENDING_VALIDATION` ne bloque plus l’ouverture de la caisse suivante du même caissier et du même compte.
- Les paiements historiques déjà `APPROVED` mais dépourvus de rattachement de caisse récupèrent automatiquement une session `OPEN` compatible à la confirmation.
- Les paiements dont la caisse initiale a été clôturée ou mise en validation peuvent être réaffectés avant confirmation à la nouvelle session `OPEN`, avec historique auditable.
- Les messages distinguent caisse absente, clôture en attente, clôture en cours, caisse fermée et rattachement invalide.

### Données et sécurité

- Migration additive `20260929083000_payment_cash_session_binding` : colonne nullable `cashSessionId`, FK composite tenant-safe et index.
- Backfill limité aux paiements Cash possédant déjà un unique mouvement de caisse non ambigu.
- Les règles d’indépendance initiateur / approbateur / confirmateur restent inchangées.
- L’E2E #700 couvre la reprise d’un paiement Gaming historique jusqu’à facture, checkout et session `PAID`.

## 2026-09-28 — Education EDU-2 : admissions, étudiants et tuteurs

### Ajouté

- Ajout du cycle canonique candidat → dossier d’admission → étude → décision → inscription → affectation académique.
- Ajout des registres étudiants et tuteurs, avec relations explicites et sans création automatique de compte ou de membership DTSC.
- Ajout d’un historique effectif des affectations : les transferts clôturent l’ancien placement et créent le suivant sans réécriture silencieuse.
- Ajout des modules Education `ADMISSIONS`, `STUDENTS` et `GUARDIANS`, de leurs permissions, guides FR/EN et workspaces dédiés.
- Cutover canonique de `STUDENTS` : suppression du placeholder général `PLANNED/HIDDEN` afin que la définition Education active soit l’unique propriétaire du code, sans désactiver la protection anti-doublon du registre.

### Sécurisé

- Toutes les références académiques sont revalidées par `organizationId` côté service.
- Les liens optionnels vers `User` et `EnterpriseBusinessParty` sont validés dans le tenant actif et ne créent aucun membership.
- Les pièces justificatives restent dans le domaine Documents commun ; aucune table de fichiers parallèle n’est introduite.
- Les décisions d’admission utilisent une capacité d’approbation distincte de l’écriture normale.
- Les inscriptions sont idempotentes et toutes les mutations sensibles utilisent les révisions optimistes.

### Qualité

- Migration Prisma additive `20260928164000_education_admissions_enrollments`.
- Ajout de `qa:education-admissions`, intégré à la régression.
- Ajout du runbook OWNER_E2E #282 couvrant workflow, multi-tenant, mobile, i18n, historique et non-régression.

## 2026-09-25 — Hotfix #670 : suppression des bridges ERP et certification finale

### Supprimé

- Suppression physique des 16 bridges de compatibilité `v2/v3/hotfix/legacy` devenus sans logique propre après la convergence #669.
- Les workspaces Tiers, Catalogue, CRM, Contrats, Actifs, IA Entreprise, Comptabilité, Finance et Administration ne conservent plus de fichier de réexport historique sur le périmètre certifié.

### Corrigé

- Les QA commerciales, opérations, administration et maturité IA utilisent désormais directement les chemins canoniques.
- La gate #669 vérifie maintenant que les bridges retirés restent absents au lieu d’exiger leur présence temporaire.
- Le baseline i18n ne référence plus l’ancien bridge IA et la maturité commerciale IA pointe vers le workspace canonique.

### Sécurisé

- Ajout de `qa:hotfix-670`, intégré à la régression, pour bloquer toute référence active aux bridges supprimés.
- La gate #670 protège les nouvelles additions contre un fallback USD métier arbitraire, une date métier UTC naïve, un nouveau `Invalid payload` générique et un nouveau bridge suffixé mince non documenté.
- Les protections #666 (devise/date), #667 (erreurs structurées), #668 (registre), #669 (convergence UI/i18n) restent obligatoires.
- Aucune migration Prisma, aucun backfill et aucune suppression de données.

## 2026-09-20 — Hotfix #669 : convergence UI, i18n et code ERP

### Corrigé

- Les workspaces actifs Tiers, Catalogue, CRM, Contrats, Actifs, IA Entreprise et Finance ne sont plus routés à travers des implémentations nommées `v2`, `v3` ou `hotfix` ; les anciens fichiers deviennent des bridges de compatibilité.
- Les panneaux d’administration entreprise utilisent désormais un agrégateur et une base canoniques, sans dépendance runtime directe au fichier `legacy`.
- Les bases internes Finance Banque/Rapprochement et helpers partagés utilisent des noms fonctionnels canoniques ; les anciens fichiers `legacy` ne contiennent plus d’implémentation propre.
- Le workspace ERP commun n’impose plus `fr-FR` aux dates et heures et projette les statuts contrôlés par les libellés métier.

### Amélioré

- Les libellés de navigation du workspace commun réutilisent le catalogue i18n partagé au lieu de ternaires FR/EN locaux.
- Comptabilité périodique, Opérations de clôture et Cessions d’actifs utilisent le catalogue Finance FR/EN canonique.
- Les workspaces professionnels déplacés conservent les contrats responsive, formulaires plein écran, feedback et projection des enums existants.

### Qualité

- Ajout de `qa:hotfix-669`, intégré à la régression, pour interdire la réintroduction de workspaces suffixés dans les routeurs actifs et vérifier le sens des bridges de compatibilité.
- Ajout d’un workflow CI dédié et d’une recette OWNER_E2E couvrant FR/EN, clair/sombre, clavier, safe areas et les largeurs 320 à 1024 px.
- Aucune migration Prisma, aucun backfill et aucune modification d’entitlement ou de permission.

## 2026-09-20 — Hotfix #668 : cohérence du registre et des dépendances métier ERP

### Corrigé

- Le code canonique `CONTRACTS` n’est plus défini deux fois : le module commercial actif reste l’unique définition canonique avec sa route et son workspace professionnels.
- Les dépendances ERP distinguent désormais les prérequis bloquants des intégrations recommandées afin de ne plus empêcher des parcours supportés, notamment la facturation client directe.
- Les relations Finance ont été réalignées : Trésorerie, Comptabilité, Caisse, Rapprochement, Paiements et Clôture n’imposent plus des modules complémentaires lorsque leur cœur métier sait fonctionner sans eux.

### Ajouté

- Ajout de `recommendedIntegrations` au registre canonique pour documenter les intégrations utiles sans les transformer en entitlement ni en activation implicite.
- Ajout d’avertissements d’administration pour les intégrations recommandées inactives, sans bloquer l’accès au module cible.
- Ajout de `qa:hotfix-668` et d’une gate globale détectant les codes canoniques dupliqués, aliases ambigus, routes/workspaces incohérents et relations de dépendance invalides.
- Ajout du runbook OWNER_E2E #668.

### Sécurisé

- Le résolveur d’accès continue à bloquer uniquement sur les prérequis obligatoires et conserve les contrôles tenant, activation, abonnement, entitlement et permission du module cible.
- Les intégrations recommandées ne sont jamais activées automatiquement et ne donnent aucun accès implicite à leurs modules.
- Les outils IA Entreprise continuent à réutiliser le résolveur d’accès canonique et les contrôles de plan.
- Aucun module n’est promu automatiquement en `COMMERCIAL_READY` et aucune migration Prisma n’est introduite.

## 2026-09-19 — Hotfix #667 : fondations ERP canoniques

### Corrigé

- Les routes ERP actives ne retournent plus le libellé générique `Invalid payload` : les validations utilisent désormais des codes stables et des messages sûrs.
- Le client professionnel conserve `code`, `clientMessage`, `details` et `status` au lieu de réduire les échecs à un simple `Error`.
- Les panneaux Finance historiques délèguent leurs requêtes au client professionnel commun afin de préserver les erreurs structurées.
- Les créations d’achat et le chat IA Entreprise ne propagent plus de message d’exception brut dans les réponses ou les métadonnées d’audit couvertes.

### Ajouté

- Ajout de `enterpriseValidationErrorResponse()` pour normaliser les erreurs Zod sans exposer les valeurs saisies.
- Ajout de `ProfessionalApiError` et `professionalRequest()`.
- Ajout de `qa:hotfix-667`, de la documentation du hotfix et de la recette OWNER_E2E dédiée.

### Sécurisé

- Les erreurs de champs retournent uniquement le chemin du champ et le type de validation.
- Aucun changement de permission, d’entitlement ou de schéma Prisma.

## 2026-09-19 — Hotfix #666 : sécurité des devises et dates métier ERP

### Corrigé

- Les nouveaux budgets, achats et réapprovisionnements Manufacturing n’inventent plus USD lorsqu’aucune devise n’est fournie.
- Les dépenses et créations héritées qui nécessitent une devise fonctionnelle résolvent désormais la configuration Finance canonique et échouent proprement lorsqu’elle manque.
- Les références datées de Procurement, Finance, Manufacturing, Tailoring et Gaming utilisent le fuseau de l’entreprise plutôt que le jour UTC du serveur.

### Ajouté

- Ajout du contexte métier canonique `lib/enterprise/business-context.ts` pour le fuseau, la date métier et la devise fonctionnelle.
- Ajout d’un endpoint tenant-scoped de contexte métier et d’un hook client partagé pour les formulaires ERP.
- Ajout de la QA `qa:hotfix-666` et d’une recette OWNER E2E dédiée.

### Sécurisé

- Les formulaires actifs Factures, Paiements, Achats, RH, Paie, Projets et Manufacturing ne proposent plus USD comme valeur de secours silencieuse.
- Les erreurs de fuseau ou de devise fonctionnelle requise utilisent des codes métier sûrs et restent sans migration destructive.

## 2026-09-18 — Hotfix #664 : validations et collaboration Finance

### Corrigé

- Les approbations Finance acceptent désormais un commentaire facultatif court comme « Ok » ; les refus et actions destructives qui exigent une justification gardent une règle explicite de motif.
- Les erreurs de validation et de transition des paiements, factures, caisse et workflows Finance utilisent des codes stables et des messages métier précis au lieu de fallbacks génériques.
- Les commentaires financiers prennent en charge les avoirs ainsi que les créances/dettes ouvertes déjà exposés par le composant partagé.

### Amélioré

- La zone **Documents et collaboration** devient une surface partagée repliable avec deux actions documentaires distinctes et une conversation financière compacte, scrollable et adaptée au clavier mobile.
- Les conversations affichent compteur, auteur, date, initiales, messages différenciés et éditeur multiligne, avec retour d’erreur global et local.
- La QA #664 protège le contrat commun et reste intégrée à la régression ; la validation OWNER E2E demeure obligatoire avant merge.

## 2026-08-10 — DTSC AI 08/08 : Agent Runtime contrôlé

### Ajouté

- Runtime agentique interactif borné au-dessus du Policy Router, du Context Engine, du RAG/CAG et du DTSC Tool Gateway, sans troisième mémoire conversationnelle.
- Modèles `AiAgentRun` et `AiAgentStep` avec limites serveur, progression, outils, tokens, coût estimé, durée active, confirmation, cancellation et reason codes.
- Structured tool calls normalisés pour OpenAI Responses et OpenRouter Chat Completions, toujours exécutés exclusivement via `executeAiTool()`.
- Routes opt-in du Chatbot global et de l’Assistant IA Entreprise, statut de run sûr, cancellation et reprise canonique du même run après confirmation.
- Panneau **Mode agent** commun aux deux assistants avec progression, outils, consommation, confirmation/refus, annulation, reprise, responsive mobile et libellés FR/EN, sans exposition de chaîne de pensée privée.
- Guides utilisateur FR/EN et runbook d’incident/rollback AI08.

### Sécurisé

- Budgets serveur par plan : étapes, appels outils, tokens, coût estimé, durée active, modes et codes outils ; les valeurs client ne peuvent que réduire ces plafonds.
- Autorisation des outils avant exposition au modèle puis revalidation complète au Tool Gateway ; aucune importation dynamique pilotée par le modèle.
- Mutations suspendues jusqu’à confirmation structurelle ; `oui`, `yes`, `ok` ou équivalent n’accordent aucune autorité.
- Reprise uniquement depuis un `AiToolExecution(status=SUCCESS)` chargé côté serveur et claim single-winner du run `READY_TO_RESUME`.
- Refus d’une confirmation : la proposition est annulée et le run lié encore suspendu est clôturé avec `CONFIRMATION_CANCELLED`.
- Domaines sensibles limités à READ/PREPARE et `SENSITIVE_MUTATE` exclu de la baseline AI08 ; aucune décision clinique, paiement/écriture comptable, paie/sanction RH ou engagement juridique final autonome.
- MCP reste subordonné au Tool Gateway, READ-only et fail-closed ; aucun E2E MCP n’est revendiqué sans serveur réellement configuré et certifié.

### Qualité

- Gates AI08 pour runtime/confidentialité, budgets, confirmation, reprise, UX FR/EN/mobile, idempotence, cancellation, isolation tenant et domaines sensibles, intégrées à `scripts/qa-standard-modules-iteration-05.mjs`.
- Correction de deux faux négatifs QA source-level sans affaiblir les contrats : reconnaissance du header `X-AI-Execution` et vérification de l’ordre réel exécution canonique → claim de reprise.
- `Shop 2 global readiness` utilise désormais 6 GiB de heap Node pour son type-check, comme le Quality Gate, après diagnostic d’un OOM V8 à ~4 GiB ; aucune erreur TypeScript n’est masquée.
- Checkpoint AI08 core `266103fd12750f53877f66ade0d92c620ed04907` validé par Quality Gates, migrations, Shop Global, Shop Behavioral et Accounting production-like avant l’ajout de l’UX/documentation finale.

### Maturité

- AI08 reste **non `COMMERCIAL_READY`** tant que le SHA final n’est pas fusionné sur `main`, déployé en Production et validé par les E2E propriétaire requis avec providers/outils/MCP réellement configurés.

## 2026-08-10 — DTSC AI 05/08 : RAG V2

### Ajouté

- Abstraction provider indépendante pour les embeddings avec modèle, dimension, batch et version d’index explicites.
- Indexation différée et retryable des documents personnels et Enterprise, avec état `PROCESSING` puis `READY` uniquement après index complet.
- Retrieval hybride pgvector + recherche lexicale PostgreSQL, reranking optionnel et citations enrichies avec langue, page, section, classification et versions.
- Réindexation contrôlée, planificateur dry-run et métadonnées Prisma additives pour le cutover legacy.

### Sécurisé

- Les sources Enterprise sont classifiées côté serveur et les classifications réellement sélectionnées par le RAG sont transmises au Policy Router avant l’appel modèle.
- Les sources archivées, cross-tenant, non autorisées ou d’index incompatible restent exclues avant ranking.
- Les vecteurs historiques restent `legacy-openai-1536-v1` / `LEGACY_UNKNOWN` jusqu’à réindexation explicite.

### Qualité

- Quatre gates AI05 couvrent provider embedding, versioning d’index, retrieval hybride et idempotence/réindexation, intégrées à l’agrégateur Standard AI.

## 2026-08-10 — DTSC AI 02/08 : OpenRouter et modèles certifiés

### Ajouté

- Ajout du provider OpenRouter derrière la façade AI01 avec Chat Completions streaming normalisé dans `AiProviderEvent`.
- Ajout de l’allow-list serveur `AI_OPENROUTER_CERTIFIED_MODELS_JSON` et des profils de modèles certifiés, sans modèle OpenRouter activé par défaut.
- Ajout de l’audit non mutateur `scripts/ai/audit-openrouter-catalog.mjs` sur le catalogue ZDR compatible et de cinq gates permanents AI02.

### Sécurisé

- Chaque requête OpenRouter impose `allow_fallbacks: false`, `data_collection: "deny"` et `zdr: true`; les fallbacks restent décidés et audités par DTSC.
- Le catalogue générique ne peut pas injecter de modèle OpenRouter et `/api/models` ne lit ni secret, ni allow-list brute, ni catalogue distant.
- Les règles AI00 `SECRET`/données sensibles et le statut externe par défaut restent inchangés.

### Amélioré

- `/api/models` expose les profils et versions de certification non sensibles uniquement après filtrage plan/contexte/policy.
- `AiProviderAttempt` couvre désormais OpenAI et OpenRouter sans créer un second journal ou un double comptage.

## 2026-08-10 — DTSC AI 01/08 : abstraction provider et streaming normalisé

### Ajouté

- Ajout du contrat provider canonique `AiProviderEvent` et de l'adapter dédié OpenAI Responses afin que les routes métier et le consumer de streaming ne dépendent plus des noms d'événements natifs OpenAI.
- Ajout de `AiProviderAttempt` et de la migration additive `20260810065000_ai_provider_attempt_observability` pour tracer chaque tentative provider/modèle sans prompt, message ni secret.
- Ajout des gates permanents AI01 pour adapters, flux normalisé, cancellation, fin de stream incomplète et observabilité des tentatives.

### Amélioré

- Le provider runtime est désormais une façade fail-closed préparant les futurs protocoles Chat Completions/OpenRouter sans les activer avant certification.
- La cancellation est propagée jusqu'au transport provider, un événement `ERROR` arrête le flux amont et une fermeture sans `COMPLETED` devient `STREAM_INTERRUPTED` au lieu d'un faux succès.
- `AiModelCall` reste l'unité applicative de consommation et de coût ; les `AiProviderAttempt` techniques ne créent aucun double comptage quota/facturation.

### Sécurisé

- Les règles AI00 de plan, capacités, contexte et classification restent opposables avant provider ; aucun nouveau provider ne devient implicitement fiable ou actif par simple configuration.
- Les tentatives conservent `organizationId` pour l'observabilité tenant-scoped sans persister le contenu sensible des conversations.

## 2026-06-23

### Corrigé

- Correction du build Vercel PHARMACY après l'ajout des devises: le type partagé des options de réception expose désormais le statut des commandes fournisseur préremplies.
- Correction des workflows PHARMACY Fournisseurs, commandes, réceptions, ventes, caisse et lots: commandes brouillon modifiables uniquement avant validation, réception brouillon réutilisée au lieu d'être dupliquée, quantités d'achat entières, montants limités à deux décimales, statut de commande synchronisé après réception et quantité disponible des lots recalculée côté serveur.
- Correction de l'affichage des bannières promotionnelles: une nouvelle bannière est désormais active par défaut afin d'apparaître immédiatement sur les surfaces ciblées, sauf statut explicitement changé.
- Correction du build Vercel des bannières promotionnelles en rétablissant l'import Prisma requis par la page Administration.
- Correction du build Vercel du refactor toast: les workspaces Santé et Pharmacie consommant un état `message` utilisent désormais `useToastMessage(message)` afin d'éviter les erreurs ESLint `no-unused-vars`.
- Correction de l'import manquant de `useToastMessage` dans le workspace Documents médicaux afin de rétablir le build TypeScript Vercel après le refactor toast.

### Amélioré

- Les dialogues de formulaire hauts (`h-[90/92/94/96dvh]`) s'affichent désormais en plein écran utile sur desktop et mobile, et le formulaire des bannières promotionnelles adopte ce comportement.
- Centralisation des confirmations et erreurs client dans un `ToastProvider` global avec notifications applicatives accessibles, tonalités explicites, expiration automatique et remplacement des anciens messages inline sur les principaux parcours privés, admin, chatbot, abonnements, notifications, support, Entreprise, Santé et Pharmacie.
- Refonte UX/UI premium des espaces conversationnels: composants `components/chat/*` réutilisables, listes denses type conversation, recherche unifiée, FAB d'action principale, headers compacts, fils plein écran et composers fixes pour Mes collaborateurs, Chatbot général et IA Assistant Entreprise.

### Ajouté

- Ajout d'un socle de devises PHARMACY avec modèle `PharmacyCurrencyRate`, migration additive, onglet Paramètres `Devises & conversions`, conversion des commandes, réceptions et ventes vers la devise principale et garde-fou de devise sur les encaissements.
- Ajout du sous-module Administration `Bannières promo` pour créer, modifier, activer, cibler par rôle et archiver des messages promotionnels affichables dans Chatbot, IA Assistant Entreprise, Mes collaborateurs et Annonces, avec dismissals par utilisateur, API sécurisées et audit.
- Ajout de projets persistants pour l'IA Assistant Entreprise, avec création de conversations vides, classement par projet, renommage/fusion, suppression de projet sans supprimer les conversations et routes API sécurisées par session, origine, Zod, rate limit et audit.

### Modifié

- Les formulaires PHARMACY achats, réceptions, lots, ventes et caisse affichent les devises réelles des objets, préremplissent les lignes depuis les commandes, filtrent les caissiers par poste et utilisent des cartes compactes avec menus `...`.
- Le module Profil sépare désormais son bloc de présentation mobile des accordéons de contenu afin que seuls les éléments d'introduction disparaissent au scroll vertical.
- Sur mobile, Chatbot, IA Assistant Entreprise et Mes collaborateurs ouvrent d'abord la liste des conversations ou groupes, sauf lien profond explicite, et le module Mes collaborateurs affiche désormais un compteur global de messages non lus comme Notifications.

## 2026-06-16

### Corrigé

- Adoucissement de la disparition mobile du premier bloc privé avec une transition plus longue et synchronisation du header mobile haut avec la navigation basse pour libérer l'écran au scroll.
- Stabilisation du masquage mobile du premier bloc des modules privés: la hauteur n'est plus recalculée pendant le geste de scroll, le repli se fait après stabilisation et les panneaux restent homogènes en séparant présentation, indicateurs et actions.
- Correction des micro-saccades de transition mobile du premier bloc privé: les variables de scroll sont appliquées par `requestAnimationFrame`, les transitions CSS sont désactivées pendant le scroll actif et le flou est réduit pour limiter le coût graphique.
- Correction du formulaire d'affectation des collaborateurs entreprise: le statut `Invitation en attente` n'est plus sélectionnable et une invitation ne peut plus être forcée vers `ACTIVE` ou `SUSPENDED` hors acceptation volontaire.
- Correction de l'animation mobile de masquage du premier bloc privé: disparition progressive avec opacité, flou et glissement vertical, sans limite fixe qui coupait les dashboards longs.
- Correction du débordement horizontal mobile sur les pages publiques DTSC: garde-fous globaux `overflow-x`, watermark décoratif encapsulé, header/menu/recherche publics bornés et wrappers principaux limités à la largeur du viewport.
- Correction du workflow d'invitation des collaborateurs dans les entreprises clientes: les invitations restent `INVITED` jusqu'à acceptation explicite, disposent d'une page privée de réponse et ne sont plus masquées par le contexte actif des notifications.
- Correction du login entreprise afin de distinguer les memberships `ACTIVE` sélectionnables des invitations `INVITED` seulement informatives.

### Ajouté

- Ajout des affectations de postes sur `OrganizationMember` pour les entreprises clientes, avec migration additive non destructive et stockage du poste assigné au collaborateur.
- Ajout d'une route sécurisée `PATCH/DELETE /api/enterprise/[organizationId]/members/[memberId]` pour modifier rôle, statut, poste, suspension, réactivation et retrait logique d'un collaborateur d'entreprise.
- Ajout du module IA Assistant Entreprise pour organisations clientes: modèles Prisma dédiés, migration additive pgvector, conversations, messages, sources RAG, chunks, appels d'outils, usage mensuel et paramètres.
- Ajout des routes privées `/api/enterprise/ai/chat`, `/api/enterprise/ai/conversations`, `/api/enterprise/ai/knowledge-sources`, `/api/enterprise/ai/usage` et `/api/enterprise/ai/settings` avec session, origine, Zod, rate limit, quotas et audit.
- Ajout du CRUD sécurisé des conversations et messages IA Entreprise: renommage, classement par projet, suppression logique, édition de messages utilisateur et partage volontaire vers les groupes Mes collaborateurs par snapshot.
- Ajout du workspace `/enterprise-modules/AI_ASSISTANT` avec chat sectoriel, sources, historique, usage et paramètres.
- Ajout de la première couverture PHARMACY avec contexte CAG, règles FEFO, synthèses en lecture sur stocks, lots, alertes, ventes, caisse, achats, qualité et documents.
- Ajout d'un contrôleur mobile privé pour masquer le premier panneau de présentation au scroll et alterner l'affichage de la navigation basse par tap hors contrôles.
- Ajout de la page privée `/enterprise-invitations` avec acceptation, refus, bascule de contexte après acceptation et état vide.
- Ajout de la route `PATCH /api/enterprise/invitations/[id]` sécurisée par session, origine, rate limit, validation Zod, appartenance utilisateur, statut d'invitation et audit.
- Ajout d'un helper email Zoho pour les invitations entreprise, non bloquant si la configuration email est indisponible ou si l'envoi échoue.

### Sécurisé

- Les modules, blocs d'activités et liens de navigation entreprise tiennent désormais compte des permissions du poste actif du collaborateur en plus du plan SaaS, du module activé et du membership actif.
- Isolation du RAG entreprise dans des tables dédiées filtrées par `organizationId`, statut, archivage et confidentialité afin d'éviter tout mélange avec les documents personnels du chatbot.
- Ajout de limites IA organisationnelles par plan SaaS: messages mensuels, sources, stockage, outils lecture et brouillons d'action.
- Les partages IA Entreprise vers Mes collaborateurs créent une copie persistante limitée au groupe autorisé de la même organisation et ne donnent pas accès à la conversation privée originale.
- Centralisation du filtrage des notifications visibles pour inclure les invitations d'entreprise en attente sans exposer les notifications d'une organisation où l'utilisateur n'est ni `ACTIVE`, ni `INVITED`.
- Maintien de la séparation entre invitations d'entreprise (`OrganizationMember`) et invitations des groupes collaborateurs (`CollaborationGroupInvitation`).

### Amélioré

- Le bloc `Collaborateurs, postes et permissions` de `Administration [Entreprise]` propose maintenant des formulaires plein écran, des comboboxes pour rôles/statuts/postes, des libellés lisibles sans underscores et des menus `...` pour gérer les collaborateurs et postes.
- Le chatbot général est désormais guidé pour produire des réponses Markdown enrichies, avec titres, numérotation, puces, gras, italique et tableaux lorsque cela clarifie la réponse.
- L'onglet Chat du module IA Assistant Entreprise reprend l'ergonomie du Chatbot: panneau conversations/projets, menu `...`, composer fixe, rendu Markdown streaming et contrastes explicites compatibles thème clair/sombre.
- Les réponses IA Entreprise sont désormais guidées vers une structure Markdown riche: titres, numérotation, puces, gras, italique, tableaux et sections de synthèse pour réduire l'ambiguïté.
- `POST /api/enterprise/ai/chat` renvoie désormais un flux texte progressif et persiste la réponse assistant, les citations, les outils et l'usage en fin de génération.

## 2026-06-13

### Corrigé

- Correction d'un problème d'affichage sur Samsung Internet (et autres navigateurs avec mode sombre forcé) où les titres dégradés avec `background-clip: text` devenaient noirs et illisibles sur fond sombre, via l'ajout de `color-scheme: only dark` sur les classes concernées.

### Ajouté

- Ajout du module Documents médicaux HEALTH_CARE dédié avec registre documentaire, liens Santé, fichiers privés, versioning, validation, archivage et journal des téléchargements.
- Ajout des routes privées Documents médicaux avec validation des références par entreprise, contrôle de confidentialité et stockage Supabase strictement serveur.
- Ajout d’un workspace responsive partagé entre Administration et Activités avec KPI, filtres, formulaires guidés, versions et téléchargements autorisés.
- Ajout du module Incidents qualité HEALTH_CARE dédié avec signalements, criticité, confidentialité, investigation, actions correctives, clôture et historique.
- Ajout des routes privées Incidents qualité avec isolation stricte par entreprise, références Santé validées, permissions explicites pour les incidents confidentiels et verrouillage des incidents clôturés.
- Ajout d’un workspace responsive partagé entre Administration et Activités, limité aux signalements, assignations et actions du collaborateur dans son espace Activités.
- Ajout du module Assurances & prises en charge HEALTH_CARE dédié avec organismes payeurs, couvertures patient, demandes, décisions et historique.
- Ajout de l’application transactionnelle d’une prise en charge approuvée à la Facturation médicale, avec recalcul du reste patient et protection contre la double application.
- Ajout d’un workspace responsive partagé entre Administration et Activités avec formulaires métier, filtres, détails et actions selon permissions.
- Ajout du module Facturation médicale HEALTH_CARE dédié avec catalogue de prestations, factures patient, lignes persistées, paiements, soldes et historique financier audité.
- Ajout de routes privées Facturation médicale, de calculs transactionnels côté serveur et de contrôles anti-double facturation pour Consultation, Laboratoire et Pharmacie interne.
- Ajout d’un workspace Facturation médicale responsive partagé entre Administration et Activités, avec formulaires guidés, libellés français et infos-bulles.

### Amélioré

- La navigation latérale utilise désormais l’icône métier configurée pour chaque module du socle commun et de chaque secteur, avec un repli cohérent par code et catégorie.

### Ajouté

- Ajout du module Pharmacie interne HEALTH_CARE dédié avec produits, lots, mouvements transactionnels, délivrances patient/consultation, logique FEFO, alertes stock/péremption et historique.
- Ajout des routes privées Pharmacie interne, des permissions métier renforcées et des lectures de délivrances depuis Patients, Consultations et Dossiers médicaux.
- Ajout d’un workspace Pharmacie interne responsive partagé entre Administration et Activités, avec formulaires guidés, libellés français et infos-bulles.

### Sécurisé

- Les sorties de produits sensibles exigent désormais explicitement `health.pharmacy.authorize_sensitive_exit`; le rôle administrateur entreprise ne constitue pas un passe-droit.
- Les lots, patients, consultations, services et prescripteurs sont validés côté serveur dans la même organisation, et les produits sensibles sont masqués dans les vues liées sans permission dédiée.

## 2026-06-12

### Ajouté

- Ajout du module Laboratoire HEALTH_CARE dédié avec catalogue d’examens, demandes multi-examens, prélèvements, saisie et validation des résultats, transmission au médecin et historique.
- Ajout des routes privées Laboratoire et des intégrations réelles avec Patients, Consultations, Dossiers médicaux, Équipe médicale, Administration et Activités.
- Ajout du module Équipe médicale HEALTH_CARE dédié avec affectations liées aux membres actifs, postes, services, spécialités, disponibilités, permissions et historique.
- Ajout des routes privées Équipe médicale pour liste, tableau de bord, affectation, détail, modification, suspension, réactivation, archivage et création de spécialités.
- Ajout d’un workspace Équipe médicale responsive partagé entre Administration et Activités.
- Ajout du module Dossiers médicaux HEALTH_CARE dédié avec dossier principal unique par patient, antécédents, allergies, traitements, alertes, notes confidentielles et historique audité.
- Ajout des routes privées Dossiers médicaux pour la liste, la création, le détail sensible, la mise à jour, l’archivage et les éléments médicaux structurés.
- Ajout d’un workspace Dossiers médicaux responsive partagé entre Administration et Activités, relié aux patients et aux consultations dédiées.
- Ajout du module Consultations HEALTH_CARE dédié avec modèles `HealthConsultation` et `HealthConsultationEvent`, migration additive et reprise non destructive des consultations génériques valides.
- Ajout des routes privées Consultations pour liste, création, détail, modification et transitions historisées de démarrage, attente examens, suivi, clôture, réouverture et annulation.
- Ajout d’un workspace Consultations clinique responsive partagé entre Administration et Activités, avec constantes vitales, IMC, examen, diagnostic, prescription, recommandations et historique.
- Ajout du module Rendez-vous HEALTH_CARE dédié avec modèles `HealthAppointment` et `HealthAppointmentEvent`, migration additive et reprise non destructive des rendez-vous génériques valides.
- Ajout des routes privées Rendez-vous pour liste, planning, création, détail, modification et transitions historisées, dont la conversion idempotente en consultation.
- Ajout d’un workspace Rendez-vous responsive partagé entre Administration et Activités, avec filtres, planning par jour, formulaires guidés, détails et actions métier réelles.

### Amélioré

- Les résultats laboratoire sensibles sont désormais masqués sans permission dédiée et les résultats validés sont verrouillés contre les modifications libres.
- Les comboboxes et validations Rendez-vous et Consultations utilisent désormais uniquement les professionnels Santé actifs et disponibles.
- L’accès aux détails et notes confidentielles des dossiers médicaux dépend désormais des permissions Santé persistées de l’affectation, pas du seul rôle administratif entreprise.
- Une allergie grave ou potentiellement mortelle crée désormais automatiquement une alerte médicale active dans la même transaction.
- Les notes confidentielles des dossiers médicaux sont exclues des réponses non sensibles et réservées aux utilisateurs autorisés.
- Correction du lint Vercel `prefer-const` dans le service Rendez-vous afin de rétablir le déploiement de l’itération Consultations.
- La conversion Rendez-vous crée désormais une consultation dédiée idempotente et relie automatiquement le patient, le professionnel, le service et les informations utiles.
- Les consultations clôturées ou annulées sont verrouillées côté serveur et les données cliniques sont masquées sans accès sensible.
- Les rendez-vous exigent désormais un patient du même tenant et valident aussi le professionnel et le service côté serveur.
- Le tableau de bord Santé expose des KPI réels de confirmation, attente, annulation, absence et conversion.
- Les routes Santé génériques refusent désormais les mutations Rendez-vous afin d’empêcher le contournement des transitions dédiées.

## 2026-06-11

### Ajouté

- Ajout du module Patients HEALTH_CARE dédié avec modèles `HealthPatient` et `HealthPatientEvent`, migration additive et reprise non destructive des patients génériques existants.
- Ajout des routes privées Patients pour la liste filtrée, la création, le détail, la modification, l’archivage logique et les changements de statut audités.
- Ajout d’un workspace Patients premium avec recherche, filtres, pagination, skeleton, formulaire plein écran, détail, historique et liens vers rendez-vous, consultations, documents et dossier médical.
- Ajout du noyau ERP transversal `EnterpriseCoreRecord`, `EnterpriseCoreEvent`, `EnterpriseCoreComment` et `EnterpriseEntityLink`, avec migration additive, isolation par entreprise, historique et liens sectoriels.
- Ajout des routes privées et de l’espace frontend commun pour créer, rechercher, commenter et traiter les tâches, réunions, demandes, validations, documents, rapports, budgets, fournisseurs et achats communs.
- Ajout des modules communs Validations et Notifications métier dans les modèles sectoriels et les organisations clientes existantes.
- Ajout de la documentation `docs/enterprise-core.md` sur le modèle transversal, les permissions, les API et les intégrations sectorielles.
- Ajout de l'espace collaborateur Activités pharmacie avec dix-sept vues opérationnelles, tableau de bord personnalisé, tâches, validations, alertes assignées, documents, workflows et historique.
- Ajout des modèles `PharmacyActivityItem`, `PharmacyActivityComment`, `PharmacyActivityDocument`, `PharmacyActivityEvent` et `PharmacyPharmacistAdviceRequest` avec migration additive.
- Ajout des routes privées Activités pharmacie pour charger le tableau de bord, créer une action reliée à son module métier, commenter, joindre un document, répondre à un avis et traiter le cycle de validation.
- Ajout du centre métier Paramètres pharmacie avec dix-sept sections, profils par organisation, numérotation transactionnelle, historique audité et règles critiques motivées.
- Ajout des modèles `PharmacySetting`, `PharmacyNumberingSequence`, `PharmacySettingsAuditLog` et `PharmacySettingsProfile` avec migration additive.
- Ajout des routes privées permettant de consulter, modifier, réinitialiser, prévisualiser et administrer les paramètres et séquences de numérotation.
- Ajout du module Rapports pharmacie avec quinze vues décisionnelles, indicateurs issus des tables métier réelles, filtres multi-tenant, vues sauvegardées, snapshots et exports CSV audités.
- Ajout des modèles `PharmacySavedReportView`, `PharmacyReportExport` et `PharmacyReportSnapshot` avec migration additive.
- Ajout des routes privées de reporting, sauvegarde de vue, snapshot et export CSV avec protection financière et sensible côté serveur.
- Ajout du module dédié Pharmacie > Documents & conformité avec quinze vues, bibliothèque privée, classification, liens métier, conformité, expiration, documents manquants, confidentialité, versioning et audit des téléchargements sensibles.
- Ajout des modèles `PharmacyDocument`, `PharmacyDocumentLink`, `PharmacyDocumentVersion`, `PharmacyDocumentAccessLog`, `PharmacyDocumentComplianceRule`, `PharmacyMissingDocument` et de la migration additive associée.
- Ajout des routes privées de création avec fichier sécurisé, traitement documentaire, détection conformité et téléchargement contrôlé.
- Ajout du module dédié Pharmacie > Incidents qualité & pharmacovigilance avec quatorze vues, registre structuré, investigations, CAPA, effets indésirables, plaintes, actions lots et audit.
- Ajout des modèles `PharmacyQualityIncident`, `PharmacyQualityInvestigation`, `PharmacyQualityCapaAction`, `PharmacyAdverseReactionReport`, `PharmacyCustomerComplaint`, `PharmacyQualityDocument`, `PharmacyQualityEvent` et de la migration additive associée.
- Ajout des routes privées permettant de créer, consulter et traiter les incidents qualité, leurs suivis et leurs escalades.
- Ajout du moteur persistant Pharmacie > Alertes stock / péremption / rappel avec détection multi-modules, déduplication, cycle de vie, assignation, notifications critiques et historique.
- Ajout des modèles `PharmacyAlert`, `PharmacyAlertEvent`, `PharmacyAlertRule`, `PharmacyAlertSetting` et de la migration additive associée.
- Ajout des routes privées de consultation, détection, traitement, gestion des règles et paramètres d'alertes.
- Ajout du module Pharmacie > Retours, ajustements & pertes avec douze vues métier, déclarations, validations, alertes, justificatifs et historique des mouvements.
- Ajout des modèles et de la migration additive `PharmacyReturnLossEvent`, `PharmacyReturnLossDocument` et `PharmacyReturnLossAlert`.
- Ajout des routes privées permettant de créer, soumettre, valider, rejeter, annuler et résoudre les alertes du module.

### Amélioré

- Les données médicales de base des patients sont désormais masquées côté API et interface pour les lecteurs sans accès sensible ; les mutations génériques Santé refusent désormais de contourner le module Patients dédié.
- Le miroir de compatibilité Patient ne conserve plus les données médicales sensibles ; la migration les reprend dans la table dédiée avant de nettoyer les anciennes clés génériques.
- Les permissions Patients recommandées sont fusionnées sans perte dans les postes Santé officiels, et les nouveaux patients conservent une référence compatible avec les modules Santé existants.
- Le tableau de bord Administration entreprise affiche désormais des compteurs réels de tâches ouvertes ou en retard, validations en attente, documents récents, budgets actifs et fournisseurs actifs.
- Les demandes créées dans Activités entreprise et les activités PHARMACY génèrent désormais un objet commun lié, sans remplacer leur source métier spécialisée.
- Les membres voient uniquement les objets communs qui les concernent, les responsables disposent d’une vue entreprise, et les invités restent limités à la lecture.
- Les collaborateurs PHARMACY disposent désormais d'une interface mobile orientée action, avec libellés français, aides contextuelles, combobox multi-tenant et menus d'actions persistées.
- Les demandes de réapprovisionnement, ruptures, péremptions, inventaires, ajustements, rapports caisse, anomalies de vente, incidents qualité et avis pharmacien alimentent directement les modèles métier concernés sans contourner leurs validations sensibles.
- Les paramètres pharmacie pilotent désormais réellement les ventes, lots, réceptions, caisse, documents, qualité, alertes et exports sensibles côté serveur.
- Les numéros de ventes, réceptions, sessions caisse, paiements, factures, reçus, remboursements et incidents qualité sont générés par séquences atomiques propres à chaque organisation.
- Les ventes annulées sont exclues des ventes nettes, les encaissements proviennent des paiements réels et le stock est valorisé depuis les lots sans exposer les montants aux utilisateurs non autorisés.
- Les documents spécialisés existants sont désormais agrégés dans les métriques du référentiel sans duplication ni suppression.
- Les expirations, renouvellements et documents obligatoires manquants sont détectés depuis des règles actives et des objets réels, avec alertes dédupliquées.
- Les incidents qualité appliquent désormais les règles fortes de criticité, d'action immédiate, d'investigation obligatoire, de CAPA et de clôture, avec références strictement filtrées par organisation.
- Les actions de quarantaine et de blocage de lot depuis un incident sont explicites, motivées, historisées et ne modifient jamais les quantités.
- Le module Alertes fournit désormais quatorze vues fonctionnelles, des cartes mobiles, des libellés français, des aides contextuelles et des actions persistées.
- Les détecteurs consolident les ruptures, stocks faibles, surstocks, prix/lots manquants, péremptions, rappels, quarantaines, commandes, réceptions, ventes, inventaires, ajustements, pertes, destructions et caisse.
- Les retours clients et fournisseurs, ajustements, pertes, casses, retraits, rappels et destructions appliquent désormais des mouvements stock transactionnels, idempotents et réversibles.
- Toutes les références liées sont vérifiées dans l'organisation PHARMACY active; l'interface fournit des libellés métier français, aides contextuelles et formulaires mobiles bornés.

### Corrigé

- Correction de l'apostrophe JSX non échappée dans le formulaire Ventes & dispensation qui bloquait ESLint lors du déploiement Vercel.
- Correction du contrat TypeScript des options de remboursement du module Retours, ajustements & pertes afin de permettre le filtrage par vente pendant le build Vercel.
- Typage explicite des collections COO de la page Activités afin d'éviter les paramètres de callback implicitement `any` pendant le contrôle TypeScript Vercel.

## 2026-06-10

### Ajouté

- Ajout du module dédié Pharmacie > Fournisseurs & commandes avec référentiel fournisseurs, produits associés, demandes de réapprovisionnement, commandes multi-lignes, suivi livraison, documents et alertes réelles.
- Ajout des modèles et de la migration additive `PharmacySupplier`, `PharmacySupplierProduct`, `PharmacyReplenishmentRequest`, `PharmacyPurchaseOrder`, `PharmacyPurchaseOrderLine`, `PharmacySupplierDocument` et `PharmacyPurchaseAlert`.
- Ajout des routes privées achats pour créer les référentiels, gérer les transitions de validation et préparer une réception brouillon depuis une commande.
- Ajout du module dédié Pharmacie > Ordonnances / prescriptions avec réception structurée, lignes prescrites référencées ou libres, rapprochement produits, substitution générique traçable, contrôle pharmacien, dispensation, documents et audit.
- Ajout des modèles `PharmacyPrescription`, `PharmacyPrescriptionLine`, `PharmacyPrescriptionDocument` et `PharmacyPrescriptionAuditEvent`.
- Ajout des routes privées de création, consultation, soumission, validation, rejet, demande d'information, rapprochement, substitution, indisponibilité, dispensation, archivage et génération de vente brouillon.
- Ajout du module dédié Pharmacie > Sorties, ventes & dispensation avec panier multi-produit, lots vendables FEFO, validation pharmacien, paiements, annulations, remboursements, anomalies et mouvements de stock.
- Ajout des modèles `PharmacySale`, `PharmacySaleLine`, `PharmacySaleRefund`, `PharmacySaleRefundLine` et `PharmacySaleAnomaly`.
- Ajout des routes privées de création, consultation, confirmation, validation pharmacien, annulation et remboursement des ventes.
- Ajout du module dédié Pharmacie > Entrées stock / réceptions avec tableau de bord, réceptions fournisseurs, lignes, réceptions partielles, écarts, documents et historique.
- Ajout des modèles `PharmacyReceipt`, `PharmacyReceiptLine`, `PharmacyReceiptBatch`, `PharmacyReceiptDiscrepancy` et `PharmacyReceiptDocument`.
- Ajout des routes privées de création, modification de brouillon, soumission, validation, rejet, annulation et traitement des écarts de réception.

### Amélioré

- Les lots et réceptions consomment désormais les fournisseurs et commandes dédiés de la pharmacie; la validation et l'annulation d'une réception synchronisent les quantités reçues et restantes de la commande.
- Le module achats fournit onze vues responsives, des libellés métier français, des aides contextuelles et des formulaires plein écran sans faux téléversement.
- Les ventes utilisent désormais les ordonnances dédiées de la même organisation et une ordonnance validée peut générer une vente brouillon préremplie selon FEFO sans impacter le stock.
- L'espace Ordonnances fournit onze vues métier responsives, des cartes mobiles, des libellés français, des aides contextuelles et un formulaire plein écran.
- Les ventes contrôlent les produits, lots, ordonnances, collaborateurs et départements dans la même organisation avant d'appliquer une sortie stock transactionnelle et idempotente.
- Les formulaires de vente affichent des libellés commerciaux français, des aides contextuelles et des conteneurs mobiles bornés.
- La validation d'une réception crée ou alimente les lots, augmente réellement le stock, crée les mouvements `RECEIPT` et met à jour les commandes fournisseurs liées.
- Les réceptions partielles, écarts automatiques de quantité, combobox multi-tenant et formulaires plein écran mobiles remplacent l'ancien formulaire générique.
- Les formulaires Lots utilisent désormais les réceptions dédiées comme référentiel.

### Corrigé

- Correction du build Vercel des infos-bulles de vente en portant le titre accessible sur un conteneur HTML compatible plutôt que sur l'icône Lucide.
- Correction du build Vercel des remboursements de vente en conservant le narrowing TypeScript du montant et du motif avant la transaction Prisma.
- Correction du build Vercel en supprimant la clé `QUARANTINE` dupliquée dans les libellés Stock & inventaire.

## 2026-06-09

### Ajouté

- Ajout du module dédié Pharmacie > Stock & inventaire avec agrégats stock réels, mouvements consultables, sessions et lignes d'inventaire, écarts, ajustements, emplacements et alertes calculées.
- Ajout des tables `PharmacyInventorySession`, `PharmacyInventoryLine`, `PharmacyStockAdjustment` et `PharmacyStockLocation`, avec enrichissement non destructif des mouvements de stock.
- Ajout de la route privée `/api/enterprise/[organizationId]/pharmacy/stock` pour charger le stock et exécuter les opérations sensibles isolées par organisation.
- Ajout du module dédié Pharmacie > Lots & péremptions avec tables `PharmacyBatch` et `PharmacyStockMovement`, migration additive des anciens lots et mouvement initial traçable.
- Ajout des routes lots isolées par organisation pour la liste, la création, le détail, la modification, la quarantaine, la levée de quarantaine, le rappel, le blocage, l'annulation et la sélection FEFO.
- Ajout d'une interface Lots responsive avec recherche, filtres, badges de sécurité, formulaire plein écran, détail, mouvements et actions métier persistées avec motif.
- Ajout du catalogue dédié `PharmacyProduct` pour le module Pharmacie > Produits & médicaments, avec migration additive des anciens produits génériques.
- Ajout des routes privées produits pour la recherche, la création, la consultation, la modification, l'archivage logique et la réactivation.
- Ajout d'une interface catalogue responsive avec recherche, filtres, pagination, fiche produit et formulaire métier structuré.

### Amélioré

- Les formulaires Stock & inventaire affichent désormais des libellés métier français, des listes commerciales traduites et une info-bulle d'orientation sur chaque champ.
- Les filtres Produits & médicaments traduisent aussi les règles et critères de tri afin de ne plus exposer de clés techniques.
- Le sous-module Stock & inventaire remplace son formulaire générique par dix sous-vues fonctionnelles, des cartes mobiles, des formulaires plein écran et des actions historisées.
- La navigation latérale des entreprises clientes et le panneau générique des modules affichent uniquement le socle commun; les modules sectoriels restent regroupés dans leurs sous-modules Administration dédiés.
- Les pages du socle commun remplacent l'espace générique superficiel par des indicateurs et listes issus des collaborateurs, départements, postes, workflows, demandes, réunions et audits réels de l'entreprise.
- Les lots, ventes, réceptions et Activités Pharmacie utilisent désormais le catalogue produit central dans leurs sélections.
- Les catégories, formes, unités, voies d'administration, conditions de conservation, statuts et devises utilisent des listes contrôlées partagées.
- Les champs, options, filtres et détails du formulaire Produits & médicaments affichent des libellés métier en français et des infos-bulles d'orientation, sans exposer les noms techniques internes.
- La QA de régression contrôle désormais la présence des libellés métier et aides contextuelles du catalogue Produits.

### Sécurisé

- Les comptages, ajustements, emplacements, sessions et références produit/lot/département/collaborateur sont validés côté serveur dans le tenant actif; un ajustement ne peut jamais rendre le stock négatif.
- Les lots refusent les produits, fournisseurs, commandes, réceptions et collaborateurs d'une autre organisation; les actions sensibles réappliquent les permissions backend et l'audit.
- Les lots expirés, rappelés, bloqués ou en quarantaine sont exclus de la sélection FEFO et ne sont plus vendables via les impacts stock existants.
- Les opérations produit vérifient session, organisation PHARMACY active, membership, module autorisé, origine, rate limit, validation Zod, unicité par organisation et droits d'action.
- L'archivage produit est non destructif et chaque mutation importante est auditée.

### Corrigé

- Correction des débordements mobiles des formulaires Stock, des filtres Produits & médicaments et du sélecteur d'entreprise sur la page de connexion.
- Correction des comparaisons impossibles entre dates/nombres déjà normalisés par Zod et chaînes vides, afin de rétablir le contrôle TypeScript du build Vercel.
- Normalisation explicite en nombres des calculs de quantités, températures et coût total des lots pour éviter les unions Zod non arithmétiques pendant le build Vercel.
- Correction du build Vercel du catalogue Produits & médicaments en remplaçant deux constantes utilisées uniquement comme types, refusées par `@typescript-eslint/no-unused-vars`.
- Correction du typage Prisma à la création d'un produit en séparant la normalisation des champs texte et numériques optionnels.
- Correction du retour de normalisation numérique afin qu'il soit strictement compatible avec les champs Prisma `number | null`.
- Suppression de l'ancien contrôle de doublon produit devenu inatteignable dans l'API pharmacie générique depuis l'activation du catalogue dédié.

## 2026-06-07

### Ajouté

- Ajout du CRUD complet des messages Support dans les menus `...`: réponse ciblée, copie, modification et suppression logique auditée.
- Ajout des réponses persistées aux commentaires opérationnels `CooComment`, avec aperçu cliquable du commentaire source, chargement progressif et mise en évidence de la cible.
- Alignement des commentaires de publications publiques: une réponse affiche maintenant un aperçu cliquable qui recentre et met en évidence le commentaire source.
- Ajout de la route privée `/enterprise-modules/[moduleCode]`, qui fournit une page dédiée aux modules activés d'une entreprise et réunit leurs blocs opérationnels et données sectorielles autorisées.
- Ajout d'une migration Prisma additive pour `TicketMessage.replyToId`, `TicketMessage.updatedAt`, `TicketMessage.deletedAt`, `CooComment.replyToId` et `CooComment.deletedAt`.

### Amélioré

- Les discussions Support chargent uniquement les messages récents, restent bornées et scrollables, puis permettent de charger les échanges précédents par curseur.
- La navigation desktop et mobile des entreprises affiche dynamiquement les modules réellement activés et inclus dans l'abonnement; les modules sectoriels proviennent uniquement du modèle appliqué à l'entreprise.
- Le menu d'actions partagé est maintenant rendu dans un portail au niveau du document avec un premier plan global, ce qui évite son masquage par les conteneurs scrollables ou les cartes.
- Le contexte système du chatbot distingue désormais la navigation entreprise active et le Support conversationnel paginé des fonctionnalités non activées.

### Sécurisé

- Les mutations de messages Support et de commentaires opérationnels vérifient session, accès à l'objet, origine, validation Zod, rate limiting et propriété ou rôle administrateur avant modification.
- Les suppressions de messages et commentaires sont non destructives afin de préserver les réponses, la chronologie et les audits.
- L'accès à une page de module entreprise réapplique côté serveur l'appartenance, l'activation du module et les entitlements du plan.

## 2026-06-06

### Ajouté

- Transformation de `/admin` > `Abonnements & facturation` en centre de contrôle SaaS par entreprise: indicateurs d'exploitation, recherche, création, modification, activation, essai, retard de paiement, suspension, renouvellement avec historique, expiration et annulation métier.
- Ajout des routes DTSC internes `POST /api/admin/organization-subscriptions` et `PATCH /api/admin/organization-subscriptions/[id]`, protégées par session, contexte interne, rôle autorisé, origine, validation Zod, rate limiting, `ApiLog` et `AuditLog`.
- Ajout d'une vue d'historique des abonnements et de motifs obligatoires pour chaque opération sensible.
- Ajout dans `/admin` > `Abonnements & facturation` d'un gestionnaire professionnel des plans et tarifs: prix USD, nom commercial, description, quotas chatbot, ordre et activation.
- Ajout de `PATCH /api/admin/billing-plans/[id]`, réservé au rôle `ADMIN`, avec origine, Zod, rate limit, `ApiLog` et audit avant/après.

### Amélioré

- Le dataset facturation de la Console couvre désormais toutes les entreprises clientes, y compris celles sans abonnement, et fournit les plans actifs ainsi que les KPI d'abonnements et le MRR estimé.
- La QA source-level contrôle désormais les protections backend et les opérations du centre de contrôle des abonnements.
- `ensureBillingPlans()` crée uniquement les plans absents avec `createMany(..., skipDuplicates: true)` et ne réécrit plus les tarifs ou quotas administrés.

### Corrigé

- Correction du build Vercel du centre de contrôle: le fallback de limites utilise désormais le plan SaaS minimal typé `STARTER` au lieu de la valeur invalide `FREE`.

### Sécurisé

- La suppression d'un abonnement est traitée comme une annulation métier auditée; aucun abonnement, paiement ou historique n'est supprimé physiquement.
- Le renouvellement clôture l'abonnement courant et crée une nouvelle période afin de préserver la traçabilité.

## 2026-06-05

### Ajouté

- Ajout d'une couche SaaS centralisee pour les organisations clientes: plans `STARTER`, `BUSINESS`, `ENTERPRISE`, limites d'usage, entitlements de modules et helpers `getOrganizationEntitlements`, `canUseModule`, `canUseFeature`, `assertCanUseModule`, `getOrganizationUsageLimits` et `isSubscriptionActive`.
- Ajout de `docs/SAAS_PLANS_AND_ENTITLEMENTS.md`, reference technique des plans, limites, modules controles, comportements d'acces, Console DTSC et QA associee.
- Ajout de contenus commerciaux publics approfondis pour Accueil, Services, Solutions, Secteurs, Projets, À propos, Ressources, Contact, Data en Afrique, BI & KPI et IA en entreprise: blocs problème client, action DTSC, livrables, résultats mesurables, FAQ, parcours de méthode et liens internes.
- Ajout sur la page Contact d'une qualification par besoin client et par levier DTSC, avec mini-parcours de cadrage sans modifier le formulaire serveur existant.
- Ajout sur la page Ressources de catégories éditoriales, d'une lecture par objectif et d'un état vide orienté visiteur.
- Ajout de `docs/QA_REGRESSION_CHECKLIST.md`, checklist QA globale couvrant sous-domaines, auth, Console DTSC, Support, modules Entreprise, groupes, appels, notifications, calendrier, UX mobile et accès interdits entre organisations.
- Ajout de `pnpm qa:regression` via `scripts/qa-regression-checks.mjs`, suite source-level sans dépendance externe pour vérifier les garde-fous critiques multi-tenant avant build Vercel.

### Amélioré

- La Console DTSC `Abonnements & facturation` affiche maintenant les abonnements organisations avec plan resolu, statut, dates, limites, modules, utilisateurs actifs, dernier paiement et audit des paiements.
- La page client `/billing` expose en lecture seule le plan de l'organisation active, son statut, ses limites, les modules disponibles et les enregistrements de facturation organisationnels recents.
- `AGENTS.md` impose maintenant la vérification de `pnpm qa:regression` avant commit/push et le maintien de `docs/QA_REGRESSION_CHECKLIST.md` avant push quand les parcours ou règles QA changent.
- Les pages publiques corporate utilisent désormais un modèle de contenu enrichi et réutilisable pour afficher problèmes, livrables, bénéfices, exemples, FAQ, parcours et CTA sans créer de route ni action placeholder.
- Les pages pédagogiques publiques disposent de hero images thématiques, FAQ dédiées et liens internes vers Services, Solutions, Projets, Contact, Data en Afrique, BI & KPI et IA en entreprise.
- Stabilisation des appels audio/vidéo dans `Mes collaborateurs`: durée d'appel visible à partir de `startedAt`, reprise correcte dans un appel actif, messages humains côté interface et distinction claire entre `Quitter` et `Terminer`.
- La notification flottante globale des appels ouvre désormais directement le groupe et l'appel concernés via `/collaborators?groupId=...&joinCall=...`, avec respect des préférences utilisateur d'alertes, de sons et d'affichage.
- Les boutons micro/caméra pilotent maintenant les pistes média réelles et synchronisent l'état participant côté serveur afin d'alimenter les événements `PARTICIPANT_MUTED` et `PARTICIPANT_UNMUTED`.
- Documentation README et technique complétée avec le flux de validation QA globale, les profils de test et les limites de la suite source-level.

### Sécurisé

- Les modules `Administration [Entreprise]`, `Activites [Entreprise]`, calendrier interne, collaboration et appels collaboratifs sont controles cote serveur par plan, abonnement actif, statut organisation et modules actives.
- Les donnees sectorielles sante ne sont plus chargees si le module cible n'est pas autorise par le plan et les entitlements de l'organisation.
- Les routes mutantes de gestion des organisations clientes exigent maintenant le contexte `DTSC_INTERNAL`, une origine valide, un rate limit et une validation Zod.
- Le checkout facturation applique maintenant controle d'origine, rate limit et validation JSON robuste avant toute creation d'abonnement ou tentative MaishaPay.
- Durcissement complémentaire des routes Support `PATCH /api/support/tickets/[id]` et `POST /api/support/tickets/[id]/messages`: contrôle d'origine, rate limiting, validation JSON robuste, journalisation API et notifications non bloquantes.
- Ajout de routes protégées pour les événements d'appel et l'état média participant: contrôle d'origine, session, membership de groupe, validation Zod, rate limiting, audit de groupe et journalisation API.
- Les réponses de liste d'appels ne renvoient plus les détails techniques internes de salle ou de fournisseur; les messages visibles restent orientés utilisateur.
- La notification de démarrage d'appel est non bloquante afin qu'un effet secondaire de notification ne transforme pas un appel déjà créé en erreur utilisateur.

## 2026-06-04

### Modifié

- Refactorisation de `Activités [Entreprise]`: les loaders serveur sont extraits dans `lib/enterprise/*`, la page `/enterprise-activities` redevient un orchestrateur auth/contexte/membership/dataset/rendu, et les types sérialisables sont centralisés dans `lib/enterprise/enterprise-activities-types.ts`.
- Découpage de l'interface Activités [Entreprise] en panels maintenables: dashboard, blocs d'activités, demandes, workflows, repères santé et dialogue de création responsive.
- Préservation du secteur Santé dans Activités [Entreprise]: les données patients, rendez-vous, consultations, laboratoire, pharmacie, facturation, assurance, confidentialité et rapports ne sont chargées que pour les organisations `HEALTH_CARE`.
- Durcissement de `POST /api/enterprise/[organizationId]/activities` avec contrôle d'origine, rate limiting, validation du destinataire actif de l'entreprise et notifications non bloquantes après persistance.
- Les notifications des créations, modifications et incidents critiques Santé sont non bloquantes afin qu'un effet secondaire de notification ne fasse pas échouer une écriture déjà validée.
- Correction du build Vercel après le refactor Administration [Entreprise]: le loader `getEnterpriseAdministrationDataset()` sérialise maintenant explicitement ses données Prisma en `EnterpriseAdminDataset` JSON afin d'éviter l'incompatibilité TypeScript entre `Date` Prisma et chaînes côté client.
- Refactorisation de `Administration [Entreprise]`: les loaders serveur sont extraits dans `lib/enterprise/*`, la page `/enterprise-admin` redevient un orchestrateur auth/contexte/rendu, et les types sérialisables sont partagés dans `lib/enterprise/enterprise-admin-types.ts`.
- Découpage de l'interface Administration [Entreprise] en panels maintenables: dashboard, membres, modules, départements, postes, workflows, calendrier, paramètres et section santé dédiée.
- Optimisation du chargement Santé: les enregistrements `EnterpriseSectorRecord` ne sont chargés par la page Administration que pour les organisations `HEALTH_CARE`, sans modifier les sous-modules patients, rendez-vous, consultations, laboratoire, pharmacie, facturation, assurance, confidentialité ni rapports.
- Durcissement des routes mutantes Administration [Entreprise], modules, membres et santé avec contrôle d'origine et rate limiting, en conservant les validations `organizationId`, membership actif, rôle entreprise et module activé.
- Navigation produit DTSC encapsulée dans un bouton menu avec liste verticale scrollable: Site public, SaaS, Console DTSC, Support et Compte ne prennent plus d'espace permanent dans la barre latérale desktop.
- Le tableau Administration des utilisateurs garde un scroll horizontal et propose des colonnes redimensionnables manuellement, y compris au clavier, pour lire les emails, rôles, statuts et limites sans repli vertical illisible.
- Correction de la visibilité des groupes `Mes collaborateurs` hors contexte organisation: les groupes globaux standards dont l'utilisateur est membre ne sont plus masqués par le filtre réservé aux groupes transversaux.
- La création de groupe collaboratif applique désormais un rate limiting, un contrôle d'origine et une notification non bloquante afin qu'une erreur de notification ne fasse pas échouer la réponse après persistance.

## 2026-06-02

### Modifié

- Correction de la création des tickets Support: la route `POST /api/support/tickets` valide désormais l'origine, applique un rate limiting, ignore les contextes organisation obsolètes au lieu de bloquer la persistance et ne fait plus échouer la réponse de création si la notification DTSC rencontre une erreur.
- Le formulaire Support conserve la référence du formulaire avant l'appel réseau et gère les erreurs `fetch` afin d'éviter un état d'envoi bloqué après soumission.
- Refactorisation de la Console DTSC: les chargements de données de `/admin` sont extraits dans `lib/console/*` par domaine fonctionnel afin de garder la page App Router comme orchestrateur d'authentification, de section active et de rendu.
- Les règles Support corrigées sont conservées pendant le refactor: l'historique utilisateur reste basé sur `SupportTicket.userId`, tandis que `organizationId` demeure un contexte de triage et d'analyse.
- Correction responsive mobile des cartes et formulaires récents: Console DTSC, journaux d'audit, KPI, support, calendrier interne, dialogues et champs partagés restent désormais bornés à la largeur de l'écran avec retour à la ligne des libellés longs.
- Transformation progressive de `/admin` en Console DTSC SaaS avec vue générale de pilotage: entreprises clientes actives, abonnements, tickets ouverts/critiques, utilisateurs actifs, modules activés, incidents API, audits sensibles et événements sécurité récents.
- Extension du `Calendrier interne`: CRUD complet des disponibilités collaborateurs, plages sur date précise ou fréquence quotidienne/hebdomadaire/mensuelle, suppression logique auditée et visibilité des disponibilités DTSC ouverte au rôle `SUPPORT`.
- Correction de la visibilité du module `Mes collaborateurs` en contexte entreprise cliente: le lien reste affiché dans tous les contextes authentifiés et la lecture des groupes repose sur le membership actif et le contexte autorisé, plus sur l'abonnement actif de l'organisation.
- Réorganisation des libellés de sections Console autour de Vue générale, Entreprises clientes, Abonnements & facturation, Support client, Publications & contenus, Utilisateurs & accès, Sécurité & audit, Modules internes DTSC et Paramètres plateforme.
- Correction du module Support: l'historique des tickets d'un utilisateur est à nouveau visible indépendamment du contexte actif, tout en conservant `organizationId` comme contexte de triage et l'isolation stricte par `userId`.
- La création d'un ticket support déclenche désormais un rafraîchissement serveur de la liste afin que le ticket apparaisse immédiatement après persistance.
- Correction du build Vercel sur la navigation privée: les items `NavLinks` sont typés explicitement pour éviter qu'un chemin actif soit inféré en `unknown` pendant le contrôle TypeScript.
- Stabilisation de la couche multi-sous-domaines: redirections post-login centralisées, `next` interne validé, déconnexion ramenée vers Account et navigation inter-produits Console DTSC, SaaS, Support, Compte et Site public.
- La Console DTSC protège strictement `/admin` pour les sessions `DTSC_INTERNAL`, tout en redirigeant les chemins SaaS et Support vers leurs sous-domaines dédiés afin de conserver une navigation SSO fluide.
- Les liens critiques du shell, de la navigation desktop/mobile, du dashboard, du support, de l'administration et des pages Account utilisent les helpers de `lib/domains.ts` quand ils traversent un produit.
- Ajout de `docs/SUBDOMAIN_QA_CHECKLIST.md` et enrichissement de la documentation Vercel pour les domaines, variables d'environnement, ordre de test et rollback sans extraction monorepo.
- Harmonisation des contenus publics DTSC autour des 7 leviers numériques officiels: Data & BI, Intelligence artificielle, Solutions digitales, Audit & optimisation, Formations, Marketing digital et Imprimerie numérique.
- Les pages Accueil, Services, Solutions, Secteurs, Projets, À propos, Contact, Ressources et les metadata SEO présentent désormais les solutions, secteurs et démonstrations comme des exemples ou cas d'application des 7 leviers, sans créer de liste concurrente de services.
- Alignement de l'index de recherche publique, du contexte de l'assistant IA public, du prompt DTSC et des textes newsletter pour rattacher chatbot, dashboards, ERP, CRM, portails clients, assistant documentaire, reporting et workflows numériques aux leviers correspondants.
- Mise à jour de la page `/offline`, du fallback `public/offline.html` et du cache service worker pour conserver les 7 leviers DTSC hors connexion.

## 2026-05-30

### Ajouté

- Préparation de DTSC Platform à une séparation logique par sous-domaines dans le même projet Vercel: site public, espace SaaS, console DTSC, compte/authentification et support.
- Ajout de `lib/domains.ts` pour centraliser les URLs produit, détecter le type de host courant, construire les liens cross-subdomain et éviter les liens critiques hardcodés.
- Ajout de la documentation `docs/ROUTING_AND_SUBDOMAINS.md` avec matrice de routage, variables d'environnement, fonctionnement du cookie partagé, limites connues et trajectoire future vers monorepo.

### Modifié

- Renommage du package npm en `dtsc-platform`.
- Le middleware détecte les hosts publics, app, console, account et support, puis applique des redirections légères sans déplacer les routes App Router existantes.
- Les liens critiques de connexion, inscription, déconnexion, navigation publique et branding produit utilisent progressivement les helpers de domaines.
- Le shell privé affiche le contexte produit actif avec un branding discret sur desktop et mobile.

### Sécurisé

- Le cookie `dtsc_session` peut recevoir `AUTH_COOKIE_DOMAIN` en production pour être partagé entre sous-domaines officiels tout en conservant `httpOnly`, `sameSite=lax`, `secure` et le format de session existant.
- La console `console.dtsc-platform.com` reste réservée aux sessions `DTSC_INTERNAL`; un client ou membre d'entreprise non autorisé est redirigé vers l'espace SaaS.
- Les routes `/api/*`, assets, service worker, pages offline et fichiers publics sont exclus du routage par host afin de ne pas casser les API, la PWA ni les intégrations existantes.

### Documentation

- Mise à jour de `README.md`, `docs/TECHNICAL_DOCUMENTATION.md`, `docs/CHANGELOG.md`, `env.example`, de la politique de confidentialité et de la politique des cookies pour expliquer la préparation multi-sous-domaines et le cookie de session optionnel partagé.

## 2026-05-29

### Corrigé

- Le module `Calendrier interne` est à nouveau disponible en contexte entreprise cliente: la page, les routes `/api/calendar*`, les disponibilités et les événements utilisent maintenant le `organizationId` actif au lieu de rester réservés au seul tenant DTSC.
- `Administration [Entreprise]` affiche une vue `Calendrier interne` avec les événements planifiés de l'organisation et un accès direct au calendrier, sans exposer les événements d'une autre entreprise.
- Les groupes `Mes collaborateurs` proposent explicitement les types transversaux `CROSS_ORGANIZATION` et `PRIVATE_NETWORK`, avec invitation et acceptation obligatoires pour les utilisateurs recherchés sur toute la plateforme.
- Correction du build Vercel des checkboxes de participants `Activités DTSC`: le rendu n'accède plus à un champ `email` absent du type `CollaboratorOption`.
- Les sélecteurs multi-collaborateurs des réunions, workflows COO, formulaires Activités DTSC et workflows entreprise utilisent désormais des listes à cases à cocher au lieu de demander Ctrl/Cmd + clic.
- Les blocs `Activités DTSC` qui disposent d'une action de création affichent leur bouton dès l'ouverture du bloc, même si aucune donnée n'existe encore.
- Le sélecteur d'espace actif reste visible et utilisable sur mobile grâce à une largeur minimale, un style contrasté et un comportement horizontal stable.
- Dans `Administration > MPO > Portefeuille de projets`, `Documents associés` devient une zone d'import fichier privée avec contrainte de taille, aperçu et téléchargement du fichier déjà stocké; les champs médicaux n'apparaissent qu'après activation explicite du projet médical.
- Les champs `Catégorie` des registres MPO/CTO et des référentiels SCO principaux passent en combobox contrôlées afin de réduire les saisies libres non structurées.
- Les dialogues de formulaires hauts utilisent désormais un vrai comportement plein écran desktop/mobile: en-tête de fermeture toujours visible, hauteur utile du viewport, fermeture par bouton, Échap ou clic sur le fond, afin d'éviter les formulaires enfermés dans une zone scrollable trop courte.
- Standardisation complémentaire des formulaires `Profil et activités entreprise`, `Disponibilité`, `Informations du compte`, `Modifier le profil`, sections de paramètres privées et sous-formulaires `Administration [Entreprise]`: les saisies longues passent par des dialogues hauts `92dvh` avec étiquettes/aides visibles quand le formulaire était encore inline.
- Les formulaires ciblés des modules Entreprise, Support, Paramètres, Activités DTSC, Administration DTSC et Activités [Entreprise] s'ouvrent désormais dans des dialogues hauts responsive avec scroll interne, au lieu de rester prisonniers de cartes ou de blocs trop courts.
- Ajout d'étiquettes et d'aides contextuelles sur les champs des formulaires ciblés: activités professionnelles, création de ticket support, identité professionnelle, création de compte utilisateur, création/modification d'entreprise cliente, gestion d'abonnement, demandes/blocages/rapports DTSC et demandes d'activités entreprise.
- Affinage du secteur `HEALTH_CARE`: formulaires santé restructurés sans répétition inutile, combobox alimentées par patients/rendez-vous/consultations/collaborateurs/départements/postes de l'organisation, et validation backend des références par `organizationId`.
- Réorganisation de `Administration [Entreprise]`: modules filtrés par socle commun et template santé, retrait du bloc technique `Blocs Activités entreprise`, séparation collaborateurs/invitations/postes/permissions/départements/workflows/paramètres.
- Les invitations collaborateurs entreprise ne créent plus un membre actif immédiatement: elles restent en statut `INVITED`, évitent les doublons et notifient l'utilisateur existant.
- `Activités [Entreprise]` utilise des formulaires santé spécifiques avec destinataire obligatoire et métadonnées persistées, et affiche les workflows partagés.
- Correction du build Vercel sur les workflows entreprise: les étapes optionnelles sont normalisées avant découpage pour satisfaire TypeScript strict.

### Sécurisé

- Ajout de `organizationId` sur `InternalCalendarEvent` et `CollaboratorAvailability`, avec migration de backfill vers l'organisation interne DTSC et index dédiés au filtrage par entreprise.
- Les participants et propriétaires du calendrier sont validés côté backend contre les membres actifs de l'organisation active; un membre d'une entreprise ne peut plus cibler un collaborateur DTSC ou une autre entreprise via le calendrier.
- Renforcement de l'isolation en contexte entreprise: `Dashboard`, `Chatbot`, `Entreprise`, `Documents`, `Paramètres`, `Notifications`, `Support` et `Mes collaborateurs` restent visibles, mais leurs données historiques sont maintenant filtrées par `organizationId` quand l'utilisateur travaille dans une entreprise.
- Les badges et alertes de notifications du shell sont filtrés par contexte actif afin de ne pas mélanger les notifications globales, DTSC internes et entreprise.
- Les routes santé refusent désormais les références patient, rendez-vous, consultation, département ou poste qui ne sont pas dans la même entreprise.
- Les paramètres généraux et santé sont persistés sur `Organization.settingsJson` / `brandingJson` avec audit, au lieu de rester des champs décoratifs côté interface.
- Les sous-modules santé désactivés sont vérifiés avec leur code réel côté API afin d'empêcher l'accès backend à un sous-module masqué.

### Ajouté

- Ajout de la première itération sectorielle concrète pour `HEALTH_CARE`: sous-modules Patients, Rendez-vous et Incidents qualité dans `Administration [Entreprise]`, avec listes recherchables, pagination, détail, formulaire plein écran mobile, modification et archivage via menu `...`.
- Ajout du modèle `EnterpriseSectorRecord` et de la migration `20260528100000_enterprise_sector_records` pour stocker des données métier sectorielles isolées par `organizationId`, `sectorCode`, `moduleCode` et `recordType`.
- Ajout des routes sécurisées `GET/POST /api/enterprise/[organizationId]/healthcare` et `PATCH/DELETE /api/enterprise/[organizationId]/healthcare/[recordId]`, avec validation Zod, rate limiting, contrôle du module activé, notifications ciblées et audit logs.
- Extension de l'itération `HEALTH_CARE` avec dashboard santé, consultations, dossiers médicaux, équipe médicale, laboratoire, pharmacie interne, facturation médicale, assurances/prises en charge, documents médicaux, confidentialité, paramètres et rapports santé.
- Ajout d'actions métier persistées pour les sous-modules santé: confirmation/annulation de rendez-vous, conversion en consultation, clôture/réouverture, validation labo, gestion de prises en charge, mouvements de stock et résolution d'incident.
- Ajout de la migration `20260528133000_healthcare_sector_iteration` pour enrichir le template santé, les organisations santé existantes et les blocs Activités santé avec documents médicaux, paramètres, rapports, laboratoire, pharmacie et documents patient.
- Ajout de la migration `20260529113000_enterprise_department_responsible` pour persister le responsable d'un département entreprise.
- Ajout de la migration `20260529170000_contextualize_client_modules` pour contextualiser les documents RAG, chunks, profils entreprise, activités entreprise, conversations, projets de conversation, messages, usages chat et notifications par `organizationId`.
- Ajout d'une documentation dédiée `docs/sectors/health-care.md` pour les sous-modules, workflows, permissions, stockage et limites de l'itération santé.
- Extension de `Mes collaborateurs`: la recherche d'invitation peut proposer les utilisateurs actifs de toute l'application afin de créer des groupes transversaux, tout en conservant l'acceptation obligatoire et le contrôle d'appartenance au groupe.

### Sécurisé

- Les données santé ne sont servies qu'aux membres actifs pouvant gérer l'administration de l'entreprise active et uniquement si l'organisation est une entreprise cliente active de secteur `HEALTH_CARE`.
- Les sous-modules santé avancés continuent d'utiliser `organizationId`, `sectorCode = HEALTH_CARE`, les permissions de module entreprise, le rate limiting et les audit logs; les incidents critiques notifient les responsables entreprise actifs.

## 2026-05-27

### Ajouté

- Ajout de la couche SaaS sectorielle: référentiel `BusinessSector`, templates sectoriels, modules/postes/départements/blocs d'activités/workflows générés par entreprise et demandes `EnterpriseActivityRequest` isolées par `organizationId`.
- Ajout de la migration `20260527143000_enterprise_sector_templates` avec seed idempotent des secteurs et du socle commun entreprise.
- Ajout des routes `/api/admin/business-sectors`, `/api/admin/sector-templates`, `/api/enterprise/[organizationId]/administration`, `/api/enterprise/[organizationId]/modules/[moduleId]` et `/api/enterprise/[organizationId]/activities`.
- Ajout des pages dynamiques privées `/enterprise-admin` et `/enterprise-activities` pour afficher `Administration [Entreprise]` et `Activités [Entreprise]` selon le contexte actif et le membership.
- Ajout de la documentation `docs/enterprise-sector-modules.md`.

### Amélioré

- Le bloc Administration `Entreprises clientes` utilise désormais une combobox de secteurs alimentée par la base, affiche l'aperçu du modèle sectoriel et peut appliquer le template à la création ou depuis le menu `...`.

### Corrigé

- Correction du build Vercel des modules SaaS sectoriels: les variables locales nommées `module` ont été renommées pour respecter `@next/next/no-assign-module-variable`, et le texte JSX des activités entreprise échappe correctement les apostrophes.

### Modifié

- Le menu `...` des entreprises clientes permet désormais de modifier les informations générales, gérer l'abonnement, archiver ou supprimer logiquement une entreprise avec audit et conservation des données internes.
- `Administration [Entreprise]` permet à un admin/manager entreprise d'ajouter un collaborateur existant à son organisation sans dépendre de DTSC, avec notification ciblée et contrôle backend du membership.

### Sécurisé

- Renforcement de l'isolation SaaS hybride: le contexte interne DTSC exige désormais un membership actif sur l'organisation `DTSC` (`dtsc-internal`) au lieu de se baser uniquement sur le rôle global.
- Blocage des modules internes historiques `/admin`, `/activities`, `/calendar` et de leurs routes API pour toute session qui n'est pas explicitement dans le tenant DTSC interne.
- Filtrage contextuel des modules partagés: annonces par `scope`/`organizationId`, groupes par `organizationId`/membership et tickets support par contexte actif.

### Ajouté

- Migration `20260527120000_strengthen_tenant_isolation` qui normalise l'entreprise interne `DTSC`, rattache les collaborateurs DTSC liés à un dossier RH actif et reclasse les groupes collaboratifs historiques dans le tenant DTSC.
- Conservation du contexte actif lors du heartbeat de session afin d'éviter qu'une session entreprise revienne silencieusement à un contexte global.

## 2026-05-22

### Corrigé

- Masquage complet du module `Calendrier interne` pour les utilisateurs `CLIENT`: navigation desktop/mobile, page `/calendar`, middleware et routes `/api/calendar*` bloquent désormais cet accès.
- Correction étendue du clipping des formulaires longs: les dialogues partagés utilisent désormais davantage de hauteur utile avec scroll interne, les accordéons/cartes Administration, Activités, Annonces et Support évitent de couper les extrémités des formulaires sur desktop/mobile.
- Correction de l'éditeur riche des annonces et publications publiques: la saisie sur brouillon local ne réapplique plus le HTML à chaque frappe, le curseur reste à l'endroit modifié et la suppression immédiate d'image fonctionne avant l'enregistrement.

### Ajouté

- Fondation SaaS hybride multi-entreprises: extension `Organization`, memberships actifs, grants `ADMIN_ENTREPRISE`, abonnements/facturation organisationnels et champs `organizationId` progressifs sur support, annonces et groupes.
- Création de l'organisation interne stable `dtsc-internal` via migration `20260522153000_hybrid_multi_tenant`.
- Connexion avec entreprise optionnelle: l'API `POST /api/auth/organizations` ne retourne que les entreprises où l'email saisi est membre actif, et `POST /api/auth/sign-in` refuse l'accès aux espaces internes clients sans membership actif.
- Sélecteur d'espace connecté après connexion via `POST /api/account/context`, avec contexte actif stocké en session.
- Bloc Administration `Entreprises clientes` pour créer/suspendre/archiver les organisations clientes, désigner ou retirer un administrateur entreprise et lier un plan, sans accès DTSC aux données métier privées.

## 2026-05-21

### Ajouté

- Ajout du module privé `Calendrier interne` avec page `/calendar`, navigation privée, vues mobiles premium, événements, disponibilités, participants et conflits.
- Ajout des modèles Prisma `CollaboratorAvailability`, `InternalCalendarEvent`, `InternalCalendarEventParticipant` et `InternalCalendarConflict` avec migration `20260521193000_internal_calendar`.
- Ajout des routes sécurisées `GET/POST /api/calendar`, `GET/POST /api/calendar/availabilities` et `GET/PATCH/DELETE /api/calendar/events/[id]`.
- Ajout d'une synchronisation COO vers le calendrier interne pour les tâches datées et réunions datées créées depuis l'Administration COO.
- Ajout d'une route sécurisée `POST /api/announcements/images` pour téléverser les images d'annonces via Supabase Storage, avec validation type/taille, rate limiting, audit log et URL publique contrôlée.
- Ajout de pièces jointes persistées sur les demandes collaboratives (`CollaboratorRequest.attachments`) avec migration additive `20260521152000_collaborator_request_attachments`.
- Ajout de réactions persistées `Like`/`Dislike` sur les réponses assistant du chatbot privé, avec migration `20260521113000_message_feedback` et route sécurisée `PATCH /api/conversations/messages/[id]/feedback`.
- Ajout d'un historique d'activité compact dans le Profil à partir des notifications, conversations, tickets support et messages de groupe réels de l'utilisateur.
- Ajout de filtres avancés dans les notifications: toutes, non lues, mentions, appels, groupes, administration, workflows, juridique, RH, système et critiques.
- Ajout d'une navigation flottante mobile pour les sections Administration autorisées.
- Ajout d'un badge monochrome DTSC dédié aux notifications PWA Android afin que l'icône système reste professionnelle et lisible.

### Corrigé

- Correction de la régression de plein écran des appels vidéo: suppression de l'observateur de mutations récursif sur le DOM LiveKit, focus plein écran appliqué de façon bornée avec fallback et conteneur plein écran ciblé par référence stable.
- Correction du polling global des événements d'appel afin qu'une réponse `401` désactive proprement le polling côté client sans bruit console répété.
- Correction du build Vercel du calendrier interne: les validateurs Zod create/update utilisent désormais un schéma de base non raffiné avant d'appliquer les règles de dates, afin d'éviter l'erreur `.partial() cannot be used on object schemas containing refinements`.
- Correction de la visibilité du calendrier interne: les événements privés et participants ne sont plus exposés largement aux collaborateurs non concernés.
- Correction de l'expérience plein écran des appels vidéo mobile: les contrôles restent au premier plan, disparaissent automatiquement après quelques secondes et réapparaissent au toucher.
- Correction du focus plein écran des appels vidéo: la sélection d'un participant ne peut plus masquer toute la scène si la tuile LiveKit n'est pas encore identifiable; l'affichage retombe sur la grille normale au lieu d'un écran vide.
- Correction du plein écran mobile des appels vidéo afin que la scène occupe réellement tout le viewport PWA, sans être réduite par la liste des participants ou les contrôles secondaires.
- Correction de l'enregistrement des préférences utilisateur sur mobile/PWA: les notifications navigateur sont désormais déclenchées via le service worker quand disponible et toutes les erreurs de permission/API mobile sont capturées sans casser l'application.
- Correction du bloc Abonnement afin que les surfaces de paiement et cartes de plans restent lisibles en mode clair comme en mode sombre.
- Correction des filtres de notifications pour qu'ils s'appuient sur les vrais `type`/`targetUrl` au lieu d'une recherche texte trop large qui mélangeait les catégories.
- Correction du positionnement des menus `...` des annonces et commentaires liés: actions en haut à droite avec icône verticale et menu glass aligné.

### Amélioré

- Le calendrier interne affiche ses indicateurs en accordéon, ouvre les détails événement en plein écran mobile et regroupe les sous-sections de détail en accordéons.
- Les événements calendrier disposent maintenant d'actions `...` pour modifier ou annuler un événement, avec formulaire responsive en modale haute.
- Les conflits calendrier affichent le collaborateur concerné et la raison métier lisible depuis son emploi du temps.
- Les événements de type tâche, réunion, blocage, mission ou appel planifié créent une source métier reliée dans COO, SCO ou Mes collaborateurs selon le type.
- Les cartes d'annonces sont recentrées avec marges symétriques et menu d'actions horizontal en haut à droite.
- Les formulaires des blocs Administration s'ouvrent dans des boîtes de dialogue hautes et scrollables pour éviter qu'ils restent compressés dans l'arrière-plan des accordéons.
- Les champs `Input` partagés récupèrent automatiquement un libellé accessible et une info contextuelle depuis leur placeholder lorsqu'aucun label explicite n'est fourni.
- Le calendrier interne détecte les chevauchements, absences, congés, missions, indisponibilités et créneaux hors horaires disponibles avant création ou modification d'événement.
- Les messages sortants des groupes `Mes collaborateurs` affichent un accusé compact: une coche quand le message est envoyé et deux coches vertes lorsque tous les autres membres actifs ont confirmé la lecture.
- Sur mobile/PWA, le sélecteur de vue plein écran d'appel disparaît automatiquement après le choix d'un participant ou du partage d'écran, puis réapparaît au toucher de la scène.
- Le plein écran des appels vidéo gagne un sélecteur premium permettant de focaliser la vue automatique, un partage d'écran ou un participant précis sur desktop/mobile, avec un fond de scène uniformisé autour des tuiles arrondies.
- Le chat pendant appel devient une boîte flottante autonome, déplaçable, redimensionnable et dotée d'un scroll vertical interne borné avec saisie fixe.
- Les appels vidéo sont mieux adaptés mobile/desktop: tuiles plus arrondies et visibles sur mobile, avatars fournisseur réduits/remplacés par la photo de profil quand disponible, bouton plein écran renommé en `Réduire l'écran` une fois actif et PWA autorisée en portrait/paysage.
- L'éditeur des annonces internes supporte désormais l'ajout de plusieurs images par sélection ou glisser-déposer, l'optimisation client et un aperçu mobile/desktop avant publication.
- Les demandes collaboratives acceptent des fichiers joints depuis l'appareil; le demandeur et le destinataire peuvent les prévisualiser ou télécharger via route privée.
- L'expérience d'appel de groupe masque les contrôles LiveKit bruts, ajoute des contrôles DTSC pour le partage d'écran et le plein écran, et conserve explicitement l'appel actif pendant l'ouverture du chat.
- Les nouveaux libellés visibles des annonces et appels sont raccordés aux dictionnaires FR/EN afin de suivre la langue choisie dans les paramètres.
- La route `/offline` et le fallback statique `public/offline.html` reprennent le design mobile/PWA premium actuel avec surfaces glass, logo DTSC et safe-area mobile.
- Harmonisation du rendu clair/sombre des accordéons, listes premium et menu flottant Administration avec des surfaces glass basées sur les variables DTSC.
- Les blocs de données des sections Administration sont désormais affichés comme accordéons premium, avec cartes de liste cohérentes et lisibles en mode sombre.
- Accordéons premium appliqués aux zones Dashboard, Entreprise, Abonnement et Profil pour réduire le scroll mobile/PWA.
- Module Abonnement rendu plus premium avec cartes glass, badges de plan actif et états de paiement connectés aux données backend existantes.
- Commentaires des annonces internes et publications publiques repliés par défaut, avec ouverture volontaire, pagination et scroll interne.
- Formulaire de création d'annonce et formulaire de ticket support repliés pour libérer l'espace mobile.
- Discussions de tickets support contenues dans un fil scrollable avec saisie accessible.
- Dropdowns Radix stylés en combobox premium partagée.

## 2026-05-20

### Corrigé

- Correction d'une régression de rendu global causée par l'import direct des styles LiveKit dans `app/globals.css`; les styles d'appel sont maintenant scoped via `.dtsc-livekit-room` afin de préserver le design premium global.
- Amélioration de l'UX des appels audio/vidéo: suppression des libellés techniques visibles, messages d'état humains, bouton micro relié à la piste audio réelle, séparation stricte entre `Quitter` et `Terminer`, durée d'appel affichée et durée finale persistée.

### Ajouté

- Intégration de la base visuelle mobile/PWA premium issue du redesign: header compact, navigation bottom, composants glass/premium réutilisables et safe-area mobile pour les espaces privés sans remplacer les modules backend existants.
- Ajout de préférences d'appel persistées par utilisateur: sons, notifications, alertes flottantes, événements participants, volume, durée des alertes et démarrage micro/caméra.
- Ajout d'une alerte flottante globale d'événements d'appel alimentée par une route sécurisée avec polling léger pour les groupes dont l'utilisateur est membre.
- Ajout d'une architecture persistée d'appels audio/vidéo pour les groupes `Mes collaborateurs`, avec sessions d'appel, participants, événements, messages système, notifications et audit de groupe.
- Ajout du service backend `lib/livekit-service.ts` pour générer des tokens LiveKit temporaires côté serveur sans exposer les clés LiveKit au frontend.
- Ajout du mode de tenue des réunions COO: commentaires uniquement, audio ou vidéo. Les réunions audio/vidéo créent automatiquement un groupe de réunion dédié ou lient un groupe existant.
- Ajout des modèles et routes pour comptes rendus de réunion COO, décisions et création de tâches de suivi liées à une décision.

### Sécurisé

- Les routes d'appels vérifient la session, l'appartenance active au groupe, le statut de l'appel et les droits de gestion avant de démarrer, rejoindre, quitter ou terminer une session.
- Les variables `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` et `LIVEKIT_URL` sont documentées comme strictement serveur; seul un token participant temporaire peut être renvoyé à un membre autorisé.

### Amélioré

- UX mobile/PWA des échanges: les modales partagées utilisent davantage la hauteur écran avec scroll interne, les conversations de groupes et le chatbot gagnent en espace utile, les cartes de groupes affichent mieux appels actifs/badges/aperçus et les historiques systèmes d'appels sont plus compacts.
- Appels de groupe: ajout d'un panneau chat léger pendant appel audio/vidéo. Les messages saisis pendant l'appel sont envoyés via la messagerie de groupe existante, persistés, compatibles mentions et visibles dans l'historique normal du groupe.
- Demandes collaboratives dans Activités DTSC: la demande initiale et la réponse du destinataire sont désormais affichées dans deux blocs visuels distincts, avec le nom du collaborateur répondant en petit libellé coloré.
- Le bloc de réponse et d'avancement d'une demande collaborative est visible uniquement pour le collaborateur destinataire.
- Les formulaires juridiques du module Activités DTSC remplacent le champ texte libre `Document joint ou lien interne` par un vrai téléversement de fichier depuis l'appareil, avec aperçu local image/PDF et téléchargement avant envoi.
- Les routes de fichiers opérationnels Administration acceptent maintenant les blocs qui utilisent déjà des champs fichier (`MPO`, `CTO`, `LA`, `CEO`) en plus de `COO`, `HR & CFO` et `SCO`.

### Sécurisé

- La route `PATCH /api/activities/requests/[id]` bloque l'ajout d'une réponse ou l'avancement métier si l'utilisateur courant n'est pas le collaborateur destinataire; l'annulation reste réservée au demandeur.
- Ajout des routes privées `POST /api/activities/files` et `GET /api/activities/files/[...path]` pour stocker les pièces jointes Activités DTSC dans Supabase Storage, valider taille/type, journaliser uploads/téléchargements et limiter la lecture à l'auteur, ADMIN, LA ou CEO.
- La route `POST /api/activities/collaborator-workflows` refuse désormais les liens arbitraires dans les champs `documentUrl` et `attachmentUrl`; ces valeurs doivent provenir d'un téléversement autorisé.

## 2026-05-18

### Ajouté

- Paramètre global `Brouillons publics par non-clients` permettant aux rôles non-client autorisés d'écrire des publications publiques en brouillon sous leur nom.
- Action serveur du chatbot privé permettant d'envoyer un message à DTSC ou de créer un ticket support après collecte des informations et confirmation explicite du client.
- Migration `20260518162000_publication_draft_contributors` pour ajouter le réglage `allowNonClientPublicationDrafts`.
- Nouvelles questions FAQ sur la landing page pour couvrir l'assistant public, les ressources non inventées, les actions du chatbot privé, la sécurité et les brouillons de publications.
- Streaming progressif des réponses de l'assistant IA public sur la landing page pour éviter l'affichage brusque des messages.
- Paramètre global administrateur `Assistant IA landing page` permettant d'activer ou désactiver l'agent public.
- Fallback public lorsque l'agent est désactivé: résumé complet de DTSC et orientation vers le formulaire manuel de contact/newsletter.
- Migration `20260518143000_public_agent_setting` pour ajouter le réglage `publicAgentEnabled`.
- Garde-fou anti-hallucination sur les ressources: l'agent ne peut citer que les publications réellement publiées et fournies par le contexte serveur.
- Garde-fou serveur hors sujet: les questions manifestement non liées à DTSC sont refusées avant appel au modèle IA.
- Agent IA public DTSC sur la landing page avec widget flottant, qualification progressive des prospects, confirmation avant transmission, création ou mise à jour de fiche prospect et notification email à l'équipe DTSC.
- Champs de qualification IA dans les inscrits newsletter: service demandé, besoin décrit, urgence, budget estimatif, canal de contact préféré et résumé IA.
- Migration `20260518120000_public_ai_agent_leads` pour enrichir les prospects newsletter sans créer de table doublon.
- Création du changelog projet dans `docs/CHANGELOG.md` pour versionner les évolutions fonctionnelles et techniques à chaque commit.

### Corrigé

- Ajout d'une confirmation applicative avant modification ou suppression des publications publiques afin d'éviter les suppressions accidentelles d'articles publiés.
- Ajout d'une confirmation avant modification, conversion, désabonnement ou archivage d'un prospect newsletter.

### Documenté

- Variables d'environnement, route API de l'agent IA public, flux de qualification prospect et règles de sécurité associées.

### Amélioré

- Gouvernance des publications publiques: les contributeurs non-admin peuvent modifier uniquement leurs brouillons, tandis que publication et suppression restent réservées aux administrateurs.
- Assistant IA public: contexte enrichi avec les thèmes de FAQ pour orienter les visiteurs vers la FAQ, les ressources ou la newsletter selon le cas.
- Emails entrants prospects/newsletter: structure professionnelle DTSC, sections claires, tableau HTML responsive et texte de secours mieux formaté pour les clients mobiles.
- Responsive du module Activités DTSC: les modales, sélecteurs et formulaires collaborateur restent désormais contenus dans leur zone naturelle sur mobile et desktop.
- Notifications: les catégories et statuts techniques affichés avec underscores sont remplacés par des libellés français lisibles dans les badges, détails et aperçus.
# 2026-05-19

- Encapsulation des actions de commentaires des annonces et publications publiques dans les menus `...`, avec `Répondre`, `Copier le texte`, `Modifier` et `Supprimer` affichés selon les permissions.
- Amélioration des groupes `Mes collaborateurs`: mentions interactives, badge de mentions non lues, marquage lu à l'ouverture, réponse à un message via `replyToId`, en-tête mobile sobre et conversation mieux isolée en plein écran mobile.
- Centralisation du formulaire `Formuler une demande à un collaborateur` dans le bloc `Demandes collaboratives` du module Activités DTSC.
- Enrichissement de `/offline` avec présentation DTSC, services, FAQ, contact essentiel et version de cache PWA excluant les pages privées sensibles.
- Ajout de `public/offline.html` comme fallback PWA autonome afin d'éviter les erreurs client Next.js hors ligne lorsque les chunks applicatifs ne sont pas disponibles sur mobile.
- Ajout d'une mise à jour automatique des PWA installées: vérification au retour en ligne, au focus, au retour de visibilité et activation du nouveau service worker avec rechargement unique du client.
- Amélioration du contraste des conversations chatbot partagées dans les groupes: cartes de preview et modales de snapshot lisibles en mode sombre comme en mode clair, avec hiérarchie visuelle plus premium.
- Ajout d'une modale professionnelle de détails de groupe accessible par clic sur l'en-tête du groupe dans `Mes collaborateurs`, avec métriques, propriétaire, rôle courant, membres et invitations en attente.
- Ajout de snapshots persistants `CollaborationSharedConversation` pour partager une copie consultable des conversations chatbot dans les groupes sans exposer la conversation privée originale.
- Ajout de la pagination/cursor et du scroll borné pour les messages de groupe et les commentaires transversaux Activités DTSC.
- Amélioration du module Mes collaborateurs: chargement progressif des anciens messages, couleurs stables par intervenant et ouverture des conversations chatbot partagées en boîte de dialogue.
- Remplacement des actions visibles du chatbot par un menu `...` avec infos, copie de lien, partage, transfert vers groupe, renommage et suppression.
- Amélioration du transfert d'annonces avec recherche intelligente par nom, email, rôle, poste ou département, sélection multiple et résumé des destinataires.
- Enrichissement de l'éditeur riche avec palette de couleurs contrôlée et types de listes avancés: puce simple, cercle, carré, numérotée, alphabétique, checklist et tirets.
- Extension des dictionnaires i18n FR/EN pour les commentaires, conversations, annonces, chatbot, groupes et éditeur.
- Documentation AGENTS mise à jour avec les standards permanents de commentaires, conversations, snapshots de partage, annonces, éditeur riche, i18n et mobile-first.

- Ajout du module privé **Mes collaborateurs** avec groupes, invitations individuelles ou groupées, membres, messagerie, mentions, partage de conversations chatbot, contact support DTSC, notifications et audit de groupe.
- Ajout d'un composant réutilisable `ActionMenu` pour les menus contextuels `...`, appliqué au fil des annonces et aux messages collaboratifs.
- Enrichissement des annonces: soft delete, archivage, épinglage, copie persistée, transfert, signalement, indicateurs, informations détaillées et compteurs.
- Ajout de la persistance des mentions collaboratives via `CooCommentMention` et des notifications de mention dans les commentaires d'activités.
- Ajout des helpers `lib/user-format.ts` pour afficher les dates du chatbot, messages et historiques selon la langue, le fuseau horaire et le format utilisateur.
- Ajout des dictionnaires `locales/fr.json` et `locales/en.json`, avec application sur la navigation privée et les nouvelles interactions.
- Documentation AGENTS, README, documentation technique et pages légales actualisées pour les nouvelles données, notifications, messagerie et standards UX.
# 2026-06-08

- Correction du build Vercel PHARMACY: construction du payload JSON dans un objet mutable strictement typé, avec exclusion des valeurs `undefined` avant transmission à Prisma.
- Implémentation de l'itération sectorielle `PHARMACY` dans Administration et Activités Entreprise: quinze sous-modules pharmacie, dashboard KPI, listes recherchables, formulaires responsives, détails et actions persistées.
- Ajout des routes sécurisées `GET/POST/PATCH/DELETE /api/enterprise/[organizationId]/pharmacy`, avec validation Zod, contrôle des références par `organizationId`, permissions de module, rate limiting, audit et archivage logique.
- Ajout des impacts stock transactionnels et idempotents pour ventes, réceptions et annulations, avec blocage des lots expirés, rappelés, en quarantaine ou insuffisants.
- Ajout de la migration idempotente `20260608143000_pharmacy_sector_iteration`, des loaders conditionnels PHARMACY, des blocs Activités spécifiques et de la documentation sectorielle.
# 10 juin 2026 - Caisse, factures et paiements PHARMACY

- Ajout des sessions de caisse, paiements multi-modes, factures, reçus de caisse, remboursements, écarts et validation de clôture isolés par entreprise.
- Remplacement du placeholder `CASH_INVOICES_PAYMENTS` par treize vues métier responsives et des formulaires plein écran guidés.
- Ajout des calculs transactionnels de clôture, du recalcul du statut de paiement des ventes, de la génération facture/reçu et des garde-fous contre doubles sessions et remboursements excessifs.

<!-- SPRINT_03_WORK_SCHEDULE_CHANGELOG -->
## 29 juillet 2026 — Sprint 3 : planning opérationnel DTSC

### Ajouté

- Workspace `Mon planning` avec disponibilités hebdomadaires, exceptions et absences séparées.
- API self-service DTSC et résumé hebdomadaire sans assimilation au temps travaillé.
- Resolver de disponibilité effective timezone-aware utilisé par les conflits calendrier.
- Absences partielles et multi-jours, disponibilité exceptionnelle, mission et formation.
- Vue équipe en lecture seule pour les responsables autorisés et confidentialité des motifs privés.
- Audit `WORK_AVAILABILITY_*` et `WORK_SCHEDULE_EXCEPTION_*`.
- Notifications sobres COO/HR & CFO selon l'impact opérationnel.
- Migration Prisma non destructive et documentation `docs/DTSC_WORK_SCHEDULE.md`.
- QA dédiée `qa:work-schedule` intégrée à la régression globale.

### Sécurité / corrections

- CEO, COO, HR & CFO et ADMIN ne peuvent plus utiliser une permission générique de gestion des personnes pour modifier le planning personnel d'un autre collaborateur DTSC.
- Les mutations résolvent le collaborateur depuis la session et refusent les écritures croisées.
- Les modifications futures préservent l'historique temporel ; les données passées ne sont pas réécrites silencieusement.
- Le comportement calendrier des organisations clientes reste compatible et isolé du durcissement `DTSC_INTERNAL`.

### Hors périmètre

- Aucun timesheet, pointage, prestation réelle, validation COO des prestations ni calcul de paie n'est introduit. Ces sujets restent réservés aux Sprints 4 et 5.
<!-- /SPRINT_03_WORK_SCHEDULE_CHANGELOG -->

<!-- SPRINT_04_WORK_PRESTATIONS_CHANGELOG -->
## 2026-07-29 — Sprint 4 : prestations réelles DTSC

- Ajout des prestations réelles self-service, durées serveur et contrôle des chevauchements.
- Ajout des soumissions hebdomadaires, cycles de correction/resoumission et verrouillage des périodes validées.
- Ajout de la validation indépendante COO/CEO avec interdiction absolue de l'auto-validation.
- Réutilisation du planning effectif Sprint 3 pour signaler les écarts et conflits d'absence sans transformer le planning en temps travaillé.
- Ajout des notifications/Web Push, audits, API logs, UI workspace mobile-first et frontière de lecture Sprint 5 sans calcul de paie.
- Maintien du déploiement Vercel Production Only depuis main.


<!-- SPRINT_05_PAYROLL_CHANGELOG -->
## 2026-07-29 — Sprint 5 paie DTSC

### Ajouté
- Ajout du workflow de paie DTSC fondé uniquement sur les prestations Sprint 4 approuvées, avec snapshots de travail, liens `HrcfoPayrollWorkEntry`, couverture opérationnelle et historique `HrcfoPayrollReview`.
- Ajout des espaces dédiés HR & CFO pour préparer/soumettre/payer, CEO pour approuver les paies standards et COO pour contre-valider uniquement la paie du CEO.
- Ajout des protections PostgreSQL contre l'auto-approbation, les transitions arbitraires, la double consommation d'une prestation et la double transaction `PAYROLL_WORKFLOW`.

### Sécurisé
- Suppression de la paie du CRUD HR & CFO générique afin qu'un statut client ne puisse plus créer directement une paie VALIDATED/PAID ou provoquer une sortie financière.
- La rémunération mensuelle standard vient du dossier RH; les périodes partielles, primes, retenues et couvertures incomplètes nécessitent des motifs explicites et audités.
- Les collaborateurs ne voient que leurs propres paies et bulletins validés/payés; budgets et comptes financiers ne sont plus exposés dans leur vue ou leur bulletin.

### Compatibilité
- Les anciennes `HrcfoPayroll` restent consultables sans backfill artificiel de prestations Sprint 4. La migration Sprint 5 est additive et n'effectue aucun `DROP` ni réécriture destructive des historiques.
<!-- /SPRINT_05_PAYROLL_CHANGELOG -->

<!-- SPRINT_05_PAYROLL_RETRY_CHANGELOG -->
- Hotfix Sprint 5 : une paie annulée ou refusée ne bloque plus une nouvelle préparation de la même période, tout en conservant son historique.
- Ajout d'une readiness de soumission HR & CFO, de blocages lisibles avant envoi CEO/COO et d'erreurs d'action explicitement affichées comme erreurs.
<!-- /SPRINT_05_PAYROLL_RETRY_CHANGELOG -->

## 3 août 2026 — Stabilisation post-E2E Collaboration et Annonces

- Correction du contrat de création des conversations directes (`targetUserId`) et protection contre les doubles appuis mobiles.
- Rétablissement des doubles traits lorsque la lecture d’un message est réellement enregistrée, sans fabriquer un accusé de livraison.
- Navigation depuis un message cité vers le message d’origine, avec chargement ciblé de l’historique si nécessaire.
- Détection et filtrage des hashtags dans les annonces, transformation contrôlée des domaines web en liens externes et partage natif avec copie de secours.
- Enrichissement de l’éditeur riche partagé DTSC : titres, citations, code, liens, tableaux, tâches, alignements, historique, images, vidéos et émojis.
- Ajout d’un audit dédié intégré à la régression et aux Quality Gates.

## 2026-08-03 — Collaboration et Annonces commercialisables

- liens HTTP(S) reconnus dans les messages ;
- mentions individuelles actionnables et `@tous` autorisé côté serveur pour OWNER/ADMIN ;
- lecture persistante des mentions et compteurs non lus ;
- accusé cyan en lecture partielle, vert lorsque tous les destinataires actifs ont lu ;
- filtre natif des conversations directes et listes personnalisées persistées ;
- interlignes et espacements de paragraphes dans `RichTextEditor` ;
- migration additive, guides, audits, preuve propriétaire et registre commercial mis à jour ;
- `COLLABORATORS` et `ANNOUNCEMENTS` promus vers `COMMERCIAL_READY` sous CI/CD et Production verte.

## 2026-08-05 — Modules standards 06/08

- professionnalisation des budgets, scénarios, versions, suivi, alertes et sources ERP ;
- catalogue de rapports et métriques avec fraîcheur, vues enregistrées et exports cohérents ;
- administration entreprise, RBAC, simulation, sécurité, audit et protection du dernier administrateur ;
- i18n et guides natifs français/anglais ;
- Kanban de maturité mis à jour, sans promotion automatique vers `COMMERCIAL_READY` ;
- migration additive et Quality Gates de l’itération 06.

## 2026-08-06 — Itération 7/8, seconde remédiation E2E propriétaire

- Kanban des prestations hebdomadaires par mode ou type de travail, détails plein écran et commentaires journaliers/hebdomadaires.
- Progression opérationnelle dérivée des tâches et checklists, avec blocage serveur des clôtures incomplètes.
- Boîte à outils persistante : notes multiples, liste/Kanban, éditeur riche, presse-papiers et calculatrices standard/scientifique/financière.
- Hub unique d’actions flottantes pour supprimer les chevauchements.
- Catalogue d’offres individuelles et d’organisation centralisé; quotas Chatbot et Assistant IA dérivés des plans administrés.
- Annuaire des contacts acceptés, invitation `ADMIN DTSC` et pagination de conversation avec ancrage conservé.
- Contrat uniforme des guides, inventaire i18n global et nouveaux contrôles CI.
- Migration additive `20260806110000_iteration_07_e2e_remediation_v3`.

### AI06 — DTSC Tool Gateway

- Added the canonical Tool Gateway runtime backed by `AI_TOOL_REGISTRY`, Zod I/O validation, centralized authorization and explicit executors.
- Migrated nine Pharmacy READ capabilities behind the Gateway while keeping deterministic selection only as a temporary non-authoritative fallback.
- Migrated private support-ticket and DTSC-contact-email mutations to structural Confirm/Cancel controls; natural-language approval is non-authoritative.
- Added turn/tenant/tool/argument-hash-bound confirmations, single-use consumption and database-enforced idempotent execution claims.
- Added responsive FR/EN confirmation UX and five dedicated AI06 QA commands plus regression integration.
- Added additive Prisma persistence for `AiToolConfirmation` and `AiToolExecution`; no payment, accounting or clinical mutation is enabled by AI06.

## SCALE-7 staged certification — in progress

- Added manual ramp/soak/spike load profiles for 500, 1,000, 2,500 and 5,000 simultaneous users.
- Added secret-free reports with API, PostgreSQL, Redis, queue, AI and tenant-isolation evidence.
- Added enforced stage progression and a versioned certification registry consumed by the CTO scalability dashboard.
- No capacity stage is marked certified until a real CI load run is archived.

Hotfix #861 (complément) : un secret CRON_SECRET Production commun réveille potentiellement sept autres queues. Ajout de verrous par route avec opt-in explicite `*_CRON_ENABLED` après auth, sans changement des secrets dédiés ; aucune file ancienne relancée automatiquement.
## 2026-11-06 — v1.3.0 candidate — Retail paramétrable, première tranche #1042 (NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Paramètres propres à l'entreprise pour les lots et la péremption : autoriser/surveiller/bloquer, FEFO, horizon d'alerte, prise en compte de la date métier locale ; formulaire Design 2.0 FR/EN.
- Alertes de lots datés par dépôt, filtrables côté API, paginées et respectueuses des données d'organisation.
- Sélection de lot dans le POS et le transfert ERP : quantité disponible et date de péremption, contrôle serveur maintenu.
- Transferts : option historique immédiate préservée ; nouvelle option expédition puis réception physique confirmée, sans comptage simultané dans les deux stocks ; mouvement entrant au reçu et journal d'événements. Numéro de lot, date de fabrication et date de péremption transmis à destination avec migration d'unicité par dépôt.
- Dépenses de Finance : attribution optionnelle à un site/boutique (FK tenant-aware), saisie et lecture ; les historiques non attribués restent tels quels. Vue propriétaire multi-boutiques : ventes et encaissements POS séparés par devise, dépenses approuvées affectées, nombre de lignes stock et sessions de caisse, sans bénéfice estimé non justifié.
- **NON COUVERT** : RBAC complet par boutique, facturier→caissier, paiements partiels, profits comptables consolidés, exports complets et restauration de sauvegarde. Les checklists de l'issue #1042 restent ouvertes. Ne pas utiliser cette version comme acceptation complète du cahier des charges.
- CI, QA globale, OWNER_E2E et Production : **NOT_EXECUTED** ; aucun merge/deploy sans E2E global du propriétaire. Migration en attente de déploiement via `prisma migrate deploy` sur `main` uniquement.

## 2026-11-06 — v1.3.0 candidate — Retail #1042 : accès personnel par boutique (NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Modèle additif `EnterpriseRetailSiteAssignment` : rôles gérant/facturier/caissier attribués par site et membre actif de l'entreprise, permissions par défaut ou surchargées, désactivation logique et révision concurrente.
- API propriétaire GET/PUT `retail/site-assignments`, tenant-aware, same-origin, Zod, limitation, audit, et panneau Design 2.0 FR/EN pour les affectations sans UUID visible.
- Résolveur serveur à politique deny-by-default pour les capacités par site ; **isolation stricte non activable depuis l'interface** tant que toutes les routes ERP communes ne sont pas contrôlées. Les permissions affichées ne constituent donc PAS encore un cloisonnement fonctionnel complet.
- QA ciblée `qa:hotfix-1042-site-staff` ; migration nouvelle additive. Les P0 facturier→caissier, stock après solde total, RBAC sur toutes les routes et E2E restent **NOT_EXECUTED / INCOMPLETE**.

## 2026-11-07 — v1.3.0 candidate — Retail #1042 tranche 20, garde des remboursements (NON LIVRÉ)
> Statut historique — note incluse dans la release Production v1.3.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.3.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Les remboursements Finance associés à une facture Retail multi-boutiques ne peuvent plus débiter un compte financier d'une autre boutique, même en appelant directement les services Finance ou en rejouant une inversion d'allocation.
- Vérification du client, de la devise et du compte de sortie avant l'inversion et à la confirmation de trésorerie. Les factures Finance hors Retail restent inchangées.
- Tests ciblés branchés aux Quality Gates. Le workflow complet de retour, avoir, approbation et restock, la concurrence PostgreSQL, l'E2E propriétaire et la Production restent à valider. Flags d'activation OFF.

## 2026-11-08 — Hotfix UI #1046 — POS et Collaborateurs 2.0 (candidat)
> Statut historique — note incluse dans la release Production v1.16.1 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.16.1 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- POS : quatorze cartes d'accès distinctes remplacent l'empilement des formulaires ; treize vues dédiées `?section=...` et la route commerciale existante, avec retour explicite. Accès administratifs conservés côté serveur.
- Client au comptoir : charte DTSC, champs et actions mobiles adaptatifs, conservation intégrale des interactions client et fidélité.
- Tarification, offres et retours : reprise de l'écran entier dans `AppShell`, navigation et retour DTSC, thème 2.0 clair/sombre, onglets accessibles, formulaires et contrôles de focus harmonisés, logique de prix, promotions et remboursements intacte.
- Mes collaborateurs : suppression du retour extérieur à l'espace immersif, retour compact au niveau de la liste, fil et compositeur protégés des superpositions du bouton flottant. Aucune modification de la messagerie serveur.
- Documentation et recette : [HOTFIX_1046_RETAIL_POS_COLLABORATORS_UI.md](HOTFIX_1046_RETAIL_POS_COLLABORATORS_UI.md). Aucun déploiement ni E2E propriétaire validé à ce stade.


### Complément HIRMS-01 — Contrat de facturation UAT (non livré)
- JSON individuel et bulk reçu, noms de champs conservés, contrat Zod, 500 factures maximum par lot.
- Préflight de chaque facture contre EnterpriseSalesInvoice, lien obligatoire Health/Pharmacy et ServiceProviderID HSL.
- Outbox idempotente par facture, suivi des états QUEUED/RECEIVED/REJECTED/UNKNOWN_OUTCOME ; aucune écriture comptable déclenchée.
- Console UAT import JSON, contrôles puis confirmation ; envoi distant bloqué par défaut.
- Exigence de certification HSL maintenue pour les noms d'identifiants, la sémantique des montants, les dates, les codes et le suivi des statuts.

### HIRMS-01 — Sélection UAT ou PRODUCTION (branche non livrée)
- Registre, OAuth, vérification d'adhérents et facturation individuelle/bulk reliés aux deux environnements officiels HSL.
- Configurations et secrets distincts par organisation + adaptateur + environnement ; aucune migration automatique des identifiants UAT vers Production.
- Historique, empreintes et prévention des doublons séparés par environnement ; les états incertains restent bloqués jusqu'au rapprochement.
- Interfaces Design 2.0 : sélecteur UAT/PRODUCTION partagé, confirmation explicite d'un envoi réel, aides et liens profonds conservant la destination.
- Variables serveur HEALTH_INSURANCE_HIRMS_PRODUCTION_ENABLED et HEALTH_INSURANCE_HIRMS_PRODUCTION_INVOICE_SEND_ENABLED = false par défaut ; aucun appel réel ni déploiement de cette branche en Production.

### HIRMS-01 — Pipeline OCR et suivi HSL (branche #1128, non fusionné)
- OAuth HSL UAT/Production à autorisation par entreprise ; verrouillages séparés UploadInvoices et UploadDocuments.
- Nouvel historique d'outbox OCR sans octets ni texte médical ; endpoint HSL multipart PDF/image, date de facture, polling OCR par job.
- Interface OCR responsive Design 2.0, pagination, filtrage par environnement, confirmation de l'envoi Production.
- Suivi manuel du statut des factures HSL, strictement informatif (aucun règlement, créance ou posting).
- Proxy direct limité à 4 MiB ; HSL 50 Mo ; circuit volumineux et certification des statuts reportés, sans simulation de succès.

### Hotfix #1132 — Vercel route budget / HIRMS Design 2.0 (en validation)
- Correction du dépassement Vercel `too_many_routes` (2064 pour 2048) par consolidation des matchers middleware sans supprimer de droits ou de routes métier.
- HIRMS Santé/Pharmacie : navigation UAT/PRODUCTION unifiée, KPI de prérequis, historiques factures/OCR filtrables, badges interprétables, dates, pagination et export CSV audité.
- Téléchargement du modèle standard HSL via OAuth entreprise existant ; pas de champ médical fabriqué ni de rapprochement de paiement automatique.
- Référence : `docs/HOTFIX_1132_VERCEL_ROUTES_HIRMS_DESIGN2.md` ; aucune fusion avant E2E propriétaire.

## 2026-11-22 — Hotfix #1221 (branche, validation en attente)
- KIN FOREX RETAIL : identité légale et coordonnées commerciales configurables sur factures Retail; snapshot A4/80mm.
- POS : correction de la préinitialisation d'espèces reçues lorsque le panier change.
- Clôture magasin Design 2.0 : rapport quotidien des mouvements de stock par boutique, exports CSV/XLSX, aperçu imprimable PDF navigateur.
- Documentation et QA : voir `docs/HOTFIX_1221_KIN_FOREX_RETAIL_TICKET2.md` et `docs/OWNER_E2E_1221_KIN_FOREX_TICKET2.md`.
- **Non fusionné : attendre CI et E2E final propriétaire.**

- Enterprise Radar (candidat interne non exposé) : cinq règles déterministes (caisse, créances, tâches, budgets, seuil physique de stock), sans mutation, avec périmètre canonique et fixture PostgreSQL étendue ; consentement administrateur persistant et API à la demande en candidat, interface et notifications non livrées.
- Lectures IA Core V2 : visibilité canonique des tâches, demandes, validations et réunions.

- Correction QA #667 : erreurs typées et réponses stables dans l’API Radar, sans exception brute.

- Action Engine : deux adaptateurs internes non enregistrés, aperçu exact et preuve candidate du cycle de confirmation canonique et rejeu idempotent ; tests à exécuter.

- Consolidation de l’API Radar dans la route des paramètres IA existante ; correction du budget ROUTES-01 sans modifier les seuils.

- Gouvernance IA : huit préréglages métier en lecture seule et intersection stricte des plafonds serveur (candidat non certifié).

- Gouvernance IA : lecteur RH agrégé avec protection des petites cellules, registre canonique de 27 outils ERP READ ; intégration des profils et contrôle des plafonds serveur à certifier.

- Profils IA : persistance du périmètre de conversation et correction de la QA MCP #1102 sans affaiblir la séparation public/privé.

- Recherche ERP privée : candidat de projection agrégée via six lecteurs canoniques, preuves d’audit et séparation du web.

- Recherche IA : contrôle de périmètre courant avant/après les lectures privées et blocage des recherches publiques rattachées à un profil spécialisé (candidat).

- Recherche privée : extension de la recette PostgreSQL aux six projections ERP agrégées (candidat).

### Hotfix 4 — chantier non livré (tranche 33)

- QA PostgreSQL #1246 : corriger le rattachement obligatoire du dépôt étranger à un site synthétique étranger et aligner le compte/la session de caisse ; assertions d'isolation conservées. CI à rejouer. Aucun changement produit ni déploiement.

## Tranche 34 — export Word et fixture de références

- QA PostgreSQL #1246 : la CI de 4446306 a franchi la relation site, puis échoué sur l'unicité (organisation, fournisseur, référence externe). Chaque opération synthétique reçoit sa propre référence, le préfixe confidentiel reste testé. Aucune contrainte modifiée. Log : https://github.com/Bandsman942/dtsc-platform/actions/runs/47940154672/job/147051377028.
- Studio : export DOCX natif des titres Markdown simples et emphases gras/italique simples du brouillon enregistré, via paragraphes/runs Word. Les blocs clôturés ou non, les lignes avec code inline ou échappements restent littéraux ; pas de HTML, de relations externes ni de champs actifs. Pas de WYSIWYG, listes natives, styles imbriqués ni tables dans cette tranche. Tests d'assertion XML ajoutés, certification Office/navigateur et CI encore requises.

## Tranche 36 — socle tableur privé et export XLSX (candidat)
> Statut historique — note incluse dans la release Production v1.27.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.27.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- CI ecd08dd : Quality, Migration et Delivery Governance PASS, 15/16 workflows réussis. Browser UX-06 reste en échec sur neuf tests (huit largeurs et navigation). https://github.com/Bandsman942/dtsc-platform/actions/runs/47941755632.
- Contrat workbook version 1 intégré à l'artefact versionné existant : 1–8 feuilles, 100 lignes et 26 colonnes maximum par feuille, 2 000 cellules maximum, texte/nombre/formule explicites, conservation des autres blocs. XLSX natif multifeuille, cellules texte inertes, références locales antérieures seulement, arithmétique simple et SUM/AVERAGE/MIN/MAX/IF bornés. Recalcul Office à l'ouverture, aucun résultat calculé côté DTSC ni garantie de précision financière Excel ; pas de lien externe, formule volatile ou cycle. Tests du contrat et de l'XML ajoutés. Aucun nouvel endpoint, aucun changement UI ni migration. Ce socle n'est pas encore raccordé au Studio : import, grille, édition, calcul interactif, chart, export via l'interface et certification Office restent à faire. CI nouvelle à certifier.

## Tranche 37 — exports Office et garde Action Engine

- DOCX : listes simples `- ` exportées en numérotation native Word (puces), relations internes uniquement, préservation littérale des blocs de code. PPTX : lignes de corps préfixées `- ` deviennent des puces natives, titres inchangés. Correction round-trip du workbook autonome. Assertions XML ajoutées ; aucune UI, pas de certification Office.
- Action Engine candidat : revérifier membre actif/utilisateur/organisation cliente active dans la transaction de création, en plus des autorisations module/IA existantes. Tests de révocation ajoutés, pas de garantie atomique des ACL globales ni enregistrement de l'adaptateur. Toujours sans route mutante ni confirmation UI activée. Pas de migration, pas de nouvelle capacité publique. CI à certifier.

## Tranche 38–39 — inventaire Console et consolidation des exports

- Console AI : projection des huit profils spécialisés dans le dataset de configuration déjà protégé, dérivée du registre canonique et des définitions profils. Distingue lecteurs enregistrés et codes non disponibles dans le registre, secteurs/admin, limites, coût inconnu et autorisation tenant obligatoire. Aucune télémétrie inventée, aucun accès client nouveau ; affichage Console à raccorder. QA de projection ajoutée.
- Bornes strictes des expressions et nombres workbook, ordre OOXML des propriétés de numérotation Word corrigé ; cas de test supplémentaires. Pas de changement UI/migration. Nouvelle CI et certification Office à exécuter.

## Candidat 1.27.0 — classeur, profils IA et accessibilité ERP
> Statut historique — note incluse dans la release Production v1.27.0 : https://github.com/Bandsman942/dtsc-platform/releases/tag/v1.27.0 ; preuve de présence de la note, pas de disponibilité individuelle des fonctionnalités.

- Le Studio permet de créer et modifier un classeur privé, puis d’exporter une version enregistrée en XLSX.
- La Console IA affiche les profils métier et les outils de lecture recensés dans le registre.
- Le hub ERP améliore les contrastes, le ciblage tactile et le nom accessible du bouton de thème. Les toasts laissent utiliser la navigation pendant leur affichage.

- À 320 px, le bouton d’actions flottantes se place au-dessus de la navigation privée pour dégager l’accès à Compte & assistance.

- Finance. Un brouillon de budget peut être créé lorsque la méthode de prévision facultative est laissée vide.

## 2026-12-10 — v1.28.0 candidate, mode Agent mobile (#1258)

- Dialogue canonique plein écran mobile, configuration défilable et composition persistante ; libellés métier traduits des outils, reprise et confirmations préservées. Candidat, non livré ; validation propriétaire et certification complète restant requises.
