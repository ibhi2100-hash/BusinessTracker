
import {
  BillingPaymentStatus,
  BillingRefundStatus,
} from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import { Prisma } from "../../../infrastructure/postgresql/prisma/generated/client.js";
import { prisma } from "../../../infrastructure/postgresql/prismaClient.js";

interface CreateRefundInput {
  businessId: string;
  paymentId: string;
  amountMinor: bigint;
  reason: string;
}

export class BillingRefundService {
  constructor() {}

  async requestRefund(input: CreateRefundInput) {
    if (input.amountMinor <= 0n) {
      throw new Error("Refund amount must be greater than zero");
    }

    if (!input.reason.trim()) {
      throw new Error("A refund reason is required");
    }

    return prisma.$transaction(
      async (tx) => {
        const payment = await tx.billingPayment.findFirst({
          where: {
            id: input.paymentId,
            businessId: input.businessId,
          },
        });

        if (!payment) {
          throw new Error("Payment not found");
        }

        // Lock the payment to prevent concurrent refund reservations.
        await tx.$queryRaw`
          SELECT id
          FROM "BillingPayment"
          WHERE id = ${payment.id}
          FOR UPDATE
        `;

        if (
          payment.status !== BillingPaymentStatus.CONFIRMED &&
          payment.status !== BillingPaymentStatus.PARTIALLY_REFUNDED
        ) {
          throw new Error("Only confirmed payments can be refunded");
        }

        // Recover the provider account used by the original payment.
        // BillingPayment does not store accountId directly.
        const providerOperations =
          await tx.billingProviderOperation.findMany({
            where: {
              paymentId: payment.id,
              provider: payment.provider,
            },
            select: {
              accountId: true,
            },
            distinct: ["accountId"],
          });

        if (providerOperations.length === 0) {
          throw new Error(
            "Cannot refund this payment: original provider account could not be identified",
          );
        }

        if (providerOperations.length > 1) {
          throw new Error(
            "Cannot refund this payment: multiple provider accounts are associated with it",
          );
        }

        const providerAccountId = providerOperations[0]!.accountId;

        // Calculate already reserved and completed refunds.
        const refunds = await tx.billingRefund.aggregate({
          where: {
            paymentId: payment.id,
            status: {
              in: [
                BillingRefundStatus.PENDING,
                BillingRefundStatus.PROCESSING,
                BillingRefundStatus.SUCCESS,
              ],
            },
          },
          _sum: {
            amountMinor: true,
          },
        });

        const reservedRefunds = refunds._sum.amountMinor ?? 0n;
        const refundable = payment.amountMinor - reservedRefunds;

        if (input.amountMinor > refundable) {
          throw new Error(
            "Refund exceeds the remaining refundable amount",
          );
        }

        const refundReason = input.reason.trim();

        // Create the refund reservation.
        const refund = await tx.billingRefund.create({
          data: {
            id: crypto.randomUUID(),
            businessId: input.businessId,
            paymentId: payment.id,
            amountMinor: input.amountMinor,
            currency: payment.currency,
            status: BillingRefundStatus.PENDING,
            reason: refundReason,
            requestedAt: new Date(),
          },
        });

        // Create the provider operation using the original account.
        await tx.billingProviderOperation.create({
          data: {
            id: crypto.randomUUID(),
            accountId: providerAccountId,
            provider: payment.provider,
            operationType: "REFUND_PAYMENT",
            idempotencyKey: `refund:${refund.id}`,
            paymentId: payment.id,
            status: "PENDING",
            attempts: 0,
            requestPayload: {
              refundId: refund.id,
              paymentId: payment.id,
              providerReference: payment.providerReference,
              amountMinor: input.amountMinor.toString(),
              currency: payment.currency,
              reason: refundReason,
            },
          },
        });

        // Record the refund request for audit purposes.
        await tx.billingAuditLog.create({
          data: {
            id: crypto.randomUUID(),
            businessId: input.businessId,
            action: "REFUNDED",
            entityType: "BillingRefund",
            entityId: refund.id,
            reason: refundReason,
            afterData: {
              amountMinor: input.amountMinor.toString(),
              paymentId: payment.id,
            },
          },
        });

        return refund;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  async markProcessing(
    refundId: string,
    providerRefundReference?: string,
  ) {
    return prisma.billingRefund.update({
      where: {
        id: refundId,
      },
      data: {
        status: BillingRefundStatus.PROCESSING,
        ...(providerRefundReference !== undefined && {
          providerRefundReference,
        }),
      },
    });
  }

  async confirmRefund(
    refundId: string,
    providerRefundReference: string,
  ) {
    return prisma.$transaction(
      async (tx) => {
        const refund = await tx.billingRefund.findUnique({
          where: {
            id: refundId,
          },
        });

        if (!refund) {
          throw new Error("Refund not found");
        }

        if (refund.status === BillingRefundStatus.SUCCESS) {
          return refund;
        }

        if (
          refund.status === BillingRefundStatus.FAILED ||
          refund.status === BillingRefundStatus.REVERSED
        ) {
          throw new Error("Refund is not in a confirmable state");
        }

        const payment = await tx.billingPayment.findUnique({
          where: {
            id: refund.paymentId,
          },
        });

        if (!payment) {
          throw new Error("Payment not found");
        }

        // Serialize refund confirmation against other confirmations
        // and new refund reservations for this payment.
        await tx.$queryRaw`
          SELECT id
          FROM "BillingPayment"
          WHERE id = ${payment.id}
          FOR UPDATE
        `;

        // Re-read the refund after acquiring the payment lock.
        const currentRefund = await tx.billingRefund.findUnique({
          where: {
            id: refund.id,
          },
        });

        if (!currentRefund) {
          throw new Error("Refund not found");
        }

        if (currentRefund.status === BillingRefundStatus.SUCCESS) {
          return currentRefund;
        }

        if (
          currentRefund.status === BillingRefundStatus.FAILED ||
          currentRefund.status === BillingRefundStatus.REVERSED
        ) {
          throw new Error("Refund is not in a confirmable state");
        }

        const successfulRefunds = await tx.billingRefund.aggregate({
          where: {
            paymentId: payment.id,
            status: BillingRefundStatus.SUCCESS,
          },
          _sum: {
            amountMinor: true,
          },
        });

        const alreadyRefunded =
          successfulRefunds._sum.amountMinor ?? 0n;

        const newRefunded =
          alreadyRefunded + currentRefund.amountMinor;

        if (newRefunded > payment.amountMinor) {
          throw new Error(
            "Confirmed refunds exceed the original payment",
          );
        }

        const updatedRefund = await tx.billingRefund.update({
          where: {
            id: currentRefund.id,
          },
          data: {
            status: BillingRefundStatus.SUCCESS,
            providerRefundReference,
            processedAt: new Date(),
          },
        });

        await tx.billingPayment.update({
          where: {
            id: payment.id,
          },
          data: {
            refundedMinor: newRefunded,
            status:
              newRefunded === payment.amountMinor
                ? BillingPaymentStatus.REFUNDED
                : BillingPaymentStatus.PARTIALLY_REFUNDED,
            aggregateVersion: {
              increment: 1,
            },
          },
        });

        return updatedRefund;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  async markFailed(refundId: string, reason: string) {
    return prisma.billingRefund.update({
      where: {
        id: refundId,
      },
      data: {
        status: BillingRefundStatus.FAILED,
        reason,
        processedAt: new Date(),
      },
    });
  }

  async listRefunds(businessId: string, paymentId?: string) {
    return prisma.billingRefund.findMany({
      where: {
        businessId,
        ...(paymentId ? { paymentId } : {}),
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }
}
