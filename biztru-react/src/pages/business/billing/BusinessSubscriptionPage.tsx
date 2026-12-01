
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  CreditCard,
  Clock,
  ShieldCheck,
  RefreshCw,
  ArrowUpRight,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";
import { GlassIcon } from "../../../components/ui/GlassIcon";

import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

import type {
  BillingPlanRecord,
  BillingSubscriptionRecord,
} from "../../../Biztru/services/ApplicationService/API/billing/billingplanApi";

function formatDate(timestamp: number | null) {
  if (timestamp === null) return "Not available";

  return new Date(timestamp).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function BusinessSubscriptionPage() {
  const navigate = useNavigate();
  const app = useApplication();

  const [subscription, setSubscription] =
    useState<BillingSubscriptionRecord | null>(null);
  const [plans, setPlans] = useState<BillingPlanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const [currentSubscription, planRecords] = await Promise.all([
        app.billing.getSubscription(),
        app.billing.getPlans(),
      ]);

      setSubscription(currentSubscription);
      setPlans(planRecords);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load subscription"
      );
    } finally {
      setLoading(false);
    }
  }, [app]);

  useEffect(() => {
    void load();
  }, [load]);

  const plan = plans.find(
    (item) => item.id === subscription?.planId
  );

  if (loading) {
    return (
      <GlassCard className="flex justify-center p-12">
        <LoaderCircle className="animate-spin text-teal-400" size={28} />
      </GlassCard>
    );
  }

  if (!subscription) {
    return (
      <GlassCard className="p-10 text-center">
        <CreditCard className="mx-auto text-gray-500" size={32} />
        <h2 className="mt-4 font-semibold">No subscription found</h2>
        <p className="mt-2 text-sm text-gray-400">
          Choose a published subscription plan to get started.
        </p>

        {error && (
          <p className="mt-3 text-sm text-red-400">{error}</p>
        )}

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
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">My Subscription</h1>
          <p className="mt-2 text-sm text-gray-400">
            View your business subscription and billing period.
          </p>
        </div>

        <GlassButton
          variant="secondary"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw size={16} className="mr-2" />
          Refresh
        </GlassButton>
      </div>

      {error && (
        <div className="flex gap-3 rounded-xl bg-red-500/10 p-4 text-sm text-red-400">
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      <GlassCard className="p-6">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-xs uppercase text-gray-500">
              Current Subscription
            </p>

            <h2 className="mt-3 text-3xl font-bold">
              {plan?.name ?? "Subscription"}
            </h2>

            <p className="mt-2 text-sm text-gray-400">
              Status: {subscription.status.replaceAll("_", " ")}
            </p>
          </div>

          <GlassIcon size="lg">
            <ShieldCheck size={25} />
          </GlassIcon>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-white/5 p-4">
            <p className="text-xs text-gray-500">Billing Interval</p>
            <p className="mt-2 font-semibold">
              {subscription.billingCycle}
            </p>
          </div>

          <div className="rounded-xl bg-white/5 p-4">
            <p className="text-xs text-gray-500">Plan Version</p>
            <p className="mt-2 font-semibold">
              v{subscription.planVersion}
            </p>
          </div>

          <div className="rounded-xl bg-white/5 p-4">
            <p className="text-xs text-gray-500">Activated</p>
            <p className="mt-2 font-semibold">
              {formatDate(subscription.activatedAt)}
            </p>
          </div>

          <div className="rounded-xl bg-white/5 p-4">
            <p className="text-xs text-gray-500">Current Period Ends</p>
            <p className="mt-2 font-semibold">
              {formatDate(subscription.currentPeriodEnd)}
            </p>
          </div>

          <div className="rounded-xl bg-white/5 p-4">
            <p className="text-xs text-gray-500">Subscription Price</p>
            <p className="mt-2 font-semibold">
              {new Intl.NumberFormat("en-NG", {
                style: "currency",
                currency: subscription.currency,
              }).format(Number(subscription.priceMinor) / 100)}
            </p>
          </div>

          <div className="rounded-xl bg-white/5 p-4">
            <p className="text-xs text-gray-500">Cancellation</p>
            <p className="mt-2 font-semibold">
              {subscription.cancelAtPeriodEnd
                ? "Scheduled at period end"
                : "Not scheduled"}
            </p>
          </div>
        </div>
      </GlassCard>

      {subscription.trialEnd !== null && (
        <GlassCard className="p-5">
          <div className="flex items-center gap-3">
            <Clock className="text-teal-400" size={22} />
            <div>
              <h3 className="font-semibold">Trial Information</h3>
              <p className="mt-1 text-sm text-gray-400">
                Trial ends {formatDate(subscription.trialEnd)}
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {subscription.cancelAtPeriodEnd && (
        <div className="rounded-xl bg-amber-500/10 p-4 text-sm text-amber-400">
          This subscription is scheduled to end at the end of its current
          billing period.
        </div>
      )}

      <GlassCard className="p-6">
        <h2 className="text-lg font-semibold">Subscription Actions</h2>

        <div className="mt-5 flex flex-wrap gap-3">
          <GlassButton
            onClick={() => navigate("/business/billing/plans")}
          >
            <ArrowUpRight size={16} className="mr-2" />
            View Plans
          </GlassButton>

          <GlassButton
            variant="secondary"
            onClick={() => navigate("/business/billing/invoices")}
          >
            View Invoices
          </GlassButton>
        </div>

        <p className="mt-4 text-xs text-gray-500">
          Subscription changes are submitted as requests and processed
          according to the billing approval workflow.
        </p>
      </GlassCard>
    </div>
  );
}
