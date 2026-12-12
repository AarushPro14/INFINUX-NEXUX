import { redirect } from "next/navigation";
import { ArrowLeft, Database, Download, FileAudio, FileImage, FileText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";

type FileInfo = { name?: string; mimeType?: string; size?: number; url?: string | null };

function readFile(body: string): FileInfo | null {
  try {
    const item = JSON.parse(body) as FileInfo;
    if (!item.name || !item.mimeType) return null;
    const url = item.url && /^https:\/\/drive\.google\.com\//.test(item.url) ? item.url : null;
    return { ...item, url };
  } catch { return null; }
}

function formatSize(size = 0) {
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export default async function StoragePage() {
  const auth = await requireWorkspaceUser();
  if (auth.status !== "ACTIVE" || !auth.companyId) redirect("/continue");
  const [entries, sessions] = await Promise.all([
    prisma.workMessage.findMany({
      where: { kind: { in: ["FILE", "AUDIO"] }, session: { workspace: { companyId: auth.companyId }, ...(auth.role === "OWNER" ? {} : { members: { some: { userId: auth.id } } }) } },
      select: { id: true, authorName: true, body: true, createdAt: true, session: { select: { name: true, workspace: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.workSession.findMany({
      where: { workspace: { companyId: auth.companyId }, ...(auth.role === "OWNER" ? {} : { members: { some: { userId: auth.id } } }) },
      select: { id: true, name: true, driveArchiveFileId: true, workspace: { select: { name: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const files = entries.flatMap(entry => {
    const file = readFile(entry.body);
    return file ? [{ ...file, id: entry.id, author: entry.authorName, sentAt: entry.createdAt, session: entry.session.name, workspace: entry.session.workspace.name }] : [];
  });
  const archives = sessions.filter(session => session.driveArchiveFileId).map(session => ({ ...session, lastMessageAt: session.messages[0]?.createdAt ?? null }));

  return <main className="app-shell"><div className="site-grid"/><section className="page-container" style={{ maxWidth: 1120 }}>
    <a href="/work" className="back-link" style={{ display: "inline-flex", marginBottom: 22 }}><ArrowLeft size={15}/> Back to team hub</a>
    <div className="page-kicker">GOOGLE DRIVE · TEAM FILES</div><h1 className="section-title">Data storage</h1>
    <p className="section-copy">Files shared in sessions and exported chats are saved in the organization Boss’s Google Drive. This list shows media files with their message details.</p>
    <div className="status-panel" style={{ margin: "22px 0" }}><Database size={17} style={{ verticalAlign: "-3px", marginRight: 8 }}/> {files.length} shared media {files.length === 1 ? "item" : "items"} · {archives.length} Drive chat {archives.length === 1 ? "archive" : "archives"}.</div>
    <h2 className="section-title" style={{ fontSize: 22, marginTop: 28 }}>Chat archives</h2><p className="section-copy">Text messages, emoji, links, and file references are mirrored to JSON in the organization Drive.</p>
    {archives.length === 0 ? <div className="auth-card" style={{ marginTop: 16 }}><p>No Drive chat archives yet. The archive is created the next time someone sends a message in a session.</p></div> : <div className="auth-card" style={{ overflowX: "auto", padding: 8, marginTop: 16 }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}><thead><tr>{["Chat / session", "Workspace", "Last message", "Drive archive"].map(label => <th key={label} style={{ padding: 12, textAlign: "left", color: "var(--muted)", borderBottom: "1px solid var(--line)" }}>{label}</th>)}</tr></thead><tbody>{archives.map(archive => <tr key={archive.id}><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{archive.name}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{archive.workspace.name}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{archive.lastMessageAt?.toLocaleString() ?? "No messages"}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}><a href={`https://drive.google.com/file/d/${encodeURIComponent(archive.driveArchiveFileId!)}/view`} target="_blank" rel="noopener noreferrer">Open JSON</a></td></tr>)}</tbody></table></div>}
    <h2 className="section-title" style={{ fontSize: 22, marginTop: 32 }}>Shared files</h2>
    {files.length === 0 ? <div className="auth-card"><strong>No shared files yet</strong><p>When a member shares a file or voice note in a session, its Drive link and message details will appear here.</p></div> : <div className="auth-card" style={{ overflowX: "auto", padding: 8 }}><table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}><thead><tr>{["File", "Chat", "Session", "Workspace", "Sent by", "Date & time", "Size", "Drive"].map(label => <th key={label} style={{ padding: 12, textAlign: "left", color: "var(--muted)", borderBottom: "1px solid var(--line)" }}>{label}</th>)}</tr></thead><tbody>{files.map(file => { const Icon = file.mimeType?.startsWith("image/") ? FileImage : file.mimeType?.startsWith("audio/") ? FileAudio : FileText; return <tr key={file.id}><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}><Icon size={16} style={{ verticalAlign: "-3px", marginRight: 8 }}/>{file.name}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{file.session}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{file.session}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{file.workspace}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{file.author}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{file.sentAt.toLocaleString()}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{formatSize(file.size)}</td><td style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>{file.url ? <a href={file.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${file.name} in Google Drive`}><Download size={16}/></a> : <span>Unavailable</span>}</td></tr>; })}</tbody></table></div>}
  </section></main>;
}
