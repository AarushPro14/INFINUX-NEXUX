"use client";

import { FormEvent, useState } from "react";

const CONFIRMATION = "CLEAR ALL CHATS";

export default function AdminClearChats() {
  const [open, setOpen] = useState(false);
  const [entrySecret, setEntrySecret] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/admin/chat/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entrySecret, confirmation }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.error ?? "Unable to clear company chats."); return; }
      setSuccess(`Chat data cleared. Removed ${data.removed?.chats ?? 0} chats, ${data.removed?.messages ?? 0} messages, and ${data.removed?.driveFiles ?? 0} Google Drive files. Workspaces and staff accounts were kept.`);
      setEntrySecret(""); setConfirmation(""); setOpen(false);
    } catch { setError("The request could not reach the server. No completion was confirmed."); }
    finally { setBusy(false); }
  }

  function close() {
    setOpen(false); setEntrySecret(""); setConfirmation(""); setError("");
  }

  return <section style={{ marginTop: 30, paddingTop: 25, borderTop: "1px solid var(--line)" }}>
    <div className="page-kicker" style={{ color: "#f09a8c" }}>CHAT DATA</div>
    <h2 style={{ fontSize: 20, margin: "10px 0" }}>Clear all company chats</h2>
    <p className="section-copy">Permanently deletes every work chat, message, and related media or chat archive from the company Google Drive. Workspaces, staff accounts, profile photos, and other company data stay in place.</p>
    {success && <div className="success-banner" role="status">{success}</div>}
    {!open ? <button type="button" className="approve-button" style={{ color: "#eca59b", borderColor: "#e99a9144", background: "#e99a9110", marginTop: 12 }} onClick={() => { setSuccess(""); setError(""); setOpen(true); }}>Clear all chats…</button> : <form className="auth-card form-stack" style={{ maxWidth: 590, marginTop: 16, borderColor: "#e99a9144" }} onSubmit={submit}>
      <p style={{ margin: 0, color: "#f0b0a8", fontSize: 12, lineHeight: 1.7 }}>This action cannot be undone. Enter the workspace secret code and type <strong>{CONFIRMATION}</strong> to erase chat content and its Drive files.</p>
      {error && <div className="error-banner" role="alert">{error}</div>}
      <label htmlFor="clear-chats-entry-secret">Workspace secret code</label>
      <input id="clear-chats-entry-secret" type="password" required autoComplete="current-password" value={entrySecret} onChange={event => setEntrySecret(event.target.value)} />
      <label htmlFor="clear-chats-confirmation">Confirmation phrase</label>
      <input id="clear-chats-confirmation" required value={confirmation} onChange={event => setConfirmation(event.target.value)} placeholder={CONFIRMATION} />
      <div style={{ display: "flex", gap: 10 }}>
        <button className="approve-button" style={{ color: "#eca59b", borderColor: "#e99a9144", background: "#e99a9110" }} disabled={busy}>{busy ? "Clearing chats…" : "Permanently clear chats"}</button>
        <button type="button" className="secondary-button" onClick={close} disabled={busy}>Cancel</button>
      </div>
    </form>}
  </section>;
}
