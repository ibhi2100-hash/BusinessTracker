
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";

import {
  CheckCircle2,
  XCircle,
  Clock,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";

import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

type PaymentStatus =
  | "VERIFYING"
  | "SUCCEEDED"
  | "PENDING"
  | "FAILED"
  | "REQUIRES_RECONCILIATION";

export default function BusinessPaymentCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const app = useApplication();

  const reference =
    params.get("reference") ??
    params.get("trxref");

  const [loading, setLoading] = useState(true);

  const [status, setStatus] =
    useState<PaymentStatus>("VERIFYING");

  const [error, setError] = useState("");

  const verificationInProgress = useRef(false);
  const mounted = useRef(true);

  const verifyPayment = useCallback(async () => {
    if (!reference) {
      setStatus("FAILED");
      setError("Payment reference is missing.");
      setLoading(false);
      return;
    }

    if (verificationInProgress.current) {
      return;
    }

    verificationInProgress.current = true;

    try {
      setLoading(true);
      setError("");

      const result = await app.billing.verifyPayment(reference);

      if (!mounted.current) return;

      setStatus(result.status ?? "PENDING");

      if (
        result.status === "SUCCEEDED" &&
        result.subscriptionStatus === "ACTIVE"
      ) {
        navigate("/business/billing/subscription", {
          replace: true,
          state: {
            subscriptionActivated: true,
          },
        });

        return;
      }

      if (result.status === "SUCCEEDED") {
        setError(
          "Payment was received successfully. Your subscription is still being activated. Please check again shortly."
        );
      } else if (result.status === "REQUIRES_RECONCILIATION") {
        setError(
          "Your payment requires additional processing. Please check again shortly or contact support."
        );
      } else if (result.status === "PENDING") {
        setError(
          "Your payment is still being confirmed. Please check again shortly."
        );
      } else if (result.status === "FAILED") {
        setError(
          result.message || "Your payment could not be completed."
        );
      }
    } catch (err) {
      if (!mounted.current) return;

      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify payment."
      );

      setStatus("PENDING");
    } finally {
      verificationInProgress.current = false;

      if (mounted.current) {
        setLoading(false);
      }
    }
  }, [app, navigate, reference]);

  useEffect(() => {
    mounted.current = true;

    void verifyPayment();

    return () => {
      mounted.current = false;
    };
  }, [verifyPayment]);

  const isSuccessful = status === "SUCCEEDED";
  const isFailed = status === "FAILED";
  const requiresReconciliation =
    status === "REQUIRES_RECONCILIATION";

  return (
    <GlassCard className="mx-auto max-w-xl space-y-5 p-8 text-center">

      {loading ? (
        <LoaderCircle
          size={36}
          className="mx-auto animate-spin text-teal-400"
        />
      ) : isSuccessful ? (
        <CheckCircle2
          size={40}
          className="mx-auto text-emerald-400"
        />
      ) : isFailed ? (
        <XCircle
          size={40}
          className="mx-auto text-red-400"
        />
      ) : requiresReconciliation ? (
        <AlertCircle
          size={40}
          className="mx-auto text-amber-400"
        />
      ) : (
        <Clock
          size={40}
          className="mx-auto text-amber-400"
        />
      )}

      <h1 className="text-2xl font-bold">
        {loading
          ? "Verifying Payment"
          : isSuccessful
          ? "Payment Received"
          : isFailed
          ? "Payment Failed"
          : requiresReconciliation
          ? "Payment Requires Attention"
          : "Payment Processing"}
      </h1>

      <p className="text-sm text-gray-400">
        {loading
          ? "Confirming your transaction with BizTru."
          : error ||
            "Your payment status is being synchronized with your business subscription."}
      </p>

      {!loading && !isFailed && (
        <GlassButton
          className="w-full"
          onClick={() => void verifyPayment()}
        >
          Check Payment Again
        </GlassButton>
      )}

      {!loading && (
        <GlassButton
          variant="secondary"
          className="w-full"
          onClick={() =>
            navigate("/business/billing/subscription")
          }
        >
          Return to Subscription
        </GlassButton>
      )}

    </GlassCard>
  );
}
