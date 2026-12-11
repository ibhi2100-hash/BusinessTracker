import type {
  BillingEntitlementRecord,
  BillingPlanVersionRecord,
} from "../../services/ApplicationService/API/billing/billingplanApi";

import type {
  FeatureMap,
  FeatureState,
  LimitMap,
  SubscriptionFeature,
  SubscriptionLimit,
} from "../contracts/SubscriptionAuthorization";

import {
  FREE_PLAN_DEFAULTS,
} from "../contracts/SubscriptionAuthorization";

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

export interface EntitlementBaseline {
  features: Record<SubscriptionFeature, boolean>;

  limits: Record<SubscriptionLimit, number>;
}

export interface EvaluatedEntitlements {
  features: FeatureMap;

  limits: Record<SubscriptionLimit, number>;
}

function parseValue(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseBoolean(value: unknown): boolean {
  return value === true;
}

function parseLimit(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return null;
  }

  return Math.floor(value);
}

function createFreeBaseline(): EntitlementBaseline {
  return {
    features: {
      ...FREE_PLAN_DEFAULTS.features,
    },

    limits: {
      ...FREE_PLAN_DEFAULTS.limits,
    },
  };
}

export class EntitlementEvaluationService {
  evaluate(options: {
    now: number;

    subscriptionId: string | null;

    entitlements: BillingEntitlementRecord[];

    planVersion: BillingPlanVersionRecord | null;

    baseline?: EntitlementBaseline;
  }): EvaluatedEntitlements {
    const {
      now,
      subscriptionId,
      entitlements,
      planVersion,
      baseline = createFreeBaseline(),
    } = options;

    const features = {} as FeatureMap;

    const limits = {} as Record<
      SubscriptionLimit,
      number
    >;

    /*
     * ======================================================
     * BASELINE
     * ======================================================
     */

    for (const key of FEATURE_KEYS) {
      features[key] = {
        key,
        enabled: baseline.features[key],
        source: "NONE",
      };
    }

    for (const key of LIMIT_KEYS) {
      limits[key] = baseline.limits[key];
    }

    /*
     * ======================================================
     * PAID PLAN DEFAULTS
     * ======================================================
     */

    if (planVersion) {
      const planFeatures =
        (planVersion.features ?? {}) as Record<
          string,
          unknown
        >;

      for (const key of FEATURE_KEYS) {
        if (
          Object.prototype.hasOwnProperty.call(
            planFeatures,
            key
          )
        ) {
          features[key] = {
            key,
            enabled: parseBoolean(planFeatures[key]),
            source: "PLAN",
          };
        }
      }

      const planLimits: Partial<
        Record<SubscriptionLimit, number>
      > = {
        max_staff: planVersion.maxStaff,
        max_branches: planVersion.maxBranch,
        max_products: planVersion.maxProduct,
      };

      for (const key of LIMIT_KEYS) {
        const value = planLimits[key];

        if (
          typeof value === "number" &&
          Number.isFinite(value) &&
          value >= 0
        ) {
          limits[key] = Math.floor(value);
        }
      }
    }

    /*
     * ======================================================
     * VALID ENTITLEMENTS
     * ======================================================
     */

    if (!subscriptionId) {
      return {
        features,
        limits,
      };
    }

    const active = entitlements.filter((record) => {
      return (
        record.subscriptionId === subscriptionId &&
        record.status === "ACTIVE" &&
        record.validFrom <= now &&
        (
          record.validUntil === null ||
          record.validUntil > now
        )
      );
    });

    /*
     * Plan records are applied before overrides.
     * Stable sorting preserves the original order
     * for records with the same source.
     */
    const ordered = active
      .map((record, index) => ({
        record,
        index,
      }))
      .sort((a, b) => {
        const aPriority =
          a.record.source === "OVERRIDE" ? 1 : 0;

        const bPriority =
          b.record.source === "OVERRIDE" ? 1 : 0;

        return (
          aPriority - bPriority ||
          a.index - b.index
        );
      });

    for (const { record } of ordered) {
      const value = parseValue(record.valueJson);

      if (
        FEATURE_KEYS.includes(
          record.entitlementKey as SubscriptionFeature
        )
      ) {
        const key =
          record.entitlementKey as SubscriptionFeature;

        features[key] = {
          key,
          enabled: parseBoolean(value),
          source: record.source,
        };

        continue;
      }

      if (
        LIMIT_KEYS.includes(
          record.entitlementKey as SubscriptionLimit
        )
      ) {
        const key =
          record.entitlementKey as SubscriptionLimit;

        const limit = parseLimit(value);

        if (limit !== null) {
          limits[key] = limit;
        }
      }
    }

    return {
      features,
      limits,
    };
  }
}