import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasEntryAccess } from "@/lib/gate";
import { prisma } from "@/lib/prisma";

export async function DELETE() {
  if (!(await hasEntryAccess())) return NextResponse.json({ error: "Verify workspace access first." }, { status: 403 });
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Sign in to manage organization Drive." }, { status: 401 });
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, status: true, companyId: true } });
  if (!user || user.role !== "OWNER" || user.status !== "ACTIVE" || !user.companyId) {
    return NextResponse.json({ error: "Only the active Boss can disconnect organization Google Drive." }, { status: 403 });
  }

  const connection = await prisma.googleDriveConnection.findUnique({ where: { companyId: user.companyId } });
  if (!connection || connection.userId !== session.user.id) return NextResponse.json({ error: "No organization Google Drive is connected to this Boss profile." }, { status: 404 });

  const token = connection.refreshToken ?? connection.accessToken;
  if (token) {
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    } catch {
      // Remove the app's stored Drive credentials even if Google's revoke endpoint is unreachable.
    }
  }

  await prisma.googleDriveConnection.delete({ where: { id: connection.id } });
  return NextResponse.json({ ok: true });
}
