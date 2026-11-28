
import { Prisma } from "../../../infrastructure/postgresql/prisma/generated/client.js";
import {
  BillingDeviceStatus,
  BillingLeaseStatus,
  BillingSubscriptionStatus,
} from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import { prisma } from "../../../infrastructure/postgresql/prismaClient.js";

type SyncInput = {
  businessId: string;
  userId: string;
  deviceId: string;
  cursor: string | null;
};

export class BillingSyncService {
  /**
   * Synchronization always reads authoritative backend state.
   *
   * The client never supplies subscription or entitlement state.
   */
  async synchronize(input: SyncInput) {
    const {
      businessId,
      userId,
      deviceId,
      cursor,
    } = input;

    if (!businessId || !userId || !deviceId) {
      throw new Error("Invalid synchronization identity.");
    }

    return prisma.$transaction(
      async (tx) => {
        const business = await tx.business.findUnique({
          where: { id: businessId },
          select: {
            id: true,
            name: true,
            status: true,
          },
        });

        if (!business) {
          throw new Error("Business not found.");
        }

        const device = await tx.billingDevice.findFirst({
          where: {
            id: deviceId,
            businessId,
            status: BillingDeviceStatus.ACTIVE,
          },
        });

        if (!device) {
          throw new Error(
            "Device is not registered or is not active."
          );
        }

        const now = new Date();

        // Record device activity.
        await tx.billingDevice.update({
          where: { id: device.id },
          data: {
            lastSeenAt: now,
            lastSyncAt: now,
          },
        });

        // Ensure the business has a synchronization revision.
        const syncState = await tx.billingSyncState.upsert({
          where: { businessId },

          create: {
            businessId,
            revision: 1n,
          },

          update: {},
        });

        const currentCursor =
          syncState.revision.toString();

        // A matching cursor means there is no billing update.
        if (cursor === currentCursor) {
          return {
            mode: "UNCHANGED" as const,
            cursor: currentCursor,
            serverTime: now.toISOString(),
          };
        }

        // First synchronization or stale cursor.
        // Both receive a complete authoritative snapshot.
        const snapshot = await this.buildSnapshot(
          tx,
          businessId,
          deviceId,
          userId,
        );

        return {
          mode: "SNAPSHOT" as const,
          cursor: currentCursor,
          serverTime: now.toISOString(),
          snapshot,
        };
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  }

  /**
   * Build the authoritative billing snapshot.
   */
  private async buildSnapshot(
    tx: Prisma.TransactionClient,
    businessId: string,
    deviceId: string,
    userId: string,
  ) {
    const [
      plans,
      subscription,
      entitlements,
      overrides,
      requests,
      invoices,
      payments,
      device,
      lease,
    ] = await Promise.all([
      // Published catalogue and immutable published versions.
      tx.billingPlan.findMany({
        where: {
          status: "PUBLISHED",
          versions: {
            some: {
              publishedAt: { not: null },
            },
          },
        },

        orderBy: [
          { displayOrder: "asc" },
          { createdAt: "desc" },
        ],

        include: {
          versions: {
            where: {
              publishedAt: { not: null },
            },
            orderBy: {
              planVersion: "desc",
            },
          },
        },
      }),

      // Current subscription.
      tx.billingSubscription.findFirst({
        where: {
          businessId,
          status: {
            in: [
              BillingSubscriptionStatus.PENDING,
              BillingSubscriptionStatus.TRIALING,
              BillingSubscriptionStatus.ACTIVE,
              BillingSubscriptionStatus.PAST_DUE,
              BillingSubscriptionStatus.GRACE_PERIOD,
              BillingSubscriptionStatus.SUSPENDED,
            ],
          },
        },

        orderBy: {
          createdAt: "desc",
        },

        include: {
          planVersionRecord: true,
        },
      }),

      tx.billingEntitlement.findMany({
        where: {
          businessId,
        },
        orderBy: {
          entitlementKey: "asc",
        },
      }),

      tx.billingEntitlementOverride.findMany({
        where: {
          businessId,
        },
        orderBy: {
          createdAt: "desc",
        },
      }),

      tx.billingSubscriptionRequest.findMany({
        where: {
          businessId,
        },
        orderBy: {
          createdAt: "desc",
        },
      }),

      tx.billingInvoice.findMany({
        where: {
          businessId,
        },
        orderBy: {
          createdAt: "desc",
        },
      }),

      tx.billingPayment.findMany({
        where: {
          businessId,
        },
        orderBy: {
          createdAt: "desc",
        },
      }),

      tx.billingDevice.findFirst({
        where: {
          id: deviceId,
          businessId,
        },
      }),

      // Only the requesting device's lease.
      tx.billingSubscriptionLease.findFirst({
        where: {
          businessId,
          deviceId,
          status: {
            in: [
              BillingLeaseStatus.ACTIVE,
              BillingLeaseStatus.EXPIRED,
            ],
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      }),
    ]);

    if (!device) {
      throw new Error("Billing device not found.");
    }

    return {
      schemaVersion: 1,

      business: {
        id: businessId,
      },

      plans: plans.map((plan) => ({
        ...plan,
        versions: plan.versions.map((version) => ({
          ...version,
          priceMinor: version.priceMinor.toString(),
        })),
      })),

      subscription: subscription
        ? {
            ...subscription,
            priceMinor: subscription.priceMinor.toString(),
            planVersionRecord: {
              ...subscription.planVersionRecord,
              priceMinor:
                subscription.planVersionRecord.priceMinor.toString(),
            },
          }
        : null,

      entitlements,

      overrides,

      requests,

      invoices: invoices.map((invoice) => ({
        ...invoice,
        subtotalMinor: invoice.subtotalMinor.toString(),
        taxMinor: invoice.taxMinor.toString(),
        discountMinor: invoice.discountMinor.toString(),
        totalMinor: invoice.totalMinor.toString(),
        amountPaidMinor: invoice.amountPaidMinor.toString(),
        amountDueMinor: invoice.amountDueMinor.toString(),
      })),

      payments: payments.map((payment) => ({
        ...payment,
        amountMinor: payment.amountMinor.toString(),
        providerFeeMinor: payment.providerFeeMinor.toString(),
        netAmountMinor:
          payment.netAmountMinor?.toString() ?? null,
        refundedMinor: payment.refundedMinor.toString(),
      })),

      device,

      lease: lease
        ? {
            ...lease,
            aggregateVersion: lease.aggregateVersion,
          }
        : null,
    };
  }

  /**
   * Acknowledge a snapshot after the device has durably
   * committed its local SQLite transaction.
   *
   * This is separate from synchronization.
   */
  async acknowledge(
    input: {
      businessId: string;
      deviceId: string;
      cursor: string;
    }
  ) {
    const { businessId, deviceId, cursor } = input;

    if (!/^\d+$/.test(cursor)) {
      throw new Error("Invalid synchronization cursor.");
    }

    const acknowledgedPosition = BigInt(cursor);

    return prisma.$transaction(async (tx) => {
      const device = await tx.billingDevice.findFirst({
        where: {
          id: deviceId,
          businessId,
          status: BillingDeviceStatus.ACTIVE,
        },
      });

      if (!device) {
        throw new Error("Device is not active.");
      }

      const state = await tx.billingSyncState.findUnique({
        where: { businessId },
      });

      if (!state) {
        throw new Error("Billing synchronization state not found.");
      }

      // Never acknowledge a revision the server has not issued.
      if (acknowledgedPosition > state.revision) {
        throw new Error("Invalid future synchronization cursor.");
      }

      await tx.deviceSyncCheckpoint.upsert({
        where: {
          businessId_deviceId: {
            businessId,
            deviceId,
          },
        },

        create: {
          businessId,
          deviceId,
          lastAcknowledgedPosition: acknowledgedPosition,
          lastSeenAt: new Date(),
        },

        update: {
          lastAcknowledgedPosition: acknowledgedPosition,
          lastSeenAt: new Date(),
        },
      });

      return {
        acknowledged: true,
        cursor,
      };
    });
  }
}
