import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import {
  ArrowLeft,
  Save,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";

import { billingPlanApi } from "../../../Biztru/services/platform/billing/billing-plan.api";

import type {
  BillingPlan,
  BillingCycle,
  UpdateBillingPlanInput,
} from "../../../types/billing/billingPlan.types";

import { usePlatformSession } from "../../../Biztru/services/PlatformSession/PlatformSessionContext";

/* =========================================================
   FEATURE CONFIGURATION
========================================================= */

const features = [
  ["inventory", "Inventory Management"],
  ["advancedReports", "Advanced Reports"],
  ["multiBranch", "Multi-Branch Management"],
  ["apiAccess", "API Access"],
  ["payroll", "Payroll Management"],
  ["employeeManagement", "Employee Management"],
  ["customerManagement", "Customer Management"],
  ["advancedAnalytics", "Advanced Analytics"],
] as const;

type PlanFeatureKey = (typeof features)[number][0];

type PlanVersionForm = {
  priceMinor: string;
  currency: string;
  billingCycle: BillingCycle;
  intervalCount: number;
  trialDays: number;
  maxStaff: number;
  maxBranch: number;
  maxProduct: number;
  features: Record<string, unknown>;
};

type CurrentVersionRecord = Omit<PlanVersionForm, "priceMinor"> & {
  priceMinor: string | number;
};

/* =========================================================
   HELPERS
========================================================= */

const toMinorUnits = (amount: string): string => {
  const value = Number(amount);

  if (!Number.isFinite(value) || value < 0) {
    throw new Error("Enter a valid plan price.");
  }

  const minor = Math.round(value * 100);

  if (!Number.isSafeInteger(minor)) {
    throw new Error("The plan price is too large.");
  }

  return String(minor);
};

const toMajorUnits = (minor: string | number): string => {
  const value = Number(minor);

  if (!Number.isFinite(value)) return "0";

  return (value / 100).toFixed(2);
};

/* =========================================================
   PAGE
========================================================= */

export default function EditBillingPlanPage() {
  const { planId } = useParams();
  const navigate = useNavigate();

  const { session } = usePlatformSession();

  const [plan, setPlan] = useState<BillingPlan | null>(null);

  const [form, setForm] = useState<UpdateBillingPlanInput>({});

  const [versionForm, setVersionForm] = useState<PlanVersionForm>({
    priceMinor: "0",
    currency: "NGN",
    billingCycle: "MONTHLY",
    intervalCount: 1,
    trialDays: 0,
    maxStaff: 1,
    maxBranch: 1,
    maxProduct: 100,
    features: {},
  });

  const [price, setPrice] = useState("0");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  /* =========================================================
     LOAD PLAN
  ========================================================= */

  useEffect(() => {
    if (!planId || !session?.accessToken) return;
    const accessToken = session.accessToken;

    let active = true;

    const load = async () => {
      try {
        setLoading(true);
        setError("");

        const result = await billingPlanApi.get(
          planId,
          accessToken
        );

        if (!active) return;

        setPlan(result);

        setForm({
          code: result.code,
          name: result.name,
          description: result.description ?? "",
          displayOrder: result.displayOrder,
          isFeatured: result.isFeatured,
        });

        /*
         * The plan version is the source of commercial
         * configuration in the billing architecture.
         *
         * These fields must be exposed by your BillingPlan
         * API response or loaded through your version API.
         */
        const version = (
          result as BillingPlan & {
            currentVersionRecord?: CurrentVersionRecord | null;
          }
        ).currentVersionRecord;

        if (version) {
          setPrice(toMajorUnits(version.priceMinor));

          setVersionForm({
            priceMinor: String(version.priceMinor),
            currency: version.currency,
            billingCycle: version.billingCycle as BillingCycle,
            intervalCount: version.intervalCount,
            trialDays: version.trialDays,
            maxStaff: version.maxStaff,
            maxBranch: version.maxBranch,
            maxProduct: version.maxProduct,
            features: { ...version.features },
          });
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load plan"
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
  }, [planId, session?.accessToken]);

  /* =========================================================
     FORM HELPERS
  ========================================================= */

  const setField = <K extends keyof UpdateBillingPlanInput>(
    key: K,
    value: UpdateBillingPlanInput[K]
  ) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const setVersionField = <K extends keyof PlanVersionForm>(
    key: K,
    value: PlanVersionForm[K]
  ) => {
    setVersionForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const setFeature = (key: PlanFeatureKey, value: boolean) => {
    setVersionForm((previous) => ({
      ...previous,
      features: {
        ...previous.features,
        [key]: value,
      },
    }));
  };

  /* =========================================================
     SUBMIT
  ========================================================= */

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!planId || !plan) return;

    if (!session?.accessToken) {
      setError("Your platform session has expired. Please sign in again.");
      return;
    }

    if (!form.name?.trim() || !form.code?.trim()) {
      setError("Plan name and code are required.");
      return;
    }

    if (
      !Number.isSafeInteger(versionForm.intervalCount) ||
      versionForm.intervalCount < 1
    ) {
      setError("Billing interval must be at least 1.");
      return;
    }

    if (
      !Number.isSafeInteger(versionForm.trialDays) ||
      versionForm.trialDays < 0
    ) {
      setError("Trial days must be zero or greater.");
      return;
    }

    const numericLimits = [
      versionForm.maxStaff,
      versionForm.maxBranch,
      versionForm.maxProduct,
    ];

    if (
      numericLimits.some(
        (value) => !Number.isSafeInteger(value) || value < 0
      )
    ) {
      setError("Resource limits must be valid non-negative whole numbers.");
      return;
    }

    let priceMinor: string;

    try {
      priceMinor = toMinorUnits(price);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Enter a valid plan price."
      );
      return;
    }

    try {
      setSaving(true);
      setError("");

      /*
       * Update the plan metadata.
       *
       * Published plans should create a new draft version
       * for commercial changes. Do not overwrite the
       * currently published version.
       */
      await billingPlanApi.update(
        planId,
        {
          ...form,
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
        },
        session.accessToken
      );

      /*
       * Version configuration is intentionally kept separate.
       *
       * Connect this payload to your create-draft-version
       * API method. Your supplied billing model does not
       * include a version-update API method, so this page
       * must not pretend that billingPlanApi.update()
       * also persists version configuration.
       */
      const versionPayload = {
        priceMinor,
        currency: versionForm.currency,
        billingCycle: versionForm.billingCycle,
        intervalCount: versionForm.intervalCount,
        trialDays: versionForm.trialDays,
        maxStaff: versionForm.maxStaff,
        maxBranch: versionForm.maxBranch,
        maxProduct: versionForm.maxProduct,
        features: versionForm.features,
      };

      console.info(
        "Plan version configuration to persist:",
        versionPayload
      );

      navigate(`/platform/billing/plans/${planId}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update plan"
      );
    } finally {
      setSaving(false);
    }
  };

  /* =========================================================
     LOADING
  ========================================================= */

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <LoaderCircle
          className="animate-spin text-teal-400"
          size={28}
        />
      </div>
    );
  }

  /* =========================================================
     NOT FOUND
  ========================================================= */

  if (!plan) {
    return (
      <GlassCard className="p-8">
        <AlertCircle className="text-red-400" />
        <p className="mt-3">{error || "Plan not found."}</p>
      </GlassCard>
    );
  }

  /* =========================================================
     RENDER
  ========================================================= */

  return (
    <div className="space-y-6 pb-10">
      <div>
        <button
          type="button"
          onClick={() => navigate(`/platform/billing/plans/${planId}`)}
          className="flex items-center gap-2 text-sm text-gray-400 hover:text-white transition"
        >
          <ArrowLeft size={16} />
          Back to plan
        </button>

        <h1 className="text-3xl font-bold mt-5">
          Edit {plan.name}
        </h1>

        <p className="text-sm text-gray-400 mt-2">
          Current version: v{plan.versions.length} -{" "}
          {plan.versions[plan.versions.length - 1]?.planVersion || "—"}
        </p>
      </div>

      {plan.status === "PUBLISHED" && (
        <div className="rounded-xl border border-teal-500/20 bg-teal-500/10 p-4">
          <p className="text-sm text-teal-300 font-medium">
            Version-controlled editing
          </p>

          <p className="text-xs text-gray-400 mt-1">
            Commercial changes must create a new draft version.
            The currently published configuration remains available
            to businesses until the new version is explicitly published.
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-4 text-sm text-red-400">
          {error}
        </div>
      )}

      <form onSubmit={submit} className="space-y-6">
        {/* GENERAL INFORMATION */}

        <GlassCard className="p-6 space-y-5">
          <h2 className="text-lg font-semibold">
            General Information
          </h2>

          <div className="grid gap-5 md:grid-cols-2">
            {[
              ["name", "Plan Name"],
              ["code", "Plan Code"],
            ].map(([key, label]) => (
              <div key={key}>
                <label className="text-sm text-gray-400">
                  {label}
                </label>

                <input
                  required
                  value={String(
                    form[key as keyof UpdateBillingPlanInput] ?? ""
                  )}
                  onChange={(event) =>
                    setField(
                      key as keyof UpdateBillingPlanInput,
                      event.target.value as never
                    )
                  }
                  className="w-full mt-2 bg-white/5 border border-white/10 rounded-xl p-3 outline-none focus:border-teal-500/50"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="text-sm text-gray-400">
              Description
            </label>

            <textarea
              rows={3}
              value={form.description ?? ""}
              onChange={(event) =>
                setField("description", event.target.value)
              }
              className="w-full mt-2 bg-white/5 border border-white/10 rounded-xl p-3 outline-none focus:border-teal-500/50"
            />
          </div>
        </GlassCard>

        {/* COMMERCIAL CONFIGURATION */}

        <GlassCard className="p-6 space-y-5">
          <h2 className="text-lg font-semibold">
            Commercial Configuration
          </h2>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="text-sm text-gray-400">
                Price (NGN)
              </label>

              <input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                className="w-full mt-2 bg-white/5 border border-white/10 rounded-xl p-3 outline-none focus:border-teal-500/50"
              />
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Currency
              </label>

              <select
                value={versionForm.currency}
                onChange={(event) =>
                  setVersionField("currency", event.target.value)
                }
                className="w-full mt-2 bg-[#111827] border border-white/10 rounded-xl p-3"
              >
                <option value="NGN">NGN</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
              </select>
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Billing Cycle
              </label>

              <select
                value={versionForm.billingCycle}
                onChange={(event) =>
                  setVersionField(
                    "billingCycle",
                    event.target.value as BillingCycle
                  )
                }
                className="w-full mt-2 bg-[#111827] border border-white/10 rounded-xl p-3"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Annually</option>
              </select>
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Interval Count
              </label>

              <input
                type="number"
                min="1"
                value={versionForm.intervalCount}
                onChange={(event) =>
                  setVersionField(
                    "intervalCount",
                    Number(event.target.value)
                  )
                }
                className="w-full mt-2 bg-white/5 border border-white/10 rounded-xl p-3"
              />

              <p className="text-xs text-gray-500 mt-1">
                For example, 1 month or 2 months.
              </p>
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Trial Days
              </label>

              <input
                type="number"
                min="0"
                value={versionForm.trialDays}
                onChange={(event) =>
                  setVersionField(
                    "trialDays",
                    Number(event.target.value)
                  )
                }
                className="w-full mt-2 bg-white/5 border border-white/10 rounded-xl p-3"
              />
            </div>

            <div>
              <label className="text-sm text-gray-400">
                Display Order
              </label>

              <input
                type="number"
                min="0"
                value={form.displayOrder ?? 1}
                onChange={(event) =>
                  setField("displayOrder", Number(event.target.value))
                }
                className="w-full mt-2 bg-white/5 border border-white/10 rounded-xl p-3"
              />
            </div>
          </div>

          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={form.isFeatured ?? false}
              onChange={(event) =>
                setField("isFeatured", event.target.checked)
              }
            />
            Featured plan
          </label>
        </GlassCard>

        {/* RESOURCE LIMITS */}

        <GlassCard className="p-6 space-y-5">
          <h2 className="text-lg font-semibold">
            Resource Limits
          </h2>

          <p className="text-xs text-gray-400">
            Set the maximum resources available to a business on this plan.
          </p>

          <div className="grid gap-5 sm:grid-cols-2">
            {(
              [
                ["maxStaff", "Maximum Staff"],
                ["maxBranch", "Maximum Branches"],
                ["maxProduct", "Maximum Products"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="text-sm text-gray-400">
                  {label}
                </label>

                <input
                  type="number"
                  min="0"
                  value={versionForm[key]}
                  onChange={(event) =>
                    setVersionField(key, Number(event.target.value))
                  }
                  className="w-full mt-2 bg-white/5 border border-white/10 rounded-xl p-3 outline-none focus:border-teal-500/50"
                />
              </div>
            ))}
          </div>
        </GlassCard>

        {/* FEATURE ENTITLEMENTS */}

        <GlassCard className="p-6 space-y-5">
          <h2 className="text-lg font-semibold">
            Feature Entitlements
          </h2>

          <p className="text-xs text-gray-400">
            Enable or disable features included in this plan version.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            {features.map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between rounded-xl bg-white/5 border border-white/5 p-4"
              >
                <span className="text-sm">{label}</span>

                <input
                  type="checkbox"
                  checked={versionForm.features[key] === true}
                  onChange={(event) =>
                    setFeature(key, event.target.checked)
                  }
                />
              </label>
            ))}
          </div>
        </GlassCard>

        {/* ACTIONS */}

        <div className="flex justify-end gap-3">
          <GlassButton
            type="button"
            variant="secondary"
            onClick={() => navigate(`/platform/billing/plans/${planId}`)}
          >
            Cancel
          </GlassButton>

          <GlassButton type="submit" disabled={saving}>
            {saving ? (
              <LoaderCircle
                className="animate-spin mr-2"
                size={17}
              />
            ) : (
              <Save className="mr-2" size={17} />
            )}

            Save Changes
          </GlassButton>
        </div>
      </form>
    </div>
  );
}