CREATE TABLE "GoogleDriveConnection" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "expiresAt" INTEGER,
    "scope" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GoogleDriveConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GoogleDriveConnection_companyId_key" ON "GoogleDriveConnection"("companyId");
CREATE UNIQUE INDEX "GoogleDriveConnection_userId_key" ON "GoogleDriveConnection"("userId");

ALTER TABLE "GoogleDriveConnection" ADD CONSTRAINT "GoogleDriveConnection_companyId_fkey"
FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoogleDriveConnection" ADD CONSTRAINT "GoogleDriveConnection_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Preserve a previously approved owner Drive connection when it has the required scope.
INSERT INTO "GoogleDriveConnection" ("id", "companyId", "userId", "accessToken", "refreshToken", "expiresAt", "scope", "createdAt", "updatedAt")
SELECT a."id", u."companyId", u."id", a."access_token", a."refresh_token", a."expires_at", a."scope", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Account" a
JOIN "User" u ON u."id" = a."userId"
WHERE a."provider" = 'google'
  AND u."role" = 'OWNER'
  AND u."status" = 'ACTIVE'
  AND u."companyId" IS NOT NULL
  AND a."scope" LIKE '%https://www.googleapis.com/auth/drive.file%'
ON CONFLICT DO NOTHING;
