import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";
import { deleteGoogleDriveFiles, renameGoogleDriveFile } from "@/lib/google-drive";
import { syncWorkSessionToDrive } from "@/lib/sync-work-drive";

const EDIT_WINDOW_MS = 12 * 60 * 60 * 1000;
const DELETE_EVERYONE_WINDOW_MS = 48 * 60 * 60 * 1000;

function jsonError(error: string, status = 400) { return NextResponse.json({ error }, { status }); }

function attachmentId(body: string, companyId: string, sessionId: string) {
  try {
    const item = JSON.parse(body) as { path?: unknown; url?: unknown };
    const id = typeof item.path === "string" ? item.path.split("/").at(-1) ?? "" : "";
    const url = typeof item.url === "string" ? new URL(item.url, "https://local.invalid") : null;
    const driveUrl = url?.protocol === "https:" && url.hostname === "drive.google.com" && url.searchParams.get("id") === id;
    const audioUrl = url?.origin === "https://local.invalid" && url.pathname === "/api/work/media" && url.searchParams.get("sessionId") === sessionId && url.searchParams.get("fileId") === id;
    if (typeof item.path !== "string" || !item.path.startsWith(`${companyId}/${sessionId}/`) || !/^[A-Za-z0-9_-]+$/.test(id) || (!driveUrl && !audioUrl)) return null;
    return id;
  } catch { return null; }
}

async function currentUser() {
  const auth = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { id: true, name: true, role: true, status: true, companyId: true } });
  if (!user || user.status !== "ACTIVE" || !user.companyId) return null;
  return user;
}

async function findAccessibleMessage(messageId: string, user: { id: string; role: string; companyId: string | null }) {
  return prisma.workMessage.findFirst({
    where: {
      id: messageId,
      session: { workspace: { companyId: user.companyId! }, ...(user.role === "OWNER" ? {} : { members: { some: { userId: user.id } } }) },
    },
    include: { session: { select: { id: true, workspaceId: true } } },
  });
}

async function syncArchive(sessionId: string) {
  try { await syncWorkSessionToDrive(sessionId); return true; }
  catch { return false; }
}

export async function PATCH(request: Request, context: { params: Promise<{ messageId: string }> }) {
  const user = await currentUser();
  if (!user) return jsonError("Active workspace access required.", 403);
  const { messageId } = await context.params;
  const message = await findAccessibleMessage(messageId, user);
  if (!message) return jsonError("Message not found or you are not invited to its session.", 404);

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return jsonError("Invalid request."); }
  const action = body.action;

  if (action === "delete-for-me") {
    await prisma.workMessageHidden.upsert({
      where: { messageId_userId: { messageId, userId: user.id } },
      create: { messageId, userId: user.id },
      update: {},
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "edit") {
    if (message.authorId !== user.id) return jsonError("You can only edit your own messages.", 403);
    if (message.deletedAt) return jsonError("A deleted message cannot be edited.", 409);
    if (Date.now() > message.createdAt.getTime() + EDIT_WINDOW_MS) return jsonError("Messages can only be edited for 12 hours after sending.", 403);
    let updatedBody: string;
    if (message.kind === "FILE" || message.kind === "AUDIO") {
      const name = typeof body.name === "string" ? body.name.trim().replace(/[\\/\0-\x1f]/g, "_") : "";
      if (!name || name.length > 180) return jsonError("Enter an attachment name up to 180 characters.");
      let item: Record<string, unknown>;
      try { item = JSON.parse(message.body) as Record<string, unknown>; }
      catch { return jsonError("This attachment cannot be edited.", 409); }
      const id = attachmentId(message.body, user.companyId!, message.sessionId);
      if (!id) return jsonError("This attachment cannot be identified safely.", 409);
      const drive = await prisma.googleDriveConnection.findUnique({ where: { companyId: user.companyId! }, select: { userId: true } });
      if (!drive) return jsonError("The organization Drive is disconnected.", 409);
      try { await renameGoogleDriveFile(drive.userId, id, name); }
      catch (error) { return jsonError(error instanceof Error ? error.message : "Could not rename this attachment.", 502); }
      updatedBody = JSON.stringify({ ...item, name });
    } else {
      const text = typeof body.body === "string" ? body.body.trim() : "";
      if (!text || text.length > 50_000) return jsonError("Message must contain 1–50,000 characters.");
      updatedBody = text;
    }
    const now = new Date();
    const result = await prisma.workMessage.updateMany({
      where: { id: messageId, authorId: user.id, deletedAt: null, createdAt: { gte: new Date(now.getTime() - EDIT_WINDOW_MS) } },
      data: { body: updatedBody, editedAt: now },
    });
    if (!result.count) return jsonError("The message is no longer editable.", 409);
    after(async () => { await syncArchive(message.sessionId); });
    return NextResponse.json({ ok: true, editedAt: now, driveSyncScheduled: true });
  }

  if (action === "delete-for-everyone") {
    if (message.authorId !== user.id) return jsonError("You can only delete your own message for everyone.", 403);
    if (message.deletedAt) return jsonError("This message was already deleted for everyone.", 409);
    if (Date.now() > message.createdAt.getTime() + DELETE_EVERYONE_WINDOW_MS) return jsonError("Delete for everyone is available for 2 days after sending.", 403);
    if (message.kind === "FILE" || message.kind === "AUDIO") {
      const id = attachmentId(message.body, user.companyId!, message.sessionId);
      if (!id) return jsonError("This attachment cannot be identified safely; it was not deleted.", 409);
      const drive = await prisma.googleDriveConnection.findUnique({ where: { companyId: user.companyId! }, select: { userId: true } });
      if (!drive) return jsonError("The organization Drive is disconnected; the attachment was not deleted.", 409);
      try { await deleteGoogleDriveFiles(drive.userId, [id]); }
      catch (error) { return jsonError(error instanceof Error ? error.message : "Could not delete the attachment.", 502); }
    }
    const now = new Date();
    const result = await prisma.workMessage.updateMany({
      where: { id: messageId, authorId: user.id, deletedAt: null, createdAt: { gte: new Date(now.getTime() - DELETE_EVERYONE_WINDOW_MS) } },
      data: { body: "", kind: "DELETED", deletedAt: now, deletedByName: user.name ?? message.authorName },
    });
    if (!result.count) return jsonError("The message is no longer eligible for deletion.", 409);
    await prisma.notification.deleteMany({ where: { workMessageId: messageId } });
    after(async () => { await syncArchive(message.sessionId); });
    return NextResponse.json({ ok: true, driveSyncScheduled: true });
  }

  return jsonError("Unknown message action.");
}
