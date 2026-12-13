import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";
import { createNotifications } from "@/lib/push-notifications";
import { companyDriveOwner, downloadGoogleDriveFile, makeGoogleDriveFileReadable, uploadGoogleDriveFile } from "@/lib/google-drive";
import { syncWorkSessionToDrive } from "@/lib/sync-work-drive";

function safeName(value: string) {
  return value.replace(/[\\/\0-\x1f]/g, "_").slice(0, 180) || "attachment";
}

export async function POST(request: Request, context: { params: Promise<{ messageId: string }> }) {
  const auth = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { id: true, name: true, email: true, role: true, status: true, companyId: true } });
  if (!user || user.status !== "ACTIVE" || !user.companyId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  const { messageId } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const targetSessionId = typeof body.targetSessionId === "string" ? body.targetSessionId : "";
  if (!targetSessionId) return NextResponse.json({ error: "Choose a destination session." }, { status: 400 });

  const source = await prisma.workMessage.findFirst({
    where: { id: messageId, session: { workspace: { companyId: user.companyId }, ...(user.role === "OWNER" ? {} : { members: { some: { userId: user.id } } }) } },
    include: { session: { select: { id: true } } },
  });
  if (!source || source.deletedAt) return NextResponse.json({ error: "This message is unavailable to forward." }, { status: 404 });
  const hidden = await prisma.workMessageHidden.findUnique({ where: { messageId_userId: { messageId, userId: user.id } }, select: { messageId: true } });
  if (hidden) return NextResponse.json({ error: "You deleted this message for yourself." }, { status: 404 });

  const destination = await prisma.workSession.findFirst({
    where: { id: targetSessionId, workspace: { companyId: user.companyId }, ...(user.role === "OWNER" ? {} : { members: { some: { userId: user.id } } }) },
    include: { workspace: { select: { name: true } }, members: { select: { userId: true, user: { select: { email: true } } } } },
  });
  if (!destination) return NextResponse.json({ error: "You cannot forward to that session." }, { status: 404 });

  let forwardedBody = source.body;
  try {
    if (source.kind === "FILE" || source.kind === "AUDIO") {
      const item = JSON.parse(source.body) as { path?: string; name?: string; mimeType?: string; size?: number; url?: string };
      const sourceFileId = item.path?.split("/").at(-1) ?? "";
      const sourcePathPrefix = `${user.companyId}/${source.sessionId}/`;
      const sourceUrl = item.url ? new URL(item.url) : null;
      if (!item.path?.startsWith(sourcePathPrefix) || !/^[A-Za-z0-9_-]+$/.test(sourceFileId) || !sourceUrl || sourceUrl.protocol !== "https:" || sourceUrl.hostname !== "drive.google.com" || sourceUrl.searchParams.get("id") !== sourceFileId) {
        return NextResponse.json({ error: "This attachment cannot be forwarded safely." }, { status: 409 });
      }
      const owner = await companyDriveOwner(user.companyId);
      const downloaded = await downloadGoogleDriveFile(owner.id, sourceFileId);
      const name = safeName(item.name ?? "attachment");
      const mimeType = item.mimeType ?? downloaded.mimeType;
      const filename = `nexux-work-${user.companyId}-${destination.id}-${Date.now()}-${name}`;
      const uploaded = await uploadGoogleDriveFile(owner.id, new File([downloaded.data], filename, { type: mimeType }), filename, { nexuxCompanyId: user.companyId, nexuxDataType: "work-media", nexuxSessionId: destination.id });
      const recipients = destination.members.map(member => member.user.email).filter(email => email.toLowerCase() !== owner.email.toLowerCase());
      await makeGoogleDriveFileReadable(uploaded.id, owner.id, [...new Set(recipients)]);
      forwardedBody = JSON.stringify({ ...item, path: `${user.companyId}/${destination.id}/${uploaded.id}`, mimeType, url: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(uploaded.id)}` });
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not forward this message." }, { status: 502 });
  }

  const forwarded = await prisma.workMessage.create({ data: { sessionId: destination.id, authorId: user.id, authorName: user.name ?? "Team member", body: forwardedBody, kind: source.kind, forwardedFromName: source.authorName } });
  const recipientIds = destination.members.map(member => member.userId).filter(id => id !== user.id);
  if (recipientIds.length) await prisma.workMessageReceipt.createMany({ data: recipientIds.map(userId => ({ messageId: forwarded.id, userId })) });
  const snippet = source.kind === "FILE" ? "Forwarded an attachment" : source.kind === "AUDIO" ? "Forwarded a voice message" : forwardedBody;
  if (recipientIds.length) await createNotifications(recipientIds, { title: `${user.name ?? "Team member"} forwarded a message`, message: snippet.slice(0, 180), href: `/work?sessionId=${encodeURIComponent(destination.id)}`, category: "MESSAGE", workMessageId: forwarded.id });
  let driveSynced = true;
  try { await syncWorkSessionToDrive(destination.id); } catch { driveSynced = false; }
  return NextResponse.json({ ok: true, driveSynced });
}
