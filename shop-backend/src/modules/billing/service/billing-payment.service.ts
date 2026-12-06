
import { randomUUID } from "node:crypto";

import {
  BillingPaymentAttemptStatus,
  BillingPaymentMethod,
  BillingPaymentStatus,
  BillingProvider,
  BillingProviderOperationStatus,
} from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import { Prisma } from "../../../infrastructure/postgresql/prisma/generated/client.js";
import { prisma } from "../../../infrastructure/postgresql/prismaClient.js";

interface InitiatePaymentInput {
  businessId: string;
  subscriptionId?: string;
  invoiceId: string;
  provider: BillingProvider;
  method: BillingPaymentMethod;
  amountMinor: bigint;
  currency: string;
  idempotencyKey: string;
}

interface ProviderPaymentResult {
  providerReference: string;
  authorizationUrl?: string;
  accessCode?: string;
  rawResponse?: Prisma.InputJsonValue;
}

export class BillingPaymentService {

  async initiate(input: InitiatePaymentInput) {
    if (input.amountMinor <= 0n) {
      throw new Error("Payment amount must be greater than zero");
    }

    if (!input.idempotencyKey?.trim()) {
      throw new Error("An idempotency key is required");
    }

    const currency = input.currency.toUpperCase();

    const scope = `payment:${input.businessId}`;

    const requestHash = [
      input.invoiceId,
      input.amountMinor.toString(),
      currency,
      input.provider,
      input.method,
      input.subscriptionId ?? "",
    ].join(":");

    return prisma.$transaction(
      async (tx) => {

        // --------------------------------------------------
        // 1. Check idempotency before creating anything.
        // --------------------------------------------------

        const existing = await tx.billingCommandIdempotency.findUnique({
          where: {
            scope_idempotencyKey: {
              scope,
              idempotencyKey: input.idempotencyKey,
            },
          },
        });

        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw new Error(
              "Idempotency key was already used with different payment details"
            );
          }

          if (
            existing.status === "PROCESSING" ||
            existing.status === "COMPLETED"
          ) {
            if (!existing.resultReference) {
              throw new Error(
                "Existing payment request has no payment reference"
              );
            }

            const existingPayment =
              await tx.billingPayment.findUnique({
                where: {
                  id: existing.resultReference,
                },
                include: {
                  attempts: {
                    orderBy: {
                      attemptNumber: "desc",
                    },
                  },
                },
              });

            if (!existingPayment) {
              throw new Error(
                "Existing payment record could not be found"
              );
            }

            return existingPayment;
          }

          if (existing.status === "FAILED") {
            throw new Error(
              "This idempotency key belongs to a failed request. Use a new key to start another payment."
            );
          }
        }

        // --------------------------------------------------
        // 2. Validate invoice ownership and balance.
        // --------------------------------------------------

        const invoice = await tx.billingInvoice.findFirst({
          where: {
            id: input.invoiceId,
            businessId: input.businessId,
          },
        });

        if (!invoice) {
          throw new Error("Invoice not found");
        }

        if (invoice.currency !== currency) {
          throw new Error(
            "Payment currency does not match invoice currency"
          );
        }

        if (
          invoice.status === "DRAFT" ||
          invoice.status === "VOIDED" ||
          invoice.status === "CANCELLED" ||
          invoice.status === "PAID"
        ) {
          throw new Error(
            "Invoice cannot accept a new payment"
          );
        }

        if (invoice.amountDueMinor <= 0n) {
          throw new Error("Invoice has no outstanding balance");
        }

        if (input.amountMinor > invoice.amountDueMinor) {
          throw new Error(
            "Payment amount exceeds invoice balance"
          );
        }

        // --------------------------------------------------
        // 3. Validate subscription ownership.
        // --------------------------------------------------

        if (input.subscriptionId) {
          const subscription =
            await tx.billingSubscription.findFirst({
              where: {
                id: input.subscriptionId,
                businessId: input.businessId,
              },
              select: {
                id: true,
              },
            });

          if (!subscription) {
            throw new Error(
              "Subscription does not belong to this business"
            );
          }
        }

        // --------------------------------------------------
        // 4. Select the actual provider account.
        // --------------------------------------------------

        const providerAccounts =
          await tx.billingProviderAccount.findMany({
            where: {
              provider: input.provider,
              isActive: true,
            },
            select: {
              id: true,
              provider: true,
              environment: true,
              credentialsRef: true,
            },
          });

        if (providerAccounts.length === 0) {
          throw new Error(
            `No active ${input.provider} provider account is configured`
          );
        }

        if (providerAccounts.length > 1) {
          throw new Error(
            `Multiple active ${input.provider} provider accounts found. Configure an explicit provider account selection policy.`
          );
        }

        const providerAccount = providerAccounts[0];

        if (!providerAccount) {
          throw new Error(
            `No active ${input.provider} provider account is configured`
          );
        }

        // --------------------------------------------------
        // 5. Create payment.
        // --------------------------------------------------

        const payment = await tx.billingPayment.create({
          data: {
            id: randomUUID(),

            businessId: input.businessId,
            subscriptionId: input.subscriptionId ?? null,
            invoiceId: input.invoiceId,

            provider: input.provider,
            method: input.method,

            status: BillingPaymentStatus.INITIATED,

            currency,
            amountMinor: input.amountMinor,

            providerFeeMinor: 0n,
            refundedMinor: 0n,
          },
        });

        // --------------------------------------------------
        // 6. Create payment attempt.
        // --------------------------------------------------

        const attempt = await tx.billingPaymentAttempt.create({
          data: {
            id: randomUUID(),

            businessId: input.businessId,
            paymentId: payment.id,

            provider: input.provider,

            attemptNumber: 1,

            status: BillingPaymentAttemptStatus.INITIATED,

            startedAt: new Date(),
          },
        });

        // --------------------------------------------------
        // 7. Create provider operation.
        // --------------------------------------------------

        await tx.billingProviderOperation.create({
          data: {
            id: randomUUID(),

            // CRITICAL FIX:
            // This must reference BillingProviderAccount.id.
            accountId: providerAccount.id,

            provider: input.provider,

            operationType: "INITIALIZE_PAYMENT",

            idempotencyKey: input.idempotencyKey,

            paymentId: payment.id,
            attemptId: attempt.id,

            status: BillingProviderOperationStatus.PENDING,

            attempts: 0,

            requestPayload: {
              businessId: input.businessId,
              invoiceId: input.invoiceId,
              paymentId: payment.id,
              attemptId: attempt.id,
              providerAccountId: providerAccount.id,
              environment: providerAccount.environment,
              amountMinor: input.amountMinor.toString(),
              currency,
              method: input.method,
            },
          },
        });

        // --------------------------------------------------
        // 8. Create command idempotency record.
        // --------------------------------------------------

        await tx.billingCommandIdempotency.create({
          data: {
            id: randomUUID(),

            scope,
            idempotencyKey: input.idempotencyKey,

            commandType: "INITIATE_PAYMENT",

            requestHash,

            status: "PROCESSING",

            resultReference: payment.id,
          },
        });

        return payment;
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  }

  /**
   * Persist the result returned by the provider adapter.
   * This does not confirm payment.
   */
  async recordInitializationResult(
    paymentId: string,
    attemptId: string,
    result: ProviderPaymentResult
  ) {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.billingPayment.findUnique({
        where: {
          id: paymentId,
        },
      });

      if (!payment) {
        throw new Error("Payment not found");
      }

      const attempt = await tx.billingPaymentAttempt.findFirst({
        where: {
          id: attemptId,
          paymentId,
        },
      });

      if (!attempt) {
        throw new Error("Payment attempt not found");
      }

      if (
        payment.status === BillingPaymentStatus.CONFIRMED
      ) {
        throw new Error(
          "Cannot initialize an already confirmed payment"
        );
      }

      await tx.billingPaymentAttempt.update({
        where: {
          id: attemptId,
        },
        data: {
          providerReference: result.providerReference,
          status: BillingPaymentAttemptStatus.PENDING,
        },
      });

      const updated = await tx.billingPayment.update({
        where: {
          id: paymentId,
        },
        data: {
          providerReference: result.providerReference,
          status: BillingPaymentStatus.PENDING,
          aggregateVersion: {
            increment: 1,
          },
        },
      });

      const operation = await tx.billingProviderOperation.findFirst({
        where: {
          paymentId,
          attemptId,
          operationType: "INITIALIZE_PAYMENT",
        },
      });

      if (!operation) {
        throw new Error(
          "Provider initialization operation not found while recording result.",
        );
      }

      await tx.billingProviderOperation.update({
        where: {
          id: operation.id,
        },
        data: {
          status: BillingProviderOperationStatus.SUCCEEDED,
          providerReference: result.providerReference,
          ...(result.rawResponse !== undefined
            ? { responsePayload: result.rawResponse }
            : {}),
          completedAt: new Date(),
        },
      });
      await tx.billingCommandIdempotency.updateMany({
        where: {
          resultReference: paymentId,
          commandType: "INITIATE_PAYMENT",
          status: "PROCESSING",
        },
        data: {
          status: "COMPLETED",

          response: {
            providerReference: result.providerReference,
            authorizationUrl:
              result.authorizationUrl ?? null,
          },

          completedAt: new Date(),
        },
      });

      return {
        payment: updated,
        providerReference: result.providerReference,
        authorizationUrl: result.authorizationUrl,
        accessCode: result.accessCode,
      };
    });
  }

  /**
   * IMPORTANT:
   * This method still performs payment confirmation independently.
   * For the final atomic subscription workflow, confirmation,
   * invoice allocation, subscription activation and outbox
   * creation must move into one shared transaction coordinator.
   */
  async confirmFromVerifiedProvider(input: {
    paymentId: string;
    providerReference: string;
    providerFeeMinor?: bigint;
    netAmountMinor?: bigint;
  }) {
    return prisma.$transaction(
      async (tx) => {
        const payment = await tx.billingPayment.findUnique({
          where: {
            id: input.paymentId,
          },
        });

        if (!payment) {
          throw new Error("Payment not found");
        }

        if (
          payment.providerReference !== input.providerReference
        ) {
          throw new Error("Provider reference mismatch");
        }

        if (
          payment.status === BillingPaymentStatus.CONFIRMED
        ) {
          return payment;
        }

        if (
          payment.status === BillingPaymentStatus.REFUNDED ||
          payment.status === BillingPaymentStatus.REVERSED
        ) {
          throw new Error(
            "A refunded or reversed payment cannot be confirmed"
          );
        }

        const updated = await tx.billingPayment.update({
          where: {
            id: payment.id,
          },
          data: {
            status: BillingPaymentStatus.CONFIRMED,

            providerFeeMinor:
              input.providerFeeMinor ??
              payment.providerFeeMinor,

            netAmountMinor:
              input.netAmountMinor ??
              payment.netAmountMinor,

            aggregateVersion: {
              increment: 1,
            },
          },
        });

        await tx.billingPaymentAttempt.updateMany({
          where: {
            paymentId: payment.id,
            status: {
              in: [
                BillingPaymentAttemptStatus.INITIATED,
                BillingPaymentAttemptStatus.PENDING,
              ],
            },
          },
          data: {
            status: BillingPaymentAttemptStatus.SUCCESS,
            completedAt: new Date(),
          },
        });

        return updated;
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  }

  async markFailed(
    paymentId: string,
    reason: string,
    providerReference?: string
  ) {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.billingPayment.findUnique({
        where: {
          id: paymentId,
        },
      });

      if (!payment) {
        throw new Error("Payment not found");
      }

      if (
        payment.status === BillingPaymentStatus.CONFIRMED
      ) {
        throw new Error(
          "A confirmed payment cannot be marked failed"
        );
      }

      const updated = await tx.billingPayment.update({
        where: {
          id: paymentId,
        },
        data: {
          status: BillingPaymentStatus.FAILED,
          failureReason: reason,

          providerReference:
            providerReference ?? payment.providerReference,

          aggregateVersion: {
            increment: 1,
          },
        },
      });

      await tx.billingPaymentAttempt.updateMany({
        where: {
          paymentId,
          status: {
            in: [
              BillingPaymentAttemptStatus.INITIATED,
              BillingPaymentAttemptStatus.PENDING,
            ],
          },
        },
        data: {
          status: BillingPaymentAttemptStatus.FAILED,
          failureReason: reason,
          completedAt: new Date(),
        },
      });

      return updated;
    });
  }

  async getPayment(
    businessId: string,
    paymentId: string
  ) {
    return prisma.billingPayment.findFirst({
      where: {
        id: paymentId,
        businessId,
      },
      include: {
        attempts: true,
        allocations: {
          include: {
            invoice: true,
          },
        },
        refunds: true,
      },
    });
  }

  async getPaymentByProviderReference(
    businessId: string,
    providerReference: string,
  ) {
    return prisma.billingPayment.findFirst({
      where: {
        businessId,
        providerReference,
        provider: BillingProvider.PAYSTACK,
      },
      include: {
        attempts: true,
        allocations: {
          include: {
            invoice: true,
          },
        },
        refunds: true,
      },
    });
  }

  async listPayments(
    businessId: string,
    take = 50
  ) {
    return prisma.billingPayment.findMany({
      where: {
        businessId,
      },
      take: Math.min(Math.max(take, 1), 100),
      orderBy: {
        createdAt: "desc",
      },
      include: {
        attempts: true,
        allocations: true,
      },
    });
  }
}
