import fs from "node:fs";

function read(path) {
  if (!fs.existsSync(path)) throw new Error(`Missing ${path}`);
  return fs.readFileSync(path, "utf8");
}
function assert(condition, message) { if (!condition) throw new Error(message); }

const schema = read("prisma/assistant-conversation-preferences.prisma");
const migration = read("prisma/migrations/20260730043000_add_assistant_conversation_preferences/migration.sql");
const oauthMigration = read("prisma/migrations/20260811010000_add_mcp_user_oauth/migration.sql");
const personalOauthMigration = read("prisma/migrations/20261013010000_mcp_personal_oauth_scope/migration.sql");
const trustMigration = read("prisma/migrations/20260902003000_add_ai_reasoning_effort/migration.sql");
const helper = read("lib/assistant-conversation-preferences.ts");
const promptPolicy = read("lib/ai/prompts.ts");
const productAwareness = read("lib/ai/product-awareness.ts");
const productAwarenessPolicy = read("docs/AI_PRODUCT_AWARENESS_POLICY.md");
const connectedAppsProductGuidance = read("lib/ai/mcp/product-guidance.ts");
const chatPage = read("app/chat/page.tsx");
const chatWorkspace = read("components/chat/chat-workspace-v2.tsx");
const legacyChatRoute = read("app/api/chat/route.ts");
const assistantUi = read("components/chat/assistant-conversation-ui.tsx");
const assistantShell = read("components/chat/assistant-shell.tsx");
const immersiveShell = read("components/chat/assistant-immersive-workspace-shell.tsx");
const immersiveViewport = read("components/chat/use-immersive-conversation-viewport.ts");
const mobileChrome = read("components/layout/private-mobile-chrome-controller.tsx");
const chatRoute = read("app/api/chat/v2/route.ts");
const conversationsRoute = read("app/api/conversations/[id]/route.ts");
const enterprisePage = read("app/enterprise-modules/[moduleCode]/page.tsx");
const enterpriseWorkspace = read("components/enterprise/enterprise-ai-workspace.tsx");
const enterpriseChat = read("app/api/enterprise/ai/chat/route.ts");
const enterpriseContext = read("lib/enterprise-ai/context.ts");
const agentRuntime = read("lib/ai/agent/runtime.ts");
const aiProvider = read("lib/ai/providers/openai-responses.ts");
const enterpriseModuleRegistry = read("lib/enterprise/module-registry.ts");
const enterpriseConversations = read("app/api/enterprise/ai/conversations/[id]/route.ts");
const enterpriseMessage = read("app/api/enterprise/ai/messages/[id]/route.ts");
const connectedAppsCatalog = read("lib/ai/mcp/app-catalog.ts");
const connectedAppsPage = read("app/ai/apps/page.tsx");
const mcpTypes = read("lib/ai/mcp/types.ts");
const mcpRegistry = read("lib/ai/mcp/registry.ts");
const mcpTransport = read("lib/ai/mcp/transport.ts");
const mcpUserScope = read("lib/ai/mcp/user-scope.ts");
const googleMcpReadPolicy = read("lib/ai/mcp/google-read-tool-policy.ts");
const googleMcpBindings = read("lib/ai/mcp/bindings.ts");
const mcpToolAdapter = read("lib/ai/mcp/tool-adapter.ts");
const mcpResourceAdapter = read("lib/ai/mcp/resource-adapter.ts");
const mcpGovernance = read("lib/console/console-ai-mcp.ts");
const mcpConsoleUi = read("components/admin/console-ai-mcp-panel.tsx");
const mcpOauth = read("lib/ai/mcp/oauth.ts");
const mcpOauthAccess = read("lib/ai/mcp/oauth-access.ts");
const mcpOauthScopes = read("lib/ai/mcp/oauth-scopes.ts");
const mcpOauthCrypto = read("lib/ai/mcp/oauth-crypto.ts");
const mcpOauthStore = read("lib/ai/mcp/oauth-store.ts");
const mcpConnectRoute = read("app/api/ai/apps/oauth/connect/route.ts");
const mcpCallbackRoute = read("app/api/ai/apps/oauth/callback/route.ts");
const mcpDisconnectRoute = read("app/api/ai/apps/oauth/disconnect/route.ts");
const collaboratorComposer = read("components/chat/VoiceConversationComposer.tsx");
const collaboratorI18n = read("lib/collaboration-experience-i18n.ts");
const collaboratorI18nFr = read("locales/collaboration-experience.fr.json");
const collaboratorI18nEn = read("locales/collaboration-experience.en.json");
const collaboratorAiCompose = read("app/api/collaborators/ai/compose/route.ts");
const nextConfig = read("next.config.ts");
const releaseFragment = read("docs/changelog/2026-08-11-ai-conversation-hotfix.md");
const calendarScopeRelease = read("docs/changelog/2026-08-11-google-calendar-mcp-scopes.md");
const vercel = read("vercel.json");

for (const model of ["ChatConversationPreference", "EnterpriseAiConversationPreference", "EnterpriseAiMessageFeedback"]) {
  assert(schema.includes(`model ${model}`), `Missing ${model}`);
  assert(migration.includes(`CREATE TABLE \"${model}\"`), `Missing additive migration for ${model}`);
}
assert(!/DROP TABLE|DROP COLUMN|TRUNCATE/i.test(migration), "Assistant UX migration must be non-destructive");
assert(migration.includes("EnterpriseAiMessageFeedback_value_check"), "Enterprise AI feedback must remain bounded to +/-1");
assert(trustMigration.includes('ADD COLUMN "reasoningEffort"') && !/DROP TABLE|DROP COLUMN|TRUNCATE/i.test(trustMigration), "Reasoning effort migration must be additive");
assert(schema.match(/reasoningEffort/g)?.length === 2, "Both assistant conversation types must persist reasoning effort");

assert(helper.includes("isolation tenant") && helper.includes("confirmation humaine"), "Custom conversation instructions must never override DTSC safety rules");
assert(helper.includes("getChatConversationPreference") && helper.includes("getEnterpriseAiConversationPreference"), "Conversation preferences must be server-side sources of truth");
assert(promptPolicy.includes("Présente DTSC Platform exactement comme un utilisateur métier la voit dans l’interface"), "AI responses must use the same human-facing language as DTSC Platform");
assert(promptPolicy.includes("N’expose jamais les codes internes de modules") && promptPolicy.includes("clés camelCase"), "AI prompt policy must explicitly hide technical implementation identifiers from normal users");
assert(promptPolicy.includes("N’affiche jamais à un utilisateur métier un nom de module contenant des underscores"), "AI prompt policy must explicitly forbid underscore module names");
for (const leakedCode of ["FINANCE_ACCOUNTING", "FINANCE_CASH", "FINANCE_PAYABLES", "FINANCE_RECEIVABLES", "AI_ASSISTANT", "PHARMACY_SETTINGS"]) {
  assert(promptPolicy.includes(leakedCode), `AI user-facing contract must cover leaked identifier ${leakedCode}`);
}
assert(promptPolicy.includes("Markdown riche DTSC") && promptPolicy.includes("tableaux comparatifs compacts") && promptPolicy.includes("n’émets jamais de HTML brut"), "AI presentation contract must require safe rich DTSC Markdown when structure helps");
assert(promptPolicy.includes("buildAiProductAwarenessInstruction") && promptPolicy.includes("productAwarenessInstruction"), "Every assistant using the shared language policy must receive versioned product awareness automatically");
assert(productAwareness.includes("docs\", \"CHANGELOG.md") && productAwareness.includes("docs\", \"changelog") && productAwareness.includes("VERCEL_GIT_COMMIT_SHA"), "Product awareness must derive from versioned release sources and deployment revision");
assert(productAwareness.includes("USER_FACING_SECTIONS") && productAwareness.includes("TECHNICAL_ONLY") && productAwareness.includes("MAX_ITEMS = 28"), "Product awareness must stay bounded and exclude technical-only release notes");
assert(nextConfig.includes("outputFileTracingIncludes") && nextConfig.includes("./docs/CHANGELOG.md") && nextConfig.includes("./docs/changelog/*.md"), "Product awareness release sources must be included in production server traces");
assert(releaseFragment.includes("Les IA DTSC reçoivent automatiquement un contexte des nouveautés produit récentes"), "The current release must document automatic AI product awareness");
assert(productAwarenessPolicy.includes("Toute PR qui ajoute, modifie ou retire un comportement visible par un utilisateur") && productAwarenessPolicy.includes("buildLanguageInstruction()") && productAwarenessPolicy.includes("qa:assistant-ux"), "Automatic AI product awareness must be a documented durable contribution policy");
assert(promptPolicy.includes("buildConnectedAppsProductInstruction") && promptPolicy.includes("connectedAppsInstruction"), "Shared assistant language policy must include verified MCP product guidance");
assert(connectedAppsProductGuidance.includes("MCP signifie Model Context Protocol") && connectedAppsProductGuidance.includes("MCP means Model Context Protocol"), "MCP must be expanded correctly in both user locales");
assert(connectedAppsProductGuidance.includes('CONNECTED_APPS_PRODUCT_PATH = "/ai/apps"') && !connectedAppsProductGuidance.includes('CONNECTED_APPS_PRODUCT_PATH = "/#/applications"'), "Product guidance must link only to the actual connected-applications route");
assert(connectedAppsProductGuidance.includes("const apps = await loadApps(input)") && connectedAppsProductGuidance.includes('await import("@/lib/ai/mcp/app-catalog")') && connectedAppsProductGuidance.includes("AVAILABILITY_MEANINGS[app.availability]"), "Connection readiness must be derived from the existing catalog, not hardcoded or assumed");
assert(connectedAppsProductGuidance.includes("does not prove any MCP tool is usable") && connectedAppsProductGuidance.includes("ne prouve pas qu'un outil MCP soit utilisable"), "OAuth grant must never be presented as available MCP tool");
assert(connectedAppsProductGuidance.includes("No active organization") && connectedAppsProductGuidance.includes("Aucune organisation active") && connectedAppsProductGuidance.includes("ORGANIZATION_REQUIRED"), "Product guidance must explain personal OAuth and tenant-only connector limitations");
assert(chatRoute.includes("buildConnectedAppsAvailabilityContext") && chatRoute.includes("asksAboutConnectedApps") && chatRoute.includes("organizationId, locale"), "General chatbot must ground MCP answers in the current user's scoped metadata only when relevant");
assert(productAwareness.includes("Release notes describe shipped product changes") && productAwareness.includes("Les notes de version décrivent des livraisons"), "A release note must not be presented as proof of live connection or plan status");

assert(chatPage.includes("ChatWorkspaceV2") && chatPage.includes("listCatalogAiModelsForUi"), "Chat page must use the new assistant workspace with the canonical model catalog");
assert(assistantUi.includes("<textarea") && assistantUi.includes("requestSubmit"), "Assistant composer must be multiline and keyboard accessible");
assert(assistantUi.includes("Context and sources") && assistantUi.includes("Conversation instructions"), "Assistant settings must expose context/source and per-conversation instructions");
assert(assistantUi.includes("/ai/apps") && assistantUi.includes("Applications connectées"), "Assistant composer and settings must expose the connected applications center");
assert(chatWorkspace.includes("<ConversationRail") && assistantShell.includes('"PINNED"') && assistantShell.includes('"ARCHIVED"') && chatWorkspace.includes("Exporter en Markdown"), "Chatbot contextual menu must support pin/archive/export");
assert(chatWorkspace.includes("Documents personnels") && !chatWorkspace.includes('key: "company"'), "General chatbot must expose personal documents without an enterprise-context toggle");
const richResponse = read("components/chat/assistant-rich-content.tsx");
assert(chatWorkspace.includes("<AssistantResponseBody") && richResponse.includes('import { Streamdown } from "streamdown"') && richResponse.includes("<Streamdown") && assistantUi.includes("dtsc-assistant-markdown"), "General Chatbot v2 must render assistant output with the shared rich streaming Markdown surface");
assert(!fs.existsSync("components/chat/chat-workspace.tsx"), "The unused legacy Chatbot workspace stays removed (#1463): /chat renders ChatWorkspaceV2 only");
assert(legacyChatRoute.includes("buildLanguageInstruction") && legacyChatRoute.includes("format enrichi DTSC"), "Legacy general Chatbot must apply the shared rich presentation and product-awareness policy");
assert(chatWorkspace.includes("/api/chat/v2") && chatRoute.includes("getChatConversationPreference"), "Chatbot v2 must apply persisted preferences server-side");
assert(chatRoute.includes("const useCompanyContext = false") && chatRoute.includes('contextCode: "PERSONAL"') && chatRoute.includes('organizationId: null'), "General chatbot must be technically isolated from enterprise context");
assert(chatRoute.includes("performPrivateChatActionFromHistory") && chatRoute.includes("retrieveKnowledgeContext"), "Chatbot v2 must preserve personal actions and personal RAG");
assert(chatRoute.includes("CHATBOT GÉNÉRAL — FRONTIÈRE STRICTE") && chatRoute.includes("IA Entreprise") && chatRoute.includes("mode Agent"), "General chatbot must explain assistant routing and refuse enterprise-data claims");
assert(conversationsRoute.includes("isCatalogAiModelAllowed") && conversationsRoute.includes("chatConversationPreference.upsert"), "Chat conversation configuration must validate canonical catalog models and persist server-side");

assert(immersiveShell.includes("useImmersiveConversationViewport") && immersiveShell.includes("data-collaboration-immersive-root"), "Assistant workspaces must reuse the proven immersive viewport and chrome gesture contract");
assert(immersiveShell.includes('variant: AssistantWorkspaceVariant') && immersiveShell.includes('data-assistant-immersive-variant={variant}'), "Immersive assistant shell must distinguish chatbot and enterprise layouts");
assert(/data-enterprise-ai-tab-scroll className="[^"]*overflow-y-auto[^"]*overscroll-contain/.test(enterpriseWorkspace) && !/section\.relative\.grid/.test(immersiveShell), "Enterprise assistant secondary tabs must scroll internally instead of scrolling the private page");
assert(immersiveViewport.includes('privateMainElement.style.position = "fixed"') && immersiveViewport.includes("visualViewport"), "Immersive assistant viewport must remain VisualViewport-aware for mobile keyboards");
assert(mobileChrome.includes("IMMERSIVE_ROOT_SELECTOR") && mobileChrome.includes("finishImmersiveGesture"), "Top and bottom navigation visibility must remain controlled by the established immersive gestures");
assert(chatPage.includes('<AssistantImmersiveWorkspaceShell variant="chatbot">'), "Chatbot page must mount the immersive workspace shell");
assert(enterprisePage.includes('<AssistantImmersiveWorkspaceShell variant="enterprise">'), "Enterprise assistant page must mount the immersive workspace shell");

assert(enterprisePage.includes("EnterpriseAiWorkspace") && enterprisePage.includes("listCatalogAiModelsForUi"), "Enterprise AI module must use the new workspace with the canonical model catalog");
assert(enterpriseWorkspace.includes("<AssistantResponseBody") && richResponse.includes("<Streamdown"), "Enterprise assistant messages must use the existing rich streaming Markdown renderer");
assert(enterpriseWorkspace.includes("Sources internes") && enterpriseWorkspace.includes("Outils métier"), "Enterprise assistant must expose only real internal sources and read tools");
assert(enterpriseWorkspace.includes("asCitations") && enterpriseWorkspace.includes("feedbackValue") && enterpriseWorkspace.includes("ThumbsUp") && enterpriseWorkspace.includes("ThumbsDown"), "Enterprise assistant must render citations and persistent feedback controls");
assert(enterpriseWorkspace.includes("<ConversationRail") && enterpriseWorkspace.includes('"ARCHIVED"') && enterpriseWorkspace.includes("Exporter en Markdown"), "Enterprise conversation menu must include pin/archive/export");
assert(enterpriseChat.includes("getEnterpriseAiConversationPreference") && enterpriseChat.includes("preference?.useKnowledge") && enterpriseChat.includes("preference?.useTools") && enterpriseChat.includes("preference?.modelOverride"), "Enterprise chat must apply persisted conversation preferences server-side");
assert(enterpriseChat.includes("buildEnterpriseAiInstructions") && enterpriseChat.includes("retrieveEnterpriseAiKnowledge") && enterpriseChat.includes("runPharmacyReadTools"), "Enterprise assistant must preserve sector context, RAG and existing read tools");
assert(enterpriseContext.includes("listEnterpriseModuleDefinitions") && enterpriseModuleRegistry.includes("labelFr") && enterpriseModuleRegistry.includes("labelEn"), "Enterprise assistant module vocabulary must come from the canonical UX module registry");
assert(enterpriseContext.includes("VOCABULAIRE CANONIQUE DES MODULES") && enterpriseContext.includes("labelFr") && enterpriseContext.includes("labelEn"), "Enterprise assistant prompt must receive bilingual canonical module labels");
assert(enterpriseContext.includes("N'affiche jamais un nom de module avec des underscores") && enterpriseContext.includes("FINANCE_ACCOUNTING") && enterpriseContext.includes("FINANCE_CASH") && enterpriseContext.includes("FINANCE_PAYABLES") && enterpriseContext.includes("FINANCE_RECEIVABLES"), "Enterprise assistant must explicitly guard the real accounting underscore regression");
assert(enterpriseContext.includes("FORMAT DE RÉPONSE ENRICHI") && enterpriseContext.includes("Markdown riche") && enterpriseContext.includes("tableaux"), "Enterprise assistant must request the existing enriched message format");
assert(enterpriseContext.includes("Aucun chiffre, nom, solde") && enterpriseContext.includes("ne prouve jamais qu’une donnée a été lue") && enterpriseContext.includes("données d’exemple non sollicitées"), "Enterprise assistant must forbid unsupported business facts and unsolicited fake examples");
assert(agentRuntime.includes("minimizeToolResult") && agentRuntime.includes("TOOL_RESULT_PRIVATE_KEYS") && agentRuntime.includes("ne le recopie jamais brut"), "Agent tool receipts must be minimized before model continuation and never dumped to users");
assert(assistantUi.includes("Niveau de raisonnement") && assistantUi.includes("reasoningAvailable") && aiProvider.includes("reasoning: { effort:"), "Reasoning-capable models must expose and receive a bounded reasoning effort");
assert(enterpriseConversations.includes("enterpriseAiConversationPreference.upsert") && enterpriseConversations.includes("isCatalogAiModelAllowed"), "Enterprise conversation configuration must validate canonical catalog models and persist preferences");
assert(enterpriseMessage.includes("enterpriseAiMessageFeedback.upsert") && enterpriseMessage.includes('message.role !== "assistant"'), "Enterprise feedback must persist only for assistant responses");
assert(!chatWorkspace.includes("useWeb") && !enterpriseWorkspace.includes("useWeb") && !enterpriseChat.includes("useWeb"), "Do not advertise a web-search source that DTSC does not implement");

for (const appName of ["Gmail", "Google Calendar", "Notion", "GitHub", "Linear", "Jira & Confluence", "Stripe"]) {
  assert(connectedAppsCatalog.includes(`name: \"${appName}\"`), `Connected applications catalog must include ${appName}`);
}
assert(connectedAppsCatalog.includes("MCP_SERVER_REGISTRY") && connectedAppsCatalog.includes("READY_TO_CONNECT") && connectedAppsCatalog.includes("CONNECTED") && connectedAppsCatalog.includes("PLATFORM_SETUP_REQUIRED"), "Connected applications must derive certification, platform OAuth readiness and per-user connection status from real server state");
assert(connectedAppsCatalog.includes("REAUTHORIZATION_REQUIRED") && connectedAppsCatalog.includes("listMcpOAuthConnectionGrants") && connectedAppsCatalog.includes("hasRequiredMcpOAuthScopes"), "Connected applications must detect stale OAuth grants without decrypting credentials");
assert(connectedAppsPage.includes("/api/ai/apps/oauth/connect") && connectedAppsPage.includes("/api/ai/apps/oauth/disconnect"), "Connected applications UI must expose real connect and disconnect actions only for eligible servers");
assert(connectedAppsPage.includes("Étapes de connexion") && connectedAppsPage.includes("Continuer avec") && connectedAppsPage.includes("Intégration prête côté DTSC"), "Connected applications UI must provide an interactive human OAuth journey and an honest platform-setup state");
assert(connectedAppsPage.includes("Autorisation à renouveler") && connectedAppsPage.includes("Renouveler l’autorisation") && connectedAppsPage.includes("DTSC n’utilisera pas la connexion"), "Connected applications UI must guide users through safe OAuth reauthorization when certified scopes change");
assert(connectedAppsPage.includes("Voir vos calendriers") && connectedAppsPage.includes("Vérifier vos disponibilités") && connectedAppsPage.includes("Lire les événements autorisés"), "Google Calendar OAuth scopes must remain humanized in FR/EN UX");
assert(connectedAppsPage.includes("Permissions demandées") && !connectedAppsPage.includes("scope.join"), "Connected applications UI must humanize OAuth permissions instead of exposing raw scope URLs");
assert(connectedAppsPage.includes("ne les expose jamais au modèle IA") && connectedAppsPage.includes("La déconnexion supprime l’autorisation locale"), "Connected applications UI must explain the OAuth security boundary in human language");

assert(mcpTypes.includes('"OAUTH_USER"'), "MCP server contract must support user OAuth without changing legacy auth modes");
assert(mcpRegistry.includes("oauthAllowedHosts") && mcpRegistry.includes("OAUTH_USER requires oauthClientIdEnvKey"), "OAuth servers must declare explicit client configuration and certified metadata hosts");
assert(mcpRegistry.includes("https://gmailmcp.googleapis.com/mcp/v1") && mcpRegistry.includes("https://calendarmcp.googleapis.com/mcp/v1"), "Official Gmail and Google Calendar MCP endpoints must be built into the certified registry");
assert(mcpRegistry.includes('oauthClientIdEnvKey: "MCP_GOOGLE_CLIENT_ID"') && mcpRegistry.includes('oauthClientSecretEnvKey: "MCP_GOOGLE_CLIENT_SECRET"'), "Built-in Google MCP servers must reuse the canonical server-only OAuth env configuration");
for (const calendarScope of ["calendar.calendarlist.readonly", "calendar.events.freebusy", "calendar.events.readonly"]) {
  assert(mcpRegistry.includes(`https://www.googleapis.com/auth/${calendarScope}`), `Google Calendar MCP registry must request official scope ${calendarScope}`);
}
assert(!mcpRegistry.includes("https://www.googleapis.com/auth/calendar.readonly"), "Google Calendar MCP registry must not fall back to the old broad calendar.readonly scope");
assert(mcpRegistry.includes("https://www.googleapis.com/auth/gmail.readonly") && !mcpRegistry.includes("https://www.googleapis.com/auth/gmail.compose"), "Gmail DTSC baseline must remain READ-only in this scope alignment");
assert(mcpRegistry.includes('allowedToolModes: ["READ"]') && mcpRegistry.includes("isMcpOAuthPlatformConfigured"), "Built-in MCP baseline must remain READ-only and fail closed when provider credentials are absent");
assert(mcpOauthScopes.includes("hasRequiredMcpOAuthScopes") && mcpOauthScopes.includes("required.every"), "OAuth scope coverage must use an exact reusable server-side helper");
assert(mcpOauthCrypto.includes("aes-256-gcm") && mcpOauthCrypto.includes("setAAD") && mcpOauthCrypto.includes("DTSC_MCP_OAUTH_ENCRYPTION_KEY"), "MCP OAuth credentials must be encrypted server-side with authenticated tenant-bound encryption");
assert(mcpOauth.includes("code_challenge_method") && mcpOauth.includes('"S256"') && mcpOauth.includes('url.searchParams.set("resource"'), "MCP OAuth must use PKCE S256 and resource indicators");
assert(mcpOauth.includes('url.searchParams.set("access_type", "offline")') && mcpOauth.includes('url.searchParams.set("prompt", "consent")'), "Google MCP OAuth must request durable server-side authorization for refresh-token continuity");
assert(mcpOauth.includes("oauth-protected-resource") && mcpOauth.includes("oauth-authorization-server") && mcpOauth.includes("openid-configuration"), "MCP OAuth must support protected-resource and authorization-server discovery");
assert(mcpOauthStore.includes("encryptedCredentials") && mcpOauthStore.includes("consumeMcpOAuthState") && !mcpOauthStore.includes("console.log"), "OAuth tokens and PKCE verifier must remain in the encrypted server store");
assert(mcpOauthStore.includes("listMcpOAuthConnectionGrants") && mcpOauthStore.includes('SELECT \"serverCode\", \"grantedScopes\"') && mcpOauthStore.includes("getMcpOAuthGrantedScopes"), "OAuth readiness must inspect granted scopes without decrypting stored credentials");
assert(mcpOauthAccess.includes("MCP_OAUTH_REAUTHORIZATION_REQUIRED") && mcpOauthAccess.includes("getMcpOAuthGrantedScopes") && mcpOauthAccess.includes("getValidMcpOAuthAccessToken"), "MCP transport authorization must fail closed before using a stale OAuth grant");
assert(mcpCallbackRoute.includes("effectiveCredentials") && mcpCallbackRoute.includes("server.oauthScopes") && mcpCallbackRoute.includes("credentials.scope.length"), "OAuth callback must preserve requested scopes when the provider omits the optional scope response field");
assert(calendarScopeRelease.includes("Renouveler l’autorisation Google Calendar") && calendarScopeRelease.includes("lecture seule"), "Calendar MCP scope alignment must be documented for users and automatic product awareness");
assert(oauthMigration.includes('CREATE TABLE "McpUserOAuthConnection"') && oauthMigration.includes('CREATE TABLE "McpUserOAuthState"'), "MCP OAuth persistence migration must create connection and one-time-state tables");
assert(!/DROP TABLE|DROP COLUMN|TRUNCATE/i.test(oauthMigration), "MCP OAuth migration must be additive");
assert(oauthMigration.includes('"userId", "organizationId", "serverCode"') && oauthMigration.includes("ON DELETE CASCADE"), "MCP OAuth credentials must be isolated by user, organization and server");
assert(personalOauthMigration.includes('ALTER COLUMN "organizationId" DROP NOT NULL') && personalOauthMigration.includes('McpUserOAuthConnection_personal_user_server_key'), "Personal OAuth must have a nullable FK and a partial unique index, with no synthetic tenant");
assert(!/DROP TABLE|DROP COLUMN|TRUNCATE/i.test(personalOauthMigration), "Personal OAuth migration must preserve old tenant records");
assert(mcpOauthCrypto.includes("?? 'PERSONAL'") && mcpOauthStore.includes("IS NOT DISTINCT FROM"), "Personal OAuth AES-GCM AAD and SQL lookups must bind to real user + nullable organization scope");
assert(mcpOauthStore.includes('"organizationId" IS NULL') && mcpOauthStore.includes("ON CONFLICT ${target} DO UPDATE"), "Personal and tenant grants must retain independent, race-safe upsert arbitration");
assert(mcpConnectRoute.includes('server.organizationScope === "TENANT"') && mcpCallbackRoute.includes('savedState.organizationId === null'), "TENANT MCP servers must never be connected through a personal OAuth state");
assert(connectedAppsCatalog.includes("ORGANIZATION_REQUIRED") && connectedAppsCatalog.includes("organizationId: input.organizationId"), "Connected apps must show only grants belonging to the current real OAuth scope");
assert(connectedAppsPage.includes("Vos autorisations restent distinctes") && !connectedAppsPage.includes("Sélectionnez une organisation active avant de connecter"), "Individuals must be able to connect GLOBAL-scope servers without an invented organization");
assert(mcpConnectRoute.includes("isSameOriginRequest") && mcpConnectRoute.includes("requireActiveOrganizationMembership") && mcpConnectRoute.includes("rateLimit"), "OAuth connect must enforce same-origin, active tenant membership and rate limiting");
assert(mcpCallbackRoute.includes("consumeMcpOAuthState") && mcpCallbackRoute.includes("activeOrganizationId !== savedState.organizationId"), "OAuth callback must consume state once and reject tenant-context changes");
assert(mcpDisconnectRoute.includes("revokeMcpOAuthConnection") && mcpDisconnectRoute.includes("localCredentialsDestroyed: true"), "OAuth disconnect must destroy the local encrypted credential even when remote revocation is unavailable");
assert(mcpTransport.includes("getAuthorizedMcpOAuthAccessToken") && mcpTransport.includes("MCP_OAUTH_USER_CONTEXT_REQUIRED"), "MCP transport must resolve only scope-current user tokens with explicit user and tenant context");
assert(mcpTransport.includes("organizationId: string | null") && mcpTransport.includes('input.server.organizationScope === "TENANT"') && mcpTransport.includes("MCP_OAUTH_ORGANIZATION_CONTEXT_REQUIRED"), "GLOBAL MCP OAuth must allow a personal null scope while TENANT servers refuse it");
assert(mcpUserScope.includes('activeContext === "GLOBAL_CLIENT" || activeContext === "COMMUNITY"') && mcpUserScope.includes("MCP_PERSONAL_CONTEXT_REQUIRED"), "Personal OAuth scope must be bound to actual personal context");
assert(mcpUserScope.includes('activeContext === "ORGANIZATION" || activeContext === "DTSC_INTERNAL"') && mcpUserScope.includes("activeOrganizationId !== organizationId"), "Enterprise/DTSC MCP tools must never fall back to personal credentials");
assert(mcpUserScope.includes('input.server.organizationScope === "TENANT"') && mcpUserScope.includes("MCP_TENANT_CONTEXT_REQUIRED"), "TENANT server must always require actual ORGANIZATION context");
assert(mcpToolAdapter.includes("resolveMcpUserAuthScope({ server, context: input.context })") && mcpResourceAdapter.includes("resolveMcpUserAuthScope({ server, context: input.context })"), "Tools and resources must share the session-bound OAuth scope resolver");
assert(mcpToolAdapter.includes('snapshot.version !== binding.certifiedDiscoveryVersion') && mcpToolAdapter.indexOf("MCP_DISCOVERY_VERSION_NOT_CERTIFIED") < mcpToolAdapter.indexOf('method: "tools/call"'), "MCP runtime must reject discovery drift before remote tool call");
assert(!mcpToolAdapter.includes('organizationId: input.context.organizationId || ""') && !mcpResourceAdapter.includes('organizationId: input.context.organizationId || ""'), "MCP adapters must never manufacture an empty organization grant");
assert(mcpResourceAdapter.includes("certifiedDiscoveryVersion") && mcpResourceAdapter.includes("MCP_RESOURCE_DISCOVERY_VERSION_NOT_CERTIFIED") && mcpResourceAdapter.indexOf("snapshot.version !== binding.certifiedDiscoveryVersion") < mcpResourceAdapter.indexOf('method: "resources/read"'), "MCP resources must check pinned discovery version before remote READ and fail closed for legacy configurations");
assert(googleMcpReadPolicy.includes('"get_message"') && googleMcpReadPolicy.includes('"search_threads"') && googleMcpReadPolicy.includes('"list_events"') && googleMcpReadPolicy.includes('"search_events"'), "Google developer-preview MCP READ allowlists must name reviewed operations");
for (const dangerous of ['"create_draft"', '"label_message"', '"create_event"', '"update_event"', '"delete_event"']) {
  assert(!googleMcpReadPolicy.includes(dangerous), `Google MCP mutation ${dangerous} must not be exposed as READ`);
}
assert(googleMcpBindings.includes("isApprovedMcpReadToolName(binding.serverCode, binding.remoteToolName)") && mcpToolAdapter.includes("isApprovedMcpReadToolName(server.code, binding.remoteToolName)"), "Both configuration and runtime must reject unreviewed Google MCP operations");
assert(mcpGovernance.includes('eventType: "TOOL_CALL", status: "SUCCESS"') && mcpGovernance.includes("_max: { createdAt: true }") && mcpGovernance.includes("readEvidence:"), "MCP real-READ evidence must come only from actual successful remote tool calls, never OAuth or discovery");
assert(mcpConsoleUi.includes("server.readEvidence === null") && mcpConsoleUi.includes("Ces lectures passées ne prouvent pas que le service répond maintenant."), "MCP Console must distinguish observed historical success, telemetry outage and owner E2E certification");




assert(collaboratorComposer.includes('aiT("aiCopilot")') && collaboratorComposer.includes("PROPOSE_REPLY") && collaboratorI18n.includes("translateCollaborationExperience") && collaboratorI18nFr.includes('"aiCopilot": "Copilote IA DTSC"') && collaboratorI18nEn.includes('"aiCopilot": "DTSC AI copilot"'), "Mes collaborateurs composer must expose the DTSC AI drafting copilot through the canonical FR/EN i18n contract");
assert(collaboratorComposer.includes("MAX_COMPOSER_HEIGHT = 144") && collaboratorComposer.includes('className="block max-h-44 min-h-9 w-full') && collaboratorComposer.includes("data-collaboration-composer-actions") && collaboratorComposer.includes("border-t border-dtsc-border/70"), "Collaboration AI drafts must use a full-width mobile composer with a separate professional action rail");
assert(!collaboratorComposer.includes('className="flex min-w-0 items-end gap-2 rounded-[1.35rem]'), "Collaboration composer must not squeeze long AI drafts between horizontal action buttons");
assert(collaboratorComposer.includes('aiT("aiPrivacyNote")') && collaboratorI18nFr.includes("vous décidez toujours de l’envoi") && collaboratorI18nFr.includes("n’envoie aucun message à votre place") && collaboratorI18nEn.includes("always decide whether to send") && collaboratorI18nEn.includes("sends no message on your behalf"), "Collaboration AI drafting must keep explicit user control over sending in the canonical FR/EN i18n source of truth");
assert(collaboratorAiCompose.includes("routeAiStream") && collaboratorAiCompose.includes("prepareAiTurn"), "Collaboration AI drafting must use the canonical DTSC AI runtime");
assert(collaboratorAiCompose.includes("isSameOriginRequest") && collaboratorAiCompose.includes("rateLimit") && collaboratorAiCompose.includes("getSession"), "Collaboration AI drafting must keep same-origin, session and rate-limit protections");
assert(collaboratorAiCompose.includes("Retourne uniquement le texte final") && collaboratorAiCompose.includes("L’envoi reste une action distincte"), "Collaboration AI drafting must return a draft without pretending to send it");

assert(vercel.includes('"main": true') && vercel.includes('"*": false') && vercel.includes("ignoreCommand"), "Vercel must remain production-only from main");
console.log("Assistant UI/UX, rich chatbot output, versioned product awareness, current Google MCP OAuth scopes, canonical module labels, encrypted tenant-safe OAuth, mobile collaboration composer and production-only CI/CD QA passed.");

const sharedComposer = read("components/chat/assistant-conversation-ui.tsx");
assert(sharedComposer.includes("data-assistant-composer-input") && sharedComposer.includes("Math.min(height, COMPOSER_MAX_HEIGHT)") && sharedComposer.includes("COMPOSER_MAX_HEIGHT = 240") && sharedComposer.includes("ResizeObserver"), "Assistant composer must grow within a bounded height");
// Lot 8 1/4 (#1479): « Réutiliser » becomes an in-place edit that creates a version; history is never rewritten.
assert(chatWorkspace.includes("<AssistantInlineEdit") && enterpriseWorkspace.includes("<AssistantInlineEdit") && chatWorkspace.includes("data-assistant-edit-prompt") && enterpriseWorkspace.includes("data-assistant-edit-prompt"), "Both assistants must let a persisted question be edited as a new version");
