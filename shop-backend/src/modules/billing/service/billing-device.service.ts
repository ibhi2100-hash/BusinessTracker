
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

/* =========================================================
   CONFIGURATION
========================================================= */

const LEASE_DURATION_DAYS = 7;

const LEASE_DURATION_MS =
  LEASE_DURATION_DAYS * 24 * 60 * 60 * 1000;

/* =========================================================
   INPUT TYPES
========================================================= */

export type RegisterDeviceInput = {
  businessId: string;
  userId: string;

  /**
   * Optional client-generated or previously persisted ID.
   * If omitted, the backend generates a UUID.
   */
  deviceId?: string;

  /**
   * Optional installation fingerprint.
   * It is supplementary metadata, not the primary identity.
   */
  fingerprint?: string | null;

  /**
   * Human-readable device name.
   */
  name: string;

  branchId?: string | null;
};

type LeasePayload = {
  leaseId: string;
  businessId: string;
  subscriptionId: string;
  branchId: string | null;
  deviceId: string;
  issuedAt: number;
  expiresAt: number;
  gracePeriodEnd: number | null;
  entitlements: Record<string, unknown>;
};

/* =========================================================
   SERVICE
========================================================= */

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

  /* =====================================================
     VALIDATION HELPERS
  ===================================================== */

  private validateRequiredString(
    value: string | null | undefined,
    fieldName: string
  ): string {
    const normalized = value?.trim();

    if (!normalized) {
      throw new Error(`${fieldName} is required.`);
    }

    return normalized;
  }

  private validateDeviceName(name: string): string {
    const normalized = this.validateRequiredString(
      name,
      "Device name"
    );

    if (normalized.length > 120) {
      throw new Error(
        "Device name cannot exceed 120 characters."
      );
    }

    return normalized;
  }

  private validateFingerprint(
    fingerprint?: string | null
  ): string | null {
    const normalized = fingerprint?.trim();

    if (!normalized) {
      return null;
    }

    if (normalized.length > 512) {
      throw new Error(
        "Device fingerprint cannot exceed 512 characters."
      );
    }

    return normalized;
  }

  /* =====================================================
     SIGNING
  ===================================================== */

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
   * Verifies a signed lease token.
   *
   * This method is intended for backend verification.
   * Do not distribute BILLING_LEASE_SECRET to frontend clients.
   */
  verifyToken(token: string): LeasePayload {
    if (!token || typeof token !== "string") {
      throw new Error("Lease token is required.");
    }

    const parts = token.split(".");

    if (parts.length !== 2) {
      throw new Error("Invalid lease token.");
    }

    const [encoded, suppliedSignature] = parts;

    if (!encoded || !suppliedSignature) {
      throw new Error("Invalid lease token.");
    }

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

    let payload: LeasePayload;

    try {
      payload = JSON.parse(
        Buffer.from(encoded, "base64url").toString("utf8")
      ) as LeasePayload;
    } catch {
      throw new Error("Invalid lease payload.");
    }

    if (
      !payload ||
      typeof payload.leaseId !== "string" ||
      typeof payload.businessId !== "string" ||
      typeof payload.subscriptionId !== "string" ||
      typeof payload.deviceId !== "string" ||
      typeof payload.issuedAt !== "number" ||
      typeof payload.expiresAt !== "number" ||
      typeof payload.entitlements !== "object" ||
      payload.entitlements === null
    ) {
      throw new Error("Invalid lease payload.");
    }

    if (payload.expiresAt <= Date.now()) {
      throw new Error("Device lease has expired.");
    }

    return payload;
  }

  /* =====================================================
     REGISTER DEVICE
  ===================================================== */

  /**
   * Registers a device for a business.
   *
   * Identity priority:
   *
   * 1. Existing deviceId within the business.
   * 2. Existing fingerprint within the business, if supplied.
   * 3. Create a new device.
   *
   * Fingerprints are optional.
   *
   * The returned device.id is always the canonical backend ID.
   */
  async registerDevice(input: RegisterDeviceInput) {
    const businessId = this.validateRequiredString(
      input.businessId,
      "Business ID"
    );

    const userId = this.validateRequiredString(
      input.userId,
      "User ID"
    );

    const name = this.validateDeviceName(input.name);

    const fingerprint = this.validateFingerprint(
      input.fingerprint
    );

    const requestedDeviceId = input.deviceId?.trim() || null;

    const branchId = input.branchId?.trim() || null;

    return prisma.$transaction(async (tx) => {
      /* -------------------------------------------------
         STEP 1: VERIFY BUSINESS
      ------------------------------------------------- */

      const business = await tx.business.findUnique({
        where: {
          id: businessId,
        },
        select: {
          id: true,
        },
      });

      if (!business) {
        throw new Error("Business not found.");
      }

      /* -------------------------------------------------
         STEP 2: VERIFY BRANCH
      ------------------------------------------------- */

      if (branchId) {
        const branch = await tx.branch.findFirst({
          where: {
            id: branchId,
            businessId,
            isActive: true,
          },
          select: {
            id: true,
          },
        });

        if (!branch) {
          throw new Error(
            "The selected branch does not belong to this business or is inactive."
          );
        }
      }

      /* -------------------------------------------------
         STEP 3: FIND BY DEVICE ID
      ------------------------------------------------- */

      let existing = requestedDeviceId
        ? await tx.billingDevice.findFirst({
            where: {
              id: requestedDeviceId,
              businessId,
            },
          })
        : null;

      /* -------------------------------------------------
         STEP 4: FIND BY OPTIONAL FINGERPRINT
      ------------------------------------------------- */

      if (!existing && fingerprint) {
        existing = await tx.billingDevice.findFirst({
          where: {
            businessId,
            fingerprint,
          },
        });
      }

      /* -------------------------------------------------
         STEP 5: HANDLE EXISTING DEVICE
      ------------------------------------------------- */

      if (existing) {
        if (
          existing.status === BillingDeviceStatus.REVOKED
        ) {
          throw new Error(
            "This device has been revoked and cannot be registered again."
          );
        }

        if (
          existing.status === BillingDeviceStatus.BLOCKED
        ) {
          throw new Error(
            "This device has been blocked and cannot be registered again."
          );
        }

        /*
         * If the device ID matched, reject a supplied
         * fingerprint that conflicts with the stored one.
         *
         * This prevents a client from silently changing
         * the fingerprint associated with an existing ID.
         */
        if (
          requestedDeviceId &&
          existing.id === requestedDeviceId &&
          fingerprint &&
          existing.fingerprint &&
          existing.fingerprint !== fingerprint
        ) {
          throw new Error(
            "Device identity conflict: the supplied fingerprint does not match this device."
          );
        }

        /*
         * Do not silently move a device between branches.
         *
         * An explicit branch reassignment workflow should
         * be implemented separately if required.
         */
        if (
          existing.branchId &&
          branchId &&
          existing.branchId !== branchId
        ) {
          throw new Error(
            "This device is already assigned to another branch."
          );
        }

        const now = new Date();

        /*
         * Update last-seen information.
         *
         * Assign a branch only if the device previously
         * had no branch and the request supplies one.
         *
         * Do not replace an existing fingerprint with null.
         */
        const updated = await tx.billingDevice.update({
          where: {
            id: existing.id,
          },
          data: {
            name,
            branchId: existing.branchId ?? branchId,
            lastSeenAt: now,
          },
        });

        return updated;
      }

      /* -------------------------------------------------
         STEP 6: CREATE NEW DEVICE
      ------------------------------------------------- */

      const deviceId = requestedDeviceId ?? randomUUID();

      const device = await tx.billingDevice.create({
        data: {
          id: deviceId,
          businessId,
          branchId,
          name,
          fingerprint: fingerprint ?? deviceId,
          registeredBy: userId,
          status: BillingDeviceStatus.ACTIVE,
          lastSeenAt: new Date(),
        },
      });

      return device;
    });
  }

  /* =====================================================
     LIST BUSINESS DEVICES
  ===================================================== */

  async getBusinessDevices(businessId: string) {
    const normalizedBusinessId =
      this.validateRequiredString(
        businessId,
        "Business ID"
      );

    return prisma.billingDevice.findMany({
      where: {
        businessId: normalizedBusinessId,
      },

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

  /* =====================================================
     GET SINGLE DEVICE
  ===================================================== */

  async getDevice(
    businessId: string,
    deviceId: string
  ) {
    const normalizedBusinessId =
      this.validateRequiredString(
        businessId,
        "Business ID"
      );

    const normalizedDeviceId =
      this.validateRequiredString(
        deviceId,
        "Device ID"
      );

    const device = await prisma.billingDevice.findFirst({
      where: {
        id: normalizedDeviceId,
        businessId: normalizedBusinessId,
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

  /* =====================================================
     ISSUE LEASE
  ===================================================== */

  /**
   * Issues a new lease for an active registered device.
   *
   * A device can only receive a lease if:
   *
   * - It belongs to the authenticated business.
   * - It is ACTIVE.
   * - The business has an eligible subscription.
   * - The subscription has not expired beyond grace.
   *
   * Previous active leases for the same device are superseded.
   */
  async issueLease(
    businessId: string,
    deviceId: string
  ) {
    const normalizedBusinessId =
      this.validateRequiredString(
        businessId,
        "Business ID"
      );

    const normalizedDeviceId =
      this.validateRequiredString(
        deviceId,
        "Device ID"
      );

    return prisma.$transaction(async (tx) => {
      const now = new Date();

      /* -------------------------------------------------
         STEP 1: VERIFY DEVICE
      ------------------------------------------------- */

      const device = await tx.billingDevice.findFirst({
        where: {
          id: normalizedDeviceId,
          businessId: normalizedBusinessId,
          status: BillingDeviceStatus.ACTIVE,
        },
      });

      if (!device) {
        throw new Error(
          "Device is not registered or is not active."
        );
      }

      /* -------------------------------------------------
         STEP 2: FIND ELIGIBLE SUBSCRIPTION
      ------------------------------------------------- */

      const subscription =
        await tx.billingSubscription.findFirst({
          where: {
            businessId: normalizedBusinessId,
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

      /* -------------------------------------------------
         STEP 3: VALIDATE SUBSCRIPTION PERIOD
      ------------------------------------------------- */

      if (
        subscription.currentPeriodEnd &&
        now > subscription.currentPeriodEnd
      ) {
        const insideGracePeriod =
          subscription.gracePeriodEnd !== null &&
          now <= subscription.gracePeriodEnd;

        if (!insideGracePeriod) {
          throw new Error(
            "The subscription has expired and is outside its grace period."
          );
        }
      }

      if (
        subscription.status ===
          BillingSubscriptionStatus.GRACE_PERIOD &&
        (
          !subscription.gracePeriodEnd ||
          now > subscription.gracePeriodEnd
        )
      ) {
        throw new Error(
          "Subscription grace period has expired."
        );
      }

      /* -------------------------------------------------
         STEP 4: BUILD ENTITLEMENT SNAPSHOT
      ------------------------------------------------- */

      const entitlementSnapshot: Record<
        string,
        unknown
      > = Object.fromEntries(
        subscription.entitlements.map((entitlement) => [
          entitlement.entitlementKey,
          entitlement.value,
        ])
      );

      /* -------------------------------------------------
         STEP 5: CREATE LEASE PAYLOAD
      ------------------------------------------------- */

      const leaseId = randomUUID();

      const expiresAt = new Date(
        now.getTime() + LEASE_DURATION_MS
      );

      const gracePeriodEnd =
        subscription.gracePeriodEnd ?? null;

      const payload: LeasePayload = {
        leaseId,
        businessId: normalizedBusinessId,
        subscriptionId: subscription.id,
        branchId: device.branchId ?? null,
        deviceId: normalizedDeviceId,
        issuedAt: now.getTime(),
        expiresAt: expiresAt.getTime(),
        gracePeriodEnd:
          gracePeriodEnd?.getTime() ?? null,
        entitlements: entitlementSnapshot,
      };

      const signedToken = this.sign(payload);

      /* -------------------------------------------------
         STEP 6: SUPERSEDE PREVIOUS ACTIVE LEASES
      ------------------------------------------------- */

      await tx.billingSubscriptionLease.updateMany({
        where: {
          businessId: normalizedBusinessId,
          deviceId: normalizedDeviceId,
          status: BillingLeaseStatus.ACTIVE,
        },

        data: {
          status: BillingLeaseStatus.EXPIRED,
        },
      });

      /* -------------------------------------------------
         STEP 7: CREATE NEW LEASE
      ------------------------------------------------- */

      const lease = await tx.billingSubscriptionLease.create({
        data: {
          id: leaseId,
          businessId: normalizedBusinessId,
          subscriptionId: subscription.id,
          deviceId: normalizedDeviceId,
          branchId: device.branchId,
          issuedAt: now,
          expiresAt,
          gracePeriodEnd,
          status: BillingLeaseStatus.ACTIVE,
          entitlementSnapshot:
            entitlementSnapshot as any,
          signedToken,
        },
      });

      /* -------------------------------------------------
         STEP 8: UPDATE DEVICE LAST SEEN
      ------------------------------------------------- */

      await tx.billingDevice.update({
        where: {
          id: normalizedDeviceId,
        },

        data: {
          lastSeenAt: now,
        },
      });

      /* -------------------------------------------------
         STEP 9: RETURN LEASE
      ------------------------------------------------- */

      return {
        lease: {
          id: lease.id,
          businessId: lease.businessId,
          subscriptionId: lease.subscriptionId,
          branchId: lease.branchId,
          deviceId: lease.deviceId,
          issuedAt: lease.issuedAt,
          expiresAt: lease.expiresAt,
          gracePeriodEnd: lease.gracePeriodEnd,
          status: lease.status,
          entitlementSnapshot,
          signedToken,
          revokedAt: lease.revokedAt,
        },

        signedToken,
        entitlementSnapshot,
        serverTime: now.getTime(),
      };
    });
  }

  /* =====================================================
     RENEW LEASE
  ===================================================== */

  /**
   * Renewal uses exactly the same eligibility checks
   * as initial lease issuance.
   */
  async renewLease(
    businessId: string,
    deviceId: string
  ) {
    return this.issueLease(
      businessId,
      deviceId
    );
  }

  /* =====================================================
     REVOKE DEVICE
  ===================================================== */

  async revokeDevice(
    businessId: string,
    deviceId: string,
    reason: string
  ) {
    const normalizedBusinessId =
      this.validateRequiredString(
        businessId,
        "Business ID"
      );

    const normalizedDeviceId =
      this.validateRequiredString(
        deviceId,
        "Device ID"
      );

    const normalizedReason =
      this.validateRequiredString(
        reason,
        "Revocation reason"
      );

    return prisma.$transaction(async (tx) => {
      const device = await tx.billingDevice.findFirst({
        where: {
          id: normalizedDeviceId,
          businessId: normalizedBusinessId,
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
        where: {
          id: normalizedDeviceId,
        },

        data: {
          status: BillingDeviceStatus.REVOKED,
          revokedAt: now,
          revokedReason: normalizedReason,
        },
      });

      await tx.billingSubscriptionLease.updateMany({
        where: {
          businessId: normalizedBusinessId,
          deviceId: normalizedDeviceId,
          status: BillingLeaseStatus.ACTIVE,
        },

        data: {
          status: BillingLeaseStatus.REVOKED,
          revokedAt: now,
        },
      });

      return {
        deviceId: normalizedDeviceId,
        status: BillingDeviceStatus.REVOKED,
        revokedAt: now,
        reason: normalizedReason,
      };
    });
  }

  /* =====================================================
     BLOCK DEVICE
  ===================================================== */

  async blockDevice(
    businessId: string,
    deviceId: string,
    reason: string
  ) {
    const normalizedBusinessId =
      this.validateRequiredString(
        businessId,
        "Business ID"
      );

    const normalizedDeviceId =
      this.validateRequiredString(
        deviceId,
        "Device ID"
      );

    const normalizedReason =
      this.validateRequiredString(
        reason,
        "Blocking reason"
      );

    return prisma.$transaction(async (tx) => {
      const device = await tx.billingDevice.findFirst({
        where: {
          id: normalizedDeviceId,
          businessId: normalizedBusinessId,
        },
      });

      if (!device) {
        throw new Error("Billing device not found.");
      }

      if (
        device.status === BillingDeviceStatus.REVOKED
      ) {
        throw new Error(
          "Revoked devices cannot be blocked."
        );
      }

      if (
        device.status === BillingDeviceStatus.BLOCKED
      ) {
        throw new Error("Device is already blocked.");
      }

      const now = new Date();

      await tx.billingDevice.update({
        where: {
          id: normalizedDeviceId,
        },

        data: {
          status: BillingDeviceStatus.BLOCKED,
          revokedAt: now,
          revokedReason: normalizedReason,
        },
      });

      await tx.billingSubscriptionLease.updateMany({
        where: {
          businessId: normalizedBusinessId,
          deviceId: normalizedDeviceId,
          status: BillingLeaseStatus.ACTIVE,
        },

        data: {
          status: BillingLeaseStatus.REVOKED,
          revokedAt: now,
        },
      });

      return {
        deviceId: normalizedDeviceId,
        status: BillingDeviceStatus.BLOCKED,
        blockedAt: now,
        reason: normalizedReason,
      };
    });
  }
}
