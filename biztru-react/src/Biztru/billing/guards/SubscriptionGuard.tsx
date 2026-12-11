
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

  /* ====================================================== */
  /* INITIALIZATION                                         */
  /* ====================================================== */

  if (subscription.isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        Loading subscription authorization...
      </div>
    );
  }

  /* ====================================================== */
  /* MISSING SUBSCRIPTION                                   */
  /* ====================================================== */

  if (subscription.status === "NO_SUBSCRIPTION") {
    return (
      <Navigate
        to="/subscription/upgrade"
        replace
        state={{ from: location }}
      />
    );
  }

  /* ====================================================== */
  /* INVALID / UNVERIFIED                                   */
  /* ====================================================== */

  if (!subscription.isVerified) {
    return (
      <Navigate
        to="/subscription/verification"
        replace
        state={{ from: location }}
      />
    );
  }

  /* ====================================================== */
  /* REVOKED                                                */
  /* ====================================================== */

  if (subscription.status === "REVOKED") {
    return (
      <Navigate
        to="/subscription/restricted"
        replace
      />
    );
  }

  /* ====================================================== */
  /* SUSPENDED                                              */
  /* ====================================================== */

  if (subscription.status === "SUSPENDED") {
    return (
      <Navigate
        to="/subscription/suspended"
        replace
      />
    );
  }

  /* ====================================================== */
  /* EXPIRED                                                */
  /* ====================================================== */

  if (subscription.status === "EXPIRED") {
    return (
      <Navigate
        to="/subscription/renew"
        replace
        state={{ from: location }}
      />
    );
  }

  /* ====================================================== */
  /* GRACE                                                  */
  /* ====================================================== */

  if (
    subscription.status === "GRACE" &&
    !allowGrace
  ) {
    return (
      <Navigate
        to="/subscription/verification"
        replace
        state={{ from: location }}
      />
    );
  }

  /* ====================================================== */
  /* READ ACCESS                                            */
  /* ====================================================== */

  if (!subscription.canRead) {
    return (
      <Navigate
        to="/subscription/restricted"
        replace
      />
    );
  }

  /* ====================================================== */
  /* WRITE ACCESS                                           */
  /* ====================================================== */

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

  /* ====================================================== */
  /* FEATURE AUTHORIZATION                                  */
  /* ====================================================== */

  const missingFeatures = features.filter(
    feature => !subscription.can(feature)
  );

  if (missingFeatures.length > 0) {
    return (
      <Navigate
        to="/subscription/upgrade"
        replace
        state={{
          from: location,
          requiredFeatures: missingFeatures,
        }}
      />
    );
  }

  return children ?? <Outlet />;
}
