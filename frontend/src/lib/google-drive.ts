import { prisma } from "@/lib/prisma";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_DRIVE_API = "https://www.googleapis.com/drive/v3";

export async function googleDriveAccessToken(userId: string) {
  const connection = await prisma.googleDriveConnection.findUnique({ where: { userId } });
  if (!connection?.accessToken) throw new Error("The organization Google Drive is not connected. Ask the Boss to connect it from Profile settings.");

  if (connection.expiresAt && connection.expiresAt * 1000 > Date.now() + 60_000) return connection.accessToken;
  if (!connection.refreshToken) throw new Error("Reconnect Google and approve Drive access to continue.");

  const clientId = process.env.AUTH_GOOGLE_ID ?? process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.AUTH_GOOGLE_SECRET ?? process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Google sign-in is not configured on this server.");

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: connection.refreshToken, grant_type: "refresh_token" }),
  });
  if (!response.ok) throw new Error("Google Drive access expired. Reconnect your Google account.");
  const token = await response.json() as { access_token: string; expires_in: number };
  await prisma.googleDriveConnection.update({ where: { id: connection.id }, data: { accessToken: token.access_token, expiresAt: Math.floor(Date.now() / 1000) + token.expires_in } });
  return token.access_token;
}

export async function companyDriveOwner(companyId: string) {
  const connection = await prisma.googleDriveConnection.findUnique({ where: { companyId }, include: { user: { select: { id: true, email: true, role: true, status: true } } } });
  if (connection?.user.role === "OWNER" && connection.user.status === "ACTIVE") return { id: connection.user.id, email: connection.user.email };
  const owner = await prisma.user.findFirst({ where: { companyId, role: "OWNER", status: "ACTIVE" }, select: { id: true, email: true } });
  if (!owner) throw new Error("This workspace has no active Boss account for Google Drive storage.");
  return owner;
}

export async function uploadGoogleDriveFile(userId: string, file: File, name: string, appProperties?: Record<string, string>) {
  const accessToken = await googleDriveAccessToken(userId);
  const mimeType = file.type || "application/octet-stream";
  const metadata = { name, mimeType, ...(appProperties ? { appProperties } : {}) };
  let response: Response;
  if (file.size <= 5 * 1024 * 1024) {
    const body = new FormData();
    body.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json; charset=UTF-8" }));
    body.append("file", file, name);
    response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
      method: "POST", headers: { Authorization: `Bearer ${accessToken}` }, body,
    });
  } else {
    const start = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mimeType, "X-Upload-Content-Length": String(file.size) },
      body: JSON.stringify(metadata),
    });
    const uploadUrl = start.headers.get("Location");
    if (!start.ok || !uploadUrl) throw new Error("Google Drive could not start the file upload. Check your Drive storage and try again.");
    response = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": mimeType }, body: file });
  }
  if (!response.ok) throw new Error("Google Drive could not save the file. Check your Drive storage and try again.");
  return await response.json() as { id: string; webViewLink?: string };
}

export type GoogleDriveListedFile = { id: string; name: string; mimeType?: string; appProperties?: Record<string, string> };

export async function listGoogleDriveFiles(userId: string, q = "trashed = false"): Promise<GoogleDriveListedFile[]> {
  const accessToken = await googleDriveAccessToken(userId);
  const files: GoogleDriveListedFile[] = [];
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({ q, pageSize: "1000", spaces: "drive", fields: "nextPageToken,files(id,name,mimeType,appProperties)" });
    if (pageToken) query.set("pageToken", pageToken);
    const response = await fetch(`${GOOGLE_DRIVE_API}/files?${query}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw new Error("Google Drive could not list the organization’s chat files.");
    const result = await response.json() as { files?: GoogleDriveListedFile[]; nextPageToken?: string };
    files.push(...(result.files ?? []));
    pageToken = result.nextPageToken;
  } while (pageToken);
  return files;
}

export async function deleteGoogleDriveFiles(userId: string, fileIds: string[]) {
  const accessToken = await googleDriveAccessToken(userId);
  const uniqueIds = [...new Set(fileIds)];
  let deleted = 0;
  const failures: string[] = [];
  for (let offset = 0; offset < uniqueIds.length; offset += 5) {
    const batch = uniqueIds.slice(offset, offset + 5);
    const results = await Promise.all(batch.map(async id => {
      try {
        const response = await fetch(`${GOOGLE_DRIVE_API}/files/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } });
        if (response.status === 404) return { id, ok: true, deleted: false };
        if (!response.ok) return { id, ok: false, deleted: false };
        return { id, ok: true, deleted: true };
      } catch {
        return { id, ok: false, deleted: false };
      }
    }));
    for (const result of results) {
      if (!result.ok) failures.push(result.id);
      if (result.deleted) deleted += 1;
    }
  }
  if (failures.length) throw new Error(`Google Drive could not delete ${failures.length} chat file(s). Some files may already be removed, but no chat records were cleared. Retry the clear operation.`);
  return deleted;
}

export async function renameGoogleDriveFile(userId: string, fileId: string, name: string) {
  const accessToken = await googleDriveAccessToken(userId);
  const query = new URLSearchParams({ fields: "id,name" });
  const response = await fetch(`${GOOGLE_DRIVE_API}/files/${encodeURIComponent(fileId)}?${query}`, {
    method: "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error("Google Drive could not rename this attachment.");
}

export async function downloadGoogleDriveFile(userId: string, fileId: string) {
  const accessToken = await googleDriveAccessToken(userId);
  const response = await fetch(`${GOOGLE_DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!response.ok) throw new Error("Google Drive could not read this attachment for forwarding.");
  return { data: new Uint8Array(await response.arrayBuffer()), mimeType: response.headers.get("Content-Type") ?? "application/octet-stream" };
}

export async function updateGoogleDriveJsonFile(userId: string, fileId: string, contents: string) {
  const accessToken = await googleDriveAccessToken(userId);
  const response = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`, {
    method: "PATCH", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json; charset=UTF-8" }, body: contents,
  });
  if (!response.ok) throw new Error("Google Drive could not update the chat archive.");
}

export async function makeGoogleDriveFileReadable(fileId: string, userId: string, emails?: string[]) {
  const accessToken = await googleDriveAccessToken(userId);
  const permissions = emails === undefined ? [{ type: "anyone", role: "reader" }] : emails.map(email => ({ type: "user", role: "reader", emailAddress: email }));
  for (const permission of permissions) {
    const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`, {
      method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(permission),
    });
    if (!response.ok && response.status !== 409) throw new Error("Google Drive could not create a view link for this file.");
  }
}
