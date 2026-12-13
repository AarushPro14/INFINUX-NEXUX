import { createHash, timingSafeEqual } from "node:crypto";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions, isOwnerEmail } from "@/lib/auth";
import { hasEntryAccess } from "@/lib/gate";
import { prisma } from "@/lib/prisma";
import { deleteGoogleDriveFiles, listGoogleDriveFiles } from "@/lib/google-drive";

const CONFIRMATION = "CLEAR ALL CHATS";
const DRIVE_COMPANY_PROPERTY = "nexuxCompanyId";

function safeName(value: string) {
  return value.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 64) || "chat";
}

function escapeDriveQuery(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function messageFileId(body: string, companyId: string, sessionId: string) {
  try {
    const item = JSON.parse(body) as { path?: unknown; url?: unknown };
    if (typeof item.path === "string" && item.path.startsWith(`${companyId}/${sessionId}/`)) {
      const id = item.path.split("/").at(-1) ?? "";
      if (/^[A-Za-z0-9_-]+$/.test(id)) return id;
    }
    if (typeof item.url === "string") {
      const url = new URL(item.url);
      const id = url.searchParams.get("id") ?? "";
      if (url.protocol === "https:" && url.hostname === "drive.google.com" && /^[A-Za-z0-9_-]+$/.test(id)) return id;
    }
  } catch {
    return null;
  }
  return null;
}

export async function POST(request: Request) {
  if (!(await hasEntryAccess())) return NextResponse.json({ error: "Workspace access required." }, { status: 403 });
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const owner = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, email: true, role: true, status: true, companyId: true } });
  if (!owner || owner.role !== "OWNER" || owner.status !== "ACTIVE" || !owner.companyId || !isOwnerEmail(owner.email)) {
    return NextResponse.json({ error: "Authorized active Boss access required." }, { status: 403 });
  }

  let body: { entrySecret?: unknown; confirmation?: unknown };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const supplied = typeof body.entrySecret === "string" ? body.entrySecret : "";
  const expected = process.env.NEXUX_ENTRY_SECRET ?? "";
  const suppliedHash = createHash("sha256").update(supplied).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  if (!expected || !timingSafeEqual(suppliedHash, expectedHash)) return NextResponse.json({ error: "The workspace entry secret was not accepted." }, { status: 401 });
  if (body.confirmation !== CONFIRMATION) return NextResponse.json({ error: `Type ${CONFIRMATION} to confirm.` }, { status: 400 });

  const chats = await prisma.workSession.findMany({
    where: { workspace: { companyId: owner.companyId } },
    select: { id: true, name: true, driveArchiveFileId: true, workspace: { select: { name: true } }, messages: { select: { id: true, body: true, kind: true } } },
  });
  const driveConnection = await prisma.googleDriveConnection.findUnique({ where: { companyId: owner.companyId }, select: { userId: true } });
  if (!driveConnection) return NextResponse.json({ error: "Connect the organization Google Drive before clearing chat data so the stored media can be deleted too." }, { status: 409 });
  const fileIds = new Set<string>();
  const messages = chats.flatMap(chat => chat.messages);
  for (const chat of chats) {
    if (chat.driveArchiveFileId) fileIds.add(chat.driveArchiveFileId);
    for (const message of chat.messages) {
      if (message.kind === "FILE" || message.kind === "AUDIO") {
        const id = messageFileId(message.body, owner.companyId, chat.id);
        if (id) fileIds.add(id);
      }
    }
  }

  try {
    // Find tagged uploads and legacy files from before company tags were added.
    const clauses = [
      `appProperties has { key='${DRIVE_COMPANY_PROPERTY}' and value='${escapeDriveQuery(owner.companyId)}' }`,
      `name contains 'nexux-work-${escapeDriveQuery(owner.companyId)}-'`,
      ...chats.map(chat => `name = 'nexux-chat-${escapeDriveQuery(chat.id)}.json'`),
      ...chats.map(chat => `name contains '${escapeDriveQuery(`${safeName(chat.workspace.name)}-${safeName(chat.name)}-`)}'`),
    ];
    const listed = [];
    for (let offset = 0; offset < clauses.length; offset += 20) {
      const batch = clauses.slice(offset, offset + 20);
      listed.push(...await listGoogleDriveFiles(driveConnection.userId, `trashed = false and (${batch.join(" or ")})`));
    }
    const legacyExportPrefixes = chats.map(chat => `${safeName(chat.workspace.name)}-${safeName(chat.name)}-`);
    for (const file of listed) {
      const taggedForCompany = file.appProperties?.[DRIVE_COMPANY_PROPERTY] === owner.companyId;
      const legacyMedia = file.name.startsWith(`nexux-work-${owner.companyId}-`);
      const legacyArchive = chats.some(chat => file.name === `nexux-chat-${chat.id}.json`);
      const legacyExport = file.mimeType === "application/zip" && legacyExportPrefixes.some(prefix => {
        if (!file.name.startsWith(prefix)) return false;
        return /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.zip$/.test(file.name.slice(prefix.length));
      });
      if (taggedForCompany || legacyMedia || legacyArchive || legacyExport) fileIds.add(file.id);
    }

    const deletedDriveFiles = await deleteGoogleDriveFiles(driveConnection.userId, [...fileIds]);
    let removedChats: number;
    try {
      removedChats = await prisma.$transaction(async tx => {
        if (messages.length) {
          await tx.notification.deleteMany({ where: { workMessageId: { in: messages.map(message => message.id) } } });
        }
        const result = await tx.workSession.deleteMany({ where: { workspace: { companyId: owner.companyId! } } });
        return result.count;
      });
    } catch {
      return NextResponse.json({ error: "Google Drive chat files were deleted, but the chat records could not be cleared. Retry the clear action to finish; the remaining record cleanup is safe to repeat." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, removed: { chats: removedChats, messages: messages.length, driveFiles: deletedDriveFiles } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to clear company chats." }, { status: 502 });
  }
}
