-- Additive only: preserves existing records, IDs, relationships and authentication hashes.
ALTER TABLE "User" ADD COLUMN "displayName" VARCHAR(160), ADD COLUMN "phone" VARCHAR(40), ADD COLUMN "city" VARCHAR(100), ADD COLUMN "country" VARCHAR(100);
ALTER TABLE "Session" ADD COLUMN "csrfHash" VARCHAR(128);
ALTER TABLE "AcademicProgram" ADD COLUMN "delivery" VARCHAR(80) NOT NULL DEFAULT 'online', ADD COLUMN "tuitionInformation" VARCHAR(200);
ALTER TABLE "Application" ADD COLUMN "reference" VARCHAR(40), ADD COLUMN "accessCodeHash" VARCHAR(128), ADD COLUMN "country" VARCHAR(100), ADD COLUMN "city" VARCHAR(100), ADD COLUMN "highestQualification" VARCHAR(200), ADD COLUMN "institution" VARCHAR(200), ADD COLUMN "personalStatement" TEXT, ADD COLUMN "consentAt" TIMESTAMP(3), ADD COLUMN "letter" JSONB;
CREATE UNIQUE INDEX "Application_reference_key" ON "Application"("reference");
ALTER TABLE "Announcement" ADD COLUMN "audiences" TEXT[] NOT NULL DEFAULT ARRAY['public']::TEXT[];
CREATE TABLE "EmailVerificationToken" ("id" UUID NOT NULL, "userId" UUID NOT NULL, "tokenHash" VARCHAR(128) NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "usedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");
CREATE INDEX "EmailVerificationToken_userId_expiresAt_idx" ON "EmailVerificationToken"("userId", "expiresAt");
ALTER TABLE "EmailVerificationToken" ADD CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "RateLimitBucket" ("key" VARCHAR(200) NOT NULL, "windowStart" TIMESTAMP(3) NOT NULL, "count" INTEGER NOT NULL DEFAULT 0, CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key"));
