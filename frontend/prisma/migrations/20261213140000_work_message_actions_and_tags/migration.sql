ALTER TABLE "WorkMessage"
  ADD COLUMN "editedAt" TIMESTAMP(3),
  ADD COLUMN "deletedAt" TIMESTAMP(3),
  ADD COLUMN "deletedByName" TEXT,
  ADD COLUMN "forwardedFromName" TEXT;

CREATE INDEX "WorkMessage_sessionId_deletedAt_idx" ON "WorkMessage"("sessionId", "deletedAt");

ALTER TABLE "WorkSessionMember" ADD COLUMN "memberTag" TEXT;

CREATE TABLE "WorkMessageHidden" (
  "messageId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "hiddenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkMessageHidden_pkey" PRIMARY KEY ("messageId", "userId")
);
CREATE INDEX "WorkMessageHidden_userId_hiddenAt_idx" ON "WorkMessageHidden"("userId", "hiddenAt");
ALTER TABLE "WorkMessageHidden" ADD CONSTRAINT "WorkMessageHidden_messageId_fkey"
  FOREIGN KEY ("messageId") REFERENCES "WorkMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkMessageHidden" ADD CONSTRAINT "WorkMessageHidden_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "WorkWorkspaceMember" (
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tag" TEXT,
  CONSTRAINT "WorkWorkspaceMember_pkey" PRIMARY KEY ("workspaceId", "userId")
);
CREATE INDEX "WorkWorkspaceMember_userId_idx" ON "WorkWorkspaceMember"("userId");
ALTER TABLE "WorkWorkspaceMember" ADD CONSTRAINT "WorkWorkspaceMember_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "WorkWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkWorkspaceMember" ADD CONSTRAINT "WorkWorkspaceMember_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
