
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  Building2,
  Users,
  Package,
  Check,
  Crown,
  LoaderCircle,
} from "lucide-react";

import { GlassCard } from "../ui/GlassCard";
import { GlassButton } from "../ui/GlassButton";
import { GlassIcon } from "../ui/GlassIcon";

import { useApplication } from "../../Biztru/services/ApplicationService/ApplicationContext";

import type {
  BillingPlanRecord,
  BillingPlanVersionRecord,
} from "../../Biztru/services/ApplicationService/API/billing/billingplanApi";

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
  }).format(amount);
}

export function PricingCards() {
  const app = useApplication();
  const navigate = useNavigate();

  const [plans, setPlans] = useState<PlanWithVersion[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        setLoading(true);

        const records = await app.billing.getPlans();

        const results = await Promise.all(
          records.map(async (plan) => {
            const versions = await app.billing.getPlanVersions(plan.id);

            const version = versions
              .filter((item) => item.publishedAt !== null)
              .sort((a, b) => b.planVersion - a.planVersion)[0];

            return version ? { plan, version } : null;
          })
        );

        if (active) {
          setPlans(
            results.filter(
              (item): item is PlanWithVersion => item !== null
            )
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [app]);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <LoaderCircle className="animate-spin text-teal-400" size={28} />
      </div>
    );
  }

  if (plans.length === 0) {
    return (
      <GlassCard className="p-10 text-center">
        <p className="text-sm text-gray-400">
          No published plans are currently available.
        </p>
      </GlassCard>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-3">
      {plans.map(({ plan, version }) => {
        const features = Object.entries(version.features ?? {})
          .filter(([, enabled]) => enabled === true);

        return (
          <GlassCard
            key={`${plan.id}-${version.planVersion}`}
            variant={plan.isFeatured ? "accent" : "default"}
            className="flex flex-col p-6"
          >
            <div className="flex justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold">{plan.name}</h3>
                <p className="mt-2 text-sm text-gray-400">
                  {plan.description}
                </p>
              </div>

              <GlassIcon>
                {plan.isFeatured ? (
                  <Crown size={22} />
                ) : (
                  <Building2 size={22} />
                )}
              </GlassIcon>
            </div>

            <div className="mt-6">
              <span className="text-4xl font-bold">
                {formatPrice(version)}
              </span>

              {Number(version.priceMinor) > 0 && (
                <span className="ml-2 text-sm text-gray-400">
                  / {version.billingCycle.toLowerCase()}
                </span>
              )}
            </div>

            <div className="mt-8 space-y-4">
              <div className="flex items-center gap-3 text-sm">
                <Users size={18} className="text-teal-400" />
                {version.maxStaff <= 0
                  ? "Unlimited"
                  : version.maxStaff.toLocaleString()} Staff
              </div>

              <div className="flex items-center gap-3 text-sm">
                <Building2 size={18} className="text-teal-400" />
                {version.maxBranch <= 0
                  ? "Unlimited"
                  : version.maxBranch.toLocaleString()} Branches
              </div>

              <div className="flex items-center gap-3 text-sm">
                <Package size={18} className="text-teal-400" />
                {version.maxProduct <= 0
                  ? "Unlimited"
                  : version.maxProduct.toLocaleString()} Products
              </div>

              {features.map(([feature]) => (
                <div key={feature} className="flex gap-3 text-sm">
                  <Check
                    size={18}
                    className="shrink-0 text-emerald-400"
                  />
                  <span>{feature}</span>
                </div>
              ))}
            </div>

            <GlassButton
              className="mt-8 w-full"
              onClick={() =>
                navigate(`/business/billing/checkout/${plan.id}`)
              }
            >
              {Number(version.priceMinor) === 0
                ? "Start Free"
                : "Choose Plan"}
            </GlassButton>
          </GlassCard>
        );
      })}
    </div>
  );
}
