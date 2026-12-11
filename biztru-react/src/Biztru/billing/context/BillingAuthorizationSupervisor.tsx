
import {
  useEffect,
  type ReactNode,
} from "react";

import {
  useSubscriptionController,
} from "./SubscriptionAccessController";

interface Props {
  children: ReactNode;
  verificationIntervalMs?: number;
}

export function BillingAuthorizationSupervisor({
  children,
  verificationIntervalMs = 15 * 60 * 1000,
}: Props) {

  const {
    synchronize,
  } = useSubscriptionController();

  useEffect(() => {

    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        navigator.onLine
      ) {
        void synchronize();
      }
    };

    const handleOnline = () => {
      void synchronize();
    };

    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        void synchronize();
      }
    }, verificationIntervalMs);

    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    window.addEventListener(
      "online",
      handleOnline
    );

    return () => {

      window.clearInterval(interval);

      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );

      window.removeEventListener(
        "online",
        handleOnline
      );
    };

  }, [
    synchronize,
    verificationIntervalMs,
  ]);

  return <>{children}</>;
}
