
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

/* =========================================================
   DEVICE TYPES
========================================================= */

/**
 * The backend device ID is sufficient to verify an
 * already registered device.
 *
 * fingerprint and name are only needed when registering
 * a device that does not already exist.
 */
export interface BillingDeviceIdentity {
  deviceId: string;

  fingerprint?: string;
  name?: string;

  /**
   * Optional durable persistence callback.
   * Used if registration returns a different canonical ID.
   */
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
  subscriptionId: string;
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
  branchId: string;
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

/**
 * The backend returns one consistent billing snapshot.
 *
 * applySnapshot must apply the entire snapshot in one
 * local SQLite transaction.
 */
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

/**
 * Implement this using the existing authenticated HTTP client.
 *
 * Every request must attach the current business user's
 * authorization token.
 */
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


type BackendDate = string | number | null;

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

interface BackendBillingSnapshotPayload {
  schemaVersion: number;

  business: {
    id: string;
  };

  plans: BackendPlan[];

  subscription: (
    Omit<
      BillingSubscriptionRecord,
      | "trialStart" | "trialEnd"
      | "currentPeriodStart" | "currentPeriodEnd"
      | "gracePeriodEnd" | "activatedAt"
      | "cancelledAt" | "expiredAt"
      | "createdAt" | "updatedAt"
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
    }
  ) | null;

  entitlements: Array<
    Omit<
      BillingEntitlementRecord,
      "validFrom" | "validUntil" | "createdAt" | "updatedAt"
    > & {
      validFrom: string | number;
      validUntil: BackendDate;
      createdAt: string | number;
      updatedAt: string | number;
    }
  >;

  overrides: Array<
    Omit<
      BillingOverrideRecord,
      "startsAt" | "expiresAt" | "createdAt" | "updatedAt"
    > & {
      startsAt: string | number;
      expiresAt: BackendDate;
      createdAt: string | number;
      updatedAt: string | number;
    }
  >;

  invoices: Array<
    Omit<
      BillingInvoiceRecord,
      | "periodStart" | "periodEnd" | "issuedAt"
      | "dueAt" | "paidAt" | "createdAt" | "updatedAt"
    > & {
      periodStart: BackendDate;
      periodEnd: BackendDate;
      issuedAt: BackendDate;
      dueAt: BackendDate;
      paidAt: BackendDate;
      createdAt: string | number;
      updatedAt: string | number;
    }
  >;

  payments: Array<
    Omit<
      BillingPaymentRecord,
      | "initiatedAt" | "confirmedAt" | "failedAt"
      | "reversedAt" | "refundedAt" | "createdAt" | "updatedAt"
    > & {
      initiatedAt: BackendDate;
      confirmedAt: BackendDate;
      failedAt: BackendDate;
      reversedAt: BackendDate;
      refundedAt: BackendDate;
      createdAt: string | number;
      updatedAt: string | number;
    }
  >;

  requests: Array<
    Omit<
      BillingSubscriptionRequestRecord,
      "reviewedAt" | "effectiveAt" | "createdAt" | "updatedAt"
    > & {
      reviewedAt: BackendDate;
      effectiveAt: BackendDate;
      createdAt: string | number;
      updatedAt: string | number;
    }
  >;

  device: BillingRegisteredDevice;

  lease: (
    Omit<
      BillingLeaseRecord,
      | "issuedAt" | "expiresAt" | "gracePeriodEnd"
      | "revokedAt" | "createdAt" | "updatedAt"
    > & {
      issuedAt: string | number;
      expiresAt: string | number;
      gracePeriodEnd: BackendDate;
      revokedAt: BackendDate;
      createdAt: string | number;
      updatedAt: string | number;
    }
  ) ;
}

interface BackendBillingSyncResponse {
  mode: "SNAPSHOT";
  cursor: string | null;
  serverTime: string | number;
  snapshot: BackendBillingSnapshotPayload;
}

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

  /**
   * Whether the provider has confirmed successful payment.
   */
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

  /**
   * These fields should be returned when the backend
   * confirmation coordinator has completed its work.
   */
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

  private assertNotAborted(
    signal?: AbortSignal
  ): void {
    if (signal?.aborted) {
      throw new DOMException(
        "Billing operation aborted",
        "AbortError"
      );
    }
  }

  /* =====================================================
     1. DEVICE REGISTRATION / VERIFICATION
  ===================================================== */

  /**
   * Device registration policy:
   *
   * A. If fingerprint and name are provided:
   *    POST /business/billing/devices/register
   *
   * B. If only deviceId is provided:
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
    identity.fingerprint = "the fingerprints now is coming  recently";
    identity.name = "currently working on pc";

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
     * For verification-only requests, the requested ID must
     * identify the same backend device.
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

    /*
     * Persist canonical identity when registration details
     * were supplied, or when the backend returned a different ID.
     */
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

  /**
   * Synchronization sequence:
   *
   * 1. Verify or register device.
   * 2. Obtain canonical backend device ID.
   * 3. Request billing snapshot.
   * 4. Validate snapshot identity.
   * 5. Apply snapshot in one SQLite transaction.
   *
   * deviceId is the only required device argument.
   */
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

  if (
    options.branchId &&
    response.snapshot.device.branchId !== options.branchId
  ) {
    throw new Error(
      "Billing synchronization rejected: branch identity mismatch"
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
    !Array.isArray(snapshot.requests)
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
    leaseCount: snapshot.leases?.length ?? 0,
  };

  }

  /* =====================================================
     3. REFRESH DEVICE LEASE
  ===================================================== */

  /**
   * Synchronizes the device first, then requests a lease.
   *
   * This uses the device router's issueLease endpoint.
   */
  async refreshLease(
    request: RefreshBillingLeaseRequest
  ): Promise<BillingLeaseRecord> {
    const app = await this.getApp();

    if (!app.businessId) {
      throw new Error("Business ID is missing");
    }

    if (!request.branchId?.trim()) {
      throw new Error("Branch ID is required");
    }

    if (!request.deviceId?.trim()) {
      throw new Error("Device ID is required");
    }

    /*
     * Verify device and synchronize the latest billing state.
     */
    const sync = await this.syncBilling({
      branchId: request.branchId,
      deviceId: request.deviceId,
    });

    /*
     * Actual route from BillingDeviceController:
     *
     * POST /business/billing/devices/:deviceId/lease
     *
     * The controller spreads the service result into the
     * response. The response must contain a lease property
     * or the service result itself must be adapted here.
     */
    const response = await this.backend.post<
      {
        success?: boolean;
        message?: string;
        lease?: BillingLeaseRecord;
      } & Partial<BillingLeaseRecord>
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

    /*
     * Supports either:
     * { success: true, lease: {...} }
     * or a controller response that spreads lease fields.
     */
    const lease =
      response.lease ??
      (
        response.id &&
        response.businessId &&
        response.deviceId
          ? response as BillingLeaseRecord
          : null
      );

    if (!lease) {
      throw new Error(
        "Backend did not return a valid device lease"
      );
    }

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

  /**
   * Requests a subscription transition.
   *
   * This does not directly activate or change a subscription.
   * The platform reviews and approves the request.
   */
  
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
     * Filters are retained in the public API for compatibility.
     * Apply them in the local gateway when repository-level
     * filtering is implemented.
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
     * The existing gateway signature only accepts businessId
     * and now. It cannot filter by branchId/deviceId.
     *
     * Keep this method compatible with the current gateway.
     * Add branchId/deviceId to the gateway if scoped lookup
     * is required.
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

  async subscribe(planId: string): Promise<any>{

  }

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


  private toEpoch(value: string | number | null): number | null {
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
      throw new Error("Required billing timestamp is missing");
    }

    return timestamp;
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

    const plans: BillingPlanRecord[] = source.plans.map(
      ({ versions: _versions, ...plan }) => ({
        ...plan,
        createdAt: this.toRequiredEpoch(plan.createdAt),
        updatedAt: this.toRequiredEpoch(plan.updatedAt),
      })
    );

    const planVersions: BillingPlanVersionRecord[] =
      source.plans.flatMap((plan) =>
        plan.versions.map((version) => ({
          ...version,
          publishedAt: this.toEpoch(version.publishedAt),
          createdAt: this.toRequiredEpoch(version.createdAt),
        }))
      );

    const subscription: BillingSubscriptionRecord | null =
      source.subscription
        ? {
            ...source.subscription,
            trialStart: this.toEpoch(source.subscription.trialStart),
            trialEnd: this.toEpoch(source.subscription.trialEnd),
            currentPeriodStart: this.toEpoch(
              source.subscription.currentPeriodStart
            ),
            currentPeriodEnd: this.toEpoch(
              source.subscription.currentPeriodEnd
            ),
            gracePeriodEnd: this.toEpoch(
              source.subscription.gracePeriodEnd
            ),
            activatedAt: this.toEpoch(source.subscription.activatedAt),
            cancelledAt: this.toEpoch(source.subscription.cancelledAt),
            expiredAt: this.toEpoch(source.subscription.expiredAt),
            createdAt: this.toRequiredEpoch(source.subscription.createdAt),
            updatedAt: this.toRequiredEpoch(source.subscription.updatedAt),
          }
        : null;

    const entitlements: BillingEntitlementRecord[] =
      source.entitlements.map((item) => ({
        ...item,
        validFrom: this.toRequiredEpoch(item.validFrom),
        validUntil: this.toEpoch(item.validUntil),
        createdAt: this.toRequiredEpoch(item.createdAt),
        updatedAt: this.toRequiredEpoch(item.updatedAt),
      }));

    const overrides: BillingOverrideRecord[] =
      source.overrides.map((item) => ({
        ...item,
        startsAt: this.toRequiredEpoch(item.startsAt),
        expiresAt: this.toEpoch(item.expiresAt),
        createdAt: this.toRequiredEpoch(item.createdAt),
        updatedAt: this.toRequiredEpoch(item.updatedAt),
      }));

    const invoices: BillingInvoiceRecord[] =
      source.invoices.map((item) => ({
        ...item,
        periodStart: this.toEpoch(item.periodStart),
        periodEnd: this.toEpoch(item.periodEnd),
        issuedAt: this.toEpoch(item.issuedAt),
        dueAt: this.toEpoch(item.dueAt),
        paidAt: this.toEpoch(item.paidAt),
        createdAt: this.toRequiredEpoch(item.createdAt),
        updatedAt: this.toRequiredEpoch(item.updatedAt),
      }));

    const payments: BillingPaymentRecord[] =
      source.payments.map((item) => ({
        ...item,
        initiatedAt: this.toEpoch(item.initiatedAt),
        confirmedAt: this.toEpoch(item.confirmedAt),
        failedAt: this.toEpoch(item.failedAt),
        reversedAt: this.toEpoch(item.reversedAt),
        refundedAt: this.toEpoch(item.refundedAt),
        createdAt: this.toRequiredEpoch(item.createdAt),
        updatedAt: this.toRequiredEpoch(item.updatedAt),
      }));

    const requests: BillingSubscriptionRequestRecord[] =
      source.requests.map((item) => ({
        ...item,
        reviewedAt: this.toEpoch(item.reviewedAt),
        effectiveAt: this.toEpoch(item.effectiveAt),
        createdAt: this.toRequiredEpoch(item.createdAt),
        updatedAt: this.toRequiredEpoch(item.updatedAt),
      }));

    const leases: BillingLeaseRecord[] | null =
      source.lease
        ? [{
            ...source.lease,
            issuedAt: this.toRequiredEpoch(source.lease.issuedAt),
            expiresAt: this.toRequiredEpoch(source.lease.expiresAt),
            gracePeriodEnd: this.toEpoch(
              source.lease.gracePeriodEnd
            ),
            revokedAt: this.toEpoch(source.lease.revokedAt),
            createdAt: this.toRequiredEpoch(source.lease.createdAt),
            updatedAt: this.toRequiredEpoch(source.lease.updatedAt),
          }]
        : [];

    return {
      mode: "snapshot",
      businessId: source.business.id,
      deviceId: source.device.id,
      branchId: source.device.branchId,
      serverTime: this.toRequiredEpoch(response.serverTime),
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
