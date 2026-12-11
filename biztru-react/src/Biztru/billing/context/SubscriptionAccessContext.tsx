
import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from "react";

import type {
  SubscriptionAccess,
  SubscriptionAuthorizationSnapshot,
  SubscriptionFeature,
  SubscriptionLimit,
  AuthorizationOperation,
} from "../contracts/SubscriptionAuthorization";

interface SubscriptionAccessProviderProps {
  snapshot: SubscriptionAuthorizationSnapshot;
  children: ReactNode;
}

const SubscriptionAccessContext =
  createContext<SubscriptionAccess | null>(null);

export function SubscriptionAccessProvider({
  snapshot,
  children,
}: SubscriptionAccessProviderProps) {

  const value = useMemo<SubscriptionAccess>(() => {

    const featureEnabled = (
      key: SubscriptionFeature
    ): boolean => {
      return (
        snapshot.canRead &&
        snapshot.features[key]?.enabled === true
      );
    };

    const getLimit = (
      key: SubscriptionLimit
    ): number => {
      return snapshot.limits[key]?.limit ?? 0;
    };

    const getUsage = (
      key: SubscriptionLimit
    ): number => {
      return snapshot.limits[key]?.usage ?? 0;
    };

    const getRemaining = (
      key: SubscriptionLimit
    ): number => {
      return snapshot.limits[key]?.remaining ?? 0;
    };

    const canCreate = (
      key: SubscriptionLimit
    ): boolean => {
      const resource = snapshot.limits[key];

      return (
        snapshot.isVerified &&
        snapshot.canMutate &&
        !!resource &&
        !resource.reached
      );
    };

    const canPerform = (
      operation: AuthorizationOperation,
      feature?: SubscriptionFeature,
      limit?: SubscriptionLimit,
    ): boolean => {

      if (!snapshot.isVerified) {
        return false;
      }

      if (
        feature &&
        !featureEnabled(feature)
      ) {
        return false;
      }

      if (
        operation === "READ" ||
        operation === "EXPORT"
      ) {
        return snapshot.canRead;
      }

      if (!snapshot.canMutate) {
        return false;
      }

      if (
        operation === "CREATE" &&
        limit
      ) {
        return canCreate(limit);
      }

      return true;
    };

    return {
      snapshot,

      status: snapshot.status,

      isLoading:
        snapshot.status === "LOADING",

      isVerified: snapshot.isVerified,

      isOffline: snapshot.isOffline,

      canRead: snapshot.canRead,

      canMutate: snapshot.canMutate,

      can: featureEnabled,

      limit: getLimit,

      usage: getUsage,

      remaining: getRemaining,

      canCreate,

      canPerform,
    };

  }, [snapshot]);

  return (
    <SubscriptionAccessContext.Provider
      value={value}
    >
      {children}
    </SubscriptionAccessContext.Provider>
  );
}

export function useSubscriptionAccess(): SubscriptionAccess {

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
