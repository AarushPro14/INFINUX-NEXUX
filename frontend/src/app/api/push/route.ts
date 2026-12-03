import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasEntryAccess } from "@/lib/gate";
import { prisma } from "@/lib/prisma";

async function getUserId() {
  if (!(await hasEntryAccess())) return null;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, status: true } });
  return user?.status === "ACTIVE" ? user.id : null;
}

export async function GET() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, select: { messagesEnabled: true, approvalsEnabled: true, updatesEnabled: true, showPreview: true } });
  return NextResponse.json({
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
    oneSignalAppId: process.env.ONESIGNAL_APP_ID ?? null,
    configured: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT),
    webConfigured: Boolean(process.env.ONESIGNAL_APP_ID),
    nativeConfigured: Boolean(process.env.ONESIGNAL_APP_ID && process.env.ONESIGNAL_REST_API_KEY),
    enabled: subscriptions.length > 0,
    preferences: subscriptions[0] ?? { messagesEnabled: true, approvalsEnabled: true, updatesEnabled: true, showPreview: true },
  });
}

export async function POST(request: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  let body: { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const endpoint = body.subscription?.endpoint;
  const p256dh = body.subscription?.keys?.p256dh;
  const auth = body.subscription?.keys?.auth;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || typeof p256dh !== "string" || typeof auth !== "string") return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
  const record = await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh, auth },
    update: { userId, p256dh, auth },
  });
  return NextResponse.json({ ok: true, id: record.id }, { status: 201 });
}

export async function PATCH(request: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const fields = ["messagesEnabled", "approvalsEnabled", "updatesEnabled", "showPreview"] as const;
  const data: Partial<Record<(typeof fields)[number], boolean>> = {};
  for (const field of fields) if (typeof body[field] === "boolean") data[field] = body[field] as boolean;
  if (!Object.keys(data).length) return NextResponse.json({ error: "No notification preferences were provided." }, { status: 400 });
  await prisma.pushSubscription.updateMany({ where: { userId }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Active workspace access required." }, { status: 403 });
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  await prisma.pushSubscription.deleteMany({ where: { userId, ...(endpoint ? { endpoint } : {}) } });
  return NextResponse.json({ ok: true });
}
