"use client";

import { Archive, Bot, Copy, Download, FolderKanban, FolderPlus, Info, Pencil, Pin, PinOff, Plus, Search, Settings2, Share2, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { containModalTab, isTopmostModal } from "@/lib/client-focus-management";
import { PersonalDocumentPicker, PersonalWork } from "@/components/chat/personal-work";
import { AssistantMemoryDialog } from "@/components/chat/assistant-memory-dialog";
import { AssistantArtifactStudio, AssistantArtifactOpen } from "@/components/chat/assistant-artifact-studio";
import { AssistantResponseBody } from "@/components/chat/assistant-rich-content";
import { AssistantThinkingIndicator } from "@/components/chat/assistant-thinking-indicator";
import { ASSISTANT_EVENT_MEDIA_TYPE, readAssistantResponse } from "@/lib/ai/assistant-text-stream";
import { translate } from "@/lib/i18n";
import { useScopedAssistantDraft } from "@/components/chat/use-scoped-assistant-draft";
import { ActionMenu } from "@/components/ui/action-menu";
import { useComposerClearance } from "@/components/chat/use-composer-clearance";
import { AssistantComposer, AssistantConversationSettingsDialog, AssistantEmptyState, AssistantHistoryRecovery, AssistantMessage, AssistantReusePrompt, type AssistantPreferenceState } from "@/components/chat/assistant-conversation-ui";
import { AiAgentRunDock } from "@/components/chat/ai-agent-run-dock";
import { AiToolConfirmationDock } from "@/components/chat/ai-tool-confirmation-dock";
import { AssistantThreadBackButton } from "@/components/chat/assistant-thread-back-button";
import { Button } from "@/components/ui/button";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { toastError, toastInfo, toastSuccess } from "@/lib/client-toast";
import { formatRelativeUserDateTime, formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";
import { cn } from "@/lib/utils";
import { chatHistoryBucket, globalChatHistoryState } from "@/lib/ai/chat-history-window";
import { MODEL_CONTEXT_NOTICE } from "@/lib/ai/chat-context-budget";
import { getIteration05UserGuide } from "@/lib/user-guides/iteration05-guides";

type Preference = AssistantPreferenceState & { pinnedAt: string | null; archivedAt: string | null };
type ConversationSummary = { id: string; title: string; projectId: string | null; projectName: string | null; project?: { id: string; name: string } | null; updatedAt: string; _count?: { messages: number }; preference?: Preference };
type ConversationProject = { id: string; name: string; _count?: { conversations: number } };
type ChatMessage = { id: string; localOnly?: boolean; role: "user" | "assistant" | "system"; content: string; createdAt?: string; feedbackValue?: number | null; noticeCode?: string | null; contextWindowNear?: boolean | null };
type Filter = "ALL" | "PINNED" | "ARCHIVED";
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
  const historyDialogRef = useRef<HTMLDivElement>(null);
  const historyCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!historyOpen || !hydrated) return;
    const mobile = window.matchMedia("(max-width: 1023px)");
    let opener: HTMLElement | null = null;
    function focusDrawer() {
      const dialog = historyDialogRef.current;
      if (!mobile.matches || !dialog || dialog.contains(document.activeElement)) return;
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      historyCloseRef.current?.focus({ preventScroll: true });
    }
    function onKey(event: KeyboardEvent) {
      const dialog = historyDialogRef.current;
      if (!mobile.matches || !dialog || !isTopmostModal(dialog) || event.defaultPrevented || document.activeElement?.closest('[role="menu"]')) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setHistoryOpen(false);
      } else if (event.key === "Tab") containModalTab(event, dialog);
    }
    focusDrawer();
    mobile.addEventListener("change", focusDrawer);
    document.addEventListener("keydown", onKey);
    return () => {
      mobile.removeEventListener("change", focusDrawer);
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true });
    };
  }, [historyOpen, hydrated]);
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
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [artifactSource, setArtifactSource] = useState<{ conversationId: string; messageId: string } | null>(null);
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
    if (!content || agentActive || isStreaming || requestRef.current || recoveryReadRef.current || historyRecovery || activePreference.archivedAt || historyState === "full") return;
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++historyEpochRef.current;
    let turnConversationId = activeConversationId;
    let confirmed = false;
    const userMessage: ChatMessage = { id: crypto.randomUUID(), localOnly: true, role: "user", content, createdAt: new Date().toISOString() };
    const assistantId = crypto.randomUUID();
    setMessages((current) => [...current, userMessage, { id: assistantId, localOnly: true, role: "assistant", content: "", createdAt: new Date().toISOString() }]);
    setInput(""); setThinkingMessageId(assistantId); setIsStreaming(true); followOutputRef.current = true;
    try {
      const response = await fetch("/api/chat/v2", { method: "POST", headers: { "Content-Type": "application/json", Accept: ASSISTANT_EVENT_MEDIA_TYPE }, signal: controller.signal, body: JSON.stringify({ conversationId: activeConversationId || undefined, content }) });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => null) as AssistantErrorBody;
        if (body?.reasonCode === "CONVERSATION_HISTORY_FULL" && historyEpochRef.current === epoch) {
          setHistoryFullId(turnConversationId);
          setMessages(current => current.filter(item => item.id !== userMessage.id && item.id !== assistantId));
          setInput(content);
          return;
        }
        if (body?.reasonCode === "CONTEXT_TOO_LARGE" && historyEpochRef.current === epoch) setProviderContextId(turnConversationId);
        throw new Error(getAssistantRequestError(body, en));
      }
      const createdId = response.headers.get("X-Conversation-Id");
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
      });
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
  // Persisted on a real selected-model response; the next turn may use a different
  // model or additional sources, so this is advisory, never a quota or hard block.
  const modelContextNear = !providerContextReached && messages.filter(message => !message.localOnly && message.role === "assistant").at(-1)?.contextWindowNear === true;
  const limitReached = dailyUsage.messagesToday >= dailyUsage.dailyMessageLimit || dailyUsage.tokensToday >= dailyUsage.dailyTokenLimit;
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

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-dtsc-surface pb-[env(safe-area-inset-bottom)] lg:pb-0">
      <div className="shrink-0 px-3 pb-2 pt-2">
        <Button type="button" className="min-h-11 w-full gap-2" onClick={() => void createConversation()} disabled={creating || isStreaming}><Plus className="h-4 w-4" />{en ? "New conversation" : "Nouvelle conversation"}</Button>
        <div className="relative mt-3"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dtsc-muted" /><input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={160} aria-label={en ? "Search conversations" : "Rechercher les conversations"} placeholder={en ? "Search chats" : "Rechercher"} className="h-11 w-full rounded-xl border border-dtsc-border bg-dtsc-page pl-9 pr-3 text-sm font-semibold outline-none focus:border-dtsc-focus" /></div>
        <div className="mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{(["ALL", "PINNED", "ARCHIVED"] as Filter[]).map((item) => <button key={item} type="button" onClick={() => setFilter(item)} aria-pressed={filter === item} className={cn("min-h-11 shrink-0 rounded-lg px-3 text-xs font-medium", filter === item ? "bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text" : "text-dtsc-muted hover:bg-dtsc-page")}>{item === "ALL" ? (en ? "All" : "Toutes") : item === "PINNED" ? (en ? "Pinned" : "Épinglées") : (en ? "Archived" : "Archivées")}</button>)}</div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {grouped.map(([groupKey, {label: projectName, project, items}]) => <div key={groupKey} className="mb-3"><div className="group flex items-center justify-between px-2 py-1 text-[0.68rem] font-black uppercase tracking-[0.1em] text-dtsc-muted"><span className="flex min-w-0 items-center gap-1.5">{!groupKey.startsWith("date:") ? <FolderKanban className="h-3.5 w-3.5" /> : null}<span className="truncate">{projectName}</span></span>{project ? <ActionMenu label="Project" className="shrink-0" items={[{ key: "rename", label: en ? "Rename project" : "Renommer le projet", icon: Pencil, onSelect: () => { setSelectedProject(project); setProjectDialog("rename"); } }, { key: "delete", label: en ? "Delete project" : "Supprimer le projet", icon: Trash2, destructive: true, onSelect: () => { setSelectedProject(project); setProjectDialog("delete"); } }]} /> : null}</div>{items.map((conversation) => <div key={conversation.id} data-conversation-id={conversation.id} className="flex min-w-0 items-center gap-1"><button type="button" aria-current={activeConversationId === conversation.id ? "page" : undefined} onClick={() => {
          const url = new URL(window.location.href);
          if (url.searchParams.get("conversationId") !== conversation.id) {
            url.searchParams.set("conversationId", conversation.id);
            window.history.pushState(window.history.state, "", url.pathname + url.search);
          }
          setActiveConversationId(conversation.id); setHistoryOpen(false);
        }} className={cn("group flex min-w-0 flex-1 items-center gap-2 min-h-11 rounded-lg px-2.5 py-1.5 text-left transition", activeConversationId === conversation.id ? "bg-cyan-500/10" : "hover:bg-dtsc-page")}><span className="min-w-0 flex-1"><span className="flex items-center gap-1.5"><strong className="min-w-0 truncate text-sm font-medium text-dtsc-ink">{conversation.title.trim() || (en ? "Untitled conversation" : "Conversation sans titre")}</strong>{conversation.preference?.pinnedAt ? <Pin className="h-3 w-3 shrink-0 text-cyan-600" /> : null}</span><span className="mt-0.5 block truncate text-[0.68rem] font-semibold text-dtsc-muted">{conversation._count?.messages || 0} {en ? "messages" : "messages"} · {formatRelativeUserDateTime(conversation.updatedAt, userPreferences)}</span></span></button>{!agentActive && !isStreaming ? <ActionMenu label={en ? "Conversation actions" : "Actions de la conversation"} items={[
          { key: "pin", label: conversation.preference?.pinnedAt ? (en ? "Unpin" : "Désépingler") : (en ? "Pin" : "Épingler"), icon: conversation.preference?.pinnedAt ? PinOff : Pin, onSelect: () => void patchConversation({action: conversation.preference?.pinnedAt ? "unpin" : "pin"}, en ? "Conversation updated." : "Conversation actualisée.", conversation.id) },
          { key: "archive", label: conversation.preference?.archivedAt ? (en ? "Restore" : "Restaurer") : (en ? "Archive" : "Archiver"), icon: Archive, onSelect: () => void patchConversation({action: conversation.preference?.archivedAt ? "restore" : "archive"}, en ? "Conversation updated." : "Conversation actualisée.", conversation.id) },
          { key: "rename", label: en ? "Rename / move" : "Renommer / classer", icon: Pencil, onSelect: () => setRenameTarget(conversation) },
          { key: "delete", label: en ? "Delete" : "Supprimer", icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => setDeleteTarget(conversation) }
        ]} /> : null}</div>)}</div>)}
        {historyError ? <div role="alert" className="p-3 text-sm text-dtsc-muted">{en ? "Unable to load conversations." : "Impossible de charger les conversations."}<Button type="button" size="sm" variant="outline" onClick={() => void fetchHistory()}>{en ? "Retry" : "Réessayer"}</Button></div> : null}
        {historyLoading || !pageMatches && !historyError ? <p role="status" className="p-3 text-xs text-dtsc-muted">{en ? "Loading conversations…" : "Chargement des conversations…"}</p> : null}
        {!grouped.length && pageMatches && !historyLoading && !historyError ? <p className="px-4 py-6 text-center text-sm text-dtsc-muted">{query.trim() ? (en ? "No matching conversations." : "Aucune conversation correspondante.") : (en ? "No conversations in this view." : "Aucune conversation dans cette vue.")}</p> : null}
        {pageMatches && historyPage?.hasMore && !historyError ? <Button type="button" variant="outline" size="sm" className="my-2 min-h-11 w-full" disabled={historyLoading} onClick={() => void fetchHistory(historyPage.nextOffset)}>{en ? "Load more" : "Charger plus"}</Button> : null}
      </div>
      <div className="shrink-0 border-t border-dtsc-border px-3 pt-2"><button type="button" onClick={() => { setSelectedProject(null); setProjectDialog("create"); }} className="flex h-9 w-full items-center gap-2 rounded-xl px-2 text-xs font-black text-dtsc-muted hover:bg-dtsc-page"><FolderPlus className="h-4 w-4" />{en ? "New project" : "Nouveau projet"}</button><p className="px-2 pt-1 text-[0.65rem] font-semibold text-dtsc-muted">{dailyUsage.messagesToday}/{dailyUsage.dailyMessageLimit} {en ? "messages today" : "messages aujourd’hui"}</p></div>
    </div>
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
    <div data-ai-conversation-design2 className="relative grid h-full min-h-0 min-w-0 max-w-full grid-rows-[minmax(0,1fr)] overflow-hidden bg-dtsc-surface lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]">
      <aside data-assistant-history-pane className="hidden min-h-0 min-w-0 overflow-hidden border-r border-dtsc-border lg:block">{sidebar}</aside>
      {historyOpen && hydrated ? createPortal(
        <div ref={historyDialogRef} role="dialog" aria-modal="true" aria-label="Conversations" data-chat-mobile-history
          className="fixed inset-0 z-[80] flex h-dvh min-h-0 flex-col bg-dtsc-surface pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] lg:hidden">
          <div className="flex min-h-12 shrink-0 items-center justify-between border-b border-dtsc-border px-3">
            <strong className="text-sm text-dtsc-ink">Conversations</strong>
            <Button ref={historyCloseRef} type="button" size="icon" variant="ghost" className="min-h-11 min-w-11 rounded-full" onClick={() => setHistoryOpen(false)} aria-label={en ? "Close conversations" : "Fermer les conversations"}><X className="h-4 w-4" /></Button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">{sidebar}</div>
        </div>,
        document.body
      ) : null}
      <main data-immersive-conversation="true" data-assistant-message-pane className="flex min-h-0 min-w-0 max-w-full flex-col overflow-hidden bg-dtsc-surface">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-dtsc-border/70 px-2.5 sm:px-4"><AssistantThreadBackButton onBack={() => setHistoryOpen(true)} locale={locale} /><span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"><Bot className="h-4 w-4" /></span><button type="button" onClick={() => setInfoOpen(true)} className="min-w-0 flex-1 text-left"><strong className="block truncate text-sm font-black text-dtsc-ink">{activeConversation?.title || "Assistant DTSC"}</strong><span className="block truncate text-[0.68rem] font-semibold text-dtsc-muted">{activePreference.archivedAt ? (en ? "Archived conversation" : "Conversation archivée") : `${modelLabel} · ${en ? "ready" : "prêt"}`}</span></button><ContextualUserGuide guide={getIteration05UserGuide("GLOBAL_CHATBOT", locale)} compact /><Button type="button" variant="ghost" size="icon" onClick={() => void createConversation()} className="hidden h-10 w-10 rounded-full sm:inline-flex" aria-label="New"><Plus className="h-4 w-4" /></Button>{!agentActive && !isStreaming ? <ActionMenu label="Conversation actions" items={menuItems} orientation="horizontal" /> : null}</header>
        <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-dtsc-border px-1 py-1 sm:px-3" data-chat-mode-switch role="group" aria-label={en ? "Conversation mode" : "Mode de conversation"}>
          {(["chat", "agent"] as const).map(tab => <button key={tab} type="button" aria-pressed={mode === tab} disabled={!hydrated || (isStreaming && tab === "agent")} onClick={() => setMode(tab)} className={cn("inline-flex min-h-11 items-center rounded-lg px-1.5 text-sm sm:px-3 font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus disabled:cursor-not-allowed dark:focus-visible:outline-dtsc-focus", mode === tab ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950" : "bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700")}>{tab === "chat" ? (en ? "Chat" : "Discussion") : (en ? "Agent" : "Agent")}{tab === "agent" && agentActive ? <span className="ml-1 text-xs">{en ? "Active" : "Actif"}</span> : null}</button>)}
          {personalWorkspace && <PersonalWork key={activeConversationId} locale={locale}
            conversationId={activeConversationId} showIdeas={Boolean(activePreference.useProfessionalProfile || usesActivities)}
            answer={activePreference.useHistory === false ? "" : messages.filter(m => m.role === "assistant" && !m.localOnly).at(-1)?.content || ""}
            canDraft={!input.trim() && !isStreaming && !agentActive && !limitReached && !historyRecovery && historyState !== "full" && !activePreference.archivedAt}
            onPrompt={prompt => { setMode("chat"); setInput(prompt); }}
            onMemory={() => setMemoryOpen(true)} />}
          <button type="button" data-personal-sources aria-haspopup="dialog" disabled={!hydrated || isStreaming || agentActive || creating}
            onClick={openSettings} className="ml-auto inline-flex min-h-11 min-w-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline disabled:opacity-50">
            <Settings2 aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="truncate">Sources</span>
            {usesProfile || usesActivities || activePreference.usePersonalMemory || activePreference.usePersonalAgenda || activePreference.focusDocumentId ? <span className="h-2 w-2 shrink-0 rounded-full bg-dtsc-action" aria-label={en ? "Personalization on" : "Personnalisation active"} /> : null}
          </button>
        </div>
        <div data-assistant-message-scroll ref={messageScrollRef} onScroll={(event) => { const node = event.currentTarget; followOutputRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 140; }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-dtsc-page py-2">
          {!messages.length ? <AssistantEmptyState title={en ? "What can I help you with?" : "Comment puis-je vous aider ?"} description={usesProfile || usesActivities
            ? (en ? "Your personal sources are enabled. Agent tools are paused for privacy." : "Vos sources personnelles sont activées. Les outils de l’Agent sont suspendus par confidentialité.")
            : (en ? "Choose Sources to personalize this conversation." : "Ouvrez Sources pour personnaliser cette conversation.")} suggestions={suggestions} onSuggestion={setInput} /> : messages.map((chatMessage) => <AssistantMessage key={chatMessage.id} role={chatMessage.role} author="Assistant DTSC" meta={chatMessage.createdAt ? formatRelativeUserDateTime(chatMessage.createdAt, userPreferences) : undefined} actions={chatMessage.role === "user" && !chatMessage.localOnly && !isStreaming ? <AssistantReusePrompt locale={locale} disabled={Boolean(input.trim()) || Boolean(historyRecovery) || recoveringHistory || Boolean(activePreference.archivedAt) || limitReached} onReuse={() => { if (!input.trim() && !requestRef.current && !historyRecovery) setInput(chatMessage.content); }} /> : chatMessage.role === "assistant" && !chatMessage.noticeCode && chatMessage.content && !chatMessage.localOnly && !isStreaming ? <><AssistantArtifactOpen locale={locale} onOpen={() => { if (activeConversationId) setArtifactSource({conversationId:activeConversationId,messageId:chatMessage.id}); }} /><button type="button" onClick={() => void reactToMessage(chatMessage, 1)} className={cn("rounded-full p-2", chatMessage.feedbackValue === 1 ? "bg-cyan-500/12 text-cyan-700 dark:text-cyan-300" : "text-dtsc-muted hover:bg-dtsc-soft")} aria-label="Like"><ThumbsUp className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void reactToMessage(chatMessage, -1)} className={cn("rounded-full p-2", chatMessage.feedbackValue === -1 ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : "text-dtsc-muted hover:bg-dtsc-soft")} aria-label="Dislike"><ThumbsDown className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void copyText(chatMessage.content, chatMessage.id)} className="rounded-full p-2 text-dtsc-muted hover:bg-dtsc-soft" aria-label="Copy"><Copy className="h-3.5 w-3.5" /></button><span className="text-[0.65rem] font-semibold text-dtsc-muted">{copiedMessageId === chatMessage.id ? (en ? "Copied" : "Copié") : ""}</span></> : undefined}>{chatMessage.role === "assistant" ? (isStreaming && chatMessage.localOnly && chatMessage.id === thinkingMessageId && !chatMessage.content.trim() ? <AssistantThinkingIndicator locale={locale} /> : <AssistantResponseBody locale={locale} enabled={!chatMessage.localOnly}>{chatMessage.content || "…"}</AssistantResponseBody>) : <p className="whitespace-pre-wrap break-words">{chatMessage.content}</p>}</AssistantMessage>)}
        </div>
        {historyRecovery ? <AssistantHistoryRecovery state={historyRecovery.state} locale={locale} busy={isStreaming || recoveringHistory} onRead={() => void recoverHistory()} /> : null}
        {(historyState !== "available" || modelContextNear) && !isStreaming ? <div role="status" data-chat-history-limit className="mx-3 my-2 flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink"><div className="min-w-0 flex-1"><strong className="font-semibold">{providerContextReached ? (en ? "Model context limit reached" : "Limite de contexte du modèle atteinte") : historyState === "full" ? (en ? "Conversation history limit reached" : "Limite d’historique atteinte") : modelContextNear ? translate(locale, "assistantRich.modelContextNear") : (en ? "Approaching the conversation history limit" : "Limite d’historique bientôt atteinte")}</strong><p className="text-xs text-dtsc-muted">{modelContextNear && historyState !== "full" ? translate(locale, "assistantRich.modelContextNearDetail") : (en ? "Start a new conversation to continue. Your old conversation and draft remain available. Review the prepared excerpts before sending." : "Ouvrez une nouvelle conversation pour poursuivre. L’ancienne discussion et son brouillon restent disponibles. Vérifiez les extraits proposés avant de les envoyer.")}</p></div><Button type="button" size="sm" onClick={() => void createConversation(prepareContinuation())} disabled={creating || agentActive || Boolean(historyRecovery) || recoveringHistory}>{en ? "Continue in a new chat" : "Continuer dans un nouveau chat"}</Button></div> : null}
        <div ref={writingAreaRef} data-chat-writing-area className="shrink-0">
          {mode === "chat" ? <AssistantComposer compact value={input} onChange={setInput} onSubmit={sendMessage} placeholder={en ? "Message DTSC Assistant" : "Message à l’Assistant DTSC"} disabled={agentActive || limitReached || historyState === "full" || Boolean(activePreference.archivedAt) || Boolean(historyRecovery) || recoveringHistory} sending={isStreaming} showSendingStatus={!thinkingMessageId} onStop={() => requestRef.current?.abort()} locale={locale} modelLabel={modelLabel} onSettings={openSettings} contextChips={[{ key: "memory", label: en ? "Memory" : "Mémoire", active: false, onClick: () => setMemoryOpen(true) }, { key: "docs", label: en ? "Personal documents" : "Documents personnels", active: activePreference.useKnowledge, onClick: () => void toggleDocuments() }]} helper={activePreference.archivedAt ? (en ? "Restore this conversation before sending a new message." : "Restaurez cette conversation avant d’envoyer un nouveau message.") : (en ? "Use Sources to choose personal information. ERP data stays in Enterprise AI." : "Choisissez vos informations personnelles dans Sources. Les données ERP restent dans IA Entreprise.")} /> : null}
          <div hidden={mode !== "agent"}><AiAgentRunDock variant="chatbot" inline selectedConversationId={activeConversationId} disabled={isStreaming || limitReached || historyState === "full" || Boolean(activePreference.archivedAt) || Boolean(historyRecovery)} onRefreshHistory={refreshAgentHistory} onHistoryLimit={(id, prompt) => { setHistoryFullId(id); setAgentContinuation({ id, prompt }); }} onOpenConversation={id => { setActiveConversationId(id); setHistoryOpen(false); }} onActiveChange={setAgentActive} /></div>
        </div>
      </main>
      {mode === "chat" && !agentActive ? <AiToolConfirmationDock conversationId={activeConversationId || null} locale={locale} /> : null}
      {memoryOpen ? <AssistantMemoryDialog scope="personal" locale={locale} onClose={() => setMemoryOpen(false)} canInsert={!input.trim() && !isStreaming && !limitReached && !activePreference.archivedAt && !historyRecovery && !recoveringHistory} onInsert={value => { if (!input.trim() && !requestRef.current && !historyRecovery && !activePreference.archivedAt && !limitReached && !recoveringHistory) { setInput(value); setMemoryOpen(false); } }} /> : null}
      {artifactSource && artifactSource.conversationId === activeConversationId ? <AssistantArtifactStudio key={artifactSource.messageId} scope="personal" messageId={artifactSource.messageId} locale={locale} onClose={() => setArtifactSource(null)} /> : null}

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
      <Dialog open={Boolean(renameTarget)} title={en ? "Rename and organize" : "Renommer et classer"} onClose={() => setRenameTarget(null)}>{renameTarget ? <form key={renameTarget.id} onSubmit={renameConversation} className="grid gap-3"><label className="grid gap-1 text-sm text-dtsc-ink">{en ? "Title" : "Titre"}<Input name="title" defaultValue={renameTarget.title} required /></label><label className="grid gap-1 text-sm text-dtsc-ink">{en ? "Project" : "Projet"}<select name="projectId" defaultValue={renameTarget.projectId || ""} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold"><option value="">{en ? "No project" : "Sans projet"}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><Button type="submit">{en ? "Save" : "Enregistrer"}</Button></form> : null}</Dialog>
      <Dialog open={Boolean(deleteTarget)} title={en ? "Delete conversation" : "Supprimer la conversation"} onClose={() => setDeleteTarget(null)} footer={<><Button variant="outline" onClick={() => setDeleteTarget(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void deleteConversation()}>{en ? "Delete" : "Supprimer"}</Button></>}><p className="text-sm text-dtsc-muted">{en ? "This permanently deletes this private chatbot conversation." : "Cette action supprime définitivement cette conversation chatbot privée."}</p>{deleteTarget ? <p className="mt-2 break-words font-medium text-dtsc-ink">{deleteTarget.title}</p> : null}</Dialog>
      <Dialog open={infoOpen} title={en ? "Conversation info" : "Infos de la conversation"} onClose={() => setInfoOpen(false)}>{activeConversation ? <div className="grid gap-2 text-sm"><InfoLine label={en ? "Title" : "Titre"} value={activeConversation.title} /><InfoLine label={en ? "Project" : "Projet"} value={activeConversation.project?.name || activeConversation.projectName || (en ? "None" : "Aucun")} /><InfoLine label={en ? "Messages" : "Messages"} value={String(activeConversation._count?.messages || messages.length)} /><InfoLine label={en ? "Last activity" : "Dernière activité"} value={formatUserDateTime(activeConversation.updatedAt, userPreferences)} /></div> : null}</Dialog>
      <Dialog open={shareToGroupOpen} title={en ? "Share to a group" : "Partager dans un groupe"} onClose={() => setShareToGroupOpen(false)}>{activeConversation ? <form onSubmit={shareToGroup} className="grid gap-3"><select name="groupId" required className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold"><option value="">{en ? "Choose a group" : "Choisir un groupe"}</option>{collaborationGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select><Input name="content" defaultValue={en ? `Shared conversation: ${activeConversation.title}` : `Conversation partagée : ${activeConversation.title}`} /><Button type="submit">{en ? "Share" : "Partager"}</Button></form> : null}</Dialog>
      <Dialog open={projectDialog === "create" || projectDialog === "rename"} title={projectDialog === "rename" ? (en ? "Rename project" : "Renommer le projet") : (en ? "New project" : "Nouveau projet")} onClose={() => { setProjectDialog(null); setSelectedProject(null); }}><form onSubmit={saveProject} className="grid gap-3"><Input name="name" defaultValue={selectedProject?.name || ""} required /><Button type="submit">{en ? "Save" : "Enregistrer"}</Button></form></Dialog>
      <Dialog open={projectDialog === "delete"} title={en ? "Delete project" : "Supprimer le projet"} onClose={() => { setProjectDialog(null); setSelectedProject(null); }} footer={<><Button variant="outline" onClick={() => setProjectDialog(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void deleteProject()}>{en ? "Delete" : "Supprimer"}</Button></>}><p className="text-sm text-dtsc-muted">{en ? "Conversations are kept and become unfiled." : "Les conversations sont conservées et replacées sans projet."}</p></Dialog>
    </div>
  );
}

function withDefaultPreference(conversation: ConversationSummary): ConversationSummary { return { ...conversation, preference: { ...EMPTY_PREFERENCE, ...(conversation.preference || {}) } }; }
function InfoLine({ label, value }: { label: string; value: string }) { return <div className="flex items-start justify-between gap-4 border-b border-dtsc-border py-2"><span className="font-semibold text-dtsc-muted">{label}</span><strong className="max-w-[65%] text-right text-dtsc-ink">{value}</strong></div>; }
