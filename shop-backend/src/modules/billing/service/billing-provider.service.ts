
import { randomUUID } from "node:crypto";

import {
  BillingProviderOperationStatus,
} from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import { prisma } from "../../../infrastructure/postgresql/prismaClient.js";
import { BillingProviderRegistry } from "../providers/billingProviderRegistry.js";

export class BillingProviderService {
  constructor(
    private readonly registry: BillingProviderRegistry,
  ) {}

  async initializePayment(
    paymentId: string,
    callbackUrl: string,
  ) {
    const payment = await prisma.billingPayment.findUnique({
      where: { id: paymentId },
      include: { business: true },
    });

    if (!payment) {
      throw new Error("Payment not found");
    }

    if (payment.providerReference) {
      throw new Error(
        "Payment already has a provider reference. Reuse its existing checkout result or reconcile its status.",
      );
    }

    const provider = this.registry.get(payment.provider);

    /*
     * Find the operation created by BillingPaymentService.
     *
     * A FAILED operation is also eligible for retry.
     * Do not create another operation simply because the first
     * initialization attempt failed.
     */
    const existingOperation =
      await prisma.billingProviderOperation.findFirst({
        where: {
          paymentId,
          operationType: "INITIALIZE_PAYMENT",
          status: {
            in: [
              BillingProviderOperationStatus.PENDING,
              BillingProviderOperationStatus.FAILED,
            ],
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      });

    if (!existingOperation) {
      const operation =
        await prisma.billingProviderOperation.findFirst({
          where: {
            paymentId,
            operationType: "INITIALIZE_PAYMENT",
          },
          orderBy: {
            createdAt: "desc",
          },
        });

      if (operation?.status === BillingProviderOperationStatus.PROCESSING) {
        throw new Error(
          "Payment initialization is already processing.",
        );
      }

      if (operation?.status === BillingProviderOperationStatus.SUCCEEDED) {
        throw new Error(
          "Payment initialization already succeeded. Retrieve the existing checkout result.",
        );
      }

      throw new Error(
        "No reusable initialization operation exists for this payment.",
      );
    }

    /*
     * Claim the operation and persist its provider reference
     * before making the external HTTP request.
     *
     * The reference is deliberately separate from idempotencyKey.
     */
    const operation = await prisma.$transaction(async (tx) => {
      const current = await tx.billingProviderOperation.findUnique({
        where: {
          id: existingOperation.id,
        },
      });

      if (!current) {
        throw new Error("Provider operation no longer exists.");
      }

      if (
        current.status !== BillingProviderOperationStatus.PENDING &&
        current.status !== BillingProviderOperationStatus.FAILED
      ) {
        throw new Error(
          `Provider operation cannot be initialized from status ${current.status}.`,
        );
      }

      const reference =
        current.providerReference ??
        `biztru-${randomUUID()}`;

      const claimed = await tx.billingProviderOperation.update({
        where: {
          id: current.id,
        },
        data: {
          status: BillingProviderOperationStatus.PROCESSING,
          providerReference: reference,
          attempts: {
            increment: 1,
          },
        },
      });

      return claimed;
    });

    const reference = operation.providerReference;

    if (!reference) {
      throw new Error(
        "Provider transaction reference could not be generated.",
      );
    }

    try {
      const email = await this.resolveBusinessBillingEmail(
        payment.businessId,
      );

      const result = await provider.initializePayment({
        reference,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        email,
        callbackUrl,
        metadata: {
          paymentId: payment.id,
          businessId: payment.businessId,
          operationId: operation.id,
        },
      });

      if (result.reference !== reference) {
        throw new Error(
          "Provider returned an unexpected transaction reference.",
        );
      }

      /*
       * Payment, attempt and operation success persistence
       * is handled by BillingPaymentService.recordInitializationResult().
       */
      return {
        paymentId: payment.id,
        reference: result.reference,
        providerReference: result.reference,
        authorizationUrl: result.authorizationUrl,
        accessCode: result.accessCode,
        rawResponse: result.rawResponse,
      };
    } catch (error) {
      await prisma.billingProviderOperation.update({
        where: {
          id: operation.id,
        },
        data: {
          status: BillingProviderOperationStatus.FAILED,
          lastError:
            error instanceof Error
              ? error.message
              : "Provider initialization failed",
          nextAttemptAt: new Date(Date.now() + 60_000),
        },
      });

      throw error;
    }
  }

  async verifyPayment(paymentId: string) {
    const payment = await prisma.billingPayment.findUnique({
      where: {
        id: paymentId,
      },
    });

    if (!payment) {
      throw new Error("Payment not found");
    }

    if (!payment.providerReference) {
      throw new Error("Payment has no provider reference");
    }

    const adapter = this.registry.get(payment.provider);

    const result = await adapter.verifyPayment({
      reference: payment.providerReference,
    });

    if (!result.successful) {
      return {
        verified: false,
        providerStatus: result.providerStatus,
        paymentId,
      };
    }

    if (
      result.amountMinor !== payment.amountMinor ||
      result.currency.toUpperCase() !==
        payment.currency.toUpperCase()
    ) {
      throw new Error(
        "Provider payment does not match local amount or currency.",
      );
    }

    /*
     * Return verified provider data.
     *
     * Do not activate subscriptions or confirm payments here.
     * The shared payment confirmation coordinator must perform
     * all confirmation and subscription side effects atomically.
     */
    return {
      verified: true,
      paymentId,
      providerResult: result,
    };
  }

  private async resolveBusinessBillingEmail(
    businessId: string,
  ) {
    const business = await prisma.business.findUnique({
      where: {
        id: businessId,
      },
      include: {
        owner: {
          select: {
            email: true,
          },
        },
      },
    });

    if (!business?.owner?.email) {
      throw new Error(
        "Business billing email could not be resolved.",
      );
    }

    return business.owner.email;
  }
}
