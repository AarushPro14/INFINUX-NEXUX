import { NextResponse } from "next/server";
import { requireWorkspaceUser } from "@/lib/server-session";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: { id: true, role: true, status: true, companyId: true, preferences: true },
  });
  if (!user || user.status !== "ACTIVE" || !user.companyId) {
    return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  }

  const now = new Date();
  const [tasks, notifications, sessions] = await Promise.all([
    prisma.task.findMany({
      where: {
        companyId: user.companyId,
        status: "OPEN",
        scheduledAt: { gte: now },
        ...(user.role === "STAFF" ? { assigneeId: user.id } : {}),
      },
      select: { id: true, title: true, scheduledAt: true },
      orderBy: { scheduledAt: "asc" },
      take: 3,
    }),
    prisma.notification.findMany({
      where: { userId: user.id },
      select: { id: true, title: true, message: true, href: true, createdAt: true, readAt: true },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    prisma.workSession.findMany({
      where: {
        workspace: { companyId: user.companyId },
        ...(user.role === "STAFF" ? { members: { some: { userId: user.id } } } : {}),
      },
      select: {
        id: true,
        name: true,
        messages: {
          where: { hiddenFor: { none: { userId: user.id } } },
          select: { id: true, authorName: true, body: true, kind: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
  ]);
  return NextResponse.json({
    layout: (user.preferences as Record<string, unknown> | null)?.miniPhoneLayout ?? "daily",
    tasks,
    notifications,
    sessions,
  }, { headers: { "Cache-Control": "no-store" } });
}
