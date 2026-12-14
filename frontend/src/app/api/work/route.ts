import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";
import { createNotifications } from "@/lib/push-notifications";
import { syncWorkSessionToDrive } from "@/lib/sync-work-drive";

async function activeUser() {
  const session = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({ where: { id: session.id }, select: { id: true, name: true, role: true, status: true, companyId: true } });
  if (!user || user.status !== "ACTIVE" || !user.companyId) return null;
  return user;
}
function fail(error: string, status = 400) { return NextResponse.json({ error }, { status }); }

export async function GET(request: Request) {
  const user = await activeUser();
  if (!user) return fail("Active workspace access required.", 403);
  const readSessionId = new URL(request.url).searchParams.get("readSessionId");
  const workspaces = await prisma.workWorkspace.findMany({
    where: { companyId: user.companyId! },
    include: {
      memberTags: { select: { userId: true, tag: true } },
      sessions: {
        where: user.role === "OWNER" ? {} : { members: { some: { userId: user.id } } },
        include: {
          members: { include: { user: { select: { id: true, name: true, image: true } } } },
          messages: {
            where: { hiddenFor: { none: { userId: user.id } } },
            orderBy: { createdAt: "desc" }, take: 50,
            include: { replyTo: { select: { id: true, authorName: true, body: true, deletedAt: true, hiddenFor: { where: { userId: user.id }, select: { messageId: true } } } } },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  const messageRefs = workspaces.flatMap(workspace => workspace.sessions.flatMap(session => session.messages.map(message => ({ id: message.id, sessionId: session.id }))));
  const messageIds = messageRefs.map(message => message.id);
  const authorIds = [...new Set(workspaces.flatMap(workspace => workspace.sessions.flatMap(session => session.messages.map(message => message.authorId))))];
  const authors = authorIds.length ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, image: true } }) : [];
  const authorsById = new Map(authors.map(author => [author.id, author]));
  const now = new Date();
  if (messageIds.length) {
    await prisma.workMessageReceipt.updateMany({ where: { userId: user.id, messageId: { in: messageIds }, deliveredAt: null }, data: { deliveredAt: now } });
    if (readSessionId && workspaces.some(workspace => workspace.sessions.some(session => session.id === readSessionId))) {
      const visibleMessageIds = messageRefs.filter(message => message.sessionId === readSessionId).map(message => message.id);
      if (visibleMessageIds.length) await prisma.workMessageReceipt.updateMany({ where: { userId: user.id, messageId: { in: visibleMessageIds }, readAt: null }, data: { readAt: now } });
    }
  }
  const receipts = messageIds.length ? await prisma.workMessageReceipt.findMany({ where: { messageId: { in: messageIds } }, select: { messageId: true, userId: true, deliveredAt: true, readAt: true } }) : [];
  const receiptsByMessage = new Map<string, { recipientCount: number; deliveredCount: number; readCount: number }>();
  for (const receipt of receipts) {
    const counts = receiptsByMessage.get(receipt.messageId) ?? { recipientCount: 0, deliveredCount: 0, readCount: 0 };
    counts.recipientCount++;
    if (receipt.deliveredAt) counts.deliveredCount++;
    if (receipt.readAt) counts.readCount++;
    receiptsByMessage.set(receipt.messageId, counts);
  }
  const result = await Promise.all(workspaces.map(async workspace => {
    const sessions = await Promise.all(workspace.sessions.map(async session => {
      const workspaceTags = new Map(workspace.memberTags.map(member => [member.userId, member.tag]));
      const sessionTags = new Map(session.members.map(member => [member.userId, member.memberTag]));
      const messages = await Promise.all([...session.messages].reverse().map(async message => ({
        id: message.id,
        authorId: message.authorId,
        authorName: message.authorName,
        authorImage: authorsById.get(message.authorId)?.image ?? null,
        authorTag: sessionTags.get(message.authorId) ?? workspaceTags.get(message.authorId) ?? null,
        body: message.body,
        kind: message.kind,
        editedAt: message.editedAt,
        deletedAt: message.deletedAt,
        deletedByName: message.deletedByName,
        forwardedFromName: message.forwardedFromName,
        replyTo: message.replyTo ? { id: message.replyTo.id, authorName: message.replyTo.authorName, body: message.replyTo.hiddenFor.length ? "Message unavailable" : message.replyTo.body, deletedAt: message.replyTo.deletedAt } : null,
        createdAt: message.createdAt,
        ...(message.authorId === user.id ? receiptsByMessage.get(message.id) ?? { recipientCount: 0, deliveredCount: 0, readCount: 0 } : {}),
      })));
      return { id: session.id, name: session.name, members: session.members.map(member => ({ id: member.user.id, name: member.user.name, image: member.user.image, tag: member.memberTag ?? workspaceTags.get(member.user.id) ?? null, sessionTag: member.memberTag, workspaceTag: workspaceTags.get(member.user.id) ?? null })), messages };
    }));
    return { id: workspace.id, name: workspace.name, key: workspace.workspaceKey, memberTags: workspace.memberTags, sessions };
  }));
  return NextResponse.json({ workspaces: result });
}

export async function POST(request: Request) {
  const user = await activeUser();
  if (!user || user.role !== "OWNER") return fail("Only the Boss can create workspaces.", 403);
  let body: Record<string, unknown>; try { body = await request.json(); } catch { return fail("Invalid request."); }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const key = typeof body.key === "string" ? body.key.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (name.length < 2 || name.length > 100 || !/^[a-zA-Z0-9_-]{3,40}$/.test(key) || password.length < 8 || password.length > 128) return fail("Enter a workspace name, an ID with 3–40 letters or numbers, and a password with at least 8 characters.");
  try { const workspace = await prisma.workWorkspace.create({ data: { name, workspaceKey: key, passwordHash: await bcrypt.hash(password, 12), companyId: user.companyId! } }); return NextResponse.json({ workspace: { id: workspace.id, name, key, sessions: [] } }, { status: 201 }); } catch { return fail("That workspace ID is already in use.", 409); }
}

export async function PATCH(request: Request) {
  const user = await activeUser();
  if (!user || user.role !== "OWNER") return fail("Only the Boss can create sessions.", 403);
  let body: Record<string, unknown>; try { body = await request.json(); } catch { return fail("Invalid request."); }
  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const raw = Array.isArray(body.staffIds) ? body.staffIds.filter((id): id is string => typeof id === "string") : [];
  if (name.length < 2 || name.length > 100) return fail("Session name must have 2–100 characters.");
  const workspace = await prisma.workWorkspace.findFirst({ where: { id: workspaceId, companyId: user.companyId! }, select: { id: true, name: true } });
  if (!workspace) return fail("Workspace not found.", 404);
  const eligible = await prisma.user.findMany({ where: { id: { in: raw }, companyId: user.companyId!, role: "STAFF", status: "ACTIVE" }, select: { id: true } });
  const staff = raw.length ? eligible : await prisma.user.findMany({ where: { companyId: user.companyId!, role: "STAFF", status: "ACTIVE" }, select: { id: true } });
  const session = await prisma.workSession.create({ data: { name, workspaceId, members: { create: [{ userId: user.id }, ...staff.map(s => ({ userId: s.id }))] } }, include: { members: { include: { user: { select: { id: true, name: true } } } } } });
  await prisma.workWorkspaceMember.createMany({ data: [{ workspaceId, userId: user.id }, ...staff.map(member => ({ workspaceId, userId: member.id }))], skipDuplicates: true });
  await createNotifications(staff.map(member => member.id), { title: "You’ve been invited to a work session", message: `${user.name ?? "Your Boss"} added you to ${name} in ${workspace.name}.`, href: `/work?sessionId=${encodeURIComponent(session.id)}`, category: "UPDATE" });
  return NextResponse.json({ session: { id: session.id, name, members: session.members.map(m => ({ id: m.user.id, name: m.user.name })), messages: [] } }, { status: 201 });
}

export async function PUT(request: Request) {
  const user = await activeUser();
  if (!user) return fail("Active workspace access required.", 403);
  let body: Record<string, unknown>; try { body = await request.json(); } catch { return fail("Invalid request."); }
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  const kind = typeof body.kind === "string" && ["TEXT", "LINK", "LOCATION", "FILE", "AUDIO", "ACTION"].includes(body.kind) ? body.kind : "TEXT";
  const replyToId = typeof body.replyToId === "string" ? body.replyToId : null;
  const session = await prisma.workSession.findFirst({ where: { id: sessionId, workspace: { companyId: user.companyId! }, ...(user.role === "OWNER" ? {} : { members: { some: { userId: user.id } } }) }, select: { id: true, members: { select: { userId: true } } } });
  if (!session) return fail("Session not found or you are not invited.", 404);
  if (!text || text.length > 50000) return fail("Message must contain 1–50,000 characters.");
  if ((kind === "FILE" || kind === "AUDIO") && (() => { try { const item = JSON.parse(text) as { path?: string; url?: string }; const fileId = item.path?.split("/").at(-1); const url = item.url ? new URL(item.url, request.url) : null; const driveUrl = url?.protocol === "https:" && url.hostname === "drive.google.com" && url.searchParams.get("id") === fileId; const audioUrl = kind === "AUDIO" && url?.origin === new URL(request.url).origin && url.pathname === "/api/work/media" && url.searchParams.get("sessionId") === sessionId && url.searchParams.get("fileId") === fileId; return !item.path || !item.path.startsWith(`${user.companyId}/${sessionId}/`) || !fileId || (!driveUrl && !audioUrl); } catch { return true; } })()) return fail("Upload an attachment to this session before sharing it.");
  if (replyToId) {
    const original = await prisma.workMessage.findFirst({ where: { id: replyToId, sessionId }, select: { id: true } });
    if (!original) return fail("The message you are replying to is no longer available.", 404);
  }
  const message = await prisma.workMessage.create({ data: { sessionId, authorId: user.id, authorName: user.name ?? "Team member", body: text, kind, replyToId }, include: { replyTo: { select: { id: true, authorName: true, body: true } } } });
  let driveSynced = true;
  let driveError: string | undefined;
  try { await syncWorkSessionToDrive(session.id); }
  catch (error) { driveSynced = false; driveError = error instanceof Error ? error.message : "Google Drive could not sync this chat."; }
  const recipientIds = session.members.map(member => member.userId).filter(id => id !== user.id);
  if (recipientIds.length) await prisma.workMessageReceipt.createMany({ data: recipientIds.map(userId => ({ messageId: message.id, userId })) });
  const snippet = kind === "TEXT" ? text : kind === "AUDIO" ? "Sent a voice message" : kind === "FILE" ? "Shared an attachment" : "Sent a message";
  const messageHref = `/work?sessionId=${encodeURIComponent(session.id)}&replyTo=${encodeURIComponent(message.id)}&reply=1`;
  await createNotifications(recipientIds, { title: `${user.name ?? "Team member"} sent a message`, message: snippet.slice(0, 180), href: messageHref, category: "MESSAGE", replyToId: message.id, workMessageId: message.id });
  return NextResponse.json({ message, driveSynced, ...(driveError ? { driveError } : {}) }, { status: 201 });
}

export async function DELETE(request: Request) {
  const user = await activeUser();
  if (!user || user.role !== "OWNER") return fail("Only the Boss can delete sessions.", 403);
  let body: Record<string, unknown>; try { body = await request.json(); } catch { return fail("Invalid request."); }
  if (body.confirmation !== "DELETE") return fail("Type DELETE to confirm.");
  const result = await prisma.workSession.deleteMany({ where: { id: typeof body.sessionId === "string" ? body.sessionId : "", workspace: { companyId: user.companyId! } } });
  if (!result.count) return fail("Session not found.", 404);
  return NextResponse.json({ ok: true });
}
