
import type {
  BillingEntitlementRecord,
  BillingPlanVersionRecord,
} from "../../services/ApplicationService/API/billing/billingplanApi";

import type {
  FeatureState,
  SubscriptionFeature,
  SubscriptionLimit,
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

function parseLimit(
  value: unknown
): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return null;
  }

  return Math.floor(value);
}

export interface EvaluatedEntitlements {
  features: Record<string, FeatureState>;

  limits: Record<string, number>;
}

export class EntitlementEvaluationService {
  evaluate(options: {
    now: number;

    subscriptionId: string;

    entitlements: BillingEntitlementRecord[];

    planVersion: BillingPlanVersionRecord | null;
  }): EvaluatedEntitlements {

    const {
      now,
      subscriptionId,
      entitlements,
      planVersion,
    } = options;

    const features: Record<string, FeatureState> = {};

    const limits: Record<string, number> = {};

    /* ========================================================= */
    /* PLAN DEFAULTS                                             */
    /* ========================================================= */

    const planFeatures =
      planVersion?.features ?? {};

    for (const key of FEATURE_KEYS) {
      features[key] = {
        key,
        enabled: parseBoolean(planFeatures[key]),
        source: planVersion ? "PLAN" : "NONE",
      };
    }

    const planLimits: Record<SubscriptionLimit, number> = {
      max_staff: planVersion?.maxStaff ?? 0,
      max_branches: planVersion?.maxBranch ?? 0,
      max_products: planVersion?.maxProduct ?? 0,
      max_devices: 1,
    };

    for (const key of LIMIT_KEYS) {
      limits[key] = planLimits[key];
    }

    /* ========================================================= */
    /* EFFECTIVE ENTITLEMENTS                                    */
    /* ========================================================= */

    const active = entitlements
      .filter((record) => {
        return (
          record.subscriptionId === subscriptionId &&
          record.status === "ACTIVE" &&
          record.validFrom <= now &&
          (
            record.validUntil === null ||
            record.validUntil > now
          )
        );
      })
      .sort((a, b) => {
        // Overrides take precedence over plan values.
        if (a.source === b.source) return 0;

        return a.source === "OVERRIDE" ? 1 : -1;
      });

    for (const record of active) {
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
