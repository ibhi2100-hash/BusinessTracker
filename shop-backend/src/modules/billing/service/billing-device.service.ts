
import {
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

import {
  BillingDeviceStatus,
  BillingLeaseStatus,
  BillingSubscriptionStatus,
} from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import {
  prisma,
} from "../../../infrastructure/postgresql/prismaClient.js";

const LEASE_DURATION_DAYS = 7;

type RegisterDeviceInput = {
  businessId: string;
  userId: string;
  deviceId?: string;
  fingerprint: string;
  name: string;
  branchId?: string | null;
};

type LeasePayload = {
  leaseId: string;
  businessId: string;
  subscriptionId: string;
  deviceId: string;
  issuedAt: number;
  expiresAt: number;
  gracePeriodEnd: number | null;
  entitlements: Record<string, unknown>;
};

export class BillingDeviceService {
  private readonly signingSecret: string;

  constructor() {
    const secret = process.env.BILLING_LEASE_SECRET;

    if (!secret || secret.length < 32) {
      throw new Error(
        "BILLING_LEASE_SECRET must contain at least 32 characters."
      );
    }

    this.signingSecret = secret;
  }

  /* ---------------------------------------------------------------------- */
  /* SIGNING                                                                 */
  /* ---------------------------------------------------------------------- */

  private sign(payload: LeasePayload): string {
    const encoded = Buffer.from(
      JSON.stringify(payload)
    ).toString("base64url");

    const signature = createHmac(
      "sha256",
      this.signingSecret
    )
      .update(encoded)
      .digest("base64url");

    return `${encoded}.${signature}`;
  }

  /**
   * Verify a lease token on the backend.
   *
   * Local applications should also verify the signature
   * using an appropriate verification key.
   *
   * Prefer asymmetric signing for distributed clients.
   */
  verifyToken(token: string): LeasePayload {
    const parts = token.split(".");

    if (parts.length !== 2) {
      throw new Error("Invalid lease token.");
    }

    const [encoded, suppliedSignature] = parts;

    const expectedSignature = createHmac(
      "sha256",
      this.signingSecret
    )
      .update(encoded)
      .digest("base64url");

    const supplied = Buffer.from(
      suppliedSignature,
      "base64url"
    );

    const expected = Buffer.from(
      expectedSignature,
      "base64url"
    );

    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      throw new Error("Invalid lease signature.");
    }

    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as LeasePayload;

    if (payload.expiresAt <= Date.now()) {
      throw new Error("Device lease has expired.");
    }

    return payload;
  }

  /* ---------------------------------------------------------------------- */
  /* REGISTER DEVICE                                                         */
  /* ---------------------------------------------------------------------- */

  async registerDevice(input: RegisterDeviceInput) {
    const {
      businessId,
      userId,
      fingerprint,
      name,
      branchId,
    } = input;

    if (!businessId || !userId) {
      throw new Error("Business identity is required.");
    }

    if (!fingerprint?.trim()) {
      throw new Error("Device fingerprint is required.");
    }

    if (!name?.trim()) {
      throw new Error("Device name is required.");
    }

    return prisma.$transaction(async (tx) => {
      const business = await tx.business.findUnique({
        where: { id: businessId },
      });

      if (!business) {
        throw new Error("Business not found.");
      }

      if (branchId) {
        const branch = await tx.branch.findFirst({
          where: {
            id: branchId,
            businessId,
            isActive: true,
          },
        });

        if (!branch) {
          throw new Error(
            "The selected branch does not belong to this business or is inactive."
          );
        }
      }

      const existing = await tx.billingDevice.findUnique({
        where: {
          businessId_fingerprint: {
            businessId,
            fingerprint: fingerprint.trim(),
          },
        },
      });

      if (existing) {
        if (
          existing.status === BillingDeviceStatus.REVOKED ||
          existing.status === BillingDeviceStatus.BLOCKED
        ) {
          throw new Error(
            "This device has been revoked or blocked."
          );
        }

        return existing;
      }

      const deviceId = input.deviceId ?? randomUUID();

      const device = await tx.billingDevice.create({
        data: {
          id: deviceId,
          businessId,
          branchId: branchId ?? null,
          name: name.trim(),
          fingerprint: fingerprint.trim(),
          registeredBy: userId,
          status: BillingDeviceStatus.ACTIVE,
          lastSeenAt: new Date(),
        },
      });

      return device;
    });
  }

  /* ---------------------------------------------------------------------- */
  /* LIST DEVICES                                                            */
  /* ---------------------------------------------------------------------- */

  async getBusinessDevices(businessId: string) {
    if (!businessId) {
      throw new Error("Business ID is required.");
    }

    return prisma.billingDevice.findMany({
      where: { businessId },

      orderBy: {
        createdAt: "desc",
      },

      include: {
        branch: {
          select: {
            id: true,
            name: true,
          },
        },

        leases: {
          orderBy: {
            createdAt: "desc",
          },
          take: 1,
          select: {
            id: true,
            status: true,
            issuedAt: true,
            expiresAt: true,
            revokedAt: true,
          },
        },
      },
    });
  }

  /* ---------------------------------------------------------------------- */
  /* GET DEVICE                                                              */
  /* ---------------------------------------------------------------------- */

  async getDevice(
    businessId: string,
    deviceId: string
  ) {
    const device = await prisma.billingDevice.findFirst({
      where: {
        id: deviceId,
        businessId,
      },

      include: {
        branch: true,

        leases: {
          orderBy: {
            createdAt: "desc",
          },
        },
      },
    });

    if (!device) {
      throw new Error("Billing device not found.");
    }

    return device;
  }

  /* ---------------------------------------------------------------------- */
  /* ISSUE LEASE                                                             */
  /* ---------------------------------------------------------------------- */

  async issueLease(
    businessId: string,
    deviceId: string
  ) {
    return prisma.$transaction(async (tx) => {
      const now = new Date();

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

      const subscription =
        await tx.billingSubscription.findFirst({
          where: {
            businessId,
            status: {
              in: [
                BillingSubscriptionStatus.ACTIVE,
                BillingSubscriptionStatus.TRIALING,
                BillingSubscriptionStatus.GRACE_PERIOD,
              ],
            },
          },

          orderBy: {
            createdAt: "desc",
          },

          include: {
            entitlements: {
              where: {
                status: "ACTIVE",
              },
            },
          },
        });

      if (!subscription) {
        throw new Error(
          "No eligible business subscription exists."
        );
      }

      if (
        subscription.currentPeriodEnd &&
        now > subscription.currentPeriodEnd &&
        !(
          subscription.gracePeriodEnd &&
          now <= subscription.gracePeriodEnd
        )
      ) {
        throw new Error(
          "The subscription has expired and is outside its grace period."
        );
      }

      if (
        subscription.status ===
          BillingSubscriptionStatus.GRACE_PERIOD &&
        (
          !subscription.gracePeriodEnd ||
          now > subscription.gracePeriodEnd
        )
      ) {
        throw new Error("Subscription grace period has expired.");
      }

      const entitlementSnapshot =
        Object.fromEntries(
          subscription.entitlements.map((entitlement) => [
            entitlement.entitlementKey,
            entitlement.value,
          ])
        );

      const leaseId = randomUUID();

      const expiresAt = new Date(
        now.getTime() +
          LEASE_DURATION_DAYS * 24 * 60 * 60 * 1000
      );

      const gracePeriodEnd =
        subscription.gracePeriodEnd ?? null;

      const payload: LeasePayload = {
        leaseId,
        businessId,
        subscriptionId: subscription.id,
        deviceId,
        issuedAt: now.getTime(),
        expiresAt: expiresAt.getTime(),
        gracePeriodEnd: gracePeriodEnd?.getTime() ?? null,
        entitlements: entitlementSnapshot,
      };

      const signedToken = this.sign(payload);

      // Previous active leases for this device are superseded.
      await tx.billingSubscriptionLease.updateMany({
        where: {
          businessId,
          deviceId,
          status: BillingLeaseStatus.ACTIVE,
        },

        data: {
          status: BillingLeaseStatus.EXPIRED,
        },
      });

      const lease = await tx.billingSubscriptionLease.create({
        data: {
          id: leaseId,
          businessId,
          subscriptionId: subscription.id,
          deviceId,
          issuedAt: now,
          expiresAt,
          gracePeriodEnd,
          status: BillingLeaseStatus.ACTIVE,
          entitlementSnapshot:
            entitlementSnapshot as any,
          signedToken,
        },
      });

      await tx.billingDevice.update({
        where: { id: deviceId },
        data: {
          lastSeenAt: now,
        },
      });

      return {
        lease: {
          id: lease.id,
          businessId: lease.businessId,
          subscriptionId: lease.subscriptionId,
          deviceId: lease.deviceId,
          issuedAt: lease.issuedAt,
          expiresAt: lease.expiresAt,
          gracePeriodEnd: lease.gracePeriodEnd,
          status: lease.status,
        },

        signedToken,
        entitlementSnapshot,
        serverTime: now.toISOString(),
      };
    });
  }

  /* ---------------------------------------------------------------------- */
  /* RENEW LEASE                                                             */
  /* ---------------------------------------------------------------------- */

  async renewLease(
    businessId: string,
    deviceId: string
  ) {
    // Renewal uses the same eligibility checks as initial issuance.
    return this.issueLease(businessId, deviceId);
  }

  /* ---------------------------------------------------------------------- */
  /* REVOKE DEVICE                                                           */
  /* ---------------------------------------------------------------------- */

  async revokeDevice(
    businessId: string,
    deviceId: string,
    reason: string
  ) {
    if (!reason?.trim()) {
      throw new Error("A revocation reason is required.");
    }

    return prisma.$transaction(async (tx) => {
      const device = await tx.billingDevice.findFirst({
        where: {
          id: deviceId,
          businessId,
        },
      });

      if (!device) {
        throw new Error("Billing device not found.");
      }

      if (
        device.status === BillingDeviceStatus.REVOKED
      ) {
        throw new Error("Device is already revoked.");
      }

      const now = new Date();

      await tx.billingDevice.update({
        where: { id: deviceId },
        data: {
          status: BillingDeviceStatus.REVOKED,
          revokedAt: now,
          revokedReason: reason.trim(),
        },
      });

      await tx.billingSubscriptionLease.updateMany({
        where: {
          businessId,
          deviceId,
          status: BillingLeaseStatus.ACTIVE,
        },

        data: {
          status: BillingLeaseStatus.REVOKED,
          revokedAt: now,
        },
      });

      return {
        deviceId,
        status: BillingDeviceStatus.REVOKED,
        revokedAt: now,
      };
    });
  }

  /* ---------------------------------------------------------------------- */
  /* BLOCK DEVICE                                                            */
  /* ---------------------------------------------------------------------- */

  async blockDevice(
    businessId: string,
    deviceId: string,
    reason: string
  ) {
    if (!reason?.trim()) {
      throw new Error("A blocking reason is required.");
    }

    return prisma.$transaction(async (tx) => {
      const device = await tx.billingDevice.findFirst({
        where: {
          id: deviceId,
          businessId,
        },
      });

      if (!device) {
        throw new Error("Billing device not found.");
      }

      if (
        device.status === BillingDeviceStatus.REVOKED
      ) {
        throw new Error("Revoked devices cannot be blocked.");
      }

      const now = new Date();

      await tx.billingDevice.update({
        where: { id: deviceId },
        data: {
          status: BillingDeviceStatus.BLOCKED,
          revokedAt: now,
          revokedReason: reason.trim(),
        },
      });

      await tx.billingSubscriptionLease.updateMany({
        where: {
          businessId,
          deviceId,
          status: BillingLeaseStatus.ACTIVE,
        },

        data: {
          status: BillingLeaseStatus.REVOKED,
          revokedAt: now,
        },
      });

      return {
        deviceId,
        status: BillingDeviceStatus.BLOCKED,
        revokedAt: now,
      };
    });
  }
}
