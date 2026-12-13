import { NextResponse } from "next/server";
import { requireWorkspaceUser } from "@/lib/server-session";
import { prisma } from "@/lib/prisma";
import { createNotifications } from "@/lib/push-notifications";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
async function currentUser() {
  const session = await requireWorkspaceUser();
  return prisma.user.findUnique({ where: { id: session.id }, select: { id: true, name: true, email: true, role: true, status: true, companyId: true } });
}
const taskInclude = { assignee: { select: { id: true, name: true, email: true } }, creator: { select: { name: true, email: true } }, updates: { include: { author: { select: { id: true, name: true, email: true, role: true } } }, orderBy: { createdAt: "asc" as const } } };

export async function GET() {
  const user = await currentUser();
  if (!user || user.status !== "ACTIVE" || !user.companyId || !["OWNER", "STAFF"].includes(user.role)) return fail("Active workspace access required.", 403);
  if (user.role === "STAFF") {
    const due = await prisma.task.findMany({ where: { companyId: user.companyId, assigneeId: user.id, status: "OPEN", scheduledAt: { lte: new Date() }, notifiedAt: null }, select: { id: true, title: true } });
    for (const task of due) {
      const claimed = await prisma.task.updateMany({ where: { id: task.id, notifiedAt: null }, data: { notifiedAt: new Date() } });
      if (claimed.count) await createNotifications([user.id], { title: "New task assigned", message: task.title, href: "/dashboard#tasks", category: "UPDATE" });
    }
    const tasks = await prisma.task.findMany({ where: { companyId: user.companyId, assigneeId: user.id, scheduledAt: { lte: new Date() } }, include: taskInclude, orderBy: [{ status: "asc" }, { scheduledAt: "asc" }] });
    return NextResponse.json({ tasks, staff: [] });
  }
  const [tasks, staff] = await Promise.all([
    prisma.task.findMany({ where: { companyId: user.companyId }, include: taskInclude, orderBy: [{ status: "asc" }, { scheduledAt: "asc" }], take: 300 }),
    prisma.user.findMany({ where: { companyId: user.companyId, role: "STAFF", status: "ACTIVE" }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
  ]);
  return NextResponse.json({ tasks, staff });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user || user.status !== "ACTIVE" || user.role !== "OWNER" || !user.companyId) return fail("Only an active Boss can assign tasks.", 403);
  const body = await request.json().catch(() => null);
  const inputs = Array.isArray(body?.tasks) ? body.tasks : [body];
  if (!inputs.length || inputs.length > 50) return fail("Add between 1 and 50 tasks at a time.");
  type TaskDraft = { title: string; description: string; assigneeIds: string[]; scheduledAt: Date };
  const drafts: TaskDraft[] = inputs.map((raw: unknown) => {
    const item = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    return ({
    title: typeof item.title === "string" ? item.title.trim() : "",
    description: typeof item.description === "string" ? item.description : "",
    assigneeIds: Array.isArray(item.assigneeIds) ? [...new Set(item.assigneeIds.filter((id: unknown): id is string => typeof id === "string"))] : [],
    scheduledAt: typeof item.scheduledAt === "string" ? new Date(item.scheduledAt) : new Date(),
    });
  });
  for (const draft of drafts) {
    if (!draft.title || draft.title.length > 200) return fail("Each task needs a title of 1 to 200 characters.");
    if (draft.description.length > 10000) return fail("Task descriptions must be 10,000 characters or fewer.");
    if (!draft.assigneeIds.length || draft.assigneeIds.length > 200) return fail("Each task needs 1 to 200 selected staff members.");
    if (Number.isNaN(draft.scheduledAt.getTime())) return fail("Choose a valid schedule date and time for each task.");
  }
  if (drafts.reduce((total, draft) => total + draft.assigneeIds.length, 0) > 1000) return fail("A batch can contain up to 1,000 staff assignments.");
  const allIds: string[] = [...new Set(drafts.flatMap(draft => draft.assigneeIds))];
  const staff = await prisma.user.findMany({ where: { id: { in: allIds }, companyId: user.companyId, role: "STAFF", status: "ACTIVE" }, select: { id: true, name: true, email: true } });
  if (staff.length !== allIds.length) return fail("One or more selected staff members are no longer active.");
  const tasks = await prisma.$transaction(drafts.flatMap(draft => draft.assigneeIds.map(id => prisma.task.create({ data: { companyId: user.companyId!, creatorId: user.id, assigneeId: id, title: draft.title, description: draft.description, scheduledAt: draft.scheduledAt } }))));
  const now = new Date();
  const immediatelyDue = tasks.filter(task => task.scheduledAt <= now);
  if (immediatelyDue.length) {
    await prisma.task.updateMany({ where: { id: { in: immediatelyDue.map(task => task.id) } }, data: { notifiedAt: now } });
    await Promise.all(immediatelyDue.map(task => createNotifications([task.assigneeId], { title: "New task assigned", message: task.title, href: "/dashboard#tasks", category: "UPDATE" })));
  }
  return NextResponse.json({ ok: true, count: tasks.length, taskCount: drafts.length }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user || user.status !== "ACTIVE" || user.role !== "STAFF" || !user.companyId) return fail("Only active staff can update tasks.", 403);
  const body = await request.json().catch(() => null);
  const taskId = typeof body?.taskId === "string" ? body.taskId : "";
  const action = body?.action;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!taskId || !["reply", "done"].includes(action)) return fail("Choose a task update.");
  if (action === "reply" && (!message || message.length > 10000)) return fail("Reply must contain 1 to 10,000 characters.");
  const task = await prisma.task.findFirst({ where: { id: taskId, companyId: user.companyId, assigneeId: user.id }, include: { creator: { select: { id: true } } } });
  if (!task) return fail("Task not found.", 404);
  if (action === "reply") {
    await prisma.taskUpdate.create({ data: { taskId, authorId: user.id, kind: "REPLY", message } });
    await createNotifications([task.creator.id], { title: "Staff replied to a task", message: `${user.name ?? user.email}: ${message.slice(0, 160)}`, href: "/admin#tasks", category: "UPDATE" });
  } else {
    if (task.status === "DONE") return fail("This task is already marked done.", 409);
    await prisma.$transaction([
      prisma.task.update({ where: { id: taskId }, data: { status: "DONE", completedAt: new Date() } }),
      prisma.taskUpdate.create({ data: { taskId, authorId: user.id, kind: "COMPLETED", message: message || "Task marked done." } }),
    ]);
    await createNotifications([task.creator.id], { title: "Task completed", message: `${user.name ?? user.email} completed: ${task.title}`, href: "/admin#tasks", category: "UPDATE" });
  }
  return NextResponse.json({ ok: true });
}
