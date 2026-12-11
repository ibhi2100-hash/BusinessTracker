
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { BillingApi } from "../../services/ApplicationService/API/billing/billingplanApi";

import { BillingAccessService } from "../services/BillingAccessService";
import { LeaseVerificationService } from "../services/LeaseVerificationService";

import { SubscriptionAccessProvider } from "./SubscriptionAccessContext";

import type {
  AuthorizationIdentity,
  LeaseSignatureVerifier,
  SubscriptionAuthorizationSnapshot,
  SubscriptionUsageProvider,
} from "../contracts/SubscriptionAuthorization";

/* =========================================================
   TYPES
========================================================= */

interface ControllerContextValue {
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  synchronize: () => Promise<void>;
}

interface ControllerDependencies {
  api: BillingApi;
  identity: AuthorizationIdentity;
  usageProvider: SubscriptionUsageProvider;
  signatureVerifier: LeaseSignatureVerifier;
}

interface SubscriptionAccessControllerProps
  extends ControllerDependencies {
  children: ReactNode;
}

/* =========================================================
   CONTROLLER CONTEXT
========================================================= */

const ControllerContext =
  createContext<ControllerContextValue | null>(null);

/* =========================================================
   INITIAL SNAPSHOT
========================================================= */

function initialSnapshot(
  identity: AuthorizationIdentity
): SubscriptionAuthorizationSnapshot {
  return {
    status: "LOADING",

    businessId: identity.businessId,
    branchId: identity.branchId,
    deviceId: identity.deviceId,

    subscriptionId: null,

    isVerified: false,
    isOffline: false,

    accessMode: "FREE",

    canRead: false,
    canMutate: false,

    leaseStatus: "MISSING",
    leaseExpiresAt: null,
    gracePeriodEnd: null,

    features: {} as SubscriptionAuthorizationSnapshot["features"],
    limits: {} as SubscriptionAuthorizationSnapshot["limits"],

    evaluatedAt: Date.now(),
  };
}

/* =========================================================
   NETWORK STATE
========================================================= */

function isOnline(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.onLine
  );
}

/* =========================================================
   CONTROLLER
========================================================= */

export function SubscriptionAccessController({
  api,
  identity,
  usageProvider,
  signatureVerifier,
  children,
}: SubscriptionAccessControllerProps) {
  /* =======================================================
     IDENTITY
  ======================================================= */

  const {
    businessId,
    branchId,
    deviceId,
  } = identity;

  const currentIdentity = useMemo<AuthorizationIdentity>(
    () => ({
      businessId,
      branchId,
      deviceId,
    }),
    [
      businessId,
      branchId,
      deviceId,
    ]
  );

  /* =======================================================
     STATE
  ======================================================= */

  const [snapshot, setSnapshot] =
    useState<SubscriptionAuthorizationSnapshot>(
      () => initialSnapshot(currentIdentity)
    );

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  /*
   * Trusted server time is kept in a ref.

   * Updating it must not recreate refresh(), otherwise
   * the initial authorization effect can repeatedly run.
   */
  const trustedServerTimeRef = useRef<number | null>(null);

  /*
   * Prevent overlapping billing synchronization requests.
   */
  const syncInProgressRef = useRef(false);

  /*
   * Prevent an older identity evaluation from replacing
   * the snapshot belonging to a newer identity.
   */
  const evaluationVersionRef = useRef(0);

  /* =======================================================
     ACCESS SERVICE
  ======================================================= */

  const accessService = useMemo(
    () =>
      new BillingAccessService(
        new LeaseVerificationService(signatureVerifier),
        usageProvider
      ),
    [
      signatureVerifier,
      usageProvider,
    ]
  );

  /* =======================================================
     LOCAL AUTHORIZATION EVALUATION

     SQLite is the first source of authorization state.

     1. Load subscription.
     2. Load entitlements.
     3. Load current device lease.
     4. Resolve applicable plan version.
     5. Evaluate authorization.
     6. Publish the evaluated snapshot.
  ======================================================= */

  const evaluateLocal = useCallback(
    async (
      trustedTime: number | null
    ): Promise<SubscriptionAuthorizationSnapshot> => {
      const evaluationVersion =
        evaluationVersionRef.current;

      const [
        subscription,
        entitlements,
        lease,
      ] = await Promise.all([
        api.getSubscription(),

        api.getEntitlements(),

        api.getCurrentLease(
          branchId,
          deviceId
        ),
      ]);

      let planVersion = null;

      if (subscription) {
        const versions = await api.getPlanVersions(
          subscription.planId
        );

        planVersion =
          versions.find(
            (version) =>
              version.planVersion ===
              subscription.planVersion
          ) ?? null;
      }

      const nextSnapshot =
        await accessService.evaluate({
          identity: currentIdentity,

          subscription,
          entitlements,
          planVersion,
          lease,

          isOffline: !isOnline(),

          trustedServerTime: trustedTime,
        });

      /*
       * Ignore results from an outdated evaluation.
       */
      if (
        evaluationVersion !==
        evaluationVersionRef.current
      ) {
        return nextSnapshot;
      }

      setSnapshot(nextSnapshot);

      return nextSnapshot;
    },
    [
      api,
      branchId,
      deviceId,
      currentIdentity,
      accessService,
    ]
  );

  /* =======================================================
     BILLING SYNCHRONIZATION

     Server is authoritative for subscription changes.

     Successful synchronization:
     1. Updates local billing data through BillingApi.
     2. Updates trusted server time.
     3. Re-evaluates local authorization.
  ======================================================= */

  const synchronize = useCallback(async (): Promise<void> => {
    if (!isOnline()) {
      return;
    }

    if (syncInProgressRef.current) {
      return;
    }

    syncInProgressRef.current = true;

    try {
      const result = await api.syncBilling({
        branchId,
        deviceId,
      });

      const serverTime = result.syncedAt;

      trustedServerTimeRef.current = serverTime;

      await evaluateLocal(serverTime);

      setError(null);
    } catch (cause) {
      /*
       * Preserve the current locally evaluated snapshot.

       * A temporary network failure should not automatically
       * revoke previously verified offline authorization.
       */
      setError(
        cause instanceof Error
          ? cause.message
          : "Billing synchronization failed."
      );
    } finally {
      syncInProgressRef.current = false;
    }
  }, [
    api,
    branchId,
    deviceId,
    evaluateLocal,
  ]);

  /* =======================================================
     REFRESH

     Local-first authorization.

     This is the only method that owns the main loading state.
  ======================================================= */

  const refresh = useCallback(async (): Promise<void> => {
    /*
     * Invalidate older evaluations before starting a new one.
     */
    evaluationVersionRef.current += 1;

    setLoading(true);
    setError(null);

    /*
     * Do not display authorization from a previous identity.
     */
    setSnapshot(
      initialSnapshot(currentIdentity)
    );

    try {
      /*
       * STEP 1:
       * Evaluate locally persisted authorization.
       */
      await evaluateLocal(
        trustedServerTimeRef.current
      );

      /*
       * STEP 2:
       * Synchronize when online.
       */
      if (isOnline()) {
        await synchronize();
      }
    } catch (cause) {
      setSnapshot({
        ...initialSnapshot(currentIdentity),

        status: "UNVERIFIED",
        accessMode: "RESTRICTED",

        reason: "Authorization could not be evaluated.",
      });

      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load billing authorization."
      );
    } finally {
      setLoading(false);
    }
  }, [
    currentIdentity,
    evaluateLocal,
    synchronize,
  ]);

  /* =======================================================
     INITIAL AUTHORIZATION

     Runs when the business, branch, or device identity changes.
  ======================================================= */

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /* =======================================================
     NETWORK LISTENERS
  ======================================================= */

  useEffect(() => {
    const handleOnline = () => {
      void synchronize();
    };

    const handleOffline = async () => {
      try {
        /*
         * Re-evaluate against local data using the latest
         * trusted server time.
         */
        await evaluateLocal(
          trustedServerTimeRef.current
        );

        setError(null);
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to evaluate offline authorization."
        );
      }
    };

    window.addEventListener(
      "online",
      handleOnline
    );

    window.addEventListener(
      "offline",
      handleOffline
    );

    return () => {
      window.removeEventListener(
        "online",
        handleOnline
      );

      window.removeEventListener(
        "offline",
        handleOffline
      );
    };
  }, [
    synchronize,
    evaluateLocal,
  ]);

  /* =======================================================
     CONTROLLER CONTEXT VALUE
  ======================================================= */

  const controllerValue =
    useMemo<ControllerContextValue>(
      () => ({
        loading,
        error,
        refresh,
        synchronize,
      }),
      [
        loading,
        error,
        refresh,
        synchronize,
      ]
    );

  /* =======================================================
     PROVIDERS

     Controller owns:
     - Snapshot evaluation
     - Loading state
     - Billing synchronization
     - Refresh lifecycle

     Access provider exposes:
     - Feature permissions
     - Resource limits
     - Usage
     - Creation permissions
     - Operation authorization
  ======================================================= */

  return (
    <ControllerContext.Provider
      value={controllerValue}
    >
      <SubscriptionAccessProvider
        snapshot={snapshot}
        isLoading={loading}
        refresh={refresh}
      >
        {children}
      </SubscriptionAccessProvider>
    </ControllerContext.Provider>
  );
}

/* =========================================================
   CONTROLLER HOOK
========================================================= */

export function useSubscriptionController(): ControllerContextValue {
  const context = useContext(ControllerContext);

  if (!context) {
    throw new Error(
      "useSubscriptionController must be used inside SubscriptionAccessController."
    );
  }

  return context;
}
