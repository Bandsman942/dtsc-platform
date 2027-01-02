"use client";

import { AssistantAttachmentChips, useAssistantAttachments } from "@/components/chat/assistant-attachments";
import { useQueuedQuestions } from "@/components/chat/use-queued-questions";
import type { AssistantAttachmentView } from "@/lib/ai/assistant-attachment-contract";
import { Archive, Copy, Download, FolderPlus, Info, Pencil, Pin, PinOff, Plus, RotateCcw, Settings2, Share2, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { PersonalDocumentPicker, PersonalWork } from "@/components/chat/personal-work";
import { AssistantMemoryDialog } from "@/components/chat/assistant-memory-dialog";
import { AssistantArtifactStudio, AssistantArtifactOpen } from "@/components/chat/assistant-artifact-studio";
import { AGENT_OPEN_STUDIO_EVENT, type AgentOpenStudioDetail } from "@/components/chat/assistant-agent-panel";
import { AssistantResponseBody } from "@/components/chat/assistant-rich-content";
import { AssistantThinkingIndicator } from "@/components/chat/assistant-thinking-indicator";
import { ASSISTANT_EVENT_MEDIA_TYPE, readAssistantResponse } from "@/lib/ai/assistant-text-stream";
import { translate } from "@/lib/i18n";
import { useScopedAssistantDraft } from "@/components/chat/use-scoped-assistant-draft";
import { ActionMenu } from "@/components/ui/action-menu";
import { useComposerClearance } from "@/components/chat/use-composer-clearance";
import { AssistantComposer, AssistantConversationSettingsDialog, AssistantEmptyState, AssistantHistoryRecovery, AssistantInlineEdit, AssistantMessage, AssistantVersionSwitcher, type AssistantMessageVersion, type AssistantPreferenceState } from "@/components/chat/assistant-conversation-ui";
import { AiAgentRunDock } from "@/components/chat/ai-agent-run-dock";
import { buildAssistantCommands, useAssistantMemoryTemplates } from "@/components/chat/assistant-commands";
import { AssistantApprovals } from "@/components/chat/assistant-approvals";
import { AiToolActionHistory } from "@/components/chat/ai-tool-action-history";
import { AssistantChoiceField, AssistantMessageAction, AssistantStepsBlock, AssistantThreadLog, PendingApprovalsLink } from "@/components/chat/assistant-thread-ui";
import { parseAssistantSteps, type AssistantStep } from "@/lib/ai/assistant-steps";
import { AssistantDailyCount, type AssistantRailFilter, AssistantModeSwitch, AssistantShell, ConversationRail, ConversationRailGroup, ConversationRailRow, ThreadHeader } from "@/components/chat/assistant-shell";
import { Button } from "@/components/ui/button";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { toastError, toastInfo, toastSuccess } from "@/lib/client-toast";
import { formatRelativeUserDateTime, formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";
import { chatHistoryBucket, globalChatHistoryState } from "@/lib/ai/chat-history-window";
import { MODEL_CONTEXT_NOTICE } from "@/lib/ai/chat-context-budget";
import { getIteration05UserGuide } from "@/lib/user-guides/iteration05-guides";

type Preference = AssistantPreferenceState & { pinnedAt: string | null; archivedAt: string | null };
type ConversationSummary = { id: string; title: string; projectId: string | null; projectName: string | null; project?: { id: string; name: string } | null; updatedAt: string; _count?: { messages: number }; preference?: Preference };
type ConversationProject = { id: string; name: string; _count?: { conversations: number } };
type ChatMessage = { id: string; localOnly?: boolean; role: "user" | "assistant" | "system"; content: string; createdAt?: string; feedbackValue?: number | null; noticeCode?: string | null; contextWindowNear?: boolean | null; version?: AssistantMessageVersion | null; stepsJson?: unknown; steps?: AssistantStep[]; attachments?: AssistantAttachmentView[] };
/** A turn of the conversation mode: a new question, an edited question or a regenerated answer (lot 8 1/4). */
type ChatTurn = { content: string; editMessageId?: string; regenerateMessageId?: string; attachments?: AssistantAttachmentView[] };
type Filter = AssistantRailFilter;
type AssistantErrorBody = { reasonCode?: string; error?: string; code?: string } | null;

const subscribeToHydration = () => () => {};
const clientHydrationSnapshot = () => true;
const serverHydrationSnapshot = () => false;

const EMPTY_PREFERENCE: Preference = { pinnedAt: null, archivedAt: null, modelOverride: null, responseStyle: null, responseLength: null, reasoningEffort: "AUTO", useCompanyContext: false, useHistory: true, useConnectedApps: true, useKnowledge: true, customInstructions: null };

function getAssistantRequestError(body: AssistantErrorBody, en: boolean) {
  const reasonCode = body?.reasonCode || body?.error || body?.code || "";
  if (reasonCode === "DAILY_LIMIT_REACHED") return en ? "Daily AI limit reached." : "Limite IA journalière atteinte.";
  if (reasonCode === "RATE_LIMITED") return en ? "Too many requests. Please try again shortly." : "Trop de requêtes. Réessayez dans quelques instants.";
  if (reasonCode === "MODEL_UNAVAILABLE") return en ? "The selected AI model is not available in this context." : "Le modèle IA sélectionné n’est pas disponible dans ce contexte.";
  if (["ORGANIZATION_CONTEXT_REQUIRED", "ORGANIZATION_ACCESS_DENIED", "MODULE_CONTEXT_FORBIDDEN"].includes(reasonCode)) {
    return en ? "This assistant context is not available for your current session." : "Ce contexte de l’assistant n’est pas disponible pour votre session actuelle.";
  }
  if (["MODEL_ACCESS_DENIED", "PROVIDER_LIMIT_REACHED", "AUTHENTICATION_FAILED"].includes(reasonCode)) return en ? "No AI model can answer right now. Try again in a few minutes." : "Aucun modèle IA ne peut répondre pour le moment. Réessayez dans quelques minutes.";
  if (reasonCode === "CONTENT_REJECTED") return en ? "This request was refused because of its content. Change it, then send it again." : "Cette demande a été refusée à cause de son contenu. Modifiez-la, puis renvoyez-la.";
  if (reasonCode === "PROVIDER_UNAVAILABLE") return en ? "The AI service is temporarily unavailable." : "Le service IA est temporairement indisponible.";
  if (reasonCode === "CONTEXT_TOO_LARGE") return en ? "This conversation is too large for the selected model." : "Cette conversation est trop volumineuse pour le modèle sélectionné.";
  if (reasonCode === "STREAM_INTERRUPTED") return en ? "The AI response was interrupted. Please try again." : "La réponse de l’IA a été interrompue. Réessayez.";
  return en ? "Assistant temporarily unavailable." : "Assistant momentanément indisponible.";
}

export function ChatWorkspaceV2({
  personalWorkspace,
  initialConversations,
  initialProjects,
  collaborationGroups,
  initialConversationId,
  userPreferences,
  usage,
  models,
  assistantDefaults,
}: {
  personalWorkspace: boolean;
  initialConversations: ConversationSummary[];
  initialProjects: ConversationProject[];
  collaborationGroups: Array<{ id: string; name: string }>;
  initialConversationId?: string;
  userPreferences: UserDatePreferences;
  usage: { messagesToday: number; dailyMessageLimit: number; tokensToday: number; dailyTokenLimit: number; resetAt?: string };
  models: Array<{ id: string; label: string; reasoning?: boolean }>;
  assistantDefaults: { preferredModel: string | null; responseStyle: string; responseLength: string };
}) {
  const locale = useAppLocale() || "fr";
  const en = locale === "en";
  const [conversations, setConversations] = useState(initialConversations.map(withDefaultPreference));
  const [projects, setProjects] = useState(initialProjects);
  const [activeConversationId, setActiveConversationIdState] = useState(initialConversationId || initialConversations[0]?.id || "");
  const activeConversationIdRef = useRef(activeConversationId);
  const requestRef = useRef<AbortController | null>(null);
  const historyEpochRef = useRef(0);
  const recoveryReadRef = useRef(false);
  const [historyRecovery, setHistoryRecovery] = useState<{ id: string | null; state: "uncertain" | "stopped" | "saved" } | null>(null);
  const [recoveringHistory, setRecoveringHistory] = useState(false);
  const setActiveConversationId = useCallback((id: string) => {
    if (id === activeConversationIdRef.current) return;
    requestRef.current?.abort();
    historyEpochRef.current++;
    setMemoryOpen(false);
    setArtifactSource(null);
    setHistoryRecovery(null);
    activeConversationIdRef.current = id;
    setActiveConversationIdState(id);
    setMessages([]);
  }, []);
  useEffect(() => () => requestRef.current?.abort(), []);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput, setDraftForScope] = useScopedAssistantDraft(activeConversationId);
  const [isStreaming, setIsStreaming] = useState(false);
  const [thinkingMessageId, setThinkingMessageId] = useState<string | null>(null);
  const hydrated = useSyncExternalStore(subscribeToHydration, clientHydrationSnapshot, serverHydrationSnapshot);
  const [historyOpen, setHistoryOpen] = useState(!initialConversationId);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const [historyPage, setHistoryPage] = useState<{ key: string; ids: string[]; hasMore: boolean; nextOffset: number } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const historyRequestRef = useRef<AbortController | null>(null);
  const [historyFullId, setHistoryFullId] = useState("");
  const [providerContextId, setProviderContextId] = useState("");
  const [agentContinuation, setAgentContinuation] = useState<{ id: string; prompt: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [mode, setMode] = useState<"chat" | "agent">("chat");
  const [agentActive, setAgentActive] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsTarget = useRef("");
  const [settingsDraft, setSettingsDraft] = useState<AssistantPreferenceState>(EMPTY_PREFERENCE);
  const [renameTarget, setRenameTarget] = useState<ConversationSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [shareToGroupOpen, setShareToGroupOpen] = useState(false);
  const [projectDialog, setProjectDialog] = useState<"create" | "rename" | "delete" | null>(null);
  const [selectedProject, setSelectedProject] = useState<ConversationProject | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState("");
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [selectingVersion, setSelectingVersion] = useState(false);
  const memoryTemplates = useAssistantMemoryTemplates("personal", locale);
  const composerAttachments = useAssistantAttachments({ surface: "CHAT", locale });
  // Lot 9 3/5: a question typed during an answer waits its turn, in the page only.
  const queue = useQueuedQuestions(activeConversationId);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [artifactSource, setArtifactSource] = useState<{ conversationId: string; messageId: string; document?: AgentOpenStudioDetail["document"]; action?: AgentOpenStudioDetail["action"] } | null>(null);
  // Lot 9 4/5: the agent's Results panel opens what it produced in this Studio.
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<AgentOpenStudioDetail>).detail;
      if (!detail || detail.scope !== "personal" || detail.conversationId !== activeConversationIdRef.current) return;
      setArtifactSource({ conversationId: detail.conversationId, messageId: detail.messageId, document: detail.document, action: detail.action });
    };
    window.addEventListener(AGENT_OPEN_STUDIO_EVENT, open);
    return () => window.removeEventListener(AGENT_OPEN_STUDIO_EVENT, open);
  }, []);
  const [dailyUsage, setDailyUsage] = useState(usage);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const followOutputRef = useRef(true);
  const writingAreaRef = useRef<HTMLDivElement>(null);
  useComposerClearance(writingAreaRef);

  const activeConversation = useMemo(() => conversations.find((item) => item.id === activeConversationId) || null, [activeConversationId, conversations]);
  const activePreference = activeConversation?.preference || EMPTY_PREFERENCE;
  const historyKey = JSON.stringify([filter, query.trim(), historyRefreshKey]);
  const pageMatches = historyPage?.key === historyKey;
  const visibleConversations = useMemo(() => {
    if (!pageMatches || !historyPage) return [];
    const byId = new Map(conversations.map(item => [item.id, item]));
    return historyPage.ids.flatMap(id => { const item = byId.get(id); return item ? [item] : []; });
  }, [conversations, historyPage, pageMatches]);
  const fetchHistory = useCallback(async (offset = 0) => {
    historyRequestRef.current?.abort();
    const controller = new AbortController();
    historyRequestRef.current = controller;
    setHistoryLoading(true); setHistoryError(false);
    try {
      const params = new URLSearchParams({ history: "1", filter, q: query.trim(), offset: String(offset) });
      const response = await fetch("/api/conversations?" + params.toString(), { cache: "no-store", signal: controller.signal });
      const body = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(body?.conversations)) throw new Error("HISTORY_UNAVAILABLE");
      if (controller.signal.aborted) return;
      const page = (body.conversations as ConversationSummary[]).map(withDefaultPreference);
      setConversations(current => { const byId = new Map(current.map(item => [item.id, item])); page.forEach(item => byId.set(item.id, item)); return Array.from(byId.values()); });
      setHistoryPage(current => ({ key: historyKey, ids: Array.from(new Set([...(offset && current?.key === historyKey ? current.ids : []), ...page.map(item => item.id)])), hasMore: body.hasMore === true, nextOffset: Number(body.nextOffset) || offset + page.length }));
    } catch { if (!controller.signal.aborted) setHistoryError(true); }
    finally { if (historyRequestRef.current === controller) { historyRequestRef.current = null; setHistoryLoading(false); } }
  }, [filter, query, historyKey]);
  useEffect(() => {
    const timer = window.setTimeout(() => void fetchHistory(), query.trim() ? 250 : 0);
    return () => { window.clearTimeout(timer); historyRequestRef.current?.abort(); };
  }, [fetchHistory, query]);
  const grouped = useMemo(() => {
    const groups = new Map<string, { label: string; project?: ConversationProject; items: ConversationSummary[] }>();
    for (const project of projects) {
      if (filter === "ALL" && !query.trim()) groups.set("project:" + project.id, { label: project.name, project, items: [] });
    }
    for (const conversation of visibleConversations) {
      const projectId = conversation.project?.id || conversation.projectId;
      const project = projects.find(item => item.id === projectId);
      const bucket = chatHistoryBucket(conversation.updatedAt, new Date(), userPreferences.timezone, en);
      const key = projectId ? "project:" + projectId : conversation.projectName ? "legacy:" + conversation.projectName : "date:" + bucket.key;
      const group = groups.get(key) || { label: conversation.project?.name || conversation.projectName || bucket.label, project, items: [] };
      group.items.push(conversation);
      groups.set(key, group);
    }
    return Array.from(groups.entries());
  }, [en, filter, projects, query, userPreferences.timezone, visibleConversations]);

  async function refreshConversations(nextId?: string) {
    const [conversationResponse, projectResponse] = await Promise.all([fetch("/api/conversations"), fetch("/api/conversation-projects")]);
    const conversationBody = await conversationResponse.json().catch(() => null);
    const projectBody = await projectResponse.json().catch(() => null);
    if (conversationResponse.ok) setConversations(current => { const byId = new Map(current.map(item => [item.id, item])); (conversationBody?.conversations || []).map(withDefaultPreference).forEach((item: ConversationSummary) => byId.set(item.id, item)); return Array.from(byId.values()); });
    setHistoryRefreshKey(current => current + 1);
    if (projectResponse.ok) setProjects(projectBody?.projects || []);
    if (nextId) setActiveConversationId(nextId);
  }

  const loadConversation = useCallback(async (id: string, reconcile = false) => {
    if (!id) { setMessages([]); return false; }
    const epoch = historyEpochRef.current;
    const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (historyEpochRef.current !== epoch || activeConversationIdRef.current !== id || (requestRef.current && !reconcile)) return false;
    if (!response.ok || !Array.isArray(body?.conversation?.messages)) { toastError(en ? "Unable to load this conversation." : "Impossible de charger cette conversation."); return false; }
    setMessages(body?.conversation?.messages || []);
    if (body?.conversation?.preference) setConversations(current => {
      const previous = current.find(item => item.id === id);
      const { messages: loadedMessages, ...summary } = body.conversation;
      const next = withDefaultPreference({ ...previous, ...summary, _count: { messages: loadedMessages.length } });
      return [...current.filter(item => item.id !== id), next];
    });
    return true;
  }, [en]);

  useEffect(() => { void refreshConversations(); }, []);
  // Stable thread URLs and browser navigation remain within the assistant workspace.
  useEffect(() => {
    const onPopState = () => {
      const id = new URLSearchParams(window.location.search).get("conversationId");
      if (id) { setActiveConversationId(id); setHistoryOpen(false); }
      else { setHistoryOpen(true); }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [setActiveConversationId]);
  useEffect(() => {
    if (!activeConversationId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("conversationId") !== activeConversationId) {
      url.searchParams.set("conversationId", activeConversationId);
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }, [activeConversationId]);
  useEffect(() => { void loadConversation(activeConversationId); }, [activeConversationId, loadConversation]);
  useEffect(() => {
    const container = messageScrollRef.current;
    if (!container || !followOutputRef.current) return;
    const frame = requestAnimationFrame(() => { container.scrollTop = container.scrollHeight; });
    return () => cancelAnimationFrame(frame);
  }, [messages, isStreaming]);
  function openSettings() {
    if (isStreaming || agentActive || savingSettings || creating) return;
    settingsTarget.current = activeConversationId;
    setSettingsDraft({
      modelOverride: activePreference.modelOverride,
      responseStyle: activePreference.responseStyle || assistantDefaults.responseStyle,
      responseLength: activePreference.responseLength || assistantDefaults.responseLength,
      reasoningEffort: activePreference.reasoningEffort || "AUTO",
      useKnowledge: activePreference.useKnowledge ?? true,
      useAccountProfile: personalWorkspace && Boolean(activePreference.useAccountProfile),
      useProfessionalProfile: personalWorkspace && Boolean(activePreference.useProfessionalProfile),
      usePersonalActivities: personalWorkspace && Boolean(activePreference.usePersonalActivities),
      usePersonalMemory: personalWorkspace && Boolean(activePreference.usePersonalMemory),
      usePersonalAgenda: personalWorkspace && Boolean(activePreference.usePersonalAgenda),
      focusDocumentId: personalWorkspace ? activePreference.focusDocumentId ?? null : null,
      useHistory: activePreference.useHistory ?? true,
      useConnectedApps: activePreference.useConnectedApps ?? true,
      customInstructions: activePreference.customInstructions,
    });
    setSettingsOpen(true);
  }

  async function refreshAgentHistory(id: string) {
    try {
      if (!activeConversationIdRef.current) setActiveConversationId(id);
      await refreshConversations();
      return activeConversationIdRef.current === id ? await loadConversation(id) : false;
    } catch { return false; }
  }

  async function createConversation(continuationDraft?: string) {
    if (creating || isStreaming) return;
    setCreating(true);
    try {
      const response = await fetch("/api/conversations", { method: "POST" });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.conversation?.id) throw new Error("CREATE_FAILED");
      if (continuationDraft) { setDraftForScope(body.conversation.id, continuationDraft); setMode("chat"); }
      await refreshConversations(body.conversation.id);
      setMessages([]);
      setFilter("ALL");
      setQuery("");
      setHistoryOpen(false);
    } catch {
      toastError(en ? "Unable to create a conversation." : "Impossible de créer la conversation.");
    } finally { setCreating(false); }
  }

  async function patchConversation(payload: Record<string, unknown>, success?: string, targetId = activeConversation?.id) {
    if (!targetId) return false;
    const response = await fetch(`/api/conversations/${encodeURIComponent(targetId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      toastError(body?.error === "DOCUMENT_UNAVAILABLE" ? translate(locale, "personalWork.missingDocument")
        : body?.error === "PERSONAL_WORKSPACE_REQUIRED" || response.status === 404
        ? (en ? "Workspace changed. Reload before saving." : "L’espace a changé. Rechargez avant d’enregistrer.")
        : (en ? "Action failed." : "Action impossible."));
      return false;
    }
    if (body?.preference) setConversations(current => current.map(item => item.id === targetId ? { ...item, preference: body.preference } : item));
    if (success) toastSuccess(success);
    if (payload.action !== "configure") await refreshConversations();
    else setHistoryRefreshKey(value => value + 1);
    return true;
  }

  async function toggleDocuments() {
    if (!activeConversationId || !activeConversation) { openSettings(); return; }
    if (savingSettings || isStreaming || agentActive) return;
    setSavingSettings(true);
    try {
      await patchConversation({ action: "configure", useKnowledge: !activePreference.useKnowledge });
    } catch {
      toastError(en ? "Check your connection and try again." : "Vérifiez votre connexion puis réessayez.");
    } finally { setSavingSettings(false); }
  }

  async function saveSettings() {
    if (savingSettings || creating || isStreaming || agentActive) return;
    if (settingsTarget.current !== activeConversationIdRef.current) {
      setSettingsOpen(false);
      toastError(en ? "Open Sources again in this conversation." : "Rouvrez Sources dans cette conversation.");
      return;
    }
    setSavingSettings(true);
    try {
      let target = activeConversationId;
      if (!target) {
        const response = await fetch("/api/conversations", { method: "POST" });
        const created = (await response.json()).conversation;
        if (!response.ok || !created?.id) throw new Error("CREATE_FAILED");
        target = created.id;
        settingsTarget.current = target;
        setConversations(current => [withDefaultPreference(created), ...current]);
        if (input) setDraftForScope(target, input);
        setActiveConversationId(target);
      }
      const ok = await patchConversation({ action: "configure", ...settingsDraft },
        en ? "Conversation settings saved." : "Réglages de la conversation enregistrés.", target);
      if (ok) setSettingsOpen(false);
    } catch {
      toastError(en ? "Check your connection and try again." : "Vérifiez votre connexion puis réessayez.");
    } finally { setSavingSettings(false); }
  }

  async function renameConversation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!renameTarget) return;
    const ok = await patchConversation({ action: "update", title: String(form.get("title") || ""), projectId: String(form.get("projectId") || "") }, en ? "Conversation updated." : "Conversation actualisée.", renameTarget.id);
    if (ok) setRenameTarget(null);
  }

  async function deleteConversation() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!response.ok) return toastError(en ? "Unable to delete the conversation." : "Impossible de supprimer la conversation.");
    setDeleteTarget(null); setConversations(current => current.filter(item => item.id !== id));
    if (activeConversationIdRef.current === id) { setMessages([]); setActiveConversationId(""); }
    await refreshConversations();
    toastSuccess(en ? "Conversation deleted." : "Conversation supprimée.");
  }

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") || "").trim();
    if (!name) return;
    const endpoint = selectedProject && projectDialog === "rename" ? `/api/conversation-projects/${selectedProject.id}` : "/api/conversation-projects";
    const response = await fetch(endpoint, { method: selectedProject && projectDialog === "rename" ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    if (!response.ok) return toastError(en ? "Unable to save project." : "Impossible d’enregistrer le projet.");
    setProjectDialog(null); setSelectedProject(null); await refreshConversations(activeConversationId);
  }

  async function deleteProject() {
    if (!selectedProject) return;
    const response = await fetch(`/api/conversation-projects/${selectedProject.id}`, { method: "DELETE" });
    if (!response.ok) return toastError(en ? "Unable to delete project." : "Impossible de supprimer le projet.");
    setProjectDialog(null); setSelectedProject(null); await refreshConversations(activeConversationId);
  }

  async function recoverHistory() {
    if (requestRef.current || recoveryReadRef.current || !historyRecovery) return;
    const id = historyRecovery.id;
    const epoch = historyEpochRef.current;
    recoveryReadRef.current = true;
    setRecoveringHistory(true);
    try {
      if (id) {
        if (activeConversationIdRef.current !== id) return;
        if (await loadConversation(id)) {
          if (historyEpochRef.current === epoch) setHistoryRecovery(null);
          toastInfo(translate(locale, "assistantRich.historyRead"));
        }
      } else {
        await refreshConversations();
        if (historyEpochRef.current !== epoch) return;
        setMessages([]);
        setHistoryOpen(true);
        setHistoryRecovery(null);
        toastInfo(translate(locale, "assistantRich.historyChoose"));
      }
    } catch { toastError(translate(locale, "assistantRich.historyReadError")); }
    finally { recoveryReadRef.current = false; setRecoveringHistory(false); }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || composerAttachments.uploading) return;
    if (isStreaming) {
      // Files leave with a question sent now; a queued question is text only.
      if (composerAttachments.views.length) return toastInfo(translate(locale, "aiHarness.queueNoFiles"));
      if (queue.add(content)) setInput(""); else toastInfo(translate(locale, "aiHarness.queueFull"));
      return;
    }
    await runTurn({ content, attachments: composerAttachments.views });
  }


  async function runTurn(turn: ChatTurn) {
    const content = turn.content;
    const versionTurn = Boolean(turn.editMessageId || turn.regenerateMessageId);
    if ((!content && !turn.regenerateMessageId) || agentActive || isStreaming || requestRef.current || recoveryReadRef.current || historyRecovery || activePreference.archivedAt || historyState === "full" || (versionTurn && !activeConversationId)) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++historyEpochRef.current;
    let turnConversationId = activeConversationId;
    let confirmed = false;
    const turnAttachments = versionTurn ? [] : turn.attachments || [];
    const userMessage: ChatMessage = { id: crypto.randomUUID(), localOnly: true, role: "user", content, createdAt: new Date().toISOString(), attachments: turnAttachments };
    const assistantId = crypto.randomUUID();
    const placeholder: ChatMessage = { id: assistantId, localOnly: true, role: "assistant", content: "", createdAt: new Date().toISOString() };
    setMessages((current) => {
      // An edited question replaces itself and what followed; a regenerated answer replaces only itself.
      if (turn.editMessageId) { const at = current.findIndex(item => item.id === turn.editMessageId); return [...(at < 0 ? current : current.slice(0, at)), userMessage, placeholder]; }
      if (turn.regenerateMessageId) return [...current.filter(item => item.id !== turn.regenerateMessageId), placeholder];
      return [...current, userMessage, placeholder];
    });
    setEditingMessageId(null);
    if (!versionTurn) setInput("");
    setThinkingMessageId(assistantId); setIsStreaming(true); followOutputRef.current = true;
    try {
      const response = await fetch("/api/chat/v2", { method: "POST", headers: { "Content-Type": "application/json", Accept: ASSISTANT_EVENT_MEDIA_TYPE }, signal: controller.signal, body: JSON.stringify({ conversationId: activeConversationId || undefined, content, editMessageId: turn.editMessageId, regenerateMessageId: turn.regenerateMessageId, ...(turnAttachments.length ? { attachmentIds: turnAttachments.map((attachment) => attachment.id) } : {}) }) });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => null) as AssistantErrorBody;
        if (body?.reasonCode === "CONVERSATION_HISTORY_FULL" && historyEpochRef.current === epoch) {
          setHistoryFullId(turnConversationId);
          setMessages(current => current.filter(item => item.id !== userMessage.id && item.id !== assistantId));
          if (versionTurn) { requestRef.current = null; await loadConversation(turnConversationId, true); }
          else setInput(content);
          return;
        }
        if (body?.reasonCode === "ATTACHMENTS_UNAVAILABLE" && historyEpochRef.current === epoch) {
          setMessages(current => current.filter(item => item.id !== userMessage.id && item.id !== assistantId));
          setInput(content);
          composerAttachments.setMessage(translate(locale, "aiHarness.attachmentSendError"));
          return;
        }
        if (body?.reasonCode === "VERSION_UNAVAILABLE" && historyEpochRef.current === epoch) {
          requestRef.current = null;
          await loadConversation(turnConversationId, true);
          toastError(translate(locale, "aiHarness.versionError"));
          return;
        }
        if (body?.reasonCode === "CONTEXT_TOO_LARGE" && historyEpochRef.current === epoch) setProviderContextId(turnConversationId);
        // The server closed the turn: the question is kept without an answer, ready to be changed or sent again.
        const keptId = response.headers.get("X-Conversation-Id");
        if (keptId && historyEpochRef.current === epoch && !controller.signal.aborted) {
          turnConversationId = keptId;
          activeConversationIdRef.current = keptId;
          setActiveConversationIdState(keptId);
          if (!turn.regenerateMessageId) setDailyUsage((current) => ({ ...current, messagesToday: Math.min(current.dailyMessageLimit, current.messagesToday + 1) }));
          await refreshConversations();
          if (await loadConversation(keptId, true)) { toastError(getAssistantRequestError(body, en)); return; }
        }
        throw new Error(getAssistantRequestError(body, en));
      }
      const createdId = response.headers.get("X-Conversation-Id");
      // The files now belong to the sent question.
      if (turnAttachments.length) composerAttachments.clear();
      controller.signal.throwIfAborted();
      if (createdId && createdId !== activeConversationId) {
        turnConversationId = createdId;
        activeConversationIdRef.current = createdId;
        setActiveConversationIdState(createdId);
      }
      if (response.headers.get("X-DTSC-Context-Limit") === "model") setProviderContextId(turnConversationId);
      const terminal = await readAssistantResponse(response, controller.signal, chunk => {
        if (chunk.trim()) setThinkingMessageId(null);
        setMessages(current => current.map(item => item.id === assistantId ? {...item, content: item.content + chunk} : item));
      }, step => setMessages(current => current.map(item => item.id === assistantId ? {...item, steps: [...(item.steps || []), step]} : item)));
      controller.signal.throwIfAborted();
      setThinkingMessageId(null);
      confirmed = terminal === "completed";
      setDailyUsage((current) => ({ ...current, messagesToday: Math.min(current.dailyMessageLimit, current.messagesToday + 1) }));
      const persistedId = createdId || activeConversationId;
      await refreshConversations();
      if (!controller.signal.aborted && persistedId && activeConversationIdRef.current === persistedId) {
        if (!await loadConversation(persistedId, true)) throw new Error("HISTORY_UNAVAILABLE");
      }
    } catch (error) {
      // A disconnected request may already have been persisted. No automatic resend.
      if (historyEpochRef.current !== epoch || activeConversationIdRef.current !== turnConversationId) return;
      setMessages(current => current.filter(item => item.id !== assistantId || Boolean(item.content)));
      setHistoryRecovery({id: turnConversationId || null, state: confirmed ? "saved" : controller.signal.aborted ? "stopped" : "uncertain"});
      if (!controller.signal.aborted && !confirmed) {
        const detail = error instanceof Error && !/^(ASSISTANT_|STREAM_INTERRUPTED|HISTORY_UNAVAILABLE)/.test(error.message) ? error.message : translate(locale, "assistantRich.historyUncertain");
        toastError(detail);
      }
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setThinkingMessageId(null);
      setIsStreaming(false);
    }
  }

  /** Show another version of a message; the thread then follows that version. */
  async function selectVersion(messageId: string) {
    const id = activeConversationId;
    if (!id || selectingVersion || isStreaming || requestRef.current || agentActive) return;
    setSelectingVersion(true);
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "select-version", messageId }) });
      if (!response.ok) toastError(translate(locale, "aiHarness.versionError"));
      setEditingMessageId(null);
      await loadConversation(id, true);
    } finally { setSelectingVersion(false); }
  }

  async function reactToMessage(message: ChatMessage, value: 1 | -1) {
    const next = message.feedbackValue === value ? null : value;
    setMessages((current) => current.map((item) => item.id === message.id ? { ...item, feedbackValue: next } : item));
    const response = await fetch(`/api/conversations/messages/${message.id}/feedback`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value: next }) });
    if (!response.ok) setMessages((current) => current.map((item) => item.id === message.id ? { ...item, feedbackValue: message.feedbackValue ?? null } : item));
  }

  async function copyText(value: string, id?: string) {
    await navigator.clipboard?.writeText(value); if (id) { setCopiedMessageId(id); window.setTimeout(() => setCopiedMessageId(""), 1300); } else toastInfo(en ? "Copied." : "Copié.");
  }

  function exportConversation() {
    if (!activeConversation) return;
    const markdown = `# ${activeConversation.title}\n\n${messages.map((message) => `## ${message.role === "assistant" ? "Assistant DTSC" : message.role === "user" ? (en ? "You" : "Vous") : "System"}\n\n${message.content}`).join("\n\n")}`;
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${activeConversation.title.replace(/[^a-z0-9-_]+/gi, "-").slice(0, 80) || "conversation"}.md`; anchor.click(); URL.revokeObjectURL(url);
  }

  async function shareToGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!activeConversation) return;
    const form = new FormData(event.currentTarget); const groupId = String(form.get("groupId") || "");
    if (!groupId) return toastError(translate(locale, "aiHarness.chooseGroup"));
    const response = await fetch(`/api/collaborators/groups/${groupId}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: String(form.get("content") || `Conversation partagée: ${activeConversation.title}`), messageType: "CHATBOT_SHARE", sharedChatbotConversationId: activeConversation.id, mentionedUserIds: [] }) });
    if (response.ok) { setShareToGroupOpen(false); toastSuccess(en ? "Shared to group." : "Conversation partagée dans le groupe."); } else toastError(en ? "Share failed." : "Partage impossible.");
  }

  const currentModel = activePreference.modelOverride || assistantDefaults.preferredModel || "";
  const modelLabel = models.find((model) => model.id === currentModel)?.label || (en ? "Automatic" : "Automatique");
  const prepareContinuation = () => {
    const recent = messages.filter(message => !message.localOnly && !message.noticeCode && (message.role === "user" || message.role === "assistant")).slice(-4).map(message => `${message.role === "user" ? (en ? "You" : "Vous") : "Assistant DTSC"}: ${message.content.slice(0, 1200)}${message.content.length > 1200 ? "…" : ""}`).join("\n\n");
    return `${en ? "Continue from these excerpts of my previous conversation (partial context; verify before sending):" : "Poursuivre à partir de ces extraits de ma conversation précédente (contexte partiel à vérifier avant envoi) :"}\n\n${recent}\n\n${en ? "My next question:" : "Ma prochaine question :"}\n${input.slice(0, 2500)}${agentContinuation?.id === activeConversationId ? `\n\n${en ? "Unsent agent goal:" : "Objectif Agent non envoyé :"}\n${agentContinuation.prompt.slice(0, 1000)}` : ""}`;
  };
  const providerContextReached = Boolean(activeConversationId && (providerContextId === activeConversationId || messages.filter(message => !message.localOnly).at(-1)?.noticeCode === MODEL_CONTEXT_NOTICE));
  const historyState = (providerContextReached || historyFullId === activeConversationId && activeConversationId) ? "full" : globalChatHistoryState(Math.max(activeConversation?._count?.messages ?? 0, messages.filter(message => !message.localOnly && !message.noticeCode).length));
  // The next queued question leaves once the answer ends, unless the person stopped it.
  const runTurnRef = useRef<typeof runTurn | null>(null);
  useEffect(() => { runTurnRef.current = runTurn; });
  const queueReady = !isStreaming && !queue.paused && queue.items.length > 0 && !agentActive && !historyRecovery && !recoveringHistory && !activePreference.archivedAt && historyState !== "full";
  const takeNextQueued = queue.takeNext;
  useEffect(() => {
    if (!queueReady || requestRef.current) return;
    const next = takeNextQueued();
    if (next) void runTurnRef.current?.({ content: next.content, attachments: [] });
  }, [queueReady, takeNextQueued]);
  // Persisted on a real selected-model response; the next turn may use a different
  // model or additional sources, so this is advisory, never a quota or hard block.
  const modelContextNear = !providerContextReached && messages.filter(message => !message.localOnly && message.role === "assistant").at(-1)?.contextWindowNear === true;
  const limitReached = dailyUsage.messagesToday >= dailyUsage.dailyMessageLimit || dailyUsage.tokensToday >= dailyUsage.dailyTokenLimit;

  // Commands of the « / » menu (lot 8 3/4): they prepare the input or a setting and never send.
  const lastAnswer = [...messages].reverse().find((item) => item.role === "assistant" && !item.localOnly && !item.noticeCode && item.content);
  const composerCommands = buildAssistantCommands({
    locale,
    modes: [
      { key: "mode-agent", label: translate(locale, "aiHarness.commandAgent"), onSelect: () => setMode("agent") },
      { key: "mode-studio", label: translate(locale, "aiHarness.commandStudio"), disabled: !lastAnswer || !activeConversationId, onSelect: () => { if (lastAnswer && activeConversationId) setArtifactSource({ conversationId: activeConversationId, messageId: lastAnswer.id }); } },
    ],
    sources: [
      { key: "memory", label: en ? "Memory" : "Mémoire", onSelect: () => setMemoryOpen(true) },
      { key: "docs", label: en ? "Personal documents" : "Documents personnels", active: activePreference.useKnowledge, onSelect: () => void toggleDocuments() },
    ],
    style: { value: activePreference.responseStyle || assistantDefaults.responseStyle, disabled: !activeConversationId || savingSettings, onSelect: (responseStyle) => void patchConversation({ action: "configure", responseStyle }) },
    length: { value: activePreference.responseLength || assistantDefaults.responseLength, disabled: !activeConversationId || savingSettings, onSelect: (responseLength) => void patchConversation({ action: "configure", responseLength }) },
    memory: memoryTemplates.templates,
    onInsert: (text) => setInput(text),
  });
  // Versions (lot 8 1/4, #1479): edit a sent question, regenerate the last answer, move between versions.
  const versionActionsDisabled = isStreaming || agentActive || mode !== "chat" || selectingVersion || Boolean(historyRecovery) || recoveringHistory || Boolean(activePreference.archivedAt) || limitReached;
  const lastAnswerId = (() => { const last = messages.at(-1); return last && last.role === "assistant" && !last.localOnly && !last.noticeCode ? last.id : null; })();
  function renderChatMessage(chatMessage: ChatMessage) {
    const persisted = !chatMessage.localOnly;
    const versionSwitch = persisted ? <AssistantVersionSwitcher locale={locale} version={chatMessage.version} disabled={versionActionsDisabled} onSelect={(id) => void selectVersion(id)} /> : null;
    const editing = editingMessageId === chatMessage.id;
    const actions = chatMessage.role === "user" && persisted && !isStreaming && !editing
      ? <>{versionSwitch}{mode === "chat" ? <AssistantMessageAction data-assistant-edit-prompt label={translate(locale, "aiHarness.edit")} disabled={versionActionsDisabled || historyState === "full"} onClick={() => setEditingMessageId(chatMessage.id)}><Pencil aria-hidden="true" /></AssistantMessageAction> : null}<AssistantMessageAction label={translate(locale, "aiHarness.copy")} onClick={() => void copyText(chatMessage.content, chatMessage.id)}><Copy aria-hidden="true" /></AssistantMessageAction><span role="status" className="text-caption font-semibold text-dtsc-muted">{copiedMessageId === chatMessage.id ? translate(locale, "aiHarness.copied") : ""}</span></>
      : chatMessage.role === "assistant" && !chatMessage.noticeCode && chatMessage.content && persisted && !isStreaming
        ? <>{versionSwitch}<AssistantArtifactOpen locale={locale} onOpen={() => { if (activeConversationId) setArtifactSource({conversationId:activeConversationId,messageId:chatMessage.id}); }} /><AssistantMessageAction label={translate(locale, "aiHarness.like")} pressed={chatMessage.feedbackValue === 1} onClick={() => void reactToMessage(chatMessage, 1)}><ThumbsUp aria-hidden="true" /></AssistantMessageAction><AssistantMessageAction label={translate(locale, "aiHarness.dislike")} tone="negative" pressed={chatMessage.feedbackValue === -1} onClick={() => void reactToMessage(chatMessage, -1)}><ThumbsDown aria-hidden="true" /></AssistantMessageAction><AssistantMessageAction label={translate(locale, "aiHarness.copy")} onClick={() => void copyText(chatMessage.content, chatMessage.id)}><Copy aria-hidden="true" /></AssistantMessageAction>{chatMessage.id === lastAnswerId && mode === "chat" ? <AssistantMessageAction data-assistant-regenerate label={translate(locale, "aiHarness.regenerate")} disabled={versionActionsDisabled} onClick={() => void runTurn({ content: "", regenerateMessageId: chatMessage.id })}><RotateCcw aria-hidden="true" /></AssistantMessageAction> : null}<span role="status" className="text-caption font-semibold text-dtsc-muted">{copiedMessageId === chatMessage.id ? translate(locale, "aiHarness.copied") : ""}</span></>
        : undefined;
    const body = chatMessage.role === "assistant"
      ? (isStreaming && chatMessage.localOnly && chatMessage.id === thinkingMessageId && !chatMessage.content.trim() ? <AssistantThinkingIndicator locale={locale} /> : <AssistantResponseBody locale={locale} enabled={persisted}>{chatMessage.content || "…"}</AssistantResponseBody>)
      : editing
        ? <AssistantInlineEdit locale={locale} initialValue={chatMessage.content} busy={versionActionsDisabled} onCancel={() => setEditingMessageId(null)} onSubmit={(content) => void runTurn({ content, editMessageId: chatMessage.id })} />
        : <><p className="whitespace-pre-wrap break-words">{chatMessage.content}</p><AssistantAttachmentChips locale={locale} attachments={chatMessage.attachments} /></>;
    // Steps at the head of an answer (lot 8 2/4): live while it is written, from the server record afterwards.
    const steps = chatMessage.role === "assistant" ? (chatMessage.localOnly ? chatMessage.steps || [] : parseAssistantSteps(chatMessage.stepsJson)) : [];
    const agentSteps = steps.some(step => step.kind.startsWith("AGENT_"));
    const stepsBlock = steps.length ? <AssistantStepsBlock locale={locale} steps={steps} live={isStreaming && Boolean(chatMessage.localOnly)} onViewDetail={agentSteps ? () => setMode("agent") : undefined} /> : undefined;
    return <AssistantMessage key={chatMessage.id} locale={locale} role={chatMessage.role} author="Assistant DTSC" meta={chatMessage.createdAt ? formatRelativeUserDateTime(chatMessage.createdAt, userPreferences) : undefined} steps={stepsBlock} actions={actions}>{body}</AssistantMessage>;
  }
  const usesProfile = personalWorkspace && (activePreference.useProfessionalProfile || activePreference.useAccountProfile);
  const usesActivities = personalWorkspace && activePreference.usePersonalActivities;
  const suggestions = [
    usesProfile ? (en ? "Draft a professional introduction from my profile" : "Rédige ma présentation à partir de mon profil")
      : (en ? "Help me define my priorities" : "Aide-moi à définir mes priorités"),
    usesActivities ? (en ? "Plan my week from my recent activities" : "Organise ma semaine selon mes activités récentes")
      : (en ? "Help me structure a project" : "Aide-moi à structurer un projet"),
    en ? "Compare two approaches" : "Compare deux approches",
    en ? "Prepare an action plan" : "Prépare un plan d’action",
  ];
  const privateDraft = settingsDraft.useAccountProfile || settingsDraft.useProfessionalProfile || settingsDraft.usePersonalActivities ||
    settingsDraft.usePersonalMemory || settingsDraft.usePersonalAgenda || settingsDraft.focusDocumentId;
  const sourceOptions: React.ComponentProps<typeof AssistantConversationSettingsDialog>["sourceOptions"] = [
    { key: "useAccountProfile", disabled: !personalWorkspace, label: en ? "Account profile" : "Profil du compte",
      description: en ? "Name, position, biography, company, location and website." : "Nom, poste, biographie, entreprise, lieu et site web." },
    { key: "useProfessionalProfile", disabled: !personalWorkspace, label: en ? "Professional profile" : "Profil professionnel",
      description: en ? "Your personal Company profile, including clients, challenges, services and goals." : "Votre fiche Entreprise personnelle, y compris clients, défis, services et objectifs." },
    { key: "usePersonalActivities", disabled: !personalWorkspace, label: en ? "My activities" : "Mes activités",
      description: en ? "Excerpts from your 12 most recently updated activities." : "Extraits des 12 dernières activités mises à jour dans votre fiche." },
    { key: "usePersonalMemory", disabled: !personalWorkspace, label: translate(locale, "personalWork.memory"),
      description: translate(locale, "personalWork.memoryDescription") },
    { key: "usePersonalAgenda", disabled: !personalWorkspace, label: translate(locale, "personalWork.agenda"),
      description: translate(locale, "personalWork.agendaDescription") },
    { key: "useKnowledge", label: en ? "Personal documents" : "Documents personnels",
      description: en ? "Relevant excerpts from indexed personal documents." : "Extraits pertinents de vos documents personnels indexés." },
    { key: "useHistory", label: en ? "Conversation history" : "Historique de la conversation",
      description: en ? "Include previous messages. Turning this off keeps them saved. The memory setting is separate." : "Joindre les échanges précédents. Les désactiver ne les efface pas. Le réglage de la mémoire est indépendant." },
    { key: "useConnectedApps", label: en ? "Connection status" : "État des applications connectées",
      description: en ? "Indicate which apps are connected, without reading their contents." : "Indiquer les applications connectées sans lire leur contenu." },
  ];

  const openConversation = (conversation: ConversationSummary) => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("conversationId") !== conversation.id) {
      url.searchParams.set("conversationId", conversation.id);
      window.history.pushState(window.history.state, "", url.pathname + url.search);
    }
    setActiveConversationId(conversation.id); setHistoryOpen(false);
  };
  const sidebar = (
    <ConversationRail locale={locale} onNew={() => void createConversation()} newDisabled={creating || isStreaming} query={query} onQuery={setQuery} filter={filter} onFilter={setFilter}
      status={<>
        {historyError ? <div role="alert" className="grid gap-2 p-3 text-meta text-dtsc-muted">{en ? "Unable to load conversations." : "Impossible de charger les conversations."}<Button type="button" variant="outline" className="min-h-11" onClick={() => void fetchHistory()}>{en ? "Retry" : "Réessayer"}</Button></div> : null}
        {historyLoading || !pageMatches && !historyError ? <p role="status" className="p-3 text-meta text-dtsc-muted">{en ? "Loading conversations…" : "Chargement des conversations…"}</p> : null}
        {!grouped.length && pageMatches && !historyLoading && !historyError ? <p className="px-4 py-6 text-center text-meta text-dtsc-muted">{query.trim() ? (en ? "No matching conversations." : "Aucune conversation correspondante.") : (en ? "No conversations in this view." : "Aucune conversation dans cette vue.")}</p> : null}
        {pageMatches && historyPage?.hasMore && !historyError ? <Button type="button" variant="outline" className="my-2 min-h-11 w-full" disabled={historyLoading} onClick={() => void fetchHistory(historyPage.nextOffset)}>{en ? "Load more" : "Charger plus"}</Button> : null}
      </>}
      footer={<><button type="button" onClick={() => { setSelectedProject(null); setProjectDialog("create"); }} className="flex min-h-11 w-full items-center gap-2 rounded-control px-2 text-meta font-semibold text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><FolderPlus className="h-4 w-4" aria-hidden="true" />{en ? "New project" : "Nouveau projet"}</button><AssistantDailyCount locale={locale} count={dailyUsage.messagesToday} limit={dailyUsage.dailyMessageLimit} /></>}>
      {grouped.map(([groupKey, {label: projectName, project, items}]) => <ConversationRailGroup key={groupKey} label={projectName} project={!groupKey.startsWith("date:")}
        actions={project ? <ActionMenu label={en ? "Project actions" : "Actions du projet"} className="shrink-0" items={[{ key: "rename", label: en ? "Rename project" : "Renommer le projet", icon: Pencil, onSelect: () => { setSelectedProject(project); setProjectDialog("rename"); } }, { key: "delete", label: en ? "Delete project" : "Supprimer le projet", icon: Trash2, destructive: true, onSelect: () => { setSelectedProject(project); setProjectDialog("delete"); } }]} /> : null}>
        {items.map((conversation) => <ConversationRailRow key={conversation.id} locale={locale} id={conversation.id} title={conversation.title} pinned={Boolean(conversation.preference?.pinnedAt)} active={activeConversationId === conversation.id}
          meta={<>{conversation._count?.messages || 0} {en ? "messages" : "messages"} · {formatRelativeUserDateTime(conversation.updatedAt, userPreferences)}</>} onOpen={() => openConversation(conversation)}
          actions={!agentActive && !isStreaming ? <ActionMenu label={en ? "Conversation actions" : "Actions de la conversation"} items={[
            { key: "pin", label: conversation.preference?.pinnedAt ? (en ? "Unpin" : "Désépingler") : (en ? "Pin" : "Épingler"), icon: conversation.preference?.pinnedAt ? PinOff : Pin, onSelect: () => void patchConversation({action: conversation.preference?.pinnedAt ? "unpin" : "pin"}, en ? "Conversation updated." : "Conversation actualisée.", conversation.id) },
            { key: "archive", label: conversation.preference?.archivedAt ? (en ? "Restore" : "Restaurer") : (en ? "Archive" : "Archiver"), icon: Archive, onSelect: () => void patchConversation({action: conversation.preference?.archivedAt ? "restore" : "archive"}, en ? "Conversation updated." : "Conversation actualisée.", conversation.id) },
            { key: "rename", label: en ? "Rename / move" : "Renommer / classer", icon: Pencil, onSelect: () => setRenameTarget(conversation) },
            { key: "delete", label: en ? "Delete" : "Supprimer", icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => setDeleteTarget(conversation) }
          ]} /> : null} />)}
      </ConversationRailGroup>)}
    </ConversationRail>
  );

  const menuItems = activeConversation ? [
    { key: "settings", label: en ? "Conversation settings" : "Configurer la conversation", icon: Settings2, onSelect: openSettings, disabled: isStreaming || agentActive },
    { key: "pin", label: activePreference.pinnedAt ? (en ? "Unpin" : "Désépingler") : (en ? "Pin" : "Épingler"), icon: activePreference.pinnedAt ? PinOff : Pin, onSelect: () => void patchConversation({ action: activePreference.pinnedAt ? "unpin" : "pin" }) },
    { key: "archive", label: activePreference.archivedAt ? (en ? "Restore" : "Restaurer") : (en ? "Archive" : "Archiver"), icon: Archive, onSelect: () => void patchConversation({ action: activePreference.archivedAt ? "restore" : "archive" }) },
    { key: "rename", label: en ? "Rename / move" : "Renommer / classer", icon: Pencil, onSelect: () => setRenameTarget(activeConversation) },
    { key: "share-group", label: en ? "Share to a group" : "Partager dans un groupe", icon: Share2, onSelect: () => setShareToGroupOpen(true) },
    { key: "copy-link", label: en ? "Copy link" : "Copier le lien", icon: Copy, onSelect: () => void copyText(`${window.location.origin}/chat?conversationId=${activeConversation.id}`) },
    { key: "export", label: en ? "Export Markdown" : "Exporter en Markdown", icon: Download, onSelect: exportConversation },
    { key: "info", label: en ? "Conversation info" : "Infos de la conversation", icon: Info, onSelect: () => setInfoOpen(true) },
    { key: "delete", label: en ? "Delete" : "Supprimer", icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => setDeleteTarget(activeConversation) },
  ] : [];

  return (
    <AssistantShell locale={locale} rail={sidebar} railOpen={historyOpen} onRailClose={closeHistory}>
      <main data-immersive-conversation="true" data-assistant-message-pane className="flex min-h-0 min-w-0 max-w-full flex-col overflow-hidden bg-dtsc-page">
        <ThreadHeader locale={locale} onBack={() => setHistoryOpen(true)} onTitle={() => setInfoOpen(true)} title={activeConversation?.title || "Assistant DTSC"}
          subtitle={activePreference.archivedAt ? (en ? "Archived conversation" : "Conversation archivée") : `${modelLabel} · ${en ? "ready" : "prêt"}`}
          actions={<><ContextualUserGuide guide={getIteration05UserGuide("GLOBAL_CHATBOT", locale)} compact /><Button type="button" variant="ghost" size="icon" onClick={() => void createConversation()} className="hidden min-h-11 min-w-11 rounded-control sm:inline-flex" aria-label={en ? "New conversation" : "Nouvelle conversation"}><Plus className="h-4 w-4" aria-hidden="true" /></Button>{!agentActive && !isStreaming ? <ActionMenu label={en ? "Conversation actions" : "Actions de la conversation"} items={menuItems} orientation="horizontal" /> : null}</>}
          toolbar={<div className="flex min-w-0 flex-wrap items-center gap-1 border-t border-dtsc-border px-1.5 py-1.5 sm:px-3" data-chat-mode-switch>
          <AssistantModeSwitch locale={locale} mode={mode} onMode={setMode} disabled={!hydrated} agentDisabled={isStreaming} agentActive={agentActive} />
          {personalWorkspace && <PersonalWork key={activeConversationId} locale={locale}
            conversationId={activeConversationId} showIdeas={Boolean(activePreference.useProfessionalProfile || usesActivities)}
            answer={activePreference.useHistory === false ? "" : messages.filter(m => m.role === "assistant" && !m.localOnly).at(-1)?.content || ""}
            canDraft={!input.trim() && !isStreaming && !agentActive && !limitReached && !historyRecovery && historyState !== "full" && !activePreference.archivedAt}
            onPrompt={prompt => { setMode("chat"); setInput(prompt); }}
            onMemory={() => setMemoryOpen(true)} />}
          <PendingApprovalsLink locale={locale} count={mode === "chat" && !agentActive ? pendingApprovals : 0} targetId="assistant-approvals" />
          <button type="button" data-personal-sources aria-haspopup="dialog" disabled={!hydrated || isStreaming || agentActive || creating}
            onClick={openSettings} className="ml-auto inline-flex min-h-11 min-w-0 items-center gap-1 rounded-control px-2 text-meta font-semibold text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-50">
            <Settings2 aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="truncate">Sources</span>
            {usesProfile || usesActivities || activePreference.usePersonalMemory || activePreference.usePersonalAgenda || activePreference.focusDocumentId ? <span className="h-2 w-2 shrink-0 rounded-full bg-dtsc-action" aria-label={en ? "Personalization on" : "Personnalisation active"} /> : null}
          </button>
        </div>} />
        <AssistantThreadLog data-assistant-message-scroll locale={locale} responding={isStreaming} ref={messageScrollRef} onScroll={(event) => { const node = event.currentTarget; followOutputRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 140; }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-dtsc-page py-2">
          {!messages.length ? <AssistantEmptyState title={en ? "What can I help you with?" : "Comment puis-je vous aider ?"} description={usesProfile || usesActivities
            ? (en ? "Your personal sources are enabled. Agent tools are paused for privacy." : "Vos sources personnelles sont activées. Les outils de l’Agent sont suspendus par confidentialité.")
            : (en ? "Choose Sources to personalize this conversation." : "Ouvrez Sources pour personnaliser cette conversation.")} suggestions={suggestions} onSuggestion={setInput} /> : messages.map(renderChatMessage)}
          {mode === "chat" && !agentActive ? <><AiToolActionHistory conversationId={activeConversationId || null} locale={locale} /><AssistantApprovals scope="chatbot" regionId="assistant-approvals" conversationId={activeConversationId || null} locale={locale} onCountChange={setPendingApprovals} /></> : null}
        </AssistantThreadLog>
        {(historyState !== "available" || modelContextNear) && !isStreaming ? <div role="status" data-chat-history-limit className="mx-auto my-2 flex w-[calc(100%-1.5rem)] max-w-[45rem] shrink-0 flex-wrap items-center gap-2 rounded-control border border-dtsc-warning/30 bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-ink"><div className="min-w-0 flex-1"><strong className="font-semibold">{providerContextReached ? (en ? "Model context limit reached" : "Limite de contexte du modèle atteinte") : historyState === "full" ? (en ? "Conversation history limit reached" : "Limite d’historique atteinte") : modelContextNear ? translate(locale, "assistantRich.modelContextNear") : (en ? "Approaching the conversation history limit" : "Limite d’historique bientôt atteinte")}</strong><p className="text-meta text-dtsc-muted">{modelContextNear && historyState !== "full" ? translate(locale, "assistantRich.modelContextNearDetail") : (en ? "Start a new conversation to continue. Your old conversation and draft remain available. Review the prepared excerpts before sending." : "Ouvrez une nouvelle conversation pour poursuivre. L’ancienne discussion et son brouillon restent disponibles. Vérifiez les extraits proposés avant de les envoyer.")}</p></div><Button type="button" size="sm" onClick={() => void createConversation(prepareContinuation())} disabled={creating || agentActive || Boolean(historyRecovery) || recoveringHistory}>{en ? "Continue in a new chat" : "Continuer dans un nouveau chat"}</Button></div> : null}
        <div ref={writingAreaRef} data-chat-writing-area className="shrink-0">
          {historyRecovery ? <AssistantHistoryRecovery state={historyRecovery.state} locale={locale} busy={isStreaming || recoveringHistory} onRead={() => void recoverHistory()} /> : null}
          {mode === "chat" ? <AssistantComposer compact value={input} onChange={setInput} onSubmit={sendMessage} placeholder={en ? "Message DTSC Assistant" : "Message à l’Assistant DTSC"} disabled={agentActive || limitReached || historyState === "full" || Boolean(activePreference.archivedAt) || Boolean(historyRecovery) || recoveringHistory} sending={isStreaming} showSendingStatus={!thinkingMessageId} onStop={() => { queue.pause(); requestRef.current?.abort(); }} locale={locale} modelLabel={modelLabel} onSettings={openSettings} contextChips={[{ key: "memory", label: en ? "Memory" : "Mémoire", active: false, onClick: () => setMemoryOpen(true) }, { key: "docs", label: en ? "Personal documents" : "Documents personnels", active: activePreference.useKnowledge, onClick: () => void toggleDocuments() }]} commands={composerCommands} onCommandsOpen={() => void memoryTemplates.load()} attachments={{ items: composerAttachments.items, onFiles: (files) => void composerAttachments.addFiles(files), onRemove: composerAttachments.remove, message: composerAttachments.message, disabled: isStreaming }} queue={{ items: queue.items, paused: queue.paused, full: queue.full, onEdit: queue.edit, onRemove: queue.remove, onSendNow: queue.resume }} helper={activePreference.archivedAt ? (en ? "Restore this conversation before sending a new message." : "Restaurez cette conversation avant d’envoyer un nouveau message.") : (en ? "Use Sources to choose personal information. ERP data stays in Enterprise AI." : "Choisissez vos informations personnelles dans Sources. Les données ERP restent dans IA Entreprise.")} /> : null}
          <div hidden={mode !== "agent"}><AiAgentRunDock variant="chatbot" inline selectedConversationId={activeConversationId} disabled={isStreaming || limitReached || historyState === "full" || Boolean(activePreference.archivedAt) || Boolean(historyRecovery)} onRefreshHistory={refreshAgentHistory} onHistoryLimit={(id, prompt) => { setHistoryFullId(id); setAgentContinuation({ id, prompt }); }} onOpenConversation={id => { setActiveConversationId(id); setHistoryOpen(false); }} onActiveChange={setAgentActive} onViewResult={() => { const node = messageScrollRef.current; if (node) { followOutputRef.current = true; node.scrollTo({ top: node.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } }} /></div>
        </div>
      </main>
      {memoryOpen ? <AssistantMemoryDialog scope="personal" locale={locale} onClose={() => setMemoryOpen(false)} canInsert={!input.trim() && !isStreaming && !limitReached && !activePreference.archivedAt && !historyRecovery && !recoveringHistory} onInsert={value => { if (!input.trim() && !requestRef.current && !historyRecovery && !activePreference.archivedAt && !limitReached && !recoveringHistory) { setInput(value); setMemoryOpen(false); } }} /> : null}
      {artifactSource && artifactSource.conversationId === activeConversationId ? <AssistantArtifactStudio key={artifactSource.messageId + (artifactSource.document || artifactSource.action ? ":agent" : "")} scope="personal" messageId={artifactSource.messageId} locale={locale} initialDocument={artifactSource.document} initialAction={artifactSource.action} onClose={() => setArtifactSource(null)} /> : null}

      <AssistantConversationSettingsDialog open={settingsOpen} saving={savingSettings} onClose={() => { if (!savingSettings) setSettingsOpen(false); }}
        title={en ? "General chatbot settings" : "Paramètres du chatbot général"} preference={settingsDraft}
        onChange={value => setSettingsDraft(value.useKnowledge ? value : { ...value, focusDocumentId: null })} onSave={() => void saveSettings()} models={models} locale={locale} sourceOptions={sourceOptions}
        sourceHelp={<div className="min-w-0 break-words text-sm leading-5 text-dtsc-muted">
          {personalWorkspace ? <>
            {settingsOpen && settingsDraft.useKnowledge && <PersonalDocumentPicker locale={locale} value={settingsDraft.focusDocumentId ?? null}
              disabled={savingSettings} onChange={focusDocumentId => setSettingsDraft(current => ({ ...current, focusDocumentId }))} />}
            {en ? "Selected data is sent to the AI model for this chat and Agent. Changes apply to future messages. " : "Les données choisies sont transmises au modèle IA pour cette discussion et l’Agent. Les changements concernent les prochains messages. "}
            <a className="font-semibold text-dtsc-ink underline" href="/company?view=profile">{en ? "Review my profile and activities" : "Vérifier ma fiche et mes activités"}</a>
            {privateDraft && <p role="status" className="mt-2 font-semibold">{translate(locale, "personalWork.tools")}</p>}
          </> : (en ? "Switch to your personal account to use your own profiles and activities. Workspace records stay private." : "Passez dans votre compte personnel pour utiliser vos profils et activités. Les fiches de cet espace restent privées.")}
        </div>} />
      <Dialog open={Boolean(renameTarget)} title={en ? "Rename and organize" : "Renommer et classer"} onClose={() => setRenameTarget(null)}>{renameTarget ? <form key={renameTarget.id} onSubmit={renameConversation} className="grid gap-3"><label className="grid gap-1 text-sm text-dtsc-ink">{en ? "Title" : "Titre"}<Input name="title" defaultValue={renameTarget.title} required /></label><AssistantChoiceField name="projectId" label={translate(locale, "aiHarness.project")} defaultValue={renameTarget.projectId} emptyLabel={translate(locale, "aiHarness.noProject")} options={projects.map((project) => ({ value: project.id, label: project.name }))} /><Button type="submit">{en ? "Save" : "Enregistrer"}</Button></form> : null}</Dialog>
      <Dialog open={Boolean(deleteTarget)} title={en ? "Delete conversation" : "Supprimer la conversation"} onClose={() => setDeleteTarget(null)} footer={<><Button variant="outline" onClick={() => setDeleteTarget(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void deleteConversation()}>{en ? "Delete" : "Supprimer"}</Button></>}><p className="text-sm text-dtsc-muted">{en ? "This permanently deletes this private chatbot conversation." : "Cette action supprime définitivement cette conversation chatbot privée."}</p>{deleteTarget ? <p className="mt-2 break-words font-medium text-dtsc-ink">{deleteTarget.title}</p> : null}</Dialog>
      <Dialog open={infoOpen} title={en ? "Conversation info" : "Infos de la conversation"} onClose={() => setInfoOpen(false)}>{activeConversation ? <div className="grid gap-2 text-sm"><InfoLine label={en ? "Title" : "Titre"} value={activeConversation.title} /><InfoLine label={en ? "Project" : "Projet"} value={activeConversation.project?.name || activeConversation.projectName || (en ? "None" : "Aucun")} /><InfoLine label={en ? "Messages" : "Messages"} value={String(activeConversation._count?.messages || messages.length)} /><InfoLine label={en ? "Last activity" : "Dernière activité"} value={formatUserDateTime(activeConversation.updatedAt, userPreferences)} /></div> : null}</Dialog>
      <Dialog open={shareToGroupOpen} title={en ? "Share to a group" : "Partager dans un groupe"} onClose={() => setShareToGroupOpen(false)}>{activeConversation ? <form onSubmit={shareToGroup} className="grid gap-3"><AssistantChoiceField name="groupId" required label={translate(locale, "aiHarness.group")} placeholder={translate(locale, "aiHarness.chooseGroup")} options={collaborationGroups.map((group) => ({ value: group.id, label: group.name }))} /><Input name="content" defaultValue={en ? `Shared conversation: ${activeConversation.title}` : `Conversation partagée : ${activeConversation.title}`} /><Button type="submit">{en ? "Share" : "Partager"}</Button></form> : null}</Dialog>
      <Dialog open={projectDialog === "create" || projectDialog === "rename"} title={projectDialog === "rename" ? (en ? "Rename project" : "Renommer le projet") : (en ? "New project" : "Nouveau projet")} onClose={() => { setProjectDialog(null); setSelectedProject(null); }}><form onSubmit={saveProject} className="grid gap-3"><Input name="name" defaultValue={selectedProject?.name || ""} required /><Button type="submit">{en ? "Save" : "Enregistrer"}</Button></form></Dialog>
      <Dialog open={projectDialog === "delete"} title={en ? "Delete project" : "Supprimer le projet"} onClose={() => { setProjectDialog(null); setSelectedProject(null); }} footer={<><Button variant="outline" onClick={() => setProjectDialog(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void deleteProject()}>{en ? "Delete" : "Supprimer"}</Button></>}><p className="text-sm text-dtsc-muted">{en ? "Conversations are kept and become unfiled." : "Les conversations sont conservées et replacées sans projet."}</p></Dialog>
    </AssistantShell>
  );
}

function withDefaultPreference(conversation: ConversationSummary): ConversationSummary { return { ...conversation, preference: { ...EMPTY_PREFERENCE, ...(conversation.preference || {}) } }; }
function InfoLine({ label, value }: { label: string; value: string }) { return <div className="flex items-start justify-between gap-4 border-b border-dtsc-border py-2"><span className="font-semibold text-dtsc-muted">{label}</span><strong className="max-w-[65%] text-right text-dtsc-ink">{value}</strong></div>; }
