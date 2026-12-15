import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";
import { createNotifications } from "@/lib/push-notifications";
import { syncWorkSessionToDrive } from "@/lib/sync-work-drive";

export async function POST(request: Request) {
  const auth = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({
    where: { id: auth.id },
    select: { id: true, name: true, status: true, companyId: true },
  });
  if (!user || user.status !== "ACTIVE" || !user.companyId) {
    return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  }

  let body: { replyToId?: unknown; body?: unknown };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const replyToId = typeof body.replyToId === "string" ? body.replyToId : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!replyToId || !text || text.length > 50000) {
    return NextResponse.json({ error: "A reply is required." }, { status: 400 });
  }

  const original = await prisma.workMessage.findFirst({
    where: {
      id: replyToId,
      authorId: { not: user.id },
      deletedAt: null,
      hiddenFor: { none: { userId: user.id } },
      session: {
        workspace: { companyId: user.companyId },
        members: { some: { userId: user.id } },
      },
    },
    select: { id: true, sessionId: true, session: { select: { members: { select: { userId: true } } } } },
  });
  if (!original) return NextResponse.json({ error: "Message is unavailable or you are not a session member." }, { status: 404 });

  const message = await prisma.workMessage.create({
    data: {
      sessionId: original.sessionId,
      authorId: user.id,
      authorName: user.name ?? "Team member",
      body: text,
      kind: "TEXT",
      replyToId: original.id,
    },
    select: { id: true, sessionId: true, body: true, kind: true, replyToId: true, createdAt: true },
  });
  const recipients = original.session.members.map(member => member.userId).filter(id => id !== user.id);
  if (recipients.length) {
    await prisma.workMessageReceipt.createMany({ data: recipients.map(userId => ({ messageId: message.id, userId })) });
  }
  const readAt = new Date();
  await Promise.all([
    prisma.notification.updateMany({ where: { userId: user.id, workMessageId: original.id, readAt: null }, data: { readAt } }),
    prisma.workMessageReceipt.updateMany({ where: { userId: user.id, messageId: original.id, readAt: null }, data: { readAt } }),
  ]);

  after(async () => {
    try { await syncWorkSessionToDrive(original.sessionId); }
    catch (error) { console.error("Work chat archive sync failed.", error); }
  });
  await createNotifications(recipients, {
    title: `${user.name ?? "Team member"} sent a message`,
    message: text.slice(0, 180),
    href: `/work?sessionId=${encodeURIComponent(original.sessionId)}&replyTo=${encodeURIComponent(message.id)}&reply=1`,
    category: "MESSAGE",
    replyToId: message.id,
    workMessageId: message.id,
  });
  return NextResponse.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
