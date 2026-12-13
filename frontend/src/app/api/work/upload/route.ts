import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceUser } from "@/lib/server-session";
import { companyDriveOwner, makeGoogleDriveFileReadable, uploadGoogleDriveFile } from "@/lib/google-drive";

export async function POST(request: Request) {
  const auth = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { id: true, email: true, role: true, status: true, companyId: true } });
  if (!user || user.status !== "ACTIVE" || !user.companyId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  const form = await request.formData();
  const sessionId = form.get("sessionId");
  const file = form.get("file");
  if (typeof sessionId !== "string" || !(file instanceof File)) return NextResponse.json({ error: "Choose a file and workspace session." }, { status: 400 });
  if (!file.name || file.name.length > 240 || file.size <= 0 || file.size > 40 * 1024 * 1024) return NextResponse.json({ error: "Choose a named file up to 40 MiB." }, { status: 400 });
  const session = await prisma.workSession.findFirst({ where: { id: sessionId, workspace: { companyId: user.companyId }, ...(user.role === "OWNER" ? {} : { members: { some: { userId: user.id } } }) }, select: { id: true, members: { select: { user: { select: { email: true } } } } } });
  if (!session) return NextResponse.json({ error: "Session not found or you are not invited." }, { status: 404 });
  const safeName = file.name.replace(/[\\/\0-\x1f]/g, "_").slice(0, 180) || "attachment";
  try {
    const owner = await companyDriveOwner(user.companyId);
    const stored = await uploadGoogleDriveFile(owner.id, file, `nexux-work-${user.companyId}-${session.id}-${Date.now()}-${safeName}`, { nexuxCompanyId: user.companyId, nexuxDataType: "work-media", nexuxSessionId: session.id });
    const recipients = [...session.members.map(member => member.user.email), user.email].filter(email => email.toLowerCase() !== owner.email.toLowerCase());
    await makeGoogleDriveFileReadable(stored.id, owner.id, [...new Set(recipients)]);
    const path = `${user.companyId}/${session.id}/${stored.id}`;
    const url = file.type.startsWith("audio/")
      ? `/api/work/media?sessionId=${encodeURIComponent(session.id)}&fileId=${encodeURIComponent(stored.id)}`
      : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(stored.id)}`;
    return NextResponse.json({ path, name: safeName, mimeType: file.type || "application/octet-stream", size: file.size, url }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Drive could not save this file.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
