import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { companyDriveOwner, googleDriveAccessToken } from "@/lib/google-drive";
import { requireWorkspaceUser } from "@/lib/server-session";

// Stream audio through the server so browsers receive the actual audio bytes
// (Google Drive's public download URL may return an HTML confirmation page).
export async function GET(request: Request) {
  const auth = await requireWorkspaceUser();
  const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { id: true, status: true, companyId: true, role: true } });
  if (!user || user.status !== "ACTIVE" || !user.companyId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });

  const query = new URL(request.url).searchParams;
  const sessionId = query.get("sessionId");
  const fileId = query.get("fileId");
  if (!sessionId || !fileId || fileId.length > 200) return NextResponse.json({ error: "Audio file not found." }, { status: 400 });

  const session = await prisma.workSession.findFirst({
    where: {
      id: sessionId,
      workspace: { companyId: user.companyId },
      ...(user.role === "OWNER" ? {} : { members: { some: { userId: user.id } } }),
      messages: { some: { kind: "AUDIO", body: { contains: fileId } } },
    },
    select: { id: true },
  });
  if (!session) return NextResponse.json({ error: "Audio file not found." }, { status: 404 });

  try {
    const owner = await companyDriveOwner(user.companyId);
    const token = await googleDriveAccessToken(owner.id);
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    const range = request.headers.get("range");
    if (range) headers.set("Range", range);
    const upstream = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, { headers, cache: "no-store" });
    if (!upstream.ok || !upstream.body) return NextResponse.json({ error: "Could not load this voice message." }, { status: upstream.status === 404 ? 404 : 502 });
    const responseHeaders = new Headers({
      "Content-Type": upstream.headers.get("Content-Type") ?? "audio/webm",
      "Accept-Ranges": upstream.headers.get("Accept-Ranges") ?? "bytes",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    });
    for (const header of ["Content-Length", "Content-Range"]) {
      const value = upstream.headers.get(header);
      if (value) responseHeaders.set(header, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return NextResponse.json({ error: "Could not load this voice message." }, { status: 502 });
  }
}
