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
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 animate-pulse">
        <div className="h-4 w-32 rounded bg-white/10" />
        <div className="mt-3 h-3 w-48 rounded bg-white/10" />
      </div>
    );
  }

  if (!subscription.isVerified) {
    return <>{fallback}</>;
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
              allowance for this resource.
            </p>

            <p className="mt-2 text-sm font-medium">
              {subscription.usage(resource)} /{" "}
              {subscription.limit(resource)}
            </p>

            <p className="mt-1 text-xs text-white/50">
              Upgrade your plan to increase this allowance.
            </p>
          </div>
        )}
      </>
    );
  }

  return <>{children}</>;
}