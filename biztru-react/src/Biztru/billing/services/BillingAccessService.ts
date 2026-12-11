import type {
  BillingSubscriptionRecord,
  BillingEntitlementRecord,
  BillingPlanVersionRecord,
  BillingLeaseRecord,
} from "../../services/ApplicationService/API/billing/billingplanApi";

import {
  EntitlementEvaluationService,
} from "./EntitlementEvaluationService";

import {
  LeaseVerificationService,
} from "./LeaseVerificationService";

import type {
  AuthorizationIdentity,
  BusinessAccessMode,
  FeatureMap,
  LimitMap,
  LeaseVerificationStatus,
  SubscriptionAccessStatus,
  SubscriptionAuthorizationSnapshot,
  SubscriptionFeature,
  SubscriptionLimit,
  SubscriptionUsageProvider,
} from "../contracts/SubscriptionAuthorization";

import {
  FREE_PLAN_DEFAULTS,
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

interface CommercialEvaluation {
  status: SubscriptionAccessStatus;
  usePaidEntitlements: boolean;
  reason?: string;
}

const FEATURE_KEYS: SubscriptionFeature[] = [
  "sales",
  "inventory",
  "advanced_reports",
  "multi_branch",
  "staff_management",
  "financial_analytics",
  "stock_transfers",
  "advanced_analytics",
];

const LIMIT_KEYS: SubscriptionLimit[] = [
  "max_staff",
  "max_branches",
  "max_products",
  "max_devices",
];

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

    const now =
      trustedServerTime ?? localTime;

    /*
     * ======================================================
     * SNAPSHOT HELPERS
     * ======================================================
     */

    const createFeatures = (
      enabled: Record<SubscriptionFeature, boolean>
    ): FeatureMap => {
      const result = {} as FeatureMap;

      for (const key of FEATURE_KEYS) {
        result[key] = {
          key,
          enabled: enabled[key],
          source: "NONE",
        };
      }

      return result;
    };

    const createLimits = async (
      values: Record<SubscriptionLimit, number>
    ): Promise<LimitMap> => {
      const usage = await this.usageProvider.getUsage(
        identity.businessId,
        identity.branchId
      );

      const result = {} as LimitMap;

      for (const key of LIMIT_KEYS) {
        const limit = values[key];

        const currentUsage = Math.max(
          0,
          usage[key] ?? 0
        );

        result[key] = {
          key,
          limit,
          usage: currentUsage,
          remaining: Math.max(
            0,
            limit - currentUsage
          ),
          reached: currentUsage >= limit,
        };
      }

      return result;
    };

    const buildSnapshot = async (options: {
      status: SubscriptionAccessStatus;
      accessMode: BusinessAccessMode;

      subscriptionId: string | null;

      isVerified: boolean;
      canRead: boolean;
      canMutate: boolean;

      leaseStatus: LeaseVerificationStatus;

      features: FeatureMap;

      limits: Record<SubscriptionLimit, number>;

      reason?: string;
    }): Promise<SubscriptionAuthorizationSnapshot> => {
      return {
        status: options.status,
        accessMode: options.accessMode,

        businessId: identity.businessId,
        branchId: identity.branchId,
        deviceId: identity.deviceId,

        subscriptionId: options.subscriptionId,

        isVerified: options.isVerified,
        isOffline,

        canRead: options.canRead,
        canMutate: options.canMutate,

        leaseStatus: options.leaseStatus,

        leaseExpiresAt: lease?.expiresAt ?? null,
        gracePeriodEnd:
          subscription?.gracePeriodEnd ??
          lease?.gracePeriodEnd ??
          null,

        features: options.features,

        limits: await createLimits(options.limits),

        evaluatedAt: now,

        reason: options.reason,
      };
    };

    const freeEntitlements =
      this.entitlementEvaluator.evaluate({
        now,
        subscriptionId: null,
        entitlements: [],
        planVersion: null,
      });

    const freeFeatures =
      freeEntitlements.features;

    const freeLimits =
      freeEntitlements.limits;

    /*
     * ======================================================
     * RESTRICTED SNAPSHOT
     * ======================================================
     */

    const restricted = async (
      status: SubscriptionAccessStatus,
      reason: string,
      leaseStatus: LeaseVerificationStatus
    ) => {
      return buildSnapshot({
        status,
        accessMode: "RESTRICTED",

        subscriptionId: subscription?.id ?? null,

        isVerified: false,
        canRead: false,
        canMutate: false,

        leaseStatus,

        features: createFeatures(
          Object.fromEntries(
            FEATURE_KEYS.map(key => [key, false])
          ) as Record<SubscriptionFeature, boolean>
        ),

        limits: freeLimits,

        reason,
      });
    };

    /*
     * ======================================================
     * BUSINESS IDENTITY
     * ======================================================
     */

    if (
      !identity.businessId ||
      !identity.branchId ||
      !identity.deviceId
    ) {
      return restricted(
        "UNVERIFIED",
        "Business, branch or device identity is missing.",
        "INVALID"
      );
    }

    /*
     * ======================================================
     * NO SUBSCRIPTION
     * ======================================================
     *
     * A business without a paid subscription is not
     * an unauthorized business.
     *
     * Its access comes from the free plan.
     */

    if (!subscription) {
      return buildSnapshot({
        status: "NO_SUBSCRIPTION",
        accessMode: "FREE",

        subscriptionId: null,

        isVerified: true,
        canRead: true,
        canMutate: true,

        leaseStatus: "MISSING",

        features: freeFeatures,
        limits: freeLimits,

        reason: "Business is operating on the free plan.",
      });
    }

    /*
     * ======================================================
     * SUBSCRIPTION IDENTITY
     * ======================================================
     */

    if (
      subscription.businessId !== identity.businessId
    ) {
      return restricted(
        "UNVERIFIED",
        "Subscription business identity mismatch.",
        "INVALID"
      );
    }

    /*
     * ======================================================
     * COMMERCIAL SUBSCRIPTION STATUS
     * ======================================================
     */

    const commercial =
      this.evaluateCommercialStatus(
        subscription,
        now
      );

    /*
     * ======================================================
     * SUSPENDED SUBSCRIPTION
     * ======================================================
     */

    if (commercial.status === "SUSPENDED") {
      return restricted(
        "SUSPENDED",
        commercial.reason ??
          "This subscription has been suspended.",
        lease?.status === "REVOKED"
          ? "REVOKED"
          : "MISSING"
      );
    }

    /*
     * ======================================================
     * UNVERIFIED / PENDING SUBSCRIPTION
     * ======================================================
     *
     * Pending payment does not grant paid entitlements.
     * The business can still use its free plan.
     */

    if (commercial.status === "UNVERIFIED") {
      return buildSnapshot({
        status: "UNVERIFIED",
        accessMode: "FREE",

        subscriptionId: subscription.id,

        isVerified: true,
        canRead: true,
        canMutate: true,

        leaseStatus: "MISSING",

        features: freeFeatures,
        limits: freeLimits,

        reason:
          "Paid subscription is not active. Free access remains available.",
      });
    }

    /*
     * ======================================================
     * EXPIRED SUBSCRIPTION
     * ======================================================
     */

    if (!commercial.usePaidEntitlements) {
      return buildSnapshot({
        status: "EXPIRED",
        accessMode: "FREE",

        subscriptionId: subscription.id,

        isVerified: true,
        canRead: true,
        canMutate: true,

        leaseStatus:
          lease?.status === "REVOKED"
            ? "REVOKED"
            : "EXPIRED",

        features: freeFeatures,
        limits: freeLimits,

        reason:
          "Paid subscription has expired. Business is operating on the free plan.",
      });
    }

    /*
     * ======================================================
     * PAID LEASE VERIFICATION
     * ======================================================
     */

    const leaseResult =
      await this.leaseVerifier.verify({
        lease,
        identity,
        trustedServerTime,
        localTime,
      });

    /*
     * A revoked or invalid lease is a device security
     * problem, not a subscription downgrade.
     */

    if (
      leaseResult.status === "REVOKED" ||
      leaseResult.status === "INVALID"
    ) {
      return restricted(
        leaseResult.status === "REVOKED"
          ? "REVOKED"
          : "UNVERIFIED",
        leaseResult.reason ??
          "Device authorization is invalid.",
        leaseResult.status
      );
    }

    /*
     * Missing or expired paid lease:
     * do not grant paid entitlements.
     * Fall back to the free plan.
     */

    if (
      !leaseResult.valid &&
      (
        leaseResult.status === "MISSING" ||
        leaseResult.status === "EXPIRED"
      )
    ) {
      return buildSnapshot({
        status: "EXPIRED",
        accessMode: "FREE",

        subscriptionId: subscription.id,

        isVerified: true,
        canRead: true,
        canMutate: true,

        leaseStatus: leaseResult.status,

        features: freeFeatures,
        limits: freeLimits,

        reason:
          leaseResult.reason ??
          "Paid device lease is unavailable. Business is operating on the free plan.",
      });
    }

    /*
     * ======================================================
     * LEASE SUBSCRIPTION BINDING
     * ======================================================
     */

    if (
      !lease ||
      lease.subscriptionId !== subscription.id
    ) {
      return restricted(
        "UNVERIFIED",
        "Device lease does not belong to the current subscription.",
        "INVALID"
      );
    }

    /*
     * ======================================================
     * PAID ENTITLEMENT EVALUATION
     * ======================================================
     */

    const evaluated =
      this.entitlementEvaluator.evaluate({
        now:
          leaseResult.trustedServerTime ?? now,

        subscriptionId: subscription.id,

        entitlements,
        planVersion,

        baseline: {
          features: {
            ...FREE_PLAN_DEFAULTS.features,
          },

          limits: {
            ...FREE_PLAN_DEFAULTS.limits,
          },
        },
      });

    /*
     * ======================================================
     * FINAL ACCESS MODE
     * ======================================================
     */

    const isGrace =
      commercial.status === "GRACE" ||
      leaseResult.status === "GRACE";

    const status: SubscriptionAccessStatus =
      isGrace ? "GRACE" : "ACTIVE";

    const canRead =
      !isGrace ||
      this.gracePolicy.allowRead;

    const canMutate =
      !isGrace ||
      this.gracePolicy.allowMutation;

    return buildSnapshot({
      status,

      accessMode: isGrace
        ? "GRACE"
        : "SUBSCRIBED",

      subscriptionId: subscription.id,

      isVerified: true,

      canRead,
      canMutate,

      leaseStatus: leaseResult.status,

      features: evaluated.features,
      limits: evaluated.limits,

      reason: isGrace
        ? "Subscription or device lease is operating within its grace period."
        : undefined,
    });
  }

  /*
   * ======================================================
   * COMMERCIAL STATUS EVALUATION
   * ======================================================
   */

  private evaluateCommercialStatus(
    subscription: BillingSubscriptionRecord,
    now: number
  ): CommercialEvaluation {
    const periodEnded =
      subscription.currentPeriodEnd !== null &&
      now > subscription.currentPeriodEnd;

    switch (subscription.status) {
      case "ACTIVE":
      case "TRIALING": {
        if (periodEnded) {
          return {
            status: "EXPIRED",
            usePaidEntitlements: false,
            reason: "Subscription period has ended.",
          };
        }

        return {
          status: "ACTIVE",
          usePaidEntitlements: true,
        };
      }

      case "PAST_DUE":
      case "GRACE_PERIOD": {
        const graceEnd =
          subscription.gracePeriodEnd;

        if (
          graceEnd !== null &&
          now <= graceEnd
        ) {
          return {
            status: "GRACE",
            usePaidEntitlements: true,
          };
        }

        return {
          status: "EXPIRED",
          usePaidEntitlements: false,
          reason: "Subscription grace period has ended.",
        };
      }

      case "SUSPENDED":
        return {
          status: "SUSPENDED",
          usePaidEntitlements: false,
          reason: "Subscription has been suspended.",
        };

      case "EXPIRED":
        return {
          status: "EXPIRED",
          usePaidEntitlements: false,
        };

      case "CANCELLED": {
        const stillPaid =
          subscription.cancelAtPeriodEnd &&
          subscription.currentPeriodEnd !== null &&
          now <= subscription.currentPeriodEnd;

        return stillPaid
          ? {
              status: "ACTIVE",
              usePaidEntitlements: true,
            }
          : {
              status: "EXPIRED",
              usePaidEntitlements: false,
              reason: "Subscription has been cancelled.",
            };
      }

      case "PENDING":
      default:
        return {
          status: "UNVERIFIED",
          usePaidEntitlements: false,
          reason: "Subscription is pending activation.",
        };
    }
  }
}