-- CreateEnum
CREATE TYPE "BillingDeviceStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED', 'BLOCKED');

-- CreateTable
CREATE TABLE "BillingDevice" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "status" "BillingDeviceStatus" NOT NULL DEFAULT 'PENDING',
    "registeredBy" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingSyncState" (
    "businessId" TEXT NOT NULL,
    "revision" BIGINT NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingSyncState_pkey" PRIMARY KEY ("businessId")
);

-- CreateTable
CREATE TABLE "_BillingDeviceToBillingSubscriptionLease" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BillingDeviceToBillingSubscriptionLease_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "BillingDevice_businessId_status_idx" ON "BillingDevice"("businessId", "status");

-- CreateIndex
CREATE INDEX "BillingDevice_branchId_idx" ON "BillingDevice"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingDevice_businessId_fingerprint_key" ON "BillingDevice"("businessId", "fingerprint");

-- CreateIndex
CREATE INDEX "_BillingDeviceToBillingSubscriptionLease_B_index" ON "_BillingDeviceToBillingSubscriptionLease"("B");

-- AddForeignKey
ALTER TABLE "BillingDevice" ADD CONSTRAINT "BillingDevice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingDevice" ADD CONSTRAINT "BillingDevice_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingSyncState" ADD CONSTRAINT "BillingSyncState_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BillingDeviceToBillingSubscriptionLease" ADD CONSTRAINT "_BillingDeviceToBillingSubscriptionLease_A_fkey" FOREIGN KEY ("A") REFERENCES "BillingDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BillingDeviceToBillingSubscriptionLease" ADD CONSTRAINT "_BillingDeviceToBillingSubscriptionLease_B_fkey" FOREIGN KEY ("B") REFERENCES "BillingSubscriptionLease"("id") ON DELETE CASCADE ON UPDATE CASCADE;
