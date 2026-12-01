-- CreateEnum
CREATE TYPE "BenefitKind" AS ENUM ('PRO', 'PREMIUM_PACK');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AdminAuditAction" ADD VALUE 'BENEFIT_GRANT';
ALTER TYPE "AdminAuditAction" ADD VALUE 'BENEFIT_REVOKE';
ALTER TYPE "AdminAuditAction" ADD VALUE 'USER_VIEW';

-- CreateTable
CREATE TABLE "access_benefits" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "BenefitKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3),
    "grantedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" UUID,
    "revokeReason" TEXT,

    CONSTRAINT "access_benefits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "access_benefits_userId_kind_revokedAt_idx" ON "access_benefits"("userId", "kind", "revokedAt");

-- CreateIndex
CREATE INDEX "access_benefits_createdAt_idx" ON "access_benefits"("createdAt");

-- AddForeignKey
ALTER TABLE "access_benefits" ADD CONSTRAINT "access_benefits_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_benefits" ADD CONSTRAINT "access_benefits_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_benefits" ADD CONSTRAINT "access_benefits_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
