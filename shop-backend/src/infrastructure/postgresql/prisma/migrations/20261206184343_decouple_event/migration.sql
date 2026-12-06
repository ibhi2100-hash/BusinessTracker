/*
  Warnings:

  - A unique constraint covering the columns `[subscriptionRequestId]` on the table `BillingInvoice` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "BillingInvoice" ADD COLUMN     "subscriptionRequestId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "BillingInvoice_subscriptionRequestId_key" ON "BillingInvoice"("subscriptionRequestId");

-- AddForeignKey
ALTER TABLE "BillingInvoice" ADD CONSTRAINT "BillingInvoice_subscriptionRequestId_fkey" FOREIGN KEY ("subscriptionRequestId") REFERENCES "BillingSubscriptionRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
