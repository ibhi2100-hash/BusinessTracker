
import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  XCircle,
  Clock,
  LoaderCircle,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";
import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

export default function BusinessPaymentCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const app = useApplication();

  const reference = params.get("reference");

  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("VERIFYING");
  const [error, setError] = useState("");

  const verifyPayment = async () => {
    if (!reference) {
      setError("Payment reference is missing.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const result = await app.billing.verifyPayment(
        reference
      );

      setStatus(result.status);

      if (
        result.status === "SUCCEEDED" &&
        result.subscriptionStatus === "ACTIVE"
      ) {
        navigate(
          "/business/billing/subscription",
          {
            replace: true,
            state: {
              subscriptionActivated: true,
            },
          }
        );
      }

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify payment."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void verifyPayment();
  }, [reference]);

  return (
    <GlassCard className="mx-auto max-w-xl space-y-5 p-8 text-center">

      {loading ? (
        <LoaderCircle
          size={36}
          className="mx-auto animate-spin text-teal-400"
        />
      ) : status === "SUCCEEDED" ? (
        <CheckCircle2
          size={40}
          className="mx-auto text-emerald-400"
        />
      ) : status === "FAILED" ? (
        <XCircle
          size={40}
          className="mx-auto text-red-400"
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
          : status === "SUCCEEDED"
          ? "Payment Successful"
          : status === "FAILED"
          ? "Payment Failed"
          : "Payment Processing"}
      </h1>

      <p className="text-sm text-gray-400">
        {loading
          ? "Confirming your transaction with BizTru."
          : error ||
            "Your payment status is being synchronized with your business subscription."}
      </p>

      {!loading && (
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
