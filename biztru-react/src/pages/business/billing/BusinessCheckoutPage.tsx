
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import {
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  CreditCard,
  LoaderCircle,
  AlertCircle,
  WifiOff,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";
import { GlassIcon } from "../../../components/ui/GlassIcon";

import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

import type {
  BillingPlanRecord,
  BillingPlanVersionRecord,
  BillingSubscriptionRecord,
} from "../../../Biztru/services/ApplicationService/API/billing/billingplanApi";

function formatPrice(version: BillingPlanVersionRecord) {
  const amount = Number(version.priceMinor) / 100;

  if (amount === 0) return "Free";

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: version.currency,
  }).format(amount);
}

export default function BusinessCheckoutPage() {
  const { planId } = useParams();
  const navigate = useNavigate();
  const app = useApplication();

  const [plan, setPlan] = useState<BillingPlanRecord | null>(null);
  const [version, setVersion] =
    useState<BillingPlanVersionRecord | null>(null);
  const [subscription, setSubscription] =
    useState<BillingSubscriptionRecord | null>(null);

  const [accepted, setAccepted] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const updateOnline = () => setIsOffline(!navigator.onLine);

    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);

    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  const load = useCallback(async () => {
    if (!planId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const [plans, currentSubscription] = await Promise.all([
        app.billing.getPlans(),
        app.billing.getSubscription(),
      ]);

      const selectedPlan = plans.find((item) => item.id === planId);

      if (!selectedPlan) {
        setPlan(null);
        setVersion(null);
        return;
      }

      const versions = await app.billing.getPlanVersions(selectedPlan.id);

      const publishedVersion = versions
        .filter((item) => item.publishedAt !== null)
        .sort((a, b) => b.planVersion - a.planVersion)[0];

      setPlan(selectedPlan);
      setVersion(publishedVersion ?? null);
      setSubscription(currentSubscription);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load the selected plan"
      );
    } finally {
      setLoading(false);
    }
  }, [app, planId]);

  useEffect(() => {
    void load();
  }, [load]);

 
const submit = async () => {
  if (!plan || !version || !accepted || isOffline || processing) {
    return;
  }

  if (subscription) {
    setError(
      "Your business already has a subscription. Plan changes require an upgrade or downgrade request."
    );
    return;
  }

  try {
    setProcessing(true);
    setError("");

    const response = await app.billing.requestSubscription({
      planId: plan.id,
      planVersion: version.planVersion,
      requestType: "NEW",
    });

    const request = response.request;

    if (!request?.id) {
      throw new Error(
        "Subscription request was created without a request ID."
      );
    }

    const params = new URLSearchParams({
      requestId: request.id,
      planId: request.requestedPlanId,
      planVersion: String(request.requestedPlanVersion),
    });

    navigate(
      `/business/billing/payment?${params.toString()}`
    );

  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : "Unable to submit subscription request"
    );
  } finally {
    setProcessing(false);
  }
};


  if (loading) {
    return (
      <GlassCard className="flex justify-center p-12">
        <LoaderCircle
          className="animate-spin text-teal-400"
          size={28}
        />
      </GlassCard>
    );
  }

  if (!plan || !version) {
    return (
      <GlassCard className="p-8">
        <AlertCircle className="text-amber-400" size={28} />
        <h2 className="mt-3 font-semibold">Plan unavailable</h2>
        <p className="mt-2 text-sm text-gray-400">
          This plan has no currently published version or is no longer
          available in the local catalogue.
        </p>
        <GlassButton
          className="mt-5"
          onClick={() => navigate("/business/billing/plans")}
        >
          Browse Plans
        </GlassButton>
      </GlassCard>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <button
        onClick={() => navigate("/business/billing/plans")}
        className="flex items-center gap-2 text-sm text-gray-400"
      >
        <ArrowLeft size={16} />
        Back to pricing
      </button>

      <div>
        <h1 className="text-3xl font-bold">Review Subscription</h1>
        <p className="mt-2 text-sm text-gray-400">
          Review the published plan version before submitting your
          subscription request.
        </p>
      </div>

      {isOffline && (
        <div className="flex gap-3 rounded-xl bg-amber-500/10 p-4 text-sm text-amber-400">
          <WifiOff size={18} />
          You are offline. You can review the locally stored plan, but
          submitting a subscription request requires a connection.
        </div>
      )}

      {error && (
        <div className="flex gap-3 rounded-xl bg-red-500/10 p-4 text-sm text-red-400">
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      <GlassCard className="space-y-5 p-6">
        <div className="flex justify-between gap-4">
          <div>
            <p className="text-xs uppercase text-gray-500">
              Selected subscription
            </p>
            <h2 className="mt-2 text-2xl font-bold">{plan.name}</h2>
            <p className="mt-2 text-sm text-gray-400">
              {plan.description}
            </p>
            <p className="mt-2 text-xs text-gray-500">
              Published version {version.planVersion}
            </p>
          </div>

          <GlassIcon size="lg">
            <ShieldCheck size={24} />
          </GlassIcon>
        </div>

        <div className="border-t border-white/10 pt-5">
          <div className="flex justify-between gap-4">
            <span className="text-gray-400">Subscription</span>
            <span className="font-semibold">{plan.name}</span>
          </div>

          <div className="mt-4 flex justify-between gap-4">
            <span className="text-gray-400">Billing interval</span>
            <span>{version.billingCycle}</span>
          </div>

          <div className="mt-4 flex justify-between gap-4">
            <span className="text-gray-400">Interval count</span>
            <span>{version.intervalCount}</span>
          </div>

          <div className="mt-4 flex justify-between gap-4">
            <span className="text-gray-400">Trial period</span>
            <span>{version.trialDays} days</span>
          </div>

          <div className="mt-6 flex justify-between gap-4 border-t border-white/10 pt-5">
            <span className="font-semibold">Subscription price</span>
            <span className="text-2xl font-bold text-teal-400">
              {formatPrice(version)}
            </span>
          </div>
        </div>
      </GlassCard>

      <GlassCard className="space-y-5 p-6">
        <div className="flex items-center gap-3">
          <CreditCard className="text-teal-400" size={22} />
          <h2 className="font-semibold">Subscription Agreement</h2>
        </div>

        <p className="text-sm leading-relaxed text-gray-400">
          By continuing, your business requests the selected plan and
          published version under the displayed price, currency and
          billing interval. This submits a subscription request for
          platform processing. It does not immediately activate the
          subscription or confirm payment.
        </p>

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
            className="mt-1 accent-teal-500"
          />
          <span>
            I have reviewed and accept the subscription terms and pricing.
          </span>
        </label>
      </GlassCard>

      <GlassButton
        className="w-full"
        disabled={!accepted || processing || isOffline}
        onClick={submit}
      >
        {processing ? (
          <LoaderCircle className="mr-2 animate-spin" size={17} />
        ) : (
          <CheckCircle2 className="mr-2" size={17} />
        )}
        Submit Subscription Request
      </GlassButton>
    </div>
  );
}
