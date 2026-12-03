ALTER TABLE "Notification" ADD COLUMN "workMessageId" TEXT;
CREATE INDEX "Notification_workMessageId_idx" ON "Notification"("workMessageId");
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_workMessageId_fkey" FOREIGN KEY ("workMessageId") REFERENCES "WorkMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "WorkMessageReceipt" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    CONSTRAINT "WorkMessageReceipt_pkey" PRIMARY KEY ("messageId", "userId")
);

CREATE INDEX "WorkMessageReceipt_userId_readAt_idx" ON "WorkMessageReceipt"("userId", "readAt");
ALTER TABLE "WorkMessageReceipt" ADD CONSTRAINT "WorkMessageReceipt_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "WorkMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkMessageReceipt" ADD CONSTRAINT "WorkMessageReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "WorkMessageReceipt" ("messageId", "userId")
SELECT message."id", member."userId"
FROM "WorkMessage" AS message
JOIN "WorkSessionMember" AS member ON member."sessionId" = message."sessionId"
WHERE member."userId" <> message."authorId"
ON CONFLICT ("messageId", "userId") DO NOTHING;
