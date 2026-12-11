import type {
  ReactNode,
} from "react";

import {
  Navigate,
  Outlet,
  useLocation,
} from "react-router-dom";

import {
  useSubscriptionAccess,
} from "../context/SubscriptionAccessContext";

import type {
  SubscriptionFeature,
} from "../contracts/SubscriptionAuthorization";

interface SubscriptionGuardProps {
  features?: SubscriptionFeature[];

  access?: "READ" | "WRITE";

  allowGrace?: boolean;

  children?: ReactNode;
}

export function SubscriptionGuard({
  features = [],
  access = "READ",
  allowGrace = true,
  children,
}: SubscriptionGuardProps) {
  const location = useLocation();

  const subscription = useSubscriptionAccess();

  /*
   * ======================================================
   * INITIALIZATION
   * ======================================================
   */

  if (subscription.isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        Loading authorization...
      </div>
    );
  }

  /*
   * ======================================================
   * UNVERIFIED
   * ======================================================
   */

  if (!subscription.isVerified) {
    return (
      <Navigate
        to="/subscription/verification"
        replace
        state={{ from: location }}
      />
    );
  }

  /*
   * ======================================================
   * RESTRICTED
   * ======================================================
   */

  if (
    subscription.accessMode === "RESTRICTED" ||
    subscription.status === "REVOKED" ||
    subscription.status === "SUSPENDED"
  ) {
    return (
      <Navigate
        to={
          subscription.status === "SUSPENDED"
            ? "/subscription/suspended"
            : "/subscription/restricted"
        }
        replace
      />
    );
  }

  /*
   * ======================================================
   * GRACE
   * ======================================================
   */

  if (
    subscription.status === "GRACE" &&
    !allowGrace
  ) {
    return (
      <Navigate
        to="/subscription/manage"
        replace
        state={{
          from: location,
          reason: "GRACE_PERIOD",
        }}
      />
    );
  }

  /*
   * ======================================================
   * READ ACCESS
   * ======================================================
   */

  if (!subscription.canRead) {
    return (
      <Navigate
        to="/subscription/restricted"
        replace
      />
    );
  }

  /*
   * ======================================================
   * WRITE ACCESS
   * ======================================================
   */

  if (
    access === "WRITE" &&
    !subscription.canMutate
  ) {
    return (
      <Navigate
        to="/subscription/readonly"
        replace
        state={{ from: location }}
      />
    );
  }

  /*
   * ======================================================
   * FEATURE AUTHORIZATION
   * ======================================================
   */

  const missingFeatures = features.filter(
    feature => !subscription.can(feature)
  );

  if (missingFeatures.length > 0) {
    return (
      <Navigate
        to="/subscription/manage"
        replace
        state={{
          from: location,
          requiredFeatures: missingFeatures,
          reason: "FEATURE_NOT_INCLUDED",
        }}
      />
    );
  }

  return children ?? <Outlet />;
}