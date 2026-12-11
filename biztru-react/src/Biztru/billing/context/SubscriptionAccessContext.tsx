import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import type {
  ReactNode,
} from "react";

import type {
  AuthorizationOperation,
  SubscriptionAccess,
  SubscriptionAuthorizationSnapshot,
  SubscriptionFeature,
  SubscriptionLimit,
} from "../contracts/SubscriptionAuthorization";

export interface SubscriptionAccessContextValue
  extends SubscriptionAccess {
  refresh(): Promise<void>;
}

interface SubscriptionAccessProviderProps {
  children: ReactNode;

  loadSnapshot: () => Promise<
    SubscriptionAuthorizationSnapshot
  >;
}

const SubscriptionAccessContext =
  createContext<SubscriptionAccessContextValue | null>(
    null
  );

function createLoadingSnapshot(): SubscriptionAuthorizationSnapshot {
  return {
    status: "LOADING",
    accessMode: "RESTRICTED",

    businessId: "",
    branchId: "",
    deviceId: "",

    subscriptionId: null,

    isVerified: false,
    isOffline: false,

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

export function SubscriptionAccessProvider({
  children,
  loadSnapshot,
}: SubscriptionAccessProviderProps) {
  const [snapshot, setSnapshot] =
    useState<SubscriptionAuthorizationSnapshot>(
      createLoadingSnapshot
    );

  const [isLoading, setIsLoading] =
    useState(true);

  const [loadError, setLoadError] =
    useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const result = await loadSnapshot();

      setSnapshot(result);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : "Unable to load subscription authorization."
      );

      /*
       * Fail closed. Do not retain stale paid access
       * after an authorization refresh failure.
       */
      setSnapshot({
        ...createLoadingSnapshot(),
        status: "UNVERIFIED",
        accessMode: "RESTRICTED",
        reason: "Authorization could not be refreshed.",
      });
    } finally {
      setIsLoading(false);
    }
  }, [loadSnapshot]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const can = useCallback(
    (feature: SubscriptionFeature): boolean => {
      if (
        isLoading ||
        !snapshot.isVerified ||
        !snapshot.canRead ||
        snapshot.accessMode === "RESTRICTED"
      ) {
        return false;
      }

      return snapshot.features[feature]?.enabled === true;
    },
    [isLoading, snapshot]
  );

  const limit = useCallback(
    (key: SubscriptionLimit): number => {
      return snapshot.limits[key]?.limit ?? 0;
    },
    [snapshot]
  );

  const usage = useCallback(
    (key: SubscriptionLimit): number => {
      return snapshot.limits[key]?.usage ?? 0;
    },
    [snapshot]
  );

  const remaining = useCallback(
    (key: SubscriptionLimit): number => {
      return snapshot.limits[key]?.remaining ?? 0;
    },
    [snapshot]
  );

  const canCreate = useCallback(
    (key: SubscriptionLimit): boolean => {
      if (
        isLoading ||
        !snapshot.isVerified ||
        !snapshot.canMutate ||
        snapshot.accessMode === "RESTRICTED"
      ) {
        return false;
      }

      const state = snapshot.limits[key];

      if (!state) {
        return false;
      }

      return state.remaining > 0;
    },
    [isLoading, snapshot]
  );

  const canPerform = useCallback(
    (
      operation: AuthorizationOperation,
      feature?: SubscriptionFeature,
      resourceLimit?: SubscriptionLimit
    ): boolean => {
      if (
        isLoading ||
        !snapshot.isVerified ||
        snapshot.accessMode === "RESTRICTED"
      ) {
        return false;
      }

      if (
        !snapshot.canRead &&
        operation !== "CREATE" &&
        operation !== "UPDATE" &&
        operation !== "DELETE"
      ) {
        return false;
      }

      if (feature && !can(feature)) {
        return false;
      }

      if (
        operation === "READ" ||
        operation === "EXPORT" ||
        operation === "SYNC"
      ) {
        return snapshot.canRead;
      }

      if (!snapshot.canMutate) {
        return false;
      }

      if (
        operation === "CREATE" &&
        resourceLimit
      ) {
        return canCreate(resourceLimit);
      }

      return true;
    },
    [
      isLoading,
      snapshot,
      can,
      canCreate,
    ]
  );

  const value = useMemo<SubscriptionAccessContextValue>(
    () => ({
      snapshot,

      status: snapshot.status,
      accessMode: snapshot.accessMode,

      isLoading,
      isVerified: snapshot.isVerified,
      isOffline: snapshot.isOffline,

      canRead: snapshot.canRead,
      canMutate: snapshot.canMutate,

      can,
      limit,
      usage,
      remaining,
      canCreate,
      canPerform,

      refresh,
    }),
    [
      snapshot,
      isLoading,
      can,
      limit,
      usage,
      remaining,
      canCreate,
      canPerform,
      refresh,
    ]
  );

  return (
    <SubscriptionAccessContext.Provider value={value}>
      {children}
    </SubscriptionAccessContext.Provider>
  );
}

export function useSubscriptionAccess() {
  const context = useContext(
    SubscriptionAccessContext
  );

  if (!context) {
    throw new Error(
      "useSubscriptionAccess must be used inside SubscriptionAccessProvider."
    );
  }

  return context;
}