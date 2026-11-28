import type { BillingApi } from "./billingplanApi";
interface InFlightSync {
    promise: Promise<unknown>;
    signal?: AbortSignal;
}

export class BillingSyncService {
    private readonly billing: BillingApi;

    private readonly inFlight =
        new Map<string, InFlightSync>();

    constructor(billing: BillingApi) {
        this.billing = billing;
    }

    synchronize(options: {
        branchId: string;
        deviceId: string;
        signal?: AbortSignal;
    }) {
        const key = `${options.branchId}:${options.deviceId}`;

        const existing = this.inFlight.get(key);

        if (existing) {
            if (!existing.signal?.aborted) {
                return existing.promise;
            }

            // The previous request was cancelled.
            // Remove it so a fresh request can start.
            this.inFlight.delete(key);
        }

        if (options.signal?.aborted) {
            return Promise.reject(
                new DOMException(
                    "Billing synchronization was aborted",
                    "AbortError"
                )
            );
        }
        const task = this.billing.syncBilling({
            branchId: options.branchId,
            deviceId: options.deviceId,
            signal: options.signal,
        });

        const entry: InFlightSync = {
            promise: task,
            signal:  options.signal
        }

        this.inFlight.set(key, entry);

        void task.finally(() => {
            if (this.inFlight.get(key) === entry) {
                this.inFlight.delete(key);
            }
        }).catch(() => {
            // The original task remains responsible for
            // propagating its synchronization error.
        });

        return task;
    }

    renewLease(options: {
        branchId: string;
        deviceId: string;
    }) {
        return this.billing.refreshLease(options);
    }
}