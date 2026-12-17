"use client";

import { FormEvent, useState } from "react";
import { Bell, Check, CheckSquare, LayoutDashboard, MessageSquareText, Save, Unplug, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { applyAppearance } from "@/components/appearance-provider";

const MAX_IMAGE_BYTES = 41_943_040;

type Prefs = { theme: string; layout: string; font: string; weight: string; italic: string; emphasis: string; avatarBorder: string; speechInput: string; miniPhoneLayout: string };
const fonts = ["infixo","arial","georgia","monospace","inter","roboto","open-sans","lato","poppins","montserrat","nunito","raleway","ubuntu","rubik","work-sans","dm-sans","manrope","outfit","plus-jakarta","inter-tight","source-sans","pt-sans","fira-sans","quicksand","mulish","karla","archivo","barlow","lexend","urbanist","figtree","space-grotesk","ibm-plex-sans","ibm-plex-mono","jetbrains-mono","source-code-pro","roboto-mono","inconsolata","cascadia-code","courier","serif","times","palatino","baskerville","garamond","playfair","merriweather","lora","libre-baskerville","cormorant","spectral","bitter","dm-serif","crimson-pro","oswald","anton","bebas","teko","barlow-condensed","archivo-black","display","system-ui","system-rounded","trebuchet","verdana","tahoma","lucida","comic","cursive","fantasy","optima","avenir"];
const themes = ["system","dark","light","midnight","forest","sunset","ocean","rose","lavender","ember","arctic","emerald","cyber","copper","sakura","nebula","mono","sand","aurora","crimson","mint","solar"];
const borders = ["none","glow","orbit","dashed","gold","rose","fire","ice","rainbow","pulse","double","neon","leaf","prism"];
const defaults: Prefs = { theme: "system", layout: "comfortable", font: "infixo", weight: "normal", italic: "normal", emphasis: "none", avatarBorder: "none", speechInput: "off", miniPhoneLayout: "daily" };
const miniPhoneLayouts = [
  { id: "daily", name: "Daily Brief", purpose: "A quick view of your next task and latest alert.", icon: LayoutDashboard },
  { id: "messages", name: "Message Desk", purpose: "Latest session message with a shortcut to open the conversation.", icon: MessageSquareText },
  { id: "tasks", name: "Task Focus", purpose: "Upcoming work at the top, with a direct shortcut to your task list.", icon: CheckSquare },
  { id: "notifications", name: "Alert Stream", purpose: "Recent notifications first, with a shortcut to the linked item.", icon: Bell },
  { id: "sessions", name: "Session Pulse", purpose: "Latest session message and a one-tap conversation shortcut.", icon: MessageSquareText },
  { id: "team", name: "Team Pulse", purpose: "A compact count of upcoming work and recent alerts.", icon: UsersRound },
];
export default function ProfileSettingsForm({ initialName, initialImage, canConnectDrive, driveConnected, initialPreferences }: { initialName: string; initialImage: string; canConnectDrive: boolean; driveConnected: boolean; initialPreferences: Partial<Prefs> }) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [image, setImage] = useState(initialImage);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [disconnectingDrive, setDisconnectingDrive] = useState(false);
  const [preferences, setPreferences] = useState<Prefs>({ ...defaults, ...initialPreferences });
  const [customizing, setCustomizing] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  function changePreference<K extends keyof Prefs>(key: K, value: Prefs[K]) {
    const next = { ...preferences, [key]: value }; setPreferences(next); applyAppearance(next);
  }
  async function savePreferences() {
    setSavingPreferences(true); setError(""); setNotice("");
    try { const response = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preferences }) }); const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error ?? "Unable to save customization."); setNotice("Your customization has been saved."); window.dispatchEvent(new CustomEvent("nexux-appearance", { detail: preferences })); window.NexuxNative?.refreshWorkspaceWidget?.(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save customization."); }
    finally { setSavingPreferences(false); }
  }

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setNotice("");
    if (file.size > MAX_IMAGE_BYTES) { setError("Choose an image smaller than 40 MiB."); event.target.value = ""; return; }
    if (!file.type.startsWith("image/")) { setError("Choose a valid image file."); event.target.value = ""; return; }
    setUploading(true);
    try {
      const body = new FormData(); body.set("image", file);
      const response = await fetch("/api/profile", { method: "PUT", body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.error ?? "Unable to upload your photo."); return; }
      setImage(data.image); setNotice("Profile photo updated."); router.refresh();
    } catch { setError("The photo upload could not reach the server."); }
    finally { setUploading(false); event.target.value = ""; }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      const response = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.error ?? "Unable to update your profile."); return; }
      setName(data.name ?? name); setNotice("Your profile name has been updated.");
    } catch { setError("The profile update could not reach the server."); }
    finally { setBusy(false); }
  }

  async function disconnectDrive() {
    setError(""); setNotice(""); setDisconnectingDrive(true);
    try {
      const response = await fetch("/api/profile/drive", { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.error ?? "Unable to disconnect Google Drive."); return; }
      setNotice("Organization Google Drive disconnected.");
      router.refresh();
    } catch { setError("The Drive disconnect request could not reach the server."); }
    finally { setDisconnectingDrive(false); }
  }

  return <form className="auth-card form-stack" style={{ maxWidth: 560, marginTop: 20 }} onSubmit={submit}>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {notice && <div className="success-banner" role="status"><Check size={14}/> {notice}</div>}
    <label htmlFor="profile-photo">Profile picture · maximum 40 MiB</label>
    <small>Profile photos are saved in your organization’s Google Drive account.</small>
    <input id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={upload} disabled={uploading} />
    {image && <img className={`profile-avatar border-${preferences.avatarBorder}`} src={image} alt="Profile picture preview" width={96} height={96} style={{ width: 96, height: 96, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--line)" }} />}
    {uploading && <small>Uploading photo…</small>}
    {canConnectDrive && <section className="form-stack" aria-label="Organization Google Drive" style={{ padding: 14, border: "1px solid var(--line)", borderRadius: 12 }}>
      <strong>Organization Google Drive</strong>
      <small>Only the Boss can connect or disconnect the company Drive. Staff can export session chats after it is connected; exports download as ZIP files and are also saved to this Drive.</small>
      {driveConnected ? <><span className="success-banner" role="status"><Check size={14}/> Connected</span><button type="button" className="secondary-button" style={{ width: "fit-content" }} disabled={disconnectingDrive} onClick={() => void disconnectDrive()}><Unplug size={15}/>{disconnectingDrive ? "Disconnecting…" : "Disconnect Google Drive"}</button></> : <><span role="status" style={{ color: "var(--muted)", fontSize: 13 }}>Disconnected</span><button type="button" className="secondary-button" style={{ width: "fit-content" }} onClick={() => void signIn("google", { callbackUrl: "/profile" }, { prompt: "consent select_account", access_type: "offline", scope: "openid email profile https://www.googleapis.com/auth/drive.file" })}>Connect organization Google Drive</button></>}
    </section>}
    <label htmlFor="profile-name">Display name</label>
    <input id="profile-name" required minLength={2} maxLength={100} value={name} onChange={event => { setName(event.target.value); setNotice(""); }} autoComplete="name" />
    <button className="primary-button" disabled={busy}><Save size={15}/>{busy ? "Saving…" : "Save profile"}</button>
    <section className="customize-panel" aria-label="Customize appearance">
      <div className="customize-heading"><div><div className="page-kicker">PERSONALIZE</div><strong>Customize workspace</strong><small>Saved to your account and shared across your signed-in devices.</small></div><button type="button" className="secondary-button customize-toggle" aria-expanded={customizing} onClick={() => setCustomizing(v => !v)}>{customizing ? "Close" : "Customize"}</button></div>
      {customizing && <div className="customize-grid">
        <section className="mini-phone-settings" aria-labelledby="mini-phone-title">
          <div className="mini-phone-heading"><strong id="mini-phone-title">Mini Phone Layouts</strong><small>Choose the compact home screen widget view for your phone.</small></div>
          <div className="mini-phone-options" role="group" aria-label="Mini Phone Layouts">
            {miniPhoneLayouts.map(({ id, name, purpose, icon: Icon }) => <button key={id} type="button" className={`mini-phone-option ${preferences.miniPhoneLayout === id ? "selected" : ""}`} aria-pressed={preferences.miniPhoneLayout === id} onClick={() => changePreference("miniPhoneLayout", id)}>
              <span className="mini-phone-option-title"><Icon size={15}/><strong>{name}</strong>{preferences.miniPhoneLayout === id && <Check size={14}/>}</span>
              <small>{purpose}</small>
            </button>)}
          </div>
          <small>Save customization to sync this choice to the Android home screen widget.</small>
        </section>
        <label>Theme<select value={preferences.theme} onChange={e => changePreference("theme", e.target.value)}>{themes.map(value => <option key={value} value={value}>{value === "system" ? "Default" : value.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase())}</option>)}</select><small>22 color themes</small></label>
        <label>Page layout<select value={preferences.layout} onChange={e => changePreference("layout", e.target.value)}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
        <label>Text font<select value={preferences.font} onChange={e => changePreference("font", e.target.value)}>{fonts.map(value => <option key={value} value={value}>{value === "infixo" ? "Infixo Lines (default)" : value.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase())}</option>)}</select><small>70+ font family choices with local system fallbacks</small></label>
        <label>Font style<select value={preferences.weight} onChange={e => changePreference("weight", e.target.value)}><option value="normal">Regular</option><option value="medium">Medium</option><option value="semibold">Semi bold</option><option value="bold">Bold</option><option value="black">Black</option></select></label>
        <label>Text emphasis<select value={preferences.emphasis} onChange={e => changePreference("emphasis", e.target.value)}>{["none","underline","overline","strike","uppercase","wide","shadow","glow"].map(value => <option key={value} value={value}>{value === "none" ? "None" : value.replace(/\b\w/g, c => c.toUpperCase())}</option>)}</select></label>
        <label>Font slant<select value={preferences.italic} onChange={e => changePreference("italic", e.target.value)}><option value="normal">Upright</option><option value="italic">Italic</option></select></label>
        <label>Profile picture border<select value={preferences.avatarBorder} onChange={e => changePreference("avatarBorder", e.target.value)}>{borders.map(value => <option key={value} value={value}>{value === "none" ? "None" : value.replace(/\b\w/g, c => c.toUpperCase())}</option>)}</select><small>14 frames, including animated and colored glows</small></label>
        <div className="customize-preview">{image ? <img className={`profile-avatar customize-avatar border-${preferences.avatarBorder}`} src={image} alt=""/> : <span className={`profile-avatar customize-avatar border-${preferences.avatarBorder}`}>{initialName.slice(0, 1).toUpperCase() || "U"}</span>}<span>Profile picture preview</span></div>
        <label className="speech-option"><span>Live speech typing <small>Optional laptop microphone input; recognized speech is typed into the message box.</small></span><input type="checkbox" checked={preferences.speechInput === "on"} onChange={e => changePreference("speechInput", e.target.checked ? "on" : "off")}/></label>
        {preferences.speechInput === "on" && <div className="speech-preview"><small role="status">Speech typing is enabled. Open Work on a laptop and use the microphone button beside the message field.</small></div>}
        <button type="button" className="primary-button customize-save" onClick={() => void savePreferences()} disabled={savingPreferences}><Save size={15}/>{savingPreferences ? "Saving…" : "Save customization"}</button>
      </div>}
    </section>
  </form>;
}
