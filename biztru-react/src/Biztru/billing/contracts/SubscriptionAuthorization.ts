
export type SubscriptionAccessStatus =
  | "LOADING"
  | "ACTIVE"
  | "GRACE"
  | "EXPIRED"
  | "SUSPENDED"
  | "REVOKED"
  | "UNVERIFIED"
  | "NO_SUBSCRIPTION";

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

export interface SubscriptionAuthorizationSnapshot {
  status: SubscriptionAccessStatus;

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

  features: Record<string, FeatureState>;

  limits: Record<string, SubscriptionLimitState>;

  evaluatedAt: number;

  reason?: string;
}

export interface SubscriptionAccess {
  snapshot: SubscriptionAuthorizationSnapshot;

  status: SubscriptionAccessStatus;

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
