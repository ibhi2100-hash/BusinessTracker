import type {
  ReactNode,
} from "react";

import {
  useSubscriptionAccess,
} from "../context/SubscriptionAccessContext";

import type {
  SubscriptionFeature,
} from "../contracts/SubscriptionAuthorization";

interface FeatureGuardProps {
  feature: SubscriptionFeature;

  children: ReactNode;

  fallback?: ReactNode;

  access?: "READ" | "WRITE";
}

export function FeatureGuard({
  feature,
  children,
  fallback = null,
  access = "READ",
}: FeatureGuardProps) {
  const subscription = useSubscriptionAccess();

  if (subscription.isLoading) {
    return null;
  }

  if (!subscription.isVerified) {
    return <>{fallback}</>;
  }

  if (!subscription.can(feature)) {
    return <>{fallback}</>;
  }

  if (
    access === "WRITE" &&
    !subscription.canMutate
  ) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}