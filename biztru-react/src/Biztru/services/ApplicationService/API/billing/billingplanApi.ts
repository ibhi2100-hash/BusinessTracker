import { BusinessManager } from "../../../../Composer/BusinessManager";

import type {
  LocalBillingCycle,
} from "../../../../offline/sqlite/businessDatabase/repositories/SQLiteBillings/SQLitePlanVersion";

/* =========================================================
   TYPES
========================================================= */

export type BillingMode = "OPENING" | "LIVE";

export type BillingSubscriptionStatus =
  | "PENDING"
  | "TRIALING"
  | "ACTIVE"
  | "PAST_DUE"
  | "GRACE_PERIOD"
  | "SUSPENDED"
  | "CANCELLED"
  | "EXPIRED";

export type BillingRequestType =
  | "NEW"
  | "UPGRADE"
  | "DOWNGRADE"
  | "RENEWAL";

type BackendDate = string | number | null;

/* =========================================================
   DEVICE TYPES
========================================================= */

export interface BillingDeviceIdentity {
  deviceId: string;
  fingerprint?: string;
  name?: string;
  persistDeviceId?: (deviceId: string) => Promise<void>;
}

export interface BillingRegisteredDevice {
  id: string;
  businessId: string;
  branchId: string | null;
  name: string;
  fingerprint: string;
  status: string;
}

export interface BillingDeviceRegistrationResponse {
  success: boolean;
  message: string;
  device: BillingRegisteredDevice;
}

export interface BillingDeviceResponse {
  success: boolean;
  message?: string;
  device: BillingRegisteredDevice;
}

/* =========================================================
   PLAN TYPES
========================================================= */

export interface BillingPlanRecord {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  status: string;
  displayOrder: number;
  isFeatured: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BillingPlanVersionRecord {
  id: string;
  planId: string;
  planVersion: number;
  priceMinor: string;
  currency: string;
  billingCycle: LocalBillingCycle;
  intervalCount: number;
  trialDays: number;
  maxStaff: number;
  maxBranch: number;
  maxProduct: number;
  features: Record<string, unknown>;
  publishedAt: number | null;
  createdAt: number;
}

/* =========================================================
   SUBSCRIPTION TYPES
========================================================= */

export interface BillingSubscriptionRecord {
  id: string;
  businessId: string;
  planId: string;
  planVersion: number;
  status: BillingSubscriptionStatus;
  billingCycle: string;
  currency: string;
  priceMinor: string;

  trialStart: number | null;
  trialEnd: number | null;

  currentPeriodStart: number | null;
  currentPeriodEnd: number | null;

  gracePeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;

  activatedAt: number | null;
  cancelledAt: number | null;
  expiredAt: number | null;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: number;
  updatedAt: number;
}

/* =========================================================
   ENTITLEMENT TYPES
========================================================= */

/**
 * Local SQLite representation.
 *
 * SQLite stores the entitlement value as JSON text.
 * For example:
 *
 * true       -> "true"
 * false      -> "false"
 * 1000       -> "1000"
 * "value"    -> "\"value\""
 * {a: 1}     -> "{\"a\":1}"
 */
export interface BillingEntitlementRecord {
  id: string;
  businessId: string;
  subscriptionId: string;
  entitlementKey: string;
  valueJson: string;

  source: "PLAN" | "OVERRIDE";
  status: "ACTIVE" | "REVOKED" | "EXPIRED";

  validFrom: number;
  validUntil: number | null;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: number;
  updatedAt: number;
}

/**
 * Backend representation.
 *
 * The backend sends `value`, not `valueJson`.
 */
export interface BackendBillingEntitlement {
  id: string;
  businessId: string;
  subscriptionId: string;
  entitlementKey: string;
  value: unknown;

  source: "PLAN" | "OVERRIDE";
  status: "ACTIVE" | "REVOKED" | "EXPIRED";

  validFrom: string | number;
  validUntil: BackendDate;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: string | number;
  updatedAt: string | number;
}

export interface BillingOverrideRecord {
  id: string;
  businessId: string;
  subscriptionId: string;
  entitlementKey: string;
  valueJson: string;

  status: "ACTIVE" | "REVOKED" | "EXPIRED";

  reason: string | null;
  startsAt: number;
  expiresAt: number | null;

  createdBy: string | null;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: number;
  updatedAt: number;
}

/* =========================================================
   INVOICE TYPES
========================================================= */

export interface BillingInvoiceRecord {
  id: string;
  businessId: string;
  subscriptionId: string;
  invoiceNumber: string;
  status: string;
  currency: string;

  subtotalMinor: string;
  taxMinor: string;
  discountMinor: string;
  totalMinor: string;
  amountPaidMinor: string;
  amountDueMinor: string;

  periodStart: number | null;
  periodEnd: number | null;

  issuedAt: number | null;
  dueAt: number | null;
  paidAt: number | null;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: number;
  updatedAt: number;
}

/* =========================================================
   PAYMENT TYPES
========================================================= */

export interface BillingPaymentRecord {
  id: string;
  businessId: string;

  /**
   * The backend can return null for payments that have
   * not yet been associated directly with a subscription.
   */
  subscriptionId: string | null;

  invoiceId: string | null;

  provider: string | null;
  providerReference: string | null;
  method: string | null;

  status: string;
  currency: string;

  amountMinor: string;
  refundedMinor: string;

  initiatedAt: number | null;
  confirmedAt: number | null;
  failedAt: number | null;
  reversedAt: number | null;
  refundedAt: number | null;

  failureReason: string | null;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: number;
  updatedAt: number;
}

/* =========================================================
   SUBSCRIPTION REQUEST TYPES
========================================================= */

export interface BillingSubscriptionRequestRecord {
  id: string;
  businessId: string;

  requestedPlanId: string;
  requestedPlanVersion: number;

  requestType: BillingRequestType;
  status: string;

  requestedBy: string;
  reviewedBy: string | null;
  reviewedAt: number | null;

  rejectionReason: string | null;
  effectiveAt: number | null;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: number;
  updatedAt: number;
}

/* =========================================================
   LEASE TYPES
========================================================= */

export interface BillingLeaseRecord {
  id: string;
  businessId: string;
  subscriptionId: string;

  branchId: string | null;
  deviceId: string;

  issuedAt: number;
  expiresAt: number;
  gracePeriodEnd: number | null;

  status: "ACTIVE" | "EXPIRED" | "REVOKED";

  entitlementSnapshotJson: string;
  signedToken: string;

  revokedAt: number | null;

  aggregateVersion: number;
  lastEventId: string | null;

  createdAt: number;
  updatedAt: number;
}

/* =========================================================
   SNAPSHOT TYPES
========================================================= */

export interface BillingSyncSnapshot {
  mode: "snapshot";

  businessId: string;
  branchId: string | null;
  deviceId: string;

  serverTime: number;
  cursor: string | null;

  plans: BillingPlanRecord[];
  planVersions: BillingPlanVersionRecord[];

  subscription: BillingSubscriptionRecord | null;

  entitlements: BillingEntitlementRecord[];
  overrides: BillingOverrideRecord[];

  invoices: BillingInvoiceRecord[];
  payments: BillingPaymentRecord[];
  requests: BillingSubscriptionRequestRecord[];

  leases: BillingLeaseRecord[];
}

export interface BillingSyncResult {
  businessId: string;
  deviceId: string;
  syncedAt: number;
  cursor: string | null;

  subscription: BillingSubscriptionRecord | null;

  entitlementCount: number;
  invoiceCount: number;
  paymentCount: number;
  leaseCount: number;
}

/* =========================================================
   REQUEST TYPES
========================================================= */

export interface CreateSubscriptionRequest {
  planId: string;
  planVersion: number;
  requestType: BillingRequestType;

  subscriptionId?: string;
  branchId?: string;
  note?: string;
  idempotencyKey?: string;
}

export interface RefreshBillingLeaseRequest {
  branchId: string;
  deviceId: string;
}

export interface BillingLocalFilters {
  businessId: string;
  branchId?: string;
  status?: string;
  from?: number;
  to?: number;
  limit?: number;
  offset?: number;
}

/* =========================================================
   BACKEND TRANSPORT
========================================================= */

export interface BillingBackendClient {
  get<T>(
    path: string,
    options?: {
      signal?: AbortSignal;
    }
  ): Promise<T>;

  post<T>(
    path: string,
    body: unknown,
    options?: {
      idempotencyKey?: string;
      signal?: AbortSignal;
    }
  ): Promise<T>;
}

/* =========================================================
   LOCAL SQLITE GATEWAY
========================================================= */

export interface BillingLocalGateway {
  applySnapshot(
    app: Awaited<ReturnType<BusinessManager["current"]>>,
    snapshot: BillingSyncSnapshot
  ): Promise<void>;

  getSubscription(
    businessId: string
  ): Promise<BillingSubscriptionRecord | null>;

  getSubscriptionHistory(
    businessId: string
  ): Promise<BillingSubscriptionRecord[]>;

  getEntitlements(
    businessId: string
  ): Promise<BillingEntitlementRecord[]>;

  getEntitlement(
    businessId: string,
    entitlementKey: string
  ): Promise<BillingEntitlementRecord | null>;

  getInvoices(
    businessId: string
  ): Promise<BillingInvoiceRecord[]>;

  getInvoice(
    invoiceId: string
  ): Promise<BillingInvoiceRecord | null>;

  getPayments(
    businessId: string
  ): Promise<BillingPaymentRecord[]>;

  getPayment(
    paymentId: string
  ): Promise<BillingPaymentRecord | null>;

  getSubscriptionRequests(
    businessId: string
  ): Promise<BillingSubscriptionRequestRecord[]>;

  getLeases(
    businessId: string,
    branchId?: string,
    deviceId?: string
  ): Promise<BillingLeaseRecord[]>;

  getCurrentLease(
    businessId: string,
    now: number
  ): Promise<BillingLeaseRecord | null>;

  getPlans(): Promise<BillingPlanRecord[]>;

  getPlanVersions(
    planId: string
  ): Promise<BillingPlanVersionRecord[]>;
}

/* =========================================================
   BACKEND SNAPSHOT DTOs
========================================================= */

interface BackendPlanVersion {
  id: string;
  planId: string;
  planVersion: number;

  priceMinor: string;
  currency: string;
  billingCycle: LocalBillingCycle;

  intervalCount: number;
  trialDays: number;

  maxStaff: number;
  maxBranch: number;
  maxProduct: number;

  features: Record<string, unknown>;

  publishedAt: BackendDate;
  createdAt: string | number;
}

interface BackendPlan extends Omit<
  BillingPlanRecord,
  "createdAt" | "updatedAt"
> {
  createdAt: string | number;
  updatedAt: string | number;

  versions: BackendPlanVersion[];
}

type BackendSubscription = Omit<
  BillingSubscriptionRecord,
  | "trialStart"
  | "trialEnd"
  | "currentPeriodStart"
  | "currentPeriodEnd"
  | "gracePeriodEnd"
  | "activatedAt"
  | "cancelledAt"
  | "expiredAt"
  | "createdAt"
  | "updatedAt"
> & {
  trialStart: BackendDate;
  trialEnd: BackendDate;

  currentPeriodStart: BackendDate;
  currentPeriodEnd: BackendDate;

  gracePeriodEnd: BackendDate;

  activatedAt: BackendDate;
  cancelledAt: BackendDate;
  expiredAt: BackendDate;

  createdAt: string | number;
  updatedAt: string | number;

  /**
   * Backend may include the complete related plan version.
   * The local subscription record does not store this object.
   */
  planVersionRecord?: BackendPlanVersion;
};

type BackendOverride = Omit<
  BillingOverrideRecord,
  "startsAt" | "expiresAt" | "createdAt" | "updatedAt"
> & {
  startsAt: string | number;
  expiresAt: BackendDate;

  createdAt: string | number;
  updatedAt: string | number;
};

type BackendInvoice = Omit<
  BillingInvoiceRecord,
  | "periodStart"
  | "periodEnd"
  | "issuedAt"
  | "dueAt"
  | "paidAt"
  | "createdAt"
  | "updatedAt"
> & {
  periodStart: BackendDate;
  periodEnd: BackendDate;

  issuedAt: BackendDate;
  dueAt: BackendDate;
  paidAt: BackendDate;

  createdAt: string | number;
  updatedAt: string | number;

  /**
   * Relationship returned by the backend.
   * Not part of the current local invoice record.
   */
  subscriptionRequestId?: string | null;
};

type BackendPayment = Omit<
  BillingPaymentRecord,
  | "subscriptionId"
  | "initiatedAt"
  | "confirmedAt"
  | "failedAt"
  | "reversedAt"
  | "refundedAt"
  | "createdAt"
  | "updatedAt"
> & {
  subscriptionId: string | null;

  initiatedAt: BackendDate;
  confirmedAt: BackendDate;
  failedAt: BackendDate;
  reversedAt: BackendDate;
  refundedAt: BackendDate;

  createdAt: string | number;
  updatedAt: string | number;

  /**
   * Additional backend payment accounting fields.
   * They are not currently stored in the local payment record.
   */
  providerFeeMinor?: string | null;
  netAmountMinor?: string | null;
};

type BackendRequest = Omit<
  BillingSubscriptionRequestRecord,
  "reviewedAt" | "effectiveAt" | "createdAt" | "updatedAt"
> & {
  reviewedAt: BackendDate;
  effectiveAt: BackendDate;

  createdAt: string | number;
  updatedAt: string | number;

  /**
   * The backend may include this relationship.
   * The current local request record does not store it.
   */
  subscriptionId?: string | null;
};

type BackendLease = Omit<
  BillingLeaseRecord,
  | "issuedAt"
  | "expiresAt"
  | "gracePeriodEnd"
  | "revokedAt"
  | "createdAt"
  | "updatedAt"
> & {
  issuedAt: string | number;
  expiresAt: string | number;

  gracePeriodEnd: BackendDate;
  revokedAt: BackendDate;

  createdAt: string | number;
  updatedAt: string | number;
};

interface BackendBillingSnapshotPayload {
  schemaVersion: number;

  business: {
    id: string;
  };

  plans: BackendPlan[];

  subscription: BackendSubscription | null;

  entitlements: BackendBillingEntitlement[];
  overrides: BackendOverride[];

  invoices: BackendInvoice[];
  payments: BackendPayment[];
  requests: BackendRequest[];

  device: BillingRegisteredDevice;

  /**
   * The backend returns null when no lease has been issued.
   */
  lease: BackendLease | null;
}

interface BackendBillingSyncResponse {
  mode: "SNAPSHOT";
  cursor: string | null;
  serverTime: string | number;

  snapshot: BackendBillingSnapshotPayload;
}

/* =========================================================
   PAYMENT API TYPES
========================================================= */

export interface CreateSubscriptionResponse {
  message: string;

  request: {
    id: string;
    requestedPlanId: string;
    requestedPlanVersion: number;
    requestType: BillingRequestType;
    status: string;
  };
}

export type BillingPaymentVerificationStatus =
  | "SUCCEEDED"
  | "PENDING"
  | "FAILED"
  | "REQUIRES_RECONCILIATION";

export interface VerifyBillingPaymentRequest {
  reference: string;
}

export interface VerifyBillingPaymentResponse {
  success: boolean;
  verified: boolean;
  paymentId: string;
  providerStatus: string;

  providerResult?: {
    successful: boolean;
    reference: string;
    providerStatus: string;
    amountMinor: bigint | string | number;
    currency: string;
    [key: string]: unknown;
  };

  status?: BillingPaymentVerificationStatus;

  subscriptionStatus?: BillingSubscriptionStatus | null;

  message?: string;
}

export type BillingPaymentProvider = "PAYSTACK";

export interface InitializeBillingPaymentRequest {
  requestId: string;
  provider: BillingPaymentProvider;
}

export interface InitializeBillingPaymentResponse {
  success: boolean;
  message: string;

  checkout: {
    authorizationUrl: string;
    reference: string;
    accessCode?: string;
  };

  payment: {
    id: string;
    invoiceId: string;
    status: string;
    amountMinor: string;
    currency: string;
  };
}

/* =========================================================
   API
========================================================= */

export class BillingApi {
  private readonly manager: BusinessManager;
  private readonly backend: BillingBackendClient;
  private readonly local: BillingLocalGateway;

  constructor(
    manager: BusinessManager,
    backend: BillingBackendClient,
    local: BillingLocalGateway
  ) {
    this.manager = manager;
    this.backend = backend;
    this.local = local;
  }

  /* =====================================================
     INTERNAL HELPERS
  ===================================================== */

  private async getApp() {
    const app = await this.manager.current();

    if (!app) {
      throw new Error("Business does not exist");
    }

    return app;
  }

  private assertBusiness(
    snapshot: BillingSyncSnapshot,
    businessId: string
  ): void {
    if (!snapshot?.businessId) {
      throw new Error(
        "Billing synchronization rejected: backend snapshot has no businessId"
      );
    }

    if (snapshot.businessId !== businessId) {
      throw new Error(
        `Billing synchronization rejected: business identity mismatch. Local=${businessId}, Backend=${snapshot.businessId}`
      );
    }
  }

  private assertNotAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new DOMException(
        "Billing operation aborted",
        "AbortError"
      );
    }
  }

  /**
   * Convert backend ISO timestamps or numeric timestamps
   * into epoch milliseconds.
   */
  private toEpoch(
    value: string | number | null
  ): number | null {
    if (value === null) {
      return null;
    }

    const timestamp =
      typeof value === "number"
        ? value
        : Date.parse(value);

    if (!Number.isFinite(timestamp)) {
      throw new Error(
        `Invalid billing timestamp received from backend: ${String(value)}`
      );
    }

    return timestamp;
  }

  private toRequiredEpoch(
    value: string | number
  ): number {
    const timestamp = this.toEpoch(value);

    if (timestamp === null) {
      throw new Error(
        "Required billing timestamp is missing"
      );
    }

    return timestamp;
  }

  /**
   * Serialize a backend entitlement value for SQLite.
   *
   * This is the important fix for:
   * SQLITE_CONSTRAINT_NOTNULL:
   * billing_entitlements.valueJson
   */
  private serializeEntitlementValue(
    value: unknown,
    entitlementKey: string
  ): string {
    try {
      const serialized = JSON.stringify(value);

      if (serialized === undefined) {
        throw new Error("JSON serialization returned undefined");
      }

      return serialized;
    } catch {
      throw new Error(
        `Unable to serialize billing entitlement value: ${entitlementKey}`
      );
    }
  }

  /* =====================================================
     1. DEVICE REGISTRATION / VERIFICATION
  ===================================================== */

  /**
   * Device registration policy:
   *
   * A. fingerprint + name supplied:
   *    POST /business/billing/devices/register
   *
   * B. only deviceId supplied:
   *    GET /business/billing/devices/:deviceId
   *
   * A deviceId by itself cannot register a new device.
   */
  private async registerDevice(
    identity: BillingDeviceIdentity,
    signal?: AbortSignal
  ): Promise<BillingRegisteredDevice> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    const requestedDeviceId = identity.deviceId?.trim();

    if (!requestedDeviceId) {
      throw new Error("Device ID is required");
    }

    this.assertNotAborted(signal);

    const fingerprint = identity.fingerprint?.trim();
    const name = identity.name?.trim();

    const hasFingerprint = Boolean(fingerprint);
    const hasName = Boolean(name);

    if (hasFingerprint !== hasName) {
      throw new Error(
        "Device fingerprint and name must be supplied together"
      );
    }

    let device: BillingRegisteredDevice;

    /* -----------------------------------------------------
       CASE A: REGISTRATION DETAILS PROVIDED
    ----------------------------------------------------- */

    if (hasFingerprint && hasName) {
      const response =
        await this.backend.post<BillingDeviceRegistrationResponse>(
          "/business/billing/devices/register",
          {
            deviceId: requestedDeviceId,
            fingerprint,
            name,
          },
          {
            signal,
          }
        );

      if (!response.success || !response.device?.id) {
        throw new Error(
          response.message || "Device registration failed"
        );
      }

      device = response.device;
    }

    /* -----------------------------------------------------
       CASE B: EXISTING DEVICE ID PROVIDED
    ----------------------------------------------------- */

    else {
      const response =
        await this.backend.get<BillingDeviceResponse>(
          `/business/billing/devices/${encodeURIComponent(
            requestedDeviceId
          )}`,
          {
            signal,
          }
        );

      if (!response.success || !response.device?.id) {
        throw new Error(
          response.message ||
          "Registered device could not be verified"
        );
      }

      device = response.device;
    }

    this.assertNotAborted(signal);

    /* -----------------------------------------------------
       VALIDATE DEVICE OWNERSHIP
    ----------------------------------------------------- */

    if (device.businessId !== app.businessId) {
      throw new Error(
        "Device verification rejected: business identity mismatch"
      );
    }

    if (device.status !== "ACTIVE") {
      throw new Error(
        `Device is not active. Current status: ${device.status}`
      );
    }

    if (!device.id) {
      throw new Error(
        "Backend returned an invalid device identity"
      );
    }

    /*
     * Verification-only requests must return the exact
     * device ID that was requested.
     */
    if (!hasFingerprint && device.id !== requestedDeviceId) {
      throw new Error(
        "Device verification rejected: device identity mismatch"
      );
    }

    /*
     * Registration may return an existing canonical ID
     * different from the locally supplied ID.
     */
    if (
      device.id !== requestedDeviceId &&
      !identity.persistDeviceId
    ) {
      throw new Error(
        "Backend returned a different device ID. Persist the canonical device ID before synchronizing."
      );
    }

    if (
      identity.persistDeviceId &&
      (
        hasFingerprint ||
        device.id !== requestedDeviceId
      )
    ) {
      await identity.persistDeviceId(device.id);
    }

    return device;
  }

  /* =====================================================
     2. BACKEND SYNCHRONIZATION
  ===================================================== */

  async syncBilling(options: {
    deviceId: string;
    fingerprint?: string;
    name?: string;
    persistDeviceId?: (deviceId: string) => Promise<void>;
    branchId?: string;
    signal?: AbortSignal;
  }): Promise<BillingSyncResult> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    this.assertNotAborted(options.signal);

    const businessId = app.businessId;
    const requestedDeviceId = options.deviceId?.trim();

    if (!requestedDeviceId) {
      throw new Error(
        "Device ID is required for billing synchronization"
      );
    }

    /* -----------------------------------------------------
       STEP 1: REGISTER OR VERIFY DEVICE
    ----------------------------------------------------- */

    const registeredDevice = await this.registerDevice(
      {
        deviceId: requestedDeviceId,
        fingerprint: options.fingerprint,
        name: options.name,
        persistDeviceId: options.persistDeviceId,
      },
      options.signal
    );

    const deviceId = registeredDevice.id;

    this.assertNotAborted(options.signal);

    /* -----------------------------------------------------
       STEP 2: REQUEST BACKEND SNAPSHOT
    ----------------------------------------------------- */

    const response =
      await this.backend.post<BackendBillingSyncResponse>(
        "/business/billing/sync",
        {
          deviceId,
          cursor: null,
        },
        {
          signal: options.signal,
        }
      );

    this.assertNotAborted(options.signal);

    if (!response || response.mode !== "SNAPSHOT") {
      throw new Error(
        "Backend returned an invalid billing synchronization response"
      );
    }

    /* -----------------------------------------------------
       STEP 3: VALIDATE BACKEND IDENTITY
    ----------------------------------------------------- */

    if (!response.snapshot?.business?.id) {
      throw new Error(
        "Billing synchronization rejected: missing business identity"
      );
    }

    if (!response.snapshot?.device?.id) {
      throw new Error(
        "Billing synchronization rejected: missing device identity"
      );
    }

    if (response.snapshot.business.id !== businessId) {
      throw new Error(
        `Billing synchronization rejected: business identity mismatch. Local=${businessId}, Backend=${response.snapshot.business.id}`
      );
    }

    if (response.snapshot.device.businessId !== businessId) {
      throw new Error(
        "Billing synchronization rejected: device business ownership mismatch"
      );
    }

    if (response.snapshot.device.id !== deviceId) {
      throw new Error(
        "Billing synchronization rejected: device identity mismatch"
      );
    }

    if (response.snapshot.device.status !== "ACTIVE") {
      throw new Error(
        "Billing synchronization rejected: device is not active"
      );
    }

    /* -----------------------------------------------------
       STEP 4: NORMALIZE BACKEND RESPONSE
    ----------------------------------------------------- */

    const snapshot = this.normalizeSnapshot(response);

    this.assertBusiness(snapshot, businessId);

    /* -----------------------------------------------------
       STEP 5: VALIDATE SNAPSHOT COLLECTIONS
    ----------------------------------------------------- */

    if (
      !Array.isArray(snapshot.plans) ||
      !Array.isArray(snapshot.planVersions) ||
      !Array.isArray(snapshot.entitlements) ||
      !Array.isArray(snapshot.overrides) ||
      !Array.isArray(snapshot.invoices) ||
      !Array.isArray(snapshot.payments) ||
      !Array.isArray(snapshot.requests) ||
      !Array.isArray(snapshot.leases)
    ) {
      throw new Error(
        "Billing snapshot contains invalid collection data"
      );
    }

    /* -----------------------------------------------------
       STEP 6: APPLY SNAPSHOT TO SQLITE
    ----------------------------------------------------- */

    this.assertNotAborted(options.signal);

    await this.local.applySnapshot(app, snapshot);

    /* -----------------------------------------------------
       STEP 7: RETURN RESULT
    ----------------------------------------------------- */

    return {
      businessId,
      deviceId,
      syncedAt: snapshot.serverTime,
      cursor: snapshot.cursor,

      subscription: snapshot.subscription,

      entitlementCount: snapshot.entitlements.length,
      invoiceCount: snapshot.invoices.length,
      paymentCount: snapshot.payments.length,
      leaseCount: snapshot.leases.length,
    };
  }

  /* =====================================================
     3. REFRESH DEVICE LEASE
  ===================================================== */

  async refreshLease(
    request: RefreshBillingLeaseRequest
  ): Promise<BillingLeaseRecord> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    if (!request.deviceId?.trim()) {
      throw new Error("Device ID is required");
    }

    if (!request.branchId?.trim()) {
      throw new Error("Branch ID is required");
    }

    /*
     * Synchronize the latest billing state and verify device.
     * A snapshot may legitimately contain lease: null.
     */
    const sync = await this.syncBilling({
      branchId: request.branchId,
      deviceId: request.deviceId,
    });

    const response = await this.backend.post<
      {
        success?: boolean;
        message?: string;
        lease?: BackendLease;
      } & Partial<BackendLease>
    >(
      `/business/billing/devices/${encodeURIComponent(
        sync.deviceId
      )}/lease`,
      {}
    );

    if (response.success === false) {
      throw new Error(
        response.message || "Device lease issuance failed"
      );
    }

    const rawLease =
      response.lease ??
      (
        response.id &&
        response.businessId &&
        response.deviceId
          ? response as BackendLease
          : null
      );

    if (!rawLease) {
      throw new Error(
        "Backend did not return a valid device lease"
      );
    }

    const lease = this.normalizeLease(rawLease);

    if (lease.businessId !== app.businessId) {
      throw new Error(
        "Lease business identity mismatch"
      );
    }

    if (
      lease.branchId !== request.branchId ||
      lease.deviceId !== sync.deviceId
    ) {
      throw new Error(
        "Lease branch/device identity mismatch"
      );
    }

    return lease;
  }

  /* =====================================================
     4. SUBSCRIPTION REQUESTS
  ===================================================== */

  async requestSubscription(
    request: CreateSubscriptionRequest
  ): Promise<CreateSubscriptionResponse> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    if (!request.planId?.trim()) {
      throw new Error("A plan ID is required");
    }

    if (
      !Number.isInteger(request.planVersion) ||
      request.planVersion < 1
    ) {
      throw new Error("A valid plan version is required");
    }

    if (
      !["NEW", "UPGRADE", "DOWNGRADE", "RENEWAL"].includes(
        request.requestType
      )
    ) {
      throw new Error("Invalid subscription request type");
    }

    if (
      request.requestType !== "NEW" &&
      !request.subscriptionId
    ) {
      throw new Error(
        "An existing subscription ID is required for this request"
      );
    }

    const idempotencyKey =
      request.idempotencyKey ?? crypto.randomUUID();

    return this.backend.post<CreateSubscriptionResponse>(
      "/business/billing/subscriptions/requests",
      {
        requestedPlanId: request.planId,
        requestedPlanVersion: request.planVersion,
        requestType: request.requestType,
        subscriptionId: request.subscriptionId,
        branchId: request.branchId,
        note: request.note,
      },
      {
        idempotencyKey,
      }
    );
  }

  /* =====================================================
     5. LOCAL SUBSCRIPTION READS
  ===================================================== */

  async getSubscription(): Promise<BillingSubscriptionRecord | null> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    return this.local.getSubscription(app.businessId);
  }

  async getSubscriptionHistory(): Promise<BillingSubscriptionRecord[]> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    return this.local.getSubscriptionHistory(app.businessId);
  }

  /* =====================================================
     6. LOCAL ENTITLEMENT READS
  ===================================================== */

  async getEntitlements(): Promise<BillingEntitlementRecord[]> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    return this.local.getEntitlements(app.businessId);
  }

  async getEntitlement(
    entitlementKey: string
  ): Promise<BillingEntitlementRecord | null> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    return this.local.getEntitlement(
      app.businessId,
      entitlementKey
    );
  }

  /* =====================================================
     7. INVOICES
  ===================================================== */

  async getInvoices(): Promise<BillingInvoiceRecord[]> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    return this.local.getInvoices(app.businessId);
  }

  async getInvoice(
    invoiceId: string
  ): Promise<BillingInvoiceRecord | null> {
    await this.getApp();

    return this.local.getInvoice(invoiceId);
  }

  /* =====================================================
     8. PAYMENTS
  ===================================================== */

  async getPayments(
    filters: Omit<BillingLocalFilters, "businessId">
  ): Promise<BillingPaymentRecord[]> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    /*
     * Filters are retained for public API compatibility.
     * The local gateway currently receives only businessId.
     */
    void filters;

    return this.local.getPayments(app.businessId);
  }

  async getPayment(
    paymentId: string
  ): Promise<BillingPaymentRecord | null> {
    await this.getApp();

    return this.local.getPayment(paymentId);
  }

  /* =====================================================
     9. SUBSCRIPTION REQUEST HISTORY
  ===================================================== */

  async getSubscriptionRequests(): Promise<
    BillingSubscriptionRequestRecord[]
  > {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    return this.local.getSubscriptionRequests(app.businessId);
  }

  /* =====================================================
     10. BRANCH / DEVICE LEASES
  ===================================================== */

  async getLeases(options?: {
    branchId?: string;
    deviceId?: string;
  }): Promise<BillingLeaseRecord[]> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    return this.local.getLeases(
      app.businessId,
      options?.branchId,
      options?.deviceId
    );
  }

  async getCurrentLease(
    branchId: string,
    deviceId: string
  ): Promise<BillingLeaseRecord | null> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    /*
     * The current gateway signature cannot scope the lookup
     * by branchId and deviceId. These parameters are retained
     * for API compatibility until the gateway is extended.
     */
    void branchId;
    void deviceId;

    return this.local.getCurrentLease(
      app.businessId,
      Date.now()
    );
  }

  /* =====================================================
     11. LOCAL PLAN CATALOGUE
  ===================================================== */

  async getPlans(): Promise<BillingPlanRecord[]> {
    await this.getApp();

    return this.local.getPlans();
  }

  async getPlanVersions(
    planId: string
  ): Promise<BillingPlanVersionRecord[]> {
    await this.getApp();

    return this.local.getPlanVersions(planId);
  }

  /* =====================================================
     12. CONVENIENCE METHODS
  ===================================================== */

  async isSubscriptionActive(): Promise<boolean> {
    const subscription = await this.getSubscription();

    if (!subscription) {
      return false;
    }

    return (
      subscription.status === "ACTIVE" ||
      subscription.status === "TRIALING" ||
      subscription.status === "GRACE_PERIOD"
    );
  }

  async getSubscriptionStatus(): Promise<
    BillingSubscriptionStatus | "NO_SUBSCRIPTION"
  > {
    const subscription = await this.getSubscription();

    return subscription?.status ?? "NO_SUBSCRIPTION";
  }

  async getBranchBillingAccess(options: {
    branchId: string;
    deviceId: string;
  }): Promise<{
    subscription: BillingSubscriptionRecord | null;
    lease: BillingLeaseRecord | null;
    hasLease: boolean;
    leaseExpired: boolean;
  }> {
    const [subscription, lease] = await Promise.all([
      this.getSubscription(),
      this.getCurrentLease(
        options.branchId,
        options.deviceId
      ),
    ]);

    const now = Date.now();

    return {
      subscription,
      lease,

      hasLease: Boolean(
        lease &&
        lease.status === "ACTIVE" &&
        lease.expiresAt > now
      ),

      leaseExpired: Boolean(
        lease && lease.expiresAt <= now
      ),
    };
  }

  /**
   * A plan ID alone is insufficient to create a subscription
   * request because the backend requires a plan version and
   * request type.
   */
  async subscribe(_planId: string): Promise<never> {
    throw new Error(
      "Use requestSubscription() with a plan ID, plan version, and request type."
    );
  }

  /* =====================================================
     13. PAYMENT INITIALIZATION
  ===================================================== */

  async initializePayment(
    request: InitializeBillingPaymentRequest
  ): Promise<InitializeBillingPaymentResponse> {
    await this.getApp();

    if (!request.requestId?.trim()) {
      throw new Error(
        "Subscription request ID is required."
      );
    }

    if (request.provider !== "PAYSTACK") {
      throw new Error(
        "Unsupported payment provider."
      );
    }

    const response =
      await this.backend.post<InitializeBillingPaymentResponse>(
        "/business/billing/payments/initialize",
        {
          requestId: request.requestId,
          provider: request.provider,
        },
        {
          idempotencyKey: `subscription-checkout:${request.requestId}`,
        }
      );

    if (
      !response.success ||
      !response.checkout?.authorizationUrl ||
      !response.checkout?.reference
    ) {
      throw new Error(
        response.message ||
        "Payment initialization failed."
      );
    }

    return response;
  }

  /* =====================================================
     14. PAYMENT VERIFICATION
  ===================================================== */

  async verifyPayment(
    reference: string,
    options?: {
      signal?: AbortSignal;
    }
  ): Promise<VerifyBillingPaymentResponse> {
    await this.getApp();

    const normalizedReference = reference?.trim();

    if (!normalizedReference) {
      throw new Error(
        "Payment reference is required."
      );
    }

    const response =
      await this.backend.post<VerifyBillingPaymentResponse>(
        "/business/billing/payments/verify",
        {
          reference: normalizedReference,
        },
        {
          signal: options?.signal,
        }
      );

    if (!response) {
      throw new Error(
        "Payment verification returned an empty response."
      );
    }

    if (!response.success) {
      throw new Error(
        response.message ||
        "Payment verification failed."
      );
    }

    return response;
  }

  /* =====================================================
     15. SNAPSHOT NORMALIZATION
  ===================================================== */

  private normalizeLease(
    lease: BackendLease
  ): BillingLeaseRecord {
    return {
      ...lease,

      issuedAt: this.toRequiredEpoch(lease.issuedAt),
      expiresAt: this.toRequiredEpoch(lease.expiresAt),

      gracePeriodEnd: this.toEpoch(
        lease.gracePeriodEnd
      ),

      revokedAt: this.toEpoch(
        lease.revokedAt
      ),

      createdAt: this.toRequiredEpoch(lease.createdAt),
      updatedAt: this.toRequiredEpoch(lease.updatedAt),
    };
  }

  private normalizeSnapshot(
    response: BackendBillingSyncResponse
  ): BillingSyncSnapshot {
    const source = response.snapshot;

    if (!source?.business?.id || !source.device?.id) {
      throw new Error(
        "Billing snapshot is missing its business or device identity"
      );
    }

    /* -----------------------------------------------------
       PLANS
    ----------------------------------------------------- */

    const plans: BillingPlanRecord[] =
      source.plans.map(
        ({ versions: _versions, ...plan }) => ({
          ...plan,

          createdAt: this.toRequiredEpoch(plan.createdAt),
          updatedAt: this.toRequiredEpoch(plan.updatedAt),
        })
      );

    /* -----------------------------------------------------
       PLAN VERSIONS
    ----------------------------------------------------- */

    const planVersions: BillingPlanVersionRecord[] =
      source.plans.flatMap((plan) =>
        plan.versions.map((version) => ({
          ...version,

          /*
           * Backend sends features as a JSON object.
           * Keep it as an object here. The SQLite repository
           * must serialize it into featuresJson when inserting.
           */
          features: version.features ?? {},

          publishedAt: this.toEpoch(
            version.publishedAt
          ),

          createdAt: this.toRequiredEpoch(
            version.createdAt
          ),
        }))
      );

    /* -----------------------------------------------------
       SUBSCRIPTION
    ----------------------------------------------------- */

    const subscription: BillingSubscriptionRecord | null =
      source.subscription
        ? {
            ...source.subscription,

            trialStart: this.toEpoch(
              source.subscription.trialStart
            ),

            trialEnd: this.toEpoch(
              source.subscription.trialEnd
            ),

            currentPeriodStart: this.toEpoch(
              source.subscription.currentPeriodStart
            ),

            currentPeriodEnd: this.toEpoch(
              source.subscription.currentPeriodEnd
            ),

            gracePeriodEnd: this.toEpoch(
              source.subscription.gracePeriodEnd
            ),

            activatedAt: this.toEpoch(
              source.subscription.activatedAt
            ),

            cancelledAt: this.toEpoch(
              source.subscription.cancelledAt
            ),

            expiredAt: this.toEpoch(
              source.subscription.expiredAt
            ),

            createdAt: this.toRequiredEpoch(
              source.subscription.createdAt
            ),

            updatedAt: this.toRequiredEpoch(
              source.subscription.updatedAt
            ),
          }
        : null;

    /* -----------------------------------------------------
       ENTITLEMENTS
    ----------------------------------------------------- */

    const entitlements: BillingEntitlementRecord[] =
      source.entitlements.map((item) => {
        if (
          !Object.prototype.hasOwnProperty.call(
            item,
            "value"
          )
        ) {
          throw new Error(
            `Backend entitlement is missing value: ${item.entitlementKey}`
          );
        }

        const valueJson =
          this.serializeEntitlementValue(
            item.value,
            item.entitlementKey
          );

        return {
          id: item.id,
          businessId: item.businessId,
          subscriptionId: item.subscriptionId,
          entitlementKey: item.entitlementKey,

          /*
           * Critical mapping:
           * backend value -> local SQLite valueJson
           */
          valueJson,

          source: item.source,
          status: item.status,

          validFrom: this.toRequiredEpoch(
            item.validFrom
          ),

          validUntil: this.toEpoch(
            item.validUntil
          ),

          aggregateVersion: item.aggregateVersion,
          lastEventId: item.lastEventId,

          createdAt: this.toRequiredEpoch(
            item.createdAt
          ),

          updatedAt: this.toRequiredEpoch(
            item.updatedAt
          ),
        };
      });

    /* -----------------------------------------------------
       OVERRIDES
    ----------------------------------------------------- */

    const overrides: BillingOverrideRecord[] =
      source.overrides.map((item) => ({
        id: item.id,
        businessId: item.businessId,
        subscriptionId: item.subscriptionId,
        entitlementKey: item.entitlementKey,
        valueJson: item.valueJson,

        status: item.status,
        reason: item.reason,

        startsAt: this.toRequiredEpoch(
          item.startsAt
        ),

        expiresAt: this.toEpoch(
          item.expiresAt
        ),

        createdBy: item.createdBy,

        aggregateVersion: item.aggregateVersion,
        lastEventId: item.lastEventId,

        createdAt: this.toRequiredEpoch(
          item.createdAt
        ),

        updatedAt: this.toRequiredEpoch(
          item.updatedAt
        ),
      }));

    /* -----------------------------------------------------
       INVOICES
    ----------------------------------------------------- */

    const invoices: BillingInvoiceRecord[] =
      source.invoices.map((item) => ({
        id: item.id,
        businessId: item.businessId,
        subscriptionId: item.subscriptionId,

        invoiceNumber: item.invoiceNumber,
        status: item.status,
        currency: item.currency,

        subtotalMinor: item.subtotalMinor,
        taxMinor: item.taxMinor,
        discountMinor: item.discountMinor,
        totalMinor: item.totalMinor,
        amountPaidMinor: item.amountPaidMinor,
        amountDueMinor: item.amountDueMinor,

        periodStart: this.toEpoch(
          item.periodStart
        ),

        periodEnd: this.toEpoch(
          item.periodEnd
        ),

        issuedAt: this.toEpoch(
          item.issuedAt
        ),

        dueAt: this.toEpoch(
          item.dueAt
        ),

        paidAt: this.toEpoch(
          item.paidAt
        ),

        aggregateVersion: item.aggregateVersion,
        lastEventId: item.lastEventId,

        createdAt: this.toRequiredEpoch(
          item.createdAt
        ),

        updatedAt: this.toRequiredEpoch(
          item.updatedAt
        ),
      }));

    /* -----------------------------------------------------
       PAYMENTS
    ----------------------------------------------------- */

    const payments: BillingPaymentRecord[] =
      source.payments.map((item) => ({
        id: item.id,
        businessId: item.businessId,
        subscriptionId: item.subscriptionId,

        invoiceId: item.invoiceId,

        provider: item.provider,
        providerReference: item.providerReference,
        method: item.method,

        status: item.status,
        currency: item.currency,

        amountMinor: item.amountMinor,
        refundedMinor: item.refundedMinor,

        initiatedAt: this.toEpoch(
          item.initiatedAt
        ),

        confirmedAt: this.toEpoch(
          item.confirmedAt
        ),

        failedAt: this.toEpoch(
          item.failedAt
        ),

        reversedAt: this.toEpoch(
          item.reversedAt
        ),

        refundedAt: this.toEpoch(
          item.refundedAt
        ),

        failureReason: item.failureReason,

        aggregateVersion: item.aggregateVersion,
        lastEventId: item.lastEventId,

        createdAt: this.toRequiredEpoch(
          item.createdAt
        ),

        updatedAt: this.toRequiredEpoch(
          item.updatedAt
        ),
      }));

    /* -----------------------------------------------------
       SUBSCRIPTION REQUESTS
    ----------------------------------------------------- */

    const requests: BillingSubscriptionRequestRecord[] =
      source.requests.map((item) => ({
        id: item.id,
        businessId: item.businessId,

        requestedPlanId: item.requestedPlanId,
        requestedPlanVersion: item.requestedPlanVersion,

        requestType: item.requestType,
        status: item.status,

        requestedBy: item.requestedBy,
        reviewedBy: item.reviewedBy,

        reviewedAt: this.toEpoch(
          item.reviewedAt
        ),

        rejectionReason: item.rejectionReason,

        effectiveAt: this.toEpoch(
          item.effectiveAt
        ),

        aggregateVersion: item.aggregateVersion,
        lastEventId: item.lastEventId,

        createdAt: this.toRequiredEpoch(
          item.createdAt
        ),

        updatedAt: this.toRequiredEpoch(
          item.updatedAt
        ),
      }));

    /* -----------------------------------------------------
       LEASES
    ----------------------------------------------------- */

    /*
     * The backend snapshot contains one lease or null.
     *
     * The local snapshot contract contains an array.
     * Do not manufacture a lease when the backend returns null.
     */
    const leases: BillingLeaseRecord[] =
      source.lease
        ? [this.normalizeLease(source.lease)]
        : [];

    /* -----------------------------------------------------
       FINAL SNAPSHOT
    ----------------------------------------------------- */

    return {
      mode: "snapshot",

      businessId: source.business.id,
      deviceId: source.device.id,
      branchId: source.device.branchId,

      serverTime: this.toRequiredEpoch(
        response.serverTime
      ),

      cursor: response.cursor,

      plans,
      planVersions,

      subscription,

      entitlements,
      overrides,

      invoices,
      payments,
      requests,

      leases,
    };
  }
}