import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";
import { createZip } from "@/lib/zip";
import { companyDriveOwner, makeGoogleDriveFileReadable, uploadGoogleDriveFile } from "@/lib/google-drive";
import { syncWorkSessionToDrive } from "@/lib/sync-work-drive";

export const runtime = "nodejs";

function safeName(value: string) {
  return value.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 64) || "chat";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function messageHtml(value: string) {
  const chunks = value.split(/(https?:\/\/[^\s]+)/g);
  return chunks.map(chunk => /^https?:\/\//.test(chunk) ? `<a href="${escapeHtml(chunk)}">${escapeHtml(chunk)}</a>` : escapeHtml(chunk)).join("").replace(/\r?\n/g, "<br>");
}

export async function GET(_request: Request, context: { params: Promise<{ sessionId: string }> }) {
  const auth = await requireWorkspaceUser();
  if (auth.status !== "ACTIVE" || !auth.companyId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  const { sessionId } = await context.params;
  const session = await prisma.workSession.findFirst({
    where: { id: sessionId, workspace: { companyId: auth.companyId }, ...(auth.role === "OWNER" ? {} : { members: { some: { userId: auth.id } } }) },
    include: { workspace: { select: { name: true, companyId: true, company: { select: { name: true } } } }, members: { select: { user: { select: { email: true } } } }, messages: { where: { hiddenFor: { none: { userId: auth.id } } }, orderBy: { createdAt: "asc" }, select: { authorName: true, body: true, kind: true, createdAt: true, editedAt: true, deletedAt: true, deletedByName: true, forwardedFromName: true } } },
  });
  if (!session) return NextResponse.json({ error: "Session not found or you are not invited." }, { status: 404 });
  try { await syncWorkSessionToDrive(session.id); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not sync this chat to Google Drive." }, { status: 502 }); }

  const messages = session.messages.filter(message => !["FILE", "AUDIO"].includes(message.kind)).map(message => ({
    author: message.authorName,
    kind: message.kind,
    sentAt: message.createdAt.toISOString(),
    editedAt: message.editedAt?.toISOString() ?? null,
    forwardedFrom: message.forwardedFromName,
    text: message.deletedAt ? `This message was deleted by ${message.deletedByName ?? message.authorName}.` : message.body,
  }));
  const title = `${session.workspace.name} / ${session.name}`;
  const lines = messages.map(message => `[${new Date(message.sentAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" })} UTC] ${message.author}: ${message.text}`);
  const htmlMessages = messages.map(message => `<article><header><strong>${escapeHtml(message.author)}</strong><time datetime="${message.sentAt}">${escapeHtml(new Date(message.sentAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" }) + " UTC")}</time></header><p>${messageHtml(message.text)}</p></article>`).join("\n");
  const files = [
    { name: "chat.txt", content: `${title}\n${session.workspace.company.name}\n\n${lines.join("\n\n")}\n` },
    { name: "chat.md", content: `# ${title}\n\nOrganization: ${session.workspace.company.name}\n\n${messages.map(message => `### ${message.author} · ${new Date(message.sentAt).toISOString()}\n\n${message.text}`).join("\n\n---\n\n")}\n` },
    { name: "chat.html", content: `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:16px system-ui;max-width:900px;margin:40px auto;padding:0 20px;color:#18242b}article{border-bottom:1px solid #ddd;padding:12px 0}header{display:flex;gap:14px;color:#52616a}time{font-size:.85em}p{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#087b91}</style><h1>${escapeHtml(title)}</h1><p>${escapeHtml(session.workspace.company.name)}</p>${htmlMessages}</html>` },
    { name: "chat.json", content: JSON.stringify({ organization: session.workspace.company.name, workspace: session.workspace.name, session: session.name, exportedAt: new Date().toISOString(), contents: "Text messages only. File and audio messages are omitted.", messages }, null, 2) },
  ];
  const archive = createZip(files);
  const driveName = `${safeName(session.workspace.name)}-${safeName(session.name)}-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
  try {
    const owner = await companyDriveOwner(session.workspace.companyId);
    const stored = await uploadGoogleDriveFile(owner.id, new File([new Uint8Array(archive)], driveName, { type: "application/zip" }), driveName, { nexuxCompanyId: session.workspace.companyId, nexuxDataType: "chat-export", nexuxSessionId: session.id });
    const recipients = session.members.map(member => member.user.email).filter(email => email.toLowerCase() !== owner.email.toLowerCase());
    await makeGoogleDriveFileReadable(stored.id, owner.id, [...new Set(recipients)]);
  }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save the chat archive to Google Drive." }, { status: 502 }); }
  return new NextResponse(new Uint8Array(archive), {
    status: 200,
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${safeName(session.name)}-chat.zip"`, "Content-Length": String(archive.length), "Cache-Control": "no-store" },
  });
}
