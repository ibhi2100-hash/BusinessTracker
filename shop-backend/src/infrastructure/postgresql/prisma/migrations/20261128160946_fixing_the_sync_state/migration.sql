/*
  Warnings:

  - A unique constraint covering the columns `[businessId,id]` on the table `BillingDevice` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "BillingDevice_businessId_id_key" ON "BillingDevice"("businessId", "id");
