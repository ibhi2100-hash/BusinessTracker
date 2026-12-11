export type SubscriptionAccessStatus =
  | "LOADING"
  | "ACTIVE"
  | "GRACE"
  | "EXPIRED"
  | "SUSPENDED"
  | "REVOKED"
  | "UNVERIFIED"
  | "NO_SUBSCRIPTION";

export type BusinessAccessMode =
  | "FREE"
  | "SUBSCRIBED"
  | "GRACE"
  | "RESTRICTED";

export type SubscriptionFeature =
  | "sales"
  | "inventory"
  | "advanced_reports"
  | "multi_branch"
  | "staff_management"
  | "financial_analytics"
  | "stock_transfers"
  | "advanced_analytics";

export type SubscriptionLimit =
  | "max_staff"
  | "max_branches"
  | "max_products"
  | "max_devices";

export type AuthorizationOperation =
  | "READ"
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "EXPORT"
  | "SYNC";

export type LeaseVerificationStatus =
  | "VALID"
  | "GRACE"
  | "EXPIRED"
  | "REVOKED"
  | "INVALID"
  | "MISSING";

export interface AuthorizationIdentity {
  businessId: string;
  branchId: string;
  deviceId: string;
}

export interface LeaseVerificationResult {
  valid: boolean;
  status: LeaseVerificationStatus;
  trustedServerTime: number | null;
  reason?: string;
}

export interface SubscriptionLimitState {
  key: SubscriptionLimit;
  limit: number;
  usage: number;
  remaining: number;
  reached: boolean;
}

export interface FeatureState {
  key: SubscriptionFeature;
  enabled: boolean;
  source: "PLAN" | "OVERRIDE" | "NONE";
}

export type FeatureMap = Record<
  SubscriptionFeature,
  FeatureState
>;

export type LimitMap = Record<
  SubscriptionLimit,
  SubscriptionLimitState
>;

export interface SubscriptionAuthorizationSnapshot {
  status: SubscriptionAccessStatus;

  accessMode: BusinessAccessMode;

  businessId: string;
  branchId: string;
  deviceId: string;

  subscriptionId: string | null;

  isVerified: boolean;
  isOffline: boolean;

  canRead: boolean;
  canMutate: boolean;

  leaseStatus: LeaseVerificationStatus;

  leaseExpiresAt: number | null;
  gracePeriodEnd: number | null;

  features: FeatureMap;

  limits: LimitMap;

  evaluatedAt: number;

  reason?: string;
}

export interface SubscriptionAccess {
  snapshot: SubscriptionAuthorizationSnapshot;

  status: SubscriptionAccessStatus;

  accessMode: BusinessAccessMode;

  isLoading: boolean;
  isVerified: boolean;
  isOffline: boolean;

  canRead: boolean;
  canMutate: boolean;

  can(
    feature: SubscriptionFeature
  ): boolean;

  limit(
    key: SubscriptionLimit
  ): number;

  usage(
    key: SubscriptionLimit
  ): number;

  remaining(
    key: SubscriptionLimit
  ): number;

  canCreate(
    key: SubscriptionLimit
  ): boolean;

  canPerform(
    operation: AuthorizationOperation,
    feature?: SubscriptionFeature,
    limit?: SubscriptionLimit
  ): boolean;
}

export interface LeaseSignatureVerifier {
  verify(
    signedToken: string,
    expected: AuthorizationIdentity,
    lease: {
      id: string;
      subscriptionId: string;
      issuedAt: number;
      expiresAt: number;
      gracePeriodEnd: number | null;
      status: string;
    }
  ): Promise<LeaseVerificationResult>;
}

export interface SubscriptionUsageProvider {
  getUsage(
    businessId: string,
    branchId: string
  ): Promise<Record<SubscriptionLimit, number>>;
}

/**
 * Free-plan policy.
 *
 * Keep these values in one place. They should match the
 * free plan configured in your billing system.
 */
export const FREE_PLAN_DEFAULTS = {
  features: {
    sales: true,
    inventory: true,
    advanced_reports: false,
    multi_branch: false,
    staff_management: false,
    financial_analytics: false,
    stock_transfers: false,
    advanced_analytics: false,
  } satisfies Record<SubscriptionFeature, boolean>,

  limits: {
    max_staff: 1,
    max_branches: 1,
    max_products: 50,
    max_devices: 1,
  } satisfies Record<SubscriptionLimit, number>,
} as const;