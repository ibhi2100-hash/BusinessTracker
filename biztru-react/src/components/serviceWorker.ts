

import { useEffect } from "react";

export function ServiceWorkerRegistration() {
    useEffect(() => {
        if (!("serviceWorker" in navigator)) {
            console.warn("[SW] Service Workers are not supported.");
            return;
        }

        if (import.meta.env.DEV) {
            void navigator.serviceWorker
                .getRegistrations()
                .then(async (registrations) => {
                    for (const registration of registrations) {
                        await registration.unregister();
                    }

                    const cacheNames = await caches.keys();

                    await Promise.all(
                        cacheNames
                            .filter((name) =>
                                name.startsWith("biztru-")
                            )
                            .map((name) => caches.delete(name))
                    );
                })
                .catch((error) => {
                    console.error("[SW] Development cleanup failed:", error);
                });

            return;
        }

        let cancelled = false;

        const register = async () => {
            try {
                const registration =
                    await navigator.serviceWorker.register("/sw.js", {
                        scope: "/",
                        updateViaCache: "none",
                    });

                if (cancelled) return;

                console.log(
                    "[SW] Registered:",
                    registration.scope
                );

                console.log(
                    "[SW] Active:",
                    registration.active?.state
                );

                console.log(
                    "[SW] Page controlled:",
                    Boolean(navigator.serviceWorker.controller)
                );

                // Do not force a network update check on every boot.
                // The browser handles normal Service Worker updates.

            } catch (error) {
                console.error(
                    "[SW] Registration failed:",
                    error
                );
            }
        };

        void register();

        return () => {
            cancelled = true;
        };
    }, []);

    return null;
}
