
import { useState } from "react";
import type { SyntheticEvent } from "react";
import { useNavigate } from "react-router-dom";

import {
  ArrowLeft,
  Save,
  Layers3,
  Users,
  Package,
  Building2,
  ShieldCheck,
  LoaderCircle,
  BarChart3,
  ShoppingCart,
  ArrowLeftRight,
  ChartNoAxesCombined,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";

import { billingPlanApi } from "../../../Biztru/services/platform/billing/billing-plan.api";
import { usePlatformSession } from "../../../Biztru/services/PlatformSession/PlatformSessionContext";
import type { CreateBillingPlanInput } from "../../../types/billing/billingPlan.types";

/* =========================================================
   TYPES
========================================================= */

type BillingCycle = "MONTHLY" | "QUARTERLY" | "YEARLY";

type PlanFeature =
  | "sales"
  | "inventory"
  | "advanced_reports"
  | "multi_branch"
  | "staff_management"
  | "financial_analytics"
  | "stock_transfers"
  | "advanced_analytics";

interface CreatePlanPayload {
  code: string;
  name: string;
  description: string;
  displayOrder: number;
  isFeatured: boolean;

  priceMinor: string;
  currency: string;
  billingCycle: BillingCycle;
  trialDays: number;

  limits: {
    maxStaff: number | null;
    maxBranches: number | null;
    maxProducts: number | null;
  };

  features: Record<PlanFeature, boolean>;
}

/* =========================================================
   FEATURE DEFINITIONS
========================================================= */

const featureDefinitions: {
  key: PlanFeature;
  label: string;
  description: string;
  icon: typeof ShieldCheck;
}[] = [
  {
    key: "sales",
    label: "Sales Management",
    description: "Access to business sales operations.",
    icon: ShoppingCart,
  },
  {
    key: "inventory",
    label: "Inventory Management",
    description: "Manage products and inventory.",
    icon: Package,
  },
  {
    key: "advanced_reports",
    label: "Advanced Reports",
    description: "Access detailed business reports.",
    icon: BarChart3,
  },
  {
    key: "multi_branch",
    label: "Multi-Branch Management",
    description: "Manage multiple business branches.",
    icon: Building2,
  },
  {
    key: "staff_management",
    label: "Staff Management",
    description: "Manage employees and staff access.",
    icon: Users,
  },
  {
    key: "financial_analytics",
    label: "Financial Analytics",
    description: "Access advanced financial analysis.",
    icon: ChartNoAxesCombined,
  },
  {
    key: "stock_transfers",
    label: "Stock Transfers",
    description: "Transfer inventory between branches.",
    icon: ArrowLeftRight,
  },
  {
    key: "advanced_analytics",
    label: "Advanced Analytics",
    description: "Access advanced business intelligence.",
    icon: Layers3,
  },
];

/* =========================================================
   INITIAL FORM
========================================================= */

const initialForm: CreatePlanPayload = {
  code: "",
  name: "",
  description: "",

  priceMinor: "0",
  currency: "NGN",
  billingCycle: "MONTHLY",

  trialDays: 0,

  limits: {
    maxStaff: 5,
    maxBranches: 1,
    maxProducts: 100,
  },

  features: {
    sales: true,
    inventory: true,
    advanced_reports: false,
    multi_branch: false,
    staff_management: false,
    financial_analytics: false,
    stock_transfers: false,
    advanced_analytics: false,
  },

  displayOrder: 1,
  isFeatured: false,
};

/* =========================================================
   HELPERS
========================================================= */

/**
 * Converts a decimal NGN amount to kobo without
 * introducing floating-point rounding errors.
 *
 * Example:
 * 1500.50 -> "150050"
 */
function convertPriceToMinorUnits(value: string): string | null {
  const normalized = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [whole, decimal = ""] = normalized.split(".");

  try {
    const minor =
      BigInt(whole) * BigInt(100) +
      BigInt(decimal.padEnd(2, "0"));

    return minor.toString();
  } catch {
    return null;
  }
}

function isValidNonNegativeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/* =========================================================
   PAGE
========================================================= */

export default function CreateBillingPlanPage() {
  const navigate = useNavigate();

  const { session, isAuthenticated } = usePlatformSession();

  const [form, setForm] = useState<CreatePlanPayload>(initialForm);
  const [price, setPrice] = useState("0");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  /* =======================================================
     FORM UPDATES
  ======================================================= */

  const update = <K extends keyof CreatePlanPayload>(
    key: K,
    value: CreatePlanPayload[K]
  ) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const updateLimit = (
    key: keyof CreatePlanPayload["limits"],
    value: string
  ) => {
    setForm((previous) => ({
      ...previous,
      limits: {
        ...previous.limits,
        [key]: value.trim() === "" ? null : Number(value),
      },
    }));
  };

  const updateFeature = (
    key: PlanFeature,
    enabled: boolean
  ) => {
    setForm((previous) => ({
      ...previous,
      features: {
        ...previous.features,
        [key]: enabled,
      },
    }));
  };

  /* =======================================================
     VALIDATION
  ======================================================= */

  const validateForm = (): string | null => {
    if (!form.name.trim()) {
      return "Plan name is required.";
    }

    if (!form.code.trim()) {
      return "Plan code is required.";
    }

    if (!/^[A-Z0-9_-]+$/.test(form.code.trim().toUpperCase())) {
      return "Plan code can only contain letters, numbers, underscores and hyphens.";
    }

    if (!convertPriceToMinorUnits(price)) {
      return "Enter a valid price with no more than two decimal places.";
    }

    if (!isValidNonNegativeInteger(form.trialDays)) {
      return "Trial days must be a non-negative whole number.";
    }

    if (!isValidNonNegativeInteger(form.displayOrder)) {
      return "Display order must be a non-negative whole number.";
    }

    const limits = Object.entries(form.limits);

    for (const [key, value] of limits) {
      if (
        value !== null &&
        !isValidNonNegativeInteger(value)
      ) {
        return `${key} must be a non-negative whole number or unlimited.`;
      }
    }

    return null;
  };

  /* =======================================================
     SUBMIT
  ======================================================= */

  const handleSubmit = async (
    event: SyntheticEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setError("");

    if (!isAuthenticated || !session?.accessToken) {
      setError("Platform authentication required. Please sign in again.");
      return;
    }

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      return;
    }

    const priceMinor = convertPriceToMinorUnits(price);

    if (!priceMinor) {
      setError("Invalid subscription price.");
      return;
    }

    // Null represents an unlimited resource limit; preserve it in the request
    // even though the current API input type declares these fields as numbers.
    const payload = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description.trim(),
      displayOrder: form.displayOrder,
      isFeatured: form.isFeatured,
      initialVersion: {
        priceMinor,
        currency: "NGN",
        billingCycle: form.billingCycle,
        trialDays: form.trialDays,
        maxStaff: form.limits.maxStaff,
        maxBranch: form.limits.maxBranches,
        maxProduct: form.limits.maxProducts,
        features: { ...form.features },
      },
    } as CreateBillingPlanInput;

    try {
      setSaving(true);

      /**
       * The platform billing API sends this payload to:
       *
       * POST /platform/billing/plans
       *
       * The backend creates the plan and its initial
       * immutable plan version in one operation.
       */
      const response = await billingPlanApi.create(
        payload,
        session.accessToken
      );

      if (!response?.id) {
        throw new Error(
          "The server created no identifiable billing plan."
        );
      }

      navigate(`/platform/billing/plans/${response.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create billing plan."
      );
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
     NAVIGATION
  ======================================================= */

  const goBack = () => {
    navigate("/platform/billing/plans");
  };

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <div className="space-y-6 pb-10">

      {/* HEADER */}

      <div>
        <button
          type="button"
          onClick={goBack}
          className="flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors"
        >
          <ArrowLeft size={16} />
          Back to plans
        </button>

        <h1 className="mt-5 text-3xl font-bold">
          Create Subscription Plan
        </h1>

        <p className="mt-2 text-sm text-gray-400">
          Define a commercial package, its resource limits and
          the entitlements available to subscribed businesses.
        </p>
      </div>

      {/* ERROR */}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-400"
        >
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >

        {/* =================================================
            GENERAL INFORMATION
        ================================================= */}

        <GlassCard className="p-6 space-y-5">
          <div className="flex items-center gap-3">
            <Layers3
              className="text-teal-400"
              size={22}
            />

            <div>
              <h2 className="text-lg font-semibold">
                General Information
              </h2>

              <p className="text-xs text-gray-400">
                Identify and describe this subscription plan.
              </p>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">

            <div>
              <label
                htmlFor="plan-name"
                className="text-sm text-gray-300"
              >
                Plan Name *
              </label>

              <input
                id="plan-name"
                required
                maxLength={100}
                value={form.name}
                onChange={(event) =>
                  update("name", event.target.value)
                }
                placeholder="e.g. Growth"
                className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 p-3 outline-none transition-colors focus:border-teal-500/50"
              />
            </div>

            <div>
              <label
                htmlFor="plan-code"
                className="text-sm text-gray-300"
              >
                Plan Code *
              </label>

              <input
                id="plan-code"
                required
                maxLength={50}
                value={form.code}
                onChange={(event) =>
                  update(
                    "code",
                    event.target.value
                      .toUpperCase()
                      .replace(/\s+/g, "_")
                  )
                }
                placeholder="e.g. GROWTH"
                className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 p-3 outline-none transition-colors focus:border-teal-500/50"
              />

              <p className="mt-1 text-xs text-gray-500">
                Use a unique, stable identifier for this plan.
              </p>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="plan-description"
                className="text-sm text-gray-300"
              >
                Description
              </label>

              <textarea
                id="plan-description"
                rows={3}
                maxLength={1000}
                value={form.description}
                onChange={(event) =>
                  update("description", event.target.value)
                }
                placeholder="Describe what this plan offers..."
                className="mt-2 w-full resize-none rounded-xl border border-white/10 bg-white/5 p-3 outline-none transition-colors focus:border-teal-500/50"
              />
            </div>

          </div>
        </GlassCard>

        {/* =================================================
            COMMERCIAL CONFIGURATION
        ================================================= */}

        <GlassCard className="p-6 space-y-5">
          <div className="flex items-center gap-3">
            <ShieldCheck
              className="text-teal-400"
              size={22}
            />

            <div>
              <h2 className="text-lg font-semibold">
                Commercial Configuration
              </h2>

              <p className="text-xs text-gray-400">
                Configure the subscription price and billing terms.
              </p>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">

            <div>
              <label
                htmlFor="plan-price"
                className="text-sm text-gray-300"
              >
                Subscription Price (NGN)
              </label>

              <div className="relative mt-2">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
                  ₦
                </span>

                <input
                  id="plan-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={price}
                  onChange={(event) =>
                    setPrice(event.target.value)
                  }
                  className="w-full rounded-xl border border-white/10 bg-white/5 p-3 pl-8 outline-none transition-colors focus:border-teal-500/50"
                />
              </div>

              <p className="mt-1 text-xs text-gray-500">
                Stored in minor units (kobo).
              </p>
            </div>

            <div>
              <label
                htmlFor="billing-cycle"
                className="text-sm text-gray-300"
              >
                Billing Cycle
              </label>

              <select
                id="billing-cycle"
                value={form.billingCycle}
                onChange={(event) =>
                  update(
                    "billingCycle",
                    event.target.value as BillingCycle
                  )
                }
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#111827] p-3 outline-none focus:border-teal-500/50"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Annually</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="trial-days"
                className="text-sm text-gray-300"
              >
                Free Trial (Days)
              </label>

              <input
                id="trial-days"
                type="number"
                min="0"
                step="1"
                value={form.trialDays}
                onChange={(event) =>
                  update("trialDays", Number(event.target.value))
                }
                className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 p-3 outline-none focus:border-teal-500/50"
              />
            </div>

            <div>
              <label
                htmlFor="display-order"
                className="text-sm text-gray-300"
              >
                Display Order
              </label>

              <input
                id="display-order"
                type="number"
                min="0"
                step="1"
                value={form.displayOrder}
                onChange={(event) =>
                  update("displayOrder", Number(event.target.value))
                }
                className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 p-3 outline-none focus:border-teal-500/50"
              />
            </div>

          </div>

          <label className="flex cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={form.isFeatured}
              onChange={(event) =>
                update("isFeatured", event.target.checked)
              }
              className="h-4 w-4 accent-teal-500"
            />

            Feature this plan on the public pricing page
          </label>
        </GlassCard>

        {/* =================================================
            RESOURCE LIMITS
        ================================================= */}

        <GlassCard className="p-6 space-y-5">
          <div className="flex items-center gap-3">
            <Package
              className="text-teal-400"
              size={22}
            />

            <div>
              <h2 className="text-lg font-semibold">
                Resource Limits
              </h2>

              <p className="text-xs text-gray-400">
                Define the maximum resources available to each business.
              </p>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">

            {[
              {
                key: "maxStaff" as const,
                label: "Maximum Staff",
                icon: Users,
                description: "Maximum number of staff members.",
              },
              {
                key: "maxBranches" as const,
                label: "Maximum Branches",
                icon: Building2,
                description: "Maximum number of business branches.",
              },
              {
                key: "maxProducts" as const,
                label: "Maximum Products",
                icon: Package,
                description: "Maximum number of registered products.",
              },
            ].map((item) => (
              <div key={item.key}>
                <label
                  htmlFor={item.key}
                  className="flex items-center gap-2 text-sm text-gray-300"
                >
                  <item.icon size={16} />
                  {item.label}
                </label>

                <input
                  id={item.key}
                  type="number"
                  min="0"
                  step="1"
                  value={form.limits[item.key] ?? ""}
                  onChange={(event) =>
                    updateLimit(item.key, event.target.value)
                  }
                  placeholder="Unlimited"
                  className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 p-3 outline-none focus:border-teal-500/50"
                />

                <p className="mt-1 text-xs text-gray-500">
                  {item.description}
                </p>
              </div>
            ))}

          </div>

          <div className="rounded-xl border border-teal-500/10 bg-teal-500/5 p-3">
            <p className="text-xs text-gray-400">
              Leave a resource limit empty to represent unlimited access.
              The backend must preserve null as unlimited rather than
              converting it to zero.
            </p>
          </div>
        </GlassCard>

        {/* =================================================
            FEATURE ENTITLEMENTS
        ================================================= */}

        <GlassCard className="p-6 space-y-5">
          <div className="flex items-center gap-3">
            <ShieldCheck
              className="text-teal-400"
              size={22}
            />

            <div>
              <h2 className="text-lg font-semibold">
                Feature Entitlements
              </h2>

              <p className="text-xs text-gray-400">
                Select the capabilities included in this plan.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">

            {featureDefinitions.map((feature) => {
              const FeatureIcon = feature.icon;
              const enabled = form.features[feature.key];

              return (
                <label
                  key={feature.key}
                  className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 transition-colors ${
                    enabled
                      ? "border-teal-500/30 bg-teal-500/10"
                      : "border-white/5 bg-white/5 hover:bg-white/8"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        enabled
                          ? "bg-teal-500/15 text-teal-400"
                          : "bg-white/5 text-gray-400"
                      }`}
                    >
                      <FeatureIcon size={18} />
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {feature.label}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {feature.description}
                      </p>
                    </div>
                  </div>

                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(event) =>
                      updateFeature(
                        feature.key,
                        event.target.checked
                      )
                    }
                    className="h-4 w-4 shrink-0 accent-teal-500"
                  />
                </label>
              );
            })}

          </div>
        </GlassCard>

        {/* =================================================
            SUBMISSION
        ================================================= */}

        <div className="flex flex-wrap justify-end gap-3">

          <GlassButton
            type="button"
            variant="secondary"
            onClick={goBack}
            disabled={saving}
          >
            Cancel
          </GlassButton>

          <GlassButton
            type="submit"
            disabled={saving || !isAuthenticated}
          >
            {saving ? (
              <LoaderCircle
                size={17}
                className="mr-2 animate-spin"
              />
            ) : (
              <Save
                size={17}
                className="mr-2"
              />
            )}

            {saving ? "Creating Plan..." : "Create Plan"}
          </GlassButton>

        </div>

      </form>
    </div>
  );
}
