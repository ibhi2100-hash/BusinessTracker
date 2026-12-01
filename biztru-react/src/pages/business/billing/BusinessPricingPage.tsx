
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  Check,
  Users,
  Building2,
  Package,
  WifiOff,
  RefreshCw,
  ArrowRight,
  Crown,
  LoaderCircle,
  AlertCircle,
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

type PlanWithVersion = {
  plan: BillingPlanRecord;
  version: BillingPlanVersionRecord;
};

function formatPrice(version: BillingPlanVersionRecord) {
  const amount = Number(version.priceMinor) / 100;

  if (amount === 0) return "Free";

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: version.currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatCycle(version: BillingPlanVersionRecord) {
  const cycle = version.billingCycle.toLowerCase();

  return version.intervalCount > 1
    ? `every ${version.intervalCount} ${cycle}`
    : `per ${cycle.replace(/ly$/, "")}`;
}

function PlanLimit({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
}) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <Icon size={18} className="shrink-0 text-teal-400" />
      <span>
        {value <= 0 ? "Unlimited" : value.toLocaleString()} {label}
      </span>
    </div>
  );
}

export default function BusinessPricingPage() {
  const navigate = useNavigate();
  const app = useApplication();

  const [plans, setPlans] = useState<PlanWithVersion[]>([]);
  const [subscription, setSubscription] =
    useState<BillingSubscriptionRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);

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
    try {
      setLoading(true);
      setError("");

      const [planRecords, currentSubscription] = await Promise.all([
        app.billing.getPlans(),
        app.billing.getSubscription(),
      ]);

      const planResults = await Promise.all(
        planRecords.map(async (plan) => {
          const versions = await app.billing.getPlanVersions(plan.id);

          const publishedVersions = versions
            .filter((version) => version.publishedAt !== null)
            .sort((a, b) => b.planVersion - a.planVersion);

          const latestVersion = publishedVersions[0];

          if (!latestVersion) return null;

          return {
            plan,
            version: latestVersion,
          };
        })
      );

      setPlans(
        planResults.filter(
          (item): item is PlanWithVersion => item !== null
        )
      );

      setSubscription(currentSubscription);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load billing catalogue"
      );
    } finally {
      setLoading(false);
    }
  }, [app]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubscribe = (planId: string) => {
    if (isOffline || loading) return;

    setSelectedPlan(planId);
    navigate(`/business/billing/checkout/${planId}`);
  };

  const currentPlanId = subscription?.planId;

  return (
    <div className="space-y-8 pb-10">
      <div>
        <div className="text-sm text-gray-400">
          Business Administration / Billing
        </div>

        <h1 className="mt-3 text-3xl font-bold">
          Plans & Pricing
        </h1>

        <p className="mt-2 text-sm text-gray-400">
          Choose the subscription that fits your business.
        </p>
      </div>

      {isOffline && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-4">
          <div className="flex items-center gap-3">
            <WifiOff className="text-amber-400" size={20} />
            <div>
              <p className="text-sm font-medium">Offline catalogue</p>
              <p className="text-xs text-gray-400">
                Displaying locally stored plans. Subscription requests
                require an internet connection.
              </p>
            </div>
          </div>

          <button
            onClick={() => void load()}
            disabled={loading}
            className="flex items-center gap-2 text-sm text-amber-400 disabled:opacity-50"
          >
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 rounded-xl bg-red-500/10 p-4 text-sm text-red-400">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {subscription && (
        <GlassCard className="p-5">
          <div className="flex flex-wrap justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-teal-400">
                <Crown size={18} />
                <span className="text-xs uppercase tracking-wider">
                  Your Current Plan
                </span>
              </div>

              <h2 className="mt-3 text-2xl font-bold">
                {plans.find((item) => item.plan.id === subscription.planId)
                  ?.plan.name ?? "Current subscription"}
              </h2>

              <p className="mt-2 text-sm text-gray-400">
                Subscription status: {subscription.status}
              </p>
            </div>

            <GlassButton
              variant="secondary"
              onClick={() =>
                navigate("/business/billing/subscription")
              }
            >
              Manage Subscription
            </GlassButton>
          </div>
        </GlassCard>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <LoaderCircle className="animate-spin text-teal-400" size={30} />
        </div>
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {plans.map(({ plan, version }) => {
              const isCurrent =
                plan.id === currentPlanId &&
                version.planVersion === subscription?.planVersion;

              const features = Object.entries(version.features ?? {})
                .filter(([, value]) => value === true);

              return (
                <GlassCard
                  key={`${plan.id}-${version.planVersion}`}
                  variant={plan.isFeatured ? "accent" : "default"}
                  className="flex flex-col p-6"
                >
                  <div className="flex justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold">{plan.name}</h2>
                      <p className="mt-2 text-sm text-gray-400">
                        {plan.description || "Business subscription plan"}
                      </p>
                    </div>

                    {plan.isFeatured && (
                      <GlassIcon size="md" variant="primary">
                        <Crown size={20} />
                      </GlassIcon>
                    )}
                  </div>

                  <div className="mt-7">
                    <span className="text-4xl font-bold">
                      {formatPrice(version)}
                    </span>

                    {Number(version.priceMinor) > 0 && (
                      <span className="ml-2 text-sm text-gray-400">
                        / {formatCycle(version)}
                      </span>
                    )}
                  </div>

                  <div className="mt-8 space-y-4">
                    <PlanLimit
                      icon={Users}
                      label="Staff"
                      value={version.maxStaff}
                    />

                    <PlanLimit
                      icon={Building2}
                      label="Branches"
                      value={version.maxBranch}
                    />

                    <PlanLimit
                      icon={Package}
                      label="Products"
                      value={version.maxProduct}
                    />

                    {features.map(([feature]) => (
                      <div
                        key={feature}
                        className="flex gap-3 text-sm"
                      >
                        <Check
                          size={18}
                          className="shrink-0 text-emerald-400"
                        />
                        <span>{feature}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-auto pt-8">
                    {isCurrent ? (
                      <GlassButton
                        variant="secondary"
                        className="w-full"
                        disabled
                      >
                        Current Plan
                      </GlassButton>
                    ) : (
                      <GlassButton
                        className="w-full"
                        disabled={
                          isOffline || selectedPlan === plan.id
                        }
                        onClick={() => handleSubscribe(plan.id)}
                      >
                        {selectedPlan === plan.id
                          ? "Opening..."
                          : Number(version.priceMinor) === 0
                            ? "Choose Free Plan"
                            : "Choose Plan"}
                        <ArrowRight size={16} className="ml-2" />
                      </GlassButton>
                    )}
                  </div>
                </GlassCard>
              );
            })}
          </div>

          {plans.length === 0 && (
            <GlassCard className="p-12 text-center">
              <Package
                className="mx-auto text-gray-500"
                size={32}
              />
              <h3 className="mt-4 font-semibold">
                No published pricing plans
              </h3>
              <p className="mt-2 text-sm text-gray-400">
                Published plans will appear here after billing
                synchronization.
              </p>
            </GlassCard>
          )}
        </>
      )}
    </div>
  );
}
