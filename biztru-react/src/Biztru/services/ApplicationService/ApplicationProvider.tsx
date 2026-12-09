
import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import type {
    ReactNode,
} from "react";

import {
    useNavigate,
    useLocation,
} from "react-router-dom";

import Context from "./ApplicationContext";

import type {
    Application,
} from "./Application";

import {
    BootManager,
} from "./Booting/BootManager";

import type {
    BootListener,
    BootState,
} from "./Booting/BootStage";

import {
    BootStage,
} from "./Booting/BootStage";

import {
    ClientBootstrapper,
} from "../../../offline/bootstrap/ClientBootstrapper";

import {
    BusinessBootstrapper,
} from "../../../offline/bootstrap/BusinessBootstrap";

import {
    BootSplash,
} from "./Booting/components/BootSplash";

import {
    ApplicationSessionProvider,
} from "../../../components/providers/ApplicationSessionProvider";

import {
    SyncProvider,
} from "../../../components/providers/SyncProvider";

import type {
    ApplicationSessionState,
} from "../../context/AplicationSessionContext";

import {
    BillingSyncLifecycle,
} from "../../../components/providers/BillingSyncLifecycle";

import {
    FetchBillingBackendClient,
} from "./API/billing/BillingBackendClient";

import {
    authSession,
} from "../refreshService";


interface Props {
    children: ReactNode;
}


/**
 * ================================================================
 * NAVIGATION HELPERS
 * ================================================================
 */

/**
 * Routes representing the application's entry point.
 *
 * When the browser opens one of these routes, the application
 * should restore its last known route from local persistence.
 */
function isApplicationRootRoute(
    pathname: string
): boolean {

    return (
        pathname === "/" ||
        pathname === "/index.html"
    );
}


/**
 * Normalize a route before persisting it.
 *
 * This preserves:
 * - pathname
 * - query parameters
 * - hash
 */
function normalizeRoute(
    route: string
): string {

    const value = route.trim();

    if (!value) {
        return "/";
    }

    if (!value.startsWith("/")) {
        return `/${value}`;
    }

    return value;
}


/**
 * ================================================================
 * APPLICATION PROVIDER
 * ================================================================
 */

export function ApplicationProvider({
    children,
}: Props) {

    const navigate = useNavigate();

    const location = useLocation();


    /**
     * ============================================================
     * BROWSER ENTRY ROUTE
     * ============================================================
     *
     * Capture the original browser URL before bootstrap begins.
     *
     * This must remain stable during this provider lifecycle.
     *
     * Example:
     *
     * Paystack redirects to:
     *
     * /business/billing/payment/return?reference=abc
     *
     * The application boots.
     *
     * This ref ensures the old locally persisted checkout route
     * cannot override the payment callback.
     */

    const initialLocationRef = useRef({
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
    });


    /**
     * ============================================================
     * NAVIGATION REFERENCE
     * ============================================================
     */

    const navigateRef = useRef(navigate);

    useEffect(() => {
        navigateRef.current = navigate;
    }, [navigate]);


    /**
     * ============================================================
     * APPLICATION STATE
     * ============================================================
     */

    const [
        application,
        setApplication,
    ] = useState<Application | null>(null);


    /**
     * ============================================================
     * SESSION STATE
     * ============================================================
     */

    const [
        session,
        setSession,
    ] = useState<ApplicationSessionState | null>(null);


    /**
     * ============================================================
     * APPLICATION READY STATE
     * ============================================================
     */

    const [
        ready,
        setReady,
    ] = useState(false);


    /**
     * ============================================================
     * BOOT STATE
     * ============================================================
     */

    const [
        boot,
        setBoot,
    ] = useState<BootState>({
        stage: BootStage.STARTING,
        progress: 0,
        title: "Starting BizTru...",
        completed: false,
        totalTasks: 0,
        completedTasks: 0,
    });


    /**
     * ============================================================
     * SESSION REFRESH
     * ============================================================
     */

    const refreshSession = useCallback(
        async (): Promise<ApplicationSessionState> => {

            if (!application) {
                throw new Error(
                    "Cannot refresh session before application is ready."
                );
            }

            const nextSession =
                await application.session.restore();

            setSession(nextSession);

            return nextSession;
        },
        [application]
    );


    /**
     * ============================================================
     * APPLICATION BOOTSTRAP
     * ============================================================
     *
     * Boot responsibilities:
     *
     * 1. Reconstruct client infrastructure.
     * 2. Reconstruct business infrastructure.
     * 3. Restore authentication.
     * 4. Restore durable session.
     * 5. Resolve browser-entry or persisted navigation.
     * 6. Persist the resolved route.
     * 7. Publish the application.
     *
     * The bootstrap effect intentionally runs once.
     */

    useEffect(() => {

        let mounted = true;
        let cancelled = false;

        let app: Application | undefined;

        const controller =
            new AbortController();


        /**
         * ========================================================
         * BOOT LISTENER
         * ========================================================
         */

        const listener: BootListener = {

            onStarted(totalTasks) {

                if (!mounted) return;

                setBoot(previous => ({
                    ...previous,

                    stage: BootStage.STARTING,

                    totalTasks,

                    completedTasks: 0,

                    progress: 0,

                    title: "Starting BizTru...",

                    completed: false,

                    error: undefined,
                }));
            },


            onTaskStarted(task, progress) {

                if (!mounted) return;

                setBoot(previous => ({
                    ...previous,

                    stage: progress.stage,

                    title: task.title,

                    progress: progress.percentage,

                    completedTasks:
                        Math.round(progress.completed),

                    totalTasks:
                        Math.round(progress.total),
                }));
            },


            onTaskCompleted(task, progress) {

                if (!mounted) return;

                setBoot(previous => ({
                    ...previous,

                    stage: progress.stage,

                    title: task.title,

                    progress: progress.percentage,

                    completedTasks:
                        Math.round(progress.completed),

                    totalTasks:
                        Math.round(progress.total),
                }));
            },


            onCompleted() {

                if (!mounted) return;

                setBoot(previous => ({
                    ...previous,

                    stage: BootStage.COMPLETED,

                    progress: 100,

                    completed: true,
                }));
            },


            onFailed(error) {

                if (!mounted) return;

                setBoot(previous => ({
                    ...previous,

                    stage: BootStage.FAILED,

                    error:
                        error instanceof Error
                            ? error.message
                            : String(error),
                }));
            },
        };


        /**
         * ========================================================
         * BOOT PROCESS
         * ========================================================
         */

        async function bootstrap(): Promise<void> {

            try {

                /**
                 * ------------------------------------------------
                 * 1. CREATE BOOT MANAGER
                 * ------------------------------------------------
                 */

                const backendClient =
                    new FetchBillingBackendClient(
                        import.meta.env.VITE_API_URL
                    );

                const manager =
                    new BootManager(
                        new ClientBootstrapper(),
                        new BusinessBootstrapper(),
                        backendClient
                    );


                /**
                 * ------------------------------------------------
                 * 2. EXECUTE BOOT PIPELINE
                 * ------------------------------------------------
                 */

                const result =
                    await manager.boot(
                        listener,
                        controller.signal
                    );


                /**
                 * ------------------------------------------------
                 * 3. HANDLE CANCELLATION
                 * ------------------------------------------------
                 */

                if (
                    cancelled ||
                    controller.signal.aborted
                ) {

                    if (result.application) {

                        await result.application
                            .client
                            .runtime
                            .dispose();
                    }

                    return;
                }


                /**
                 * ------------------------------------------------
                 * 4. ACQUIRE APPLICATION
                 * ------------------------------------------------
                 */

                app = result.application;

                if (!app) {
                    throw new Error(
                        "Boot manager completed without an application."
                    );
                }


                /**
                 * ------------------------------------------------
                 * 5. RESTORE AUTHENTICATION
                 * ------------------------------------------------
                 */

                const accessToken =
                    await authSession.initialize();

                if (!accessToken) {

                    console.warn(
                        "[ApplicationProvider] No authenticated session available."
                    );
                }


                /**
                 * ------------------------------------------------
                 * 6. RESTORE DURABLE SESSION
                 * ------------------------------------------------
                 */

                const restoredSession =
                    await app.session.restore();


                /**
                 * ------------------------------------------------
                 * 7. READ LAST PERSISTED ROUTE
                 * ------------------------------------------------
                 */

                const {
                    lastRoute,
                } = await app.client.repositories
                    .applicationState
                    .getLastRoute();


                /**
                 * ------------------------------------------------
                 * 8. RESOLVE NAVIGATION INTENT
                 * ------------------------------------------------
                 *
                 * Priority:
                 *
                 * 1. Explicit browser URL.
                 * 2. Last persisted application route.
                 * 3. Application default route.
                 *
                 * An explicit URL includes:
                 *
                 * /business/billing/payment/return?reference=abc
                 *
                 * The saved checkout route must never override it.
                 */

                const browserEntry =
                    initialLocationRef.current;

                const browserRoute =
                    normalizeRoute(
                        browserEntry.pathname +
                        browserEntry.search +
                        browserEntry.hash
                    );

                const isRootEntry =
                    isApplicationRootRoute(
                        browserEntry.pathname
                    );

                const normalizedLastRoute =
                    lastRoute
                        ? normalizeRoute(lastRoute)
                        : null;

                const routeToRestore =
                    !isRootEntry
                        ? browserRoute
                        : normalizedLastRoute;


                /**
                 * ------------------------------------------------
                 * 9. PERSIST RESOLVED ROUTE
                 * ------------------------------------------------
                 *
                 * The route the application resumes on becomes
                 * the new durable last known route.
                 *
                 * saveLastRoute() must be implemented in your
                 * applicationState repository.
                 */

                if (routeToRestore) {

                    await app.client.repositories
                        .applicationState
                        .setLastRoute(routeToRestore);
                }


                /**
                 * ------------------------------------------------
                 * 10. FINAL CANCELLATION CHECK
                 * ------------------------------------------------
                 */

                if (
                    cancelled ||
                    !mounted ||
                    controller.signal.aborted
                ) {

                    await app.client.runtime.dispose();

                    app = undefined;

                    return;
                }


                /**
                 * ------------------------------------------------
                 * 11. PUBLISH APPLICATION
                 * ------------------------------------------------
                 */

                setApplication(app);


                /**
                 * ------------------------------------------------
                 * 12. PUBLISH SESSION
                 * ------------------------------------------------
                 */

                setSession(restoredSession);


                /**
                 * ------------------------------------------------
                 * 13. MARK APPLICATION READY
                 * ------------------------------------------------
                 */

                setReady(true);


                /**
                 * ------------------------------------------------
                 * 14. NAVIGATE TO RESOLVED ROUTE
                 * ------------------------------------------------
                 *
                 * If browser entry is already the requested route,
                 * do not unnecessarily navigate.
                 *
                 * If the browser opened at root, restore the
                 * persisted route.
                 */

                if (
                    routeToRestore &&
                    browserRoute !== routeToRestore
                ) {

                    navigateRef.current(
                        routeToRestore,
                        {
                            replace: true,
                        }
                    );
                }


                console.info(
                    "[ApplicationProvider] Navigation restored:",
                    routeToRestore ?? "Application default route"
                );

            } catch (error) {

                /**
                 * ------------------------------------------------
                 * CANCELLATION
                 * ------------------------------------------------
                 */

                if (
                    cancelled ||
                    controller.signal.aborted
                ) {
                    return;
                }


                console.error(
                    "[ApplicationProvider] Bootstrap failed:",
                    error
                );


                /**
                 * ------------------------------------------------
                 * DISPOSE PARTIALLY CREATED APPLICATION
                 * ------------------------------------------------
                 */

                if (app) {

                    try {

                        await app.client.runtime.dispose();

                    } catch (disposeError) {

                        console.error(
                            "[ApplicationProvider] Runtime disposal failed:",
                            disposeError
                        );
                    }

                    app = undefined;
                }


                /**
                 * ------------------------------------------------
                 * PUBLISH BOOT FAILURE
                 * ------------------------------------------------
                 */

                if (!mounted) return;

                setBoot(previous => ({
                    ...previous,

                    stage: BootStage.FAILED,

                    error:
                        error instanceof Error
                            ? error.message
                            : String(error),
                }));
            }
        }


        /**
         * ========================================================
         * START BOOT
         * ========================================================
         */

        void bootstrap();


        /**
         * ========================================================
         * CLEANUP
         * ========================================================
         */

        return () => {

            mounted = false;
            cancelled = true;

            controller.abort();

            if (app) {

                void app.client.runtime.dispose();

                app = undefined;
            }
        };

    }, []);


    /**
     * ================================================================
     * BOOT SCREEN
     * ================================================================
     */

    if (!ready) {

        return (
            <BootSplash
                state={boot}
            />
        );
    }


    /**
     * ================================================================
     * DEFENSIVE READY CHECK
     * ================================================================
     */

    if (
        application === null ||
        session === null
    ) {

        return null;
    }


    /**
     * ================================================================
     * APPLICATION TREE
     * ================================================================
     */

    return (
        <Context.Provider
            value={application}
        >

            <ApplicationSessionProvider
                session={session}
                refreshSession={refreshSession}
            >

                <SyncProvider
                    syncService={
                        application.syncService
                    }
                >

                    <BillingSyncLifecycle
                        billingSync={
                            application.billingSync
                        }

                        branchId={
                            session.branch?.id!
                        }

                        deviceId={
                            session.deviceId!
                        }
                    />

                    {children}

                </SyncProvider>

            </ApplicationSessionProvider>

        </Context.Provider>
    );
}
