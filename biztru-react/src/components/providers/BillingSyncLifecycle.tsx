
import { useEffect } from "react";

import type { BillingSyncService } from "../../Biztru/services/ApplicationService/API/billing/BillingSyncService";

interface Props {
    billingSync: BillingSyncService;
    branchId: string;
    deviceId: string;
}

export function BillingSyncLifecycle({
    billingSync,
    branchId,
    deviceId,
}: Props) {

    useEffect(() => {

        if (!branchId || !deviceId) {
            return;
        }

        let disposed = false;
        let syncing = false;

        let activeController: AbortController | null = null;

        const synchronize = async () => {

            if (disposed || syncing) {
                return;
            }

            syncing = true;

            const controller = new AbortController();
            activeController = controller;

            try {

                console.log(
                    "[BillingSyncLifecycle] Starting sync:",
                    {
                        branchId,
                        deviceId,
                        signalAborted: controller.signal.aborted,
                    }
                );

                await billingSync.synchronize({
                    branchId,
                    deviceId,
                    signal: controller.signal,
                });

                if (!controller.signal.aborted) {
                    console.log(
                        "[BillingSyncLifecycle] Sync completed"
                    );
                }

            } catch (error) {

                if (
                    controller.signal.aborted ||
                    (
                        error instanceof DOMException &&
                        error.name === "AbortError"
                    )
                ) {
                    console.log(
                        "[BillingSyncLifecycle] Request cancelled"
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

        void synchronize();

        const handleOnline = () => {
            void synchronize();
        };

        window.addEventListener("online", handleOnline);

        return () => {

            disposed = true;

            activeController?.abort();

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
