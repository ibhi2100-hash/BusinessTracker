
import type { BillingApi } from "./billingplanApi";

/* =========================================================
   TYPES
========================================================= */

interface InFlightSync {
  promise: Promise<unknown>;
  signal?: AbortSignal;
}

export interface BillingSynchronizationOptions {
  branchId: string;
  deviceId: string;
  signal?: AbortSignal;
}

/* =========================================================
   BILLING SYNC SERVICE
========================================================= */

export class BillingSyncService {
  private readonly billing: BillingApi;

  /**
   * Tracks synchronization operations currently running.
   *
   * The key is branchId + deviceId because synchronization
   * is scoped to the requesting branch/device.
   */
  private readonly inFlight = new Map<string, InFlightSync>();

  constructor(billing: BillingApi) {
    this.billing = billing;
  }

  /* =====================================================
     SYNCHRONIZE
  ===================================================== */

  synchronize(
    options: BillingSynchronizationOptions
  ): Promise<unknown> {
    const branchId = options.branchId?.trim();
    const deviceId = options.deviceId?.trim();

    if (!branchId) {
      return Promise.reject(
        new Error("Branch ID is required for billing synchronization")
      );
    }

    if (!deviceId) {
      return Promise.reject(
        new Error("Device ID is required for billing synchronization")
      );
    }

    if (options.signal?.aborted) {
      return Promise.reject(
        new DOMException(
          "Billing synchronization was aborted",
          "AbortError"
        )
      );
    }

    const key = `${branchId}:${deviceId}`;

    /* -----------------------------------------------------
       STEP 1: CHECK EXISTING SYNCHRONIZATION
    ----------------------------------------------------- */

    const existing = this.inFlight.get(key);

    if (existing) {
      /**
       * Reuse an existing request if it is still running.
       */
      if (!existing.signal?.aborted) {
        return existing.promise;
      }

      /**
       * The previous request was cancelled.
       * Allow a fresh request to start.
       */
      this.inFlight.delete(key);
    }

    /* -----------------------------------------------------
       STEP 2: START SYNCHRONIZATION
    ----------------------------------------------------- */

    const task = this.billing.syncBilling({
      branchId,
      deviceId,
      signal: options.signal,
    });

    const entry: InFlightSync = {
      promise: task,
      signal: options.signal,
    };

    this.inFlight.set(key, entry);

    /* -----------------------------------------------------
       STEP 3: CLEAN UP WHEN FINISHED
    ----------------------------------------------------- */

    void task.finally(() => {
      /**
       * Only remove the entry if it still belongs to
       * this request.
       *
       * This prevents an older cancelled request from
       * deleting a newer synchronization operation.
       */
      if (this.inFlight.get(key) === entry) {
        this.inFlight.delete(key);
      }
    }).catch(() => {
      /**
       * The original promise remains responsible for
       * propagating the synchronization error.
       */
    });

    return task;
  }

  /* =====================================================
     RENEW DEVICE LEASE
  ===================================================== */

  renewLease(options: {
    branchId: string;
    deviceId: string;
  }) {
    const branchId = options.branchId?.trim();
    const deviceId = options.deviceId?.trim();

    if (!branchId) {
      return Promise.reject(
        new Error("Branch ID is required for lease renewal")
      );
    }

    if (!deviceId) {
      return Promise.reject(
        new Error("Device ID is required for lease renewal")
      );
    }

    return this.billing.refreshLease({
      branchId,
      deviceId,
    });
  }

  /* =====================================================
     INSPECTION
  ===================================================== */

  isSynchronizing(options: {
    branchId: string;
    deviceId: string;
  }): boolean {
    const key = `${options.branchId}:${options.deviceId}`;

    const entry = this.inFlight.get(key);

    return Boolean(
      entry && !entry.signal?.aborted
    );
  }
}
