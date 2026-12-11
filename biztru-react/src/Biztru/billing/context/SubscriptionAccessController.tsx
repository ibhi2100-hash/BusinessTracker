
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { BillingApi } from "../../services/ApplicationService/API/billing/billingplanApi";

import {
  BillingAccessService,
} from "../services/BillingAccessService";

import {
  LeaseVerificationService,
} from "../services/LeaseVerificationService";

import {
  SubscriptionAccessProvider,
} from "./SubscriptionAccessContext";

import type {
  AuthorizationIdentity,
  LeaseSignatureVerifier,
  SubscriptionAuthorizationSnapshot,
  SubscriptionUsageProvider,
} from "../contracts/SubscriptionAuthorization";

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

const ControllerContext =
  createContext<ControllerContextValue | null>(null);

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
    canRead: false,
    canMutate: false,
    leaseStatus: "MISSING",
    leaseExpiresAt: null,
    gracePeriodEnd: null,
    features: {},
    limits: {},
    evaluatedAt: Date.now(),
  };
}

function online(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.onLine
  );
}

export function SubscriptionAccessController({
  api,
  identity,
  usageProvider,
  signatureVerifier,
  children,
}: ControllerDependencies & {
  children: ReactNode;
}) {

  const [snapshot, setSnapshot] = useState(
    () => initialSnapshot(identity)
  );

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [trustedServerTime, setTrustedServerTime] =
    useState<number | null>(null);

  const accessService = useMemo(
    () => new BillingAccessService(
      new LeaseVerificationService(signatureVerifier),
      usageProvider
    ),
    [signatureVerifier, usageProvider]
  );

  const evaluateLocal = useCallback(async (
    trustedTime: number | null
  ) => {

    const [
      subscription,
      entitlements,
      lease,
    ] = await Promise.all([
      api.getSubscription(),

      api.getEntitlements(),

      api.getCurrentLease(
        identity.branchId,
        identity.deviceId
      ),
    ]);

    let planVersion = null;

    if (subscription) {
      const versions = await api.getPlanVersions(
        subscription.planId
      );

      planVersion = versions.find(
        version =>
          version.planVersion ===
          subscription.planVersion
      ) ?? null;
    }

    const next = await accessService.evaluate({
      identity,
      subscription,
      entitlements,
      planVersion,
      lease,
      isOffline: !online(),
      trustedServerTime: trustedTime,
    });

    setSnapshot(next);

  }, [
    api,
    identity.businessId,
    identity.branchId,
    identity.deviceId,
    accessService,
  ]);

  const synchronize = useCallback(async () => {

    if (!online()) {
      return;
    }

    try {
      const result = await api.syncBilling({
        branchId: identity.branchId,
        deviceId: identity.deviceId,
      });

      setTrustedServerTime(result.syncedAt);

      await evaluateLocal(result.syncedAt);

      setError(null);

    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Billing synchronization failed."
      );
    }

  }, [
    api,
    identity.branchId,
    identity.deviceId,
    evaluateLocal,
  ]);

  const refresh = useCallback(async () => {

    setLoading(true);

    try {
      // Hydrate SQLite before waiting for the network.
      await evaluateLocal(trustedServerTime);

      // Synchronize after local authorization is evaluated.
      if (online()) {
        await synchronize();
      }

    } catch (cause) {

      setSnapshot(initialSnapshot(identity));

      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load billing authorization."
      );

    } finally {
      setLoading(false);
    }

  }, [
    evaluateLocal,
    synchronize,
    trustedServerTime,
    identity,
  ]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {

    const handleOnline = () => {
      void synchronize();
    };

    const handleOffline = () => {
      void evaluateLocal(trustedServerTime);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };

  }, [
    synchronize,
    evaluateLocal,
    trustedServerTime,
  ]);

  const controllerValue = useMemo(
    () => ({
      loading,
      error,
      refresh,
      synchronize,
    }),
    [loading, error, refresh, synchronize]
  );

  return (
    <ControllerContext.Provider value={controllerValue}>
      <SubscriptionAccessProvider snapshot={snapshot}>
        {children}
      </SubscriptionAccessProvider>
    </ControllerContext.Provider>
  );
}

export function useSubscriptionController() {
  const context = useContext(ControllerContext);

  if (!context) {
    throw new Error(
      "useSubscriptionController must be used inside SubscriptionAccessController."
    );
  }

  return context;
}
