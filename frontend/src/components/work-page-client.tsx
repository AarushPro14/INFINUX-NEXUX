"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type TouchEvent } from "react";
import { Activity, Archive, ArrowDownLeft, ArrowLeft, AudioLines, Mic, BriefcaseBusiness, Check, ChevronDown, Copy, CornerUpRight, Download, FileText, Link2, LoaderCircle, MapPin, MessageCircle, Paperclip, Pencil, Plus, Send, Settings2, Smile, Sparkles, Sticker, Trash2, Upload, Users, X } from "lucide-react";
import ProfileMenu from "@/components/profile-menu";
import { NotificationBell } from "@/components/panel-navigation";

type Member = { id: string; name: string | null; image?: string | null; tag?: string | null; sessionTag?: string | null; workspaceTag?: string | null };
type Message = { id: string; authorId: string; authorName: string; authorImage?: string | null; authorTag?: string | null; body: string; kind: string; createdAt: string; editedAt?: string | null; deletedAt?: string | null; deletedByName?: string | null; forwardedFromName?: string | null; replyTo?: { id: string; authorName: string; body: string; deletedAt?: string | null } | null; recipientCount?: number; deliveredCount?: number; readCount?: number };
type WorkSession = { id: string; name: string; members: Member[]; messages: Message[] };
type Workspace = { id: string; name: string; key: string; memberTags?: { userId: string; tag: string | null }[]; sessions: WorkSession[] };
type Props = { user: { id: string; name: string; email: string; image: string | null; role: string; speechInput?: boolean }; company: string; staff: { id: string; name: string; email: string }[] };
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechRecognizer = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null };
type SpeechRecognizerConstructor = new () => SpeechRecognizer;

const icons: Record<string, typeof MessageCircle> = { TEXT: MessageCircle, FILE: FileText, LINK: Link2, LOCATION: MapPin, AUDIO: AudioLines, ACTION: Sparkles };

export default function WorkPageClient({ user, company, staff }: Props) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState("");
  const [selectedSession, setSelectedSession] = useState("");
  const [loading, setLoading] = useState(true);
  const [showWorkspaceForm, setShowWorkspaceForm] = useState(false);
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [composer, setComposer] = useState("");
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [workspaceName, setWorkspaceName] = useState("");
  const [workspaceKey, setWorkspaceKey] = useState("");
  const [workspacePassword, setWorkspacePassword] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [allStaff, setAllStaff] = useState(true);
  const [selectedStaff, setSelectedStaff] = useState<string[]>([]);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [quickReply, setQuickReply] = useState("");
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceDraft, setVoiceDraft] = useState<Blob | null>(null);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [speechTyping, setSpeechTyping] = useState(false);
  const [speechNotice, setSpeechNotice] = useState("");
  const [stickerTray, setStickerTray] = useState(false);
  const [emojiTray, setEmojiTray] = useState(false);
  const [messageMenu, setMessageMenu] = useState<{ message: Message; x: number; y: number } | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [forwardTarget, setForwardTarget] = useState("");
  const [tagSettingsScope, setTagSettingsScope] = useState<"workspace" | "session" | null>(null);
  const [tagEdits, setTagEdits] = useState<Record<string, string>>({});
  const [savingTags, setSavingTags] = useState(false);
  const actionHold = useRef<number | null>(null);
  const longPressTriggered = useRef(false);
  const messageEnd = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const audioParts = useRef<BlobPart[]>([]);
  const recordingStartedAt = useRef(0);
  const activeSpeech = useRef<SpeechRecognizer | null>(null);
  const refreshSequence = useRef(0);
  const workspace = workspaces.find(w => w.id === selectedWorkspace) ?? workspaces[0];
  const activeSession = workspace?.sessions.find(s => s.id === selectedSession) ?? workspace?.sessions[0];
  const forwardableSessions = workspaces.flatMap(item => item.sessions.map(session => ({ ...session, workspaceName: item.name })));
  useEffect(() => () => { activeSpeech.current?.stop(); const current = recorder.current; if (current?.state === "recording") { current.onstop = null; current.ondataavailable = null; current.stream.getTracks().forEach(track => track.stop()); current.stop(); } }, []);

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    try {
      const canReadActiveSession = activeSession && (mobileChat || window.matchMedia("(min-width: 681px)").matches);
      const query = canReadActiveSession ? `?readSessionId=${encodeURIComponent(activeSession.id)}` : "";
      const response = await fetch(`/api/work${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load your workspaces.");
      const data = await response.json() as { workspaces: Workspace[] };
      if (sequence !== refreshSequence.current) return;
      setWorkspaces(data.workspaces);
      setSelectedWorkspace(current => data.workspaces.some(w => w.id === current) ? current : data.workspaces[0]?.id ?? "");
      setSelectedSession(current => data.workspaces.some(w => w.sessions.some(s => s.id === current)) ? current : data.workspaces[0]?.sessions[0]?.id ?? "");
      setNotice("");
    } catch (error) { if (sequence === refreshSequence.current) setNotice(error instanceof Error ? error.message : "Could not load workspaces."); }
    finally { if (sequence === refreshSequence.current) setLoading(false); }
  }, [activeSession?.id, mobileChat]);
  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0);
    let pollTimer = 0;
    let stopped = false;
    const schedulePoll = () => {
      pollTimer = window.setTimeout(async () => {
        if (stopped) return;
        if (document.visibilityState === "visible") await refresh();
        schedulePoll();
      }, 2000);
    };
    schedulePoll();
    const refreshWhenActive = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);
    window.addEventListener("online", refreshWhenActive);
    return () => { stopped = true; window.clearTimeout(initial); window.clearTimeout(pollTimer); window.removeEventListener("focus", refreshWhenActive); document.removeEventListener("visibilitychange", refreshWhenActive); window.removeEventListener("online", refreshWhenActive); };
  }, [refresh]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("sessionId");
    if (!sessionId || !workspaces.length) return;
    for (const item of workspaces) {
      const session = item.sessions.find(candidate => candidate.id === sessionId);
      if (!session) continue;
      setSelectedWorkspace(item.id); setSelectedSession(session.id); setMobileChat(true);
      const replyToId = params.get("replyTo");
      if (replyToId) {
        const message = session.messages.find(candidate => candidate.id === replyToId);
        if (message) setReplyingTo(message);
      }
      if (params.get("reply") === "1") window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('[aria-label="Write a message"]')?.focus(), 0);
      window.history.replaceState({}, "", window.location.pathname);
      break;
    }
  }, [workspaces]);
  useEffect(() => { void fetch("/api/work/replies").then(response => response.ok ? response.json() : null).then(data => { if (Array.isArray(data?.replies)) setQuickReplies(data.replies); }).catch(() => undefined); }, []);
  useEffect(() => { messageEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [activeSession?.messages.length]);
  useEffect(() => {
    const input = composerInput.current;
    if (!input) return;
    input.style.height = "auto";
    const lineHeight = Number.parseFloat(window.getComputedStyle(input).lineHeight) || 18;
    const maxHeight = lineHeight * 5;
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [composer]);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setRecordingSeconds(Math.floor((Date.now() - recordingStartedAt.current) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  async function request(path: string, method: string, body: unknown) {
    const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Request failed."); return data;
  }
  async function createWorkspace(event: FormEvent) {
    event.preventDefault(); setCreating(true); setNotice("");
    try { await request("/api/work", "POST", { name: workspaceName, key: workspaceKey, password: workspacePassword }); setWorkspaceName(""); setWorkspaceKey(""); setWorkspacePassword(""); setShowWorkspaceForm(false); await refresh(); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Could not create workspace."); } finally { setCreating(false); }
  }
  async function createSession(event: FormEvent) {
    event.preventDefault(); if (!workspace) return; setCreating(true);
    try { const data = await request("/api/work", "PATCH", { workspaceId: workspace.id, name: sessionName, staffIds: allStaff ? [] : selectedStaff }); setSessionName(""); setShowSessionForm(false); await refresh(); setSelectedSession(data.session.id); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Could not create session."); } finally { setCreating(false); }
  }
  async function sendMessage(text = composer, kind = "TEXT") {
    if (!activeSession || !text.trim()) return false;
    const sessionId = activeSession.id;
    const body = text.trim();
    const reply = replyingTo;
    const temporaryId = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimistic: Message = { id: temporaryId, authorId: user.id, authorName: user.name, authorImage: user.image, body, kind, createdAt: new Date().toISOString(), replyTo: reply ? { id: reply.id, authorName: reply.authorName, body: reply.body } : null, recipientCount: Math.max(0, activeSession.members.length - 1), deliveredCount: 0, readCount: 0 };
    setWorkspaces(current => current.map(item => ({ ...item, sessions: item.sessions.map(session => session.id === sessionId ? { ...session, messages: [...session.messages, optimistic] } : session) })));
    setComposer(""); setReplyingTo(null);
    try {
      const result = await request("/api/work", "PUT", { sessionId, body, kind, ...(reply ? { replyToId: reply.id } : {}) }) as { message: Message };
      const confirmed: Message = { ...result.message, authorImage: user.image, recipientCount: optimistic.recipientCount, deliveredCount: 0, readCount: 0 };
      setWorkspaces(current => current.map(item => ({ ...item, sessions: item.sessions.map(session => session.id === sessionId ? { ...session, messages: session.messages.map(message => message.id === temporaryId ? confirmed : message) } : session) })));
      void refresh();
      return true;
    } catch (error) {
      setWorkspaces(current => current.map(item => ({ ...item, sessions: item.sessions.map(session => session.id === sessionId ? { ...session, messages: session.messages.filter(message => message.id !== temporaryId) } : session) })));
      setComposer(current => current || body);
      setReplyingTo(reply);
      setNotice(error instanceof Error ? error.message : "Message could not be sent.");
      return false;
    }
  }
  async function uploadAttachment(file: File | Blob, sessionId: string, fileName?: string, kind?: "FILE" | "AUDIO") {
    const name = fileName ?? (file instanceof File ? file.name : "voice-message.webm");
    const body = new FormData(); body.set("sessionId", sessionId); body.set("file", file, name);
    const upload = await fetch("/api/work/upload", { method: "POST", body });
    const data = await upload.json() as { path?: string; name?: string; mimeType?: string; size?: number; url?: string; error?: string };
    if (!upload.ok || !data.path) throw new Error(data.error ?? "Could not upload this file to Google Drive.");
    const sent = await sendMessage(JSON.stringify({ path: data.path, name: data.name, mimeType: data.mimeType, size: data.size, url: data.url }), kind ?? (file.type.startsWith("audio/") ? "AUDIO" : "FILE"));
    if (!sent) throw new Error("The upload finished but the message could not be sent. Please try again.");
  }
  function submitMessage(event: FormEvent) { event.preventDefault(); void sendMessage(); }
  async function attachFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    if (!activeSession) { setNotice("Open a session before attaching files."); event.target.value = ""; return; }
    setNotice("");
    for (const file of files) {
      try { await uploadAttachment(file, activeSession.id); }
      catch (error) { setNotice(error instanceof Error ? error.message : `Could not upload ${file.name}.`); }
    }
    event.target.value = "";
  }
  async function toggleRecording() {
    if (recording) { recorder.current?.stop(); setRecording(false); return; }
    if (voiceDraft) { setVoiceDraft(null); setRecordingSeconds(0); }
    if (!activeSession) { setNotice("Open a session before recording a voice message."); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setNotice("Voice recording is not supported in this browser. Use a secure connection and a current browser."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
      const media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined); recorder.current = media; audioParts.current = [];
      media.ondataavailable = event => { if (event.data.size) audioParts.current.push(event.data); };
      const sessionId = activeSession.id;
      media.onerror = () => { stream.getTracks().forEach(track => track.stop()); setRecording(false); setNotice("The microphone recording failed. Please try again."); };
      media.onstop = () => { const type = media.mimeType || "audio/webm"; const blob = new Blob(audioParts.current, { type }); stream.getTracks().forEach(track => track.stop()); if (!blob.size) { setNotice("No audio was captured. Check your microphone and try again."); return; } setVoiceDraft(blob); setRecordingSeconds(Math.max(1, Math.floor((Date.now() - recordingStartedAt.current) / 1000))); };
      media.start(); recordingStartedAt.current = Date.now(); setRecordingSeconds(0); setVoiceDraft(null); setRecording(true);
    } catch (error) { setNotice(error instanceof Error && error.name === "NotAllowedError" ? "Allow microphone access to record a voice message." : "Could not start microphone recording. Check the microphone and try again."); }
  }
  async function sendVoiceDraft() {
    if (!voiceDraft || !activeSession) return;
    const draft = voiceDraft;
    const type = draft.type || "audio/webm";
    const extension = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
    setUploadingVoice(true);
    try { await uploadAttachment(draft, activeSession.id, `voice-${Date.now()}.${extension}`, "AUDIO"); setVoiceDraft(null); setRecordingSeconds(0); setNotice("Voice message sent."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Could not upload voice recording."); }
    finally { setUploadingVoice(false); }
  }
  function toggleSpeechTyping() {
    if (speechTyping) { activeSpeech.current?.stop(); activeSpeech.current = null; setSpeechTyping(false); return; }
    const SpeechRecognition = (window as Window & { SpeechRecognition?: SpeechRecognizerConstructor; webkitSpeechRecognition?: SpeechRecognizerConstructor }).SpeechRecognition ?? (window as Window & { webkitSpeechRecognition?: SpeechRecognizerConstructor }).webkitSpeechRecognition;
    if (!SpeechRecognition) { setSpeechNotice("Live speech typing is unavailable in this browser. Try Chrome or Edge on your laptop."); return; }
    const recognition = new SpeechRecognition(); recognition.lang = navigator.language || "en-US"; recognition.interimResults = false; recognition.continuous = true; activeSpeech.current = recognition;
    recognition.onresult = event => { for (let i = event.resultIndex; i < event.results.length; i++) { if (event.results[i].isFinal) setComposer(old => `${old}${old && !old.endsWith(" ") ? " " : ""}${event.results[i][0].transcript.trim()}`); } };
    recognition.onerror = () => { setSpeechNotice("Speech recognition stopped. Check microphone permission."); setSpeechTyping(false); activeSpeech.current = null; };
    recognition.onend = () => { setSpeechTyping(false); activeSpeech.current = null; };
    try { recognition.start(); setSpeechTyping(true); setSpeechNotice("Listening… spoken words will be typed into your message."); } catch { setSpeechNotice("Could not start speech recognition."); }
  }
  function shareLocation() {
    if (!navigator.geolocation) { setNotice("Location sharing is unavailable in this browser."); return; }
    navigator.geolocation.getCurrentPosition(position => { const { latitude, longitude } = position.coords; void sendMessage(`Shared location: https://maps.google.com/?q=${latitude},${longitude}`, "LOCATION"); }, () => setNotice("Allow location access to share your location."));
  }
  function insertUrl() { const url = window.prompt("Paste a web link"); if (!url) return; try { const parsed = new URL(url.startsWith("http") ? url : `https://${url}`); setComposer(old => `${old}${old ? " " : ""}${parsed.toString()}`); } catch { setNotice("Enter a valid web address."); } }
  async function saveQuickReply() { const reply = quickReply.trim(); if (!reply) return; const updated = [...quickReplies, reply].slice(-8); setQuickReplies(updated); setQuickReply(""); try { await fetch("/api/work/replies", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ replies: updated }) }); } catch { /* local quick replies remain usable */ } }
  async function removeSession(sessionId: string) { try { await request("/api/work", "DELETE", { sessionId, confirmation: "DELETE" }); await refresh(); } catch (error) { setNotice(error instanceof Error ? error.message : "Could not delete session."); } }

  function openMessageMenu(message: Message, x: number, y: number) {
    setMessageMenu({ message, x: Math.max(8, Math.min(x, window.innerWidth - 220)), y: Math.max(8, Math.min(y, window.innerHeight - 280)) });
  }
  function startLongPress(message: Message, event: TouchEvent) {
    const touch = event.touches[0];
    const x = touch?.clientX ?? 12; const y = touch?.clientY ?? 12;
    if (actionHold.current) window.clearTimeout(actionHold.current);
    longPressTriggered.current = false;
    actionHold.current = window.setTimeout(() => { longPressTriggered.current = true; openMessageMenu(message, x, y); }, 700);
  }
  function cancelLongPress() { if (actionHold.current) window.clearTimeout(actionHold.current); actionHold.current = null; }
  useEffect(() => {
    if (!messageMenu) return;
    const closeOnOutside = (event: PointerEvent) => { if (!(event.target as HTMLElement | null)?.closest(".work-message-menu")) setMessageMenu(null); };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMessageMenu(null); };
    document.addEventListener("pointerdown", closeOnOutside);
    window.addEventListener("keydown", closeOnEscape);
    return () => { document.removeEventListener("pointerdown", closeOnOutside); window.removeEventListener("keydown", closeOnEscape); };
  }, [messageMenu]);

  async function copyMessage(message: Message) {
    let content = message.body;
    if (message.kind === "DELETED") content = `This message was deleted by ${message.deletedByName ?? message.authorName}.`;
    else if (message.kind === "FILE" || message.kind === "AUDIO") {
      try { const item = JSON.parse(message.body) as { name?: string; url?: string }; content = item.url ?? item.name ?? message.body; } catch { /* retain body */ }
    }
    try { await navigator.clipboard.writeText(content); setNotice("Message copied."); }
    catch { setNotice("Clipboard access is unavailable in this browser."); }
    setMessageMenu(null);
  }
  async function editMessage(message: Message) {
    const isAttachment = message.kind === "FILE" || message.kind === "AUDIO";
    let data: Record<string, unknown>;
    if (isAttachment) {
      let currentName = "";
      try { currentName = (JSON.parse(message.body) as { name?: string }).name ?? ""; } catch { /* invalid attachment payload */ }
      const name = window.prompt("Edit attachment name", currentName);
      if (name === null || !name.trim()) return;
      data = { action: "edit", name };
    } else {
      const body = window.prompt("Edit your message", message.body);
      if (body === null || !body.trim()) return;
      data = { action: "edit", body };
    }
    try {
      const result = await request(`/api/work/messages/${encodeURIComponent(message.id)}`, "PATCH", data) as { driveSynced?: boolean };
      setMessageMenu(null); await refresh();
      if (result.driveSynced === false) setNotice("Message edited, but the Google Drive chat archive could not be updated.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not edit message."); }
  }
  async function mutateMessage(message: Message, action: "delete-for-me" | "delete-for-everyone") {
    if (action === "delete-for-everyone" && !window.confirm("Delete this message for everyone? This cannot be undone.")) return;
    try {
      const result = await request(`/api/work/messages/${encodeURIComponent(message.id)}`, "PATCH", { action }) as { driveSynced?: boolean };
      setMessageMenu(null); await refresh();
      if (action === "delete-for-everyone" && result.driveSynced === false) setNotice("Message deleted for everyone, but the Google Drive chat archive could not be updated.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not update this message."); }
  }
  function beginForward(message: Message) { setMessageMenu(null); setForwardingMessage(message); setForwardTarget(""); }
  async function forwardMessage(event: FormEvent) {
    event.preventDefault();
    if (!forwardingMessage || !forwardTarget) return;
    try {
      const result = await request(`/api/work/messages/${encodeURIComponent(forwardingMessage.id)}/forward`, "POST", { targetSessionId: forwardTarget }) as { driveSynced?: boolean };
      setForwardingMessage(null); setForwardTarget(""); await refresh();
      if (result.driveSynced === false) setNotice("Message forwarded, but the Google Drive chat archive could not be updated.");
      else setNotice("Message forwarded.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not forward this message."); }
  }
  function openTagSettings(scope: "workspace" | "session") {
    if (!workspace || (scope === "session" && !activeSession)) return;
    const members = scope === "session" ? activeSession?.members ?? [] : [...new Map(workspace.sessions.flatMap(item => item.members).map(member => [member.id, member])).values()];
    const tags = Object.fromEntries(members.map(member => [member.id, scope === "session" ? member.sessionTag ?? "" : workspace.memberTags?.find(tag => tag.userId === member.id)?.tag ?? ""]));
    setTagEdits(tags); setTagSettingsScope(scope);
  }
  async function saveMemberTags(event: FormEvent) {
    event.preventDefault();
    if (!workspace || !tagSettingsScope) return;
    setSavingTags(true);
    try {
      const members = tagSettingsScope === "session" ? activeSession?.members ?? [] : [...new Map(workspace.sessions.flatMap(item => item.members).map(member => [member.id, member])).values()];
      for (const member of members) {
        if (user.role !== "OWNER" && member.id !== user.id) continue;
        await request("/api/work/tags", "PATCH", { scope: tagSettingsScope, workspaceId: workspace.id, ...(tagSettingsScope === "session" && activeSession ? { sessionId: activeSession.id } : {}), userId: member.id, tag: tagEdits[member.id] ?? "" });
      }
      setTagSettingsScope(null); await refresh(); setNotice("Member tags saved.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save member tags."); }
    finally { setSavingTags(false); }
  }
  const tagSettingMembers = !tagSettingsScope || !workspace ? [] : tagSettingsScope === "session" ? activeSession?.members ?? [] : [...new Map(workspace.sessions.flatMap(item => item.members).map(member => [member.id, member])).values()];
  const visibleTagMembers = user.role === "OWNER" ? tagSettingMembers : tagSettingMembers.filter(member => member.id === user.id);

  return <main className="work-app">
    <header className="work-topbar"><div className="work-brand-wrap"><a className="wordmark" href="/continue" aria-label="Return to your workspace">INFINUX <i>NEXUX</i></a><span className="work-brand-divider"/><a className="work-brand-title" href="/work"><span className="work-brand-glyph"><BriefcaseBusiness size={15}/></span><span>WORK<br/><small>TEAM HUB</small></span></a></div><div className="work-top-actions"><span className="work-presence"><i/>{staff.length + 1} team members</span><a className="work-back" href="/storage"><Archive size={14}/><span>Data storage</span></a><a className="work-back" href={user.role === "OWNER" ? "/admin" : "/dashboard"}><ArrowLeft size={14}/><span>Dashboard</span></a><NotificationBell/><ProfileMenu name={user.name} email={user.email} image={user.image}/></div></header>
    <div className="work-layout">
      <aside className={`work-sidebar ${mobileChat ? "work-sidebar-hidden" : ""}`}>
        <div className="work-side-heading"><div><div className="work-mini-kicker">YOUR ORGANIZATION</div><h1>{company}</h1></div><span className="work-shield">●</span></div>
        <div className="work-side-title"><div><BriefcaseBusiness size={14}/><span>Workspaces</span></div>{workspace && <button title="Workspace member tags" onClick={() => openTagSettings("workspace")}><Settings2 size={15}/></button>}{user.role === "OWNER" && <button title="Create workspace" onClick={() => setShowWorkspaceForm(true)}><Plus size={16}/></button>}</div>
        {loading ? <div className="work-loading"><LoaderCircle size={17} className="work-spin"/> Loading workspaces…</div> : workspaces.length === 0 ? <div className="work-empty-workspaces"><span className="work-empty-icon"><BriefcaseBusiness size={20}/></span><strong>No workspaces yet</strong><p>{user.role === "OWNER" ? "Create a workspace to start collaborating with your team." : "Your Boss hasn’t created a workspace yet. It will show up here once you’re invited."}</p>{user.role === "OWNER" && <button className="work-primary" onClick={() => setShowWorkspaceForm(true)}><Plus size={15}/> Create workspace</button>}</div> : <div className="work-workspace-list">{workspaces.map(item => <div key={item.id}><button className={`work-workspace-link ${workspace?.id === item.id ? "active" : ""}`} onClick={() => { setSelectedWorkspace(item.id); setSelectedSession(item.sessions[0]?.id ?? ""); }}><span className="work-live-dot"/><span className="work-link-name">{item.name}</span><span className="work-count">{item.sessions.length}</span><ChevronDown size={13}/></button>{workspace?.id === item.id && <div className="work-session-list">{item.sessions.map(session => <button key={session.id} className={`work-session-link ${activeSession?.id === session.id ? "active" : ""}`} onClick={() => { setSelectedSession(session.id); setMobileChat(true); }}><MessageCircle size={14}/><span>{session.name}</span></button>)}{user.role === "OWNER" && <button className="work-add-session" onClick={() => setShowSessionForm(true)}><Plus size={14}/> Create session</button>}</div>}</div>)}</div>}
        <div className="work-sidebar-footer"><div className="work-footer-icon"><Users size={16}/></div><div><strong>Private team space</strong><span>Visible to your organization</span></div><Activity size={14} className="work-footer-activity"/></div>
      </aside>
      <section className={`work-chat ${mobileChat ? "work-chat-mobile" : ""}`}>
        {!activeSession ? <div className="work-chat-empty">{mobileChat && <button className="work-mobile-back" onClick={() => setMobileChat(false)}><ArrowLeft size={15}/> Workspaces</button>}<div className="work-empty-orbit"><MessageCircle size={30}/><span/></div><span className="work-mini-kicker">THE WORKROOM</span><h2>{workspaces.length ? "Make room for good work." : "Your team’s new workroom."}</h2><p>{workspaces.length ? "Choose a session from the sidebar or create one to get your team talking." : user.role === "OWNER" ? "Create a workspace to open a private home for your team’s conversations and collaboration." : "Your team’s conversations and sessions will appear right here once your Boss creates a workspace."}</p>{user.role === "OWNER" && workspaces.length === 0 && <button className="work-primary" onClick={() => setShowWorkspaceForm(true)}><Plus size={15}/> Set up your workspace</button>}{user.role === "OWNER" && workspaces.length > 0 && <button className="work-primary" onClick={() => setShowSessionForm(true)}><Plus size={15}/> Start a session</button>}</div> : <>
          <header className="work-chat-header"><button type="button" className="work-mobile-back" onClick={() => setMobileChat(false)}><ArrowLeft size={15}/><span>Workspaces</span></button><span className="work-chat-emblem"><MessageCircle size={18}/></span><div className="work-chat-head-label"><div><span>{workspace?.name}</span><span className="work-breadcrumb-dot">/</span><span className="work-current-breadcrumb">{activeSession.name}</span></div><small><i/> Active session · messages update live</small></div><div className="work-chat-members"><span className="work-avatar-stack">{activeSession.members.slice(0, 3).map((m, i) => <i key={m.id} style={{ zIndex: 3 - i }}>{(m.name ?? "?").slice(0, 1).toUpperCase()}</i>)}</span><span>{activeSession.members.length} members</span><button type="button" title="Session members" aria-label="Show session members" onClick={() => setNotice(activeSession.members.map(m => m.name).join(", "))}><Users size={16}/></button></div><button type="button" className="work-header-settings" title="Session member tags" aria-label="Session member tags" onClick={() => openTagSettings("session")}><Settings2 size={15}/></button><a className="work-export-button" href={`/api/work/sessions/${encodeURIComponent(activeSession.id)}/export`}><Download size={14}/><span>Export chat</span></a>{user.role === "OWNER" && <button type="button" className="work-delete-trigger" title="Delete session" aria-label="Delete session" onClick={() => { const typed = window.prompt("Type DELETE to permanently remove this session and all its messages."); if (typed === "DELETE") void removeSession(activeSession.id); }}><Trash2 size={15}/><span>Delete</span></button>}</header>
      <div className="work-message-scroll"><div className="work-session-intro"><div className="work-intro-line"/><div className="work-chat-emblem large"><MessageCircle size={19}/></div><div className="work-mini-kicker">A PRIVATE TEAM SESSION</div><h2>{activeSession.name}</h2><p>{activeSession.members.length} invited {activeSession.members.length === 1 ? "member" : "members"} · {workspace?.name}</p><div className="work-intro-divider"><span>MESSAGES</span></div></div>
            {activeSession.messages.map(message => { const own = message.authorId === user.id; const Icon = icons[message.kind] ?? MessageCircle; return <div key={message.id} className={`work-message-row ${own ? "own" : ""}`} onClick={event => { if (longPressTriggered.current) { event.preventDefault(); event.stopPropagation(); longPressTriggered.current = false; } }} onContextMenu={event => { event.preventDefault(); openMessageMenu(message, event.clientX, event.clientY); }} onTouchStart={event => startLongPress(message, event)} onTouchEnd={cancelLongPress} onTouchMove={cancelLongPress} onTouchCancel={cancelLongPress}>{!own && <MessageAvatar name={message.authorName} image={message.authorImage}/>}<div className="work-message-content"><div className="work-message-meta"><strong>{message.authorName}</strong>{message.authorTag && <em className="work-member-tag">{message.authorTag}</em>}<span>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{message.editedAt && !message.deletedAt ? <i className="work-edited-label">Edited</i> : null}</span></div>{message.forwardedFromName && !message.deletedAt && <span className="work-forwarded-label"><CornerUpRight size={12}/> Forwarded from {message.forwardedFromName}</span>}{message.replyTo && <div className="work-reply-quote"><strong>{message.replyTo.authorName}</strong><span>{message.replyTo.deletedAt ? "Message deleted" : message.replyTo.body.slice(0, 140)}</span></div>}{message.deletedAt || message.kind === "DELETED" ? <div className="work-deleted-message"><Trash2 size={13}/> This message was deleted by {message.deletedByName ?? message.authorName}.</div> : <div className={`work-bubble ${own ? "mine" : ""} kind-${message.kind.toLowerCase()}`}>{message.kind !== "TEXT" && <span className="work-kind-icon"><Icon size={14}/>{message.kind === "LOCATION" ? "Shared location" : message.kind === "ACTION" ? "Quick action" : message.kind === "AUDIO" ? "Voice message" : message.kind === "LINK" ? "Web link" : "Attachment"}</span>}{renderBody(message.body)}</div>}{own && !message.deletedAt && <MessageReceipt message={message}/>}</div>{own && <MessageAvatar name={message.authorName} image={message.authorImage} ownAvatar/>}</div>; })}
            {activeSession.messages.length === 0 && <div className="work-first-message"><Sparkles size={14}/> This is the beginning of your team session.</div>}<div ref={messageEnd}/>
          </div>
          <div className="work-composer-area">{replyingTo && <div className="work-replying"><span><strong>Replying to {replyingTo.authorName}</strong><small>{replyingTo.body.slice(0, 140)}</small></span><button type="button" onClick={() => setReplyingTo(null)} aria-label="Cancel reply"><X size={15}/></button></div>}{quickReplies.length > 0 && <div className="work-quick-replies">{quickReplies.map((reply, i) => <button key={`${i}-${reply}`} onClick={() => void sendMessage(reply)}>{reply}</button>)}</div>}<div className="work-composer"><div className="work-composer-tools"><label title="Attach files"><input type="file" multiple onChange={attachFiles} hidden/><Paperclip size={17}/></label><button title="Share link" onClick={insertUrl}><Link2 size={16}/></button><button title="Share location" onClick={shareLocation}><MapPin size={16}/></button><button title="Quick actions" onClick={() => setComposer(old => `${old}${old ? " " : ""}✓ Task completed`)}><Sparkles size={16}/></button><button title="Add emoji" onClick={() => setEmojiTray(value => !value)}><Smile size={16}/></button><button title="Stickers" onClick={() => setStickerTray(value => !value)}><Sticker size={16}/></button>{user.speechInput && <button className={speechTyping ? "recording" : ""} title={speechTyping ? "Stop speech typing" : "Start live speech typing"} onClick={toggleSpeechTyping}><Mic size={16}/></button>}{user.role === "OWNER" && <button title="Save a quick reply" onClick={() => { const value = window.prompt("Type a quick reply to save"); if (value) { setQuickReply(value); } }}><Plus size={16}/><span className="work-save-reply-label">Reply</span></button>}</div>{emojiTray && <div className="work-emoji-tray">{["😀","🙌","💡","✅","🎉","👀","🔥","❤️","🙏","🚀","✨","👏"].map(emoji => <button key={emoji} onClick={() => { setComposer(old => old + emoji); setEmojiTray(false); }}>{emoji}</button>)}</div>}{stickerTray && <div className="work-sticker-tray">{["✨ Great work!","🙌 On it!","✅ Done","🚀 Let’s go!"].map(sticker => <button key={sticker} onClick={() => { void sendMessage(sticker, "ACTION"); setStickerTray(false); }}>{sticker}</button>)}</div>}{quickReply && <form className="work-save-reply" onSubmit={event => { event.preventDefault(); void saveQuickReply(); }}><input value={quickReply} onChange={event => setQuickReply(event.target.value)} placeholder="Your quick reply…"/><button className="work-primary" type="submit">Save reply</button><button className="work-icon-button" type="button" onClick={() => setQuickReply("")}><X size={14}/></button></form>}<form className="work-compose-row" onSubmit={submitMessage}><textarea ref={composerInput} aria-label="Write a message" value={composer} onChange={event => setComposer(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void sendMessage(); } }} placeholder={recording ? `Recording voice… ${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, "0")}` : voiceDraft ? "Voice recording ready to send" : `Message #${activeSession.name}`} rows={1}/><span className="work-compose-hint">{speechNotice || "Ctrl + Enter to send; Enter for a new line"}</span>{(recording || voiceDraft || !composer.trim()) && <button type="button" className="work-record-button" disabled={uploadingVoice} onClick={() => void toggleRecording()} aria-label={recording ? "Stop recording" : "Record again"} title={recording ? "Stop recording" : "Record voice"}><AudioLines size={17}/></button>}<button className="work-send-button" disabled={uploadingVoice || (voiceDraft ? false : !composer.trim())} aria-label={voiceDraft ? "Send voice message" : "Send message"} onClick={voiceDraft ? event => { event.preventDefault(); void sendVoiceDraft(); } : undefined}><Send size={16}/></button></form></div><p className="work-encryption-note"><span>◇</span> A focused space for your team to get things done.</p></div>
        </>}
      </section>
      <aside className="work-details-panel"><div className="work-details-heading"><span>SESSION DETAILS</span><button title="Session member tags" onClick={() => openTagSettings("session")}><Settings2 size={15}/></button></div>{activeSession ? <><div className="work-details-card"><div className="work-details-symbol"><MessageCircle size={21}/></div><span className="work-mini-kicker">CURRENT SESSION</span><strong>{activeSession.name}</strong><span className="work-details-subtitle">Inside {workspace?.name}</span><div className="work-details-stats"><span><Users size={14}/>{activeSession.members.length} participants</span><span><MessageCircle size={14}/>{activeSession.messages.length} messages</span></div></div><div className="work-members-heading"><span>SESSION MEMBERS</span><span>{activeSession.members.length}</span></div><div className="work-member-list">{activeSession.members.map(member => <div key={member.id}><MessageAvatar name={member.name ?? "Team member"} image={member.image}/><div><strong>{member.id === user.id ? `${member.name} (you)` : member.name}</strong><span>{member.tag || (member.id === activeSession.members[0]?.id && user.role === "OWNER" ? "Boss" : "Team member")}</span></div><i/></div>)}</div><div className="work-workspace-about"><span>ABOUT THIS WORKSPACE</span><strong>{workspace?.name}</strong><p>{company} · Workspace ID <code>{workspace?.key}</code></p><div className="work-about-note"><ArrowDownLeft size={14}/> Your invited team can join as soon as the session is created.</div></div></> : <div className="work-details-empty"><div className="work-empty-icon"><Users size={20}/></div><strong>Room for the team</strong><span>Session details and member information appear here.</span></div>}</aside>
    </div>
    {notice && <div className="work-toast" role="status"><span>{notice}</span><button onClick={() => setNotice("")}><X size={14}/></button></div>}
    {messageMenu && (() => { const message = messageMenu.message; const own = message.authorId === user.id; const deleted = Boolean(message.deletedAt || message.kind === "DELETED"); const age = Date.now() - new Date(message.createdAt).getTime(); const canEdit = own && !deleted && age <= 12 * 60 * 60 * 1000; const canDeleteEveryone = own && !deleted && age <= 48 * 60 * 60 * 1000; return <div className="work-message-menu" role="menu" style={{ left: messageMenu.x, top: messageMenu.y }} onContextMenu={event => event.preventDefault()}>{canEdit && <button role="menuitem" onClick={() => void editMessage(message)}><Pencil size={14}/>Edit</button>}{canDeleteEveryone && <button role="menuitem" onClick={() => void mutateMessage(message, "delete-for-everyone")}><Trash2 size={14}/>Delete for everyone</button>}<button role="menuitem" onClick={() => void mutateMessage(message, "delete-for-me")}><Trash2 size={14}/>Delete for me</button><button role="menuitem" onClick={() => void copyMessage(message)}><Copy size={14}/>Copy</button>{!deleted && <button role="menuitem" onClick={() => beginForward(message)}><CornerUpRight size={14}/>Forward</button>}</div>; })()}
    {forwardingMessage && <div className="work-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setForwardingMessage(null); }}><form className="work-modal" onSubmit={forwardMessage}><button type="button" className="work-modal-close" onClick={() => setForwardingMessage(null)}><X size={17}/></button><span className="work-modal-symbol"><CornerUpRight size={20}/></span><div className="work-mini-kicker">FORWARD MESSAGE</div><h2>Choose a destination</h2><p>Forward this message to another session you can access.</p><label>Workspace / session<select required value={forwardTarget} onChange={event => setForwardTarget(event.target.value)}><option value="">Select a session</option>{forwardableSessions.map(session => <option key={session.id} value={session.id}>{session.workspaceName} / {session.name}</option>)}</select></label><button className="work-primary" disabled={!forwardTarget}><CornerUpRight size={15}/> Forward message</button></form></div>}
    {tagSettingsScope && workspace && <div className="work-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setTagSettingsScope(null); }}><form className="work-modal work-session-modal" onSubmit={saveMemberTags}><button type="button" className="work-modal-close" onClick={() => setTagSettingsScope(null)}><X size={17}/></button><span className="work-modal-symbol"><Users size={20}/></span><div className="work-mini-kicker">MEMBER SETTINGS</div><h2>{tagSettingsScope === "session" ? "Session member tags" : "Workspace member tags"}</h2><p>{user.role === "OWNER" ? "Set a short label shown beside each member’s name in chat. Session tags override workspace tags." : "Set your own short label for this team."}</p><div className="work-tag-editor">{visibleTagMembers.map(member => <label key={member.id}><span>{member.name ?? "Team member"}{member.id === user.id ? " (you)" : ""}</span><input maxLength={32} value={tagEdits[member.id] ?? ""} onChange={event => setTagEdits(current => ({ ...current, [member.id]: event.target.value }))} placeholder="e.g. Design lead"/></label>)}{visibleTagMembers.length === 0 && <p>No members are available in this {tagSettingsScope} yet.</p>}</div><button className="work-primary" disabled={savingTags || visibleTagMembers.length === 0}>{savingTags ? <LoaderCircle size={15} className="work-spin"/> : <Check size={15}/>} Save member tags</button></form></div>}
    {showWorkspaceForm && <div className="work-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowWorkspaceForm(false); }}><form className="work-modal" onSubmit={createWorkspace}><button type="button" className="work-modal-close" onClick={() => setShowWorkspaceForm(false)}><X size={17}/></button><span className="work-modal-symbol"><BriefcaseBusiness size={20}/></span><div className="work-mini-kicker">BOSS WORKSPACE SETUP</div><h2>Create a workspace</h2><p>Give your team a private, organized space to work together.</p><label>Workspace name<input required minLength={2} maxLength={100} value={workspaceName} onChange={e => setWorkspaceName(e.target.value)} placeholder="Product & Design"/></label><label>Workspace ID<input required pattern="[a-zA-Z0-9_-]{3,40}" maxLength={40} value={workspaceKey} onChange={e => setWorkspaceKey(e.target.value)} placeholder="product-design"/><small>3–40 letters, numbers, hyphens, or underscores.</small></label><label>Workspace password<input required minLength={8} maxLength={128} type="password" value={workspacePassword} onChange={e => setWorkspacePassword(e.target.value)} placeholder="At least 8 characters"/><small>Your password is stored securely.</small></label>{notice && <div className="work-form-error">{notice}</div>}<button className="work-primary" disabled={creating}>{creating ? <LoaderCircle size={15} className="work-spin"/> : <Plus size={15}/>} Create workspace</button></form></div>}
    {showSessionForm && <div className="work-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowSessionForm(false); }}><form className="work-modal work-session-modal" onSubmit={createSession}><button type="button" className="work-modal-close" onClick={() => setShowSessionForm(false)}><X size={17}/></button><span className="work-modal-symbol"><MessageCircle size={20}/></span><div className="work-mini-kicker">NEW TEAM SESSION</div><h2>Create a session</h2><p>Invite your team to a dedicated conversation in <strong>{workspace?.name}</strong>.</p><label>Session name<input required minLength={2} maxLength={100} value={sessionName} onChange={e => setSessionName(e.target.value)} placeholder="Weekly planning"/></label><div className="work-invite-title"><span>INVITE TEAM MEMBERS</span><span>{staff.length} available</span></div><button type="button" className={`work-invite-option ${allStaff ? "selected" : ""}`} onClick={() => { setAllStaff(true); setSelectedStaff([]); }}><span className="work-check">{allStaff && <Check size={13}/>}</span><span><strong>All active staff</strong><small>Everyone in {company}</small></span><Users size={16}/></button><button type="button" className={`work-invite-option ${!allStaff ? "selected" : ""}`} onClick={() => setAllStaff(false)}><span className="work-check">{!allStaff && <Check size={13}/>}</span><span><strong>Choose specific people</strong><small>Invite only selected staff</small></span><Users size={16}/></button>{!allStaff && <div className="work-staff-picker">{staff.length ? staff.map(person => <label key={person.id}><input type="checkbox" checked={selectedStaff.includes(person.id)} onChange={event => setSelectedStaff(ids => event.target.checked ? [...ids, person.id] : ids.filter(id => id !== person.id))}/><span className="work-member-avatar">{person.name.slice(0, 1).toUpperCase()}</span><span><strong>{person.name}</strong><small>{person.email}</small></span></label>) : <p>There are no active staff members yet.</p>}</div>}{notice && <div className="work-form-error">{notice}</div>}<button className="work-primary" disabled={creating}>{creating ? <LoaderCircle size={15} className="work-spin"/> : <Plus size={15}/>} Create session & invite</button></form></div>}
  </main>;

}

function renderBody(body: string) {
  try {
    const attachment = JSON.parse(body) as { name?: string; mimeType?: string; size?: number; url?: string | null; path?: string };
    if (attachment.name && attachment.mimeType) {
      if (!attachment.url) return <span className="work-attachment-failed">{attachment.name} · preview expired or unavailable. Refresh to try again.</span>;
      if (attachment.mimeType.startsWith("image/")) return <a className="work-file-card" href={attachment.url} target="_blank" rel="noopener noreferrer"><img className="work-attachment-image" src={attachment.url} alt={attachment.name}/><span>{attachment.name} · {formatSize(attachment.size ?? 0)}</span></a>;
      if (attachment.mimeType.startsWith("audio/")) {
        const mediaUrl = attachment.path ? `/api/work/media?sessionId=${encodeURIComponent(attachment.path.split("/").at(-2) ?? "")}&fileId=${encodeURIComponent(attachment.path.split("/").at(-1) ?? "")}` : attachment.url;
        return <span className="work-audio-card"><span className="work-audio-heading"><span className="work-audio-art"><AudioLines size={18}/></span><span className="work-audio-info"><strong>Voice message</strong><small>{attachment.name} · {formatSize(attachment.size ?? 0)}</small></span><span className="work-audio-badge">AUDIO</span></span><audio className="work-audio-player" controls preload="metadata" src={mediaUrl ?? undefined} aria-label={`Play voice message ${attachment.name}`}/></span>;
      }
      if (attachment.mimeType.startsWith("video/")) return <video className="work-attachment-video" controls src={attachment.url}/>;
      return <a className="work-download-card" href={attachment.url} target="_blank" rel="noopener noreferrer" download={attachment.name}><FileText size={19}/><span><strong>{attachment.name}</strong><small>{formatSize(attachment.size ?? 0)} · Download</small></span><Upload size={14}/></a>;
    }
  } catch { /* normal text message */ }
  const parts = body.split(/(https?:\/\/[^\s]+)/g);
  return <span className="work-message-body">{parts.map((part, i) => /^https?:\/\//.test(part) ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : part)}</span>;
}

function MessageAvatar({ name, image, ownAvatar = false }: { name: string; image?: string | null; ownAvatar?: boolean }) {
  return <span className={`work-message-avatar ${ownAvatar ? "own-avatar" : ""}`} role="img" aria-label={`${name} profile`}>
    {image ? <img src={image} alt=""/> : name.slice(0, 1).toUpperCase()}
  </span>;
}

function formatSize(size: number) { return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`; }

function MessageReceipt({ message }: { message: Message }) {
  const recipientCount = message.recipientCount ?? 0;
  const deliveredCount = message.deliveredCount ?? 0;
  const readCount = message.readCount ?? 0;
  const read = recipientCount > 0 && readCount === recipientCount;
  const delivered = recipientCount > 0 && deliveredCount === recipientCount;
  const status = read ? "read" : delivered ? "delivered" : "sent";
  const label = status === "read" ? `Read by all ${recipientCount} recipients`
    : status === "delivered" ? `Delivered to all ${recipientCount} recipients`
      : recipientCount ? `Sent; delivered to ${deliveredCount} of ${recipientCount} recipients` : "Sent";
  return <span className={`work-message-status ${status}`} role="img" title={label} aria-label={label}>{status === "sent" ? "✓" : "✓✓"}</span>;
}
