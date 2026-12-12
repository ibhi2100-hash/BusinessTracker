
import { randomUUID } from "node:crypto";

import {
  BillingInvoiceStatus,
  BillingPaymentMethod,
  BillingPaymentStatus,
  BillingProvider,
  BillingRequestStatus,
} from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import { Prisma } from "../../../infrastructure/postgresql/prisma/generated/client.js";
import { prisma } from "../../../infrastructure/postgresql/prismaClient.js";

import { BillingInvoiceService } from "./billing-invoice.service.js";
import { BillingPaymentService } from "./billing-payment.service.js";
import { BillingProviderService } from "./billing-provider.service.js";

/* -------------------------------------------------------------------------- */
/*                                   TYPES                                    */
/* -------------------------------------------------------------------------- */

export interface InitializeSubscriptionCheckoutInput {
  businessId: string;
  userId: string;
  requestId: string;
  idempotencyKey: string;
}

export interface SubscriptionCheckoutResult {
  payment: unknown;
  invoice: unknown;
  checkout: {
    reference: string;
    authorizationUrl: string;
    accessCode?: string;
  };
}

interface CheckoutDependencies {
  invoiceService: BillingInvoiceService;
  paymentService: BillingPaymentService;
  providerService: BillingProviderService;
}

/* -------------------------------------------------------------------------- */
/*                         SUBSCRIPTION CHECKOUT SERVICE                       */
/* -------------------------------------------------------------------------- */

export class SubscriptionCheckoutService {
  private readonly invoiceService: BillingInvoiceService;
  private readonly paymentService: BillingPaymentService;
  private readonly providerService: BillingProviderService;

  private readonly callbackUrl: string;

  constructor(
    invoiceService: BillingInvoiceService,
    paymentService: BillingPaymentService,
    providerService: BillingProviderService,
    callbackUrl: string,
  ) {
    if (!callbackUrl?.trim()) {
      throw new Error(
        "BILLING_PAYMENT_CALLBACK_URL is required",
      );
    }

    this.invoiceService = invoiceService;
    this.paymentService = paymentService;
    this.providerService = providerService;
    this.callbackUrl = callbackUrl;
  }
  /* ------------------------------------------------------------------------ */
  /*                         INITIALIZE SUBSCRIPTION                          */
  /* ------------------------------------------------------------------------ */

  async initialize(
    input: InitializeSubscriptionCheckoutInput,
  ): Promise<SubscriptionCheckoutResult> {

    const {
      businessId,
      userId,
      requestId,
      idempotencyKey,
    } = input;

    if (!businessId?.trim()) {
      throw new Error("Business ID is required");
    }

    if (!userId?.trim()) {
      throw new Error("Authenticated user ID is required");
    }

    if (!requestId?.trim()) {
      throw new Error("Subscription request ID is required");
    }

    if (!idempotencyKey?.trim()) {
      throw new Error("An idempotency key is required");
    }

    /*
     * Do not trust the browser's idempotency key as the authoritative
     * identity of the checkout operation.
     *
     * The authenticated business and subscription request identify
     * this checkout operation.
     */
    const stableIdempotencyKey =
      `subscription-checkout:${businessId}:${requestId}`;

    /*
     * 1. Load and validate the subscription request.
     *
     * The requested plan version is loaded from the database.
     * No plan price or currency is accepted from the frontend.
     */
    const subscriptionRequest =
      await prisma.billingSubscriptionRequest.findFirst({
        where: {
          id: requestId,
          businessId,
          requestedBy: userId,
        },
        include: {
          requestedPlanVersionRecord: true,
          subscription: true,
          invoice: {
            include: {
              items: true,
            },
          },
        },
      });

    if (!subscriptionRequest) {
      throw new Error(
        "Subscription request was not found or does not belong to this user and business",
      );
    }

    if (
      subscriptionRequest.status !==
      BillingRequestStatus.PENDING
    ) {
      throw new Error(
        `Subscription request cannot be checked out because its status is ${subscriptionRequest.status}`,
      );
    }

    const planVersion =
      subscriptionRequest.requestedPlanVersionRecord;

    if (!planVersion) {
      throw new Error(
        "The requested subscription plan version was not found",
      );
    }

    /*
     * Ensure that the requested plan version belongs to the requested plan.
     */
    if (
      planVersion.planId !==
      subscriptionRequest.requestedPlanId
    ) {
      throw new Error(
        "The requested plan version does not match the subscription request",
      );
    }

    if (
      planVersion.planVersion !==
      subscriptionRequest.requestedPlanVersion
    ) {
      throw new Error(
        "The requested plan version is inconsistent",
      );
    }

    if (planVersion.priceMinor < 0n) {
      throw new Error("Subscription plan price is invalid");
    }

    const currency = planVersion.currency.toUpperCase();

    if (!currency) {
      throw new Error("Subscription plan currency is missing");
    }

    /*
     * Paystack requires a positive payment amount.
     * A zero-priced subscription should use a separate free-plan
     * activation workflow rather than initialize a payment.
     */
    if (planVersion.priceMinor <= 0n) {
      throw new Error(
        "This subscription plan does not require a Paystack payment",
      );
    }

    /*
     * 2. Find or create the invoice.
     *
     * BillingInvoice.subscriptionRequestId is unique.
     * This relationship prevents multiple invoices for the same request.
     */
    let invoice = await prisma.billingInvoice.findUnique({
      where: {
        subscriptionRequestId: requestId,
      },
      include: {
        items: true,
      },
    });

    if (invoice) {
      if (invoice.businessId !== businessId) {
        throw new Error(
          "Invoice does not belong to the authenticated business",
        );
      }

      if (invoice.currency !== currency) {
        throw new Error(
          "Existing invoice currency does not match the requested plan",
        );
      }

      /*
       * Prevent an existing invoice from being reused if its monetary
       * amount does not match the exact requested plan version.
       */
      if (
        invoice.totalMinor !== planVersion.priceMinor
      ) {
        throw new Error(
          "Existing invoice amount does not match the requested plan price",
        );
      }

      if (
        invoice.status === BillingInvoiceStatus.VOIDED ||
        invoice.status === BillingInvoiceStatus.CANCELLED
      ) {
        throw new Error(
          "The subscription invoice has been voided or cancelled",
        );
      }
    } else {
      const invoiceNumber = this.generateInvoiceNumber();

      try {
        invoice = await this.invoiceService.createDraft({
          businessId,
          ...(subscriptionRequest.subscriptionId != null
            ? { subscriptionId: subscriptionRequest.subscriptionId }
            : {}),
          subscriptionRequestId: requestId,
          invoiceNumber,
          currency,
          items: [
            {
              description:
                `Subscription plan ${subscriptionRequest.requestedPlanId} ` +
                `(version ${subscriptionRequest.requestedPlanVersion})`,
              quantity: 1,
              unitPriceMinor: planVersion.priceMinor,
              metadata: {
                requestId,
                planId: subscriptionRequest.requestedPlanId,
                planVersion:
                  subscriptionRequest.requestedPlanVersion,
                billingCycle: planVersion.billingCycle,
                intervalCount: planVersion.intervalCount,
              },
            },
          ],
        });
      } catch (error) {
        /*
         * Concurrent requests can race to create the unique invoice.
         * If another request wins, retrieve and reuse its invoice.
         */
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          const existingInvoice =
            await prisma.billingInvoice.findUnique({
              where: {
                subscriptionRequestId: requestId,
              },
              include: {
                items: true,
              },
            });

          if (!existingInvoice) {
            throw error;
          }

          invoice = existingInvoice;
        } else {
          throw error;
        }
      }
    }

    if (!invoice) {
      throw new Error("Subscription invoice could not be created or retrieved");
    }

    /*
     * 3. Issue the invoice.
     *
     * Existing issued or partially paid invoices are reused.
     */
    if (invoice.status === BillingInvoiceStatus.DRAFT) {
      await this.invoiceService.issueInvoice(invoice.id);

      invoice = await prisma.billingInvoice.findUniqueOrThrow({
        where: {
          id: invoice.id,
        },
        include: {
          items: true,
        },
      });
    }

    if (
      invoice.status !== BillingInvoiceStatus.ISSUED &&
      invoice.status !== BillingInvoiceStatus.PARTIALLY_PAID &&
      invoice.status !== BillingInvoiceStatus.OVERDUE
    ) {
      throw new Error(
        `Invoice cannot be paid from its current status: ${invoice.status}`,
      );
    }

    if (invoice.amountDueMinor <= 0n) {
      throw new Error(
        "This invoice has no outstanding balance",
      );
    }

    /*
     * 4. Create or reuse the payment.
     *
     * BillingPaymentService is responsible for:
     * - Validating invoice ownership.
     * - Validating currency and outstanding amount.
     * - Creating payment and attempt records.
     * - Creating provider operation records.
     * - Applying database idempotency.
     *
     * The amount and currency come exclusively from the invoice.
     */
    await this.paymentService.initiate({
      businessId,
      ...(subscriptionRequest.subscriptionId
        ? { subscriptionId: subscriptionRequest.subscriptionId }
        : {}),
      invoiceId: invoice.id,
      provider: BillingProvider.PAYSTACK,
      method: BillingPaymentMethod.OTHER,
      amountMinor: invoice.amountDueMinor,
      currency: invoice.currency,
      idempotencyKey: stableIdempotencyKey,
    });

    /*
     * 5. Retrieve the payment and its latest attempt.
     *
     * This also allows us to reuse the payment when the browser retries
     * initialization after a network interruption.
     */
    const payment = await prisma.billingPayment.findFirst({
      where: {
        businessId,
        invoiceId: invoice.id,
        provider: BillingProvider.PAYSTACK,
        status: {
          in: [
            BillingPaymentStatus.INITIATED,
            BillingPaymentStatus.PENDING,
          ],
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      include: {
        attempts: {
          orderBy: {
            attemptNumber: "desc",
          },
          take: 1,
        },
        operations: {
          orderBy: {
            createdAt: "desc",
          },
          take: 1,
        },
      },
    });

    if (!payment) {
      throw new Error(
        "Payment could not be created or retrieved",
      );
    }

    const latestAttempt = payment.attempts[0];

    if (!latestAttempt) {
      throw new Error(
        "Payment attempt was not created",
      );
    }

    /*
     * 6. Initialize Paystack.
     *
     * The provider service must:
     * - Resolve the real active Paystack provider account.
     * - Use its credentials.
     * - Persist provider operation details.
     * - Use a stable provider reference.
     *
     * It must NOT use businessId as BillingProviderAccount.id.
     */
    const providerResult =
      await this.providerService.initializePayment(
        payment.id,
        this.callbackUrl,
      );

    if (!providerResult?.authorizationUrl) {
      throw new Error(
        "Paystack did not return a payment authorization URL",
      );
    }

    if (!providerResult.reference) {
      throw new Error(
        "Paystack did not return a payment reference",
      );
    }

    /*
     * 7. Persist initialization result.
     *
     * This operation records the provider reference and checkout result.
     * It does not confirm the payment or activate the subscription.
     */
    const { accessCode, ...initializationResult } = providerResult;

    await this.paymentService.recordInitializationResult(
      payment.id,
      latestAttempt.id,
      {
        ...initializationResult,
        rawResponse:
          initializationResult.rawResponse as Prisma.InputJsonValue,
        ...(accessCode !== undefined ? { accessCode } : {}),
      },
    );

    /*
     * Reload the persisted payment after initialization.
     */
    const updatedPayment =
      await prisma.billingPayment.findFirst({
        where: {
          id: payment.id,
          businessId,
        },
        include: {
          attempts: true,
        },
      });

    if (!updatedPayment) {
      throw new Error(
        "Initialized payment could not be retrieved",
      );
    }

    return {
      payment: updatedPayment,
      invoice,
      checkout: {
        reference: providerResult.reference,
        authorizationUrl: providerResult.authorizationUrl,
        ...(providerResult.accessCode
          ? {
              accessCode: providerResult.accessCode,
            }
          : {}),
      },
    };
  }

  /* ------------------------------------------------------------------------ */
  /*                           INVOICE NUMBER                                 */
  /* ------------------------------------------------------------------------ */

  private generateInvoiceNumber(): string {
    const date = new Date();

    const year = date.getUTCFullYear();
    const month = String(
      date.getUTCMonth() + 1,
    ).padStart(2, "0");

    const day = String(
      date.getUTCDate(),
    ).padStart(2, "0");

    return `BIZ-${year}${month}${day}-${randomUUID()
      .replace(/-/g, "")
      .slice(0, 12)
      .toUpperCase()}`;
  }
}
