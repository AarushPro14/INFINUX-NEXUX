import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasEntryAccess } from "@/lib/gate";
import { prisma } from "@/lib/prisma";
import { companyDriveOwner, makeGoogleDriveFileReadable, uploadGoogleDriveFile } from "@/lib/google-drive";

async function currentUser() {
  if (!(await hasEntryAccess())) return null;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return prisma.user.findUnique({
    where: { id: session.user.id },
    include: { company: { select: { name: true } } },
  });
}

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in and verify the workspace key to view your profile." }, { status: 401 });
  return NextResponse.json({
    profile: {
      name: user.name ?? "",
      email: user.email,
      image: user.image,
      preferences: user.preferences,
      role: user.role,
      status: user.status,
      companyName: user.company?.name ?? null,
      joinedAt: user.createdAt,
    },
  });
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in and verify the workspace key to update your profile." }, { status: 401 });
  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Provide profile settings to update." }, { status: 400 });
  if (Object.hasOwn(body, "preferences")) {
    const p = body.preferences;
    const allowed = { theme: ["system", "dark", "light", "midnight", "forest", "sunset"], layout: ["comfortable", "compact"], font: ["infixo", "arial", "georgia", "monospace"], weight: ["normal", "bold"], italic: ["normal", "italic"], avatarBorder: ["none", "glow", "orbit", "dashed", "gold"], speechInput: ["on", "off"] } as const;
    if (!p || typeof p !== "object" || Array.isArray(p) || Object.entries(allowed).some(([key, values]) => Object.hasOwn(p, key) && !(values as readonly string[]).includes(p[key]))) return NextResponse.json({ error: "One or more customization options are invalid." }, { status: 400 });
    const preferences = { ...(user.preferences && typeof user.preferences === "object" ? user.preferences as Record<string, unknown> : {}), ...p };
    await prisma.user.update({ where: { id: user.id }, data: { preferences } });
    return NextResponse.json({ ok: true, preferences });
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 100) return NextResponse.json({ error: "Enter a name between 2 and 100 characters." }, { status: 400 });
  const updated = await prisma.user.update({ where: { id: user.id }, data: { name }, select: { name: true } });
  return NextResponse.json({ ok: true, name: updated.name });
}

export async function PUT(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in and verify the workspace key to upload a profile photo." }, { status: 401 });
  const configuredLimit = Number(process.env.PROFILE_IMAGE_MAX_BYTES ?? 41_943_040);
  const maxBytes = Number.isSafeInteger(configuredLimit) && configuredLimit > 0 ? Math.min(configuredLimit, 41_943_040) : 41_943_040;
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes + 1024 * 1024) return NextResponse.json({ error: "Photo exceeds the 40 MiB limit." }, { status: 413 });
  const form = await request.formData();
  const file = form.get("image");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image file." }, { status: 400 });
  if (file.size > maxBytes) return NextResponse.json({ error: "Photo exceeds the 40 MiB limit." }, { status: 413 });
  const mimeTypes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
  const extension = mimeTypes[file.type];
  if (!extension) return NextResponse.json({ error: "Use a JPG, PNG, WebP, GIF, or AVIF image." }, { status: 415 });
  try {
    const owner = await companyDriveOwner(user.companyId!);
    const stored = await uploadGoogleDriveFile(owner.id, file, `nexux-profile-${user.id}.${extension}`);
    await makeGoogleDriveFileReadable(stored.id, owner.id);
    const imageUrl = `https://drive.google.com/uc?export=view&id=${encodeURIComponent(stored.id)}`;
    await prisma.user.update({ where: { id: user.id }, data: { image: imageUrl } });
    return NextResponse.json({ ok: true, image: imageUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Google Drive could not save your profile photo.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

