import type {
  BillingLeaseRecord,
} from "../../services/ApplicationService/API/billing/billingplanApi";

import type {
  AuthorizationIdentity,
  LeaseVerificationResult,
  LeaseSignatureVerifier,
} from "../contracts/SubscriptionAuthorization";

export class LeaseVerificationService {
  private readonly signatureVerifier: LeaseSignatureVerifier;

  constructor(
    signatureVerifier: LeaseSignatureVerifier
  ) {
    this.signatureVerifier = signatureVerifier;
  }

  async verify(options: {
    lease: BillingLeaseRecord | null;

    identity: AuthorizationIdentity;

    trustedServerTime?: number | null;

    localTime?: number;
  }): Promise<LeaseVerificationResult> {
    const {
      lease,
      identity,
      trustedServerTime,
      localTime = Date.now(),
    } = options;

    if (!lease) {
      return {
        valid: false,
        status: "MISSING",
        trustedServerTime: trustedServerTime ?? null,
        reason: "No device lease exists.",
      };
    }

    /*
     * ======================================================
     * IDENTITY BINDING
     * ======================================================
     */

    if (
      lease.businessId !== identity.businessId ||
      lease.branchId !== identity.branchId ||
      lease.deviceId !== identity.deviceId
    ) {
      return {
        valid: false,
        status: "INVALID",
        trustedServerTime: trustedServerTime ?? null,
        reason: "Lease identity mismatch.",
      };
    }

    if (!lease.signedToken) {
      return {
        valid: false,
        status: "INVALID",
        trustedServerTime: trustedServerTime ?? null,
        reason: "Lease signature is missing.",
      };
    }

    if (lease.status === "REVOKED") {
      return {
        valid: false,
        status: "REVOKED",
        trustedServerTime: trustedServerTime ?? null,
        reason: "Device lease has been revoked.",
      };
    }

    /*
     * ======================================================
     * CRYPTOGRAPHIC VERIFICATION
     * ======================================================
     */

    let signature: LeaseVerificationResult;

    try {
      signature = await this.signatureVerifier.verify(
        lease.signedToken,
        identity,
        {
          id: lease.id,
          subscriptionId: lease.subscriptionId,
          issuedAt: lease.issuedAt,
          expiresAt: lease.expiresAt,
          gracePeriodEnd: lease.gracePeriodEnd,
          status: lease.status,
        }
      );
    } catch {
      return {
        valid: false,
        status: "INVALID",
        trustedServerTime: trustedServerTime ?? null,
        reason: "Lease signature verification failed.",
      };
    }

    if (!signature.valid) {
      return {
        ...signature,
        valid: false,
        status:
          signature.status === "REVOKED"
            ? "REVOKED"
            : "INVALID",
      };
    }

    /*
     * ======================================================
     * TRUSTED TIME
     * ======================================================
     */

    const now =
      trustedServerTime ??
      signature.trustedServerTime ??
      localTime;

    if (!Number.isFinite(now)) {
      return {
        valid: false,
        status: "INVALID",
        trustedServerTime: null,
        reason: "Trusted time is unavailable.",
      };
    }

    if (now < lease.issuedAt) {
      return {
        valid: false,
        status: "INVALID",
        trustedServerTime: now,
        reason: "Lease is not yet valid.",
      };
    }

    /*
     * ======================================================
     * LEASE EXPIRATION
     * ======================================================
     */

    if (now <= lease.expiresAt) {
      return {
        valid: true,
        status: "VALID",
        trustedServerTime: now,
      };
    }

    if (
      lease.gracePeriodEnd !== null &&
      now <= lease.gracePeriodEnd
    ) {
      return {
        valid: true,
        status: "GRACE",
        trustedServerTime: now,
        reason: "Device lease is within its grace period.",
      };
    }

    return {
      valid: false,
      status: "EXPIRED",
      trustedServerTime: now,
      reason: "Device lease has expired.",
    };
  }
}