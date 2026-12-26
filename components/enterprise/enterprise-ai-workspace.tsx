"use client";

import Link from "next/link";
import { ArrowLeft, Archive, BarChart3, Bot, Copy, Database, Download, Edit3, FileText, FolderKanban, FolderPlus, History, Info, Menu, PanelLeftClose, PanelLeftOpen, Pencil, Pin, PinOff, Plus, RefreshCw, Search, Settings, Settings2, Share2, ThumbsDown, ThumbsUp, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AssistantMemoryDialog } from "@/components/chat/assistant-memory-dialog";
import { AssistantArtifactStudio, AssistantArtifactOpen } from "@/components/chat/assistant-artifact-studio";
import { AssistantResponseBody } from "@/components/chat/assistant-rich-content";
import { ASSISTANT_EVENT_MEDIA_TYPE, readAssistantResponse } from "@/lib/ai/assistant-text-stream";
import { translate } from "@/lib/i18n";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { useScopedAssistantDraft } from "@/components/chat/use-scoped-assistant-draft";
import { ActionMenu } from "@/components/ui/action-menu";
import { AssistantComposer, AssistantConversationSettingsDialog, AssistantEmptyState, AssistantHistoryRecovery, AssistantMessage, AssistantReusePrompt, type AssistantPreferenceState } from "@/components/chat/assistant-conversation-ui";
import { AssistantThreadBackButton } from "@/components/chat/assistant-thread-back-button";
import { conversationErasureDate, deletionCopy, RetentionConfirmation, RetentionField, RetentionNotice, type RetentionChange, type RetentionState } from "@/components/enterprise/enterprise-ai-retention";
import { EnterpriseAiRadar } from "@/components/enterprise/enterprise-ai-radar";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toastError, toastInfo, toastSuccess } from "@/lib/client-toast";
import { formatRelativeUserDateTime, formatUserDateTime } from "@/lib/user-format";
import { cn } from "@/lib/utils";
import { getIteration05UserGuide } from "@/lib/user-guides/iteration05-guides";

type SourceItem = { id: string; title: string; status: string; confidentiality: string; language: string; versionNumber: number; sectorCode: string | null; moduleCode: string | null; fileName: string | null; sizeBytes: number | null; chunkCount: number; createdByName: string; createdAt: string; errorMessage: string | null; archivedAt: string | null };
type Citation = { sourceId?: string; title?: string; confidentiality?: string; language?: string; pageNumber?: number | null; section?: string | null; distance?: number };
type ChatMessage = { id: string; role: string; content: string; createdAt: string; updatedAt?: string; editedAt?: string | null; citations?: unknown; toolResults?: unknown; feedbackValue?: number | null };
type Preference = AssistantPreferenceState & { pinnedAt: string | null };
type ConversationItem = { id: string; title: string; projectId: string | null; projectName: string | null; status: string; archivedAt: string | null; updatedAt: string; lastMessageAt: string | null; messages: ChatMessage[]; preference?: Preference; _count?: { messages: number } };
type ProjectItem = { id: string; name: string; updatedAt: string; _count?: { conversations: number } };
type UsageSnapshot = { periodStart: string; organization: { messageCount: number; knowledgeSources: number; storageMb: number; totalTokens: number }; limits: { monthlyMessages: number; knowledgeSources: number; storageMb: number; readToolsEnabled: boolean; actionDraftsEnabled: boolean }; remaining: { monthlyMessages: number; knowledgeSources: number; storageMb: number } };
type SettingsState = { enabled: boolean; defaultLanguage: "fr" | "en"; allowKnowledgeUpload: boolean; allowReadTools: boolean; allowActionDrafts: boolean; retentionDays: number };
type Filter = "ALL" | "PINNED" | "ARCHIVED";
type Tab = "chat" | "sources" | "history" | "usage" | "settings";
type SettingsSection = "general" | "tools" | "privacy" | "radar";

const DEFAULT_SETTINGS: SettingsState = { enabled: true, defaultLanguage: "fr", allowKnowledgeUpload: true, allowReadTools: true, allowActionDrafts: true, retentionDays: 365 };
const EMPTY_PREFERENCE: Preference = { pinnedAt: null, modelOverride: null, responseStyle: "PROFESSIONAL", responseLength: "BALANCED", reasoningEffort: "AUTO", useKnowledge: true, useTools: false, customInstructions: null };

export function EnterpriseAiWorkspace({ organizationId, organizationName, models, meetingContextLink }: { organizationId: string; organizationName: string; sectorCode: string | null; canManage: boolean; models: Array<{ id: string; label: string; reasoning?: boolean }>; meetingContextLink?: string | null }) {
  const locale = useAppLocale() || "fr";
  const en = locale === "en";
  const [activeTab, setActiveTab] = useState<Tab>("chat");
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("general");
  const [settingsDetailOpen, setSettingsDetailOpen] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);
  const [savedSettings, setSavedSettings] = useState<SettingsState>(DEFAULT_SETTINGS);
  const [retention, setRetention] = useState<RetentionState | null>(null);
  const [retentionChange, setRetentionChange] = useState<RetentionChange | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const savingPolicyRef = useRef(false);
  const t = (key: string) => translate(locale, "enterpriseAiShell." + key);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [activeConversationId, setActiveConversationIdState] = useState<string | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const historyEpochRef = useRef(0);
  const recoveryReadRef = useRef(false);
  const [historyRecovery, setHistoryRecovery] = useState<{ id: string | null; state: "uncertain" | "stopped" | "saved" } | null>(null);
  const [recoveringHistory, setRecoveringHistory] = useState(false);
  const setActiveConversationId = useCallback((id: string | null) => {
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
  useEffect(() => () => requestRef.current?.abort(), [organizationId]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [settings, setSettings] = useState<SettingsState>(DEFAULT_SETTINGS);
  const [permissions, setPermissions] = useState({ canUploadSources: false, canManageSources: false, canManageSettings: false, canUseReadTools: false, canUseActionDrafts: false, canChat: true });
  const [message, setMessage] = useScopedAssistantDraft(organizationId + ":" + (activeConversationId || ""));
  const [loadingChat, setLoadingChat] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<AssistantPreferenceState>(EMPTY_PREFERENCE);
  const [infoOpen, setInfoOpen] = useState(false);
  const [conversationDialog, setConversationDialog] = useState<"rename" | "delete" | null>(null);
  const [projectDialog, setProjectDialog] = useState<"create" | "rename" | "delete" | null>(null);
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [messageDialog, setMessageDialog] = useState<"edit" | "delete" | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<ChatMessage | null>(null);
  const [shareToGroupOpen, setShareToGroupOpen] = useState(false);
  const [collaborationGroups, setCollaborationGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [sourceToArchive, setSourceToArchive] = useState<SourceItem | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState("");
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [artifactSource, setArtifactSource] = useState<{ conversationId: string; messageId: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const followOutputRef = useRef(true);

  const activeConversation = useMemo(() => conversations.find((item) => item.id === activeConversationId) || null, [activeConversationId, conversations]);
  const activePreference = activeConversation?.preference || EMPTY_PREFERENCE;
  const visibleConversations = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(locale);
    return conversations
      .filter((conversation) => filter === "ARCHIVED" ? conversation.status === "ARCHIVED" : conversation.status === "ACTIVE")
      .filter((conversation) => filter !== "PINNED" || Boolean(conversation.preference?.pinnedAt))
      .filter((conversation) => !needle || `${conversation.title} ${conversation.projectName || ""}`.toLocaleLowerCase(locale).includes(needle))
      .sort((a, b) => Number(Boolean(b.preference?.pinnedAt)) - Number(Boolean(a.preference?.pinnedAt)) || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [conversations, filter, locale, query]);
  const grouped = useMemo(() => visibleConversations.reduce<Record<string, ConversationItem[]>>((acc, conversation) => { const key = conversation.projectName || (en ? "Unfiled" : "Sans projet"); (acc[key] ||= []).push(conversation); return acc; }, {}), [en, visibleConversations]);

  const loadSources = useCallback(async () => {
    const response = await fetch(`/api/enterprise/ai/knowledge-sources?organizationId=${encodeURIComponent(organizationId)}`); const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.message || "Sources unavailable");
    setSources(body?.sources || []); setPermissions((current) => ({ ...current, ...(body?.permissions || {}) }));
  }, [organizationId]);
  const loadConversations = useCallback(async (nextId?: string | null, reconcile?: AbortController) => {
    const epoch = historyEpochRef.current;
    const response = await fetch(`/api/enterprise/ai/conversations?organizationId=${encodeURIComponent(organizationId)}`, { cache: "no-store" }); const body = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(body?.conversations)) throw new Error(body?.message || "History unavailable");
    if (historyEpochRef.current !== epoch || reconcile?.signal.aborted || (requestRef.current && requestRef.current !== reconcile)) return false;
    const loaded = (body?.conversations || []).map(withDefaultPreference);
    setConversations(loaded); setProjects(body?.projects || []); setPermissions((current) => ({ ...current, ...(body?.permissions || {}) }));
    const directId = new URLSearchParams(window.location.search).get("conversationId");
    const wantedId = typeof nextId !== "undefined" ? nextId : directId || activeConversationIdRef.current;
    const selected = loaded.find((item: ConversationItem) => item.id === wantedId) || loaded.find((item: ConversationItem) => item.status === "ACTIVE") || loaded[0] || null;
    if (typeof nextId === "string" && !loaded.some((item: ConversationItem) => item.id === nextId)) return false;
    if (selected) { setActiveConversationId(selected.id); setMessages(selected.messages || []); } else { setActiveConversationId(null); setMessages([]); }
    return true;
  }, [organizationId, setActiveConversationId]);
  const loadUsage = useCallback(async () => { const response = await fetch(`/api/enterprise/ai/usage?organizationId=${encodeURIComponent(organizationId)}`); const body = await response.json().catch(() => null); if (response.ok) setUsage(body?.usage || null); }, [organizationId]);
  const loadSettings = useCallback(async () => {
    setSettingsReady(false);
    try {
      const response = await fetch("/api/enterprise/ai/settings?organizationId=" + encodeURIComponent(organizationId));
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.settings || !body?.permissions) return;
      const next = { ...DEFAULT_SETTINGS, ...body.settings };
      setSettings(next); setSavedSettings(next); setRetention(body.retention || null);
      setPermissions(current => ({ ...current, ...body.permissions }));
      setSettingsReady(true);
    } catch { /* The settings panel presents the retry state. */ }
  }, [organizationId]);
  const loadGroups = useCallback(async () => { const response = await fetch("/api/collaborators/groups"); const body = await response.json().catch(() => null); if (response.ok) setCollaborationGroups((body?.groups || []).map((group: { id: string; name: string }) => ({ id: group.id, name: group.name }))); }, []);
  const refreshAll = useCallback(async () => { setLoadingData(true); try { await Promise.all([loadSources(), loadConversations(), loadUsage(), loadSettings()]); } catch (error) { toastError(error instanceof Error ? error.message : (en ? "Unable to load assistant." : "Chargement de l’assistant impossible.")); } finally { setLoadingData(false); } }, [en, loadConversations, loadSettings, loadSources, loadUsage]);

  useEffect(() => {
    if (!activeConversationId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("conversationId") !== activeConversationId) {
      url.searchParams.set("conversationId", activeConversationId);
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }, [activeConversationId]);
  useEffect(() => {
    const onBackForward = () => {
      const id = new URLSearchParams(window.location.search).get("conversationId");
      if (id) { setActiveConversationId(id); setHistoryOpen(false); setActiveTab("chat"); }
      else setHistoryOpen(true);
    };
    window.addEventListener("popstate", onBackForward);
    return () => window.removeEventListener("popstate", onBackForward);
  }, [setActiveConversationId]);
  useEffect(() => { void refreshAll(); void loadGroups(); }, [loadGroups, refreshAll]);
  useEffect(() => { if (requestRef.current && !requestRef.current.signal.aborted) return; const conversation = conversations.find((item) => item.id === activeConversationId); if (conversation) setMessages(conversation.messages || []); }, [activeConversationId, conversations]);
  useEffect(() => { const node = messageScrollRef.current; if (!node || !followOutputRef.current) return; const frame = requestAnimationFrame(() => { node.scrollTop = node.scrollHeight; }); return () => cancelAnimationFrame(frame); }, [messages, loadingChat]);
  useEffect(() => { setSettingsDraft({ modelOverride: activePreference.modelOverride, responseStyle: activePreference.responseStyle || "PROFESSIONAL", responseLength: activePreference.responseLength || "BALANCED", reasoningEffort: activePreference.reasoningEffort || "AUTO", useKnowledge: activePreference.useKnowledge ?? true, useTools: activePreference.useTools ?? false, customInstructions: activePreference.customInstructions }); }, [activeConversationId, activePreference.modelOverride, activePreference.responseStyle, activePreference.responseLength, activePreference.reasoningEffort, activePreference.useKnowledge, activePreference.useTools, activePreference.customInstructions]);

  async function createConversation(projectId?: string) {
    const response = await fetch("/api/enterprise/ai/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, projectId: projectId || "" }) }); const body = await response.json().catch(() => null);
    if (!response.ok || !body?.conversation?.id) return toastError(body?.message || (en ? "Conversation not created." : "Conversation IA non créée."));
    await loadConversations(body.conversation.id); setHistoryOpen(false); setActiveTab("chat");
  }
  async function patchConversation(payload: Record<string, unknown>, success?: string) {
    if (!activeConversation) return false;
    const response = await fetch(`/api/enterprise/ai/conversations/${encodeURIComponent(activeConversation.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, ...payload }) }); const body = await response.json().catch(() => null);
    if (!response.ok) { toastError(body?.message || (en ? "Action failed." : "Action impossible.")); return false; }
    if (success) toastSuccess(success); await loadConversations(activeConversation.id); return true;
  }
  async function saveConversationSettings(next = settingsDraft) { const ok = await patchConversation({ action: "configure", ...next }, en ? "Conversation settings saved." : "Réglages de conversation enregistrés."); if (ok) setSettingsDialogOpen(false); }
  async function toggleContext(key: "useKnowledge" | "useTools") { const next = { ...settingsDraft, [key]: !settingsDraft[key] }; setSettingsDraft(next); await saveConversationSettings(next); }
  async function saveConversation(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); const ok = await patchConversation({ action: "update", title: String(form.get("title") || ""), projectId: String(form.get("projectId") || "") }); if (ok) setConversationDialog(null); }
  async function deleteConversation() { if (!activeConversation) return; const response = await fetch(`/api/enterprise/ai/conversations/${encodeURIComponent(activeConversation.id)}?organizationId=${encodeURIComponent(organizationId)}`, { method: "DELETE" }); if (!response.ok) return toastError(en ? "Delete failed." : "Suppression impossible."); setConversationDialog(null); setActiveConversationId(null); setMessages([]); await loadConversations(null); }

  async function recoverHistory() {
    if (requestRef.current || recoveryReadRef.current || !historyRecovery) return;
    const id = historyRecovery.id;
    const epoch = historyEpochRef.current;
    recoveryReadRef.current = true;
    setRecoveringHistory(true);
    try {
      if (id && activeConversationIdRef.current !== id) return;
      if (!await loadConversations(id)) throw new Error("HISTORY_UNAVAILABLE");
      if (historyEpochRef.current === epoch) {
        setHistoryRecovery(null);
        if (!id) setHistoryOpen(true);
      }
      toastInfo(translate(locale, id ? "assistantRich.historyRead" : "assistantRich.historyChoose"));
    } catch { toastError(translate(locale, "assistantRich.historyReadError")); }
    finally { recoveryReadRef.current = false; setRecoveringHistory(false); }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const trimmed = message.trim(); if (!trimmed || loadingChat || requestRef.current || recoveryReadRef.current || historyRecovery || activeConversation?.status === "ARCHIVED") return;
    const controller = new AbortController(); requestRef.current = controller;
    const epoch = ++historyEpochRef.current;
    let turnConversationId = activeConversationId;
    let confirmed = false;
    setLoadingChat(true); followOutputRef.current = true;
    const userDraft: ChatMessage = { id: `draft-${Date.now()}`, role: "user", content: trimmed, createdAt: new Date().toISOString() }; const assistantDraftId = `assistant-${Date.now()}`;
    setMessages((current) => [...current, userDraft, { id: assistantDraftId, role: "assistant", content: "", createdAt: new Date().toISOString() }]); setMessage("");
    try {
      const response = await fetch("/api/enterprise/ai/chat", { method: "POST", headers: { "Content-Type": "application/json", Accept: ASSISTANT_EVENT_MEDIA_TYPE }, signal: controller.signal, body: JSON.stringify({ organizationId, conversationId: activeConversationId || "", content: trimmed, useKnowledge: settingsDraft.useKnowledge, useTools: settingsDraft.useTools, reasoningEffort: settingsDraft.reasoningEffort }) });
      if (!response.ok || !response.body) { const body = await response.json().catch(() => null); throw new Error(body?.message || (en ? "AI response unavailable." : "Réponse IA impossible.")); }
      controller.signal.throwIfAborted();
      const conversationId = response.headers.get("X-Conversation-Id");
      if (conversationId) { turnConversationId = conversationId; activeConversationIdRef.current = conversationId; setActiveConversationIdState(conversationId); }
      const terminal = await readAssistantResponse(response, controller.signal, chunk => {
        setMessages(current => current.map(item => item.id === assistantDraftId ? {...item, content: item.content + chunk} : item));
      });
      controller.signal.throwIfAborted();
      confirmed = terminal === "completed";
      const [reconciled] = await Promise.all([loadConversations(conversationId || activeConversationId, controller), loadUsage()]);
      if (!reconciled) throw new Error("HISTORY_UNAVAILABLE");
    } catch (error) {
      if (historyEpochRef.current !== epoch || activeConversationIdRef.current !== turnConversationId) return;
      setMessages(current => current.filter(item => item.id !== assistantDraftId || Boolean(item.content)));
      setHistoryRecovery({id: turnConversationId, state: confirmed ? "saved" : controller.signal.aborted ? "stopped" : "uncertain"});
      if (!controller.signal.aborted && !confirmed) toastError(error instanceof Error && !/^(ASSISTANT_|STREAM_INTERRUPTED|HISTORY_UNAVAILABLE)/.test(error.message) ? error.message : translate(locale, "assistantRich.historyUncertain"));
    } finally { if (requestRef.current === controller) requestRef.current = null; setLoadingChat(false); }
  }

  async function copyMessage(target: ChatMessage) { await navigator.clipboard?.writeText(target.content); setCopiedMessageId(target.id); window.setTimeout(() => setCopiedMessageId(""), 1300); }
  async function reactToMessage(target: ChatMessage, value: 1 | -1) { const next = target.feedbackValue === value ? null : value; setMessages((current) => current.map((item) => item.id === target.id ? { ...item, feedbackValue: next } : item)); const response = await fetch(`/api/enterprise/ai/messages/${encodeURIComponent(target.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, action: "feedback", feedbackValue: next }) }); if (!response.ok) setMessages((current) => current.map((item) => item.id === target.id ? { ...item, feedbackValue: target.feedbackValue ?? null } : item)); }
  async function saveMessageEdit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!selectedMessage) return; const content = String(new FormData(event.currentTarget).get("content") || "").trim(); const response = await fetch(`/api/enterprise/ai/messages/${encodeURIComponent(selectedMessage.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, content, action: "edit" }) }); if (!response.ok) return toastError(en ? "Edit failed." : "Modification impossible."); setMessageDialog(null); setSelectedMessage(null); await loadConversations(activeConversationId); }
  async function deleteMessage() { if (!selectedMessage) return; const response = await fetch(`/api/enterprise/ai/messages/${encodeURIComponent(selectedMessage.id)}?organizationId=${encodeURIComponent(organizationId)}`, { method: "DELETE" }); if (!response.ok) return toastError(en ? "Delete failed." : "Suppression impossible."); setMessageDialog(null); setSelectedMessage(null); await loadConversations(activeConversationId); }

  async function saveProject(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const name = String(new FormData(event.currentTarget).get("name") || "").trim(); if (!name) return; const response = await fetch("/api/enterprise/ai/projects", { method: projectDialog === "rename" && selectedProject ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, projectId: selectedProject?.id || "", name }) }); const body = await response.json().catch(() => null); if (!response.ok) return toastError(body?.message || "Project error"); setProjectDialog(null); setSelectedProject(null); await loadConversations(activeConversationId); }
  async function deleteProject() { if (!selectedProject) return; const response = await fetch("/api/enterprise/ai/projects", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, projectId: selectedProject.id }) }); if (!response.ok) return toastError(en ? "Project not deleted." : "Projet non supprimé."); setProjectDialog(null); setSelectedProject(null); await loadConversations(activeConversationId); }

  async function shareConversation(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!activeConversation) return; const form = new FormData(event.currentTarget); const response = await fetch(`/api/enterprise/ai/conversations/${encodeURIComponent(activeConversation.id)}/share`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, groupId: String(form.get("groupId") || ""), content: String(form.get("content") || "") }) }); if (!response.ok) return toastError(en ? "Share failed." : "Partage impossible."); setShareToGroupOpen(false); toastSuccess(en ? "Shared to collaborators." : "Conversation partagée dans Mes collaborateurs."); }
  function exportConversation() { if (!activeConversation) return; const content = `# ${activeConversation.title}\n\n${messages.map((item) => `## ${item.role === "assistant" ? "Assistant" : en ? "You" : "Vous"}\n\n${item.content}`).join("\n\n")}`; const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" })); const a = document.createElement("a"); a.href = url; a.download = `${activeConversation.title.replace(/[^a-z0-9-_]+/gi, "-").slice(0, 80) || "assistant"}.md`; a.click(); URL.revokeObjectURL(url); }

  async function uploadSource(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const file = fileInputRef.current?.files?.[0]; if (!file) return toastError(en ? "Choose a file." : "Sélectionnez un fichier."); const form = new FormData(event.currentTarget); form.set("organizationId", organizationId); form.set("file", file); const response = await fetch("/api/enterprise/ai/knowledge-sources", { method: "POST", body: form }); const body = await response.json().catch(() => null); if (!response.ok) return toastError(body?.message || "Indexation impossible"); event.currentTarget.reset(); toastSuccess(en ? "Source indexed." : "Source indexée."); await Promise.all([loadSources(), loadUsage()]); }
  async function archiveSource() { if (!sourceToArchive) return; const source = sourceToArchive; setSourceToArchive(null); const response = await fetch(`/api/enterprise/ai/knowledge-sources/${encodeURIComponent(source.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, action: "archive" }) }); if (!response.ok) return toastError(en ? "Archive failed." : "Archivage impossible."); await Promise.all([loadSources(), loadUsage()]); }
  async function saveOrganizationSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settingsReady || !permissions.canManageSettings || savingPolicyRef.current) return;
    if (!Number.isInteger(settings.retentionDays) || settings.retentionDays < 30 || settings.retentionDays > 3650) {
      setSettingsSection("privacy"); toastError(t("invalidRetention")); return;
    }
    if (settings.retentionDays < savedSettings.retentionDays) {
      savingPolicyRef.current = true; setSavingPolicy(true);
      try {
        const response = await fetch(`/api/enterprise/ai/settings?organizationId=${encodeURIComponent(organizationId)}&retentionDays=${settings.retentionDays}`, { cache: "no-store" });
        const body = await response.json().catch(() => null);
        if (!response.ok || typeof body?.retention?.expired !== "number") { toastError(t("saveError")); return; }
        setRetentionChange({ days: settings.retentionDays, expired: body.retention.expired });
      } catch { toastError(t("saveError")); }
      finally { savingPolicyRef.current = false; setSavingPolicy(false); }
      return;
    }
    await savePolicy();
  }
  async function savePolicy() {
    if (savingPolicyRef.current) return;
    savingPolicyRef.current = true; setSavingPolicy(true);
    try {
      const response = await fetch("/api/enterprise/ai/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId, ...settings }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) { toastError(body?.message || t("saveError")); return; }
      setSavedSettings(settings); setRetentionChange(null);
      toastSuccess(t("saved")); await loadSettings();
    } catch { toastError(t("saveError")); }
    finally { savingPolicyRef.current = false; setSavingPolicy(false); }
  }

  const readySourceCount = sources.filter((source) => source.status === "READY" && !source.archivedAt).length;
  const currentModel = activePreference.modelOverride || "";
  const modelLabel = models.find((model) => model.id === currentModel)?.label || (en ? "Automatic" : "Automatique");
  const suggestions = en ? ["Summarize the key signals in our authorized sources", "Identify operational risks in this company", "Analyze our current business data", "Prepare a decision memo for management"] : ["Résume les signaux clés de nos sources autorisées", "Identifie les risques opérationnels de l’entreprise", "Analyse nos données métier disponibles", "Prépare une note de décision pour la direction"];

  const navigate = (tab: Tab) => { setActiveTab(tab); setHistoryOpen(false); if (tab === "settings") setSettingsDetailOpen(false); };
  const navItems = [
    { key: "chat", label: t("chat"), icon: Bot },
    { key: "sources", label: t("sources"), icon: Database },
    { key: "history", label: t("history"), icon: History },
    { key: "usage", label: t("usage"), icon: BarChart3 },
    { key: "settings", label: t("settings"), icon: Settings },
  ] as const;
  const navButton = ({ key, label, icon: Icon }: typeof navItems[number]) => (
    <button key={key} type="button" aria-current={activeTab === key ? "page" : undefined}
      onClick={() => navigate(key)}
      className={cn("flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-3 text-left text-sm font-medium focus-visible:ring-2 focus-visible:ring-dtsc-focus", activeTab === key ? "bg-cyan-500/10 text-dtsc-ink" : "text-dtsc-muted hover:bg-dtsc-page")}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{label}</span>
    </button>
  );
  const sidebar = <div data-enterprise-ai-sidebar className="grid min-h-0 min-w-0 max-w-full flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden"><div data-enterprise-ai-sidebar-scroll className="min-h-0 min-w-0 overflow-y-auto overscroll-contain touch-pan-y"><div className="shrink-0 px-3 py-2"><div className="flex items-center gap-2"><span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#002b5b] text-white"><Bot className="h-5 w-5" /></span><div className="min-w-0 flex-1"><strong className="block truncate text-sm text-dtsc-ink">{organizationName}</strong><span className="block truncate text-[0.68rem] font-semibold text-dtsc-muted">{en ? "Enterprise AI" : "Assistant IA Entreprise"}</span></div></div><Button type="button" variant="outline" className="mt-2 min-h-11 w-full justify-start gap-2" disabled={!permissions.canChat} onClick={() => void createConversation()}><Plus className="h-4 w-4 shrink-0" />{t("newChat")}</Button><div className="relative mt-2"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dtsc-muted" /><input aria-label={t("search")} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={en ? "Search chats" : "Rechercher"} className="h-10 w-full rounded-xl border border-dtsc-border bg-dtsc-page pl-9 pr-3 text-sm font-semibold outline-none focus:border-dtsc-focus" /></div><nav aria-label={t("navigation")} className="mt-1 space-y-0">{navItems.slice(0, 2).map(navButton)}<button type="button" onClick={() => { setHistoryOpen(false); setSelectedProject(null); setProjectDialog("create"); }} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-dtsc-muted hover:bg-dtsc-page"><FolderPlus className="h-4 w-4 shrink-0" />{t("newProject")}</button><Link href="/enterprise-modules" className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-dtsc-muted hover:bg-dtsc-page focus-visible:ring-2 focus-visible:ring-dtsc-focus"><ArrowLeft className="h-4 w-4 shrink-0" />{t("backErp")}</Link><div className="flex items-center justify-between gap-2 px-2 lg:hidden"><ContextualUserGuide guide={getIteration05UserGuide("ENTERPRISE_AI_ASSISTANT", locale)} compact /><Button type="button" variant="ghost" size="icon" aria-label={t("refresh")} disabled={loadingData} onClick={() => void refreshAll()}><RefreshCw className={cn("h-4 w-4", loadingData && "animate-spin")} /></Button></div></nav><div className="mt-1 flex flex-wrap gap-1">{(["ALL", "PINNED", "ARCHIVED"] as Filter[]).map((item) => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)} className={cn("min-h-10 rounded-full px-2 py-1.5 text-[0.7rem] font-black", filter === item ? "bg-dtsc-ink text-dtsc-surface" : "text-dtsc-muted hover:bg-dtsc-page")}>{item === "ALL" ? (en ? "All" : "Toutes") : item === "PINNED" ? (en ? "Pinned" : "Épinglées") : (en ? "Archived" : "Archivées")}</button>)}</div></div><div data-enterprise-ai-history-list className="min-w-0 px-2 pb-2">{Object.entries(grouped).map(([projectName, items]) => <div key={projectName} className="mb-3"><div className="flex items-center justify-between px-2 py-1 text-[0.68rem] font-black uppercase tracking-[0.1em] text-dtsc-muted"><span className="flex min-w-0 items-center gap-1.5 break-words"><FolderKanban className="h-3.5 w-3.5 shrink-0" />{projectName}</span>{projects.find((project) => project.name === projectName) ? <ActionMenu label="Project" className="scale-75" items={[{ key: "rename", label: en ? "Rename" : "Renommer", icon: Pencil, onSelect: () => { setSelectedProject(projects.find((project) => project.name === projectName)!); setProjectDialog("rename"); } }, { key: "delete", label: en ? "Delete" : "Supprimer", icon: Trash2, destructive: true, onSelect: () => { setSelectedProject(projects.find((project) => project.name === projectName)!); setProjectDialog("delete"); } }]} /> : null}</div>{items.map((conversation) => <button key={conversation.id} type="button" onClick={() => {
  const url = new URL(window.location.href);
  if (url.searchParams.get("conversationId") !== conversation.id) {
    url.searchParams.set("conversationId", conversation.id);
    window.history.pushState(window.history.state, "", url.pathname + url.search);
  }
  setActiveConversationId(conversation.id); setHistoryOpen(false); setActiveTab("chat");
}} className={cn("flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl px-2.5 py-1.5 text-left", activeConversationId === conversation.id ? "bg-cyan-500/10" : "hover:bg-dtsc-page")}><span className="min-w-0 flex-1"><span className="flex items-center gap-1"><strong className="min-w-0 flex-1 line-clamp-2 break-words text-sm font-medium text-dtsc-ink">{conversation.title}</strong>{conversation.preference?.pinnedAt ? <Pin className="h-3 w-3 text-cyan-600" /> : null}</span><span className="block truncate text-[0.68rem] text-dtsc-muted">{formatRelativeUserDateTime(conversation.updatedAt)}</span></span></button>)}</div>)}{!visibleConversations.length ? <p className="px-4 py-10 text-center text-sm text-dtsc-muted">{en ? "No conversations." : "Aucune conversation."}</p> : null}</div></div><nav data-enterprise-ai-sidebar-footer aria-label={t("management")} className="shrink-0 border-t border-dtsc-border bg-dtsc-surface px-2 py-1">{navItems.slice(2).map(navButton)}</nav></div>;

  const menuItems = activeConversation ? [
    { key: "configure", label: en ? "Conversation settings" : "Configurer la conversation", icon: Settings2, onSelect: () => setSettingsDialogOpen(true) },
    { key: "pin", label: activePreference.pinnedAt ? (en ? "Unpin" : "Désépingler") : (en ? "Pin" : "Épingler"), icon: activePreference.pinnedAt ? PinOff : Pin, onSelect: () => void patchConversation({ action: activePreference.pinnedAt ? "unpin" : "pin" }) },
    { key: "archive", label: activeConversation.status === "ARCHIVED" ? (en ? "Restore" : "Restaurer") : (en ? "Archive" : "Archiver"), icon: Archive, onSelect: () => void patchConversation({ action: activeConversation.status === "ARCHIVED" ? "restore" : "archive" }) },
    { key: "rename", label: en ? "Rename / move" : "Renommer / classer", icon: Pencil, onSelect: () => setConversationDialog("rename") },
    { key: "share", label: en ? "Share to group" : "Partager au groupe", icon: Share2, onSelect: () => setShareToGroupOpen(true) },
    { key: "export", label: en ? "Export Markdown" : "Exporter en Markdown", icon: Download, onSelect: exportConversation },
    { key: "info", label: en ? "Conversation info" : "Infos", icon: Info, onSelect: () => setInfoOpen(true) },
    { key: "delete", label: en ? "Delete" : "Supprimer", icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => setConversationDialog("delete") },
  ] : [];

  const welcome = !messages.length && !loadingChat && !historyRecovery;
  const meetingPromptDisabled=Boolean(message.trim())||loadingData||loadingChat||Boolean(historyRecovery)||recoveringHistory||!permissions.canChat||!permissions.canUseReadTools||!settingsDraft.useTools||activeConversation?.status==="ARCHIVED";
  const meetingContextPanel=meetingContextLink&&permissions.canUseReadTools?<details data-meeting-assistant-context className="mx-3 mb-2 min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface p-2">
    <summary className="cursor-pointer text-sm font-semibold">{enterpriseCoreT(locale,"meetings.ai.title")}</summary>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 pt-2">
      <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.ai.promptHelp")}</p>
      <Link href={meetingContextLink} className="w-fit max-w-full break-words text-xs font-semibold text-dtsc-blue underline">{enterpriseCoreT(locale,"meetings.ai.return")}</Link>
      {!settingsDraft.useTools?<p role="status" className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.ai.enableTools")}</p>:null}
      <div className="flex min-w-0 flex-wrap gap-2" data-responsive-actions>{(["agenda","minutes","followUp","exchanges"] as const).map(kind=><Button key={kind} type="button" size="sm" variant="outline" disabled={meetingPromptDisabled} onClick={()=>{if(!meetingPromptDisabled)setMessage(enterpriseCoreT(locale,`meetings.ai.prompt.${kind}`,{link:meetingContextLink}));}}>{enterpriseCoreT(locale,`meetings.ai.action.${kind}`)}</Button>)}</div>
    </div>
  </details>:null;
  const composer = <>{meetingContextPanel}<AssistantComposer compact value={message} onChange={setMessage} onSubmit={sendMessage} placeholder={en ? "Ask the enterprise assistant" : "Interroger l’assistant entreprise"} disabled={!permissions.canChat || activeConversation?.status === "ARCHIVED" || Boolean(historyRecovery) || recoveringHistory} sending={loadingChat} onStop={() => requestRef.current?.abort()} locale={locale} modelLabel={modelLabel} onSettings={() => setSettingsDialogOpen(true)} contextChips={[{ key: "memory", label: en ? "Memory" : "Mémoire", active: false, onClick: () => setMemoryOpen(true) }, { key: "knowledge", label: en ? "Internal sources" : "Sources internes", active: settingsDraft.useKnowledge, onClick: () => void toggleContext("useKnowledge") }, { key: "tools", label: en ? "Business tools" : "Outils métier", active: settingsDraft.useTools ?? true, disabled: !permissions.canUseReadTools, onClick: () => void toggleContext("useTools") }]} helper={activeConversation?.status === "ARCHIVED" ? (en ? "Restore this conversation before continuing." : "Restaurez cette conversation pour continuer.") : (en ? "Critical business information should be human-verified." : "Vérifiez humainement les informations métier critiques.")} /></>;
  const dirty = JSON.stringify(settings) !== JSON.stringify(savedSettings);
  const readOnly = !settingsReady || !permissions.canManageSettings || savingPolicy;
  const canSeeRadar = permissions.canManageSettings || permissions.canUseReadTools;
  const categories = [
    { key: "general", label: t("general"), icon: Settings },
    { key: "tools", label: t("tools"), icon: Database },
    { key: "privacy", label: t("privacy"), icon: History },
    ...(canSeeRadar ? [{ key: "radar", label: t("radar"), icon: BarChart3 } as const] : []),
  ] as const;
  const section = settingsSection === "radar" && !canSeeRadar ? "general" : settingsSection;
  return <div data-enterprise-ai-shell className="flex h-full min-h-0 min-w-0 max-w-full flex-col">
    <header data-enterprise-ai-module-header data-chat-active={activeTab === "chat"} className="flex min-h-12 min-w-0 shrink-0 items-center gap-2 border-b border-dtsc-border px-2 sm:px-3">
      <Button type="button" variant="ghost" size="icon" className="hidden min-h-11 min-w-11 lg:inline-flex" aria-expanded={sidebarExpanded} aria-label={t(sidebarExpanded ? "collapse" : "expand")} onClick={() => setSidebarExpanded(value => !value)}>{sidebarExpanded ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}</Button>
      {activeTab !== "chat" ? <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11 lg:hidden" aria-label={t("menu")} onClick={() => setHistoryOpen(true)}><Menu className="h-5 w-5" /></Button> : null}
      <div className="min-w-0 flex-1"><h1 className="truncate text-sm font-semibold text-dtsc-ink">{t("title")} · {organizationName}</h1><p className="truncate text-xs text-dtsc-muted">{navItems.find(item => item.key === activeTab)?.label}</p></div>
      <div className="hidden lg:block"><ContextualUserGuide guide={getIteration05UserGuide("ENTERPRISE_AI_ASSISTANT", locale)} compact /></div>
      <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11 shrink-0 rounded-full" aria-label={t("refresh")} onClick={() => void refreshAll()} disabled={loadingData}><RefreshCw className={cn("h-4 w-4", loadingData && "animate-spin")} /></Button>
    </header>
    <section data-ai-conversation-design2 className={cn("relative grid min-h-0 min-w-0 max-w-full flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden bg-dtsc-surface", sidebarExpanded && "lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]")}>
      {sidebarExpanded ? <aside data-assistant-history-pane className="hidden min-h-0 min-w-0 overflow-hidden border-r border-dtsc-border lg:flex lg:flex-col">{sidebar}</aside> : null}
      <Dialog open={historyOpen} title={t("title")} onClose={() => setHistoryOpen(false)} presentation="editor" mobileFullscreen className="enterprise-ai-sidebar-dialog"><div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{sidebar}</div></Dialog>

    {activeTab === "chat" ? <main data-immersive-conversation="true" data-assistant-message-pane className="flex min-h-0 min-w-0 max-w-full flex-col overflow-hidden"><header data-enterprise-ai-thread-header className="flex min-h-12 shrink-0 items-center gap-2 border-b border-dtsc-border/70 px-2.5 sm:px-4"><AssistantThreadBackButton onBack={() => setHistoryOpen(true)} locale={locale} /><span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"><Bot className="h-4 w-4" /></span><button type="button" onClick={() => setInfoOpen(true)} className="min-w-0 flex-1 text-left"><strong className="block truncate text-sm text-dtsc-ink">{activeConversation?.title || (en ? "New conversation" : "Nouvelle conversation")}</strong><span className="block truncate text-[0.68rem] font-semibold text-dtsc-muted">{organizationName} · {readySourceCount} {en ? "sources" : "sources"} · {modelLabel}</span></button><ActionMenu label="AI conversation actions" items={menuItems} orientation="horizontal" /></header><div data-enterprise-ai-message-scroll ref={messageScrollRef} onScroll={(event) => { const node = event.currentTarget; followOutputRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 140; }} className={cn("min-h-0 min-w-0 overflow-y-auto touch-pan-y overscroll-contain bg-dtsc-page py-2", welcome ? "flex flex-1 flex-col [&>[data-enterprise-ai-welcome]]:my-auto" : "flex-1")}>{welcome ? <section data-enterprise-ai-welcome className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-3 px-2 py-5 sm:px-4">
      <div className="px-3 text-center"><span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"><Bot className="h-6 w-6" aria-hidden="true" /></span><h2 className="mt-3 text-xl font-semibold text-dtsc-ink sm:text-2xl">{t("welcome")}</h2><p className="mt-1 break-words text-sm text-dtsc-muted">{organizationName} · {t("privateSpace")}</p></div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 px-2 sm:grid-cols-[repeat(2,minmax(0,1fr))]">{suggestions.map(suggestion => <button key={suggestion} type="button" disabled={!permissions.canChat} onClick={() => setMessage(suggestion)} className="min-h-11 min-w-0 break-words rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-left text-sm text-dtsc-ink hover:border-cyan-400 focus-visible:ring-2 focus-visible:ring-dtsc-focus">{suggestion}</button>)}</div>
    </section> : !messages.length ? <AssistantEmptyState title={en ? `Ask ${organizationName}` : `Interrogez ${organizationName}`} description={en ? "The assistant can combine authorized company context, private indexed sources and permitted read-only business tools." : "L’assistant peut combiner le contexte de l’entreprise, les sources privées indexées et les outils métier de lecture autorisés."} suggestions={suggestions} onSuggestion={setMessage} /> : messages.map((chatMessage) => { const isUser = chatMessage.role === "user"; const citations = asCitations(chatMessage.citations); const toolCount = Array.isArray(chatMessage.toolResults) ? chatMessage.toolResults.length : 0; return <AssistantMessage key={chatMessage.id} role={isUser ? "user" : "assistant"} author={en ? "Enterprise assistant" : "Assistant entreprise"} meta={`${formatRelativeUserDateTime(chatMessage.createdAt)}${chatMessage.editedAt ? (en ? " · edited" : " · modifié") : ""}`} below={!isUser && (citations.length || toolCount) ? <div className="flex flex-wrap gap-1.5">{citations.map((citation, index) => <span key={`${citation.sourceId || citation.title || index}`} title={citation.confidentiality || ""} className="inline-flex max-w-full items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/7 px-2.5 py-1 text-[0.68rem] font-bold text-cyan-700 dark:text-cyan-200"><FileText className="h-3 w-3" /><span className="truncate">{citation.title || (en ? "Internal source" : "Source interne")}</span></span>)}{toolCount ? <span className="rounded-full border border-dtsc-border bg-dtsc-surface px-2.5 py-1 text-[0.68rem] font-bold text-dtsc-muted">{toolCount} {en ? "business tool(s)" : "outil(s) métier"}</span> : null}</div> : undefined} actions={<>{isUser && !chatMessage.id.startsWith("draft-") && !loadingChat ? <AssistantReusePrompt locale={locale} disabled={Boolean(message.trim()) || Boolean(historyRecovery) || recoveringHistory || !permissions.canChat || activeConversation?.status === "ARCHIVED"} onReuse={() => { if (!message.trim() && !requestRef.current && !historyRecovery) setMessage(chatMessage.content); }} /> : null}{!isUser && !chatMessage.id.startsWith("assistant-") && !loadingChat ? <><AssistantArtifactOpen locale={locale} onOpen={() => { if (activeConversationId) setArtifactSource({conversationId:activeConversationId,messageId:chatMessage.id}); }} /><button type="button" onClick={() => void reactToMessage(chatMessage, 1)} className={cn("rounded-full p-2", chatMessage.feedbackValue === 1 ? "bg-cyan-500/12 text-cyan-700 dark:text-cyan-300" : "text-dtsc-muted hover:bg-dtsc-soft")}><ThumbsUp className="h-3.5 w-3.5" /></button><button type="button" onClick={() => void reactToMessage(chatMessage, -1)} className={cn("rounded-full p-2", chatMessage.feedbackValue === -1 ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : "text-dtsc-muted hover:bg-dtsc-soft")}><ThumbsDown className="h-3.5 w-3.5" /></button></> : null}<button type="button" onClick={() => void copyMessage(chatMessage)} className="rounded-full p-2 text-dtsc-muted hover:bg-dtsc-soft"><Copy className="h-3.5 w-3.5" /></button>{isUser && !chatMessage.id.startsWith("draft-") ? <button type="button" onClick={() => { setSelectedMessage(chatMessage); setMessageDialog("edit"); }} className="rounded-full p-2 text-dtsc-muted hover:bg-dtsc-soft"><Edit3 className="h-3.5 w-3.5" /></button> : null}{!chatMessage.id.startsWith("draft-") && !chatMessage.id.startsWith("assistant-") ? <button type="button" onClick={() => { setSelectedMessage(chatMessage); setMessageDialog("delete"); }} className="rounded-full p-2 text-dtsc-muted hover:bg-dtsc-soft"><Trash2 className="h-3.5 w-3.5" /></button> : null}{copiedMessageId === chatMessage.id ? <span className="text-[0.65rem] text-dtsc-muted">{en ? "Copied" : "Copié"}</span> : null}</>}>{isUser ? <p className="whitespace-pre-wrap break-words">{chatMessage.content}</p> : <AssistantResponseBody locale={locale} enabled={!chatMessage.id.startsWith("assistant-")}>{chatMessage.content || "…"}</AssistantResponseBody>}</AssistantMessage>; })}</div>{historyRecovery ? <AssistantHistoryRecovery state={historyRecovery.state} locale={locale} busy={loadingChat || recoveringHistory} onRead={() => void recoverHistory()} /> : null}{composer}</main> : <main data-assistant-message-pane className="min-h-0 min-w-0 max-w-full overflow-hidden bg-dtsc-page" data-no-group-swipe><div data-enterprise-ai-tab-scroll className="h-full min-h-0 min-w-0 overflow-y-auto touch-pan-y overscroll-contain px-3 py-3 sm:px-5 lg:px-8">

    {activeTab === "sources" ? <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"><div className="min-w-0"><div className="flex items-center justify-between"><h2 className="font-black text-dtsc-ink">{en ? "Enterprise knowledge" : "Connaissances entreprise"}</h2><span className="text-xs font-bold text-dtsc-muted">{readySourceCount} READY</span></div><div className="mt-3 divide-y divide-dtsc-border border-y border-dtsc-border">{sources.map((source) => <article key={source.id} className="flex min-w-0 items-start gap-3 py-3"><span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-dtsc-page text-cyan-700 dark:text-cyan-300"><FileText className="h-4 w-4" /></span><div className="min-w-0 flex-1"><strong className="block truncate text-sm text-dtsc-ink">{source.title}</strong><span className="block truncate text-xs text-dtsc-muted">{source.confidentiality} · {source.language.toUpperCase()} · v{source.versionNumber} · {source.status} · {source.chunkCount} chunks · {source.fileName || (en ? "Internal source" : "Source interne")}</span>{source.errorMessage ? <p className="mt-1 text-xs font-bold text-red-700 dark:text-red-300">{source.errorMessage}</p> : null}</div>{permissions.canManageSources && !source.archivedAt ? <ActionMenu label="Source" items={[{ key: "archive", label: en ? "Archive" : "Archiver", icon: Archive, destructive: true, onSelect: () => setSourceToArchive(source) }]} /> : null}</article>)}{!sources.length ? <p className="py-8 text-center text-sm text-dtsc-muted">{en ? "No indexed source." : "Aucune source indexée."}</p> : null}</div></div><form onSubmit={uploadSource} className="h-fit rounded-2xl border border-dtsc-border bg-dtsc-surface p-4"><h3 className="flex items-center gap-2 font-black text-dtsc-ink"><Upload className="h-4 w-4" />{en ? "Add source" : "Ajouter une source"}</h3>{permissions.canUploadSources ? <div className="mt-3 grid gap-3"><Input name="title" placeholder={en ? "Readable title" : "Titre lisible"} /><Input name="moduleCode" placeholder={en ? "Optional module" : "Module cible optionnel"} /><select name="confidentiality" className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold"><option value="INTERNAL">INTERNAL</option><option value="PUBLIC">PUBLIC</option><option value="CONFIDENTIAL">CONFIDENTIAL</option><option value="MANAGERS_ONLY">MANAGERS_ONLY</option></select><select name="language" defaultValue={en ? "en" : "fr"} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold"><option value="fr">Français</option><option value="en">English</option></select><input ref={fileInputRef} name="file" type="file" className="block w-full text-sm" /><Button type="submit"><Upload className="h-4 w-4" />{en ? "Index" : "Indexer"}</Button></div> : <p className="mt-3 text-sm text-dtsc-muted">{en ? "Source upload is not allowed for your role." : "L’ajout de sources n’est pas autorisé pour votre rôle."}</p>}</form></section> : null}

    {activeTab === "history" ? <section><div className="flex items-center justify-between"><h2 className="font-black text-dtsc-ink">{en ? "Conversation history" : "Historique des conversations"}</h2><Button type="button" size="sm" onClick={() => void createConversation()}><Plus className="h-4 w-4" />{en ? "New" : "Nouvelle"}</Button></div>{retention?.active ? <RetentionNotice days={savedSettings.retentionDays} locale={locale} /> : null}<div className="mt-3 divide-y divide-dtsc-border border-y border-dtsc-border">{conversations.map((conversation) => <button key={conversation.id} type="button" onClick={() => { setActiveConversationId(conversation.id); setActiveTab("chat"); }} className="flex w-full items-center gap-3 py-3 text-left"><span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-dtsc-page text-cyan-700 dark:text-cyan-300"><Bot className="h-4 w-4" /></span><span className="min-w-0 flex-1"><strong className="block truncate text-sm text-dtsc-ink">{conversation.title}</strong><span className="text-xs text-dtsc-muted">{conversation.status} · {conversation._count?.messages || conversation.messages.length} · {formatUserDateTime(conversation.updatedAt)}</span></span>{conversation.preference?.pinnedAt ? <Pin className="h-4 w-4 text-cyan-600" /> : null}</button>)}</div></section> : null}

    {activeTab === "usage" ? <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><UsageCard icon={Bot} label={en ? "Monthly messages" : "Messages mensuels"} value={usage?.organization.messageCount || 0} limit={usage?.limits.monthlyMessages || 0} /><UsageCard icon={FileText} label={en ? "AI sources" : "Sources IA"} value={usage?.organization.knowledgeSources || 0} limit={usage?.limits.knowledgeSources || 0} /><UsageCard icon={Database} label={en ? "AI storage MB" : "Stockage IA MB"} value={usage?.organization.storageMb || 0} limit={usage?.limits.storageMb || 0} /><UsageCard icon={BarChart3} label={en ? "Estimated tokens" : "Tokens estimés"} value={usage?.organization.totalTokens || 0} /></section> : null}

    {activeTab === "settings" ? <section data-enterprise-ai-settings className="mx-auto grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(160px,200px)_minmax(0,1fr)]">
      <nav aria-label={t("settings")} className={cn("min-w-0 flex-col gap-1 self-start lg:flex lg:flex-row lg:flex-wrap xl:flex-col", settingsDetailOpen ? "hidden" : "flex")}>
        {categories.map(({ key, label, icon: Icon }) => <button key={key} type="button" aria-current={section === key ? "page" : undefined} onClick={() => { setSettingsSection(key); setSettingsDetailOpen(true); }} className={cn("flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-dtsc-focus", section === key ? "bg-cyan-500/10 font-semibold text-dtsc-ink" : "text-dtsc-muted hover:bg-dtsc-surface")}><Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="break-words">{label}</span></button>)}
      </nav>
      <div className={cn("min-w-0 max-w-full lg:block", settingsDetailOpen ? "block" : "hidden")}>
        <Button type="button" variant="ghost" className="mb-3 min-h-11 lg:hidden" onClick={() => setSettingsDetailOpen(false)}>{t("backSettings")}</Button>
        {section === "radar" ? <EnterpriseAiRadar key={organizationId} organizationId={organizationId} locale={locale} /> : <div className="min-w-0 max-w-full space-y-4">
          <div><h2 className="text-lg font-semibold text-dtsc-ink">{categories.find(item => item.key === section)?.label}</h2><p className="mt-1 text-sm text-dtsc-muted">{t("policyHelp")}</p></div>
          {!settingsReady ? <div role="status" className="space-y-2 text-sm text-dtsc-muted">{loadingData ? t("loading") : t("loadError")}{!loadingData ? <Button type="button" variant="outline" onClick={() => void refreshAll()}>{t("refresh")}</Button> : null}</div> : <>
          {!permissions.canManageSettings ? <p role="status" className="rounded-lg border border-dtsc-border bg-dtsc-surface p-3 text-sm text-dtsc-muted">{t("readOnly")}</p> : null}
          <form id="enterprise-ai-policy-form" onSubmit={saveOrganizationSettings} className="min-w-0 max-w-full space-y-3 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 sm:p-4">
            {section === "general" ? <Toggle label={t("enabled")} description={t("enabledHelp")} value={settings.enabled} disabled={readOnly} onChange={value => setSettings(current => ({ ...current, enabled: value }))} /> : null}
            {section === "tools" ? <>
              <Toggle label={t("upload")} description={t("uploadHelp")} value={settings.allowKnowledgeUpload} disabled={readOnly} onChange={value => setSettings(current => ({ ...current, allowKnowledgeUpload: value }))} />
              <Toggle label={t("readTools")} description={t("readToolsHelp")} value={settings.allowReadTools} disabled={readOnly} onChange={value => setSettings(current => ({ ...current, allowReadTools: value }))} />
              <Toggle label={t("drafts")} description={t("draftsHelp")} value={settings.allowActionDrafts} disabled={readOnly} onChange={value => setSettings(current => ({ ...current, allowActionDrafts: value }))} />
            </> : null}
            {section === "privacy" ? <RetentionField days={settings.retentionDays} savedDays={savedSettings.retentionDays} state={retention} readOnly={readOnly} locale={locale} onChange={retentionDays => setSettings(current => ({ ...current, retentionDays }))} /> : null}
          </form>
          {permissions.canManageSettings ? <div data-responsive-actions className="flex min-w-0 flex-wrap items-center justify-between gap-2 pb-3"><p role="status" className="text-xs text-dtsc-muted">{dirty ? t("unsaved") : t("unchanged")}</p><div className="flex min-w-0 flex-wrap gap-2"><Button type="button" variant="outline" disabled={!dirty || savingPolicy} onClick={() => setSettings(savedSettings)}>{t("cancel")}</Button><Button type="submit" form="enterprise-ai-policy-form" disabled={!dirty || savingPolicy}>{savingPolicy ? t("saving") : t("save")}</Button></div></div> : null}
          </>}
        </div>}
      </div>
    </section> : null}
    </div></main>}
    </section>
    <AssistantConversationSettingsDialog open={settingsDialogOpen} onClose={() => setSettingsDialogOpen(false)} title={en ? "Conversation settings" : "Configurer la conversation"} preference={settingsDraft} onChange={setSettingsDraft} onSave={() => void saveConversationSettings()} models={models} locale={locale} sourceOptions={[{ key: "useKnowledge", label: en ? "Indexed enterprise sources" : "Sources entreprise indexées", description: en ? "Uses authorized RAG sources for this organization." : "Utilise les sources RAG autorisées de cette organisation." }, { key: "useTools", label: en ? "Read-only business tools" : "Outils métier en lecture", description: en ? "Queries permitted business modules without executing sensitive workflows." : "Interroge les modules métier permis sans exécuter de workflow sensible.", disabled: !permissions.canUseReadTools }]} />
    <RetentionConfirmation change={retentionChange} active={Boolean(retention?.active)} saving={savingPolicy} locale={locale} onCancel={() => setRetentionChange(null)} onConfirm={() => void savePolicy()} />
    <Dialog open={infoOpen} title={en ? "Conversation info" : "Infos sur la conversation IA"} onClose={() => setInfoOpen(false)}>{activeConversation ? <div className="grid gap-2"><InfoLine label={en ? "Title" : "Titre"} value={activeConversation.title} /><InfoLine label={en ? "Project" : "Projet"} value={activeConversation.projectName || (en ? "None" : "Aucun")} /><InfoLine label={t("status")} value={t(activeConversation.status === "ARCHIVED" ? "statusArchived" : "statusActive")} /><InfoLine label={en ? "Messages" : "Messages"} value={String(activeConversation._count?.messages || messages.length)} /><InfoLine label={en ? "Last activity" : "Dernière activité"} value={formatUserDateTime(activeConversation.updatedAt)} />{retention?.active && activeConversation.lastMessageAt ? <InfoLine label={t("retentionDate")} value={conversationErasureDate(activeConversation.lastMessageAt, savedSettings.retentionDays, locale)} /> : null}</div> : null}</Dialog>
    <Dialog open={conversationDialog === "rename"} title={en ? "Rename and organize" : "Renommer et classer"} onClose={() => setConversationDialog(null)}>{activeConversation ? <form onSubmit={saveConversation} className="grid gap-3"><Input name="title" defaultValue={activeConversation.title} required /><select name="projectId" defaultValue={activeConversation.projectId || ""} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold"><option value="">{en ? "No project" : "Sans projet"}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select><Button type="submit">{en ? "Save" : "Enregistrer"}</Button></form> : null}</Dialog>
    <Dialog open={conversationDialog === "delete"} title={en ? "Delete conversation" : "Supprimer la conversation"} onClose={() => setConversationDialog(null)} footer={<><Button variant="outline" onClick={() => setConversationDialog(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void deleteConversation()}>{en ? "Delete" : "Supprimer"}</Button></>}><p className="text-sm text-dtsc-muted">{deletionCopy("conversation", Boolean(retention?.active), locale)}</p></Dialog>
    <Dialog open={shareToGroupOpen} title={en ? "Share to collaborators" : "Partager dans Mes collaborateurs"} onClose={() => setShareToGroupOpen(false)}>{activeConversation ? <form onSubmit={shareConversation} className="grid gap-3"><select name="groupId" required className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold"><option value="">{en ? "Choose a group" : "Choisir un groupe"}</option>{collaborationGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select><Input name="content" defaultValue={en ? `Enterprise AI conversation: ${activeConversation.title}` : `Conversation IA Entreprise : ${activeConversation.title}`} /><Button type="submit">{en ? "Share" : "Partager"}</Button></form> : null}</Dialog>
    <Dialog open={projectDialog === "create" || projectDialog === "rename"} title={projectDialog === "rename" ? (en ? "Rename project" : "Renommer le projet IA") : (en ? "New AI project" : "Créer un projet IA")} onClose={() => { setProjectDialog(null); setSelectedProject(null); }}><form onSubmit={saveProject} className="grid gap-3"><Input name="name" defaultValue={selectedProject?.name || ""} required /><Button type="submit">{en ? "Save" : "Enregistrer"}</Button></form></Dialog>
    <Dialog open={projectDialog === "delete"} title={en ? "Delete project" : "Supprimer le projet IA"} onClose={() => { setProjectDialog(null); setSelectedProject(null); }} footer={<><Button variant="outline" onClick={() => setProjectDialog(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void deleteProject()}>{en ? "Delete" : "Supprimer"}</Button></>}><p className="text-sm text-dtsc-muted">{en ? "Conversations are preserved as unfiled." : "Les conversations sont conservées sans projet."}</p></Dialog>
    <Dialog open={messageDialog === "edit"} title={en ? "Edit message" : "Modifier le message"} onClose={() => setMessageDialog(null)}>{selectedMessage ? <form onSubmit={saveMessageEdit} className="grid gap-3"><textarea name="content" defaultValue={selectedMessage.content} rows={6} className="rounded-2xl border border-dtsc-border bg-dtsc-page p-3 text-sm" /><Button type="submit">{en ? "Save" : "Enregistrer"}</Button></form> : null}</Dialog>
    <Dialog open={messageDialog === "delete"} title={en ? "Delete message" : "Supprimer le message"} onClose={() => setMessageDialog(null)} footer={<><Button variant="outline" onClick={() => setMessageDialog(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void deleteMessage()}>{en ? "Delete" : "Supprimer"}</Button></>}><p className="text-sm text-dtsc-muted">{deletionCopy("message", Boolean(retention?.active), locale)}</p></Dialog>
    <Dialog open={Boolean(sourceToArchive)} title={en ? "Archive source" : "Archiver la source"} onClose={() => setSourceToArchive(null)} footer={<><Button variant="outline" onClick={() => setSourceToArchive(null)}>{en ? "Cancel" : "Annuler"}</Button><Button variant="destructive" onClick={() => void archiveSource()}>{en ? "Archive" : "Archiver"}</Button></>}><p className="text-sm text-dtsc-muted">{sourceToArchive?.title}</p></Dialog>
    {memoryOpen && activeTab === "chat" ? <AssistantMemoryDialog key={organizationId} scope="enterprise" locale={locale} onClose={() => setMemoryOpen(false)} canInsert={!message.trim() && !loadingChat && permissions.canChat && activeConversation?.status !== "ARCHIVED" && !historyRecovery && !recoveringHistory} onInsert={value => { if (!message.trim() && !requestRef.current && !historyRecovery && permissions.canChat && activeConversation?.status !== "ARCHIVED" && !recoveringHistory) { setMessage(value); setMemoryOpen(false); } }} /> : null}
    {artifactSource && artifactSource.conversationId === activeConversationId ? <AssistantArtifactStudio key={artifactSource.messageId} scope="enterprise" messageId={artifactSource.messageId} locale={locale} onClose={() => setArtifactSource(null)} /> : null}
  </div>;
}

function withDefaultPreference(conversation: ConversationItem): ConversationItem { return { ...conversation, preference: { ...EMPTY_PREFERENCE, ...(conversation.preference || {}) } }; }
function asCitations(value: unknown): Citation[] { return Array.isArray(value) ? value.filter((item): item is Citation => Boolean(item && typeof item === "object")) : []; }
function InfoLine({ label, value }: { label: string; value: string }) { return <div className="flex justify-between gap-4 border-b border-dtsc-border py-2 text-sm"><span className="font-semibold text-dtsc-muted">{label}</span><strong className="max-w-[65%] text-right text-dtsc-ink">{value}</strong></div>; }
function UsageCard({ icon: Icon, label, value, limit }: { icon: typeof Bot; label: string; value: number; limit?: number }) { const percent = limit ? Math.min(100, Math.round((value / Math.max(1, limit)) * 100)) : null; return <article className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4"><Icon className="h-5 w-5 text-cyan-600" /><p className="mt-3 text-xs font-black uppercase tracking-[0.1em] text-dtsc-muted">{label}</p><p className="mt-1 text-2xl font-black text-dtsc-ink">{value}{limit ? <span className="text-sm text-dtsc-muted">/{limit}</span> : null}</p>{percent !== null ? <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-dtsc-page"><div className="h-full rounded-full bg-cyan-500" style={{ width: `${percent}%` }} /></div> : null}</article>; }
function Toggle({ label, description, value, disabled, onChange }: { label: string; description: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={value} aria-label={label} disabled={disabled} onClick={() => onChange(!value)}
    className="flex min-h-12 w-full min-w-0 items-center justify-between gap-3 border-b border-dtsc-border py-3 text-left last:border-0 focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:cursor-not-allowed">
    <span className="min-w-0 flex-1 break-words"><span className="block text-sm font-medium text-dtsc-ink">{label}</span><span className="mt-1 block text-xs text-dtsc-muted">{description}</span></span>
    <span aria-hidden="true" className={cn("relative h-6 w-11 shrink-0 rounded-full border border-dtsc-border transition", value ? "bg-cyan-600" : "bg-dtsc-soft", disabled && "opacity-60")}><span className={cn("absolute top-[3px] h-4 w-4 rounded-full bg-white shadow-sm transition", value ? "left-[23px]" : "left-[3px]")} /></span>
  </button>;
}
