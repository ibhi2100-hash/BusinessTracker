
import type {
  ReactNode,
} from "react";

import {
  useSubscriptionAccess,
} from "../context/SubscriptionAccessContext";

import type {
  SubscriptionLimit,
} from "../contracts/SubscriptionAuthorization";

interface LimitGuardProps {
  resource: SubscriptionLimit;

  children: ReactNode;

  fallback?: ReactNode;
}

export function LimitGuard({
  resource,
  children,
  fallback,
}: LimitGuardProps) {

  const subscription = useSubscriptionAccess();

  if (subscription.isLoading) {
    return null;
  }

  const allowed =
    subscription.canCreate(resource);

  if (!allowed) {
    return (
      <>
        {fallback ?? (
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <h3 className="font-semibold">
              Plan limit reached
            </h3>

            <p className="mt-1 text-sm text-white/60">
              Your business has reached its current
              subscription allowance.
            </p>

            <p className="mt-2 text-sm">
              {subscription.usage(resource)} /{" "}
              {subscription.limit(resource)}
            </p>
          </div>
        )}
      </>
    );
  }

  return <>{children}</>;
}
