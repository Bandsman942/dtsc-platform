## SIH 3.0 — #1494, lot 2 DPI

Les routes existantes `/api/enterprise/{organizationId}/healthcare/medical-records` sont privées no-store : GET `q/status/page/patientQuery/patientLegacyId`, liste de 15 et sélecteur éligible borné à 30, une projection administrative sans champs cliniques. GET détail, `view=timeline&kind=all|source&cursor=...` fournit au plus 15 résultats de sources autorisées, curseur trié date/source/id, sans dupliquer les objets. Le POST crée un dossier unique ; les PATCH et mutations d’éléments exigent `expectedUpdatedAt` exact. Verrou tenant-scoped, version monotone, refus 403/404/409 et codes sûrs localisés ; pas d’écriture sur dossier archivé. Les champs médicaux restent gérés par le client Prisma chiffré. L’étape timeline ne retourne ni clé de stockage, ni résultat non validé, ni note de direction à un autre lecteur ; les droits sources ne sont jamais déduits du seul module DPI. [Contrat et limites](DTSC_SIH_3_ANICNS.md).

## SIH 3.0 — #1492, lot 1B

`HealthBed` référence le département ERP par FK composite ; `HealthBedAssignment` référence le séjour et le lit du même tenant. Unicité des affectations ouvertes par lit et par séjour, clé de requête scoped au séjour, CAS et verrou patient puis lits ordonnés ; changement d’état d’un lit sous verrou ; fermeture du séjour et libération dans la même transaction. Routes Patients existantes : GET/POST `sihOperation=ward`, GET `sihOperation=identity`, détail admission PATCH `assignBed` et GET `placementAdmissionId`. Lecture privée sans cache ; permissions Patients read/submit/write/manage conservées. Les départements inactifs ne reçoivent pas de nouvelles affectations. Pas de fusion d’identité ni INS national. [Matrice, limites et recette](DTSC_SIH_3_ANICNS.md).

## SIH 3.0 — #1489, tranche initiale

Admission locale dans HealthAdmission, FK composite vers HealthPatient, index partiel d’unicité du séjour ouvert, idempotence ciblée, CAS de clôture, audit dans la transaction. Le handler réutilise la route patient et les droits Patients (aucune route supplémentaire), sans INS national. Le contrat pharmacien partage VALIDATED entre stock et adaptateur financier. Voir [contrats, rétention, limites et matrice des preuves](DTSC_SIH_3_ANICNS.md).

> **Exercice suivant · #1524** : `/api/enterprise/{organizationId}/fiscal-years/next` annonce la fin du calendrier comptable et ouvre l’exercice suivant en une confirmation. [Règles](ERP_FINANCE_ARCHITECTURE.md#exercice-suivant-1524)

> **Documents sensibles · #1514** : un document d’entreprise classé santé, paie, finance ou juridique est refusé avant stockage et avant tout envoi pour préparation. [Règles](STANDARD_AI_DATA_CLASSIFICATION.md)

> **Secours en dernier · #1503** : `listAvailableAiModels()` rend les modèles de secours en dernier. L’assistant du site public appelle deux modèles habituels, puis un modèle de secours. [Règles](STANDARD_AI_PROVIDER_MODEL_CATALOG.md)

> **OpenAI en secours · #1499** : `AiProviderDefinition.backup` passe après tout score, `currentOpenAiModelId()` remplace un modèle arrêté, `openProviderStream()` lève une erreur avant le premier mot. [Règles](STANDARD_AI_PROVIDER_MODEL_CATALOG.md#openai-en-secours-1499).

> **Modèle IA refusé · #1496** : `canTryAnotherModel()` décide du relais dans `lib/ai/orchestrator.ts`, jamais après un contenu refusé. Motif dans `AiProviderAttempt.upstreamReason`. [Règles](STANDARD_AI_OPENROUTER_INTEGRATION.md#refus-dun-modèle-1496).

> **Retail #1112 — registres commerciaux** : les trois listes annulent les GET remplacés via AbortController, actualisent les filtres courants après mutation, et sont remontées par utilisateur et entreprise. Tri de pagination déterministe par `id`. #1466 : état d'erreur de lecture propre à chaque registre, réessai conservant les filtres, absence de total antérieur et export désactivé jusqu'à nouvelle lecture réussie. `collectRetailRegisterPages` refuse les incohérences détectables (pagination, doublons, total changé, limite 5 000) avant génération de l’export professionnel ; il ne constitue pas un snapshot transactionnel. Permissions existantes inchangées. Voir `docs/RETAIL_REGISTER_CONVERGENCE_1112.md`.

> **#1413 — contrat d’accessibilité ModuleSection.** Pour un titre texte non vide, le même `aria-label` traduit est rendu dans les trois variantes de section ; la relation `aria-labelledby` est conservée pour les titres ReactNode riches. Le titre visible et ses identifiants restent inchangés. Cela élimine la dépendance au lien d’identifiant lors du remplacement du titre fermé (span) par celui ouvert (h2), observé dans le run #662 `52339475122` : dialogue visible sans cible de `aria-labelledby`. Aucun changement des contrôles focus, des permissions ni du routage. Rejouer la recette réelle avant clôture.

> **Lignes créées avec leur parent · #1423** — quand la relation porte l’entreprise (`fields: [organizationId, parentId]`), la ligne ne reçoit pas `organizationId` : Prisma refuse toute l’écriture (`Unknown argument`), et le compilateur ne le voit pas à travers un `map` ou une variable. Écrire `satisfies Prisma.<Ligne>UncheckedCreateWithout<Parent>Input` sur chaque ligne. `scripts/qa-nested-tenant-writes-1423.mjs` lit le schéma et refuse le défaut dans `app` et `lib`.

> **Harnais IA · #1474** — `AiAgentRunDock` en mode `inline` affiche une carte de saisie compacte (`data-agent-composer`, hauteur ajustée par `useLayoutEffect` jusqu’à 160 px), les suggestions (`data-agent-suggestions`) seulement si l’objectif est vide, le rappel de sécurité en `<details data-agent-safety>`, et ne rend la zone de suivi que si `inlineBody` (exécution, réponse, validation, message ou contexte entreprise). `components/chat/assistant-rich-document.tsx` porte `AssistantRichDocument` (Tiptap `StarterKit` sans souligné, nœud `preservedBlock` atomique en lecture seule) ; `lib/ai/assistant-rich-markdown.ts` fournit `markdownToRichDocument`, `richDocumentToMarkdown`, `roundTripsExactly` et `preservedLabel`. Le Studio passe de `visualMode` à `editorMode` (`rich` par défaut, `source`, `blocks`). `scripts/qa-ai-harness-followup-1474.mjs` vérifie le contrat `AI_HARNESS.followup` et les allers-retours Markdown. Aucune API, aucun droit, aucun schéma modifié.

> **L’agent continue page fermée · #1554** — `createAgentLoopStream` (`lib/ai/agent/runtime.ts`) ne relie plus la connexion à l’annulation : `req.signal` et `cancel()` notent seulement que la page est fermée. `keepAgentRunAlive` (`lib/ai/agent/background.ts`) confie la boucle à `after()` de `next/server`, qui garde la fonction en vie dans la limite `maxDurationMs` du run (280 000 ms au plus, `maxDuration = 300` des routes). À la fin, si la page était fermée, `notifyAgentRunEnded` envoie un avis `AI_AGENT` (clé d’idempotence `ai-agent-run:<run>:<état>`). `GET /api/ai/agent/runs/active?variant=chatbot|enterprise&view=work` (`lib/ai/agent/work-list.ts`, sans nouvelle route) liste les exécutions des dernières 24 heures de la personne (8 au plus, sans contenu de demande). `agentRunShownState` affiche arrêtée (`FAILED`, `SERVER_INTERRUPTED`) une exécution `RUNNING` sans progrès depuis 6 minutes, dans cette liste et dans `GET /api/ai/agent/runs/[id]`, sans écriture. Au-delà de 5 minutes ou pour reprendre après une coupure du serveur, il faudrait un travail de fond activé par une variable ou un service d’exécution durable : hors périmètre.

> **Plafonds du mode Agent · #1541** — `SERVER_LIMITS` (`lib/ai/agent/policy.ts`) : `ENTERPRISE` 40 étapes, 40 outils, 200 000 jetons, 10 USD, 280 000 ms ; `BUSINESS` 20 étapes, 10 outils, 96 000 jetons, 1 USD, 170 000 ms ; `STARTER` inchangé. `resolveAiAgentBudget` applique toujours le minimum entre ces valeurs, les plafonds de la plateforme et la demande du client. Les routes d’agent, de reprise et de réponse déclarent `maxDuration = 300`. Aucune API ni schéma modifié.

> **Ce que l’agent produit · lot 9 4/5 (#1526)** — table `AiAgentRunOutput` (`runId`, `userId`, `kind` `DOCUMENT` ou `ACTION_DRAFT`, `title`, `format`, `content`, `toolCode`, `argumentsJson`, `messageId` ou `enterpriseMessageId`), supprimée en cascade avec `AiAgentRun`. Les outils de contrôle `AGENT_DOCUMENT_CREATE` et `AGENT_ACTION_DRAFT_PREPARE` (`lib/ai/agent/run-outputs.ts`) ne passent pas par le Tool Gateway ; un brouillon se valide seulement au Studio par `executePreparedEnterpriseActionAtomically`, comme une action préparée à la main. `POST /api/chat/agent` et `POST /api/enterprise/ai/agent` acceptent `attachmentIds` (`att_` + 32 caractères hexadécimaux, quatre au plus) ; `409 ATTACHMENTS_UNAVAILABLE` si un fichier n’est pas prêt ou pas à la personne ; il en va de même avec un profil spécialiste. `GET /api/ai/agent/runs/[id]` ajoute `outputs` (`id`, `kind`, `title`, `format`, `content`, `toolCode`, `arguments`, `messageId`). Migration `20270101170000_agent_run_outputs`. Aucune variable d’environnement.

> **Écrire pendant le travail · lot 9 3/5 (#1522)** — table `AiAgentRunNote` (`runId`, `userId`, `content`, `status` `PENDING` ou `READ`, `stepIndex`, `readAt`), supprimée en cascade avec `AiAgentRun`. `POST /api/ai/agent/runs/[id]/notes` — accès : session, même origine, membre actif de l’organisation en contexte entreprise ; corps `{ content: string }` (1 à 2 000 caractères utiles) ; `201 { note }`, `400 INVALID_NOTE`, `409 AGENT_NOTE_RUN_UNAVAILABLE` (exécution terminée, arrêtée, d’une autre personne ou en attente d’une réponse), `409 AGENT_NOTE_LIMIT` (cinq en attente), `429` au-delà de 60 par heure. `PATCH` `{ content }` et `DELETE` sur `/notes/[noteId]` : `409 AGENT_NOTE_ALREADY_READ` une fois lu. La boucle lit les messages avant chaque tour du modèle (`UPDATE … RETURNING`). La file de la discussion reste dans la page. Migration `20270101160000_agent_run_notes`. Aucune variable d’environnement.

> **Plan et questions des modes agentiques · lot 9 2/5 (#1519)** — `lib/ai/agent/plan-questions.ts` définit `AGENT_PLAN_UPDATE` et `AGENT_ASK_USER`, outils de contrôle de la boucle (pas de Tool Gateway, aucune donnée métier, proposés seulement à côté d’outils métier). Le plan est gardé dans `AiAgentRun.planJson` ; une question dans `pendingQuestionJson` (question, choix, appel du modèle, réponse) avec `questionExpiresAt` (24 h), et l’exécution passe en `WAITING_INPUT`. `POST /api/ai/agent/runs/[id]/answer` — accès : session, même origine, membre actif de l’organisation en contexte entreprise ; corps `{ answer: string }` (1 à 2 000 caractères utiles) ; `400 INVALID_ANSWER`, `409 AGENT_QUESTION_UNAVAILABLE` (déjà répondue, expirée, arrêtée ou d’une autre personne), `429` au-delà de 30 réponses par heure ; réponse : le flux de la reprise (`X-AI-Execution: AGENT_ANSWER_V1`). `GET /api/ai/agent/runs/[id]` ajoute `plan`, `question` et `questionExpired`. Migration `20270101150000_agent_plan_questions`, trois colonnes nullables. Aucune variable d’environnement.

> **Validations des modes agentiques · lot 9 1/5 (#1516)** — l’aperçu d’une confirmation est construit par `resolveConfirmationPreview` (`lib/ai/tools/confirmation-preview.ts`) depuis `AiToolConfirmation.argumentsJson` : ordres, essayages, retouches, lots, contrôles qualité et approbateurs sont lus avec `organizationId` de la session ; le résultat (`{ fields, table?, edit }`) ne contient aucun identifiant. `GET /api/ai/tools/pending` l’expose ; `POST /api/ai/tools/confirm` répond `409 CONFIRMATION_PREVIEW_INCOMPLETE` sans aperçu complet. `POST /api/ai/tools/revise` — accès : session, même origine, membre actif de l’organisation ; corps `{ confirmationId: uuid, changes: Record<champ, string | boolean | null> }` ; seuls les champs de `editableConfirmationFields` sont acceptés (`400 EDIT_FIELD_NOT_ALLOWED`, `409 EDIT_UNCHANGED`, `400 INVALID_TOOL_ARGUMENTS`, `403` si l’outil n’est plus autorisé, `409 CONFIRMATION_INVALID_OR_EXPIRED`) ; réponse `{ confirmation }` avec le nouvel identifiant et son aperçu, valable 10 minutes. Les actions préparées au Studio restent refusées ici (`409 STUDIO_APPROVAL_REQUIRED`). Copilote : `AiAgentRun.metadataJson.copilot` (`groupId`, `instruction`) tant que l’exécution peut reprendre. Aucune variable d’environnement, aucune migration.

> **Pièces jointes des assistants IA · lot 8 4/4** — table `AssistantAttachment` (`surface`, `kind`, `messageId` ou `enterpriseMessageId` vers la première version de la question, `ON DELETE SET NULL`, `linkedAt`). Envoi par `POST /api/ai/attachments`, retrait d’un fichier non envoyé par `DELETE /api/ai/attachments/[id]`, jonction par `attachmentIds` sur `/api/chat/v2` et `/api/enterprise/ai/chat`. `extractedText` est scellé par l’extension Prisma (`HEALTH_ENCRYPTED_FIELDS`) ; le fichier va dans `SUPABASE_STORAGE_BUCKET` sous `assistant-attachments/{userId}/{id}/`. `sweepAssistantAttachments` efface d’abord le fichier puis la ligne quand la question a disparu ou que l’envoi date de plus de 24 heures. Les images passent en parties `input_image` (Responses) ou `image_url` (Chat Completions). Aucune variable d’environnement.

> **Commandes « / » des assistants IA · lot 8 3/4** — `lib/ai/assistant-commands.ts` et `components/chat/assistant-commands.tsx`. `AssistantComposer` reçoit `commands` (`{ key, group, label, description?, active?, disabled?, keepsInput?, onSelect }`) ; une commande ne soumet jamais le formulaire. Le style et la longueur passent par les routes de réglage existantes (`PATCH /api/conversations/[id]` et `PATCH /api/enterprise/ai/conversations/[id]`, `action: "configure"`) ; les notes de mémoire par `/api/chat/v2?operation=memory` et `operation=shared-memory`. Aucune API nouvelle.

> **Étapes visibles des réponses IA · lot 8 2/4** — `lib/ai/assistant-steps.ts` (`parseAssistantStep(s)`, `publicToolStep`, `enterpriseAnswerSteps`, `agentRunSteps`) et `lib/ai/agent-answer-steps.ts`. Flux `application/vnd.dtsc.assistant-v1+ndjson` : événement `step` (`{ kind, status, count? }`) avant les `delta` ; un lecteur qui ne passe pas `onStep` l’ignore. Colonne `stepsJson` (JSONB) sur `Message` et `EnterpriseAiMessage`, écrite par le serveur seulement. `GET /api/enterprise/ai/conversations` renvoie `steps`. Aucune variable d’environnement.

> **Versions des messages IA · #1479** — `lib/ai/message-versions.ts` (`setMessageVersionAside`, `selectMessageVersion`, `describeMessageVersions`, `versionMembersWhere`). Colonnes `versionOfId`, `supersededAt`, `supersededBranchOfId` sur `Message` et `EnterpriseAiMessage`. API : `POST /api/chat/v2` et `POST /api/enterprise/ai/chat` acceptent `editMessageId` ou `regenerateMessageId` (conversation existante, hors mode Agent ; `409 VERSION_UNAVAILABLE` sinon) ; `PATCH /api/conversations/[id]` et `PATCH /api/enterprise/ai/messages/[id]` acceptent `action: "select-version"` (`404` message absent, `409` conversation archivée ou version indisponible). `PATCH /api/enterprise/ai/messages/[id]` avec `action: "edit"` répond `410 MESSAGE_EDIT_CREATES_VERSION`. Toute lecture d’historique destinée au modèle filtre `supersededAt: null`. Aucune variable d’environnement.

> **Harnais IA 3/3 · #1472** — `components/chat/assistant-agent-panel.tsx` porte `AgentRunPanel`, `agentStateBadge` (table unique des états d’exécution) et `agentStepLabel`. `AiAgentRunDock` lui passe l’instantané de `/api/ai/agent/runs/[id]` ; Réessayer relance la dernière demande (`startAgent(retryContent)`), Voir le résultat appelle `onViewResult`. Le Copilote (`VoiceConversationComposer`) lit `X-AI-Agent-Run-Id` de `/api/collaborators/ai/agent`, interroge l’exécution toutes les 2,5 s jusqu’à un état final et annule par `/api/ai/agent/runs/[id]/cancel` avec l’arrêt du flux (`AbortController`) ; ces routes existaient et restent inchangées. `Dialog` accepte `presentation="panel"`. Les tokens `--dtsc-chart-1` à `--dtsc-chart-6` (`app/design-system.css`, enregistrés dans `app/globals.css`) remplacent les couleurs hexadécimales de `assistant-rich-content.tsx` (`ASSISTANT_CHART_COLORS`). `scripts/qa-ai-harness-agent-1472.mjs` vérifie le contrat `AI_HARNESS.agent` et mesure les contrastes. Aucune API, aucun droit, aucun schéma modifié.

> **Harnais IA 2/3 · #1470** — `components/chat/assistant-thread-ui.tsx` porte le fil commun : `AssistantThreadLog` (`role="log"` silencieux et région polie), `AssistantMessageAction`, `ContextChip`, `ToolCallRow`, `ApprovalCard`, `ApprovalOutcomeRow`, `PendingApprovalsLink` et `AssistantChoiceField` (sélecteur commun dans un formulaire, « aucun » envoyé vide). `components/chat/assistant-approvals.tsx` remplace `ai-tool-confirmation-dock.tsx` et `enterprise-ai-tool-confirmation-bridge.tsx` : interrogation de `/api/ai/tools/pending` toutes les 5 s (suspendue en arrière-plan et pendant une décision), exclusion des confirmations `artifact-action:` que `/api/ai/tools/confirm` renvoie déjà au Studio, contrôle du ticket et de l’envoi réels, reprise de l’agent pour l’IA entreprise. `AssistantMessage` et `AssistantComposer` (`assistant-conversation-ui.tsx`) suivent le design 3.0. `AiToolActionHistory` rend des `ToolCallRow`. Libellés dans `aiHarness`. `scripts/qa-ai-harness-thread-1470.mjs` vérifie le contrat `AI_HARNESS.thread`. Aucune API, aucun droit, aucun schéma modifié.

> **Harnais IA 1/3 · #1463** — `components/chat/assistant-shell.tsx` porte la coquille commune du Chatbot et de l’Assistant IA entreprise : `AssistantShell` (rail de 280 px, feuille plein écran sur téléphone avec Échap et retour du focus), `ConversationRail`, `ConversationRailGroup`, `ConversationRailRow`, `AssistantRailSection` (rubriques de l’assistant entreprise), `ThreadHeader` et `AssistantModeSwitch` (`ViewSwitch`, qui accepte désormais `disabled`). Les libellés sont dans `aiHarness` de `locales/fr.json` et `locales/en.json`. L’assistant entreprise écoute `MODULE_REFRESH_EVENT` pour que l’Actualiser de `ModuleHeader` recharge ses données. `AssistantEmptyState` repose sur `EmptyState`. `components/chat/chat-workspace.tsx` est supprimé. `AI_HARNESS` (`scripts/lib/design-contract.mjs`) liste les fichiers des harnais ; `scripts/qa-ai-harness-design-1463.mjs` et les compteurs `aiHarness*` de `qa-design-drift-1328` le vérifient. Aucune API, aucun droit, aucun schéma modifié.

> **Rapports et workflows · #1532** — `finance/report-rules.ts`, `report-figures.ts` et `report-record.ts` tiennent les périodes, la lecture d’un instantané et qui lit quoi ; `workflows/run-rules.ts`, `run-record.ts`, `draft-editing.ts`, `editor-choices.ts` et `stop-notice.ts`, les passages, l’éditeur et les arrêts. Voir `REPORTING_2_634.md` et `ENTERPRISE_WORKFLOW_ENGINE.md` (section 17).

> **Travail quotidien et rappels · #1513** — `core-v2/work-rules.ts` est la seule source des droits sur une tâche et une demande ; `approval-facts.ts` décrit ce que porte chaque nature de validation ; `reminders/` lit les dates de tous les modules et écrit ce qui est parti dans `EnterpriseWorkReminder`. Voir `STANDARD_WORK_COORDINATION_NOTIFICATION_MODEL.md`.

> **Actifs et maintenance · #1501** — `asset-rules.ts` est la seule source des états, des gestes permis et des motifs de sortie : liste, fiche, services et tableau de bord la lisent. L’état d’un actif suit les faits (`assetStatusFrom`) et ne se choisit pas ; `DISPOSED` (`ASSET_RETIRED`) signifie « sorti du parc ». `retireAssetTx` (`asset-lifecycle.ts`) est appelée par le module et par la cession comptable, dans sa transaction. Ce que cette sortie ferme porte le code `CLOSED_WITH_ASSET`, que l’écran dit en mots. `mayHandle` laisse le responsable nommé traiter sa maintenance ou son incident. `asset-record.ts` prépare la fiche et masque fournisseur, achat et immobilisation selon les droits. `asset-notices.ts` prévient avec les notices de Finance ; ces sujets sont `discreet`. `change-history.ts` et `record-sections.tsx` (historique, sections) servent aussi Projets. `scripts/lib/domain-doubles.mjs` porte la base simulée des tests de règles. `scripts/qa-assets-1501.mjs` et `tests/e2e/issue-1501-assets.spec.mjs` le vérifient.

> **Projets et livrables · #1440** — `project-rules.ts` est la seule source des états, des gestes permis, de l’avancement et de ce qui empêche de terminer : liste, fiche, service et tableau de bord la lisent. `ITEM_REMOVED` (`CANCELLED`) sort un jalon ou un livrable du calcul sans le supprimer. `project-editing.ts` écrit les modifications avec l’ancienne et la nouvelle valeur dans l’événement ; `project-record.ts` prépare la fiche et masque titre de document et validateur selon les droits ; `project-money.ts` lit les factures par devise et renvoie `null` à qui ne peut pas les lire toutes. `project-notices.ts` prévient le responsable, le chef de projet et l’auteur avec les notices de Finance (`tellAssignment`, `tellDecision`). `hr-register.tsx` sert maintenant aussi Projets et Livrables. Le sélecteur de validateur accepte `independentOnly` pour ne pas proposer la personne qui demande. Onze adresses d’un projet passent par `dispatchRoutes`. `scripts/qa-projects-1440.mjs` et `tests/e2e/issue-1440-projects.spec.mjs` le vérifient.

> **Congés, temps et paie · #1431** — `leaveCanBeCancelled` (`leave.ts`) est la seule règle d’annulation d’un congé : la liste, Mon espace RH, Validations et le service la lisent. `createEnterpriseTimesheet` réécrit la feuille refusée ou reprise de la même période au lieu d’en créer une autre (contrainte unique) ; l’ancienne version part dans l’événement. `alreadyPaidDuring` et `leftToPay` (`payroll.ts`) décident qui peut encore être payé et quand la période se clôture. `requiresApprovalStepUp(type, action)` (`lib/auth/critical-actions.ts`) dit quelles décisions prises depuis Validations demandent l’identité : toute nouvelle décision critique s’y ajoute. `decision-notices.ts` prévient la personne concernée dans Mon espace RH et l’auteur dans le module ; les sujets marqués `discreet` dans `finance-notices.ts` n’écrivent jamais le motif. Les messages FR/EN d’un code d’erreur RH vont dans `error-messages.ts`. Les registres RH partagent `hr-register.tsx` (liste, filtres, compteurs, pages, adresse). `scripts/qa-hr-time-payroll-1431.mjs` et `tests/e2e/issue-1431-time-payroll.spec.mjs` le vérifient.

> **Ressources humaines · #1416** — `lib/enterprise/hr-payroll/employment-life.ts` porte les règles partagées : `contractInForce(période)` et `paidDuring(début)` pour toute lecture de paie, `contractEnding()` pour la liste et `employmentContractDeadline` pour le badge, `employmentRelationFor` pour ce qu’une approbation écrit sur la personne. `POST /employment-contracts/{id}` termine un contrat (`endEnterpriseEmploymentContract`) : le dernier jour est comparé au jour de l’entreprise (`enterpriseBusinessToday`), une date à venir n’écrit que `endDate`, et `departure` enregistre le départ dans la même transaction. `POST /employees/{id}` accepte `DEPART` (sans contrat) et `REINSTATE`. Les deux demandent `manage`. Les listes acceptent `id`, `scope` et rendent `statusTotals`. `refusal`, `endReason`, `approverUserId`, le salaire et les conditions suivent la même règle de confidentialité. `finance-notices.ts` annonce aussi les contrats de travail : ne pas ajouter d’avis dans une route de décision. L’écran : `scripts/lib/hr-screens.mjs` liste ses fichiers. `scripts/qa-hr-design-1416.mjs` et `tests/e2e/issue-1416-human-resources.spec.mjs` gardent ces règles.

> **Espace actif de la session · #1401** — `AuthSession` garde `activeContext`, `activeOrganizationId`, `contextRevision` et `mfaVerifiedAt`. Le cookie n’en est qu’une copie : `resolveAuthSession` (`lib/auth/session-registry.ts`) suit le registre dès que son rang dépasse celui du cookie, avec le nom et le rôle actuels du membre. Seul un choix explicite passe `workspaceChosen: true` à `setSessionCookie` et prend le rang suivant, dans la même écriture ; tout autre appel renouvelle et ne ramène jamais un ancien espace. Côté navigateur, `switchWorkspace` (`lib/client/workspace-switch.ts`) est la seule façon de changer d’espace : elle prévient les autres onglets, et `WorkspaceMovedDialog` leur demande où continuer. `Dialog` accepte `dismissible={false}` quand continuer sans choisir n’est pas sûr. `scripts/qa-session-workspace-1401.mjs` et `tests/e2e/issue-1401-workspace-switch.spec.mjs` portent les contrôles. [Registre](AUTH_SESSION_REGISTRY_RUNBOOK.md#espace-actif-et-preuve-mfa-1401) · [Onglets](SESSION_AND_BACKGROUND_NOTIFICATIONS.md#multi-onglets)

> **Comptabilité & conformité, accès aux finances · #1392** — `EnterpriseFinanceMemberScope` (`GLOBAL` ou `SITES`, une ligne par membre) garde le choix du propriétaire. `retailFinanceReadSiteScope` le lit : `null` voit tout, une liste voit ces boutiques, sauf `VIEW_STOCK`, que ce choix n’ouvre pas. `lib/enterprise/accounting/treasury-access.ts` applique la règle à toute route qui touche `EnterpriseFinancialAccount` ou ce qui en dépend : une nouvelle route doit y passer. `lib/enterprise/finance-company-scope.ts` ferme les modules qui montrent toute l’entreprise (`COMPANY_WIDE_FINANCE_MODULES`) ; `authorizeFinanceRequest` et les pages l’appliquent. `GET|PUT /administration/finance-access` est réservé aux rôles `OWNER`, `ADMIN_ENTREPRISE`, `ADMIN_ENTERPRISE`, avec `version` contre l’écrasement et un audit `HIGH`. `finance-notices.ts` annonce une décision à prendre et un refus dans la transaction qui les écrit, avec un identifiant tiré de la validation : jamais deux fois. `posting-event-labels.ts` nomme chaque opération, par un type exhaustif. Côté écran, `finance-register.tsx` porte listes, fiches, formulaires et décisions ; `finance-compliance-errors.ts` porte les refus.

> **Trésorerie, Caisse, Banque, Rapprochements et annulation des factures · #1389** — `lib/enterprise/accounting/reconciliation-access.ts` porte la visibilité des rapprochements : `visibleReconciliations` (portée `CLOSE_CASH` de `retailFinanceReadSiteScope`, préparateur, approbateur, décision confiée), `assertReconciliationVisible` (404 `RECONCILIATION_SESSION_NOT_FOUND`) et `assertReconciliationAccount`. Toute nouvelle route sur `EnterpriseReconciliationSession` doit l’appliquer. `submitCashSessionCloseForAssignedValidation` accepte `REJECTED` : même caissier, écart précédent `RESOLVED_COUNT_ERROR`, refus `CASH_RECOUNT_STORE_CLOSE_PENDING` tant qu’une clôture de magasin soumise tient la session. `assertSalesInvoiceCancellable` garde la route `CANCEL` ; les adaptateurs internes appellent `transitionSalesInvoice` sans passer par elle. `treasury-movement-types.ts` : familles du filtre de l’historique. `bank-statement-csv.ts` : lecture des relevés CSV. Les quatre écrans partagent `components/enterprise/professional/finance-register.tsx` (liste, fiche, formulaire, décision, lien). `useOperationalFinanceCollection` ne rend jamais les lignes d’une autre liste. `scripts/qa-finance-treasury-design-1389.mjs` exécute ces règles. [Trésorerie](ERP_PROFESSIONAL_TREASURY.md) · [Caisse](ERP_PROFESSIONAL_CASH.md) · [Banque](ERP_PROFESSIONAL_BANK.md) · [Rapprochements](ERP_PROFESSIONAL_RECONCILIATION.md)

> **Vue d’ensemble, Budgets et dépenses, modification des factures · #1384** — `lib/enterprise/accounting/invoice-edit.ts` porte les règles de modification : `INVOICE_EDITABLE_STATUSES` (`DRAFT`, `REJECTED`), l’auteur seul, et `salesInvoicesManagedElsewhere`, la liste des modules qui écrivent eux-mêmes des factures. Un nouveau module qui crée des `EnterpriseSalesInvoice` doit y être ajouté. `updateSalesInvoice` et `updateSupplierInvoice` partagent la préparation de la création (`prepare…InvoiceTx`), remplacent les lignes, remettent en `DRAFT` et publient `SALES_INVOICE_UPDATED` ou `SUPPLIER_INVOICE_UPDATED`. `PATCH` est sur les routes de liste ; `GET ?recordId=…&edit=true` rend les noms de tout ce que la facture référence. Refus : `INVOICE_EDIT_AUTHOR_ONLY` 403, `INVOICE_NOT_EDITABLE` 409, `INVOICE_MANAGED_BY_SOURCE` 409, conflit de révision 409. `overview-summary-service.ts` : `financeOverviewScopes` applique les portées de boutique des listes ; `readScopedFinanceOverviewSummary` ne passe jamais par le cache partagé ; `financeOverviewForPerson` rend `null` pour un module fermé. `lib/enterprise/finance/record-context.ts` sert les droits et les faits des budgets et des dépenses ; vues `scope=TO_DECIDE`, et pour les dépenses `TO_POST` et `UNBUDGETED`. `scripts/qa-finance-steering-design-1384.mjs` exécute ces règles. [Vue d’ensemble](ERP_PROFESSIONAL_FINANCE_OVERVIEW.md) · [Budgets et dépenses](ENTERPRISE_FINANCE_AND_REPORTING.md) · [Factures clients](ERP_PROFESSIONAL_RECEIVABLES.md) · [Factures fournisseurs](ERP_PROFESSIONAL_PAYABLES.md)

> **Factures et paiements au nouveau design · #1377** — `lib/enterprise/accounting/finance-list-context.ts` sert les sept listes (`sales-invoices`, `supplier-invoices`, `receivables`, `payables`, `sales-credit-notes`, `supplier-credit-notes`, `payments`) : noms des tiers, recherche par nom (1 000 tiers au plus), validateur attendu, motif du dernier refus, compteurs. Les routes comptent avec `searched`, tous les filtres sauf la vue, et renvoient `statusTotals`. Vues : `scope=TO_DECIDE`, `LATE`, `UNALLOCATED` ; une vue inconnue répond 400 `FINANCE_VIEW_INVALID`. Les soldes gardent `overdue` et `ageBucket`, au jour UTC. `http.ts` : lectures à 1 200 par heure (`FINANCE_READS_PER_HOUR`), écritures inchangées. `GET finance/operational-summary` est supprimée : elle comptait tous les magasins ; le service reste pour le tableau de bord. `updateEnterprisePurchase` accepte `EDITABLE_PURCHASE_STATUSES` (`DRAFT`, `REJECTED`) et remet toujours en `DRAFT`. `scripts/qa-finance-operations-design-1377.mjs` exécute ces règles. [Factures clients](ERP_PROFESSIONAL_RECEIVABLES.md) · [Factures fournisseurs](ERP_PROFESSIONAL_PAYABLES.md) · [Paiements](ERP_PROFESSIONAL_PAYMENTS.md) · [Achats](ERP_PROFESSIONAL_PROCUREMENT.md)

> **Achats au nouveau design · #1373** — `purchases` et `suppliers` comptent avec `searched`, tous les filtres sauf la vue, et renvoient `statusTotals`. Vues du serveur : `scope=TO_DECIDE` (validations en attente de la personne), `TO_RECEIVE` et `LATE` (jour prévu passé, au jour de l’entreprise). Autres filtres de lecture : `id`, `receipt`. `canCreateInvoice` suit le droit de Finance. `suppliers/[id]` et le nombre d’achats appliquent `enterprisePurchaseVisibilityWhere`. Côté écran, `keepChoice` garde dans sa liste un choix enregistré que la personne ne peut pas lire, et `readEveryPage` lit toutes les pages d’une liste de choix. `useEnterpriseV2Collection` écoute l’actualisation de l’en-tête. `useAddressedRecord` accepte `recordId` et `entityType`, le format de `buildEnterpriseObjectDeepLink`. `FinanceReferenceSelect` accepte `initialId`. `scripts/qa-procurement-design-1373.mjs` exécute ces règles. [Achats](ERP_PROFESSIONAL_PROCUREMENT.md)

> **Clients, Opportunités, Contrats et Catalogue au nouveau design · #1370** — Les listes `business-parties`, `catalog`, `leads`, `opportunities` et `contracts` comptent avec `searched`, tous les filtres sauf celui de la vue, et renvoient `viewTotals`, `statusTotals` ou `stageTotals` (nombre et valeur par étape et par devise). Filtres de lecture : `id`, `scope=OPEN`, `scope=TO_RENEW`. `register-parts.tsx` porte les pièces communes, dont `useAddressedRecord` pour une fiche nommée dans l’adresse. `lib/enterprise/crm-sales/quote-estimate.ts` suit au centime le calcul de `quotes.ts` : modifier l’un oblige à modifier l’autre. `lib/enterprise/inventory/decision-rights.ts` dit ligne par ligne si la personne peut décider ; les routes de décision vérifient de nouveau. `scripts/qa-commercial-design-1370.mjs` exécute ces règles. [CRM](ERP_PROFESSIONAL_CRM.md) · [Contrats](ERP_PROFESSIONAL_CONTRACTS.md) · [Règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#vues-filtres-et-sélection).

> **Ventes au nouveau design · #1368** — `enterprise-sales-operations-workspace.tsx` lit la vue dans l’adresse (`tab`) et limite recherche et filtres à la vue ouverte (`paramsFor`). Les actions suivent le statut et `canWrite`. `lib/enterprise/crm-sales/deadlines.ts` décide d’une validité dépassée et d’un retard, sans changer le statut. `sales-amounts-dialog.tsx` range les montants du serveur par statut et par devise, sans rien additionner. Stock : `inventory-operation-export.ts` porte les colonnes des inventaires et des ajustements ; `/inventory` renvoie `canWrite`, vrai pour un responsable sur ses propres magasins. `scripts/qa-sales-design-1368.mjs` exécute ces fonctions. [Module](ERP_PROFESSIONAL_SALES.md), [règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#vues-filtres-et-sélection).

> **Stock et onglets de l’ERP au nouveau design · #1366** — `enterprise-inventory-operations-workspace.tsx` lit la vue dans l’adresse (`tab`, `lotId`, `custodyId`, `transfer`, `count`, `adjustment`) et limite recherche et filtres à la vue ouverte (`paramsFor`). `inventory-stock-governance.tsx` porte la vue Lots et place son action dans l’en-tête par `mainActionSlot`. `ListTools` (`components/workspace/list-tools.tsx`) et l’option `folded` de `ErpDesign2RegisterTools` tiennent filtres, exports et menu sur une ligne. `useProfessionalCollection` écoute `MODULE_REFRESH_EVENT`. `lib/enterprise/inventory/movement-labels.ts` nomme chaque mouvement écrit dans le journal de stock. `scripts/qa-stock-design-1366.mjs` porte les contrôles. [Module](ERP_PROFESSIONAL_INVENTORY.md), [règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#vues-filtres-et-sélection).

> **Identité de DTSC · #1365** — `getDtscIdentity()` donne le nom, les contacts et les mentions légales de DTSC, modifiés dans la Console et rangés dans `DtscPublicIdentity`. Aucune page ne les recopie. Un texte déjà rédigé passe par `withIdentity()`, une donnée structurée par `jsonLd()`. [Règles](STANDARD_DTSC_PLATFORM_SETTINGS.md#identité-de-dtsc-1365).

> **Accord des comptes existants · #1411** — `components/auth/legal-update-notice.tsx`, monté par `AppShell`, interroge `/api/account/legal-consent` après l’affichage, une fois par ouverture : aucune requête de plus au rendu. `lib/account-legal-update.ts` écrit toutes les preuves, inscription comprise. `lib/legal/changes.ts` résume chaque version. [Règles](LEGAL_TEXTS.md#comptes-existants-1411).

> **Offres en deux langues · #1339** — `nameEn` et `descriptionEn` sur `BillingPlan` et `BillingPlanVersion`, lus par `offerText()` (`lib/billing/offer-text.ts`) sur toutes les surfaces. [Règles](SAAS_PLANS_AND_ENTITLEMENTS.md#deux-langues-1339).

> **Diffusions par e-mail · #1428** — la file perd les adresses dès l’envoi et le message avec le dernier destinataire (`lib/mail/sent-content.ts`). `lib/mail/broadcast-summary.ts` donne le bilan et relance ce qui n’est pas parti. [Règles](SCALABILITY_SCALE4D_ADMIN_BROADCAST_EMAIL.md#contenu-après-lenvoi-1428).

> **Conservation des notifications · #1414** — `lib/notification-retention.ts` porte la seule règle de durée : les écrans et compteurs appliquent `keptNotifications()`, le passage nocturne efface le reste. Éteint en Production tant que `NOTIFICATION_RETENTION_CRON_ENABLED` n’est pas `true`. [Règles](NOTIFICATIONS_ACTION_CENTER_2.md#conservation-et-effacement-1414).

> **Conservation de l’IA d’entreprise · #1361** — `lib/enterprise-ai/retention.ts` efface chaque nuit les conversations au-delà de la durée choisie par l’entreprise, et celles supprimées par leur auteur sous 30 jours. Éteint en Production tant que `ENTERPRISE_AI_RETENTION_CRON_ENABLED` n’est pas `true`. [Règles](enterprise-ai-assistant.md#conservation-et-effacement-1361).

> **Inscription et accord · #1356** — `accountConsentStatement()` (`lib/account-consent.ts`) écrit la phrase acceptée ; `components/auth/legal-consent-field.tsx` l’affiche et `AccountConsentRecord` la garde. `lib/public-i18n/account.ts` contient les textes des pages de compte. Une API de compte répond avec un `reason` ; `accountError(locale, reason)` donne le message : tout nouveau motif s’y ajoute dans les deux langues. [Règles](LEGAL_TEXTS.md#accord-donné-à-linscription-1356).

> **Textes légaux · #1354, #1355, #1357** — `lib/legal` contient les articles et les lois citées ; `components/public/legal-page.tsx` les affiche. La version enregistrée à l’inscription est celle des pages. `scripts/qa-legal-texts-1355.mjs` compare les deux langues, la liste des cookies et les durées avec le code. [Règles](LEGAL_TEXTS.md).

> **Tableau de bord au nouveau design · #1363** — `components/dashboard/adaptive-dashboard.tsx` compose les sections, `dashboard-indicators.tsx` porte les cartes et leurs filtres, `dashboard-layout-dialog.tsx` la personnalisation. `dashboardMetricAttention` (`lib/dashboard/registry.ts`) désigne les mesures à colorer dès qu’elles dépassent zéro. `LinkRow` (`components/workspace/link-row.tsx`) sert à toute ligne qui mène quelque part. `MODULE_REFRESH_EVENT` prévient les vues qui lisent leurs propres données. `scripts/qa-dashboard-design-1363.mjs` porte les contrôles. [Module](ADAPTIVE_DASHBOARD_DESIGN_2.md), [règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#vues-filtres-et-sélection).

> **Notifications au nouveau design · #1359** — `components/workspace/view-switch.tsx` porte `ViewSwitch`, `FilterRail` et `FilterChip`, à reprendre dans les modules suivants. `lib/notification-filters.ts` regroupe les filtres et écrit seul l’adresse d’une liste (`notificationHref`). `lib/notification-labels.ts` donne le libellé d’un type, jamais son code : tout nouveau type s’ajoute à `notificationCenter.types` dans les deux langues, sinon `scripts/qa-notifications-design-1359.mjs` échoue. [Module](NOTIFICATIONS_ACTION_CENTER_2.md), [règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#vues-filtres-et-sélection).

> **Accent d’entreprise · #1351** — `Organization.brandingJson.primaryColor` garde la couleur choisie, ou `null` pour l’accent DTSC. `lib/company-accent.ts` la valide et calcule une nuance par thème ; `AppShell` l’applique sur la racine. La route `administration` conserve le logo et la couleur quand la requête ne les contient pas. `scripts/qa-company-accent-1351.mjs` et `tests/e2e/issue-1351-company-accent.spec.mjs` portent les contrôles. [Règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#accent-dune-entreprise).

> **Adresses anglaises du site · #1349** — `middleware.ts` réécrit `/en/x` vers `/x` et transmet la langue par en-tête, avant tout contrôle de session et sans toucher aux adresses privées. Règles dans `lib/public-urls.ts`, référencement dans `lib/public-page-metadata.ts`. `scripts/qa-public-english-urls-1349.mjs` exécute le middleware sur sept hôtes. [Règles](PUBLIC_CONTENT_LANGUAGES.md).

> **Navigation et retour · #1347** — `AppShell` et `SupportProductShell` rendent le retour dans leur en-tête ; `hideContextualBack` marque un écran racine ou une surface qui possède sa navigation. `app/mobile-stability.css` définit `--dtsc-app-header-height` et les zones de sécurité. `SignOutButton` est la seule déconnexion de l’application. `scripts/qa-mobile-header-1347.mjs` et `tests/e2e/support/header-back.mjs` portent les contrôles. [D2-09](DTSC_FRONTEND_DESIGN_SYSTEM.md) · [Barres mobiles](RESPONSIVE_UI_CONTRACT.md).

> **Langues du site public · #1338, #1343** — Les textes des pages publiques vivent dans `lib/public-i18n`, avec la même structure en français et en anglais. `<main lang>` déclare la langue du contenu. `scripts/qa-public-english-content-1338.mjs` refuse un texte manquant ou français dans la version anglaise. [Règles](PUBLIC_CONTENT_LANGUAGES.md).

> **Composants partagés · #1340** — Dans `app/globals.css`, un champ natif redéfinit `--dtsc-border` avec `--dtsc-control-border` : son bord reste visible quelle que soit sa classe. `Button` porte seul l’action principale. `scripts/qa-shared-components-1340.mjs` contrôle le bord des champs, les boutons peints à la main et les styles de texte des composants partagés. [Règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#boutons-et-champs).

> **Socle du design · #1336** — Les couleurs DTSC ont une valeur unique dans `app/design-system.css`. `app/globals.css` en fait des classes et y relie les noms des composants de base. `lib/utils.ts` déclare les styles de texte, rayons et ombres DTSC à `cn` : un nouveau nom s’y ajoute. `scripts/qa-design-foundation-1336.mjs` calcule les contrastes et refuse un doublon ou une autre couleur de focus. [Référence](DTSC_FRONTEND_DESIGN_SYSTEM.md).

> **Menus d’actions · #1331** — `ActionMenu` est le seul menu d’actions. Un élément porte `onSelect` ou `href`, `trigger` remplace l’icône « … » et `disabled` bloque le bouton pendant une action. `lib/menu-keyboard.ts` gère le clavier de tous les menus. `scripts/qa-action-menus-1331.mjs` refuse un `<details>` flottant.

> **Design system · #1328** — Les largeurs par défaut de `app/mobile-stability.css` sont dans `@layer base` : hors couche, elles annulaient les classes `min-w-*` et `max-w-*`. `scripts/qa-design-drift-1328.mjs` contrôle les couches, les couleurs documentées et les seuils de `config/design-drift-baseline.json`, qui ne montent jamais. Les tests lisent l’apparence attendue dans `scripts/lib/design-contract.mjs`. [Référence](DTSC_FRONTEND_DESIGN_SYSTEM.md).

> **Site public « Le registre » · #1374** — Styles dans `app/public-site.css`, modèles de section dans `components/public/public-section.tsx`, accueil dans `components/public/home`, textes dans `lib/public-i18n/home.ts`. `public-fonts.ts` charge les deux polices avec l’en-tête public seulement. L’écran de Stock montré sur l’accueil (`public/brand/dtsc-platform-stock-*.webp`) vient de l’application réelle avec des données fictives : le refaire quand cet écran change. `scripts/qa-public-home-1374.mjs` vérifie contrastes, calculs et consignes internes. [Règles](DTSC_FRONTEND_DESIGN_SYSTEM.md#site-public).

> **Sections du site modifiées dans la Console · #1379** — `getSiteContent(locale)` donne à une page les registres, logos, témoignages et questions publiés depuis Administration DTSC, rangés dans `DtscPublicSiteContent`. `publicSiteContent()` retire tout ce qu’un visiteur ne doit pas voir. `lastKnown()` garde la dernière valeur lue quand la base ne répond pas ; l’identité de DTSC s’en sert aussi. `compressImage()` réduit les images dans le navigateur, avec un format de secours pour Safari. [Règles et recette](STANDARD_DTSC_CONTENT_CONSOLE.md#site-public-1379).

> **Pages de l’offre · #1383** — `serviceSlugs` (`lib/public-urls.ts`) donne l’adresse des sept services, `app/services/[slug]` les affiche, `servicesCopy` porte leurs textes pour toute la plateforme. `replacedPublicPath()` et le middleware redirigent en 308 les pages retirées. La section `services` de `DtscPublicSiteContent` porte délai, prix de départ et exemple ; `publicSiteContent()` les donne par service. `COMMERCIAL_COPY` écrit les textes des offres dans les mots du client. [Règles et recette](PUBLIC_NAVIGATION_V2.md#pages-de-loffre-1383).

> **Messages du site · #1393** — `ContactMessage` porte `status` (`NEW`, `HANDLED`), la suite donnée et le résultat de l’e-mail (`emailStatus` `PENDING`, `SENT`, `FAILED`, vide pour les messages d’avant la mesure). `deliverContactMessage()` envoie après la réponse au visiteur, par le webhook habituel puis par `sendZohoOutboundMail`. Un envoi resté `PENDING` plus de cinq minutes compte comme non parti. Lecture par la page `/admin/site-messages`, changements par `POST /api/admin/newsletter-subscribers`, historique dans `AuditLog` (`SITE_MESSAGE_*`).

> **Relation du site · #1391** — `POST /api/public/contact` accepte un téléphone ou un e-mail (`publicContactSchema`, `ContactMessage.email` facultatif). `DtscIdentity` porte `hoursFr/En` et `replyFr/En`, lus par `identityPromise()`. `lib/public-assistant-knowledge.ts` fournit aux assistants public et privé les services des pages. [Règles et recette](PUBLIC_NAVIGATION_V2.md#pages-de-la-relation-1391).

> **Preuves du site · #1387** — Réalisations, projets proposés, équipe et photos sont des sections de `DtscPublicSiteContent` : schémas et vues dans `lib/public-content/site-content.ts`, contenu d’origine dans `default-projects.ts`. `photoPlaces` et `sectorIds` (`lib/public-urls.ts`) donnent les endroits et les ancres. Pages : `app/projets`, `app/secteurs`, `app/a-propos`. [Règles et recette](PUBLIC_NAVIGATION_V2.md#pages-des-preuves-1387).

> **Menus de navigation du site · #1330, #1374** — Sept liens directs, sans panneau. `components/public/public-links.ts` est la seule liste des pages pour l’en-tête, le menu mobile et le pied de page ; `within` rattache une page à son entrée. Une fenêtre `fixed` s’ouvre avec `createPortal`, hors de l’en-tête. `scripts/qa-public-navigation-1330.mjs` vérifie ces règles et qu’aucune page n’est perdue.

> **Liens vers les API · #1326** — Une route `/api/` s’ouvre avec `<a>`. `<Link>` la précharge dès qu’il est visible et exécute la demande sans clic. `scripts/qa-api-links-1326.mjs` le vérifie.

> **Contraste des textes · #1324** — `scripts/qa-text-contrast-1324.mjs` lit les classes de texte colorées et leur fond, puis refuse une teinte sous 4,5. Les icônes et les fonds pleins sont exclus.

> **Couleurs DTSC · #1322** — Une couleur utilisée dans une classe doit être déclarée dans `@theme inline` (`app/globals.css`). `scripts/qa-design-tokens-1322.mjs` refuse un nom inconnu, un texte blanc sur `bg-dtsc-blue` et, dans `components/admin`, une pastille, un état vide ou un contrôle hors des composants communs.

> **Accès d’assistance · #1546** — `lib/assistance/catalog.ts` (sujets, secteurs, durées, texte accepté), `access.ts` (demande, réponse, fin, contrôle), `reading.ts` (liste fermée des lectures), `lists.ts` (compte rendu). `lib/dtsc-accounts.ts` dit qui appartient à DTSC ; `lib/account-welcome.ts` envoie le lien d’un nouveau compte. [Règles](STANDARD_DTSC_ASSISTANCE_ACCESS.md). `pnpm qa:console-assistance`.

> **Plateforme · #1533** — `lib/console/audit-catalog.ts` (phrases du journal et liste des actions de DTSC), `platform-settings-catalog.ts` (réglages et effets), `console-account.ts` (fiche d’un compte), `lib/maintenance.ts` (maintenance appliquée par le middleware). `components/admin/console-board.tsx` porte la liste et la fiche communes, `console-panel-form.tsx` le formulaire latéral. [Réglages](STANDARD_DTSC_PLATFORM_SETTINGS.md), [journal](STANDARD_DTSC_SECURITY_AUDIT_CONSOLE.md), [comptes](STANDARD_DTSC_GLOBAL_USER_ADMINISTRATION.md). `pnpm qa:console-platform`.

> **Équipe DTSC · #1512** — `lib/console/registers/` porte les registres internes : `catalog.ts` (vues), `record-service.ts` (archive, retour, verrous, version, journal), `record-history.ts` (historique d’une fiche). `lib/console/console-department.ts` prépare la liste, la fiche et le formulaire sans envoyer de salaire dans une liste. [Règles](STANDARD_DTSC_INTERNAL_ROLE_DASHBOARDS.md#règles-1512). `pnpm qa:console-team`.

> **Administration DTSC · #1508** — [Tickets : à qui le tour, réouverture, notes](STANDARD_DTSC_SUPPORT_CONSOLE.md#règles-1508) ; [envois par groupes, publications et bannières](STANDARD_DTSC_CONTENT_CONSOLE.md#envois-1508). `pnpm qa:console-messages-content`.

> **Administration DTSC · #1438** — [Page d’une entreprise : sources, droits par bloc, totaux par devise](STANDARD_DTSC_CONSOLE_ARCHITECTURE.md#page-dune-entreprise-1438). `pnpm qa:console-client-page`.
>
> **Administration DTSC · #1434** — [Second accord : qui approuve, comment une demande est rejouée](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#second-accord-1434). `pnpm qa:console-approvals`.
>
> **Administration DTSC · #1426** — [Six espaces, recherche commune, un fichier par rubrique](STANDARD_DTSC_CONSOLE_ARCHITECTURE.md#espaces-recherche-et-rubriques-1426) et [adresses](STANDARD_DTSC_CONSOLE_ROUTE_MODEL.md#six-espaces-1426).

> **Administration DTSC · #1424** — [Consulter et gérer un espace de poste, entrée unique des écritures, confirmation d’identité](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#entrée-unique-des-écritures-1424).

> **Administration DTSC · #1420** — [Ordre des décisions d’accès, comptes administrateur et lecture des comptes](STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md#ordre-de-décision-1420). Le client Prisma partagé ne rend pas la colonne d’authentification de `User` : une route qui en a besoin la nomme.

> **Administration DTSC · #1320** — [Libellés, anglais, comptes sur mobile et historique des surfaces](ADMINISTRATION_DTSC_2.md). `useConsoleCopy` (client) et `consoleCopy` (serveur) lisent `locales/console-admin-copy.en.json`. `useSurfaceHistory` garde une entrée d’historique par surface plein écran.

> **Administration DTSC · #1318** — [Totaux serveur des registres, garde des envois et période active](ADMINISTRATION_DTSC_2.md). `POST /api/admin/newsletter-broadcast` : rôle ADMIN, même origine, 409 `NEWSLETTER_REPEAT_BLOCKED` pour un contenu identique pendant dix minutes.

> **Activités DTSC 2.0 · #1314** — [Sources internes, migration, autorisations, exports et retour applicatif](DTSC_ACTIVITIES_2.md).

> **Support 2.0 · #1310** — [Périmètres, migration, calcul des délais, recette et retour arrière](SUPPORT_2.md). Le dossier partagé conserve les tickets existants et sépare les notes internes.

> **#1308 — Correctif viewport chatbot mobile (v1.39.1 candidat)** : [contrat responsive](RESPONSIVE_UI_CONTRACT.md), [Chatbot IA générale 2.0](CHATBOT_AI_2_IMPECCABLE.md). Le contrôleur de navigation et le viewport partagent la même source de visibilité ; suppression des bandes vides lorsque les barres sont masquées. CI et OWNER_E2E non exécutés au commit initial.

> **#1302 — Retour flottant canonique (v1.38.2 candidat)**, remplacé par #1347 : voir D2-09 dans [DTSC_FRONTEND_DESIGN_SYSTEM.md](DTSC_FRONTEND_DESIGN_SYSTEM.md) et le contrat responsive. Primitive commune, dégagement mesuré sans réseau, navigation et protections existantes préservées. CI/OWNER_E2E non exécutés au commit initial.

> **#1292 — Finition Relations 2.0 (v1.38.1 candidat)** : [contrat de reprise](RELATIONSHIPS_2.md). Interface compacte et directe, retour compte global, ONG secondaires et métriques liées aux vues serveur ; aucun changement API ou permissions. CI et OWNER_E2E non exécutés sur la nouvelle tranche.

> **#1292 — Relations entreprise 2.0 candidat** : [cahier et audit](RELATIONSHIPS_2.md). Réduction de la projection d'invitation et sélection du détail par identifiant ; Annonces : résumé compact, lecture intégrale via route existante. Aucun nouveau modèle, migration ou droit. Qualification non exécutée.

> **#1290 — Paramètres 2.0 candidat** : [cahier et qualification](SETTINGS_2.md). Le PATCH des préférences accepte une section explicite, valide les seuls champs autorisés, écrit uniquement les valeurs transmises. Pas de nouvelle route ni migration ; contrat historique et Dashboard inchangés. CI/OWNER_E2E non exécutés.

> **#1286 — Profil 2.0 candidat** : [contrat et état de qualification](PROFILE_2_ADAPTIVE.md), candidat non certifié. PATCH profil et POST avatar : session, origine, quota, audit transactionnel, stockage avatar privé avec références immuables ; cache avatar no-store. Couverture privée et vue partagée explicite par champ ; migration additive, aucune exposition par défaut.

> **#1274 - v1.31.0 candidat** : tableau de bord 1.30.0 conservé, vérification de la provenance du PDF SYCEBNL et recette authentifiée du circuit de préparation et de visa. Pour le secteur ONG/ASBL, `accounting-setup` renvoie aussi la recommandation SYCEBNL et les modèles publiés admissibles. La recommandation est affichée même lorsque le sélecteur d’adoption est vide. Voir [le dossier de qualification](SYCEBNL_CERTIFICATION_DOSSIER.md).

> **#1273** : contrôle des chaînes de rapprochement bancaire fractionnées/groupées et correction de synchronisation du test de révocation Finance. Voir dossier convergence.

> **#1273 — SYCEBNL** : export du dossier complet de qualification et générateur déterministe de template DRAFT depuis une revue documentée et le PDF exact. Ne publie ni n'active de plan.

> **#1273 — SYCEBNL** : dossier comparatif interne, continuité des soldes, états et notes, visa et contrôles de préparation, export JSON, correction TS rapports MEAL. Publication et imputation toujours bloquées.

> **#1273 — ONG/ASBL** : qualification distincte des preuves exactes de rapprochement canonique, contrôle de trésorerie et des paiements éventuels; correction QA rapport figé.

> **#1273 — ONG/ASBL** : rapports internes figés par projet/programme, versions CSV FR/EN, intégrité, droits recontrôlés et audit; voir dossier convergence. Pas de rapport réglementaire ni de transmission externe.

> **#1273 — ONG/ASBL** : contrôle des achats, dépenses et factures en cours avant clôture définitive, masquage par module et correction du simulateur de droits Sites. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — ONG/ASBL** : zones multiples liées aux sites canoniques et portefeuille opérationnel de programmes avec compteurs issus des registres projets. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — ONG/ASBL** : registre d'autorisation de restitution et rattachement contrôlé des preuves bancaires existantes, distinct de tout paiement ou posting. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — SYCEBNL** : ventilation analytique historique des lignes comptables par projet sur dossier de préparation, rapprochement exact avec le grand livre, compartiments non affectés/non résolus, CSV. Pas un état réglementaire.

> **#1273 — SYCEBNL** : décision propriétaire de retenir le référentiel consignée, distincte de la validation indépendante. Empreinte détaillée v2 du grand livre et contrôle individuel des écritures avant soumission du dossier de préparation; voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — ONG/ASBL candidat** : documentation du cadre de résultats par indicateur et capture explicite d'une référence initiale calculée sur une période antérieure vérifiée. Aucun impact automatique. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — ONG/ASBL candidat** : garde de clôture sur les factures rattachées par lignes et intégrité des sous-ledgers; contrôles FR/EN et tests. Le solde entier de la facture est contrôlé, sans ventilation artificielle. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — ONG/ASBL candidat** : registre des organes statutaires tenant-scoped, rattachements facultatifs des mandats et réunions, révision, audit, garde d'archivage. Aucun droit automatique ni certification juridique. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — ONG/ASBL candidat** : tableau des objectifs MEAL actifs par projet/programme, calcul groupé des réalisations vérifiées, CSV et affichage FR/EN sur périodes entières; traçabilité ApiLog des renouvellements. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **#1273 — ONG/ASBL candidat** : le sélecteur de catégorie statutaire réutilise les libellés du registre des membres autorisé, avec saisie explicite d'un libellé propre aux statuts et borne affichée. Aucun nouveau référentiel ni changement de permissions. Voir `docs/NGO_ASBL_SECTOR_CONVERGENCE_1_0.md`.

> **Tableau de bord adaptatif (#1275)** - Le registre des widgets, les projections serveur par domaine, l'agenda et la collaboration, la persistance, les contrôles RBAC, la migration additive et le retour arrière sont décrits dans [le contrat Design 2.0](ADAPTIVE_DASHBOARD_DESIGN_2.md).

> **#1270 — point 29 candidat** : passerelle IA contextuelle contrôlée dans l'entreprise active, demandes explicites sans envoi automatique et Studio privé existant ; revalidation média au retour/reconnexion, correction du fixture d'invitation. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

> **#1270 — point 28 candidat** : contexte IA par lien de réunion exact et documents liés sur demande avec ACL distincte ; lecture seule, pas de notes privées ou fichiers. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

> **#1270 — point 27 candidat** : documents ERP actifs liés à la réunion, double contrôle de visibilité et liens profonds ; aucun contenu, stockage ou jeton exposé. Studio encore à intégrer. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

> **#1270 — point 26 candidat** : demande de parole éphémère dans la salle autorisée et microphone audio synchronisé sur la piste réelle. Aucun droit média supplémentaire, historique, IA ou activation production ; QA statique et recette fournisseur distinctes. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

> **#1270 — point 7 candidat** : délégation secrétaire/coorganisateur bornée, contrôle transactionnel des droits, exports PDF/DOCX uniquement publiés, préparation IA des prochaines réunions visibles, conflits calendrier selon ACL. CI du dernier SHA à certifier ; média ERP non activé.

> **#1270 — point 6 candidat** : réaffectation transactionnelle par organisateur avant réservation de salle ; groupe existant géré ou création privée, conservation de l'ancien groupe et réinitialisation RSVP. Test historique #1259 stabilisé, preuves intactes. CI du SHA courant à certifier.

> **#1270 — point 5 candidat** : verrou et version attendue des comptes rendus, consultation des versions autorisées, conflit explicite sans écrasement silencieux. Correctif du détecteur i18n historique avec cas positifs/négatifs. CI du SHA courant à certifier.

> **#1270 — point 4 candidat** : contrôle des conflits ERP visibles (aucune affirmation de disponibilité globale), préparation locale des périphériques dans les deux surfaces, sans émission de jeton ni transmission. Tests de confidentialité et bornes ajoutés ; certification du nouveau SHA en attente.

> **#1270 — point 2 (candidat 1.29.0)** : groupe obligatoire API/IA, programmation depuis Collaboration, replay transactionnel, modes natifs planifiés et réservation privée non routée, édition des comptes rendus sur les deux surfaces via service commun, visibilité et KPIs bornés. Aucun jeton ERP ni activation média ; certification en attente. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

> **#1270 — Meetings & Collaboration 2.0 (candidat 1.29.0)** : liaison ERP-groupe additive, sélection/création privée depuis le formulaire, invitations de groupe en attente, RSVP individuel avec révision et audit, présences manuelles explicites, registre de groupe autorisé et séparation des brouillons. Connexion aux appels existants protégée contre une réactivation terminale. Appels ERP programmés et diffusion dans le fil non encore activés. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

> **#1270 — Meetings & Collaboration 2.0 (DRAFT)** : première tranche de séparation des brouillons et publications dans `ERP_MEETINGS_READ`. Dernière version publiée et datée, périmètre des réunions visibles, instantané RepeatableRead, aucun fallback sur le champ de compatibilité. Aucun changement UI, schéma, entitlement ou production. Voir `docs/MEETINGS_COLLABORATION_1270.md`.

> **#1268 — conversations directes de contacts (candidat)** : clé symétrique CONTACT_GLOBAL, scope privé exact, historique interne non élargi, ACK de livraison distinct de la lecture. Voir `docs/HOTFIX_1268_DIRECT_CONTACTS.md`.

> **#1266 — catalogue ERP et libellés entiers (candidat)** : /modules et /enterprise-modules réutilisent le launcher partagé à largeur intrinsèque des mots, groupes ERP et sous-groupes Finance directement visibles; le libre-service RH conserve sa destination canonique, accès rapide et résolution serveur inchangés. Relations avec les entreprises conserve un unique ModuleHeader compact, avec guide, retour et actualisation; décisions et invitations inchangées. Voir `docs/HOTFIX_1266_ERP_ICON_LAUNCHER.md`.

> **#1264 — navigation mobile (candidat)** : `/modules` conserve les résolveurs serveur et expose ses sous-groupes sans accordéons via la variante launcher de `ModuleNavigationGrid`. `ModuleSection` utilise un dock retour local sticky en bas mobile, en haut desktop. Le retour contextuel garde la pile et la confirmation de sortie. Aucun changement de données. Contrat et recette : `docs/HOTFIX_1264_MOBILE_NAVIGATION.md`.

> **#1246 — Enterprise Intelligence & AI Studio Premium (DRAFT)**. L’IA applique aux lectures Retail, caisse, RH et paie les permissions et filtres d’objet du module. Les métriques de caisse et POS restent séparées par devise. Le Studio conserve ses versions immuables et propose des présentations, des formulaires privés et leurs exports. Les simulations utilisent des hypothèses explicites via le registre d’outils IA commun. Les lecteurs CRM et devis/commandes distinguent les compteurs globaux des agrégats de période, indépendants de la pagination ; valeurs estimées et documents commerciaux séparés par devise, statut et type, jamais assimilés au chiffre d’affaires. Les filtres CRM et devis/commandes acceptent une devise et des dates civiles dans le fuseau de l’entreprise, sans simuler une dimension boutique ; l’identité d’exécution doit correspondre à la session. Les lecteurs IA des créances et paiements résolvent les droits boutique et les agrégats dans le même instantané transactionnel ; les références de comptes sont masquées et l’identité Finance/Comptabilité est liée à la session. Mobile Money et Télécom disposent de filtres boutique/devise/dates appliqués avant les agrégats ; le principal Mobile Money n’est pas un revenu et les transferts FX restent hors de cette projection. La recette UX-06 utilise le membre ERP synthétique autorisé, vérifie la session et conserve un scénario négatif pour le compte personnel non membre. Les clôtures magasins IA distinguent manquants et excédents des lignes approuvées par devise et type de compte, sans sommer des soldes historiques ni assimiler les écarts à des écritures comptables. L’outil IA de traçabilité Retail réutilise le service financier canonique, avec un indicateur à la fois, contrôle administrateur et modules source, sans additionner factures, encaissements, ventes et revenus postés. Le moteur Radar interne prépare les règles d’écarts caisse à qualifier et de créances échues ; il reste non exposé tant que le consentement persistant et l’intégration serveur ne sont pas câblés. Le candidat Radar ajoute les retards de tâches et disponibilités budgétaires négatives via le registre canonique ; les lecteurs IA Core V2 utilisent les mêmes filtres de visibilité que les routes ERP. Le Radar interne couvre aussi le seuil physique de réapprovisionnement global ; il refuse de l’appliquer à une boutique et ne confond pas stock physique et disponible vendable. L’API Radar à la demande réutilise les paramètres IA existants : activation administrateur explicite et désactivation par défaut, contrôle de l’abonnement et des droits métier, audit et aucune notification automatique. Les erreurs Radar utilisent les codes métier canoniques typés, sans exposer les messages bruts. Action Engine prépare les adaptateurs canoniques tâche auto-assignée et brouillon de demande interne ; une fixture PostgreSQL réutilise la confirmation et le journal d’exécution existants. Pas d’exposition avant aperçu certifié. Le [suivi du hotfix](HOTFIX_1246_ENTERPRISE_INTELLIGENCE_STUDIO.md) consigne les preuves et les critères qui restent ouverts.

> **#1245 — mémoire volontaire (DRAFT)** : note individuelle par utilisateur/assistant/contexte, révision optimiste, suppression physique, insertion explicite dans le brouillon. Pas de mémoire collective ni injection automatique. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — partage textuel (DRAFT)** : copie versionnée vérifiée côté serveur via le flux canonique des messages, destinataires contrôlés, limite 4 000 caractères. Pas d'accès partagé à l'original ni édition collaborative. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — présentations (DRAFT)** : bloc terminal de diapositives textuelles validées, PPTX natif 16:9 avec formes éditables, sans conversion automatique ni partage. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — tableaux éditables (DRAFT)** : plage source canonique, remplacement limité au bloc validé, cellules textuelles, application au brouillon et versionnement distinct. ZIP volumineux et largeur PDF durcis. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — PDF et édition assistée (DRAFT)** : PDF paginé de texte source, refus explicite des caractères non représentables ; aperçu local inerte et comparaison de couverture des sources, pas de détection factuelle des contradictions. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — exports initiaux et recherche entreprise (DRAFT)** : Word OpenXML textuel, Excel des widgets tableaux validés, gateway READ entreprise avec scope signé. Pas de PDF, PPTX, formatage Word complet ni preuve fournisseur. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — recherche publique (DRAFT)** : deux appels READ Brave via Tool Gateway, confirmation publique explicite, pas de contexte documentaire envoyé, état terminal réel, rapport textuel versionnable. Pas de certification de page ni de synthèse de contradictions. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — Evidence Engine (DRAFT)** : références documentaires persistées revalidées côté serveur, sans fausse preuve ni autorisation nouvelle. Studio consolidé sur route conversationnelle existante afin de respecter le budget ROUTES-01 inchangé. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — Mes collaborateurs (DRAFT)** : édition multiligne/aperçu fidèle avec repli texte source, images privées directement dans les bulles, URL signées à la demande, agrandissement et contrôle des messages supprimés. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1245 — Studio de documents (DRAFT)** : versions immuables liées à un message source autorisé, séparation des deux assistants, sauvegarde optimiste, limites de taille et nombre de versions, export textuel sans exécution HTML. Deep Research et exports structurés restent ouverts. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md`.

> **#1244 / PR #1249 (DRAFT)** : livraison essentielle recentrée à la demande OWNER ; réutilisation des questions comme brouillon explicite, compositeur borné, widgets inertes, confirmation via autorité canonique. Les approfondissements restent dans le programme #1240 ; CI et OWNER_E2E obligatoires.

> **#1244 / PR #1249 (DRAFT)** : réconciliation manuelle en lecture seule des historiques après interruption/échec de lecture. Aucun rejeu automatique, aucun accusé fournisseur inventé ; garde des changements de conversation. Voir `docs/HOTFIX_1244_INTERACTIVE_ASSISTANT_HARNESS.md`. CI et OWNER_E2E requis.

> **#1244 / PR #1249 (DRAFT)** : Rich Response Engine v2 ajoute cinq présentations bornées (calendrier, flow linéaire, comparaison, formule MathML sûre, aperçu texte). État interactif local uniquement ; aucune mutation calendrier ou ERP. Contrats de stockage et permissions inchangés. CI et OWNER_E2E requis.

> **#1244 / PR #1249 (DRAFT)** : moteur de présentation v1 des réponses IA, blocs Markdown `dtsc-widget` validés par schéma fermé (KPI, barres, table, timeline, alerte), bornés, inertes et affichés après réconciliation. Les routes négociées v1 reçoivent l'instruction de format ; stockage Markdown et droits existants inchangés. Les données générées ne constituent pas une preuve métier. Voir `docs/HOTFIX_1244_INTERACTIVE_ASSISTANT_HARNESS.md` ; CI et OWNER_E2E requis.

> **#1244 / PR #1249 (DRAFT)** : les routes POST `/api/chat/v2` et `/api/enterprise/ai/chat` négocient `Accept: application/vnd.dtsc.assistant-v1+ndjson`, Content-Type correspondant et terminal unique après persistance/audit. Les anciens clients conservent text/plain ; les contrôles d'accès et limites existants ne changent pas. En cas de flux interrompu/invalide, ne pas renvoyer automatiquement une demande potentiellement persistée. Voir `docs/HOTFIX_1244_INTERACTIVE_ASSISTANT_HARNESS.md`. CI et OWNER_E2E requis.

> **#1244 / PR #1249 (DRAFT)** : composer compact Mes collaborateurs, commandes distinctes, croissance plafonnée à 144px, tableaux à largeur intrinsèque et scroll local. API, stockage et RBAC inchangés. Voir `docs/HOTFIX_1244_INTERACTIVE_ASSISTANT_HARNESS.md`. CI et OWNER_E2E requis.

> **#1243** : formules textuelles bornées rendues en MathML via AST fermé ; aucune évaluation ou macro. Recette requise.

> **#1243** : migration additive CollaborationPrivateDraft, GET/PUT `/api/collaborators/groups/[id]/draft`, membership actif, no-store, révision optimiste, suppression explicite et lors d'un envoi correspondant. Pas de stockage navigateur. Migration à certifier avant livraison.

> **#1243** : mode visuel restreint via RichTextEditor, stockage textuel inchangé. Validation de compatibilité et de sécurité du mode visuel requise.

> **#1243 tranche 6 (DRAFT)** : palette fermée, extraction de contenu de presse-papiers HTML inerte, limite de message et contrôles existants conservés. Recette requise.

> **#1243 tranche 4 (DRAFT)** : aperçu et rendu commun, édition de tableaux bornée, limite API conservée, opt-out des lectures planifiées. QA/CI et recette visuelle nécessaires.

> **#1243 tranche 3 (DRAFT)** : reçus structurés et protection du retry ; isolation des brouillons par discussion et des réponses asynchrones ; contenu sémantique textuel. CI et recette authentifiée requises.

> **#1243 Conversational Experience (DRAFT)** : plan de lecture diagnostic ERP borné, commandes de mise en forme Markdown et collage TSV, récupération réseau. Voir `docs/ASSISTANT_CONVERSATION_EXPERIENCE.md` ; aucune certification live ou activation nouvelle.

> **HEALTH-01 #1237 (candidat)** : révision monotone updatedAt avec statut et tenant, transactions Serializable, liens effectifs contrôlés, QA PostgreSQL locale obligatoire. Voir le runbook HEALTH-01 ; #1236 reste ouvert.

> **HEALTH-01 #1234 (candidat)** : détail laboratoire à sélection minimale, projections et mutations masquées hors permission, révocation médicale lors d'une suspension ; pas de texte clinique dans l'audit générique du laboratoire. Voir le runbook HEALTH-01. #1146 demeure ouvert.

> **#1212 lot 2D.4b.1 (DRAFT)** : preuve autonome des acquisitions FX indépendantes, réutilisée avant expédition ; aucune extension de mutation. CI requise.

> **#1212 lot 2D.4a (DRAFT)** : retour FX sur acquisition avec dette de charges indépendante du même fournisseur, version de preuve liée et protection des nouvelles intentions. CI requise.

> **#1212 lot 7 / 2D.3u (DRAFT)** : scénario FX étendu validé sur 9a2fe83 ; projection et présentation de la valorisation historique dans Achats/Validations. CI requise.

> **#1212 lot 2D.3t (DRAFT, fixture corrigée)** : premier scénario FX HTTP validé sur d36e06c ; nouvelle projection métier et recette de protection/libération des opérations intercalaires, CI requise.

> **#1212 lot 2D.3s (DRAFT)** : recette FX dans un tenant CI isolé et preuve de la valorisation historique dans la version soumise à approbation. CI requise.

> **#1212 lot 2D.3r (DRAFT)** : comparaison civile des dates FX et recette HTTP/PostgreSQL du parcours isolé avec taux courant différent. CI requise.

> **#1212 lot 2D.3q (DRAFT)** : raccordement du premier parcours FX historique isolé au préflight et dispatch canonique ; CI et recette PostgreSQL obligatoires.

> **#1212 lot 2D.3p (DRAFT)** : protection des périodes et paramètres comptables structurants durant un rapprochement FX historique, CI requise.

> **#1212 lot 2D.3o (DRAFT)** : conservation du périmètre GL historique pendant rapprochement FX, contrôle des quatre chemins de publication, aucun taux/mapping courant. CI nécessaire.

> **#1212 lot 2D.3n (DRAFT)** : garde canonique de nouvelle réévaluation pendant rapprochement FX historique, sans effet sur le rejeu. CI et activation restantes.

> **#1212 lot 2D.3m (DRAFT)** : protection des réservations et promesses Retail pendant le rapprochement FX, message dédié. CI et activation restantes.

> **#1212 lot 2D.3l (DRAFT)** : protection des nouveaux mouvements de stock pendant le rapprochement historique FX, à l'échelle article/tenant ; CI et autres activités intercalaires restantes.

> **#1212 / #1042 (DRAFT)** : reprise bornée des conflits sérialisables de préparation facture RETAIL, sans modifier les gardes ni la recette E2E.

> **#1212 lot 2D.3k (DRAFT)** : relecture FX de l'intention soumise exacte, sans autorité de posting ; activation et CI restantes.

> **#1212 lot 2D.3j (DRAFT)** : réservation temporaire de toute la dette pour une demande FX expédiée avec snapshot historique ; capacité canonique commune aux paiements et listes factures/dettes. Aucune activation, CI requise.

> **#1212 lot 2D.3i (DRAFT)** : alignement des preuves de journaux FX avant gel et après expédition ; refus des dimensions analytiques libres et reconnaissances de facture inversées ou ambiguës. CI requise ; parcours FX non activé.

> **#1212 lot 2D.3h (DRAFT)** : branche historique pour avoir lié FX, deux transitions canoniques, contrôle après allocation et avant RECONCILED ; période ouverte et snapshot historique. Préflight d'expédition et certification non terminés.

> **#1212 lot 2D.3g (DRAFT)** : préparation de l'avoir FX canonique à partir du lecteur durable, paire fournisseur/GRNI, snapshot source avec provenance historique ; CI et intégration restantes.

> **Correctif TS7022 #1212** : type Prisma explicite du snapshot post-dispatch, aucun assouplissement du type-check. Nouvelle CI requise.

> **#1212 lot 2D.3f (DRAFT)** : preuve post-dispatch de l'origine physique, de la couche résiduelle, du solde et de la décision indépendante ; gel limité au même périmètre isolé que l'avoir. Aucune mutation FX activée ; tests CI nécessaires.

> **#1212 lot 2D.3e (DRAFT)** : preuve post-dispatch FX en lecture seule, basée sur les snapshots et trois journaux, dette non réglée et ligne d'avoir approuvée. Périmètre isolé ; raccordement et certification à compléter.

> **#1212 lot 2D.3d (DRAFT)** : option interne de posting historique d'expédition, autorité transactionnelle et snapshot d'événement immuable ; workflow d'expédition toujours non activé pour le FX. CI requise.

> **#1212 lot 2D.3c (DRAFT)** : liaison du snapshot historique à l'événement, mouvement et document canonique d'expédition ; lignes fonctionnelles exactes et équilibrées sans taux courant. Adaptateur interne non raccordé au posting ; CI requise.

> **#1212 lot 4B.2 (DRAFT)** : date de correction civile validée et comparée à la date comptable persistée ; QA d'intégration du lecteur de solde daté avec preuve historique réelle et délégates simulés. CI requise.

> **#1212 reprise #324 (DRAFT)** : déclaration d'action harmonisée avec le contrat statique existant, test inchangé ; CI requise.

> **#1212 lot 4B.1 (DRAFT)** : une paire de remboursement bancaire erroné et inverse de même date comptable est admissible au solde daté uniquement après preuve canonique et reconnaissance intégralement dans la fenêtre. Aucun mouvement bancaire inventé ; inverses hors périmètre refusés. CI requise.

> **#1212 reprise i18n (DRAFT)** : cinq nouvelles clés du catalogue Finance communes aux deux interfaces, gate #324 adaptée à la signature complète et renforcée. Nouvelle CI requise.

> **#1212 lot 3A.6 / 4 (DRAFT)** : réservation de rapprochement bloquante sur chaque identité canonique d'un remboursement bancaire et de son inverse ; refus du journal inverse comme preuve bancaire, contrôle de provenance des journaux liés. Certification requise.

> **#1212 lot 3A.5 (DRAFT)** : capacité `canReverseSupplierRefund` indicative, action spécialisée dans les deux interfaces Paiements, motif/date/step-up ; contrôles définitifs transactionnels inchangés. Politique centrale step-up inclut explicitement la nouvelle action. Nouvelle CI requise.

> **#1212 lot 3A.4 (DRAFT)** : `POST /api/enterprise/{organizationId}/payments/{paymentId}/transition`, action `REVERSE_SUPPLIER_REFUND`, révision, motif 8–500 caractères, date civile. Finance reverse/manage + lecture Payables et step-up. Correction comptable uniquement, pas de transfert bancaire. Recette PostgreSQL/HTTP en attente de CI ; interface utilisateur à intégrer.

> **#1212 lot 3A.3b (DRAFT)** : transaction sérialisable interne de correction d'un remboursement bancaire erroné, journal inverse, solde opérationnel, preuve et capacité recalculée ; pas d'endpoint public, QA PostgreSQL requise.

> **#1212 lot 3A.3a (DRAFT)** : préparation verrouillée de l'inverse d'un remboursement bancaire erroné ; calcul de capacité et trésorerie sans écriture ni endpoint. CI requise.

> **#1212 certification sectorielle (03/12/2026)** : réutilisation en mémoire des sessions authentifiées par tenant dans les tests Playwright, contexte neuf par scénario ; aucun changement de sécurité de production.

> **#1212 reprise CI** : fixture des totaux avec recherche bornée des rappels, contrôle multi-articles ; fixture PostgreSQL avec motif, acteur, date qualité. Aucun changement de garde métier.

> **#1212 lot 3A.2 (DRAFT)** : preuve interne de l'inverse bancaire historisé, journal opposé et événement lié, sans mutation ni libération de capacité ; CI requise.

> **#1212 correctif CI qualité (DRAFT)** : charge le helper de quantité réel dans la QA rappel failsafe ; aucun test désactivé. CI requise.

> **#1212 lot 3A.1 (DRAFT)** : preuve source canonique du remboursement bancaire et garde interne préalable à son inverse, sans mutation ni API nouvelle. CI requise ; service atomique et preuve historique de l'inverse restant.

> **#1212 lots 6H / 7 (DRAFT)** : registre qualité Design 2.0, rappels effectifs avant pagination, quantités exactes et unité dans exports, garde PATCH, quatre recettes sectorielles enrichies. CI requise.

> **#1212 lot 6G / 5 (DRAFT)** : disponibilité et allocation FEFO unifiées avec les rappels multisites sur toutes les pages, réservations et préparation RETAIL ; quatre recettes HTTP sectorielles ajoutées. Stock physique inchangé. CI requise.

> **#1212 lot 2D.3b.1 (DRAFT)** : gel FX lié à la version de soumission effectivement approuvée, rejet des preuves divergentes avant snapshot. Pas de mutation canonique activée ; CI requise.

> **#1212 lot 2D.3b (DRAFT)** : contrat interne de gel du taux historique sur le dossier approuvé, verrou facture/demande et provenance immuable. Pas encore raccordé au dispatch canonique, CI requise.

> **#1212 lot 2D.3a (DRAFT)** : fermeture des périmètres de preuve secondaires, aperçu des écritures fonctionnelles historiques à taux commun, sans autorisation de posting. Contrats de mutation FX et autres lots restant ; CI requise.

> **#1212 lot 2D.2b.2b (DRAFT)** : preuve de sources non récursive pour acquisitions distinctes du même tiers, groupement journal/GRNI/Dette et authentification de chaque réception intacte. Lecture seule, CI requise.

> **#1212 lot 2D.2b.2a (DRAFT)** : preuve bornée d'une dette collective avec factures de charges distinctes intactes, chaque source et snapshot authentifiés. Aucun posting FX ; autres acquisitions et ajustements GRNI non admis.

> **#1212 correctif QA FX (DRAFT)** : correction du fixture de journal historique utilisé avant initialisation, détectée par les régressions CI. Toutes les assertions conservées, nouvelle CI nécessaire.

> **#1212 lot 2D.2b.1 (DRAFT)** : preuve GL limitée à un périmètre isolé des quatre lignes d'origine, dimensions article/site et tiers, refus des autres lignes attribuables ou non dimensionnées. Aucun posting FX ; preuve des ajustements GRNI et comptes partagés restante.

> **#1212 lot 2D.2a (DRAFT)** : lecteur des sources FX d'une acquisition intacte ; snapshots et comptes historiques, GRNI fonctionnel égal obligatoire, aucune réévaluation. Preuve GL et posting restant. CI requise.

> **#1212 lot 2D.1 (DRAFT)** : plan arithmétique FX historique à bases stock/dette distinctes, allocation cumulative exacte, gain/perte équilibrés ; preuve GRNI et valeurs résiduelles requises avant activation. Aucune mutation FX.

> **#1212 lot 2C.4b.2b (DRAFT)** : activation du replay complet des retours après pertes avec avoirs réconciliés et continuité du compte fournisseur ; dette disponible obligatoire, sans taxe/conversion/claim. Recette HTTP étendue, CI requise.

> **#1212 lot 2C.4b.2a (DRAFT)** : adaptateur de preuve des retours réconciliés sans taxe ni claim, réutilisation du rapprochement canonique des avoirs et contrôle des écritures. Lecture seule, activation des retours successifs non effectuée.

> **#1212 lot 2C.4b.1 (DRAFT)** : replay pur combiné achat/perte/retour, provenance et coût exact de la couche d'acquisition, double borne et valeur conservée. Adaptateur de preuve des avoirs restant, aucune activation des retours successifs.

> **#1212 lot 2C.4a (DRAFT)** : premier retour après historique achat/perte intégralement prouvé, sans taxe, conversion ni avoir antérieur ; mutation canonique réutilisée, second retour bloqué jusqu'au replay combiné. E2E ajouté, CI requise.

> **#1212 lot 2C.3b (DRAFT)** : adaptateur DB lecture seule achat/perte, pièces et comptes historiques, chronologie stricte, QA ajoutée. Aucun retour après consommation activé ; CI requise.

> **#1212 lot 2C.3a (DRAFT)** : replay chronologique pur achat/perte, rapprochement distinct des coordonnées physiques et des couches CUMP, refus des dates ambiguës. Adaptateur de preuve PostgreSQL et activation des retours restent à développer.

> **#1212 lot 2C.2 (DRAFT)** : calcul CUMP partagé entre posting et preuve arithmétique pure d'une sortie historique, conservation exacte des quantités/valeurs, refus des résidus non justifiés. Adaptateur transactionnel et retour après consommation non activés. CI requise.

> **#1212 lot 2C.1 (DRAFT)** : détection des coûts historiques différents même sur couches épuisées, réutilisation du garde de preuve intégrale des pools mixtes ; consommation CUMP ordinaire non activée. CI requise.

> **#1212 lot 2B.4 / 4 (DRAFT)** : preuve des imputations historiques des avoirs antérieurs (GRNI, dette, créance gelée, TVA récupérable), comptes distincts et soldes exacts ; aucune mutation supplémentaire. CI à certifier.

> **#1212 lots 2B.3 / 4 (DRAFT)** : preuve de valorisation historique après le second retour hétérogène, journal équilibré et couche non concernée immuable ; syntaxe des specs Shop 2 contrôlée tôt. Certification CI requise.

> **#1212 lot 2B.3 (DRAFT)** : retours successifs sur pools hétérogènes uniquement si chaque sortie antérieure est un retour réconcilié et comptabilisé ; reconstitution des quantités et valeurs résiduelles, sans nouvelle migration. Les autres sorties et FX restent à développer.

> **#1212 lot 2B.2 (DRAFT)** : retour d'achat de couche intacte dans un pool hétérogène entièrement prouvé, CAS d'origine, contrôle des autres couches et des journaux. Le traitement des pools consommés et des écarts FX reste ouvert ; politique à valider en E2E final.

> **#1212 lot 2B.1 (DRAFT)** : lecteur de preuve FX historique, snapshot par document/paire/date et vérification des montants dans les deux devises. Les mutations restent à devise identique ; traitement des écarts et allocations FX à développer. CI non certifiée.

> **#1212 lot 2A (DRAFT)** : preuve historique des écritures stock/facture/retour, identité, version, non-contrepassation, devise et taux unitaire sur chaque ligne. Les opérations FX réelles restent à développer. CI et OWNER_E2E non certifiés.

> **#1212 lot 1H.3 (DRAFT)** : créances sur lots frères de même réception et même coût, budget financier cumulatif, journaux de réception stock/GRNI et provenance physique distincte. Factures multi-lignes, origines hétérogènes et FX restent à développer. CI et OWNER_E2E non certifiés.

> **#1212 lot 1H.2 (DRAFT)** : créances successives de même origine, budget cumulé des créances reconnues adossé aux allocations de paiement prouvées, conservation du TTC historique et de la part de dette. Recette Shop 2 sur PostgreSQL isolé prévue ; CI et OWNER_E2E non certifiés.

> **#1212 lot 1H.1 (DRAFT)** : contrôle croisé compensation/retour sous snapshot transactionnel ; preuve de compte d’avance original sur toutes les allocations d’un même paiement. QA ciblée, CI globale et OWNER_E2E à certifier.

> **#1212 reprise du 1er décembre 2026 — candidat v1.24.6, DRAFT** : reprise des seuls deltas de #1215 sur main f7213bbc, dont six migrations additives, remboursement et compensation de créance fournisseur, inverse dédié et rappel global de lots. Les conflits sont résolus en conservant les termes commerciaux exacts, les totaux filtrés, les gardes d'écarts de caisse et le registre de posting de main. CI du nouveau SHA et critères métier résiduels des huit lots obligatoires ; aucun OWNER_E2E ni production. Voir [runbook](HOTFIX_1212_INVENTORY_FINAL_COMPLETION.md).

> **#1226 liaison canonique candidate (25 novembre 2026)** : `EnterpriseCashDiscrepancy.canonicalTreasuryTransactionId` porte une FK composite tenant-scoped et une unicité par mouvement. La revue sérialisable exige une source confirmée après le comptage, son journal canonique `POSTED`, une correspondance exacte compte/devise/sens/montant/jours métier et un acteur indépendant. Elle ne crée aucun posting/mouvement et conserve le snapshot de clôture. La correction d’une source liée exige d’abord un retrait indépendant, interdit après préparation d’un rapprochement du compte ; audit des deux décisions conservé. La sélection est bornée/paginée et ses droits couvrent Caisse, Comptabilité, Trésorerie et Paiements. Les résolutions historiques/partielles/ambiguës restent bloquées. Recette : `docs/OWNER_E2E_1226_FINANCIAL_INTEGRITY.md`. Certification du nouveau SHA et revue rendue requises ; Supabase réel bloqué faute de cible isolée, aucun GO propriétaire.

> **#1226 H/I candidates** : contrôle fonds d’ouverture, passation physique entre sessions du même compte avec double attestation, deux mouvements de session sans mouvement financier. Migration additive et preuves CI requises. Voir `docs/HOTFIX_1226_FINANCIAL_INTEGRITY.md`.

> **#1226 F/G candidates** : cycle de réservation et approbation atomique, annulation de brouillon, correction métier conditionnelle, audit historique borné. Voir `docs/HOTFIX_1226_FINANCIAL_INTEGRITY.md`. Tests complets et E2E non certifiés.

> **#1226 tranche D2 candidate** : modèle XLSX et prévisualisation protégée, validation monétaire exacte des relevés et aperçu paginé. Tests round-trip et intégration durable/UX encore requis.

> **#1226 tranche D1 candidate** : allocations partielles/groupées avec bornes, exclusivité et preuve de couverture, correction du calendrier des suggestions. Annulation, historique, physique et tests complets restent bloquants.

> **#1226 tranche C2 candidate** : revue d’écart par session, preuve référencée, acteur indépendant et step-up, correction historique conservatrice sans double mouvement, posting/ajustement atomiques pour écart réel. Certification PostgreSQL/UI et autres lots encore bloquants.

> **#1226 tranche C1 candidate** : suggestions déterministes et mutuellement uniques sur relevé, confirmation explicite via API existante, régression #580 corrigée, QA spécifique branchée. Pas de certification E2E ni production.

> **#1226 tranche B2 candidate** : protection contre rapprochement incomplet, référence masquée et état jamais rapproché. Rapprochement intelligent complet non certifié et bloquant.

> **#1226 tranche B1 candidate** : écarts de caisse à qualifier sans posting automatique à la clôture. Le parcours de qualification et régularisation reste bloquant. Aucune validation locale ni E2E final.

> **Hotfix #1226 — Intégrité financière (DRAFT, tranche A)** : détail d’écriture avec capacités serveur et révision, deep link exact, exclusion des sessions non ouvertes du comptage Retail, comparaison au solde individuel et refus de soumission périmée, propagation du site lors du posting des écarts. Le traitement qualifié des écarts, régularisation historique, rapprochement automatique, imports XLSX et refonte financière complète restent bloquants avant fusion. Voir [recette et périmètre #1226](HOTFIX_1226_FINANCIAL_INTEGRITY.md). Aucun test CI/E2E ni déploiement présumé.

> **RETAIL #1222 (DRAFT, 23/11/2026)** : configuration sécurisée du circuit de retour en mode standard/simplifié, snapshot par demande, contrôle du demandeur attesté (pas une inspection indépendante), validateur désigné, et provenance des avoirs Finance liés à un checkout RETAIL. Le blocage de comptabilisation Finance directe reste obligatoire; deep-link vers le dossier RETAIL. Les chemins applicatifs candidats d'avoir automatique, paiement immédiat CASH, remboursement différé et plafond anti-fractionnement sont codés, mais leur intégration PostgreSQL/Playwright E01–E33 et les contrôles CI du SHA final ne sont PAS certifiés. Voir [runbook #1222](HOTFIX_1222_RETAIL_EXPRESS_RETURNS.md). Aucune production.

> **RETAIL #1216 — mode Commerce sans caissier (branche candidate, non fusionnée)** : paramètres entreprise/boutique, parcours CASH unique avec auto-approbation uniquement autorisée, tentative durable, factura Finance canonique, paiement/caisse/trésorerie/stock comptabilisés par moteurs existants, impression A4/80mm et navigation simplifiée. Voir [contrat et recette E2E](RETAIL_DIRECT_CASH_1216.md). Aucun résultat CI/E2E ni déploiement ne sont présumés.\n\n> **Certification commune secteur #1212** : recette HTTP/PostgreSQL isolée Commerce, Pharmacy, Health et Manufacturing dans Shop 2, sans mutation opérationnelle sectorielle. Preuves de disponibilité et d'isolation; flux sectoriels spécialisés restent à certifier.

> **Retour TTC #1212** : coût de stock capitalisé sorti TTC, facture d’avoir conserve prix HT et TVA non récupérable. Seul GRNI est crédité au posting d’avoir lié, taxe historisée sans deuxième crédit INVENTORY. Admission limitée au pool isolé intact; nouvelle CI et OWNER_E2E exigés.

> **Activation initiale acquisition #1212** : le posting de facture fournisseur lié à réception avec taxe non récupérable exige maintenant la preuve atomique sur pool intact, avec rollback en cas de refus. Gardes pour les crédits, contrepassations et lectures historiques affectées. Aucun retour TTC activé; recette automatisée et OWNER_E2E requis.

> **Tranche écriture acquisition #1212** : primitive transactionnelle de capitalisation avec concordance documentaire, fiscale et comptable, sans deuxième journal ni changement de quantité. Appel runtime encore désactivé; certification de la transaction réelle et des protections inverses/historiques exigée.

> **Tranche pool CUMP et preuve d'acquisition #1212** : dix-huitième migration additive, registre de preuve à cinq références tenant-aware, unicité et contraintes monétaires exactes; préflight lecture seule sur réception/couche/solde uniques, sans opération ouverte. Aucun supplément créé par le runtime à ce stade.

> **Tranche coût non récupérable #1212** : preuve historique en lecture seule, calcul TTC exact et garde de retour conservée. Aucun supplément de coût persisté ni changement de posting; l’intégration atomique et la certification restent bloquantes.

> **Hotfix stock/lots #1212 (DRAFT)** : sélection indépendante, régularisation historique, réception/vente/réservation multi-lots, retour identifié, pertes et rappel. La facture Finance reste unique; les quantités physiques sont ventilées par lot, la perte est un événement de valorisation distinct, et un rappel isole les lots et conserve les pièces sources. Dix-sept migrations additives candidates; aucune application en production. Les régularisations exigent l’accès effectif du demandeur et du validateur indépendant au module commun Validations (lecture et soumission), sans activation automatique. Un worker d’alertes qualité optionnel est prévu, à certifier. Voir [contrat et recette](HOTFIX_1212_INVENTORY_LOT_TRACEABILITY.md). Le registre qualité expose un rail de statuts, des exports filtrés bornés et la garde des retours à détruire par dépôt; les dates de lot sont civiles, non des instants locaux. Les bornes facultatives expiryFrom/expiryTo sont inclusives, validées côté serveur et appliquées aux listes, compteurs de lots et exports; la garde des destructions reste filtrée par dépôt. Baseline 2c7abce : 18/18 workflows CI réussis, dont concurrence et filtres civils; les nouveaux changements requièrent une nouvelle certification. Le retour fournisseur dispose d’un diagnostic et d’une demande distincte liée à la validation indépendante et à la preuve d’origine, en cours de certification. L’accord préalable ne constitue pas une expédition et n’a aucun effet physique ni financier. La baseline a71b7cd est verte (18/18). Sur le nouveau candidat, l'expédition et l'avoir lié sont raccordés aux routes et écrans existants ; le stock est diminué au dispatch, la valeur expédiée réservée dans la dette jusqu'à posting indépendant de l'avoir (débit Fournisseurs, crédit réception à rapprocher), puis le dossier est rapproché atomiquement. Un avoir rejeté jamais comptabilisé peut être remplacé par le préparateur initial avec nouvelle référence, révision et preuve de rejet; l'ancien est conservé, bloqué en resoumission, relié par une preuve tenant-aware au nouveau brouillon. Aucun effet stock, dette ou journal avant posting, la réserve reste active; baseline 8ccb81d (19/19 CI réussies). Sur le nouveau lot, l'affectation d'un paiement fournisseur et son écriture sont atomiques; un posting bloqué annule l'affectation et la diminution de dette. Les conflits PostgreSQL P2034 et P2010 SQLSTATE 40001/40P01 sont traités comme contention, avec retry borné côté paiement et 409 à épuisement. La recette concurrente via paiement bancaire confirmé et expédition de retour (57 incompatible / 56 compatible sur dette 70 et réserve 14) est certifiée sur 163a2b7 (19/19 CI). Sur le nouveau candidat, les retours avec une seule TVA standard récupérable et vérifiée utilisent l'application INPUT historique et les comptes d'origine; recoverableTaxAmount est additif, totalCost reste HT et la réserve de dette couvre la somme TTC. Le posting de l'avoir inverse la taxe historique (INPUT_REVERSAL) sans la réintégrer au coût de stock. La recette 70 HT + 11,20 TVA, retour 14 HT + 2,24 TVA, paiement 64,96 et avoir 16,24 est certifiée sur be4af9c (19/19 CI). Le nouveau candidat admet plusieurs applications historiques TVA standard récupérables indépendantes NET avec bijection codes/registre INPUT, somme fiscale et contrôle complet des snapshots, sans changer CUMP ni réserve TTC. La recette 70 HT + 14 TVA sur deux codes, retour 14 HT + 2,80 TVA, paiement 67,20 et avoir 16,80 reste à certifier. Le diagnostic de retour non récupérable exige une réconciliation entre journal et coût analytique : le débit de stock de la facture ne suffit pas à prouver la capitalisation dans les couches de valorisation. Aucun ajustement de coût ni retour non récupérable autorisé; les régimes composés/spéciaux et preuves ambiguës restent bloqués. Le retrait motivé d'un dossier approuvé et non expédié est raccordé : preuve séparée, accord historique conservé, aucune mutation physique ou financière ; sa recette reste à certifier. Les nouvelles recettes PostgreSQL, les cas complexes, les travaux multisectoriels, la récupération de valeur des retours isolés (expertise, retrait et exécution physique/comptable atomique raccordés; CI 77e7bd8 : Shop 2 PostgreSQL réussi, QA isolée en échec sur mock 400/409 corrigé; classificateur de conflits P2010/40001 et P2010/40P01 partagé par récupération et destruction, nouvelle recette concurrente à certifier), le Design 2.0 et la certification finale restent bloquants.

> **Hotfix POS RETAIL #1210 (17/11/2026, v1.23.3 candidate, NON FUSIONNÉ)** : navigation Registre → validation assignée → émission → encaissement ciblé via les files existantes `/retail/invoices/workflow?view=approvals|issue` et `/retail/invoices?view=collections`. Chaque cible est vérifiée par boutique, identifiant, numéro, statut et capacité projetée par le serveur. La mutation Finance et sa révision restent inchangées ; la transition réussie seule n'autorise jamais l'étape suivante. Lecture bornée sans polling, aucune modification de route protégée ROUTES-05A. Voir [contrat / QA / OWNER_E2E](HOTFIX_1210_RETAIL_INVOICE_WORKFLOW_LINKS.md).

> **Hotfix Retail/Finance Design 2.0 #1208 (16/11/2026, v1.23.2 candidate, NON FUSIONNÉE)** : dans le registre POS, les factures `ISSUED/PARTIALLY_PAID/OVERDUE` avec solde ouvert proposent un deep link `RETAIL_POS?section=collections&siteId=...&invoiceId=...&invoiceNumber=...` exclusivement si la capacité boutique `COLLECT_PAYMENT` est effective. L'API de liste RETAIL racine conserve sa somme de contrôle ROUTES-05A : la caisse recherche par `q=invoiceNumber` sur la boutique autorisée et ne retient que l'enregistrement dont l'ID **et** le numéro correspondent ; le dialogue de paiement commun revérifie les droits sans poster ni encaisser sur simple navigation. Cinq modules Finance/Reports reçoivent une navigation intermodules filtrée par `resolveEnterpriseModuleAccess`, des contrôles UX compacts et des aides métier ; `REPORTS` corrige l'inclusion du dernier jour civil dans le fuseau de l'entreprise. Voir [contrat / QA / OWNER_E2E](HOTFIX_20261116_RETAIL_INVOICE_FINANCE_DESIGN2.md). Aucun changement Prisma ; CI et validation propriétaire requises avant merge, Production uniquement depuis `main`.

> **HEALTH-01 (#1146, 13/11/2026, NON FUSIONNÉ)** — sécurisation accès clinique Patients/Consultations; résultats laboratoire individuellement persistés par `HealthLabRequestItem.id` en transaction `Serializable`; tableau de bord Santé désormais basé sur l'endpoint privé `/api/enterprise/:organizationId/healthcare/dashboard` et agrégations des tables spécialisées; projections legacy nouvelles minimisées. Voir [runbook](HOTFIX_HEALTH_01_SECURITY_20261113.md). L'E2E propriétaire reste bloquant.

> **ROUTES-05A Retail (#1145, v1.17.2 candidat, NON LIVRÉ)** : 24 gestionnaires Retail inchangés derrière trois dispatchers bornés ; 871 → 850 fichiers routables, marge source effective 4 → 25 sous les règles CI existantes. Baseline livrée v1.17.1 / main / tag / Vercel READY vérifiée sur `101e903`. Tests HTTP sans navigateur, mesures de traces Next et limites des métriques fournisseur : [contrat et checklist](routing/ROUTES_05A_RETAIL.md). Aucun nouveau contrôle interactif navigateur ni déploiement manuel.

> **Hotfix Catalogue #1143 (v1.17.1 livrée par #1144)** : Release/tag/main et Vercel Production READY vérifiés sur `101e903abe2c8ce5f6c4428c1ee6315f2202cfe6`. Sur la base du routage fusionné #1136, `GET /api/enterprise/:organizationId/catalog/import?format=csv|xlsx` fournit des modèles tenant-scoped générés avec le contrat de colonnes canonique et ExcelJS. `POST` prévisualise 12 champs par ligne, avec recherche/filtre/pagination, rejette les doublons et revalide la création dans une transaction Serializable. Les exports génériques ne sont pas modifiés. Voir le [runbook historique](HOTFIX_CATALOG_ROUNDTRIP_PREVIEW_20261113.md).

> **ROUTES-01→04 (v1.17.0, livré par #1136)** : tag, Release et déploiement Vercel READY vérifiés sur `6fe0f09e7e406e46c51370ab22d8c88163208d3e` ; budget et rapport de routes, consolidation de 5 endpoints HIRMS + 4 exports Console + 24 endpoints Gaming (33 handlers inchangés), fusion de 14 wrappers Finance dans le resolver dynamique, ADR de séparation en plusieurs builds Vercel (non exécutée). Voir `docs/ROUTING_SCALABILITY_ROUTES_01_04.md`.

> **Reprise PR #1136** : validation exécutable des méthodes, identifiants, flux JSON/multipart et réponses des dispatchers ; rejet des segments HIRMS contenant un séparateur décodé ; SHA des handlers vérifiés via les filtres Git pour compatibilité Windows. Recette navigateur/HTTP isolée et protocole propriétaire : [E2E final](qa/PR_1136_OWNER_E2E.md). Aucun rapport automatique ne vaut « E2E final BON ».

> **Hotfix global outbox (13/11/2026 — v1.16.2, PR #1137 en validation, NON LIVRÉ)** : correction Prisma P2003 sur `POST /api/admin/broadcast` ; la file `EnterpriseDomainEvent` utilise l'organisation interne réelle `dtsc-internal` pour les jobs de diffusion et Web Push globaux. `organizationId NOT NULL`, la FK et l'unique composite Prisma restent inchangés. Migration additive CHECK, QA PostgreSQL dans les Quality Gates ; voir [runbook](HOTFIX_GLOBAL_OUTBOX_SCOPE_20261113.md). Aucun envoi réel ni E2E propriétaire validé à ce stade.

> **Fiscalité par juridiction (12/11/2026 — PR en validation, NON LIVRÉE)** : référentiel fiscal commun, modèles DGI vérifiés par juridiction, activation volontaire entreprise, moteur de sélection des taxes pour POS et factures clients, instantanés de taux et paramètres Finance en Administration entreprise. Documentation technique et E2E : [`docs/TAX_JURISDICTIONS_ENGINE.md`](TAX_JURISDICTIONS_ENGINE.md). Aucune conformité DEF/e-DEF n’est revendiquée ; aucune fusion avant E2E propriétaire BON.

> **Documentation publique #1099 (10/11/2026, candidat v1.8.0, NON LIVRÉ)** : `docs.dtsc-platform.com` est un nouveau host de lecture avec catalogue curé de guides FR/EN, deux audiences et un routage dédié vers `app/documentation/page.tsx`. **Accès complémentaire public natif : `dtsc-platform.com/documentation`**, accessible depuis le menu principal, le menu mobile et l’accueil ; navigation et recherche restent sur le host choisi. Les routes `/api/*` sont refusées sur le domaine Docs. Les API métiers internes restent privées ; aucun contrat API partenaire ni sandbox n’est annoncé. Gouvernance et audit de publication : [PUBLIC_DOCUMENTATION_PROGRAM.md](PUBLIC_DOCUMENTATION_PROGRAM.md).

> **Hotfix #1094 (candidat v1.7.4, 09/11/2026)** : `formatAccountingNarrative()` centralise le rendu FR/EN des seuls libellés générés automatiquement dans le grand livre, les écritures, traces et exports ; textes postés et montants restent immuables. Le registre global MCP inclut `PUBLIC_TIME`, `PUBLIC_FETCH` et `PUBLIC_BRAVE` avec `STDIO_BRIDGE` dédié : seul le serveur persistant exécute `uvx`/`npx`, Vercel n'exécute aucun subprocessus. Outils READ disponibles dans la Tool Gateway unique (si certifié), ordre prompt `time → brave → fetch`, sécurité URL/DNS/egress, quotas et audit. Tous les outils publics restent **DISABLED jusqu'au rapport de certification réseau réel**, à la présence des variables `MCP_PUBLIC_BRIDGE_URL`, `MCP_PUBLIC_BRIDGE_TOKEN` et `MCP_PUBLIC_BRIDGE_CERTIFIED=true` côté application. Le secret Brave appartient au runner. Détails et matrice E2E : [HOTFIX_1094_ACCOUNTING_MCP_RUNBOOK.md](HOTFIX_1094_ACCOUNTING_MCP_RUNBOOK.md).

> **Complément opérationnel #1091 :** `GET /api/enterprise/:organizationId/inventory-unvalued-receipts` retourne une file paginée et tenant-scoped des mouvements entrants sans couche de coût. Le module `FINANCE_INVENTORY` présente un formulaire contrôlé de coût unitaire réel et de devise (attestation de justificatif), puis réutilise `POST /api/enterprise/:organizationId/stock-movements/:movementId/value-receipt`, avec rôle `FINANCE_INVENTORY.post`, valorisation idempotente et posting canonique. La quantité du stock ne bouge pas. Les opérateurs Retail limités à certaines boutiques ne peuvent pas consulter des coûts consolidés inter-sites.

> **Hotfix #1091 (09/11/2026, candidat v1.7.3)** : la liste `FINANCE_PAYMENTS` n'affirme plus une confirmation prête tant que `GET /api/enterprise/:organizationId/payments?recordId=:id` n'a pas exécuté une prévalidation read-only des droits, de la caisse, du solde facturé, du site, des couches de coûts des articles, de l'inventaire, des mappings, du journal et de la période financière. La confirmation transactionnelle sérialisable reste seule source de vérité. Les refus métier HTTP 409 exposent leur reasonCode traduit et sont audités. `linkedSalesInvoiceId` est dérivé de la proposition de paiement Retail ou des allocations de créance confirmées, jamais d'un numéro libre. L'aperçu A4 canonique de facture est maintenant disponible dans Paiements professionnels (tous statuts liés), Factures clients, Créances, Échéances (liste paginée et tranches d'âge) et En retard. `sales-invoices/:invoiceId/print?paymentId=:id` autorise un lecteur `FINANCE_PAYMENTS.view` uniquement si l'identité de la facture liée et son site sont revérifiés dans la même organisation. Aucun coût d'acquisition fictif n'est créé. QA et OWNER_E2E : [HOTFIX_1091_FINANCE_CONFIRMATION_INVOICE_PRINT.md](HOTFIX_1091_FINANCE_CONFIRMATION_INVOICE_PRINT.md). **Aucune fusion sans CI + E2E propriétaire ; Production depuis `main` uniquement.**

# DTSC Platform — Documentation technique

> **Hotfix #1088 — budgets, dépenses et règlements (09/11/2026, candidat v1.7.2)** : les lignes budgétaires reçoivent une imputation comptable et un compte financier prévisionnel facultatif, sans mouvement de caisse. Les dépenses portent leur bénéficiaire éventuel, leur échéance et leur modalité de règlement ; la charge directe approuvée se comptabilise via le registre canonique, tandis que les factures fournisseurs et flux stocks/actifs/taxes conservent leurs circuits spécialisés. Un nouvel `EnterprisePayment.paymentType=EXPENSE_SETTLEMENT`, tenant-scoped vers la dépense, permet règlements partiels, réservation du reste à payer, approbation et confirmation distinctes, écriture de liquidation et mouvement de trésorerie atomiques ; la charge n’est jamais repostée. Voir [contrat, guide utilisateur et recette #1088](HOTFIX_1088_FINANCE_BUDGET_EXPENSE_PAYMENT.md). **OWNER_E2E requis avant merge et Production depuis `main` uniquement.**

> **Hotfix #1086 — factures clients et POS (09/11/2026, candidat v1.7.1)** : un `EnterpriseSalesInvoice` RETAIL passe par le validateur `EnterpriseApproval` désigné dans la file POS « À valider par moi », puis le gérant `MANAGER` de la boutique concernée ou un titulaire du droit Finance de comptabilisation peut l'émettre. La transition d'émission, la créance et les écritures partagent une transaction Finance `Serializable` ; `RETAIL_POS` ne possède ni registre parallèle ni raccourci de remboursement. L'aperçu imprimable A4 de `FINANCE_RECEIVABLES` utilise la facture canonique pour **tous les secteurs**, et les factures provisoires restent explicitement marquées « non émises ». QA : `pnpm qa:hotfix-1086-invoice-workflow`, guide de recette : [HOTFIX_RETAIL_INVOICE_APPROVAL_1086_20261109.md](HOTFIX_RETAIL_INVOICE_APPROVAL_1086_20261109.md). **OWNER_E2E requis, aucune fusion/déploiement avant validation.**

> **Hotfix RETAIL — isolation du tableau de bord POS (08/11/2026, en attente E2E) :** les projections de catalogue, comptes, dépôts et historiques restent cacheables par entreprise, mais `getCommercialRetailDashboardRead` applique systématiquement la visibilité effective du collaborateur *après* lecture du cache et *avant* la réponse API. Sous `siteStaffIsolationEnabled`, les dépôts sont limités à ses sites autorisés, les comptes et sessions à `COLLECT_PAYMENT`, les ventes à `VIEW_SALES`, et les indicateurs de vente sont recomptés par boutique côté PostgreSQL via `getRetailMetricsByCurrency(..., siteIds)` — jamais à partir des totaux multi-boutiques en cache. L'administrateur/propriétaire conserve la vision consolidée ; un tenant historique sans isolation conserve son parcours. Vérification : `node scripts/qa-retail-pos-dashboard-site-isolation.mjs`. Contrat et E2E : [HOTFIX_RETAIL_POS_DASHBOARD_ISOLATION.md](HOTFIX_RETAIL_POS_DASHBOARD_ISOLATION.md).

> **Hotfix UI #1046 (08/11/2026, avant E2E) :** l'entrée `RETAIL_POS` est devenue un répertoire de 14 cartes : treize vues `?section=checkout|customers|sites|staff|invoices|offline|omnichannel|payments|equipment|readiness|activation|inventory|alerts` et la route commerciale existante `/RETAIL_POS/commercial` (prix, offres, retours), désormais placée dans `AppShell` et thémée DTSC 2.0. La route serveur conserve `resolveEnterpriseModuleAccess` et refuse les sous-vues réservées aux administrateurs pour un rôle non autorisé. Les prérequis Retail ciblent la sous-vue correspondante avant l'ancre historique. `AppShell.hideContextualBack` retire uniquement la bande générique des surfaces immersives POS et Collaborateurs (y compris Commercial) ; leur retour demeure embarqué dans l'en-tête, sans toucher à la navigation des autres modules. Les API de vente, client et messagerie sont inchangées. Voir [HOTFIX_1046_RETAIL_POS_COLLABORATORS_UI.md](HOTFIX_1046_RETAIL_POS_COLLABORATORS_UI.md).

> **RETAIL #1044 — activation administrée (08/11/2026, candidat v1.4.0) :** une nouvelle section **Shop → Mise en service & équipements → Activation des fonctionnalités avancées** pilote `siteStaffIsolationEnabled` et `invoiceCheckoutEnabled` par entreprise, dans cet ordre. `GET/POST /api/enterprise/:organizationId/retail/feature-activation` imposent membership owner/admin, module, same-origin, step-up récent MFA, prérequis Finance/équipe/dépôts, révision optimistic/transaction sérialisable et journal AuditLog atomique. Désactivation sécurisée (factures, retours, paiements, collaborateurs). Les deux flags restent OFF par défaut ; OWNER_E2E de #1044 indispensable avant merge. Contrat, parcours et risques : [HOTFIX_1044_RETAIL_FEATURE_ACTIVATION.md](HOTFIX_1044_RETAIL_FEATURE_ACTIVATION.md).

**Version :** Consolidation ERP + modules standards 8/8 + DTSC AI 08/08
**Version applicative :** `package.json` (SemVer ; la Release GitHub confirme seule une version livrée).
**Repository :** `Bandsman942/dtsc-platform`
**Production :** déploiement Vercel exclusivement depuis `main`

## 1. Objet

> **Retail #1042 tranche 46 (07/11/2026, pré-release) :** `lib/enterprise/retail/site-financial-report.ts` agrège exclusivement les lignes `EnterpriseJournalLine` des journaux `POSTED`/`REVERSED` liés aux comptes de résultat, par entreprise, `siteId`, devise fonctionnelle et période. `GET /api/enterprise/:organizationId/retail/site-overview` rend `postedLedger` par site et `unallocatedPostedLedger` séparé ; `postedLedgerScope=PROVISIONAL_POSTED_ONLY` et `financeMarginCertified=false` empêchent de confondre marges indicatives et résultat net certifié. Le calcul ne récupère ni coûts catalogue ni marges des factures Finance par soustraction arbitraire. QA : `scripts/qa-hotfix-1042-retail-site-ledger.mjs` et contre-épreuve PostgreSQL facture/avoir/retour. Rapprochement historique, exhaustivité de comptabilisation et exports PDF/XLSX nécessaires avant E16 et `OWNER_E2E` final ; aucun déploiement ou activation des flags.

> **Retail #1042 tranche 47 (07/11/2026, pré-release) :** `lib/enterprise/retail/site-financial-export.ts` construit le modèle d'export des écritures P&L postées, avec colonnes boutique/devise et les lignes sans site distinctes. `RetailSiteOverview` appelle les moteurs existants `downloadProfessionalXlsx` et `downloadProfessionalPdfV2` en affichant des boutons « provisoire » FR/EN. Aucune sommation inter-devises ni certification implicite ; PDF/XLSX à vérifier matériellement, et imputation historique à rapprocher avant signature E16.

> **Retail #1042 tranche 48 (08/11/2026, candidat) :** `EnterpriseRetailInvoiceReturnRefundLeg` référence avec des FK tenant-scoped chaque paiement Finance sortant d'un retour sur plusieurs comptes d'encaissement. La route de préparation garde `POST /api/enterprise/:organizationId/retail/invoices/:invoiceId/returns/:requestId/prepare` et exige le même `revision` et les mêmes permissions ; elle crée un paiement `PENDING_APPROVAL` par compte d'origine avec approbation assignée, un avoir unique et un lien par paiement. La route de liquidation `.../settle` conserve le step-up récent, revérifie toutes les approbations, les comptes/allocations et les montants dans une transaction `SERIALIZABLE`, puis inverse chaque allocation, comptabilise l'avoir unique, confirme tous les paiements et restitue le stock valorisé une seule fois. En cas d'échec, aucun paiement/avoir/mouvement ne doit subsister partiellement. Pour un retour historique à un seul paiement, le lien `refundPaymentId` reste autoritatif. Le GET de demandes renvoie désormais `paymentApprovalCount` et `paymentApprovalTotal`, et ne propose `canSettleFinance` qu'après approbation de tous les paiements. **Avant activation :** migration depuis base vide et base existante, E2E PostgreSQL multi-comptes, restauration de sauvegarde, recette E01–E19 et signature propriétaire restent obligatoires.

> **Correction CI Retail #1042 COGS (tranche 47) :** le classement des coûts des ventes utilise `EnterpriseLedgerAccount.accountSubtype=COST_OF_SALES` **ou** l'existence du mapping comptable canonique `EnterpriseAccountMapping.mappingKey=COST_OF_SALES` sur le compte de la ligne, en groupant par `a.id` pour éviter les faux positifs. La fixture PostgreSQL `SHOP2-COGS` n'a volontairement pas de sous-type ; tests automatiques et validation du cycle Finance/retour doivent confirmer son traitement.

> **SemVer #1037 (06/11/2026, candidate) :** adoption de `vMAJOR.MINOR.PATCH` pour la traçabilité de la plateforme entière, avec incrément obligatoire par PR, QA de version et GitHub Release seulement après Vercel Production réussi. Voir [versionnement et procédure de release](RELEASE_VERSIONING.md). Cette étape n'est pas considérée Production tant que les preuves CI/review/merge/déploiement ne sont pas disponibles.

> **Hotfix #1036 (06/11/2026, pré-release) :** palette des interfaces RH uniformisée sur la marque DTSC, couleurs sémantiques limitées aux statuts/alertes, i18n et QA visuelle. Voir [contrat RH](ERP_PROFESSIONAL_HR.md) et [design system](DTSC_FRONTEND_DESIGN_SYSTEM.md). OWNER_E2E et preuves CI requis avant Production. Le libre-service RH intègre désormais le rail de `TIME_ATTENDANCE` et les historiques paginés côté serveur ; `GET /api/enterprise/[organizationId]/my-hr` accepte `page`, `reportPage`, `clockPage` et `pageSize` (5–25), renvoie `payslipsPagination`, `reportsPagination`, `clockSessionsPagination` et `activeClockSession`, avec contrôles de session, organisation, accès module et `Cache-Control: private, no-store`. Les nouveaux champs sont additifs. Liaison depuis `app/enterprise-modules/page.tsx` et le workspace Paie par des CTA compacts, soit vers `TIME_ATTENDANCE?tab=SELF_SERVICE` si l'accès canonique le permet, soit vers la route personnelle indépendante `app/enterprise-modules/my-hr/page.tsx`. Dans le rail, liens locaux vers les quatre onglets de suivi ; les liens vers `HUMAN_RESOURCES` et `PAYROLL_OPERATIONS` proviennent exclusivement de `getEnterpriseNavigationModules` (RBAC, abonnement et restrictions).

Ce document est le point d’entrée technique de DTSC Platform. Les règles exécutables se trouvent dans les fichiers `AGENTS.md`. Les contrats détaillés restent dans les documents spécialisés du dossier `docs/`.

> **DTSC Payments — PAY-0 (#370/#371, 01/11/2026) :** [contrat d'architecture et de cutover](DTSC_PAYMENTS_ARCHITECTURE.md). Cartographie vérifiée des paiements SaaS (`Payment`/`Invoice`), de la trésorerie DTSC (`HrcfoExpense`/`FinancialAccount`) et des paiements ERP clients (`EnterprisePayment` et allocations). Contrôle documentaire : `pnpm qa:dtsc-payments-contract`. Cette étape ne change aucun paiement en production ; PAY-1 à PAY-9 restent à livrer et à valider.

> **Hotfix P0 Console Chrome (#1022, 03/11/2026, avant fusion) :** [diagnostic et recette propriétaire](HOTFIX_1022_CONSOLE_AUTO_RELOAD.md). Reprise PWA sans refresh inutile, expiration/navigation inter-produits dédupliquées, diagnostics opt-in sans données personnelles. OWNER_E2E obligatoire ; Production uniquement depuis `main`.

> **Hotfix P0 MFA/Chrome (#1026, 03/11/2026, avant fusion) :** [frontière de confiance et E2E Chrome mobile](HOTFIX_1026_CHROME_MFA_SESSION_LOOP.md). Le cookie signé sert au routage Edge, tandis que seule la validation serveur `getSession()` autorise Account à renvoyer vers Console ; les déconnexions inter-onglets sont revalidées avant navigation. Aucun changement MFA/RBAC ni Production sans OWNER_E2E.

> **Programme INFRA-MC (#891–#899, 21/10/2026) :** audit et ADR dans [`INFRA_MC_ARCHITECTURE_AUDIT.md`](INFRA_MC_ARCHITECTURE_AUDIT.md). Secours Vercel + autre cloud en **active-passive proposé, non approuvé**, sans activation ni certification. Production Vercel depuis `main` inchangée ; objectifs RPO/RTO, coût, régions et approbation à compléter.

La reprise durable des workflows (#813), les preuves d’effet, les états incertains
et les précautions de déploiement sont décrits dans [WORKFLOW_RUNTIME_RECOVERY.md](WORKFLOW_RUNTIME_RECOVERY.md).

Le lancement manuel transverse des workflows (#863) partage les prédicats ERP de sélection et de validation POST dans `lib/enterprise/workflows/manual-source-options.ts`. Les routes conservent la validation de membership, RBAC, module et entitlement ; les informations sur les objets non visibles ne sont pas divulguées. Les cinq templates Finance suivent uniquement une validation ERP canonique préexistante : aucune comptabilisation, confirmation ou clôture ne s’effectue automatiquement depuis Workflows. Voir [WORKFLOW_ERP_CONTRACTS.md](WORKFLOW_ERP_CONTRACTS.md) et la [checklist de recette](ENTERPRISE_WORKFLOW_ENGINE_QA_CHECKLIST.md).

La plateforme réunit : site public, compte/authentification, SaaS multi-entreprises, console interne DTSC, support, collaboration, ERP commun, extensions Health/Pharmacy, IA, PWA et notifications.

## 2. Stack

| Couche | Technologie |
|---|---|
| Framework | Next.js App Router 15 |
| Interface | React 19, TypeScript, Tailwind CSS |
| Validation | Zod |
| ORM | Prisma 6 multi-fichiers |
| Base | PostgreSQL |
| Hébergement | Vercel |
| Authentification | session serveur et cookie HTTP-only signé |
| QA | scripts Node dédiés, type-check, lint et build |

## 3. Produits et sous-domaines

```text
dtsc-platform.com          site public
account.dtsc-platform.com  compte et authentification
app.dtsc-platform.com      application SaaS
console.dtsc-platform.com  console interne DTSC
support.dtsc-platform.com  support client
```

Les helpers de domaine centralisent les URL. Le middleware protège les produits, exclut les assets et `/api/*` des réécritures, garde le fallback offline public et interdit l’exposition directe de la console dans l’application cliente.

## 4. Authentification et contexte

La session identifie l’utilisateur, le rôle global, le contexte actif et l’organisation active éventuelle.

- `DTSC_INTERNAL` : espace interne ;
- `ORGANIZATION` : entreprise cliente ;
- `GLOBAL_CLIENT` : compte client global.

Une URL, un body ou une clé étrangère fournie par le navigateur n’est jamais une preuve d’accès.

Un cookie HTTP-only correctement signé n'est pas non plus une preuve suffisante de session toujours active après révocation. Les pages de connexion Account qui veulent rediriger un utilisateur déjà authentifié doivent obtenir une session courante de `getSession()`, en respectant `reason=session-expired`. Le middleware ne déduit pas cette autorisation des seules claims Edge (hotfix #1026).

## 5. Isolation multi-tenant

### 5.1 Chemin critique Dashboard et AppShell

Le Dashboard conserve des données exactes et serveur comme autorité. Lorsqu’il a déjà calculé un compteur utilisé par l’AppShell, il peut transmettre cette valeur au shell afin d’éviter une seconde lecture identique ; les autres pages continuent à résoudre leurs compteurs normalement.

En contexte entreprise, la navigation ERP et l’accès Administration sont dérivés d’un même snapshot du résolveur d’accès canonique. Cette mutualisation n’introduit ni cache RBAC ni politique parallèle : membership, organisation, secteur, module, entitlement, dépendances et permissions restent évalués par `lib/enterprise/module-access.ts`.

L’observabilité SCALE-7 expose des classes d’âge **agrégées** pour les sessions PostgreSQL `idle in transaction` (<100 ms, ≥100 ms, ≥1 s) sans SQL, PID, tenant ni utilisateur. Ces classes servent uniquement au diagnostic ; la gate de certification reste strictement zéro session observée.

Toute requête métier vérifie :

```text
session
→ activeOrganizationId
→ membership actif
→ organisation CLIENT
→ module actif
→ entitlement
→ permission
→ visibilité de l’objet
```

Toutes les références structurantes sont revalidées dans le même `organizationId`. Les rôles globaux, un rôle `MANAGER` générique ou une relation active avec une entreprise ne donnent aucun accès implicite à la Finance d’un tenant.

### 5.2 Relations & avantages

Le module `RELATIONSHIP_BENEFITS` ajoute un catalogue d’avantages relationnels sans convertir un client externe en membre du tenant. Les 22 types de relation configurables possèdent un contrat explicite de capability, mais un avantage n’existe pour une personne que si le catalogue, l’audience/attribution et les règles serveur l’autorisent.

Le moteur canonique `lib/enterprise/relationship-benefits/enforcement.ts` évalue relation active et approuvée, entitlement, audience, rôle, attribution, dates, module cible, devise, montant minimum, conditions contrôlées, cumul et quotas. Le DSL de conditions est borné ; aucune condition JSON arbitraire n’est exécutée.

Les demandes génériques utilisent `EnterpriseRelationshipBenefitUsage`. Leur contrat public reste demande/approuvé/refusé/annulé : le navigateur ne peut ni fournir un contexte transactionnel faisant foi, ni forcer `CONSUMED`. Une demande sans cible transactionnelle peut rester request-only ; en revanche, toute `targetModuleCode` ou règle transactionnelle exige un adaptateur serveur certifié et est refusée à la configuration lorsqu’aucun adaptateur n’existe.

Pour `RETAIL_POS`, les remises en pourcentage/montant et prix fixes compatibles sont calculés dans le moteur de pricing Retail, revérifiés dans la transaction de vente puis inscrits dans le ledger avec `effectEntityType=EnterpriseRetailSale`. Le pricing preview utilisé par le POS expose le même total serveur avant encaissement. Les overrides manuels désactivent l’application automatique afin d’éviter un cumul ambigu.

Les promotions Retail restent dans `EnterpriseRetailPromotion`. Les points et avoirs restent détenus par `EnterpriseRetailLoyaltyAccount` et `EnterpriseRetailStoredValueAccount` ; aucun dual-write n’est effectué. Une annulation de ticket annule aussi l’usage automatique afin de restaurer le quota. Un replay idempotent d’un ticket déjà commis conserve les décisions, promotions et usages réellement persistés : un recalcul ultérieur ne peut pas rattacher un nouvel avantage au ticket historique.

**Contrat pré-release #908 — cashback** : un bénéfice `CASHBACK` actif en pourcentage, devise explicitée et cible `RETAIL_POS`, n'est attribué qu'après paiement d'une vente réelle liée à une relation consentie. La base de calcul est le montant net des seules lignes éligibles après remises. Une attribution crée un `EnterpriseRetailStoredValueEntry/EARN` et un usage `AUTO_RETAIL_CASHBACK` atomiquement. Le compte `STORE_CREDIT` est unique par organisation, tiers et devise grâce à `benefitScopeKey`, distinct du `lookupHash` aléatoire utilisé par les cartes-cadeaux. Le POS ne peut débiter ce compte que pour ce même client et cette devise. Les remboursements sur paiement d'origine reconstituent l'avoir ; les retours partiels renversent le cashback sur les lignes éligibles uniquement, et une dette négative bloque les futures consommations jusqu'à compensation. Les journaux débitent la dette d'avoir `CUSTOMER_ADVANCES` lors du paiement, et comptabilisent l'attribution `OPERATING_EXPENSE` / `CUSTOMER_ADVANCES` sans mouvement fictif de trésorerie. Les mappings comptables doivent être prêts avant activation. Cette évolution nécessite une migration additive et une vérification E2E isolée avant toute mise en service. Le crédit forfaitaire `CREDIT` reste hors scope.

**Contrat pré-release Retail #1042 — facturier et caissier multi-boutiques (tranches 3–4)** : la facture Finance `EnterpriseSalesInvoice` conserve seule le solde, le statut, l'émission et la créance ; `EnterpriseRetailInvoiceCheckout` lie cette facture au site, dépôt, lot et idempotency key sans ledger financier concurrent. `GET /api/enterprise/:organizationId/retail/invoices?page=&pageSize=&siteId=&status=` est paginé, affiche les références de sites/dépôts et les données de Finance, filtre les sites du collaborateur, interdit un filtre sur une boutique non assignée. `POST` accepte un panier Zod `{idempotencyKey,siteId,warehouseId,currencyCode,businessPartyId?,lines:[{catalogItemId,stockLotId?,quantity}]}` ; les prix et taxes sont exclusivement recalculés côté serveur. L'accès staff exige la double activation `settingsJson.siteStaffIsolationEnabled` et `settingsJson.invoiceCheckoutEnabled`, une affectation active avec `VIEW_SALES` puis `PREPARE_INVOICE` ; les propriétaires sont transversaux. Aucun contrôle d'activation n'est exposé en UI et le rollout reste OFF.

L'affectation Finance existante `allocateEnterprisePayment` vérifie, uniquement pour les factures liées à Retail, `COLLECT_PAYMENT` sur la boutique, un compte financier actif de même site/devise et une session de caisse de même site pour espèces ; la dernière allocation déclenche le mouvement de stock dans la même transaction sérialisable. Une insuffisance de stock annule toute l'allocation finale et les mouvements ; les paiements confirmés antérieurs conservent leur état dans Finance. Les autres factures Finance restent inchangées. L'interface `RetailInvoiceFlowWorkbench` FR/EN n'affiche la préparation qu'après activation et n'invente pas d'encaissement instantané ni d'approbation automatique. `POST /api/enterprise/:organizationId/retail/invoices/:invoiceId/transition` accepte soit `{action:"CANCEL",revision,reason}` (motif de 4–1000 caractères), soit `{action:"SUBMIT",revision,approverUserId,reason?}` (commentaire facultatif), uniquement en brouillon, avec permission boutique forcée, révision et audit ; `CANCEL` emploie la transition Finance canonique, `SUBMIT` l'approbation Finance assignée, avec conservation du contrôle d'auteur. `GET /api/enterprise/:organizationId/retail/invoices/approval-candidates?siteId=...` (accès `RETAIL_POS:read`, isolation `siteStaffIsolationEnabled` et `invoiceCheckoutEnabled`, réponse `{candidates,selfApprovalOverrideAvailable:false}`) ne retourne que les validateurs indépendants réellement autorisés à approuver en Finance. La soumission Retail limitée ne confère aucun droit `FINANCE_RECEIVABLES:submit` global ; le service Finance vérifie en transaction le lien Retail, le site autorisé et le validateur Finance ; les autres factures continuent leur chemin Finance normal. Erreurs 400/403/404/409/validation, cache no-store et contrôles same-origin sur mutations. L'approbation/émission et tous les remboursements restent exclusivement dans les workflows Finance. Les retours, la réserve de stock, les autres API Retail/ERP et l'E2E propriétaire restent **bloquants**. Documentation détaillée : `docs/HOTFIX_1042_RETAIL_CONFIGURABLE_MULTISTORE.md`.

Une révocation de relation coupe immédiatement les futures capacités ; l’historique d’usage n’est pas supprimé.

## 6. Registre canonique et maturité

Le registre canonique ERP définit les codes, statuts, routes, workspaces, permissions, dépendances, plans et QA des modules ERP. `EnterpriseModule` active un module pour un tenant, mais ne peut ouvrir un code absent, masqué ou non entitled.

Le registre canonique standard `lib/modules/standard-module-registry-data.json` décrit séparément les surfaces SaaS globales, entreprise standard, internes DTSC, Console, publiques, Account et Support. Une entrée standard qui consomme un moteur ERP déclare `erpDependencies` et ne devient jamais une seconde source de vérité.

La maturité commerciale est séparée du statut technique :

- `BACKEND_READY` ;
- `READ_ONLY_UI` ;
- `OPERATIONAL_UI` ;
- `PROFESSIONAL_READY` ;
- `COMMERCIAL_READY`.

Une promotion vers `COMMERCIAL_READY` exige une décision explicite du propriétaire après validation E2E authentifiée et Production stable. Les audits refusent toute promotion automatique des modules standards.

## 7. ERP commun

Le Core comprend : tiers, catalogue, sites/entrepôts, CRM, devis, contrats, commandes, livraisons, fournisseurs, achats, stock, RH/paie client, projets, temps, actifs, documents, workflows, rapports et IA.

Une source de vérité unique est conservée par domaine. Les anciens objets legacy restent en lecture seule lorsqu’une migration destructive n’est pas justifiée.

## 8. Finance opérationnelle — Itération 4

Modules dédiés :

- `FINANCE_OVERVIEW` ;
- `FINANCE_RECEIVABLES` ;
- `FINANCE_PAYABLES` ;
- `FINANCE_PAYMENTS` ;
- `FINANCE_TREASURY` ;
- `FINANCE_CASH` ;
- `FINANCE_BANK` ;
- `FINANCE_RECONCILIATION`.

Les factures, créances/dettes, paiements, allocations, comptes financiers, caisse, banque, transferts et rapprochements restent des objets distincts et durables.

Pour un financement vers une caisse, la référence de session est résolue depuis les sessions communes `OPEN` du compte financier exact et du même tenant. Le sélecteur Finance sépare désormais l’invite de sélection de l’état vide réel et ne pré-sélectionne automatiquement qu’un résultat unique non filtré ; la route de mutation revalide ensuite la session côté serveur avant toute écriture.

## 9. Comptabilité et Finance avancée — Itération 5

Modules dédiés :

- `FINANCE_ACCOUNTING` ;
- `FINANCE_TAX` ;
- `FINANCE_CLOSE` ;
- `FINANCE_STATEMENTS` ;
- `FINANCE_ASSETS` ;
- `FINANCE_INVENTORY`.

### 9.1 Moteur comptable unique

```text
événement métier validé
→ registre de posting allow-listé
→ règle et comptes actifs
→ période autorisée
→ clé d’idempotence
→ lot de comptabilisation
→ écriture
→ lignes
→ Σ débits = Σ crédits
```

`EnterpriseJournalEntry` et `EnterpriseJournalLine` sont l’unique grand livre commun. Une écriture `POSTED` est immuable. Une correction utilise une contrepassation liée ou une nouvelle écriture corrective.

### 9.2 Workspaces avancés

Le workspace Finance avancée expose :

- plan comptable et comptes ;
- exercices et périodes ;
- journaux et écritures ;
- grand livre et balance ;
- règles et anomalies ;
- codes et taux fiscaux ;
- checklist de clôture ;
- états dynamiques et versions publiées ;
- immobilisations et amortissements ;
- valorisation comptable du stock.

Les listes volumineuses sont paginées côté serveur. Les interfaces françaises n’affichent ni UUID, ni enum brute, ni type Prisma.

### 9.3 Périodes et clôture

- `OPEN` : opérations normales ;
- `SOFT_CLOSED` : ajustements contrôlés ;
- `CLOSED` : mutations normales bloquées ;
- `LOCKED` : réouverture standard interdite.

Une réouverture exige permission, motif, acteur indépendant et audit. Elle ne supprime aucune écriture ni version publiée.

### 9.4 Fiscalité

Les codes fiscaux utilisent des taux à date d’effet. Un changement de taux ne modifie jamais les transactions historiques. Le produit ne prétend pas automatiser une déclaration légale universelle.

### 9.5 États financiers

Un aperçu dynamique est recalculable. Une version publiée est horodatée, liée à ses paramètres, protégée par une empreinte et non modifiable.

### 9.6 Immobilisations

Un actif opérationnel devient une immobilisation uniquement après capitalisation contrôlée. La méthode actuellement exposée est l’amortissement linéaire mensuel, réellement supporté et idempotent.

### 9.7 Valorisation du stock

Le stock physique reste l’autorité des quantités. La Finance utilise les couches de coût moyen pondéré et les événements comptables. Une consultation de valorisation ne modifie jamais le stock physique.

## 10. Documents, commentaires et notifications

Les pièces financières utilisent le stockage privé et les liens structurels. Les commentaires restent distincts des décisions de workflow et sont modifiables seulement selon la politique d’auteur.

Les notifications utilisent des liens profonds vers le module, l’objet et la section utile. Le backend revalide toujours l’accès à la destination.

## 11. API et sécurité

**Abonnements SaaS — renouvellement entreprise (hotfix #1001).** Le client dispose d'un accès contextualisé au renouvellement depuis `/dashboard` et d'une section directe sur `/billing#renouvellement-entreprise` sans accordéon préalable. Le suivi du dernier ticket de renouvellement (statut, dates, résolution) est projeté depuis `SupportTicket` et non dupliqué dans un nouveau modèle. Seul le créateur accède à la conversation privée via le lien Support ciblé, indépendamment du fait que plusieurs administrateurs d'une même organisation puissent voir le statut de demande dans Facturation. Les routes de renouvellement conservent leur RBAC serveur, la déduplication et l'interdiction de prélèvement récurrent sans mandat. Détails, QA et rollback : `docs/SAAS_BILLING_TREASURY_HOTFIX_2026_11_01.md`.

Contrat général d’une route mutante :

```text
getSession
→ organisation et membership
→ module/entitlement
→ permission et objet
→ same-origin
→ Zod
→ await rateLimit
→ transaction Prisma
→ ApiLog
→ AuditLog
```

Règles : aucun IDOR, aucune référence inter-tenant, aucun secret côté client, aucun log de document complet, salaire individuel, compte bancaire complet ou donnée clinique.

Les codes d’erreur Finance sont transformés en messages métier actionnables sans perdre leur valeur d’observabilité.

**API partenaires (#1537).** Un partenaire est une identité `ApiPartner`, jamais une session : il présente une clé `Authorization: Bearer dtsc_<test|live>_…`, stockée hachée, et ne lit une organisation que par une autorisation `ApiPartnerGrant` active de cette organisation, du même environnement, pour une portée donnée à la fois par la clé et par l’établissement (`resolvePartnerOrganizationAccess`). Catalogue de portées fermé, en lecture, sans donnée clinique. Lot 1 (#1538) : modèle, clés et contrôles. Lot 2 (#1540) : socle `/api/v1` (`runPartnerRequest`), cookie refusé, erreurs problem+json, limite par clé fermée, `GET /api/v1/me`. Lot 3 (#1544) : consentement de l’établissement par son administrateur, portées selon le secteur, texte de consentement publié exigé. Lot 3b (#1550) : section « Accès partenaires » de l’administration entreprise. Détails : `docs/PARTNER_API.md`.

## 12. UI/UX

Primitives : `ModuleWorkspace`, `ModuleHeader`, `ModuleMetrics`, `ModuleToolbar`, `ModuleContent`, `ModuleSection`, `BusinessList`, `BusinessDetail`, `ContextActions`, `StatusBadge` et `EmptyState`.

Mobile : rail KPI horizontal local, `min-w-0`, aucun débordement global, champs à taille tactile, clavier numérique pour les montants, dialogs scrollables et formulaires utilisables à 320–412 px.

## 13. Prisma et migrations

- schéma multi-fichiers dans `prisma/` ;
- migrations historiques immuables ;
- évolutions additives privilégiées ;
- clés et index tenant-aware ;
- aucune suppression d’écriture, ligne, période utilisée, état publié, amortissement ou valorisation ;
- installation depuis une base vide obligatoire ;
- aucune dépendance cachée à un backfill manuel.

La fondation standard de l’itération 1 est statique et n’introduit aucune migration Prisma.

## 14. Audit d’intégrité

```bash
pnpm audit:financial-integrity -- --organization-id <id> --period-id <id> --json
```

Filtres supportés : organisation, période, plage de dates, journal, compte, JSON et fichier de sortie.

L’audit contrôle notamment : équilibre, lignes et en-têtes, sources, écritures sans lignes, balance, factures sans créance/dette, soldes incohérents, allocations excessives, périodes fermées, postings sectoriels dupliqués et contrepassations dupliquées.

Les sorties sont agrégées et ne réparent jamais silencieusement les données.

## 15. QA

Commandes principales :

```bash
pnpm prisma generate
pnpm type-check
pnpm lint
pnpm qa:regression
pnpm build
```

Fondations standards :

```bash
pnpm qa:standard-module-registry
pnpm qa:standard-module-navigation
pnpm qa:standard-module-routes
pnpm qa:standard-module-permissions
pnpm qa:standard-module-guides
pnpm qa:standard-module-language
pnpm qa:standard-module-mobile
pnpm qa:standard-module-multi-domain
pnpm qa:standard-module-readiness
pnpm qa:standard-modules-iteration-01
```

La CI démarre PostgreSQL, applique toutes les migrations depuis zéro, génère Prisma, exécute les audits, vérifie la parité Finance, le type-check, la régression incluant l’itération standard, le lint et le build.

## 16. CI/CD et Production

```text
branche feature
→ contrôles
→ Pull Request
→ GitHub Quality Gates
→ revue
→ merge dans main
→ prisma migrate deploy
→ pnpm build
→ Vercel Production
→ E2E manuels du propriétaire
```

Aucun `vercel deploy` ou `vercel --prod` n’est lancé depuis une branche. Les previews désactivées sont normales.

Après merge : vérifier SHA fusionné, SHA `main`, SHA Production, migrations, build, authentification, sélection du tenant, navigation, Finance, Health, Pharmacy, modules standards, PWA/Web Push, aliases, logs critiques et audits applicables.

## 17. Rollback

Le rollback est non destructif. Il peut masquer une action ou bloquer une route mutante tout en conservant les lectures et tout l’historique.

Il ne doit jamais supprimer, modifier ou recréer : écriture, ligne, contrepassation, période, état publié, amortissement, valorisation ou séquence.

Pour le registre standard, le rollback peut retirer une intégration de navigation ou déclasser honnêtement un statut, mais ne doit jamais promouvoir un module ni inventer une route de remplacement.

## 18. Documentation spécialisée

Références principales ERP :

- `docs/ERP_FINANCE_ARCHITECTURE.md`
- `docs/ERP_ACCOUNTING_MODEL.md`
- `docs/ERP_POSTING_RULES.md`
- `docs/ERP_FINANCIAL_SECURITY.md`
- `docs/ERP_ACCOUNTING_INTEGRITY_CONTROLS.md`

Références principales standards :

- `docs/STANDARD_MODULE_INVENTORY.md`
- `docs/STANDARD_MODULE_PROFESSIONAL_STANDARD.md`
- `docs/STANDARD_MODULE_DOMAIN_ARCHITECTURE.md`
- `docs/STANDARD_MODULE_NAVIGATION_CONTRACT.md`
- `docs/STANDARD_MODULE_PERMISSION_MODEL.md`
- `docs/STANDARD_MODULE_RESPONSIVE_CONTRACT.md`
- `docs/STANDARD_MODULE_ACCESSIBILITY_CONTRACT.md`
- `docs/STANDARD_MODULE_LANGUAGE_CONTRACT.md`
- `docs/STANDARD_MODULE_USER_GUIDES_INVENTORY.md`
- `docs/STANDARD_MODULE_USER_GUIDE_CONTRACT.md`
- `docs/STANDARD_MODULE_COMMERCIAL_READINESS.md`
- `docs/MANUAL_E2E_STANDARD_MODULES_ITERATION_01.md`

## 19. Contrôle des projections inter-modules ERP

La consolidation utilise l’outbox durable d’événements métier. Chaque consommateur reçoit un reçu `EnterpriseCrossModuleProjection` idempotent avec état de reprise, erreur et liens profonds exacts. Les extensions sectorielles continuent de référencer les objets communs Finance, stock et comptabilité.

## 20. Fondations des modules standards — Itération 1/8

### 20.1 Registre

Le registre standard couvre les modules non ERP sans modifier l’autorité du registre ERP. Il centralise code, labels, description, famille, domaine, statut, maturité, route, host, icône, ordre, politique d’accès, permissions, plan, abonnement, dépendances, guide, QA, aliases et routes legacy.

### 20.2 Navigation

`components/layout/nav-links.tsx` résout les surfaces globales depuis les métadonnées canoniques. Les traversées PUBLIC, APP, ACCOUNT, CONSOLE et SUPPORT passent par les helpers de domaine. Les shells partagés sont des exceptions explicites auditées, jamais des collisions silencieuses.

### 20.3 Accès et capacités

`resolveStandardModuleAccess` produit une décision structurée avec reason code, message, plan requis, dépendances manquantes et capacités. Cette décision de module précède les contrôles d’objet ; elle ne les remplace pas.

### 20.4 PWA, session et Web Push

Cette itération réutilise les contrats existants : cookie partagé contrôlé, redirection interne fiable, session inactive/révoquée, fallback offline public, absence de cache privé et Web Push conditionné par la configuration serveur. Les comportements navigateur restent dans la checklist E2E manuelle.

### 20.5 Maturité

Aucune promotion vers `COMMERCIAL_READY` n’est réalisée. Les guides absents, routes BETA et validations navigateur restent des écarts visibles dans les audits et les inventaires.

**Tests E2E manuels préparés — validation du propriétaire en attente**

## Modules standards — Itération 03 : collaboration

La collaboration utilise `CollaborationGroup` comme agrégat canonique pour les conversations directes et de groupe. `directKey` garantit l’unicité par contexte. Les messages utilisent `clientMessageId`, lectures persistées, réactions, pièces jointes privées et modération auditée.

Les appels réutilisent LiveKit et `CollaborationGroupCall`. Les transitions, l’expiration de sonnerie et les durées sont décidées côté serveur. Les annonces utilisent une audience serveur et des commentaires paginés. Voir les documents `STANDARD_COLLABORATION_*`, `STANDARD_CALLS_*`, `STANDARD_ANNOUNCEMENTS_MODEL.md` et `STANDARD_MODERATION_MODEL.md`.

## 21. Modules standards — Itération 04 : coordination du travail

### 21.1 Calendrier agrégé

`/api/calendar/unified` agrège les événements autorisés de la période visible : calendrier, tâches, demandes, validations, réunions, instances de workflow et documents à échéance. Chaque entrée conserve `sourceType`, `sourceId`, le contexte, le fuseau et un lien profond. Une projection calendrier liée adopte la clé de l'objet canonique, puis la projection source la remplace dans la déduplication.

La plage est limitée à quatre-vingt-treize jours et chaque source est bornée. Le filtre temporel et la visibilité des workflows sont combinés dans des groupes `AND` distincts pour éviter qu'un `OR` n'en écrase un autre.

### 21.2 Coordination des tâches et demandes

Les extensions additives comprennent : checklists, dépendances, blocages et filtres personnels. La progression est calculée uniquement depuis une checklist réelle. Les dépendances sont tenant-scoped et les cycles sont refusés.

Les demandes disposent d'un cycle d'information, réponse, résolution, clôture et réouverture avec commentaires et événements. Les interfaces ouvrent l'objet exact depuis `?task=` et `?request=` après contrôle serveur.

### 21.3 Validations versionnées

Une validation conserve des versions de soumission et des décisions idempotentes. La correction exige un motif, la resoumission crée une nouvelle version et la délégation vérifie le membership du nouveau validateur. Les services métier existants restent responsables de la décision finale sur les achats, budgets, dépenses et autres sources.

### 21.4 Réunions

L'ordre du jour, les versions de compte rendu et les liens réunion-tâche sont persistés. Une décision peut créer une vraie tâche par la route dédiée. Les appels réutilisent Collaboration ; aucun second moteur audio/vidéo n'est créé.

### 21.5 Workflows

Le moteur `EnterpriseWorkflow*` existant reste canonique : définitions, versions, étapes, transitions, instances, tentatives idempotentes, événements et outbox. Une instance reste liée à sa version d'origine. Les reprises temporelles peuvent être projetées dans le Calendrier.

### 21.6 Documents

Les documents utilisent `EnterpriseDocument`, `EnterpriseDocumentVersion`, les accès privés, le stockage signé et `EnterpriseEntityLink`. L'itération 04 ne crée ni table de fichiers ni table de liens concurrente. Les listes chargent les métadonnées et demandent les fichiers à la demande.

### 21.7 QA et documentation

Les scripts `qa:standard-*` de l'itération 04 convergent vers `scripts/qa-standard-work-coordination-checks.mjs` et sont inclus dans `qa:regression`. Les modèles détaillés, la matrice de permissions, les liens profonds, les notifications, les neuf guides et le plan E2E sont référencés par `docs/STANDARD_MODULE_ITERATION_04_AUDIT.md`.

La PR peut viser `PROFESSIONAL_READY` uniquement après Quality Gates, revue, fusion et vérification Production. `COMMERCIAL_READY` reste interdit sans E2E explicite du propriétaire.

**Tests E2E manuels préparés — validation du propriétaire en attente**
## Itération 05 — Couche IA gouvernée

La couche `lib/ai/` fournit types, catalogue, classification, abstraction fournisseur, orchestration/fallback, erreurs stables, prompts versionnés, registre d’outils, i18n des erreurs, coûts et observabilité. Les routes existantes `/api/chat/v2` et `/api/enterprise/ai/chat` l’utilisent sans recréer leurs historiques. La migration `20260804173000_standard_ai_governance_iteration_05` ajoute les appels modèle et les preuves/transitions de maturité, plus les métadonnées linguistiques de connaissance. La console `/admin/erp-readiness` devient la surface canonique ERP + standards en matrice/Kanban.

### DTSC AI 00/08 — Policy Governance

Le Policy Engine `lib/ai/policy.ts` rend opposables avant provider le contexte, le plan effectif résolu côté serveur, les capacités requises, la fenêtre de contexte et la classification des données. Un provider inconnu est considéré externe jusqu'à certification ; `SECRET` n'est jamais transmis à un provider externe et les classifications sensibles externes sont refusées par défaut.

### DTSC AI 01/08 — Provider abstraction et streaming normalisé

AI01 découple le runtime applicatif des événements natifs OpenAI Responses. `lib/ai/provider.ts` devient la façade canonique d'adapters ; `lib/ai/providers/openai-responses.ts` contient le transport HTTP/SSE et traduit les événements natifs vers `AiProviderEvent` (`TEXT_DELTA`, `TOOL_CALL_DELTA`, `TOOL_CALL_COMPLETED`, `USAGE`, `COMPLETED`, `ERROR`). `lib/ai/stream.ts` consomme uniquement ce contrat normalisé.

Les protocoles `OPENAI_CHAT_COMPLETIONS` et `OPENROUTER_CHAT_COMPLETIONS` sont préparés dans le type et le catalogue, mais restent fail-closed tant qu'un adapter certifié n'est pas livré. OpenRouter n'est donc pas activé par AI01.

La cancellation est propagée au reader provider. Un flux qui se termine sans `COMPLETED` devient `STREAM_INTERRUPTED`; un événement provider `ERROR` arrête le flux amont. La migration additive `20260810065000_ai_provider_attempt_observability` introduit `AiProviderAttempt` pour tracer l'ordre, le provider/modèle, le statut, le reason code et la durée de chaque tentative sans prompt, message ou secret. `AiModelCall` reste l'unité applicative de consommation ; plusieurs tentatives techniques ne créent pas un double comptage quota/coût.

Les gates `qa-standard-ai-provider-adapters`, `qa-standard-ai-normalized-stream`, `qa-standard-ai-stream-cancellation` et `qa-standard-ai-provider-attempts` sont raccordées à l'agrégateur de l'itération 05 et doivent rester vertes avec AI00, la régression ERP, type-check, lint, migrations et build.

### DTSC AI 02/08 — OpenRouter et modèles certifiés

AI02 rend `OPENROUTER_CHAT_COMPLETIONS` exécutable derrière la façade AI01 sans modifier l'autorité AI00. `lib/ai/providers/openrouter-chat-completions.ts` normalise texte, outils, usage, erreurs et cancellation dans `AiProviderEvent`.

OpenRouter n'est jamais une source de vérité de catalogue : aucun modèle n'est activé par défaut et `AI_OPENROUTER_CERTIFIED_MODELS_JSON` est la seule allow-list OpenRouter. Le catalogue générique ne peut pas injecter de modèle OpenRouter, une certification exige une version explicite et ne peut pas écraser un code modèle DTSC existant.

Chaque requête OpenRouter impose `allow_fallbacks:false`, `data_collection:"deny"` et `zdr:true`. Les fallbacks restent donc décidés et audités par DTSC, et l'accès à un modèle reste soumis au plan, au contexte, aux capacités et à la politique de données. Le script `scripts/ai/audit-openrouter-catalog.mjs` compare les modèles certifiés au catalogue ZDR compatible en lecture seule ; il n'active ni ne modifie aucun modèle.

**Hotfix P0 #963 (30/10/2026, pré-release) :** `google/gemini-2.5-flash` est encore annoncé dans le catalogue OpenRouter général, mais absent de `/models?zdr=true` le jour du diagnostic. Sa certification historique est révoquée dans `lib/ai/catalog.ts` sans désactiver ZDR. Le portefeuille de sept modèles candidats est versionné dans `config/ai/openrouter-certified-models-20261030.json` ; l'audit `node scripts/ai/audit-openrouter-catalog.mjs --catalog-file config/ai/openrouter-certified-models-20261030.json` vérifie leur présence ZDR et leurs capacités publiées. **Ce fichier n'est pas une seconde source de vérité runtime** : les modèles ne sont activés qu'après certification, OWNER_E2E, merge `main` et mise à jour contrôlée de `AI_OPENROUTER_CERTIFIED_MODELS_JSON` en Production.

Le health-check classe désormais les échecs par `contextCode` et `taskType`, ne pénalise pas un provider pour un schéma d'outil invalide et préserve les tentatives réussies dont `reasonCode` est NULL. Les sélecteurs Chatbot/Entreprise et `/api/models` appliquent le plan effectif et les désactivations administrateur. Les préférences historiques révoquées reviennent à Auto sans lever la politique. Le transport OpenAI Responses tolère les paramètres d'outils optionnels (`strict:false`) ; la validation Zod, RBAC et les confirmations côté serveur restent obligatoires. Voir `docs/HOTFIX_963_OPENROUTER_AI_RECOVERY.md`.

`/api/models` expose uniquement les modèles déjà filtrés par le runtime, avec des métadonnées non sensibles de profil/certification. Les gates AI02 contrôlent l'adapter, la certification, les fallbacks inter-provider, le statut externe par défaut et la parité UI/runtime. Aucun changement Prisma n'est introduit par AI02.

## Modules standards — Itération 06 — Gouvernance d’entreprise (2026-08-05)

L’itération 06 professionnalise Budgets, Rapports et Administration entreprise sans dupliquer les moteurs ERP. Les budgets utilisent des versions additives, scénarios, gel, prévisions et alertes ; les métriques communes sont définies dans `lib/enterprise/reporting/metric-registry.ts`. L’administration ajoute rôles d’organisation, simulation de permissions, politiques de sécurité, protection du dernier administrateur, hiérarchie des départements et audit enrichi. La migration `20260805003000_standard_enterprise_governance_iteration_06` est additive. Les guides natifs sont dans `lib/user-guides/iteration06-guides.ts` et la QA agrégée est `pnpm qa:standard-modules-iteration-06`.

## Console DTSC — professionnalisation Itération 07

La Console globale utilise désormais des routes canoniques sous `/admin`, des datasets paginés dans `lib/console`, des capacités serveur explicites, des guides natifs et des audits dédiés. Les synchronisations financières ont été retirées du rendu. Voir `docs/STANDARD_DTSC_CONSOLE_ARCHITECTURE.md` et les contrats Console associés.

## Remédiation E2E itération 7 v3 — contrats transverses

### Progression opérationnelle

`lib/operational-progress.ts` centralise le calcul de progression et les gardes de clôture. Les routes de statut et de checklist ne font plus confiance à une valeur de progression saisie par le client. Les tâches COO liées à une opération et les éléments `OperationalChecklistItem` sont agrégés dans la même règle déterministe.

### Quotas IA et facturation

`lib/billing/ai-usage-limits.ts` résout le plan actif selon le contexte organisationnel ou personnel. `lib/billing/entitlements.ts` projette les champs administrables du plan vers les limites de l’Assistant IA entreprise. Le catalogue initial est défini une seule fois dans `config/billing-plans.bootstrap.json`; les modifications ultérieures restent versionnées en base.

### Actions flottantes

`FloatingActionHubProvider` fournit un registre client global. Les modules enregistrent une définition d’action au lieu de monter leur propre bouton fixe. Le hub rend une seule commande avec tri, safe area, fermeture avant navigation et actions mobiles conditionnelles.

### Guides et i18n

`scripts/audit-user-guide-contract.mjs` valide la structure et les fonctionnalités documentées. `scripts/audit-iteration-07-i18n-contract.mjs` contrôle les parcours corrigés et compare l’application à `config/i18n-hardcoded-baseline.json`; le nombre de libellés probables codés en dur ne peut plus augmenter sans correction explicite.

## Delivery Governance v1

Le workflow officiel est défini dans `docs/DELIVERY_GOVERNANCE.md`. Les agents suivent `docs/AGENT_DELIVERY_RUNBOOK.md`; le rapport du vendredi suit `docs/WEEKLY_DELIVERY_REPORT_CONTRACT.md`. Les checks canoniques requis sont `Delivery governance`, `Quality` et `Migration`. Vercel publie nativement le statut `Production` sur GitHub ; seule sa réussite autorise la GitHub Release.

## DTSC AI — RAG V2 / Knowledge Engine (AI05)

AI05 conserve PostgreSQL/pgvector et les modèles documentaires existants comme sources de vérité, sans index parallèle. Les embeddings passent désormais par `lib/ai/embeddings.ts`, avec identité provider/modèle/dimension/version et batch borné. Les index historiques restent explicitement `legacy-openai-1536-v1` jusqu’à réindexation contrôlée.

Les uploads personnels et Enterprise persistent stockage + texte extrait, retournent `202 PROCESSING`, puis terminent l’indexation avec `after()`. Les insertions de chunks sont idempotentes via SHA-256 + `indexVersion`. Le retrieval Enterprise filtre tenant, statut, archive, confidentialité, secteur/module et compatibilité d’index avant un ranking hybride pgvector + PostgreSQL lexical, puis un reranking optionnel avec fallback déterministe.

Les classifications RAG sélectionnées (dont `HEALTH_SENSITIVE`, `HR_SENSITIVE`, `FINANCIAL_SENSITIVE`, `LEGAL_SENSITIVE`) sont fusionnées avec celles du Context Engine avant passage au Policy Router. Aucun reindex global automatique n’est autorisé en Production ; le planificateur `scripts/ai/plan-rag-reindex.mjs` est dry-run et borné.

Documentation canonique : `docs/STANDARD_AI_KNOWLEDGE_RAG_ARCHITECTURE.md`, `docs/STANDARD_AI_EMBEDDING_INDEXING.md` et `docs/STANDARD_AI_DATA_CLASSIFICATION.md`.

## AI06 — DTSC Tool Gateway

AI06 introduces the canonical Tool Gateway on top of `lib/ai/tool-registry.ts`. Certified tools require an explicit registry definition, runtime Zod schemas, an explicit executor and centralized authorization. Pharmacy READ tools are migrated behind the Gateway; private support-ticket and DTSC-contact-email actions are mutations requiring a turn-bound structural confirmation.

The additive migration `20260810002000_ai_tool_gateway_confirmation_idempotency` creates `AiToolConfirmation` and `AiToolExecution`. Idempotency is protected by a unique database scope key and an atomic `ON CONFLICT ... DO NOTHING RETURNING id` execution claim. Pending confirmations expose only sanitized previews to the browser. The canonical Prisma representation lives in `prisma/standard-ai-governance.prisma`, consistent with the repository's multi-file Prisma schema.

Dedicated AI06 QA covers runtime registry integrity, authorization, structural confirmation, idempotency, tenant isolation and private-action bypass prevention. The five official package commands are `qa:standard-ai-tool-runtime`, `qa:standard-ai-tool-authorization`, `qa:standard-ai-tool-confirmation`, `qa:standard-ai-tool-idempotency-runtime` and `qa:standard-ai-tool-tenant-isolation`.

## Annexe — DTSC AI 08/08 : Agent Runtime contrôlé

AI08 complète la chaîne Standard AI sans créer de routeur, moteur d’outils ou mémoire conversationnelle parallèle :

```text
Conversation canonique
→ Assistant Runtime / Context Engine / CAG / RAG
→ Policy Router
→ provider certifié
→ structured tool proposal
→ DTSC Tool Gateway
→ résultat audité et traité comme donnée non fiable
→ continuation bornée
→ réponse finale ou suspension/arrêt contrôlé
```

### Sources de vérité

- `lib/ai/agent/*` : policy de run, runtime interactif, persistance, outils, turns et reprise ;
- `AiAgentRun` / `AiAgentStep` : état, plafonds, étapes, outils, provider/modèle, usage, coût, durée et reason codes ;
- `routeAiStream()` : autorité unique de routage provider/modèle/policy ;
- `executeAiTool()` : autorité unique d’exécution outil ;
- `AiToolConfirmation` / `AiToolExecution` : confirmation structurelle et idempotence ;
- `Conversation` / `Message` et `EnterpriseAiConversation` / `EnterpriseAiMessage` : mémoires conversationnelles existantes.

Aucun prompt complet, copie de conversation ou chaîne de pensée privée n’est ajouté aux modèles Agent.

### Surfaces

- `POST /api/chat/agent` : Agent Chatbot global opt-in ;
- `POST /api/enterprise/ai/agent` : Agent Entreprise opt-in ;
- `GET /api/ai/agent/context` : contexte actif minimal dérivé de la session ;
- `GET /api/ai/agent/runs/:id` : statut sûr ;
- `POST /api/ai/agent/runs/:id/cancel` : cancellation ;
- `POST /api/ai/agent/runs/:id/resume` : reprise canonique ;
- `components/chat/ai-agent-run-dock.tsx` : UX commune FR/EN/mobile du mode Agent.

Les routes historiques `/api/chat/v2` et `/api/enterprise/ai/chat` restent indépendantes. Le mode Agent est donc un opt-in produit et non un remplacement implicite du chat existant.

### Budgets, confirmations et sécurité

Chaque run reçoit des plafonds serveur `maxSteps`, `maxToolCalls`, `maxTokens`, `maxEstimatedCost`, `maxDurationMs`, `allowedToolModes` et `allowedToolCodes`. Une demande client ne peut jamais les augmenter.

Une mutation nécessitant confirmation suspend le run en `WAITING_CONFIRMATION`. Après confirmation structurelle réussie, le Tool Gateway produit l’exécution canonique et le run passe `READY_TO_RESUME`. La reprise recharge le résultat côté serveur, revalide tenant, droits, plan, quotas et classifications, puis claim atomiquement le même run. Un refus clôt le run suspendu avec `CONFIRMATION_CANCELLED`.

`SENSITIVE_MUTATE` n’est pas exposé. Pour Health, Finance, RH et Legal sensibles, l’Agent reste limité à READ/PREPARE et les workflows métier canoniques conservent l’autorité finale.

### MCP et Durable Agent

AI08 peut orchestrer uniquement les outils MCP READ déjà certifiés et projetés dans le Tool Gateway. Discovery distante, ressources ou prompts MCP ne deviennent jamais une permission ou une instruction système. `SECRET` ne sort pas vers MCP/provider externe.

La classe `DURABLE` reste réservée mais inactive. DTSC ne simule pas un agent background par une requête HTTP longue ; tout raccord durable futur doit réutiliser une infrastructure de worker réellement persistante et disposer de ses propres contrats/QA.

### Observabilité et UX

L’interface affiche uniquement l’état sûr du run : progression, outils, plafonds, tokens, coût estimé, confirmations, reason codes, annulation et reprise. Elle n’affiche ni prompts, ni arguments bruts, ni raisonnement privé.

Les traces provider (`AiProviderAttempt`), appels modèle (`AiModelCall`), exécutions outil (`AiToolExecution`), audits MCP et runs/steps Agent restent complémentaires afin de conserver la provenance sans double comptage fonctionnel.

### Validation et maturité

Les gates AI08 couvrent runtime/confidentialité, budgets, confirmation, reprise, UX FR/EN/mobile, idempotence, cancellation, isolation tenant et domaines sensibles. Elles sont intégrées à la régression Standard AI.

`COMMERCIAL_READY` reste interdit sans preuve sur le SHA `main` réellement déployé en Production : E2E Chatbot Agent, Assistant Entreprise, CAG+RAG, OpenRouter/fallback, READ, PREPARE, MUTATE confirmé/repris, MCP READ réellement configuré, cancellation et refus sensitive/cross-tenant.

Documents détaillés :

- `docs/STANDARD_AI_AGENT_RUNTIME.md` ;
- `docs/STANDARD_AI_AGENT_RUNBOOK.md` ;
- `docs/STANDARD_AI_TOOL_GATEWAY.md` ;
- `docs/STANDARD_AI_MCP_ARCHITECTURE.md` ;
- `docs/STANDARD_AI_ORCHESTRATION_ARCHITECTURE.md` ;
- `docs/STANDARD_AI_OBSERVABILITY_MODEL.md` ;
- `docs/user-guides/AI_AGENT_MODE_FR.md` ;
- `docs/user-guides/AI_AGENT_MODE_EN.md`.

## SCALE-7 — staged capacity certification

Issue #360 introduces a manual k6 certification harness for 500 / 1,000 / 2,500 / 5,000 simultaneous users. The workflow is never triggered automatically, uses at least two authenticated load-test tenants, samples the protected CTO observability endpoint, enforces tenant-isolation probes and archives sanitized GitHub Actions evidence. Versioned summaries in `data/scalability/scale7-certifications.json` are exposed separately from live telemetry in Administration DTSC → CTO → Scalabilité. Stage/profile progression is fail-closed; a higher stage cannot run before the prior stage has archived PASS evidence.

## Hotfix #756 — financements communs

Le domaine Finance commun inclut désormais `EnterpriseFundingOperation` pour les apports en capital, avances d'associés et emprunts reçus. Le service `lib/enterprise/accounting/funding-service.ts` orchestre approbation, confirmation, trésorerie, caisse et posting dans une transaction sérialisable. Les routes `funding-operations` sont protégées par `FINANCE_TREASURY`, same-origin, validation Zod, rate limit et audit via les primitives Finance communes.

L'interface Trésorerie expose un onglet **Financements** construit sur les sélecteurs de références canoniques ; les validations transversales présentent et ouvrent l'opération précise. Les erreurs sont traduites et orientées action. Les rapports comptables continuent à dériver le chiffre d'affaires uniquement des écritures de produits `POSTED` : les événements de financement utilisent `EQUITY_CAPITAL`, `BORROWINGS` ou un compte de passif explicite, jamais un mapping de revenu.

## Hotfix #758 — convergence UI/Backend ERP

Le shell ERP commun ne rend plus le bloc décoratif « Accès et responsabilités ». Les permissions restent autoritaires côté serveur.

Comptabilité réutilise désormais un contrat unique entre création, liste compacte, détail et actions :
- `label` persistant sur exercices/périodes ;
- capabilities serveur sur Plan/Compte/Exercice/Période/Journal/Règle ;
- menu contextuel `…` pour les actions globales autorisées ;
- règles OHADA affichées à partir des mappings sémantiques installés ;
- règles personnalisées créées via `EnterpriseAccountMapping` scoped par `chartId`.

Les plein-écrans ERP Gaming mutables audités suivent le même contrat de menu contextuel pour les actions globales.

## WF-01 — Contrats ERP des workflows (#814)

Le catalogue et la publication utilisent `getWorkflowContractReadiness`. La présence de `adapter.createApproval` correspond à une fonction de création réellement déléguée au service métier ; elle n’est jamais déduite d’une capacité générale de Finance. Les champs conditionnels ont un type unique dans l’adaptateur. Le choix post-action recharge l’objet, vérifie son identité, son tenant et une révision au moins égale à celle observée après effet. Référence : [contrats, inventaire et preuves](WORKFLOW_ERP_CONTRACTS.md).


## WF-02 — RBAC/entitlements du moteur de workflows (#815)

Les opérations du module WORKFLOWS exigent le membership CLIENT actif, le module activé et son entitlement canonique. L’accès au module source ERP est vérifié à la route et l’acteur d’exécution est revalidé à l’exécution ; MANAGER n’est pas administrateur implicite. Les métriques de runs partagent exactement le prédicat de visibilité des listes. Voir [WORKFLOW_SECURITY_POLICY.md](WORKFLOW_SECURITY_POLICY.md) pour les routes, matrices, critères E2E, cas de révocation et rollback.


### WF-03 — Publication transactionnelle et démarrage manuel (#816)

La définition de workflow après première publication conserve son contrat de déclenchement : `updateWorkflowDefinition` refuse atomiquement les modifications des champs comportementaux hors `status=DRAFT`. Le token de revue couvre également `allowManualStart`, `singleActiveRun`, `currentVersionId` et le statut ; la publication revalide le token dans une transaction PostgreSQL `SERIALIZABLE` sur les données du graphe. La concurrence échoue explicitement sans publier un état non revu.

Le catalogue Activités filtre `EnterpriseWorkflowDefinition.status=ACTIVE` et une version `PUBLISHED` ; les entrées héritées ne sont pas exécutées. Le GET `/api/enterprise/:organizationId/workflow-runs/sources?definitionId=...` propose au maximum 50 identifiants métier par type certifié, avec noms et statuts, selon tenant, permission WORKFLOWS et module ERP, sans montants ni données privées. Le POST `/workflow-runs/start` revalide l’existence et la visibilité d’un même objet pour l’acteur, même avec un ID falsifié. Les exécutions se chargent par pages de 20 et peuvent être consultées par `runId` sous contrôle du backend. Pas de changement de schéma Prisma ni de secrets.


### WF-04 — Exploitation et latences bornées (#817)

La route sécurisée des exécutions Workflows réutilise son prédicat tenant + droits de membre + modules ERP pour les mesures statistiques. `observability` détaille échantillonnage (`sampledAt`, `windowDays=30`, `sampleLimit=500`, `capped`), latences `p50/p95/p99` calculées à partir des run COMPLETED/REJECTED avec dates fiables, et ancienneté des runs WAITING/BLOCKED selon `updatedAt`. Ces chiffres sont des échantillons, jamais une facturation ou un SLA exhaustif. Un compteur manquant vaut `null`, pas 0. Le worker interne compte en plus les leases `PROCESSING` expirées, sans exposer de payload. Référence : `docs/WORKFLOW_OPERATIONS_RUNBOOK.md`. Aucun changement Prisma.


### WF-05 — Fondations de projection visuelle (#818, SPIKE)

`visual-projection.ts` transforme uniquement `WorkflowVersionInput` vers nœuds/arêtes d'interface et sauvegarde des coordonnées bornées sous `visual.node.{code}.{x|y}` dans `configurationJson`. Ce code est pur : aucun moteur d'exécution, mutation, token, nouvelle table ou connecteur. Le test `qa-workflow-visual-roundtrip` couvre dix nœuds, branches et sauvegarde sans perte. Un composant React/SVG de studio interactif est intégré sur la branche PR #836 : déplacement (pointer/keyboard), connexion de nœuds avec outcome typé, édition des libellés, zoom, liste mobile accessible, undo/redo bornés, et sauvegarde des coordonnées par le même PATCH/version. Le composant ne publie ni n'exécute jamais un workflow. #816/#817 sont fusionnés ; **QA navigateur et OWNER_E2E #818 demeurent indispensables avant merge/Production**. Voir [WORKFLOW_VISUAL_EDITOR_ADR.md](WORKFLOW_VISUAL_EDITOR_ADR.md).


#### WF-05 — Conflits sur la sauvegarde du studio

La route PATCH de version attend `editToken` (hash SHA-256 du graphe serveur) et `saveWorkflowVersion` compare le snapshot canonique sous verrou `FOR UPDATE` de `EnterpriseWorkflowVersion` avant toute suppression/recréation d'étapes. Le service conserve l'appel interne sans token pour les templates/fixtures, alors que le PATCH public refuse l'absence de token. Un éditeur périmé reçoit HTTP 409 `WORKFLOW_DRAFT_CONFLICT`; le brouillon local n'est pas écrasé. Cette solution n'ajoute ni seconde table de révision ni migration. Tests : `qa-workflow-818-concurrency.mjs` et `qa-workflow-818-visual-roundtrip.mjs`.


### WF-06A — Planification horaire non activée (#837, parent #819)

Le module `lib/enterprise/workflows/advanced-schedule.ts` propose un calcul strict des occurrences DAILY/WEEKLY en fuseau IANA et des clés SHA-256 tenant/schedule/version/date locale. Politique DST : saut de date quand heure inexistante, premier instant uniquement lors de l'heure répétée, fenêtre de 35 jours. Aucune route, table, worker ni capacité d'exécution est activée dans cette tranche. La garantie transactionnelle d'unicité des occurrences est un prérequis explicite avant activation ; voir [WORKFLOW_ADVANCED_RUNTIME_RFC.md](WORKFLOW_ADVANCED_RUNTIME_RFC.md).


### WF-06B — Conditions composites / projection typée (#839, parent #819)

Le module expérimental `lib/enterprise/workflows/advanced-data.ts` fournit un arbre AND/OR borné et une projection typée de variables sous **double contrôle** : champ déclaré par l'adapter et champ explicitement autorisé pour lecture par le contexte tenant/acteur/module. Les prédicats réutilisent `workflowConditionError` / `evaluateWorkflowCondition` ; toutes les branches sont validées avant court-circuit. Pas de nouvelle route, aucun trigger, aucune variable injectée dans le runtime V1 et aucune migration ; détail de sécurité : [WORKFLOW_TYPED_DATA_RFC.md](WORKFLOW_TYPED_DATA_RFC.md).


### WF-06S1 — Ledger durable d'occurrences (inactif, #841)

Deux nouveaux modèles `EnterpriseWorkflowSchedule` et `EnterpriseWorkflowScheduleOccurrence` portent des contraintes d'intégrité tenant/définition/version et l'unicité des reçus par date/heure locale, en complément de la clé SHA-256 WF-06A. Le service interne `reserveDueStagedWorkflowOccurrence` ne réserve que des horaires STAGED explicitement référencés (statut DISABLED par défaut), sans run, outbox, API ni worker actif : `FOR UPDATE SKIP LOCKED`, transaction unique d'insertion du reçu et progression CAS du curseur. Les droits, quotas, source métier et démarrage d'une exécution sont reportés à WF-06S2 ; voir [WORKFLOW_SCHEDULE_LEDGER_ADR.md](WORKFLOW_SCHEDULE_LEDGER_ADR.md).

La fiche détaillée d'une définition Workflow (#863) est désormais rendue en vue plein écran client via un portail contrôlé, plutôt qu'en colonne intégrée à la liste. Son état est local au workspace, son scroll n'affecte pas le document, le focus retourne au déclencheur, et les sous-dialogues restent régis par la primitive de dialogue standard. Ce changement est purement UI : aucune mutation de données ni nouvelle permission.


## Hotfix #965 — Gouvernance IA centralisée et assistant public multi-modèles (2026-10-30)

La politique `AiPlatformRuntimePolicy` reste l'autorité globale révisionnée; elle inclut désormais un profil `assistantSettings` borné et validé côté serveur (culture générale du chatbot, guidance par surface, modèles publics ordonnés et maximum de lectures Agent). L'API admin `GET/PATCH /api/admin/ai/policy` reste sous `CONSOLE_AI_READ/MANAGE`, same-origin et révision optimiste, avec historique et audit. Le frontend Console affiche des contrôles réels FR/EN; les prochains tours relisent les réglages sans rebuild, mais aucun changement ne peut accorder des permissions, contourner ZDR ou augmenter les plafonds serveur.

Le chatbot et le Mode Agent général utilisent `PERSONAL` (pas de CAG ni RAG d'entreprise). L'assistant entreprise garde le contexte tenant et les contrôles d'accès. L'agent d'analyse de risque limite le nombre de lectures et réserve un tour pour synthétiser les résultats réellement reçus. L'assistant public de landing consomme `listAvailableAiModels` et `createProviderEventStream` avec paramètres `PUBLIC/STARTER`, sélection interne ordonnée et restrictions runtime, sans identité utilisateur fictive ni lecture de ressources privées. Sa qualification de prospect nécessite une confirmation textuelle dans l'échange et une validation Zod, sans assimilation à une preuve d'identité anonyme. Voir `docs/HOTFIX_965_UNIFIED_AI_GOVERNANCE.md`.


## Hotfix RH #1028 — Dossiers, organisation et révisions contractuelles (en validation)

Les dossiers `EnterpriseEmployee` restent canoniques et indépendants de l'identité globale DTSC. Une fiche RH détaillée paginée renvoie les valeurs autorisées de l'employé, l'organisation et les comptes/liens des modules RH, Temps, Paie, Projets et Actifs selon le résolveur d'accès de chaque module. Le montant salarial et les notes RH privées ne sont transmis qu'à un gestionnaire `HUMAN_RESOURCES:manage`. La route de liste conserve la pagination serveur et permet la consultation des dossiers archivés uniquement avec ce droit.

Les commandes `PATCH /api/enterprise/:organizationId/employees/:employeeId`, `DELETE` (archivage), et `POST /employees/:employeeId/restore` vérifient révision, références tenant-scoped, rôles, same-origin, Zod, rate limit et audit minimal. L'édition ne lie pas silencieusement un compte utilisateur. L'archivage est réversible et protège les contrats/validations et subordonnés actifs.

La modification préapprobation d'`EnterpriseEmploymentContract` garde sa garde `revision`, mais écrit maintenant un snapshot immuable `EnterpriseEmploymentContractRevision` dans la même transaction, après update conditionnel. Les contrats actifs restent versionnés séparément via `versionNumber` et `supersedesContractId`. La lecture paginée `GET /employment-contracts/:contractId/revisions` exige `HUMAN_RESOURCES:manage`.

Voir [détail, critères QA et rollback](HOTFIX_1028_RH_DOSSIERS_CONTRACTS_ORGANISATION.md). L'issue #1029 couvrira ensuite l'accès salarié personnel, les PDF de bulletins privés, les pointages serveur et les rapports de travail ; ces fonctionnalités ne sont pas certifiées par #1028.


## Hotfix RH #1029 — self-service salarié paie / temps

L'espace personnel s'appuie sur l'association explicite `EnterpriseEmployee.organizationMemberId` avec un membership DTSC actif. `GET /my-hr` retourne seulement les bulletins `EnterprisePayslip` des runs de paie approuvés du salarié, ses rapports `EnterpriseTimesheet` et ses pointages `EnterpriseWorkClockSession`. Les PDF sont générés côté serveur et auditables, sans présumer d'un décaissement. Les mutations exigent `TIME_ATTENDANCE:submit`, même origine, limitation de fréquence, objet appartenant à l'employé et, pour les rapports, approbateur indépendant. La migration additive `20261105210000_employee_work_clock_sessions` assure une seule session ouverte par salarié au niveau PostgreSQL ; la paie et le calendrier existants ne sont pas dupliqués. Les registres entreprise des cycles de paie, timesheets et présences sont désormais limités selon la permission et/ou l'objet. Documentation et E2E : [HOTFIX_1029_RH_SELF_SERVICE_PAYSLIPS_CLOCK_REPORTS.md](HOTFIX_1029_RH_SELF_SERVICE_PAYSLIPS_CLOCK_REPORTS.md).

La capacité SELF de #1029 se fonde sur le plan et les modules activés, le membership actif et le dossier salarié lié. Elle ne confère jamais les permissions positionnelles `enterprise.payroll.view` ou les lectures RH d'entreprise. `GET /my-hr/approvers` sélectionne des validateurs indépendants ayant `TIME_ATTENDANCE:approve`. Le composant personnel est disponible dans le hub ERP, même quand les modules de gestion RH ne sont pas navigables pour le salarié.


### Hotfix RH #1028 — archive/restauration des contrats (tranche 2)
Les contrats `EnterpriseEmploymentContract` exposent deux mutations contrôlées sur les endpoints `DELETE /api/enterprise/:organizationId/employment-contracts/:contractId` et `POST /api/enterprise/:organizationId/employment-contracts/:contractId/restore`. La mutation est exclusivement logique (`archivedAt`) et atomique avec les approbations à révoquer ; aucun bulletin ou ancien contrat n'est effacé. Le registre standard exclut les archives et `GET /employment-contracts?archived=1` exige `HUMAN_RESOURCES:manage`. Le client affiche bascule courants/archives, actions par objet et états FR/EN. Référence de QA et de recette : `docs/HOTFIX_1028_RH_CONTRACT_ARCHIVE_PHASE2.md`. Les référentiels Organisation restent à livrer séparément.


### RH Design 2.0 — Organisation canonique #1034 (tranche 3, en PR)
- La section RH Organisation ne duplique ni `EnterpriseDepartment` ni `EnterprisePosition`. Elle charge les données administratives uniquement dans le sous-onglet Organisation et seulement après un `canManageOrganization` résolu par `ADMIN_DASHBOARD:manage` côté serveur.
- Les panneaux canoniques `EnterpriseAdministrationDepartmentsPanel` et `EnterprisePositionsGuidedPanel` sont réemployés sans autre route mutante ; sauvegardes suivies d’un rafraîchissement ciblé côté RH, tout en conservant le comportement historique de l’administration.
- Les utilisateurs RH sans gestion de l’administration restent en lecture seule. Les listes personnelles RH ne gagnent aucun droit de lecture de l’annuaire ; les réponses de sélecteurs sont `private, no-store`.
- QA `scripts/qa-hotfix-1034-hr-organization.mjs` et documentation `docs/HOTFIX_1034_RH_ORGANISATION_CANONIQUE.md`. Aucun changement Prisma/env. CI et E2E humain requis avant merge.

### Retail #1042 — frontières multi-boutiques de la tranche 14 (PR #1043 en brouillon)

Les anciennes routes `GET /warehouses`, `/storage-locations`, `/retail/sales`, `/retail/returns`, `/retail/sales/:saleId/returns`, `/retail/refund-accounts` et `/retail/sales/:saleId/receipt` appliquent des filtres serveur sur les boutiques affectées, lorsque `siteStaffIsolationEnabled` est activé. Les compteurs et métriques utilisent les mêmes restrictions. `MANAGE_STOCK` est vérifié dans les transactions des services de dépôts/emplacements, réservations et réceptions. Les retours POS exigent `VIEW_SALES` pour créer, `COLLECT_PAYMENT` pour décider et `MANAGE_STOCK` en cas de remise en stock ; le remboursement financier ne peut utiliser un compte d'une autre boutique. L'accès métier général du module et son audit restent obligatoires. Le rejeu d'une clé d'idempotence n'autorise ni l'accès à une autre boutique ni le recyclage d'une clé pour un autre objet.

Les flags `siteStaffIsolationEnabled` et `invoiceCheckoutEnabled` sont toujours OFF et sans commutateur client. La validation des transactions concurrentes sur vrai PostgreSQL et les tests authentifiés multi-boutiques/mobile restent obligatoires. La tranche 14 ne constitue pas une implémentation des avoirs et remboursements sur la nouvelle source de factures Finance Retail. Voir `HOTFIX_1042_RETAIL_CONFIGURABLE_MULTISTORE.md` pour la recette et le rollback.

**Complément tranche 15 (PR #1043, pré-release)** : la préparation de facture Retail ne retourne jamais un document idempotent avant vérification serveur du droit `PREPARE_INVOICE` sur la boutique d'origine, avec affectation active exigée y compris après révocation. Les conflits transactionnels `P2034` sont repris de manière bornée autour de la transaction sérialisable ; le rejeu n'émet pas une deuxième facture Finance. Contrats simulés ajoutés ; PostgreSQL concurrent réel, avoirs et remboursement des factures Finance restent non certifiés. Flags OFF, aucune fusion/Production sans OWNER_E2E.

**Complément Retail #1042 tranche 16 (PR #1043, pré-release)** : `proposeRetailInvoicePayment` encapsule sa transaction sérialisable Finance/Retail dans `withRetailTransactionRetry` pour reprendre jusqu'à trois conflits `P2034`. Les droits `COLLECT_PAYMENT`, les affectations, les comptes/sessions de caisse, le reliquat et l'idempotence sont revérifiés dans chaque nouvelle transaction. La QA dédiée simule les retries et leur épuisement, sans démontrer encore la concurrence PostgreSQL réelle. Les remboursements de facture Finance, le rapport par site, les tests multi-rôles et la recette OWNER_E2E restent à livrer ; pas d'activation des flags ni de fusion.


**Complément Retail #1042 tranche 17 (pré-release)** : Finance rejette `EnterpriseSalesCreditNote` sur une facture possédant `EnterpriseRetailInvoiceCheckout`, via `RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED`, dans création, preflight et posting (service + orchestration). Tant que les mouvements compensatoires, l'avoir et le remboursement ne sont pas liés transactionnellement et validés par des acteurs distincts, un avoir Finance direct pourrait laisser une réservation de stock orpheline. Ce garde n'est pas un parcours de retour fonctionnel ; interdiction de lever les flags. La QA simule le refus et le maintien du chemin Finance non Retail.

**Complément Retail #1042 tranche 18 (PR #1043, pré-release)** : la Quality Gate fournit un PostgreSQL `pgvector/pgvector:pg16` jetable et exécute `qa-hotfix-1042-retail-postgres-serialization.mjs` après migrations. Cette QA démontre la sémantique du retry transactionnel sous un conflit PostgreSQL SERIALIZABLE réel, mais ne couvre pas encore les transactions métier concurrentes ni les retours, remboursements et validations multi-rôles. Le script refuse les environnements hors base éphémère `dtsc_quality_test` et nettoie sa table d'essai.

**Complément Retail #1042 tranche 19 (pré-release)** : `GET /retail/site-overview` conserve sa restriction propriétaire/admin et ajoute `financeInvoices` avec agrégation SQL par `EnterpriseRetailInvoiceCheckout.siteId` et `EnterpriseSalesInvoice.currencyCode` sur la date d'émission. Les champs `issuedTotal`, `allocatedToDate` et `outstandingToDate` ne sont pas des encaissements de période ni une marge comptable ; la vue Design 2.0 FR/EN les affiche séparément des tickets POS. Les exports et le résultat net par site doivent s'appuyer sur les écritures POSTED avec dimensions et historique FX, non sur cette vue opérationnelle.

**Complément Retail #1042 tranche 39 (pré-release)** : lorsque `siteStaffIsolationEnabled` est actif, les routes ERP historiques `GET /sites`, `/warehouses`, `/storage-locations`, `/stock-movements` n'exposent que les ressources des boutiques affectées, avec métriques également filtrées. Les mutations de sites sont interdites au personnel isolé, même s'il détient des droits généraux `SITES_WAREHOUSES`. Pour `POST/PATCH /warehouses`, `POST/PATCH /storage-locations` et `POST /stock-movements`, un collaborateur doit disposer simultanément du droit du module ERP et de `MANAGE_STOCK` sur la boutique cible. `POST /stock-transfers` contrôle le site source ; la décision exige `AUTHORIZE_TRANSFER` sur la source, et la réception `MANAGE_STOCK` sur la destination. Les administrateurs/propriétaires et les entreprises dont le flag reste OFF conservent leur parcours existant. Les rejets utilisent `RETAIL_SITE_ACCESS_DENIED` (HTTP 403), sans fuite d'identité d'un site distant. Le test navigateur en PostgreSQL utilise deux boutiques et un manager B doté de permissions ERP générales pour détecter un contournement. **Ne pas déployer ni activer les flags avant la recette propriétaire**.

**Complément Retail #1042 tranche 40 (pré-release)** : `POST /inventory-counts`, `POST /stock-adjustments` et les deux endpoints `/decision` passent par `requireRetailWarehouseCapability`. La résolution du dépôt impose l'appartenance à l'entreprise et, avec le flag d'isolation actif, un `MANAGE_STOCK` explicite pour la boutique concernée. Les décisions continuent d'exiger la capacité `manage` ERP et les contraintes d'approbation indépendante des services d'inventaire. Aucun changement fonctionnel pour les entreprises dont le flag demeure OFF, aucun contournement autorisé avant l'E2E propriétaire.

**Complément Retail #1042 tranche 42 (pré-release)** : dans `trialBalance`, l'agrégation des lignes comptables s'effectue désormais depuis une sous-requête limitée par jointure interne aux pièces `POSTED/REVERSED` et à `accountingDate` dans la période. La requête historique filtrait la seconde jointure externe seulement, mais conservait les lignes `DRAFT` dans `SUM(l.debit/credit)` ; ce défaut impactait la balance et les états de résultat/ bilan dérivés. Aucun historique n'est modifié, seul le calcul des états est rectifié. La certification du résultat net Retail par site exigera toujours un plan de rapprochement des lignes sans `siteId` et des exports explicites, sans interpolation de coûts.

**Complément Retail #1042 tranche 44 (pré-release)** : les constructeurs canoniques de posting conservent désormais le `siteId` authentique sur chaque ligne de vente Finance associée à un `EnterpriseRetailInvoiceCheckout`, d'avoir associé, de coût d'inventaire/reversement issu du dépôt du mouvement et de dépense liée à un site. Les factures Finance sans checkout restent sans dimension de boutique plutôt que d'être imputées artificiellement. Le navigateur PostgreSQL vérifie la boutique des lignes de vente/COGS `POSTED`. Les anciennes écritures sans dimension ne sont **pas** réécrites, et un rapport Retail ne peut pas revendiquer un résultat net certifié avant reconciliation des dimensions, taxes/FX et exports.

**Complément Retail #1042 tranche 20 (PR #1043, pré-release)** : les deux méthodes canoniques d'inversion des allocations Finance refusent désormais, lorsqu'une facture possède un `EnterpriseRetailInvoiceCheckout`, un remboursement absent, issu d'un autre client ou d'une autre devise, ou débité d'un compte actif non attribué à la boutique émettrice. Le contrôle transactionnel est également appliqué à la confirmation de trésorerie sur l'ID de facture conservé dans l'événement `REFUND_FINANCIAL_INVERSE_READY`. Les factures Finance non Retail restent inchangées. Erreurs typées `RETAIL_INVOICE_REFUND_PAYMENT_REQUIRED`, `RETAIL_INVOICE_REFUND_CUSTOMER_CURRENCY_MISMATCH` et `RETAIL_INVOICE_REFUND_ACCOUNT_SITE_MISMATCH` (HTTP 409, message métier). Contrat `scripts/qa-hotfix-1042-retail-invoice-refund-scope.mjs` branché aux Quality Gates, sans migration ni activation des flags. Il reste à développer le parcours Retail complet de retour par ligne, inspection/stock, approbation Finance et avoir, avec E2E PostgreSQL réel avant OWNER_E2E.


**Complément Retail #1042 tranche 20 (pré-release)** : `retailFinanceReadSiteScope` restreint la lecture Finance à une liste de sites lorsqu'un utilisateur est affecté comme collaborateur Retail et que l'isolation de site est active ; les affectations révoquées ne donnent pas accès aux autres boutiques. `GET /sales-invoices` filtre la relation 1:1 `retailCheckout` ; `GET /payments` filtre les comptes du site, les propositions liées au checkout et tous les agrégats. Finance-only conserve sa portée Finance originale, tandis qu'aucun droit Finance supplémentaire n'est concédé aux facturiers/caissiers. Cette tranche ne certifie ni les écritures, ni l'export, ni le circuit de retour Finance.


**Complément Retail #1042 tranche 21 (pré-release)** : `GET /receivables` utilise `retailFinanceReadSiteScope(..., VIEW_SALES)` pour filtrer les créances Finance adossées aux factures `EnterpriseRetailInvoiceCheckout` dans le listing et les agrégats `openByCurrency`/`overdueByCurrency`, avant pagination. Les autres créances restent soumises aux autorisations Finance préexistantes. Ce correctif ne constitue pas une revue complète des vues Finance ni des exports.

**Complément Retail #1042 tranche 22 (travail local non publié)** : les retours idempotents et confirmations de remboursement liés à `EnterpriseRetailInvoiceCheckout` vérifient désormais le périmètre de l'acteur Finance par `retailFinanceReadSiteScope(..., COLLECT_PAYMENT)` sous transaction. Un opérateur affecté à une boutique ne peut pas agir pour une autre, et une affectation révoquée ne redonne pas la portée globale ; les Finance-only sans affectation Retail conservent leur RBAC Finance. La QA négative couvre aussi le rejeu d'une confirmation déjà enregistrée. Ce garde ne constitue pas un circuit métier complet de retour/stock/avoir. La matrice `RETAIL_1042_CAHIER_ACCEPTANCE_MATRIX.md` reprend le cahier original de 22 pages, les 20 RG et huit décisions ; elle reste à certifier par E2E techniques et propriétaire.


**Retail #1042 tranche 23, sécurité des remboursements (candidat, PR brouillon)** : les helpers Finance de préparation d'avoir partiel/exact et de préparation de la contrepartie de remboursement appliquent le garde `EnterpriseRetailInvoiceCheckout` avec l'erreur 409 `RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED`, avant le retour idempotent. Un dossier Retail sans preuve canonique de retour + reprise de stock ne peut donc plus utiliser indirectement les circuits Pharmacy/Gaming pour émettre un avoir. Les dossiers Finance non Retail restent inchangés. QA `qa-hotfix-1042-retail-refund-credit-bypass.mjs` câblée à Quality Gates ; recette PostgreSQL multi-acteurs, workflow de retour, comptabilité et restauration en attente, flags OFF.


**Retail #1042 tranche 24, caisse multi-sites (PR brouillon)** : `openCashSession` vérifie que la boutique de la session provient du compte Finance, rejette les `siteId` contradictoires et applique `retailFinanceReadSiteScope(..., CLOSE_CASH)` à chaque ouverture quand le cloisonnement Retail est actif. Les listes de sessions Finance et Retail filtrent `siteId` côté SQL/Prisma ; les clôtures Retail revalident comptes et sites, y compris au rejeu idempotent et lors de la décision. Les comptes Finance-only et propriétaires gardent le RBAC Finance canonique. Les clôtures inter-boutiques et les sessions historiques sans site ne sont pas automatiquement corrigées : exigence de réconciliation documentée et de recette propriétaire. QA `scripts/qa-hotfix-1042-retail-cash-site.mjs` et Quality Gates ; pas de cutover Production.


**Retail #1042 tranche 25, demandes de retour sur factures (PR brouillon)** : extension du checkout de la facture unique Finance par un registre de demandes `EnterpriseRetailInvoiceReturnRequest` et ses lignes, avec FKs composites `(organizationId, checkoutId, checkoutLineId)`, montants `Decimal`, garde des quantités encore retournables, idempotence et transactions SERIALIZABLE. Les droits `REQUEST_INVOICE_RETURN` / `APPROVE_INVOICE_RETURN` sont personnalisables par boutique et aucun rôle non propriétaire ne les reçoit par défaut ; validation indépendante `FINANCE_RECEIVABLES:approve` obligatoire. Les API de liste/création/décision sont bornées, auditables et protégées. Cette tranche ne poste ni avoir, ni mouvement de stock, ni sortie de fonds : la réconciliation atomique reste à développer et l'E2E propriétaire n'est pas autorisé sur la base de cette seule tranche.

**Retail #1042 tranche 26, inspection séparée avant validation Finance (PR brouillon)** : `EnterpriseRetailInvoiceReturnRequest` conserve une preuve de réception/inspection (`inspectedByUserId`, date, notes), sans créer de mouvement de stock. Nouveau `POST .../returns/:requestId/inspection` avec révision, `receivedAndInspected`, notes, capacité `MANAGE_STOCK` du site et identité distincte du demandeur et de l'approbateur. Une approbation Finance n'est possible qu'après `INSPECTED` avec preuve valide, tandis qu'un rejet motivé peut stopper une demande non inspectée. Les retours inspectés réservent encore leurs quantités ; le nouveau statut conserve l'idempotence/transaction SERIALIZABLE. Migration additive et QA contractuelle, sans test E2E connecté ni changement de flags. Le règlement stock + avoir + remboursement via moteurs canoniques reste bloquant.

**Retail #1042 tranche 27, interface de retour (candidat)** : dialogue Design 2.0 responsive et localisé FR/EN dans le registre des factures Retail délivrées. Création détaillée depuis les lignes de la facture, quantités revérifiées par Finance au serveur, disposition du stock, motif obligatoire et choix d'un approbateur indépendant ; historique paginé des demandes et actions d'inspection/approbation/rejet visibles seulement pour les acteurs autorisés. Nouveau `GET /retail/invoices/return-approval-candidates?siteId=...` : session + module Retail POS + boutique active + `REQUEST_INVOICE_RETURN`, réponse privée `candidates` réduite aux membres d'entreprise actifs, différents du demandeur, avec `APPROVE_INVOICE_RETURN` boutique **et** `FINANCE_RECEIVABLES:approve` ; 400 site absent, 403 accès absent/flag désactivé, réponse sans cache. `GET .../returns` garde `VIEW_SALES`, pagination 25, et renvoie `canRequest`, `canInspect`, `canDecide` sans secrets d'idempotence ; `POST .../returns` exige lignes, motif, approbateur, clé stable ; inspection (`receivedAndInspected`, notes et revision) et décision (`revision`, décision et motif de refus obligatoire) conservent le serveur comme autorité. `APPROVED` signifie **demande approuvée sans avoir, stock ni remboursement** ; aucune permission ni migration implicite, flags OFF et toujours pas d'E2E métier final.

**Retail #1042 tranche 28, précision préalable au settlement (candidat)** : les quantités retournées sont strictement supérieures à zéro (contrat Zod et transaction Prisma `greaterThan(0)` ; `isPositive()` de Decimal peut inclure zéro). Les lignes remboursables sont réservées à deux décimales, compatibles avec `money()` du moteur commun des remboursements Finance. Calcul proportionnel en précision six décimales puis arrondi financier ; le dernier retour reprend le reliquat exact pour éviter les écarts de centimes. Une ligne historique non représentable à deux décimales ou un montant inférieur à la plus petite unité monétaire Finance est bloqué explicitement, sans backfill, décaissement ni mouvement de stock. Contrats couvrant 100,00 en trois fractions 33,33/33,33/33,34, les quantités nulles et les exceptions de précision. Les flags restent OFF : l'orchestration d'avoir, d'inversion d'allocations, de stock et de paiement reste à livrer et à certifier sur PostgreSQL réel.

**Retail #1042 tranche 29, préflight transactionnel Finance/Inventory (candidat)** : `lib/enterprise/retail/invoice-return-settlement-preflight.ts` expose uniquement `assertRetailInvoiceReturnSettlementReadinessTx(tx, organizationId, invoiceId, requestId)` aux futurs services serveur, sans API publique ni effet d'écriture. Contrôles : demande approuvée après inspection avec trois acteurs distincts, facture et créance Finance canoniques, montant et lignes strictement positifs et au centime exact, paiements sources actuellement confirmés/rapprochés et affectés au bon client/devise/tenant, origine des sorties physiques par facture, ligne, dépôt, article et lot, moins les quantités des retours déjà complétés. Une anomalie lève une erreur métier avant toute préparation. L'appelant doit rester authentifié, autorisé et revalider le préflight dans sa transaction verrouillée au moment du settlement ; cet outil n'est ni une autorisation de remboursement ni une mise en réserve de fonds. QA `qa-hotfix-1042-retail-return-settlement-preflight.mjs` sur Quality Gates ; pas de nouvelles écritures, de migrations ou de changement des flags. L'orchestration Finance/Inventory de liquidation reste P0.

**Retail #1042 tranche 30, invariants Decimal stricts sur Finance/Retail (candidat)** : `Prisma.Decimal.isPositive()` inclut zéro, donc ne doit pas servir à rejeter zéro ni à déclencher une écriture positive. Conversion explicite des gardes de Finance commun (paiements, remboursements, créances/dettes, journaux, soldes d'ouverture, immobilisations, trésorerie, financement, valorisation stock) et des services Retail/Inventaire concernés en `greaterThan(0)`. Le cas d'ouverture comptable unilatérale revient au comportement prévu, et les sorties de stock/réservations/fidélité/retours zéro sont ignorées ou refusées. Contrat `qa-hotfix-1042-finance-strict-positive.mjs` branché à Quality Gates : sémantique Decimal, vrais zéros, 0/100, 100/0 et refus 0/0. Aucun backfill des écritures historiques ni changement des politiques d'approbation, du flag ou du déploiement. Les flux sectoriels non Retail conservent leur QA dédiée et ne sont pas déclarés certifiés par ce seul garde.

**Retail #1042 tranche 31, provenance de stock des retours (candidat)** : une quantité retournée d'article inventorié est validée à trois décimales au plus en UI FR/EN et serveur avant création de la demande, conformément au type `Decimal(18,3)` de `EnterpriseStockMovement` ; les lignes sans inventaire conservent la précision de la facture. Le préflight `assertRetailInvoiceReturnSettlementReadinessTx` exige la somme des sorties originales égale à la ligne facturée et construit, sans écrire en base, un `stockSourcePlan` déterministe après déduction des quantités des demandes `COMPLETED`, par mouvement/lot/dépôt/emplacement et disposition. Il interdit ainsi de préparer un retour sur un double débit de stock ou une fraction physiquement irréalisable. Le plan doit être recalculé **dans la future transaction SERIALIZABLE de remboursement et de stock** ; aucun règlement ni E2E authentifié n'en résulte.

**Retail #1042 tranche 32, ventilation Finance des sources d'un retour (candidat)** : le même préflight produit un `financeSourcePlan` pour décomposer le montant à rembourser sur les affectations `CONFIRMED` d'origine, sélectionnées après contrôle du tiers, de la devise, du compte de la boutique, du sens et du statut du paiement. L'ordre `allocatedAt/id` garantit une répartition déterministe ; les allocations à plus de deux décimales sont refusées avant toute inversion. Sur le plan Inventaire, tous les mouvements d'origine d'une même ligne doivent provenir du même dépôt/article/lot que la facture Retail : un débit surnuméraire dans un dépôt inattendu invalide également le préflight. Les deux plans restent de **simples données de vérification sans écriture** ; seul le futur exécuteur atomique dans un contexte autorisé pourra les consommer.

**Retail #1042 tranche 33, composition transactionnelle des écritures Finance (candidat)** : `customer-refund-service.ts` conserve ses contrats historiques `reverseCustomerPaymentAllocationsForRefundAmount` et `confirmCustomerRefundPayment` comme wrappers de `prisma.$transaction(..., SERIALIZABLE)` ; leurs implémentations effectives sont accessibles via `reverseCustomerPaymentAllocationsForRefundAmountTx(tx, ...)` et `confirmCustomerRefundPaymentTx(tx, ...)`. Ces variantes conservent directement les gardes Finance de client/devise/compte/site, les inversions d'allocations et de journaux POSTED, la trésorerie/caisse et la consommation de la disponibilité de remboursement dans **le `tx` fourni**, sans transaction imbriquée. Elles ne créent pas elles-mêmes la preuve d'approbation, l'avoir ni les mouvements de retour. Il faut les composer avec les autres écritures dans un orchestrateur autorisé avant de déclarer un règlement Retail réalisé ; QA de composition et tests multi-acteurs PostgreSQL encore requis.

**Retail #1042 tranche 34, liquidation atomique des retours de facture (candidat, non certifié E2E)** : migration additive `20261107200000_retail_invoice_return_finance_binding`, colonnes FK tenant-aware de remboursement et d'avoir, ventilation HT/taxes des lignes et statuts `FINANCE_PENDING`/`COMPLETED` contrôlés. `prepareRetailInvoiceReturnFinance` prépare une paire canonique paiement sortant REFUND + avoir et leurs deux approbations Finance attribuées, sous une même transaction SERIALIZABLE ; aucun mouvement physique/comptable avant approbation indépendante. `settleRetailInvoiceReturnFinance` exige les deux validations et un liquidateur indépendant, vérifie de nouveau le plan Finance et Inventory, puis compose dans **un seul `tx`** l'inversion bornée des seules allocations originales du bon compte/site, le posting de l'avoir, les balances Finance, l'inverse prêt, le remboursement et la trésorerie, ainsi que les `RETURN_IN`/valorisations des seuls articles `RESTOCK`. `QUARANTINE`/`DISPOSE` restent hors du stock vendable. Les raccourcis Finance historiques contournant le retour sont refusés. `createRetailInvoiceReturnRequest` permet des retours ultérieurs d'une facture `CREDIT_NOTE` seulement si le solde est nul et le total payé + crédité correspond au montant initial. UI FR/EN de suivi des deux validations et de liquidation. Tests de contrats et type-check locaux, migration/QA PostgreSQL GitHub et E2E humain **encore à certifier** ; les deux flags Retail restent désactivés.

**Coût de sortie source des retours #1042** : `postPaidRetailInvoiceStockTx` appelle `valueRetailInvoiceFulfillmentIssueTx` pour chaque mouvement `SALE_FULFILLMENT` de source `EnterpriseSalesInvoice`, après mouvement physique et avant marquage de livraison, dans la transaction SERIALIZABLE de la dernière allocation Finance. L'adaptateur valide la source et sélectionne la devise de la couche de coût, puis comptabilise `ISSUE/POSTED` via `valueInventoryIssueTx`. Les retours `RESTOCK` référencent cet événement et ne créent jamais de coût fictif pour les anciennes sorties non valorisées. Un échec de couche, de configuration ou de journal annule l'allocation finale et le stock issu.

# Hotfix RETAIL multiboutique — onboarding et boutiques affectées (novembre 2026)

Les cartes `Configurer mes boutiques` et `Mes boutiques` dans `RETAIL_POS` utilisent la projection canonique `lib/enterprise/retail/multi-store-onboarding.ts` et la vue serveur `retail-multi-store-onboarding.tsx`. Chaque boutique suit ses entrepôts, sa caisse dans la devise de base, ses capacités de vente/facturation/encaissement et l'isolation active, avec liens vers les modules ERP sans duplication de tables. La vue du collaborateur ne liste que les affectations actives du compte connecté ; `siteId` est un choix d'interface qui ne contourne jamais la sélection filtrée côté serveur. Voir `docs/HOTFIX_RETAIL_MULTISTORE_ONBOARDING.md` et le test `scripts/qa-retail-multistore-onboarding.mjs`.

## Retail 1.6.0 — parcours multiboutique opérationnel guidé (hotfix)

L'assistant `RetailGuidedStoreSetup` crée `EnterpriseSite`, `EnterpriseWarehouse` et `EnterpriseFinancialAccount` par les routes métier canoniques et oriente vers les affectations, stocks, comptabilité et activation MFA existants. `getRetailMultiStoreOnboarding` projette huit critères indépendants par site (dont Finance/posting, catalogue et lignes de stock disponibles) sans stocker de statut concurrent ; les sites `STORE` sont prioritaires sur le siège, avec fallback legacy sans `STORE` cohérent dans le préflight `feature-activation`. `RetailMyStores` résout exclusivement les affectations actives et ne révèle les noms des caisses qu'aux collaborateurs habilités. La clôture multiboutique dispose de `GET .../retail/daily-close/summary?date=YYYY-MM-DD` : propriétaire/admin d'entreprise et module RETAIL_DAILY_CLOSE requis, consolidation SQL des compteurs de clôtures et lignes avec écart, par site/statut/date, filtrée par tenant et sans addition multidevise. Les créations de clôture transmettent explicitement le site et refusent les comptes de plusieurs boutiques, avec compatibilité signalée pour les anciennes caisses sans site et isolation OFF ; les listes filtrées restent assujetties à `retailFinanceReadSiteScope`. Contrat, données de test et script E2E : `docs/HOTFIX_RETAIL_GUIDED_MULTISTORE_2026.md`. Pas de nouveau modèle financier, pas de nouvelle migration, pas de contournement des contrôles Finance ni de fusion sans validation E2E du propriétaire.
> **Candidat #1097 (09/11/2026, v1.7.5, NON LIVRÉ) :** les 5 outils de culture générale restent sous le Tool Gateway DTSC, mais Time et Brave passent à `mcp-handler` Streamable HTTP sur Vercel, avec authentification bearer par route et API Brave officielle ; Fetch seul demeure en stdio dans un conteneur Fly.io sécurisé par egress nftables. Certifications et sondes individuelles, flags par serveur et quota/audit canonique ; aucun changement de données ERP/comptabilité. [Architecture, variables Production, QA, rollback](HOTFIX_1097_HYBRID_MCP_RUNBOOK.md). Aucune certification live ou E2E propriétaire déclarée à ce stade.
> **RETAIL #1105 (10/11/2026, candidat v1.9.0, NON LIVRÉ)** : pilotage exécutif SHOP avec agrégats décimaux par entreprise/boutique/devise, sources Finance (factures, règlements, créances, dépenses, grand livre), POS historique, Mobile Money, Télécom, trésorerie et alertes inventaire, sans addition de devises ni double comptage des encaissements. `GET /api/enterprise/:id/retail/site-overview` reste protégé OWNER/ADMIN et contrôle indépendamment les entitlements sectoriels ; les écritures non attribuées restent dans le consolidé global, mais pas dans les détails magasin. `POST .../site-overview/report` enregistre une projection snapshot versionnée dans `EnterpriseReport` (lecture/exports par le module Rapports selon son RBAC). Les règles de stock, lots et péremptions passent du formulaire catalogue à l'Inventaire (`PUT .../inventory/item-policy`, `GET|POST|PATCH .../inventory/lots`), sans génération de quantité fictive. Contrat, risques et E2E : [FEATURE_1105_RETAIL_EXECUTIVE_AND_INVENTORY.md](FEATURE_1105_RETAIL_EXECUTIVE_AND_INVENTORY.md). OWNER_E2E et CI obligatoires avant fusion ; aucun déploiement hors `main`.


## Health insurance connectors / HIRMS HSL (UAT-first)

Le socle générique d'intégration des assurances santé et son premier adaptateur HIRMS sont documentés dans [HEALTH_INSURANCE_CONNECTORS_HIRMS_01.md](HEALTH_INSURANCE_CONNECTORS_HIRMS_01.md). Configuration sur /enterprise-admin/health-insurance-connectors, vérification des adhérents sur /enterprise-insurance/verify, credentials chiffrés côté serveur, limites, API, prérequis HSL et fonctionnalités non encore activées (OCR et mapping automatisé des factures non certifiés ; Production présente mais désactivée par défaut).


## Health insurance interop HIRMS/MSO (HIRMS-01, UAT + Production configurables)

Le socle multi-tenant et l'adaptateur HSL de vérification et facturation individuelle/bulk sont documentés dans [HIRMS_HEALTH_INSURANCE_CONNECTORS.md](integrations/HIRMS_HEALTH_INSURANCE_CONNECTORS.md). Les transmissions sont des événements de transport, pas des paiements ni des décisions d'assurance. UAT et Production sont isolés par configuration, secret, endpoints et outbox. La Production requiert deux validations serveur distinctes (accès général et envoi de factures), désactivées par défaut ; voir le runbook intégration.

## HIRMS OCR et rapprochement HSL (PR #1128, non livré)
L'interface `/enterprise-insurance/ocr` couvre UploadDocuments en UAT et Production, sous flags serveur et autorisation organisationnelle. Document multipart contrôlé (PDF/PNG/JPEG/WebP ≤4 MiB), hash et métadonnées d'outbox sans document brut, job HSL et consultation du statut. L'historique des factures peut interroger indépendamment leur statut externe sans modifier les finances ERP. Le guide opérationnel est [HIRMS_OCR_PIPELINE.md](integrations/HIRMS_OCR_PIPELINE.md). Les réponses et transitions HSL, l'antivirus de fichiers volumineux et la recette partenaire ne sont pas certifiés.

## Hotfix HIRMS #1132 — Routage Vercel et exploitation Design 2.0
Un échec de publication Vercel `too_many_routes` apparaît après une compilation Next réussie lorsque le budget de 2048 entrées est dépassé. Le matcher middleware DTSC est consolidé, toutes protections de session/CSRF sont conservées. Les endpoints HIRMS historiques servent maintenant des filtres tenant-scope et exports CSV de 500 lignes au plus ; aucun nouveau chemin API n'est créé. L'interface HIRMS comprend un rail commun pour configuration, adhérents, factures et OCR, badges, KPI et téléchargement du modèle officiel HSL. Voir `docs/HOTFIX_1132_VERCEL_ROUTES_HIRMS_DESIGN2.md`.


## Hotfix #1221 — RETAIL documents, encaissement et rapport journalier

- Identité officielle RETAIL/Finance unifiée : `Organization.settingsJson.fiscalRegistration` est le référentiel légal (RCCM/NIF/ID.NAT, etc.) ; les coordonnées boutique sont des overrides commerciaux. Écriture atomique sous verrou organisation et config Retail, snapshot préparé depuis ce référentiel; DGI Readiness réutilise son nom légal.
- Paramètres de fonctionnement RETAIL : options et overrides commerciaux des boutiques versionnés sur `EnterpriseRetailConfiguration.settingsJson` (sans duplication de l'identité légale). L'identité de l'entreprise est conservée dans `Organization.settingsJson.fiscalRegistration`; PUT propriétaire/admin avec step-up et contrôle de révision, GET renvoie la configuration héritée et les champs fiscaux canoniques.
- Snapshot documentaire `EnterpriseRetailInvoiceCheckout.invoiceHeaderSnapshot` figé à la préparation; facture Finance commune reste unique. Impression A4/80 mm conserve les anciens footers et affiche RCCM/ID.NAT, téléphone, NIF lorsque disponibles.
- POS : montant dû provenant du serveur de tarification et du panier complet, billets reçus distincts et configurables (total / vide), remise à zéro explicite; idempotence Finance inchangée.
- API `GET /api/enterprise/:organizationId/retail/daily-close/stock-report?siteId=&date=YYYY-MM-DD&page=&pageSize=&format=json|print|xlsx|csv` : autorisation RETAIL_DAILY_CLOSE + visibilité inventaire, configuration boutique, fuseau IANA, agrégats des mouvements immuables, exclusion des ventes sans sortie de stock. JSON paginé, Excel et CSV complets bornés, impression HTML A4/PDF navigateur. Erreurs 400 filtres invalides, 403 accès désactivé/interdit, 422 trop de lignes.
- Limites et essais : `docs/HOTFIX_1221_KIN_FOREX_RETAIL_TICKET2.md`, `docs/OWNER_E2E_1221_KIN_FOREX_TICKET2.md`.
> **#1228 — reprise Work, candidate 1.24.5** : élargissement coordonné des quantités physiques à six décimales, capacité entière conservée et validations catalogue. Voir [runbook de migration](MIGRATION_1228_PHYSICAL_QUANTITIES.md), [audit SYSCOHADA](AUDIT_1228_SYSCOHADA_INVENTORY.md) et [matrice de portée/preuves](HOTFIX_1228_DATA_INTELLIGENCE_CONSISTENCY.md). Migration, couverture globale et recette finale non certifiées ; aucun déploiement.

Le POST Mobile Money connecté contrôle la caisse, le float, la session et les fonds dans la transaction qui persiste la demande fournisseur. L’adaptateur intervient ensuite. Le rejeu vérifie l’identité de l’opération et les droits courants. Voir [le contrat Retail Mobile Money](ERP_RETAIL_TELCO_MOBILE_MONEY.md#agence-mobile-money--mobile_money_agency).

Les deux routes Retail de contrepassation Mobile Money appellent le service métier et le moteur commun de posting dans la même transaction `Serializable`. Le rejeu vérifie les droits sur les comptes avant de retourner l’écriture existante. Les écritures de l’opération d’origine restent dans leur historique.

La finalisation Mobile Money connectée verrouille la demande confirmée par l’opérateur. Le lien fournisseur, la fiche, les mouvements et le posting sont enregistrés ensemble. Un refus laisse la demande à reprendre dans le rapprochement fournisseur. Le POST indique alors `RETAIL_PROVIDER_FINALIZATION_PENDING` (HTTP 202) avec l’identifiant et le statut de la demande. Le rapprochement reprend le traitement local directement.

`GET .../treasury-history?accountId=…&to=YYYY-MM-DD` renvoie, sous permission de lecture Trésorerie, un solde opérationnel décimal dans `metrics.treasuryBalanceAt` pour le compte de l’entreprise. La formule utilise le solde d’ouverture et les mouvements canoniques de toutes les pages. L’instant de coupure est minuit le lendemain dans le fuseau de l’entreprise, ou l’instant de lecture pour aujourd’hui. Une annulation par mise à jour du mouvement est appliquée à sa date de contrepassation. Une annulation matérialisée par un mouvement inverse suit la date du mouvement. Le total reconstitué doit concorder avec le solde opérationnel courant avant de fournir un montant historique. L’API renvoie un état explicite quand l’historique est insuffisant, la date future ou le compte pas encore suivi. Aucune modification de schéma ni d’écriture historique.

La recherche produit du POS renvoie le symbole, le libellé et l’échelle de l’unité du catalogue. Les API d’aperçu, vente et préparation de facture acceptent une quantité décimale positive en nombre ou chaîne, jusqu’à 1 000 000 et six décimales. La précision de l’unité est revalidée côté serveur et le rejet intervient avant les effets de caisse, de stock ou de comptabilité. Une validation transactionnelle couvre la vente et la préparation de facture même si l’unité a changé depuis le calcul du prix.

Le détail d’achat expose `receiptQuantities` pour chaque ligne accessible, avec son reliquat en chaîne décimale et `decimalScale` lorsque l’unité du document correspond au catalogue. La création, l’édition et la réception acceptent une chaîne décimale ou un nombre JSON positif jusqu’à 1 000 000 par quantité. La réception utilise la liaison catalogue du document pour valider les lignes et lots dans la même transaction que la projection de stock. Une unité historique introuvable ou modifiée produit un conflit avant intégration, avec un message FR/EN.

`GET /api/enterprise/:organizationId/treasury-history` expose `filteredTotals`, `generalTotals` et `pageTotals` pour le périmètre autorisé avec droit de consultation de la Trésorerie. Les montants exacts sont des chaînes décimales, regroupées par devise, statut et sens. Les filtres du résultat couvrent compte, type, sens, devise, période, statut et recherche. Les exports reprennent le filtré et le général. Un transfert interne présente ses deux mouvements, et un total de flux ne représente pas un solde de compte.

`GET /api/enterprise/:organizationId/expenses` expose les mêmes trois périmètres d’agrégation, par devise et statut de la dépense. Le total porte sur le montant des fiches autorisées. Le statut de la fiche reste nécessaire pour distinguer brouillon, annulation et dépense approuvée.

Le Studio exporte les versions enregistrées sous forme HTML inerte, CSV des tableaux validés (refus des formules potentielles), SVG et PNG des widgets bar/flow validés. Rendu graphique local borné, texte échappé, aucun réseau ni exécution de code, valeurs originales et unités conservées ; géométrie des barres approximative. Voir `docs/HOTFIX_1245_ARTIFACTS_RESEARCH.md` pour les limites et preuves.

La recherche publique du Studio valide deux à quatre angles distincts et réservés avant appel (12 recherches par utilisateur/heure, contrôle fail-closed). Le rapport comporte des références stables par URL dans le run, leur couverture par étape et les traces techniques disponibles. L’enregistrement explicite du brouillon persiste le texte ; aucun orchestrateur durable ni validation sémantique des contradictions à ce stade.

`GET/POST /api/chat/v2?operation=research-run` : un checkpoint privé par source, plan et résultats JSON validés, contrôle de révision, lease de 120 s et FK cascade. Exécution explicite d’une étape par requête, budget fournisseur partagé, reprise à la demande, pas de worker de fond ni de garantie exactly-once. Suppression explicite, isolation via session et propriétaire de source. Migration additive `20261205230000_assistant_research_run`.

Le Studio permet la création et l’édition des dix types `dtsc-widget` canoniques via validation de schéma, avec champs visuels bar/flow/KPI et édition JSON avancée. Aucun widget n’exécute de code ni d’action ERP. Le brouillon reste distinct des versions sauvegardées.

Evidence Engine : revue déclarative locale par référence du rapport, observations et comparaison de paires de sources consultées. Validation des références, unicité des paires et notes obligatoires ; sauvegarde volontaire du rapport annoté dans une version. Aucun jugement factuel automatique ni lecture distante des pages.

`GET/POST /api/chat/v2?operation=shared-memory` : mémoire collective distincte, organisation issue de la session, lecture via accès Assistant Entreprise, mutation via settings/manage et rôle administratif actif. Version optimiste, confirmation et audit, FK cascade. Insertion manuelle uniquement. Migration additive `20261206000000_assistant_shared_memory`.

Le Studio traite les blocs `dtsc-form` privés comme données validées : champs texte, choix unique et booléen, état incomplet explicite, brouillon et versions immuables. Pas de soumission externe ni d’action ERP ; export source textuel.

Sondages : message `POLL` validé, endpoint `GET/POST /api/collaborators/messages/[id]?operation=poll`, vote unique par membre, totaux agrégés et propre choix uniquement. Contexte signé, groupes privés, transactions sérialisables, suppression logique du message bloque l’accès au vote. Migration additive `20261206010000_collaboration_poll_vote`.

`POST /api/chat/v2?operation=research-synthesis` : autorisation source et révision, données publiques persistées seules, routeur IA canonique, quotas et audit, schéma JSON et citations exactes contrôlées avant affichage. Demande de synthèse personnelle enregistrée comme tour utilisateur pour le compteur ; pas de réponse auto-enregistrée. Les résultats restent des propositions non vérifiées sur pages originales.

Radar utilise la route existante `/api/enterprise/ai/settings?feature=radar` (GET statut, PATCH activation, POST analyse). Les paramètres IA historiques restent accessibles sans le paramètre feature. Cette consolidation préserve le budget ROUTES-01.

Profils métier IA (candidat) : sélection explicite de périmètres de lecture sur le moteur Agent existant, intersection des outils avec modules, secteur, rôle et droits effectifs. RH non disponible avant certification agrégée ; santé non clinique. Plafonds serveur appliqués aux modes et codes d’outils. Aucune exposition UI certifiée.

Le profil RH utilise ERP_HR_AGGREGATES_READ : effectifs actifs et couverture contractuelle, sans filtre individuel, accès administrateur et gestion RH vérifiés, petites cellules et compléments masqués. Les valeurs nulles représentent des données masquées, non des zéros. Aucun dossier nominatif ni salaire. Certification candidate à exécuter.

Profil métier persisté au niveau de la conversation : nouvelle colonne nullable additive, sélection immuable et droits recalculés à chaque tour ; aucun basculement implicite vers le chat général, recherche publique désactivée, historique non réinjecté pour éviter les résultats périmés. Tests à certifier.

Recherche privée ERP (candidat) : operation research-private réutilise la passerelle READ avec contexte signé et filtre de profil persistant. Projection agrégée stricte, preuves audit/asOf, aucune transmission externe. Rapport transitoire ; sauvegarde, interface et recette à compléter.

La recherche privée compare les périmètres métier actuels avant/après lecture et avant livraison, sans exposer les identifiants du contrôle. La recherche publique refuse les conversations spécialisées. Le rapport reste non atomique et transitoire ; preuve candidate à certifier.

Recette candidate des six projections privées sur PostgreSQL jetable : devises exactes, périmètre boutique, annulations, tenant étranger et révocation ; ne certifie pas les services d'écriture ni les API HTTP.

### Hotfix #1246 — foreign-tenant PostgreSQL fixture

The foreign warehouse now belongs to a synthetic foreign shop; the corresponding cash session/account shares that site. The runtime fixture asserts the foreign relation before testing private ERP aggregation and isolation. This addresses the required `site` relation failure on dcf96cb; no production permission or model change. New CI proof pending.

## Tranche 34 — export Word et fixture de références

- QA PostgreSQL #1246 : la CI de 4446306 a franchi la relation site, puis échoué sur l'unicité (organisation, fournisseur, référence externe). Chaque opération synthétique reçoit sa propre référence, le préfixe confidentiel reste testé. Aucune contrainte modifiée. Log : https://github.com/Bandsman942/dtsc-platform/actions/runs/47940154672/job/147051377028.
- Studio : export DOCX natif des titres Markdown simples et emphases gras/italique simples du brouillon enregistré, via paragraphes/runs Word. Les blocs clôturés ou non, les lignes avec code inline ou échappements restent littéraux ; pas de HTML, de relations externes ni de champs actifs. Pas de WYSIWYG, listes natives, styles imbriqués ni tables dans cette tranche. Tests d'assertion XML ajoutés, certification Office/navigateur et CI encore requises.

## Tranche 36 — socle tableur privé et export XLSX (candidat)

- CI ecd08dd : Quality, Migration et Delivery Governance PASS, 15/16 workflows réussis. Browser UX-06 reste en échec sur neuf tests (huit largeurs et navigation). https://github.com/Bandsman942/dtsc-platform/actions/runs/47941755632.
- Contrat workbook version 1 intégré à l'artefact versionné existant : 1–8 feuilles, 100 lignes et 26 colonnes maximum par feuille, 2 000 cellules maximum, texte/nombre/formule explicites, conservation des autres blocs. XLSX natif multifeuille, cellules texte inertes, références locales antérieures seulement, arithmétique simple et SUM/AVERAGE/MIN/MAX/IF bornés. Recalcul Office à l'ouverture, aucun résultat calculé côté DTSC ni garantie de précision financière Excel ; pas de lien externe, formule volatile ou cycle. Tests du contrat et de l'XML ajoutés. Aucun nouvel endpoint, aucun changement UI ni migration. Ce socle n'est pas encore raccordé au Studio : import, grille, édition, calcul interactif, chart, export via l'interface et certification Office restent à faire. CI nouvelle à certifier.

## Tranche 37 — exports Office et garde Action Engine

- DOCX : listes simples `- ` exportées en numérotation native Word (puces), relations internes uniquement, préservation littérale des blocs de code. PPTX : lignes de corps préfixées `- ` deviennent des puces natives, titres inchangés. Correction round-trip du workbook autonome. Assertions XML ajoutées ; aucune UI, pas de certification Office.
- Action Engine candidat : revérifier membre actif/utilisateur/organisation cliente active dans la transaction de création, en plus des autorisations module/IA existantes. Tests de révocation ajoutés, pas de garantie atomique des ACL globales ni enregistrement de l'adaptateur. Toujours sans route mutante ni confirmation UI activée. Pas de migration, pas de nouvelle capacité publique. CI à certifier.

## Tranche 38–39 — inventaire Console et consolidation des exports

- Console AI : projection des huit profils spécialisés dans le dataset de configuration déjà protégé, dérivée du registre canonique et des définitions profils. Distingue lecteurs enregistrés et codes non disponibles dans le registre, secteurs/admin, limites, coût inconnu et autorisation tenant obligatoire. Aucune télémétrie inventée, aucun accès client nouveau ; affichage Console à raccorder. QA de projection ajoutée.
- Bornes strictes des expressions et nombres workbook, ordre OOXML des propriétés de numérotation Word corrigé ; cas de test supplémentaires. Pas de changement UI/migration. Nouvelle CI et certification Office à exécuter.

## Hotfix #1246 — intégration du classeur et accessibilité

- Le classeur Studio est édité dans le brouillon d’artefact. `writeArtifactWorkbook` valide chaque modification, conserve les blocs voisins et applique les limites du format. Le serveur conserve son contrôle d’autorisation et de révision sur la sauvegarde. L’export XLSX utilise l’instantané enregistré et délègue le recalcul des formules à Excel.
- La projection `intelligenceProfiles` est rendue dans la section Modèles de la Console IA protégée. Le registre décrit les outils répertoriés. Le moteur décide de leur autorisation dans le contexte du tenant et du profil.
- Les toasts globaux et de premier plan conservent leurs annonces et la fermeture clavier. La surface de lecture laisse passer le clic et le bouton de fermeture reste interactif.

- Le shell mobile place le hub d’actions flottantes au-dessus du dock privé lorsque celui-ci est présent, avec un espacement qui tient compte de la zone sûre. Le test UX-06 mesure l’absence de recouvrement avant l’audit WCAG.

### Hotfix #1253 — Harnais IA Assistant Entreprise (v1.27.1 candidat)

Refonte de présentation uniquement : sidebar rétractable, navigation mobile, accueil conversationnel et paramètres catégorisés. Primitives existantes, API et permissions serveur inchangées. [Périmètre et recette propriétaire](HOTFIX_1253_ENTERPRISE_AI_SHELL.md).

### Hotfix #1255 — IA Entreprise
Mode immersif explicite de la route AI_SERVICE, chrome mobile masqué, retour ERP conservé, footer général exclu. Rail borné, panneaux scrollables, compositeur compact opt-in et actions rapides en haut. Voir HOTFIX_1255_ENTERPRISE_AI_MOBILE.md.

### Hotfix #1252 — Studio et intelligence d’entreprise (candidat v1.27.3)

Voir [preuves cumulées et limites](changelog/2026-12-09-assistant-1252-candidate.md) et [guide et recette](ASSISTANT_1252_ACCEPTANCE.md). La passerelle de validation est liée au message, à la conversation, au tenant, au bénéficiaire et aux arguments normalisés. Elle consomme la confirmation et enregistre le reçu avec l’effet métier dans une transaction sérialisable. Les recherches privées ne déclenchent pas de modèle ni de partage externe ; les projections actuelles ne sont pas des états comptables certifiés.

### Agent responsive — v1.28.0 candidate (#1258)

Le dock utilise le composant Dialog partagé en présentation editor, mobileFullscreen, avec un corps défilable et un pied compact. Le contexte et les permissions restent résolus par le serveur. Les libellés d’outils proviennent des clés i18n du registre canonique, sans modifier le périmètre de lecture ou de mutation. Aucun changement de route, migration ni secret.


### Meetings #1270 — notifications et exports (candidat 1.29.0)

Création, modification, annulation et publication des minutes appellent l'adaptateur de notification dans la transaction canonique, avec l'outbox Push existante. Les notifications minimisent les données et sont liées à la réunion autorisée ; les brouillons n'en génèrent pas. Les exports PDF/Word publiés sont audités. Voir [le contrat et les preuves](MEETINGS_COLLABORATION_1270.md). Aucun nouveau fournisseur, secret ou migration.


### Meetings #1270 — contexte IA et modèles (candidat 1.29.0)

La recherche contextuelle ERP_MEETINGS_READ reste dans le périmètre du registre MEETINGS et requiert une demande explicite pour les commentaires écrits de la réunion. Projection bornée et sources autorisées, pas de chat global ni de note personnelle ; suggestions humaines uniquement. Trois modèles de compte rendu textuels FR/EN partagent la version canonique. Voir MEETINGS_COLLABORATION_1270.md. Pas de route, migration ou fournisseur supplémentaire ; QA à certifier.


### Meetings #1270 — registre de grants et révocation (candidat)

Migration additive EnterpriseMeetingMediaGrant, contrôle d'admission/TTL et journal durable de retrait, worker borné et secret distinct. Aucun token ERP retourné par une route, aucun fournisseur réellement appelé dans les tests Quality, aucune présence inférée. Voir STANDARD_CALLS_ARCHITECTURE.md et MEETINGS_COLLABORATION_1270.md ; le chemin média effectif reste fermé.

### ONG/ASBL #1273 — candidat 1.30.0
Le socle d'expérience sectorielle réutilise les décisions d'accès ERP et les projets/tiers canoniques. Les préférences de navigation ONG sont modifiables par un administrateur du tenant actif dans Administration > Paramètres, via GET/PUT ngo/navigation-preferences (version updatedAt, commercialActivities et memberBenefits booléens, conflit 409; audit, no-store). Il ne s'agit pas d'une désactivation d'entitlement ni d'un changement de rôle. Voir [cahier des charges et preuves](NGO_ASBL_SECTOR_CONVERGENCE_1_0.md). Les modules métier planifiés, SYCEBNL et autres lots restent non certifiés; aucun déploiement depuis la branche.

## Hotfix P0 #1280 — activation des appels planifiés et UX 2.0

Voir [dossier de recette #1280](MEETINGS_MEDIA_HOTFIX_1280.md). Première tranche : libellés métier FR/EN sur formulaire et salle d’attente, sans modification des autorisations. La sélection des appels programmés reste à rendre dépendante de la capacité réelle; aucun appel production n’est annoncé comme opérationnel. Le gate historique est conservé jusqu’à une recette réelle et une stratégie de révocation/fermeture éprouvée. Aucun changement API, Prisma ou secret dans cette tranche.

## Tranche 2 — disponibilité réelle du choix (configuration et autorisation)
- Lecture privée sans cache sur la route Réunions existante, après session, accès MEETINGS, entitlement collaboration et quota. Uniquement un booléen, aucun secret. Le même helper exige le gate de recette et la configuration Cloud dans le formulaire, la salle d'attente et MEDIA_JOIN/CHECK. Ne prétend pas mesurer la santé du fournisseur.
- Nouvelles sélections audio/vidéo masquées tant que non disponibles; brouillons/duplicatas déjà sélectionnés doivent choisir un mode disponible avant soumission. Les réunions historiques peuvent conserver leur type sans modification silencieuse. Le contrat historique de planification API directe est conservé pour les clients/fixtures; il ne confère aucun accès média. La convergence de ces autres points d'entrée reste à traiter.
- Formulaire borné, aide disponible/en vérification/indisponible, choix explicite de non-répétition. Salle d'attente n'affiche plus un faux état avant réponse. QA historique navigateur conserve tous les refus et vérifie désormais le message métier, pas la fuite du nom du fournisseur.
- Aucun changement de gate production, de secret, de données ou migration. Le vrai média Cloud, le worker planifié et les autres lots restent à certifier. CI du nouveau SHA requise.

- Notifications & Action Center 2.0 (#1288, candidat) : voir [NOTIFICATIONS_ACTION_CENTER_2.md](NOTIFICATIONS_ACTION_CENTER_2.md) pour contrats, preuves et limites.

## Abonnement 2.0 — #1299 (candidat)

Voir [contrat de refonte et recette](BILLING_2_IMPECCABLE.md). Les jauges initiales réutilisent les données serveur existantes ; Message(role=user) plutôt que le nombre de journaux UsageLog. Les limites non comparables restent indisponibles. Les lectures des documents SaaS organisation sont limitées par l'adhésion active et le rôle ; la route d'impression reste indépendante. Aucun changement de politique de paiement ni de modèle financier.

Tranche 2 : comparateur en lecture seule à partir du catalogue publié, distribution des factures par statut via groupBy sur périmètre autorisé ; historiques bornés, aucun agrégat monétaire multi-devise ni mutation. Contrôles d'achat existants préservés.

Tranche 3 : historique SaaS canonique Invoice/Payment avec filtres et pagination serveur, groupe devise/statut, registre historique BillingRecord séparé sans agrégation concurrente. Échéance effective sans garantie de renouvellement automatique.

Tranche 4 : agrégat temporel Payment (PAID et paidAt renseigné) borné six mois UTC, SQL paramétré et droits organisation recontrôlés, montants par devise. Jauges adhésions actives/modules activés pour gestionnaires. Aucun changement du moteur PSP.

Tranche 5 : `getEnterpriseAiOrganizationUsage` partagé avec l'endpoint IA ; affichage Abonnement en lecture seule conditionné au rôle de gestion IA, au module et à l'assistant existant. Pas de provisionnement. Les quotas ERP non mesurables restent des plafonds.

Tranche 6 : recherches de renouvellement ouvertes et dernières par périmètre, logique pure de seuil/date dans `lib/billing/workspace-state.ts`, tests de régression exécutables sans DB. Plafonds ERP sans métrique consolidée indiqués explicitement.

Tranche 7 : recette authentifiée dédiée `tests/e2e/issue-1299-billing.spec.mjs` exécutée via Quality gates sur environnement synthétique isolé ; résultat du nouveau commit à vérifier. Aucun PSP réel.

Tranche 8 : contrat mobile #1264 préserve le retour des sections modales sur Support et contrôle l'ancre inline Abonnement. Recette #1299 étendue à l'isolation inter-organisations et zoom natif 200%. Résultats du nouveau SHA à vérifier.

Tranche 9 : les assertions PDF utilisent les identifiants explicites des factures locales/étrangères, non l'ordre de nettoyage des fixtures ; ajout d'assertions du périmètre personnel et des dates UTC. Certification CI requise.

Tranche 10 : correction ciblée du contraste du sélecteur d'audience ; contrôle Axe des deux états dans chaque thème, sans exclusion ni modification des seuils. Preuve précédente : job 154406669329, erreur color-contrast ; nouveau SHA à certifier.


## Chatbot IA générale 2.0 — #1306 (candidat)
Voir [contrat de refonte et recette](CHATBOT_AI_2_IMPECCABLE.md). Même historique Conversation/Message et mêmes services d'Agent ; contrôle applicatif 256 messages / 4 Mio, et garde de contexte estimée selon le catalogue et les codes structurés fournisseur. Nouvelle colonne nullable Message.noticeCode (migration additive) ; notification durable hors projection et séparation des quotas. Reprise Agent liée au prompt source, pas au dernier prompt. Aucun transfert automatique ni élargissement de droits. OWNER_E2E NOT_EXECUTED.

Tranche 9 : en Discussion et Agent général, le routeur réutilise l’estimation du tour complet et de la fenêtre du modèle choisi ; seuil indicatif de 80 % avec réserve de sortie, fenêtre inconnue = null. Le résultat est persisté sur la réponse normale dans Message.contextWindowNear (migration additive, sans backfill) ; GET conversation existant restitue ce champ uniquement dans le périmètre propriétaire/organisation. Alerte non bloquante, distincte de Message.noticeCode et des quotas ; aucune requête ou usage additionnel.

Tranche 10 : `AssistantThinkingIndicator` réutilise les états de requête Discussion / Agent général (`thinkingMessageId`, `awaitingResponse`) et le dictionnaire `assistantRich.thinking`. Pulsations CSS conditionnées à la préférence système, sans timer, polling, appel IA ou écriture supplémentaire ; statut accessible pendant l’attente, distinct de la réception, de la confirmation humaine et de l’erreur. Aucun impact IA Entreprise (le compositeur conserve par défaut son statut historique). Les fixtures navigateur contrôlent des requêtes retenues sans appeler de fournisseur hébergé ; certification CI et OWNER_E2E requises.

## Entreprise 2.0 (#1312)

[Répertoire, contexte, consentement et confidentialité](COMPANY_2.md).


### Banque et Rapprochements — feedback Design 3.0 (#989)

Les lectures GET des collections et des fiches utilisent `fetchOperationalFinanceJson` (statut/code HTTP conservés, pas de texte serveur arbitraire). Les listes conservent les agrégats, le debounce et les protections d'annulation et de changement de source. Le circuit `confirmedFinanceWrite` ne confond pas une écriture confirmée et un rafraîchissement impossible : le message FR/EN distingue les résultats et la liste est relue. Aucune API ou permission modifiée. Voir [recette #989](UX_FINANCE_BANK_FEEDBACK_989.md).


### Gaming — encaissement et feedback HTTP #985

Le workspace d'encaissement utilise `professionalRequest`/ `professionalMutation`. L'erreur est classée par statut HTTP et code de domaine via `gamingCheckoutFailureFeedback`; aucune chaîne arbitraire ni détail Zod brut n'est affiché. Les champs sont bornés par une liste autorisée. Une mutation réussie reste confirmée si le GET du détail échoue. Pas de changement d'API, de permissions ou d'écriture comptable. Voir [recette #985](UX_GAMING_CHECKOUT_FEEDBACK_985.md).


## Santé — confidentialité des motifs de consultation (#1487)

Les GET `/api/enterprise/[organizationId]/healthcare/consultations` et détail exigent session, membership Santé et permission module de lecture ; seul `health.consultations.view_sensitive` permet de recevoir `chiefComplaint` ou `reason`. Sans ce droit, ces champs et les champs cliniques masqués sont nuls ; allergies/traitements imbriqués sont exclus/masqués, les rendez-vous auxiliaires ne sont pas chargés. Le détail du personnel vérifie séparément les droits Consultations et Rendez-vous avant de sélectionner leurs motifs. HTTP 401/403 si accès absent, 404 si fiche inexistante dans le tenant ; succès `Cache-Control: no-store, private`. Écritures et transitions existantes inchangées.

`HealthConsultation.reason` utilise l'extension de chiffrement partagée ; les anciennes chaînes claires restent lisibles jusqu'à la reprise bornée par le worker existant. Les filtres SQL sur texte chiffré sont refusés ; recherche par numéro/patient inchangée. Aucun changement de schéma, clé ni flag supplémentaire. En cas de rollback, conserver impérativement la liste des champs chiffrés et la lecture avec la clé courante/précédente dès la première écriture ; ne pas désactiver les masques. Ne pas interroger ni réécrire les données réelles pour valider la recette. Les autres lecteurs et projections Santé restent suivis par #1146/#1456.
