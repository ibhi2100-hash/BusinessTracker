
import { useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  CreditCard,
  LoaderCircle,
  AlertCircle,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";
import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

export default function BusinessPaymentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const app = useApplication();

  const requestId = params.get("requestId");

  const started = useRef(false);

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");

  const initializePayment = async () => {
    if (!requestId || processing) return;

    try {
      setProcessing(true);
      setError("");

      const result = await app.billing.initializePayment({
        requestId,
        provider: "PAYSTACK",
        });
            if (!result.checkout?.authorizationUrl) {
        throw new Error(
          "Payment provider did not return a checkout URL."
        );
      }

      // Redirect to Paystack's hosted checkout.
      window.location.assign(
        result.checkout.authorizationUrl
      );

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to initialize payment."
      );

      started.current = false;
    } finally {
      setProcessing(false);
    }
  };

  useEffect(() => {
    if (!requestId) {
      setError("Missing subscription request ID.");
      return;
    }

    if (started.current) return;

    started.current = true;
    void initializePayment();

  }, [requestId]);

  if (!requestId) {
    return (
      <GlassCard className="mx-auto max-w-xl p-8">
        <AlertCircle className="text-red-400" size={28} />
        <h2 className="mt-4 font-semibold">
          Invalid payment request
        </h2>
        <GlassButton
          className="mt-5"
          onClick={() =>
            navigate("/business/billing/plans")
          }
        >
          Return to plans
        </GlassButton>
      </GlassCard>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6 py-10">

      <button
        onClick={() =>
          navigate("/business/billing/subscription")
        }
        className="flex items-center gap-2 text-sm text-gray-400"
      >
        <ArrowLeft size={16} />
        Back to billing
      </button>

      <GlassCard className="space-y-6 p-8 text-center">

        <div className="flex justify-center">
          <div className="rounded-2xl bg-teal-500/10 p-5">
            {error ? (
              <AlertCircle
                size={32}
                className="text-red-400"
              />
            ) : (
              <CreditCard
                size={32}
                className="text-teal-400"
              />
            )}
          </div>
        </div>

        <div>
          <h1 className="text-2xl font-bold">
            Secure Subscription Payment
          </h1>

          <p className="mt-2 text-sm text-gray-400">
            Your subscription request has been received.
            We are preparing your secure payment session.
          </p>
        </div>

        {processing && (
          <div className="flex items-center justify-center gap-3 text-teal-400">
            <LoaderCircle
              size={20}
              className="animate-spin"
            />
            Initializing payment...
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-500/10 p-4 text-left text-sm text-red-400">
            {error}
          </div>
        )}

        {error && (
          <GlassButton
            className="w-full"
            onClick={() => void initializePayment()}
          >
            Retry Payment Initialization
          </GlassButton>
        )}

        <div className="flex items-center justify-center gap-2 text-xs text-gray-500">
          <ShieldCheck size={15} />
          Secure payment processed by Paystack
        </div>

      </GlassCard>
    </div>
  );
}
