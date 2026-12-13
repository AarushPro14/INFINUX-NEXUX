import { prisma } from "@/lib/prisma";
import { companyDriveOwner, makeGoogleDriveFileReadable, updateGoogleDriveJsonFile, uploadGoogleDriveFile } from "@/lib/google-drive";

export async function syncWorkSessionToDrive(sessionId: string) {
  const session = await prisma.workSession.findUnique({
    where: { id: sessionId },
    include: {
      workspace: { select: { name: true, companyId: true, company: { select: { name: true } } } },
      members: { select: { user: { select: { email: true } } } },
      messages: { orderBy: { createdAt: "asc" }, select: { authorName: true, body: true, kind: true, createdAt: true, editedAt: true, deletedAt: true, deletedByName: true, forwardedFromName: true } },
    },
  });
  if (!session) throw new Error("Session not found while saving the Drive archive.");
  const owner = await companyDriveOwner(session.workspace.companyId);
  const archive = JSON.stringify({
    organization: session.workspace.company.name,
    workspace: session.workspace.name,
    session: session.name,
    updatedAt: new Date().toISOString(),
    messages: session.messages.map(message => ({ author: message.authorName, kind: message.kind, sentAt: message.createdAt.toISOString(), editedAt: message.editedAt?.toISOString() ?? null, forwardedFrom: message.forwardedFromName, body: message.deletedAt ? `This message was deleted by ${message.deletedByName ?? message.authorName}.` : message.body })),
  }, null, 2);
  if (session.driveArchiveFileId) {
    await updateGoogleDriveJsonFile(owner.id, session.driveArchiveFileId, archive);
    return session.driveArchiveFileId;
  }
  const name = `nexux-chat-${session.id}.json`;
  const file = await uploadGoogleDriveFile(owner.id, new File([archive], name, { type: "application/json" }), name, { nexuxCompanyId: session.workspace.companyId, nexuxDataType: "chat-archive", nexuxSessionId: session.id });
  const recipients = session.members.map(member => member.user.email).filter(email => email.toLowerCase() !== owner.email.toLowerCase());
  await makeGoogleDriveFileReadable(file.id, owner.id, [...new Set(recipients)]);
  await prisma.workSession.update({ where: { id: session.id }, data: { driveArchiveFileId: file.id } });
  return file.id;
}
