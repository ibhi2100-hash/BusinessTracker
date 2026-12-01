
import { useEffect } from "react";

import type {
  BillingSyncService,
} from "../../Biztru/services/ApplicationService/API/billing/BillingSyncService";

/* =========================================================
   PROPS
========================================================= */

interface Props {
  billingSync: BillingSyncService;
  branchId: string;
  deviceId: string;
}

/* =========================================================
   BILLING SYNC LIFECYCLE
========================================================= */

export function BillingSyncLifecycle({
  billingSync,
  branchId,
  deviceId,
}: Props) {
  useEffect(() => {
    const normalizedBranchId = branchId?.trim();
    const normalizedDeviceId = deviceId?.trim();

    /**
     * Do not synchronize until the branch and device
     * identities are available.
     */
    if (!normalizedBranchId || !normalizedDeviceId) {
      return;
    }

    let disposed = false;
    let syncing = false;

    let activeController: AbortController | null = null;

    /* =====================================================
       SYNCHRONIZATION
    ===================================================== */

    const synchronize = async () => {
      if (disposed || syncing) {
        return;
      }

      /**
       * Avoid starting another request while offline.
       */
      if (!navigator.onLine) {
        console.log(
          "[BillingSyncLifecycle] Device is offline. Sync postponed."
        );

        return;
      }

      syncing = true;

      const controller = new AbortController();

      activeController = controller;

      try {
        console.log(
          "[BillingSyncLifecycle] Starting synchronization:",
          {
            branchId: normalizedBranchId,
            deviceId: normalizedDeviceId,
            signalAborted: controller.signal.aborted,
          }
        );

        const result = await billingSync.synchronize({
          branchId: normalizedBranchId,
          deviceId: normalizedDeviceId,
          signal: controller.signal,
        });

        if (!disposed && !controller.signal.aborted) {
          console.log(
            "[BillingSyncLifecycle] Synchronization completed:",
            result
          );
        }
      } catch (error) {
        const aborted =
          controller.signal.aborted ||
          (
            error instanceof DOMException &&
            error.name === "AbortError"
          );

        if (aborted) {
          console.log(
            "[BillingSyncLifecycle] Synchronization cancelled"
          );
        } else {
          console.error(
            "[BillingSyncLifecycle] Synchronization failed:",
            error
          );
        }
      } finally {
        if (activeController === controller) {
          activeController = null;
        }

        syncing = false;
      }
    };

    /* =====================================================
       INITIAL SYNCHRONIZATION
    ===================================================== */

    void synchronize();

    /* =====================================================
       ONLINE EVENT
    ===================================================== */

    const handleOnline = () => {
      console.log(
        "[BillingSyncLifecycle] Network connection restored"
      );

      void synchronize();
    };

    window.addEventListener("online", handleOnline);

    /* =====================================================
       CLEANUP
    ===================================================== */

    return () => {
      disposed = true;

      activeController?.abort();

      activeController = null;

      window.removeEventListener(
        "online",
        handleOnline
      );
    };
  }, [
    billingSync,
    branchId,
    deviceId,
  ]);

  return null;
}
