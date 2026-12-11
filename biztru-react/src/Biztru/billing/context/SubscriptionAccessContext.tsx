
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
} from "react";

import type { ReactNode } from "react";

import type {
  AuthorizationOperation,
  SubscriptionAccess,
  SubscriptionAuthorizationSnapshot,
  SubscriptionFeature,
  SubscriptionLimit,
} from "../contracts/SubscriptionAuthorization";

/* =========================================================
   TYPES
========================================================= */

export interface SubscriptionAccessContextValue
  extends SubscriptionAccess {
  refresh(): Promise<void>;
}

interface SubscriptionAccessProviderProps {
  children: ReactNode;

  /**
   * Authorization snapshot evaluated by
   * SubscriptionAccessController.
   */
  snapshot: SubscriptionAuthorizationSnapshot;

  /**
   * Loading state owned by the controller.
   */
  isLoading: boolean;

  /**
   * Refresh operation owned by the controller.
   */
  refresh: () => Promise<void>;
}

/* =========================================================
   CONTEXT
========================================================= */

const SubscriptionAccessContext =
  createContext<SubscriptionAccessContextValue | null>(
    null
  );

/* =========================================================
   PROVIDER
========================================================= */

export function SubscriptionAccessProvider({
  children,
  snapshot,
  isLoading,
  refresh,
}: SubscriptionAccessProviderProps) {
  /* =======================================================
     FEATURE ACCESS
  ======================================================= */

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

      return (
        snapshot.features[feature]?.enabled === true
      );
    },
    [
      isLoading,
      snapshot,
    ]
  );

  /* =======================================================
     RESOURCE LIMITS
  ======================================================= */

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

  /* =======================================================
     RESOURCE CREATION
  ======================================================= */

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

      return (
        state.reached === false &&
        state.remaining > 0
      );
    },
    [
      isLoading,
      snapshot,
    ]
  );

  /* =======================================================
     OPERATION AUTHORIZATION
  ======================================================= */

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

      // Feature entitlement must be checked when supplied.
      if (feature && !can(feature)) {
        return false;
      }

      // Read-oriented operations require read permission.
      if (
        operation === "READ" ||
        operation === "EXPORT" ||
        operation === "SYNC"
      ) {
        return snapshot.canRead;
      }

      // All mutation operations require mutation permission.
      if (!snapshot.canMutate) {
        return false;
      }

      // CREATE can additionally be restricted by resource limits.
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

  /* =======================================================
     CONTEXT VALUE
  ======================================================= */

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

/* =========================================================
   HOOK
========================================================= */

export function useSubscriptionAccess(): SubscriptionAccessContextValue {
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
