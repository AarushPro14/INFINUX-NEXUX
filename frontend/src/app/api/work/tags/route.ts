import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";

export async function PATCH(request: Request) {
  const auth = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { id: true, role: true, status: true, companyId: true } });
  if (!user || user.status !== "ACTIVE" || !user.companyId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const targetUserId = typeof body.userId === "string" ? body.userId : "";
  const scope = body.scope === "session" ? "session" : body.scope === "workspace" ? "workspace" : null;
  const tag = typeof body.tag === "string" ? body.tag.trim() : "";
  if (!workspaceId || !targetUserId || !scope || tag.length > 32 || (scope === "session" && !sessionId)) {
    return NextResponse.json({ error: "Choose a workspace or session member and enter a tag up to 32 characters." }, { status: 400 });
  }
  if (user.role !== "OWNER" && targetUserId !== user.id) return NextResponse.json({ error: "You can only change your own member tag." }, { status: 403 });

  const workspace = await prisma.workWorkspace.findFirst({ where: { id: workspaceId, companyId: user.companyId }, select: { id: true } });
  const target = await prisma.user.findFirst({ where: { id: targetUserId, companyId: user.companyId, status: "ACTIVE" }, select: { id: true, role: true } });
  if (!workspace || !target) return NextResponse.json({ error: "Workspace member not found." }, { status: 404 });

  if (scope === "workspace") {
    const membership = await prisma.workSessionMember.findFirst({ where: { userId: target.id, session: { workspaceId } }, select: { userId: true } });
    if (!membership && target.role !== "OWNER") return NextResponse.json({ error: "This person is not a member of the workspace." }, { status: 404 });
    await prisma.workWorkspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId, userId: target.id } },
      create: { workspaceId, userId: target.id, tag: tag || null },
      update: { tag: tag || null },
    });
  } else {
    const session = await prisma.workSession.findFirst({ where: { id: sessionId, workspaceId, ...(target.role === "OWNER" ? {} : { members: { some: { userId: target.id } } }) }, select: { id: true } });
    if (!session) return NextResponse.json({ error: "This person is not a member of the session." }, { status: 404 });
    const membership = await prisma.workSessionMember.findUnique({ where: { sessionId_userId: { sessionId, userId: target.id } }, select: { sessionId: true } });
    if (!membership) return NextResponse.json({ error: "This person is not a member of the session." }, { status: 404 });
    await prisma.workSessionMember.update({ where: { sessionId_userId: { sessionId, userId: target.id } }, data: { memberTag: tag || null } });
  }
  return NextResponse.json({ ok: true, tag: tag || null });
}
