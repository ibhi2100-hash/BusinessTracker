
import { randomUUID } from "node:crypto";

import {
  BillingPaymentStatus,
  BillingPaymentAttemptStatus,
  BillingInvoiceStatus,
  BillingSubscriptionStatus,
  BillingRequestStatus,
  BillingAuditAction,
  BillingEventStatus,
  BillingLeaseStatus,
} from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import {
  prisma,
} from "../../../infrastructure/postgresql/prismaClient.js";

import {
  Prisma,
} from "../../../infrastructure/postgresql/prisma/generated/client.js";

import {
  BillingProviderService,
} from "./billing-provider.service.js";

import {
  BillingEntitlementService,
} from "./billing-entitlement.service.js";

import {
  BillingLeaseService,
} from "./billing-lease.service.js";

/* ============================================================
   TYPES
============================================================ */

type ConfirmPaymentInput = {
  paymentId: string;
  businessId: string;

  /**
   * Optional. Payment confirmation must not depend on a device
   * being registered or a lease being issued.
   */
  deviceId?: string | null;

  branchId?: string | null;
  actorUserId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
};

type ProviderVerification = {
  verified: boolean;
  paymentId: string;
  providerResult?: unknown;
};

type NormalizedProviderResult = {
  providerReference: string;
  amountMinor: bigint;
  currency: string;
  feeMinor: bigint;
  netAmountMinor: bigint | null;
  paidAt: Date | null;
};

type ConfirmationResult = {
  success: true;
  alreadyConfirmed: boolean;

  businessId: string;
  branchId: string | null;

  payment: {
    id: string;
    status: string;
    provider: string;
    providerReference: string | null;
    amountMinor: string;
    providerFeeMinor: string;
    netAmountMinor: string | null;
    currency: string;
    confirmedAt: Date | null;
  };

  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
    currency: string;
    totalMinor: string;
    amountPaidMinor: string;
    amountDueMinor: string;
    paidAt: Date | null;
  } | null;

  subscription: {
    id: string;
    status: string;
    planId: string;
    planVersion: number;
    billingCycle: string;
    currency: string;
    priceMinor: string;
    currentPeriodStart: Date | null;
    currentPeriodEnd: Date | null;
    gracePeriodEnd: Date | null;
    activatedAt: Date | null;
  };

  entitlements: Array<{
    key: string;
    value: Prisma.JsonValue;
    source: string;
    validFrom: Date;
    validUntil: Date | null;
  }>;

  entitlementRevision: string;

  lease: {
    id: string;
    signedToken: string;
    status: string;
    issuedAt: Date;
    expiresAt: Date;
    gracePeriodEnd: Date | null;
    deviceId: string;
    branchId: string | null;
  } | null;

  leaseProvisioning: "ISSUED" | "PENDING" | "NOT_REQUESTED";

  accessState: "ACTIVE" | "PENDING_LEASE";

  confirmedAt: Date;
};

type TransactionResult = {
  alreadyConfirmed: boolean;
  businessId: string;
  branchId: string | null;
  payment: any;
  invoice: any;
  subscription: any;
  entitlements: any[];
  entitlementRevision: bigint;
  confirmedAt: Date;
};

/* ============================================================
   SERVICE
============================================================ */

export class BillingPaymentConfirmationService {
  constructor(
    private readonly providerService: BillingProviderService,
    private readonly entitlementService: BillingEntitlementService,
    private readonly leaseService: BillingLeaseService,
  ) {}

  /* ==========================================================
     PUBLIC ENTRY POINT
  ========================================================== */

  async confirm(
    input: ConfirmPaymentInput,
  ): Promise<ConfirmationResult> {
    this.validateInput(input);

    const existingPayment = await prisma.billingPayment.findFirst({
      where: {
        id: input.paymentId,
        businessId: input.businessId,
      },
      include: {
        invoice: {
          include: {
            subscriptionRequest: {
              include: {
                requestedPlanVersionRecord: true,
                subscription: true,
              },
            },
          },
        },
        subscription: true,
      },
    });

    if (!existingPayment) {
      throw new Error(
        "Billing payment was not found for this business.",
      );
    }

    if (
      existingPayment.status === BillingPaymentStatus.REFUNDED ||
      existingPayment.status === BillingPaymentStatus.REVERSED ||
      existingPayment.status === BillingPaymentStatus.PARTIALLY_REFUNDED
    ) {
      throw new Error(
        `Cannot confirm a payment with status ${existingPayment.status}.`,
      );
    }

    let providerData: NormalizedProviderResult | null = null;

    /*
     * Do not call the provider again when the payment has already
     * been confirmed. The database transaction below will still
     * repair incomplete local settlement if necessary.
     */
    if (
      existingPayment.status !== BillingPaymentStatus.CONFIRMED
    ) {
      const verification =
        (await this.providerService.verifyPayment(
          input.paymentId,
        )) as ProviderVerification;

      if (
        !verification ||
        verification.verified !== true ||
        verification.paymentId !== input.paymentId
      ) {
        throw new Error(
          "Payment could not be verified by the payment provider.",
        );
      }

      providerData = this.normalizeProviderResult(
        verification.providerResult,
        existingPayment.providerReference,
      );

      this.validateProviderPayment(
        existingPayment,
        providerData,
      );
    }

    /*
     * Serializable transactions protect invoice settlement and
     * allocation against concurrent confirmation requests.
     *
     * Retry PostgreSQL serialization conflicts.
     */
    const transactionResult = await this.runSerializableTransaction(
      () =>
        prisma.$transaction(
          async (tx) =>
            this.confirmInsideTransaction(
              tx,
              input,
              providerData,
            ),
          {
            isolationLevel:
              Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 10_000,
            timeout: 30_000,
          },
        ),
    );

    /*
     * Lease provisioning is deliberately outside the financial
     * transaction. A lease signing or device error must never
     * roll back a successfully confirmed payment.
     */
    let lease: ConfirmationResult["lease"] = null;

    let leaseProvisioning:
      ConfirmationResult["leaseProvisioning"] = "NOT_REQUESTED";

    if (input.deviceId) {
      leaseProvisioning = "PENDING";

      try {
        const issuedLease = await this.issueOrReuseLease({
          businessId: transactionResult.businessId,
          subscriptionId: transactionResult.subscription.id,
          deviceId: input.deviceId,
          branchId: input.branchId ?? null,
        });

        lease = {
          id: issuedLease.id,
          signedToken: issuedLease.signedToken,
          status: issuedLease.status,
          issuedAt: issuedLease.issuedAt,
          expiresAt: issuedLease.expiresAt,
          gracePeriodEnd: issuedLease.gracePeriodEnd,
          deviceId: input.deviceId,
          branchId: input.branchId ?? null,
        };

        leaseProvisioning = "ISSUED";
      } catch (error) {
        await this.recordLeaseProvisioningFailure({
          businessId: transactionResult.businessId,
          subscriptionId: transactionResult.subscription.id,
          deviceId: input.deviceId,
          branchId: input.branchId ?? null,
          error,
        });

        leaseProvisioning = "PENDING";
      }
    }

    const payment = transactionResult.payment;
    const invoice = transactionResult.invoice;
    const subscription = transactionResult.subscription;

    return {
      success: true,

      alreadyConfirmed: transactionResult.alreadyConfirmed,

      businessId: transactionResult.businessId,
      branchId: transactionResult.branchId,

      payment: {
        id: payment.id,
        status: payment.status,
        provider: payment.provider,
        providerReference: payment.providerReference,
        amountMinor: payment.amountMinor.toString(),
        providerFeeMinor: payment.providerFeeMinor.toString(),
        netAmountMinor:
          payment.netAmountMinor?.toString() ?? null,
        currency: payment.currency,
        confirmedAt: payment.confirmedAt,
      },

      invoice: invoice
        ? {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            status: invoice.status,
            currency: invoice.currency,
            totalMinor: invoice.totalMinor.toString(),
            amountPaidMinor: invoice.amountPaidMinor.toString(),
            amountDueMinor: invoice.amountDueMinor.toString(),
            paidAt: invoice.paidAt,
          }
        : null,

      subscription: {
        id: subscription.id,
        status: subscription.status,
        planId: subscription.planId,
        planVersion: subscription.planVersion,
        billingCycle: subscription.billingCycle,
        currency: subscription.currency,
        priceMinor: subscription.priceMinor.toString(),
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        gracePeriodEnd: subscription.gracePeriodEnd,
        activatedAt: subscription.activatedAt,
      },

      entitlements: transactionResult.entitlements.map(
        (item) => ({
          key: item.entitlementKey,
          value: item.value,
          source: item.source,
          validFrom: item.validFrom,
          validUntil: item.validUntil,
        }),
      ),

      entitlementRevision:
        transactionResult.entitlementRevision.toString(),

      lease,
      leaseProvisioning,

      accessState:
        subscription.status === BillingSubscriptionStatus.ACTIVE &&
        (!input.deviceId || lease)
          ? "ACTIVE"
          : "PENDING_LEASE",

      confirmedAt: transactionResult.confirmedAt,
    };
  }

  /* ==========================================================
     INPUT VALIDATION
  ========================================================== */

  private validateInput(input: ConfirmPaymentInput): void {
    if (!input.paymentId?.trim()) {
      throw new Error("paymentId is required.");
    }

    if (!input.businessId?.trim()) {
      throw new Error("businessId is required.");
    }

    if (input.deviceId !== undefined && input.deviceId !== null) {
      if (!input.deviceId.trim()) {
        throw new Error("deviceId cannot be empty.");
      }
    }
  }

  /* ==========================================================
     PROVIDER NORMALIZATION
  ========================================================== */

  private normalizeProviderResult(
    raw: unknown,
    storedReference: string | null,
  ): NormalizedProviderResult {
    if (!raw || typeof raw !== "object") {
      throw new Error(
        "Payment provider returned an invalid verification result.",
      );
    }

    /*
     * Support common adapter response wrappers:
     * { reference, amountMinor, ... }
     * { data: { reference, amount, ... } }
     *
     * Prefer the normalized adapter properties.
     */
    const outer = raw as Record<string, any>;

    const result =
      outer.data && typeof outer.data === "object"
        ? outer.data as Record<string, any>
        : outer;

    const reference =
      result.reference ??
      result.providerReference ??
      result.transactionReference ??
      storedReference;

    const amount =
      result.amountMinor ??
      result.amount_minor ??
      result.amount;

    const currency = result.currency;

    const fee =
      result.feeMinor ??
      result.fee_minor ??
      result.fees ??
      0;

    const net =
      result.netAmountMinor ??
      result.net_amount_minor ??
      result.netAmount ??
      null;

    if (
      typeof reference !== "string" ||
      !reference.trim()
    ) {
      throw new Error(
        "Verified provider result does not contain a transaction reference.",
      );
    }

    if (amount === undefined || amount === null) {
      throw new Error(
        "Verified provider result does not contain the transaction amount.",
      );
    }

    if (
      typeof currency !== "string" ||
      !currency.trim()
    ) {
      throw new Error(
        "Verified provider result does not contain the transaction currency.",
      );
    }

    const amountMinor = this.toBigInt(amount, "provider amount");
    const feeMinor = this.toBigInt(fee, "provider fee");

    const netAmountMinor =
      net === null || net === undefined
        ? null
        : this.toBigInt(net, "provider net amount");

    if (amountMinor <= 0n || feeMinor < 0n) {
      throw new Error(
        "Provider returned an invalid payment amount or fee.",
      );
    }

    if (
      netAmountMinor !== null &&
      netAmountMinor < 0n
    ) {
      throw new Error(
        "Provider returned an invalid net payment amount.",
      );
    }

    /*
     * If the provider supplies a net amount, validate its arithmetic.
     */
    if (
      netAmountMinor !== null &&
      netAmountMinor !== amountMinor - feeMinor
    ) {
      throw new Error(
        "Provider net amount does not match the payment amount less provider fees.",
      );
    }

    return {
      providerReference: reference,
      amountMinor,
      currency: currency.toUpperCase(),
      feeMinor,
      netAmountMinor,
      paidAt: this.parseDate(
        result.paidAt ??
        result.paid_at ??
        result.transactionDate ??
        result.transaction_date,
      ),
    };
  }

  private toBigInt(
    value: unknown,
    fieldName: string,
  ): bigint {
    try {
      if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "bigint"
      ) {
        throw new Error();
      }

      if (
        typeof value === "number" &&
        (!Number.isSafeInteger(value) || value < 0)
      ) {
        throw new Error();
      }

      return BigInt(value);
    } catch {
      throw new Error(
        `Invalid ${fieldName} returned by payment provider.`,
      );
    }
  }

  private parseDate(value: unknown): Date | null {
    if (!value) return null;

    const date = new Date(String(value));

    return Number.isNaN(date.getTime())
      ? null
      : date;
  }

  private validateProviderPayment(
    payment: {
      id: string;
      providerReference: string | null;
      amountMinor: bigint;
      currency: string;
    },
    provider: NormalizedProviderResult,
  ): void {
    if (
      payment.providerReference &&
      payment.providerReference !== provider.providerReference
    ) {
      throw new Error(
        "Provider reference does not match the stored payment reference.",
      );
    }

    if (payment.amountMinor !== provider.amountMinor) {
      throw new Error(
        "Verified provider amount does not match the stored payment amount.",
      );
    }

    if (
      payment.currency.toUpperCase() !== provider.currency
    ) {
      throw new Error(
        "Verified provider currency does not match the stored payment currency.",
      );
    }
  }

  /* ==========================================================
     SERIALIZABLE RETRY
  ========================================================== */

  private async runSerializableTransaction<T>(
    operation: () => Promise<T>,
  ): Promise<T> {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await operation();
      } catch (error) {
        const prismaError = error as {
          code?: string;
        };

        if (
          prismaError.code === "P2034" &&
          attempt < maxAttempts
        ) {
          continue;
        }

        throw error;
      }
    }

    throw new Error(
      "Billing transaction could not be completed after retries.",
    );
  }

  /* ==========================================================
     MAIN DATABASE TRANSACTION
  ========================================================== */

  private async confirmInsideTransaction(
    tx: Prisma.TransactionClient,
    input: ConfirmPaymentInput,
    providerData: NormalizedProviderResult | null,
  ): Promise<TransactionResult> {
    const now = new Date();

    /*
     * Load the payment again inside the transaction.
     * The earlier read is only used to determine whether provider
     * verification is necessary.
     */
    let payment = await tx.billingPayment.findFirst({
      where: {
        id: input.paymentId,
        businessId: input.businessId,
      },
      include: {
        invoice: {
          include: {
            subscriptionRequest: {
              include: {
                requestedPlanVersionRecord: true,
                subscription: true,
              },
            },
          },
        },
        subscription: true,
      },
    });

    if (!payment) {
      throw new Error(
        "Payment does not belong to this business.",
      );
    }

    if (
      payment.status === BillingPaymentStatus.REFUNDED ||
      payment.status === BillingPaymentStatus.REVERSED ||
      payment.status === BillingPaymentStatus.PARTIALLY_REFUNDED
    ) {
      throw new Error(
        `Cannot confirm a payment with status ${payment.status}.`,
      );
    }

    const alreadyConfirmed =
      payment.status === BillingPaymentStatus.CONFIRMED;

    if (!alreadyConfirmed && !providerData) {
      throw new Error(
        "Provider verification data is required to confirm this payment.",
      );
    }

    if (!alreadyConfirmed) {
      this.validateProviderPayment(payment, providerData!);

      payment = await tx.billingPayment.update({
        where: {
          id: payment.id,
        },
        data: {
          status: BillingPaymentStatus.CONFIRMED,
          providerReference: providerData!.providerReference,
          providerFeeMinor: providerData!.feeMinor,
          netAmountMinor: providerData!.netAmountMinor,
          confirmedAt: providerData!.paidAt ?? now,
          failureReason: null,
          aggregateVersion: {
            increment: 1,
          },
        },
        include: {
          invoice: {
            include: {
              subscriptionRequest: {
                include: {
                  requestedPlanVersionRecord: true,
                  subscription: true,
                },
              },
            },
          },
          subscription: true,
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
          providerReference: providerData!.providerReference,
          completedAt: now,
        },
      });
    }

    /*
     * A confirmed payment must have a corresponding invoice for this
     * subscription checkout workflow.
     */
    if (!payment.invoiceId || !payment.invoice) {
      throw new Error(
        "The confirmed payment is not linked to an invoice.",
      );
    }

    const invoiceId = payment.invoiceId;

    let invoice = await tx.billingInvoice.findFirst({
      where: {
        id: invoiceId,
        businessId: input.businessId,
      },
      include: {
        subscriptionRequest: {
          include: {
            requestedPlanVersionRecord: true,
            subscription: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new Error(
        "The payment invoice could not be found for this business.",
      );
    }

    if (
      invoice.status === BillingInvoiceStatus.VOIDED ||
      invoice.status === BillingInvoiceStatus.CANCELLED
    ) {
      throw new Error(
        "Cannot settle a voided or cancelled invoice.",
      );
    }

    if (
      invoice.currency.toUpperCase() !==
      payment.currency.toUpperCase()
    ) {
      throw new Error(
        "Payment and invoice currencies do not match.",
      );
    }

    /*
     * Resolve the subscription before settling the invoice.
     */
    let subscription = payment.subscription;

    const subscriptionRequest =
      invoice.subscriptionRequest;

    if (!subscription && invoice.subscriptionId) {
      subscription = await tx.billingSubscription.findFirst({
        where: {
          id: invoice.subscriptionId,
          businessId: input.businessId,
        },
        include: {
          planVersionRecord: true,
        },
      });
    }

    if (
      !subscription &&
      subscriptionRequest?.subscriptionId
    ) {
      subscription = await tx.billingSubscription.findFirst({
        where: {
          id: subscriptionRequest.subscriptionId,
          businessId: input.businessId,
        },
        include: {
          planVersionRecord: true,
        },
      });
    }

    /*
     * If this invoice belongs to a subscription request that does not
     * yet have a subscription, create the subscription using the
     * exact requested plan version.
     */
    if (subscriptionRequest && !subscription) {
      if (
        subscriptionRequest.status === BillingRequestStatus.REJECTED ||
        subscriptionRequest.status === BillingRequestStatus.CANCELLED
      ) {
        throw new Error(
          "Cannot activate a rejected or cancelled subscription request.",
        );
      }

      const planVersion =
        subscriptionRequest.requestedPlanVersionRecord;

      if (!planVersion) {
        throw new Error(
          "The requested subscription plan version could not be found.",
        );
      }

      subscription = await tx.billingSubscription.create({
        data: {
          id: randomUUID(),
          businessId: input.businessId,
          planId: subscriptionRequest.requestedPlanId,
          planVersion: subscriptionRequest.requestedPlanVersion,
          status: BillingSubscriptionStatus.PENDING,
          billingCycle: planVersion.billingCycle,
          currency: planVersion.currency,
          priceMinor: planVersion.priceMinor,
        },
        include: {
          planVersionRecord: true,
        },
      });

      await tx.billingSubscriptionRequest.update({
        where: {
          id: subscriptionRequest.id,
        },
        data: {
          subscriptionId: subscription.id,
          status: BillingRequestStatus.APPROVED,
          reviewedAt: subscriptionRequest.reviewedAt ?? now,
          aggregateVersion: {
            increment: 1,
          },
        },
      });
    }

    if (!subscription) {
      throw new Error(
        "A subscription could not be resolved from this invoice.",
      );
    }

    if (subscription.businessId !== input.businessId) {
      throw new Error(
        "Subscription belongs to a different business.",
      );
    }

    /*
     * Keep the invoice linked to the subscription.
     */
    if (invoice.subscriptionId !== subscription.id) {
      invoice = await tx.billingInvoice.update({
        where: {
          id: invoice.id,
        },
        data: {
          subscriptionId: subscription.id,
          aggregateVersion: {
            increment: 1,
          },
        },
        include: {
          subscriptionRequest: {
            include: {
              requestedPlanVersionRecord: true,
              subscription: true,
            },
          },
        },
      });
    }

    /* ========================================================
       PAYMENT ALLOCATION AND INVOICE SETTLEMENT
    ======================================================== */

    const existingAllocation =
      await tx.billingPaymentAllocation.findUnique({
        where: {
          paymentId_invoiceId: {
            paymentId: payment.id,
            invoiceId: invoice.id,
          },
        },
      });

    if (!existingAllocation) {
      if (invoice.amountDueMinor <= 0n) {
        throw new Error(
          "Invoice is already settled but this payment has no allocation against it.",
        );
      }

      /*
       * Calculate the payment's unrefunded balance and subtract
       * allocations already used against other invoices.
       */
      const allocations =
        await tx.billingPaymentAllocation.aggregate({
          where: {
            paymentId: payment.id,
          },
          _sum: {
            amountMinor: true,
          },
        });

      const alreadyAllocated =
        allocations._sum.amountMinor ?? 0n;

      const unrefundedPaymentBalance =
        payment.amountMinor - payment.refundedMinor;

      const availablePaymentBalance =
        unrefundedPaymentBalance - alreadyAllocated;

      if (availablePaymentBalance < invoice.amountDueMinor) {
        throw new Error(
          "Payment does not have sufficient unallocated balance to settle the invoice.",
        );
      }

      /*
       * For a subscription checkout, require the payment to match
       * the remaining invoice balance exactly. This avoids silently
       * accepting an overpayment or leaving unexplained credit.
       */
      if (availablePaymentBalance !== invoice.amountDueMinor) {
        throw new Error(
          "Payment amount does not exactly match the outstanding invoice balance.",
        );
      }

      const allocationAmount = invoice.amountDueMinor;

      await tx.billingPaymentAllocation.create({
        data: {
          id: randomUUID(),
          businessId: input.businessId,
          paymentId: payment.id,
          invoiceId: invoice.id,
          amountMinor: allocationAmount,
        },
      });

      /*
       * IMPORTANT:
       * This update writes the settled invoice to PostgreSQL.
       */
      const updatedAmountPaid =
        invoice.amountPaidMinor + allocationAmount;

      const updatedAmountDue =
        invoice.totalMinor - updatedAmountPaid;

      if (updatedAmountDue < 0n) {
        throw new Error(
          "Payment allocation would overpay the invoice.",
        );
      }

      await tx.billingInvoice.update({
        where: {
          id: invoice.id,
        },
        data: {
          amountPaidMinor: updatedAmountPaid,
          amountDueMinor: updatedAmountDue,
          status:
            updatedAmountDue === 0n
              ? BillingInvoiceStatus.PAID
              : BillingInvoiceStatus.PARTIALLY_PAID,
          paidAt:
            updatedAmountDue === 0n
              ? now
              : null,
          aggregateVersion: {
            increment: 1,
          },
        },
      });
    } else {
      /*
       * Existing allocation means this confirmation is being retried.
       * Do not create another allocation or add its amount twice.
       */
      if (existingAllocation.amountMinor <= 0n) {
        throw new Error(
          "Existing payment allocation has an invalid amount.",
        );
      }
    }

    /*
     * CRITICAL FIX:
     *
     * Reload the invoice after the update. The original invoice object
     * still contains the old status and amountDueMinor.
     */
    invoice = await tx.billingInvoice.findFirst({
      where: {
        id: invoice.id,
        businessId: input.businessId,
      },
      include: {
        subscriptionRequest: {
          include: {
            requestedPlanVersionRecord: true,
            subscription: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new Error(
        "Invoice could not be reloaded after payment allocation.",
      );
    }

    /*
     * Never activate a subscription unless the database now confirms
     * that the invoice is fully paid.
     */
    if (
      invoice.status !== BillingInvoiceStatus.PAID ||
      invoice.amountDueMinor !== 0n ||
      invoice.amountPaidMinor !== invoice.totalMinor
    ) {
      throw new Error(
        "Subscription cannot be activated before its invoice is fully paid.",
      );
    }

    /* ========================================================
       SUBSCRIPTION ACTIVATION
    ======================================================== */

    const wasSubscriptionActive =
      subscription.status === BillingSubscriptionStatus.ACTIVE;

    if (!wasSubscriptionActive) {
      subscription = await this.activateSubscriptionInTransaction(
        tx,
        subscription.id,
        payment.id,
        now,
      );
    } else {
      /*
       * Load the current complete subscription record.
       * Do not reset the existing subscription period on a retry.
       */
      subscription = await tx.billingSubscription.findUniqueOrThrow({
        where: {
          id: subscription.id,
        },
        include: {
          planVersionRecord: true,
        },
      });
    }

    /* ========================================================
       BRANCH VALIDATION
    ======================================================== */

    if (input.branchId) {
      const branch = await tx.branch.findFirst({
        where: {
          id: input.branchId,
          businessId: input.businessId,
          isActive: true,
        },
      });

      if (!branch) {
        throw new Error(
          "The supplied branch does not belong to this business or is inactive.",
        );
      }
    }

    /* ========================================================
       ENTITLEMENT REBUILD
    ======================================================== */

    /*
     * The entitlement service accepts the transaction client.
     * Therefore its writes participate in this same transaction.
     */
    await this.entitlementService.rebuildForBusiness(
      input.businessId,
      tx,
    );

    const entitlements =
      await tx.billingEntitlement.findMany({
        where: {
          businessId: input.businessId,
          status: "ACTIVE",
          OR: [
            { validUntil: null },
            { validUntil: { gt: now } },
          ],
        },
        orderBy: {
          entitlementKey: "asc",
        },
      });

    /* ========================================================
       SYNC REVISION
    ======================================================== */

    /*
     * A fresh business billing sync state starts at revision 1.
     * Existing state is incremented only when a new payment
     * confirmation is being processed.
     *
     * On an idempotent retry, do not increment the revision again.
     */
    let syncState = await tx.billingSyncState.findUnique({
      where: {
        businessId: input.businessId,
      },
    });

    if (!syncState) {
      syncState = await tx.billingSyncState.create({
        data: {
          businessId: input.businessId,
          revision: 1n,
        },
      });
    } else if (!alreadyConfirmed || !wasSubscriptionActive) {
      syncState = await tx.billingSyncState.update({
        where: {
          businessId: input.businessId,
        },
        data: {
          revision: {
            increment: 1n,
          },
        },
      });
    }

    /* ========================================================
       BILLING EVENTS AND OUTBOX
    ======================================================== */

    if (!alreadyConfirmed) {
      await this.writeBillingEvent(tx, {
        businessId: input.businessId,
        aggregateType: "BILLING_PAYMENT",
        aggregateId: payment.id,
        aggregateVersion: payment.aggregateVersion,
        eventType: "billing.payment.confirmed",
        payload: {
          paymentId: payment.id,
          invoiceId: invoice.id,
          subscriptionId: subscription.id,
          amountMinor: payment.amountMinor.toString(),
          currency: payment.currency,
          provider: payment.provider,
          providerReference: payment.providerReference,
        },
      });
    }

    /*
     * Publish an invoice-paid event only when the invoice is settled
     * by this payment. Its aggregate version is the version returned
     * by the database after settlement.
     */
    if (!alreadyConfirmed || !existingAllocation) {
      await this.writeBillingEvent(tx, {
        businessId: input.businessId,
        aggregateType: "BILLING_INVOICE",
        aggregateId: invoice.id,
        aggregateVersion: invoice.aggregateVersion,
        eventType: "billing.invoice.paid",
        payload: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          paymentId: payment.id,
          subscriptionId: subscription.id,
          totalMinor: invoice.totalMinor.toString(),
          amountPaidMinor: invoice.amountPaidMinor.toString(),
          amountDueMinor: invoice.amountDueMinor.toString(),
          status: invoice.status,
        },
      });
    }

    if (!wasSubscriptionActive) {
      await this.writeBillingEvent(tx, {
        businessId: input.businessId,
        aggregateType: "BILLING_SUBSCRIPTION",
        aggregateId: subscription.id,
        aggregateVersion: subscription.aggregateVersion,
        eventType: "billing.subscription.activated",
        payload: {
          subscriptionId: subscription.id,
          businessId: input.businessId,
          paymentId: payment.id,
          invoiceId: invoice.id,
          status: subscription.status,
          currentPeriodStart:
            subscription.currentPeriodStart?.toISOString() ?? null,
          currentPeriodEnd:
            subscription.currentPeriodEnd?.toISOString() ?? null,
          entitlementCount: entitlements.length,
          entitlementRevision: syncState.revision.toString(),
        },
      });
    }

    /* ========================================================
       AUDIT LOG
    ======================================================== */

    if (!alreadyConfirmed || !wasSubscriptionActive) {
      await tx.billingAuditLog.create({
        data: {
          id: randomUUID(),
          businessId: input.businessId,
          actorUserId: input.actorUserId ?? null,
          action: BillingAuditAction.ACTIVATED,
          entityType: "BillingSubscription",
          entityId: subscription.id,
          reason:
            "Subscription activated after verified payment and full invoice settlement.",
          afterData: {
            status: subscription.status,
            paymentId: payment.id,
            invoiceId: invoice.id,
            invoiceStatus: invoice.status,
            amountPaidMinor:
              invoice.amountPaidMinor.toString(),
            amountDueMinor:
              invoice.amountDueMinor.toString(),
            entitlementCount: entitlements.length,
            entitlementRevision: syncState.revision.toString(),
          },
          metadata: {
            deviceId: input.deviceId ?? null,
            branchId: input.branchId ?? null,
            provider: payment.provider,
            providerReference: payment.providerReference,
          },
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
      });
    }

    /* ========================================================
       FINAL AUTHORITATIVE READ
    ======================================================== */

    const finalPayment =
      await tx.billingPayment.findUniqueOrThrow({
        where: {
          id: payment.id,
        },
      });

    const finalInvoice =
      await tx.billingInvoice.findUniqueOrThrow({
        where: {
          id: invoice.id,
        },
      });

    const finalSubscription =
      await tx.billingSubscription.findUniqueOrThrow({
        where: {
          id: subscription.id,
        },
      });

    return {
      alreadyConfirmed,
      businessId: input.businessId,
      branchId: input.branchId ?? null,
      payment: finalPayment,
      invoice: finalInvoice,
      subscription: finalSubscription,
      entitlements,
      entitlementRevision: syncState.revision,
      confirmedAt: finalPayment.confirmedAt ?? now,
    };
  }

  /* ==========================================================
     SUBSCRIPTION ACTIVATION
  ========================================================== */

  private async activateSubscriptionInTransaction(
    tx: Prisma.TransactionClient,
    subscriptionId: string,
    paymentId: string,
    now: Date,
  ) {
    const subscription =
      await tx.billingSubscription.findUnique({
        where: {
          id: subscriptionId,
        },
        include: {
          planVersionRecord: true,
        },
      });

    if (!subscription) {
      throw new Error("Subscription was not found.");
    }

    if (
      subscription.status === BillingSubscriptionStatus.SUSPENDED ||
      subscription.status === BillingSubscriptionStatus.CANCELLED ||
      subscription.status === BillingSubscriptionStatus.EXPIRED
    ) {
      throw new Error(
        `Cannot activate a subscription with status ${subscription.status}.`,
      );
    }

    if (
      subscription.status === BillingSubscriptionStatus.ACTIVE
    ) {
      return subscription;
    }

    const planVersion =
      subscription.planVersionRecord;

    if (!planVersion) {
      throw new Error(
        "The subscription's plan version could not be loaded.",
      );
    }

    /*
     * Protect against plan changes or inconsistent subscription pricing.
     */
    if (
      subscription.priceMinor !== planVersion.priceMinor ||
      subscription.currency.toUpperCase() !==
        planVersion.currency.toUpperCase() ||
      subscription.billingCycle !== planVersion.billingCycle
    ) {
      throw new Error(
        "Subscription pricing does not match its selected plan version.",
      );
    }

    const periodEnd = this.calculatePeriodEnd(
      now,
      subscription.billingCycle,
      planVersion.intervalCount,
    );

    const updated =
      await tx.billingSubscription.update({
        where: {
          id: subscription.id,
        },
        data: {
          status: BillingSubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          activatedAt: now,
          gracePeriodEnd: null,
          aggregateVersion: {
            increment: 1,
          },
        },
        include: {
          planVersionRecord: true,
        },
      });

    await tx.billingAuditLog.create({
      data: {
        id: randomUUID(),
        businessId: subscription.businessId,
        action: BillingAuditAction.ACTIVATED,
        entityType: "BillingSubscription",
        entityId: subscription.id,
        reason:
          "Subscription activated following verified payment and invoice settlement.",
        beforeData: {
          status: subscription.status,
        },
        afterData: {
          status: BillingSubscriptionStatus.ACTIVE,
          paymentId,
          currentPeriodStart: now.toISOString(),
          currentPeriodEnd:
            periodEnd?.toISOString() ?? null,
        },
      },
    });

    return updated;
  }

  /* ==========================================================
     BILLING PERIOD CALCULATION
  ========================================================== */

  private calculatePeriodEnd(
    start: Date,
    cycle: string,
    intervalCount: number,
  ): Date | null {
    if (
      !Number.isInteger(intervalCount) ||
      intervalCount < 1
    ) {
      throw new Error(
        "Invalid subscription intervalCount.",
      );
    }

    const end = new Date(start);

    switch (cycle) {
      case "MONTHLY":
        end.setMonth(end.getMonth() + intervalCount);
        return end;

      case "QUARTERLY":
        end.setMonth(
          end.getMonth() + 3 * intervalCount,
        );
        return end;

      case "YEARLY":
        end.setFullYear(
          end.getFullYear() + intervalCount,
        );
        return end;

      case "LIFETIME":
        return null;

      default:
        throw new Error(
          `Unsupported billing cycle: ${cycle}`,
        );
    }
  }

  /* ==========================================================
     BILLING EVENT + OUTBOX
  ========================================================== */

  private async writeBillingEvent(
    tx: Prisma.TransactionClient,
    input: {
      businessId: string;
      aggregateType: string;
      aggregateId: string;
      aggregateVersion: number;
      eventType: string;
      payload: Prisma.InputJsonValue;
    },
  ): Promise<void> {
    const event = await tx.billingEvent.upsert({
      where: {
        aggregateType_aggregateId_aggregateVersion: {
          aggregateType: input.aggregateType,
          aggregateId: input.aggregateId,
          aggregateVersion: input.aggregateVersion,
        },
      },
      create: {
        id: randomUUID(),
        businessId: input.businessId,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        aggregateVersion: input.aggregateVersion,
        eventType: input.eventType,
        payload: input.payload,
      },
      update: {},
    });

    await tx.billingOutbox.upsert({
      where: {
        eventId_destination: {
          eventId: event.id,
          destination: "BILLING_SYNC",
        },
      },
      create: {
        id: randomUUID(),
        eventId: event.id,
        destination: "BILLING_SYNC",
        status: BillingEventStatus.PENDING,
      },
      update: {},
    });
  }

  /* ==========================================================
     LEASE ISSUANCE / REUSE
  ========================================================== */

  private async issueOrReuseLease(input: {
    businessId: string;
    subscriptionId: string;
    deviceId: string;
    branchId: string | null;
  }) {
    const now = new Date();

    const existing =
      await prisma.billingSubscriptionLease.findFirst({
        where: {
          businessId: input.businessId,
          subscriptionId: input.subscriptionId,
          deviceId: input.deviceId,
          branchId: input.branchId,
          status: BillingLeaseStatus.ACTIVE,
          expiresAt: {
            gt: now,
          },
        },
        orderBy: {
          issuedAt: "desc",
        },
      });

    if (existing) {
      return existing;
    }

    return this.leaseService.issue({
      businessId: input.businessId,
      subscriptionId: input.subscriptionId,
      deviceId: input.deviceId,
      branchId: input.branchId,
    });
  }

  /* ==========================================================
     LEASE FAILURE OUTBOX
  ========================================================== */

  private async recordLeaseProvisioningFailure(input: {
    businessId: string;
    subscriptionId: string;
    deviceId: string;
    branchId: string | null;
    error: unknown;
  }): Promise<void> {
    const message =
      input.error instanceof Error
        ? input.error.message
        : String(input.error);

    await prisma.$transaction(async (tx) => {
      const aggregateId =
        `${input.subscriptionId}:${input.deviceId}`;

      const latest =
        await tx.billingEvent.findFirst({
          where: {
            aggregateType: "BILLING_LEASE_PROVISIONING",
            aggregateId,
          },
          orderBy: {
            aggregateVersion: "desc",
          },
          select: {
            aggregateVersion: true,
          },
        });

      const nextVersion =
        (latest?.aggregateVersion ?? 0) + 1;

      const event = await tx.billingEvent.create({
        data: {
          id: randomUUID(),
          businessId: input.businessId,
          aggregateType: "BILLING_LEASE_PROVISIONING",
          aggregateId,
          aggregateVersion: nextVersion,
          eventType: "billing.lease.provisioning_requested",
          payload: {
            businessId: input.businessId,
            subscriptionId: input.subscriptionId,
            deviceId: input.deviceId,
            branchId: input.branchId,
            lastError: message,
          },
        },
      });

      await tx.billingOutbox.create({
        data: {
          id: randomUUID(),
          eventId: event.id,
          destination: "BILLING_LEASE",
          status: BillingEventStatus.PENDING,
          nextAttemptAt: new Date(
            Date.now() + 30_000,
          ),
        },
      });
    });
  }
}
