"use client";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { SessionUser } from "../lib/auth";

type Finding = { summary?: string; data?: Record<string, unknown> };
type FarmerMemory = { user_id: string; field_id: string; crop: string; created_at: string; updated_at: string };
type Turn = {
  message: string;
  answer: string;
  thread_id: string;
  tools_called?: string[];
  requirements?: Record<string, string> | null;
  findings?: Record<string, Finding>;
};
type ChatItem = { question: string; answer?: string; turn?: Turn; pending?: boolean; error?: string };
type Conversation = { id: string; title: string; updatedAt: string };

const suggestions = [
  "Is my Minneriya paddy field stressed?",
  "Should I spray fungicide on my Minneriya field this week?",
  "What is the urea rate for Bg 352?",
  "Is field SL-PADDY-SAT-FAIL stressed?",
  "Has it rained much on field SL-PADDY-WEATHER-FAIL?",
  "Should I apply urea on field SL-PADDY-SLOW this week?",
];

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (name === "plus") return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
  if (name === "send") return <svg {...common}><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>;
  if (name === "leaf") return <svg {...common}><path d="M20 4c-8 0-14 3-14 10a6 6 0 0 0 6 6c7 0 10-6 8-16Z"/><path d="M4 21c3-5 7-8 13-11"/></svg>;
  if (name === "chevron") return <svg {...common}><path d="m9 18 6-6-6-6"/></svg>;
  if (name === "menu") return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16"/></svg>;
  if (name === "copy") return <svg {...common}><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>;
  if (name === "check") return <svg {...common}><path d="m5 12 4 4L19 6"/></svg>;
  if (name === "sun") return <svg {...common}><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>;
  return null;
}

function formatFindingName(name: string) {
  return ({ farm_context: "Farm context", weather: "Weather", knowledge: "Knowledge" } as Record<string, string>)[name] || name.replaceAll("_", " ");
}

function Metric({ name, value }: { name: string; value: unknown }) {
  if (["field_id", "citations", "found"].includes(name) || value === null || typeof value === "object") return null;
  const label = name.replaceAll("_", " ").replace(/\bndvi\b/gi, "NDVI");
  const display = typeof value === "boolean" ? (value ? "Yes" : "No") : `${value}${name.endsWith("_mm") ? " mm" : name.endsWith("_percentage") ? "%" : ""}`;
  return <span className="rounded-md bg-neutral-100 px-2 py-1 text-xs text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">{label}: <b className="font-medium">{display}</b></span>;
}

function Evidence({ turn }: { turn: Turn }) {
  const [open, setOpen] = useState(false);
  const tools = turn.tools_called || [];
  const findings = turn.findings || {};
  if (!tools.length && !Object.keys(findings).length) return null;
  const agents = tools.filter((tool) => tool.startsWith("ask_")).length;
  return <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border)] text-sm">
    <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[var(--subdued)] hover:bg-[var(--soft)]">
      <span className={`transition-transform ${open ? "rotate-90" : ""}`}><Icon name="chevron" size={15}/></span>
      <span>{agents ? `Worked with ${agents} agent${agents === 1 ? "" : "s"}` : "Checked your fields"}</span>
      <span className="ml-auto text-xs">{turn.requirements?.field_id || "Evidence"}</span>
    </button>
    {open && <div className="space-y-3 border-t border-[var(--border)] p-3">
      {tools.map((tool, index) => <div key={`${tool}-${index}`} className="flex gap-2">
        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-400"/>
        <div><div className="font-medium">{tool === "save_requirements" ? "Saved what you need to memory" : tool === "list_fields" ? "Looked up your fields" : formatFindingName(tool.replace(/^ask_/, "").replace(/_agent$/, ""))}</div>
          {findings[tool.replace(/^ask_/, "").replace(/_agent$/, "")] && <>
            <p className="mt-1 text-[var(--subdued)]">{findings[tool.replace(/^ask_/, "").replace(/_agent$/, "")]?.summary}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{Object.entries(findings[tool.replace(/^ask_/, "").replace(/_agent$/, "")]?.data || {}).map(([key, value]) => <Metric key={key} name={key} value={value}/>)}</div>
          </>}
        </div>
      </div>)}
      {Object.entries(findings).filter(([key]) => !tools.some((tool) => tool.includes(key))).map(([key, finding]) => <div key={key}><b>{formatFindingName(key)}</b><p className="text-[var(--subdued)]">{finding.summary}</p></div>)}
    </div>}
  </div>;
}

function AssistantMark() {
  return <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 dark:bg-neutral-800"><Image src="/agrivibe.svg" alt="" width={32} height={32}/></div>;
}

function LoginScreen({ onAuthenticated }: { onAuthenticated: (user: SessionUser) => void }) {
  const [users, setUsers] = useState<Array<Pick<SessionUser, "id" | "name">>>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/options", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Impossible de charger les utilisateurs.");
        if (!Array.isArray(payload.users)) throw new Error("La liste des utilisateurs est invalide.");
        if (active) {
          setUsers(payload.users as Array<Pick<SessionUser, "id" | "name">>);
          setSelectedUserId(payload.users[0]?.id || "");
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Impossible de charger les utilisateurs.");
      })
      .finally(() => { if (active) setLoadingUsers(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !selectedUserId) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: selectedUserId, password }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "La connexion a échoué.");
      setPassword("");
      onAuthenticated(payload.user as SessionUser);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "La connexion a échoué.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="flex min-h-dvh items-center justify-center bg-[var(--background)] px-5 py-10 text-[var(--foreground)]">
    <section className="w-full max-w-[400px] rounded-2xl border border-[var(--border)] bg-[var(--background)] p-7 shadow-sm">
      <div className="mb-7 flex items-center gap-3"><AssistantMark/><div><h1 className="text-lg font-semibold">AgriVibe</h1><p className="text-sm text-[var(--subdued)]">Connectez-vous à votre espace agricole</p></div></div>
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={loadingUsers || busy || !users.length}>
          <legend className="mb-2 text-sm font-medium">Choisissez votre utilisateur</legend>
          <div className="grid gap-2">
            {users.map((user) => {
              const selected = selectedUserId === user.id;
              return <button
                key={user.id}
                type="button"
                aria-pressed={selected}
                onClick={() => { setSelectedUserId(user.id); setError(""); }}
                className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 text-left text-sm transition-colors ${selected ? "border-[var(--primary)] bg-[var(--soft)]" : "border-[var(--border)] hover:bg-[var(--soft)]"}`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-xs font-semibold dark:bg-neutral-800">
                  {user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </span>
                <span className="font-medium">{user.name}</span>
                {selected && <span className="ml-auto text-xs text-[var(--subdued)]">Sélectionné</span>}
              </button>;
            })}
            {loadingUsers && <p className="text-sm text-[var(--subdued)]">Chargement des utilisateurs…</p>}
            {!loadingUsers && !users.length && <p className="text-sm text-[var(--subdued)]">Aucun utilisateur n’est configuré.</p>}
          </div>
        </fieldset>
        <label className="block space-y-1.5 text-sm font-medium">Mot de passe
          <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="h-10 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 font-normal outline-none focus:ring-2 focus:ring-neutral-400" />
        </label>
        {error && <p role="alert" className="rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">{error}</p>}
        <button disabled={busy || loadingUsers || !selectedUserId} className="flex h-10 w-full items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--primary-foreground)] transition-opacity disabled:opacity-50">{busy ? "Connexion…" : "Se connecter"}</button>
      </form>
    </section>
  </main>;
}

export default function Home() {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [threadId, setThreadId] = useState<string | undefined>();
  const [copied, setCopied] = useState<number | null>(null);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [authUser, setAuthUser] = useState<SessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [farmerMemory, setFarmerMemory] = useState<FarmerMemory | null>(null);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryFieldId, setMemoryFieldId] = useState("");
  const [memoryCrop, setMemoryCrop] = useState("");
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationMenu, setConversationMenu] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const farmerName = authUser?.name || "";
  const firstName = farmerName.trim().split(/\s+/)[0] || "";

  const loadMemory = useCallback(async () => {
    try {
      const response = await fetch("/api/memory", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load farm memory.");
      setFarmerMemory(payload.memory as FarmerMemory | null);
      setMemoryError("");
    } catch (error) {
      setMemoryError(error instanceof Error ? error.message : "Could not load farm memory.");
    }
  }, []);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [items]);
  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error("La configuration de connexion est indisponible.");
        setAuthUser(payload.user as SessionUser | null);
      })
      .catch((error: unknown) => setAuthError(error instanceof Error ? error.message : "La configuration de connexion est indisponible."))
      .finally(() => setAuthReady(true));
  }, []);
  useEffect(() => { if (authUser) void loadMemory(); }, [authUser, loadMemory]);
  const loadConversations = useCallback(async () => {
    const response = await fetch("/api/conversations", { cache: "no-store" });
    if (response.ok) { const payload = await response.json(); setConversations(payload.conversations || []); }
  }, []);
  useEffect(() => { if (authUser) void loadConversations(); }, [authUser, loadConversations]);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("thread");
    if (id) void openChat(id);
  }, []);

  function newChat() {
    setItems([]); setThreadId(undefined); setDraft("");
    window.history.pushState({}, "", window.location.pathname);
    setMobileSidebar(false);
    inputRef.current?.focus();
  }

  async function openChat(id: string) {
    const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) return;
    const conversation = payload.conversation;
    setThreadId(id);
    setItems(conversation.messages.filter((m: { role: string }) => m.role === "user").map((m: { content: string }, i: number) => {
      const answer = conversation.messages.filter((x: { role: string }) => x.role === "assistant")[i];
      const data = answer?.turnData || {};
      return { question: m.content, answer: answer?.content || "", turn: answer ? { message: m.content, answer: answer.content, thread_id: id, ...data } : undefined };
    }));
    window.history.pushState({}, "", `?thread=${encodeURIComponent(id)}`);
    setMobileSidebar(false);
  }

  async function renameChat(conversation: Conversation) {
    const title = window.prompt("Nouveau titre de la discussion", conversation.title)?.trim();
    if (!title || title === conversation.title) { setConversationMenu(null); return; }
    const response = await fetch(`/api/conversations/${encodeURIComponent(conversation.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
    if (response.ok) {
      setConversations((all) => all.map((item) => item.id === conversation.id ? { ...item, title } : item));
      await loadConversations();
    }
    setConversationMenu(null);
  }

  async function deleteChat(conversation: Conversation) {
    if (!window.confirm(`Supprimer « ${conversation.title} » ?`)) return;
    const response = await fetch(`/api/conversations/${encodeURIComponent(conversation.id)}`, { method: "DELETE" });
    if (response.ok) {
      setConversations((all) => all.filter((item) => item.id !== conversation.id));
      if (threadId === conversation.id) newChat();
    }
    setConversationMenu(null);
  }

  function completeLogin(user: SessionUser) {
    setAuthUser(user);
    setAuthError("");
    setItems([]);
    setThreadId(undefined);
    setFarmerMemory(null);
    window.history.pushState({}, "", window.location.pathname);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setAuthUser(null);
    setItems([]);
    setThreadId(undefined);
    setDraft("");
    setFarmerMemory(null);
    window.history.pushState({}, "", window.location.pathname);
  }

  function openMemoryManager() {
    setMemoryFieldId(farmerMemory?.field_id || "");
    setMemoryCrop(farmerMemory?.crop || "");
    setMemoryError("");
    setMemoryOpen(true);
  }

  async function saveMemory(event: FormEvent) {
    event.preventDefault();
    if (memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError("");
    try {
      const response = await fetch("/api/memory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field_id: memoryFieldId, crop: memoryCrop }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not save farm memory.");
      setFarmerMemory(payload.memory as FarmerMemory);
      setMemoryOpen(false);
    } catch (error) {
      setMemoryError(error instanceof Error ? error.message : "Could not save farm memory.");
    } finally {
      setMemoryBusy(false);
    }
  }

  async function forgetMemory() {
    if (memoryBusy) return;
    setMemoryBusy(true);
    setMemoryError("");
    try {
      const response = await fetch("/api/memory", { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not delete farm memory.");
      setFarmerMemory(null);
      setMemoryFieldId("");
      setMemoryCrop("");
      setMemoryOpen(false);
    } catch (error) {
      setMemoryError(error instanceof Error ? error.message : "Could not delete farm memory.");
    } finally {
      setMemoryBusy(false);
    }
  }

  async function send(text = draft) {
    const question = text.trim();
    if (!question || busy) return;
    setDraft(""); setBusy(true);
    setItems((current) => [...current, { question, pending: true }]);
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: question, thread_id: threadId }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || payload.detail || "The request could not be completed.");
      const turn = payload as Turn;
      setThreadId(turn.thread_id);
      if (turn.requirements?.field_id && turn.requirements?.crop) void loadMemory();
      const url = new URL(window.location.href);
      url.searchParams.set("thread", turn.thread_id);
      window.history.pushState({}, "", url);
      setItems((current) => current.map((item, index) => index === current.length - 1 ? { question, answer: turn.answer, turn } : item));
      void loadConversations();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong.";
      setItems((current) => current.map((item, index) => index === current.length - 1 ? { question, error: message } : item));
    } finally { setBusy(false); inputRef.current?.focus(); }
  }

  function onSubmit(event: FormEvent) { event.preventDefault(); void send(); }
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); }
  }

  async function copyAnswer(answer: string, index: number) {
    await navigator.clipboard.writeText(answer);
    setCopied(index); window.setTimeout(() => setCopied(null), 1400);
  }

  if (!authReady) return <main className="flex min-h-dvh items-center justify-center text-sm text-[var(--subdued)]">Chargement…</main>;
  if (authError) return <main className="flex min-h-dvh items-center justify-center px-5 text-center text-sm text-red-700">{authError}</main>;
  if (!authUser) return <LoginScreen onAuthenticated={completeLogin}/>;

  return <main className="app-shell flex h-dvh overflow-hidden">
    {memoryOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setMemoryOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="memory-title" className="w-full max-w-[420px] rounded-2xl border border-[var(--border)] bg-[var(--background)] p-6 text-[var(--foreground)] shadow-xl">
        <div className="mb-5"><h2 id="memory-title" className="text-base font-semibold">Your saved farm</h2><p className="mt-1 text-sm text-[var(--subdued)]">AgriVibe uses this field when you do not name one. You can change or forget it at any time.</p></div>
        <form onSubmit={saveMemory} className="space-y-4">
          <label className="block space-y-1.5 text-sm font-medium">Field ID
            <input required maxLength={100} value={memoryFieldId} onChange={(event) => setMemoryFieldId(event.target.value)} placeholder="SL-PADDY-MINNERIYA" className="h-10 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 font-normal outline-none focus:ring-2 focus:ring-neutral-400" />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">Crop
            <input required maxLength={100} value={memoryCrop} onChange={(event) => setMemoryCrop(event.target.value)} placeholder="paddy" className="h-10 w-full rounded-lg border border-[var(--border)] bg-transparent px-3 font-normal outline-none focus:ring-2 focus:ring-neutral-400" />
          </label>
          {memoryError && <p role="alert" className="rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">{memoryError}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button type="button" disabled={!farmerMemory || memoryBusy} onClick={() => void forgetMemory()} className="rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40 dark:text-red-300 dark:hover:bg-red-950/30">Forget saved field</button>
            <div className="ml-auto flex gap-2"><button type="button" onClick={() => setMemoryOpen(false)} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm">Cancel</button><button disabled={memoryBusy} className="rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-medium text-[var(--primary-foreground)] disabled:opacity-50">{memoryBusy ? "Saving…" : "Save field"}</button></div>
          </div>
        </form>
      </section>
    </div>}
    {mobileSidebar && <button aria-label="Close menu" className="fixed inset-0 z-20 bg-black/30 sm:hidden" onClick={() => setMobileSidebar(false)}/>}
    <aside className={`sidebar fixed inset-y-0 left-0 z-30 flex w-[280px] -translate-x-full flex-col border-r px-4 py-4 transition-transform sm:relative sm:translate-x-0 ${mobileSidebar ? "translate-x-0" : ""}`}>
      <div className="sidebar-brand mb-5 flex h-9 items-center gap-2.5 px-1">
        <AssistantMark/><span className="sidebar-label text-[15px] font-semibold tracking-tight">AgriVibe</span>
      </div>
      <button onClick={newChat} className="sidebar-new flex h-9 items-center gap-2 rounded-md bg-[var(--primary)] px-3 text-sm font-medium text-[var(--primary-foreground)] transition-opacity hover:opacity-85">
        <Icon name="plus" size={16}/><span className="sidebar-new-label">New chat</span>
      </button>
      <div className="sidebar-copy mt-7 px-2 text-xs font-medium text-[var(--subdued)]">Conversations</div>
      <div className="mt-2 flex-1 space-y-1 overflow-y-auto">{conversations.map((conversation) => <div key={conversation.id} className={`group relative flex rounded-md hover:bg-[var(--soft)] ${threadId === conversation.id ? "bg-[var(--soft)]" : ""}`}><button onClick={() => void openChat(conversation.id)} className="min-w-0 flex-1 truncate px-2 py-2 text-left text-sm">{conversation.title}</button><button aria-label="Options de la discussion" onClick={() => setConversationMenu(conversationMenu === conversation.id ? null : conversation.id)} className="px-2 text-[var(--subdued)]">•••</button>{conversationMenu === conversation.id && <div className="absolute right-1 top-9 z-50 w-40 rounded-lg border border-[var(--border)] bg-[var(--background)] p-1 shadow-lg"><button onClick={() => void renameChat(conversation)} className="w-full rounded px-3 py-2 text-left text-sm hover:bg-[var(--soft)]">Modifier le titre</button><button onClick={() => void deleteChat(conversation)} className="w-full rounded px-3 py-2 text-left text-sm text-red-600 hover:bg-[var(--soft)]">Supprimer</button></div>}</div>)}</div>
      <button onClick={openMemoryManager} className="mt-3 rounded-lg border border-[var(--border)] px-3 py-3 text-left hover:bg-[var(--soft)]">
        <div className="text-xs font-medium">Farm memory</div>
        <div className="mt-1 truncate text-xs text-[var(--subdued)]">{farmerMemory ? `${farmerMemory.field_id} · ${farmerMemory.crop}` : memoryError ? "Could not load saved field" : "No saved field yet"}</div>
      </button>
      <div className="sidebar-bottom mt-auto border-t border-[var(--border)] pt-3">
        <div className="flex items-center gap-3 rounded-md px-2 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-xs font-semibold text-neutral-700 dark:bg-neutral-700 dark:text-neutral-100">{firstName.slice(0, 1).toUpperCase()}</div>
          <div className="farmer-details min-w-0"><div className="truncate text-sm font-medium">{farmerName}</div><div className="truncate text-xs text-[var(--subdued)]">{authUser.email}</div></div>
          <button className="ml-auto text-[var(--subdued)]" aria-label="Appearance follows system"><Icon name="sun" size={16}/></button>
        </div>
        <button onClick={() => void logout()} className="w-full rounded-md px-2 py-2 text-left text-xs text-[var(--subdued)] hover:bg-[var(--soft)]">Se déconnecter</button>
      </div>
    </aside>

    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-[57px] shrink-0 items-center border-b border-[var(--border)] px-4 sm:px-6">
        <button onClick={() => setMobileSidebar(true)} className="mr-3 rounded-md p-1.5 text-[var(--subdued)] hover:bg-[var(--soft)] sm:hidden" aria-label="Open menu"><Icon name="menu" size={19}/></button>
        <div className="min-w-0"><div className="truncate text-sm font-semibold">{items.length ? "AgriVibe" : "New conversation"}</div><div className="text-xs text-[var(--subdued)]">{items.length && threadId ? `Conversation · ${threadId.slice(0, 8)}` : "Farm advisor"}</div></div>
      </header>

      <div ref={scrollRef} className="chat-scroll flex-1 overflow-y-auto">
        {items.length === 0 ? <div className="chat-content mx-auto flex min-h-full w-full max-w-[800px] flex-col justify-center px-6 pb-16 pt-12">
          <div className="mb-8 flex items-center gap-3"><AssistantMark/><div><h1 className="text-lg font-semibold tracking-tight">Hello, {firstName}</h1><p className="mt-1 text-sm text-[var(--subdued)]">Ask about your paddy field. The agents check satellite data, the weather and crop guides before they answer.</p></div></div>
          <div className="grid gap-2 sm:grid-cols-2">
            {suggestions.map((suggestion) => <button key={suggestion} onClick={() => void send(suggestion)} disabled={busy} className="suggestion group flex min-h-[66px] items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-4 py-3 text-left text-sm transition-colors disabled:opacity-50"><span>{suggestion}</span><span className="text-[var(--subdued)] opacity-0 transition-opacity group-hover:opacity-100"><Icon name="chevron" size={16}/></span></button>)}
          </div>
        </div> : <div className="chat-content mx-auto w-full max-w-[800px] space-y-8 px-6 py-8">
          {items.map((item, index) => <article key={`${index}-${item.question}`} className="space-y-5">
            <div className="ml-auto w-fit max-w-[85%] rounded-[18px] bg-[var(--soft)] px-4 py-2.5 text-sm leading-6">{item.question}</div>
            {item.pending ? <div className="flex items-center gap-3 text-sm text-[var(--subdued)]"><AssistantMark/><span className="animate-pulse">The agents are checking your field…</span></div> : item.error ? <div className="flex items-start gap-3"><AssistantMark/><div className="rounded-lg border border-red-300/60 bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">{item.error}</div></div> : <div className="flex items-start gap-3"><AssistantMark/><div className="min-w-0 flex-1 pt-1"><div className="message-copy text-sm leading-7">{item.answer}</div>{item.turn && <Evidence turn={item.turn}/>}<div className="mt-2"><button onClick={() => item.answer && void copyAnswer(item.answer, index)} className="rounded-md p-1.5 text-[var(--subdued)] hover:bg-[var(--soft)]" aria-label="Copy response"><Icon name={copied === index ? "check" : "copy"} size={15}/></button></div></div></div>}
          </article>)}
        </div>}
      </div>

      <div className="chat-content mx-auto w-full max-w-[800px] shrink-0 px-4 pb-4 sm:px-6 sm:pb-6">
        <form onSubmit={onSubmit} className="composer flex items-end gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-2 shadow-sm transition-shadow">
          <textarea ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown} rows={1} maxLength={2000} placeholder="Ask about your paddy field…" aria-label="Your question" className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm leading-6 outline-none placeholder:text-[var(--subdued)]" />
          <button type="submit" disabled={!draft.trim() || busy} aria-label="Send message" className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] transition-opacity disabled:cursor-not-allowed disabled:opacity-35"><Icon name="send" size={16}/></button>
        </form>
        <p className="mt-2 text-center text-[11px] text-[var(--subdued)]">AgriVibe can make mistakes. Check important decisions with your agricultural advisor.</p>
      </div>
    </section>
  </main>;
}
