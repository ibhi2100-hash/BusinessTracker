import type {
  ReactNode,
} from "react";

import {
  useSubscriptionAccess,
} from "../context/SubscriptionAccessContext";

import type {
  AuthorizationOperation,
  SubscriptionFeature,
  SubscriptionLimit,
} from "../contracts/SubscriptionAuthorization";

interface SubscriptionActionProps {
  operation: AuthorizationOperation;

  feature?: SubscriptionFeature;

  limit?: SubscriptionLimit;

  children: ReactNode;

  fallback?: ReactNode;
}

export function SubscriptionAction({
  operation,
  feature,
  limit,
  children,
  fallback = null,
}: SubscriptionActionProps) {
  const access = useSubscriptionAccess();

  if (access.isLoading) {
    return null;
  }

  if (
    !access.canPerform(
      operation,
      feature,
      limit
    )
  ) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}