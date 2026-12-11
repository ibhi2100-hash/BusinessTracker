
import type {
  BillingSubscriptionRecord,
  BillingEntitlementRecord,
  BillingPlanVersionRecord,
  BillingLeaseRecord,
} from "../../services/ApplicationService/API/billing/billingplanApi"

import {
  EntitlementEvaluationService,
} from "./EntitlementEvaluationService";

import {
  LeaseVerificationService,
} from "./LeaseVerificationService";

import type {
  AuthorizationIdentity,
  SubscriptionAccessStatus,
  SubscriptionAuthorizationSnapshot,
  SubscriptionFeature,
  SubscriptionLimit,
  SubscriptionUsageProvider,
} from "../contracts/SubscriptionAuthorization";

export interface BillingAccessInput {
  identity: AuthorizationIdentity;

  subscription: BillingSubscriptionRecord | null;

  entitlements: BillingEntitlementRecord[];

  planVersion: BillingPlanVersionRecord | null;

  lease: BillingLeaseRecord | null;

  isOffline: boolean;

  trustedServerTime?: number | null;

  localTime?: number;
}

export interface BillingGracePolicy {
  allowRead: boolean;
  allowMutation: boolean;
}

export class BillingAccessService {
  private readonly entitlementEvaluator =
    new EntitlementEvaluationService();

  private readonly leaseVerifier: LeaseVerificationService;

  private readonly usageProvider: SubscriptionUsageProvider;

  private readonly gracePolicy: BillingGracePolicy;

  constructor(
    leaseVerifier: LeaseVerificationService,
    usageProvider: SubscriptionUsageProvider,
    gracePolicy: BillingGracePolicy = {
      allowRead: true,
      allowMutation: true,
    }
  ) {
    this.leaseVerifier = leaseVerifier;
    this.usageProvider = usageProvider;
    this.gracePolicy = gracePolicy;
  }

  async evaluate(
    input: BillingAccessInput
  ): Promise<SubscriptionAuthorizationSnapshot> {

    const {
      identity,
      subscription,
      entitlements,
      planVersion,
      lease,
      isOffline,
      trustedServerTime,
      localTime = Date.now(),
    } = input;

    const empty = (
      status: SubscriptionAccessStatus,
      reason: string,
    ): SubscriptionAuthorizationSnapshot => ({
      status,

      businessId: identity.businessId,
      branchId: identity.branchId,
      deviceId: identity.deviceId,

      subscriptionId: subscription?.id ?? null,

      isVerified: false,
      isOffline,

      canRead: false,
      canMutate: false,

      leaseStatus: "MISSING",

      leaseExpiresAt: lease?.expiresAt ?? null,
      gracePeriodEnd: lease?.gracePeriodEnd ?? null,

      features: {},
      limits: {},

      evaluatedAt: localTime,

      reason,
    });

    /* ====================================================== */
    /* SUBSCRIPTION EXISTENCE                                 */
    /* ====================================================== */

    if (!subscription) {
      return empty(
        "NO_SUBSCRIPTION",
        "No subscription is available for this business."
      );
    }

    if (
      subscription.businessId !== identity.businessId
    ) {
      return empty(
        "UNVERIFIED",
        "Subscription business identity mismatch."
      );
    }

    /* ====================================================== */
    /* SUBSCRIPTION PERIOD                                    */
    /* ====================================================== */

    const now =
      trustedServerTime ?? localTime;

    const periodEnded =
      subscription.currentPeriodEnd !== null &&
      now > subscription.currentPeriodEnd;

    let commercialStatus: SubscriptionAccessStatus;

    switch (subscription.status) {
      case "ACTIVE":
      case "TRIALING":
        commercialStatus = periodEnded
          ? "EXPIRED"
          : "ACTIVE";
        break;

      case "PAST_DUE":
      case "GRACE_PERIOD":
        commercialStatus =
          subscription.gracePeriodEnd !== null &&
          now <= subscription.gracePeriodEnd
            ? "GRACE"
            : "EXPIRED";
        break;

      case "SUSPENDED":
        commercialStatus = "SUSPENDED";
        break;

      case "EXPIRED":
      case "CANCELLED":
        commercialStatus =
          subscription.cancelAtPeriodEnd &&
          subscription.currentPeriodEnd !== null &&
          now <= subscription.currentPeriodEnd
            ? "ACTIVE"
            : "EXPIRED";
        break;

      case "PENDING":
      default:
        commercialStatus = "UNVERIFIED";
        break;
    }

    if (
      commercialStatus === "EXPIRED" ||
      commercialStatus === "SUSPENDED" ||
      commercialStatus === "UNVERIFIED"
    ) {
      return empty(
        commercialStatus,
        `Subscription status: ${subscription.status}`
      );
    }

    /* ====================================================== */
    /* LEASE VERIFICATION                                     */
    /* ====================================================== */

    const leaseResult =
      await this.leaseVerifier.verify({
        lease,
        identity,
        trustedServerTime,
        localTime,
      });

    if (!leaseResult.valid) {
      return {
        ...empty(
          leaseResult.status === "REVOKED"
            ? "REVOKED"
            : "UNVERIFIED",
          leaseResult.reason ?? "Device lease is invalid."
        ),
        leaseStatus: leaseResult.status,
      };
    }

    if (
      lease?.subscriptionId !== subscription.id
    ) {
      return {
        ...empty(
          "UNVERIFIED",
          "Lease does not belong to the current subscription."
        ),
        leaseStatus: "INVALID",
      };
    }

    /* ====================================================== */
    /* EFFECTIVE ENTITLEMENTS                                 */
    /* ====================================================== */

    const evaluated =
      this.entitlementEvaluator.evaluate({
        now,
        subscriptionId: subscription.id,
        entitlements,
        planVersion,
      });

    /* ====================================================== */
    /* RESOURCE USAGE                                        */
    /* ====================================================== */

    const usage = await this.usageProvider.getUsage(
      identity.businessId,
      identity.branchId
    );

    const limits: Record<string, {
      key: SubscriptionLimit;
      limit: number;
      usage: number;
      remaining: number;
      reached: boolean;
    }> = {};

    for (const key of [
      "max_staff",
      "max_branches",
      "max_products",
      "max_devices",
    ] as const) {

      const limit = evaluated.limits[key];
      const currentUsage = usage[key] ?? 0;

      limits[key] = {
        key,
        limit,
        usage: currentUsage,
        remaining: Math.max(0, limit - currentUsage),
        reached: currentUsage >= limit,
      };
    }

    /* ====================================================== */
    /* FINAL STATUS                                           */
    /* ====================================================== */

    const status: SubscriptionAccessStatus =
      leaseResult.status === "GRACE" ||
      commercialStatus === "GRACE"
        ? "GRACE"
        : "ACTIVE";

    const canRead =
      status === "ACTIVE" ||
      (
        status === "GRACE" &&
        this.gracePolicy.allowRead
      );

    const canMutate =
      status === "ACTIVE" ||
      (
        status === "GRACE" &&
        this.gracePolicy.allowMutation
      );

    return {
      status,

      businessId: identity.businessId,
      branchId: identity.branchId,
      deviceId: identity.deviceId,

      subscriptionId: subscription.id,

      isVerified: true,
      isOffline,

      canRead,
      canMutate,

      leaseStatus: leaseResult.status,

      leaseExpiresAt: lease?.expiresAt ?? null,
      gracePeriodEnd: lease?.gracePeriodEnd ?? null,

      features: evaluated.features,
      limits,

      evaluatedAt: now,
    };
  }
}
