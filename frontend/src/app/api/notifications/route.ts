import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasEntryAccess } from "@/lib/gate";
import { prisma } from "@/lib/prisma";

async function currentUserId() {
  if (!(await hasEntryAccess())) return null;
  const session = await getServerSession(authOptions);
  return session?.user?.id ?? null;
}

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return NextResponse.json({ notifications, unreadCount });
}

export async function PATCH(request: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const readAt = new Date();
  if (body.all === true) {
    const unread = await prisma.notification.findMany({ where: { userId, readAt: null }, select: { workMessageId: true } });
    const messageIds = [...new Set(unread.map(item => item.workMessageId).filter((id): id is string => Boolean(id)))];
    await prisma.$transaction([
      prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt } }),
      ...(messageIds.length ? [prisma.workMessageReceipt.updateMany({ where: { userId, messageId: { in: messageIds }, readAt: null }, data: { readAt } })] : []),
    ]);
  } else if (typeof body.id === "string") {
    const notification = await prisma.notification.findFirst({ where: { id: body.id, userId }, select: { workMessageId: true } });
    await prisma.$transaction([
      prisma.notification.updateMany({ where: { id: body.id, userId, readAt: null }, data: { readAt } }),
      ...(notification?.workMessageId ? [prisma.workMessageReceipt.updateMany({ where: { userId, messageId: notification.workMessageId, readAt: null }, data: { readAt } })] : []),
    ]);
  } else {
    return NextResponse.json({ error: "Choose a notification to mark as read." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
