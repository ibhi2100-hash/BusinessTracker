import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  LayoutDashboard,
  Layers3,
  CreditCard,
  ShieldCheck,
  Receipt,
  Activity,
  ChevronRight,
  Clock3,
  Database,
  RefreshCw,
  Smartphone,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowUpRight,
  FileText,
  HardDrive,
} from "lucide-react";

import { GlassCard } from "../ui/GlassCard";
import { GlassButton } from "../ui/GlassButton";
import { useNavigate } from "react-router-dom"
import { useApplication } from "../../Biztru/services/ApplicationService/ApplicationContext";

import type {
  BillingPlanRecord,
  BillingPlanVersionRecord,
  BillingSubscriptionRecord,
  BillingEntitlementRecord,
  BillingInvoiceRecord,
  BillingPaymentRecord,
  BillingSubscriptionRequestRecord,
  BillingLeaseRecord,
  BillingRequestType,
} from "../../Biztru/services/ApplicationService/API/billing/billingplanApi";

/* -------------------------------------------------------------------------- */
/* TYPES                                                                      */
/* -------------------------------------------------------------------------- */

type BillingSection =
  | "overview"
  | "plans"
  | "subscriptions"
  | "entitlements"
  | "invoices"
  | "activity";

type BillingData = {
  plans: BillingPlanRecord[];
  planVersions: BillingPlanVersionRecord[];
  subscription: BillingSubscriptionRecord | null;
  subscriptionHistory: BillingSubscriptionRecord[];
  entitlements: BillingEntitlementRecord[];
  invoices: BillingInvoiceRecord[];
  payments: BillingPaymentRecord[];
  requests: BillingSubscriptionRequestRecord[];
  leases: BillingLeaseRecord[];
};


type LoadStatus = "idle" | "loading" | "success" | "error";

const EMPTY_BILLING_DATA: BillingData = {
  plans: [],
  planVersions: [],
  subscription: null,
  subscriptionHistory: [],
  entitlements: [],
  invoices: [],
  payments: [],
  requests: [],
  leases: [],
};

const navigation = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    id: "plans",
    label: "Plans",
    icon: Layers3,
  },
  {
    id: "subscriptions",
    label: "Subscription",
    icon: CreditCard,
  },
  {
    id: "entitlements",
    label: "Entitlements",
    icon: ShieldCheck,
  },
  {
    id: "invoices",
    label: "Invoices & Payments",
    icon: Receipt,
  },
  {
    id: "activity",
    label: "Requests & Devices",
    icon: Activity,
  },
] as const;

/* -------------------------------------------------------------------------- */
/* FORMATTERS                                                                 */
/* -------------------------------------------------------------------------- */

function formatMoney(
  amountMinor: string | number | null | undefined,
  currency = "NGN"
): string {
  const amount = Number(amountMinor ?? 0);

  if (!Number.isFinite(amount)) {
    return "—";
  }

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

function formatDate(
  timestamp: number | null | undefined
): string {
  if (!timestamp) return "—";

  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
  }).format(date);
}

function formatDateTime(
  timestamp: number | null | undefined
): string {
  if (!timestamp) return "—";

  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatLabel(value: string | null | undefined): string {
  if (!value) return "Unknown";

  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatBillingCycle(
  cycle: string,
  intervalCount: number
): string {
  const label = formatLabel(cycle);

  if (intervalCount <= 1) {
    return label;
  }

  return `Every ${intervalCount} ${label.toLowerCase()}`;
}

function getStatusClasses(status: string): string {
  switch (status.toUpperCase()) {
    case "ACTIVE":
    case "PAID":
    case "SUCCEEDED":
    case "TRIALING":
      return "bg-emerald-500/10 text-emerald-400";

    case "PENDING":
    case "PROCESSING":
    case "PAST_DUE":
    case "GRACE_PERIOD":
      return "bg-amber-500/10 text-amber-400";

    case "FAILED":
    case "REJECTED":
    case "EXPIRED":
    case "REVOKED":
    case "CANCELLED":
    case "SUSPENDED":
      return "bg-red-500/10 text-red-400";

    default:
      return "bg-white/5 text-gray-400";
  }
}

function getEntitlementValue(valueJson: string): string {
  try {
    const value = JSON.parse(valueJson);

    if (typeof value === "boolean") {
      return value ? "Enabled" : "Disabled";
    }

    if (
      typeof value === "string" ||
      typeof value === "number"
    ) {
      return String(value);
    }

    return JSON.stringify(value);
  } catch {
    return valueJson;
  }
}

function getPublishedVersion(
  versions: BillingPlanVersionRecord[]
): BillingPlanVersionRecord | null {
  return (
    [...versions]
      .filter((version) => version.publishedAt !== null)
      .sort(
        (a, b) =>
          b.planVersion - a.planVersion ||
          (b.publishedAt ?? 0) - (a.publishedAt ?? 0)
      )[0] ?? null
  );
}

/* -------------------------------------------------------------------------- */
/* SHARED COMPONENTS                                                          */
/* -------------------------------------------------------------------------- */

function StatusBadge({
  status,
}: {
  status: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${getStatusClasses(
        status
      )}`}
    >
      {formatLabel(status)}
    </span>
  );
}

function MetricCard({
  title,
  value,
  description,
  icon: Icon,
}: {
  title: string;
  value: string | number;
  description: string;
  icon: React.ElementType;
}) {
  return (
    <GlassCard className="p-5">
      <div className="flex items-center justify-between">
        <span className="text-sm text-gray-400">
          {title}
        </span>

        <Icon size={20} className="text-teal-400" />
      </div>

      <h3 className="mt-4 text-3xl font-bold">
        {value}
      </h3>

      <p className="mt-2 text-xs text-gray-400">
        {description}
      </p>
    </GlassCard>
  );
}

function EmptyState({
  title,
  description,
  icon: Icon = Database,
}: {
  title: string;
  description: string;
  icon?: React.ElementType;
}) {
  return (
    <GlassCard className="p-10 text-center">
      <Icon
        size={32}
        className="mx-auto text-gray-500"
      />

      <h3 className="mt-4 font-semibold">
        {title}
      </h3>

      <p className="mt-2 text-sm text-gray-400">
        {description}
      </p>
    </GlassCard>
  );
}

function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="text-2xl font-bold">
          {title}
        </h2>

        <p className="mt-1 text-sm text-gray-400">
          {description}
        </p>
      </div>

      {action}
    </div>
  );
}

function TableEmptyRow({
  columns,
  message,
}: {
  columns: number;
  message: string;
}) {
  return (
    <tr>
      <td
        colSpan={columns}
        className="py-10 text-center text-sm text-gray-500"
      >
        {message}
      </td>
    </tr>
  );
}

/* -------------------------------------------------------------------------- */
/* BILLING DATA HOOK                                                          */
/* -------------------------------------------------------------------------- */

function useBillingManagementData() {
  const app = useApplication();

  const [data, setData] = useState<BillingData>(
    EMPTY_BILLING_DATA
  );

  const [status, setStatus] = useState<LoadStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<number | null>(
    null
  );

  const load = useCallback(async () => {
    setStatus("loading");
    setError(null);

    try {
      /*
       * All reads go through BillingApi.
       * BillingApi resolves the current business internally.
       *
       * No direct backend requests are made here.
       */

      const [
        plans,
        subscription,
        subscriptionHistory,
        entitlements,
        invoices,
        payments,
        requests,
        leases,
      ] = await Promise.all([
        app.billing.getPlans(),
        app.billing.getSubscription(),
        app.billing.getSubscriptionHistory(),
        app.billing.getEntitlements(),
        app.billing.getInvoices(),

        app.billing.getPayments(
          {} as Parameters<
            typeof app.billing.getPayments
          >[0]
        ),

        app.billing.getSubscriptionRequests(),
        app.billing.getLeases(),
      ]);

      /*
       * Plan versions belong to individual plans.
       * Retrieve them through the same local BillingApi.
       */
      const versionGroups = await Promise.all(
        plans.map((plan) =>
          app.billing.getPlanVersions(plan.id)
        )
      );

      const planVersions = versionGroups.flat();

      setData({
        plans,
        planVersions,
        subscription,
        subscriptionHistory,
        entitlements,
        invoices,
        payments,
        requests,
        leases,
      });

      setLastLoadedAt(Date.now());
      setStatus("success");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load billing information"
      );

      setStatus("error");
    }
  }, [app]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    data,
    status,
    error,
    lastLoadedAt,
    reload: load,
  };
}

/* -------------------------------------------------------------------------- */
/* PLAN CARD                                                                  */
/* -------------------------------------------------------------------------- */

function PlanCard({
  plan,
  versions,
  currentSubscription,
  onRequest,
  requesting,
}: {
  plan: BillingPlanRecord;
  versions: BillingPlanVersionRecord[];
  currentSubscription: BillingSubscriptionRecord | null;
  onRequest: (
    plan: BillingPlanRecord,
    version: BillingPlanVersionRecord
  ) => Promise<void>;
  requesting: boolean;
}) {
  const publishedVersion = getPublishedVersion(versions);

  const isCurrentPlan =
    currentSubscription?.planId === plan.id;

  const features = publishedVersion?.features ?? {};

  const featureEntries = Object.entries(features);

  return (
    <GlassCard
      className={`flex h-full flex-col p-6 ${
        plan.isFeatured
          ? "border border-teal-500/30"
          : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold">
            {formatLabel(plan.name)}
          </h3>

          <p className="mt-2 text-sm text-gray-400">
            {plan.description || "Business subscription plan"}
          </p>
        </div>

        {plan.isFeatured && (
          <span className="rounded-full bg-teal-500/10 px-3 py-1 text-xs text-teal-400">
            Featured
          </span>
        )}
      </div>

      {publishedVersion ? (
        <>
          <div className="mt-6">
            <div className="text-3xl font-bold">
              {formatMoney(
                publishedVersion.priceMinor,
                publishedVersion.currency
              )}
            </div>

            <p className="mt-1 text-xs text-gray-400">
              {formatBillingCycle(
                publishedVersion.billingCycle,
                publishedVersion.intervalCount
              )}
            </p>
          </div>

          <div className="my-6 border-t border-white/10" />

          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Staff</span>
              <span>{publishedVersion.maxStaff}</span>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Branches</span>
              <span>{publishedVersion.maxBranch}</span>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Products</span>
              <span>{publishedVersion.maxProduct}</span>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-400">Trial period</span>
              <span>{publishedVersion.trialDays} days</span>
            </div>
          </div>

          {featureEntries.length > 0 && (
            <div className="mt-6 border-t border-white/10 pt-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
                Plan features
              </p>

              <div className="space-y-2">
                {featureEntries.map(([key, value]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="text-gray-400">
                      {formatLabel(key)}
                    </span>

                    <span className="text-right">
                      {typeof value === "boolean"
                        ? value
                          ? "Included"
                          : "Not included"
                        : String(value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-auto pt-6">
            {isCurrentPlan ? (
              <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500/10 py-3 text-sm text-emerald-400">
                <CheckCircle2 size={16} />
                Current plan
              </div>
            ) : (
              <GlassButton
                className="w-full"
                disabled={requesting}
                onClick={() => {
                  void onRequest(plan, publishedVersion);
                }}
              >
                {requesting ? (
                  <Loader2
                    size={16}
                    className="mr-2 inline animate-spin"
                  />
                ) : (
                  <ArrowUpRight
                    size={16}
                    className="mr-2 inline"
                  />
                )}

                Request this plan
              </GlassButton>
            )}
          </div>

          <p className="mt-3 text-center text-xs text-gray-500">
            Plan version {publishedVersion.planVersion}
          </p>
        </>
      ) : (
        <div className="mt-6 rounded-xl bg-white/5 p-4 text-sm text-gray-400">
          No published version is currently available for this plan.
        </div>
      )}
    </GlassCard>
  );
}

/* -------------------------------------------------------------------------- */
/* OVERVIEW                                                                   */
/* -------------------------------------------------------------------------- */

function OverviewSection({
  data,
}: {
  data: BillingData;
}) {
  const activeEntitlements = data.entitlements.filter(
    (item) =>
      item.status === "ACTIVE" &&
      (item.validUntil === null || item.validUntil > Date.now())
  );

  const outstandingInvoices = data.invoices.filter(
    (invoice) =>
      Number(invoice.amountDueMinor) > 0 &&
      invoice.status !== "CANCELLED"
  );

  const activePlans = data.plans.filter(
    (plan) => plan.status === "PUBLISHED"
  );

  const subscription = data.subscription;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Billing Overview"
        description="Your business billing status, subscription and available services."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Published Plans"
          value={activePlans.length}
          description="Available subscription plans"
          icon={Layers3}
        />

        <MetricCard
          title="Subscription"
          value={
            subscription
              ? formatLabel(subscription.status)
              : "None"
          }
          description={
            subscription
              ? "Current business subscription"
              : "No subscription recorded"
          }
          icon={CreditCard}
        />

        <MetricCard
          title="Active Entitlements"
          value={activeEntitlements.length}
          description="Currently effective permissions"
          icon={ShieldCheck}
        />

        <MetricCard
          title="Outstanding Invoices"
          value={outstandingInvoices.length}
          description="Invoices with an unpaid balance"
          icon={Receipt}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <GlassCard className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">
                Current Subscription
              </h3>

              <p className="mt-1 text-sm text-gray-400">
                Current subscription projection
              </p>
            </div>

            <CreditCard
              size={22}
              className="text-teal-400"
            />
          </div>

          {subscription ? (
            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-gray-400">
                  Status
                </span>

                <StatusBadge status={subscription.status} />
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-gray-400">
                  Subscription price
                </span>

                <span className="font-semibold">
                  {formatMoney(
                    subscription.priceMinor,
                    subscription.currency
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-gray-400">
                  Billing cycle
                </span>

                <span>
                  {formatLabel(subscription.billingCycle)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-gray-400">
                  Current period ends
                </span>

                <span>
                  {formatDate(subscription.currentPeriodEnd)}
                </span>
              </div>

              {subscription.gracePeriodEnd && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-gray-400">
                    Grace period ends
                  </span>

                  <span>
                    {formatDate(subscription.gracePeriodEnd)}
                  </span>
                </div>
              )}

              {subscription.cancelAtPeriodEnd && (
                <div className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-400">
                  Cancellation is scheduled at the end of the current billing period.
                </div>
              )}
            </div>
          ) : (
            <div className="mt-6">
              <EmptyState
                title="No subscription"
                description="This business does not currently have a subscription record."
                icon={CreditCard}
              />
            </div>
          )}
        </GlassCard>

        <GlassCard className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">
                Billing Records
              </h3>

              <p className="mt-1 text-sm text-gray-400">
                Local billing projection summary
              </p>
            </div>

            <Database
              size={22}
              className="text-teal-400"
            />
          </div>

          <div className="mt-6 space-y-5">
            {[
              {
                label: "Plans",
                value: data.plans.length,
                icon: Layers3,
              },
              {
                label: "Invoices",
                value: data.invoices.length,
                icon: Receipt,
              },
              {
                label: "Payments",
                value: data.payments.length,
                icon: CreditCard,
              },
              {
                label: "Subscription requests",
                value: data.requests.length,
                icon: FileText,
              },
              {
                label: "Device leases",
                value: data.leases.length,
                icon: Smartphone,
              },
            ].map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-white/5 p-2">
                    <Icon
                      size={17}
                      className="text-gray-400"
                    />
                  </div>

                  <span className="text-sm">
                    {label}
                  </span>
                </div>

                <span className="font-semibold tabular-nums">
                  {value}
                </span>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>

      <GlassCard className="p-6">
        <div className="flex items-center gap-3">
          <HardDrive
            size={22}
            className="text-teal-400"
          />

          <div>
            <h3 className="font-semibold">
              Local Billing Data
            </h3>

            <p className="mt-1 text-sm text-gray-400">
              Billing records are read from the application's local SQLite projection.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl bg-white/5 p-4">
          <div className="flex items-center gap-2 text-sm text-emerald-400">
            <CheckCircle2 size={16} />
            Local billing data loaded
          </div>

          <p className="mt-2 text-xs text-gray-500">
            The values displayed here reflect the locally available billing records. They do not independently confirm the latest backend synchronization status.
          </p>
        </div>
      </GlassCard>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* PLANS                                                                      */
/* -------------------------------------------------------------------------- */

function PlansSection({
  data,
  onRequest,
  requestingPlanId,
}: {
  data: BillingData;
  onRequest: (
    plan: BillingPlanRecord,
    version: BillingPlanVersionRecord
  ) => Promise<void>;
  requestingPlanId: string | null;
}) {
  const publishedPlans = data.plans.filter(
    (plan) => plan.status === "PUBLISHED"
  );

  const versionsByPlan = useMemo(() => {
    const map = new Map<string, BillingPlanVersionRecord[]>();

    for (const version of data.planVersions) {
      const versions = map.get(version.planId) ?? [];

      versions.push(version);
      map.set(version.planId, versions);
    }

    return map;
  }, [data.planVersions]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Available Plans"
        description="Review published subscription plans, pricing and resource limits."
      />

      {publishedPlans.length === 0 ? (
        <EmptyState
          title="No published plans"
          description="Published plans will appear here after they are available in the local billing catalogue."
          icon={Layers3}
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {publishedPlans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              versions={versionsByPlan.get(plan.id) ?? []}
              currentSubscription={data.subscription}
              requesting={requestingPlanId === plan.id}
              onRequest={onRequest}
            />
          ))}
        </div>
      )}

      <GlassCard className="p-6">
        <h3 className="font-semibold text-lg">
          Plan Catalogue
        </h3>

        <p className="mt-1 text-sm text-gray-400">
          Published plan definitions and their versioned pricing records.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="text-gray-400">
              <tr className="border-b border-white/10">
                <th className="py-3">Plan</th>
                <th>Status</th>
                <th>Versions</th>
                <th>Featured</th>
                <th>Updated</th>
              </tr>
            </thead>

            <tbody>
              {data.plans.map((plan) => {
                const versions =
                  versionsByPlan.get(plan.id) ?? [];

                return (
                  <tr
                    key={plan.id}
                    className="border-b border-white/5"
                  >
                    <td className="py-4 font-medium">
                      {formatLabel(plan.name)}
                    </td>

                    <td>
                      <StatusBadge status={plan.status} />
                    </td>

                    <td>{versions.length}</td>

                    <td>
                      {plan.isFeatured ? "Yes" : "No"}
                    </td>

                    <td>{formatDate(plan.updatedAt)}</td>
                  </tr>
                );
              })}

              {data.plans.length === 0 && (
                <TableEmptyRow
                  columns={5}
                  message="No plan records available."
                />
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SUBSCRIPTIONS                                                              */
/* -------------------------------------------------------------------------- */

function SubscriptionsSection({
  data,
}: {
  data: BillingData;
}) {
  const subscription = data.subscription;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Subscription Management"
        description="Review the current subscription and its lifecycle history."
      />

      {subscription ? (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <MetricCard
              title="Subscription Status"
              value={formatLabel(subscription.status)}
              description="Current subscription state"
              icon={CreditCard}
            />

            <MetricCard
              title="Subscription Price"
              value={formatMoney(
                subscription.priceMinor,
                subscription.currency
              )}
              description={formatLabel(subscription.billingCycle)}
              icon={Receipt}
            />

            <MetricCard
              title="Period End"
              value={formatDate(subscription.currentPeriodEnd)}
              description="Current billing period"
              icon={CalendarDays}
            />
          </div>

          <GlassCard className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold">
                Current Subscription Details
              </h3>

              <StatusBadge status={subscription.status} />
            </div>

            <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {[
                ["Subscription ID", subscription.id],
                ["Plan ID", subscription.planId],
                ["Plan Version", String(subscription.planVersion)],
                ["Billing Cycle", formatLabel(subscription.billingCycle)],
                ["Currency", subscription.currency],
                ["Price", formatMoney(subscription.priceMinor, subscription.currency)],
                ["Trial Start", formatDate(subscription.trialStart)],
                ["Trial End", formatDate(subscription.trialEnd)],
                ["Activated", formatDate(subscription.activatedAt)],
                ["Period Start", formatDate(subscription.currentPeriodStart)],
                ["Period End", formatDate(subscription.currentPeriodEnd)],
                ["Grace Period End", formatDate(subscription.gracePeriodEnd)],
                ["Created", formatDate(subscription.createdAt)],
                ["Updated", formatDate(subscription.updatedAt)],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-xs text-gray-500">
                    {label}
                  </p>

                  <p className="mt-1 break-all text-sm font-medium">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            {subscription.cancelAtPeriodEnd && (
              <div className="mt-6 rounded-xl bg-amber-500/10 p-4 text-sm text-amber-400">
                This subscription is scheduled for cancellation at the end of its current period.
              </div>
            )}
          </GlassCard>
        </>
      ) : (
        <EmptyState
          title="No active subscription record"
          description="The business has no subscription in its current local billing projection."
          icon={CreditCard}
        />
      )}

      <GlassCard className="p-6">
        <h3 className="text-lg font-semibold">
          Subscription History
        </h3>

        <p className="mt-1 text-sm text-gray-400">
          Subscription records retained in the local projection.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="text-gray-400">
              <tr className="border-b border-white/10">
                <th className="py-3">Subscription</th>
                <th>Plan</th>
                <th>Status</th>
                <th>Price</th>
                <th>Period End</th>
              </tr>
            </thead>

            <tbody>
              {data.subscriptionHistory.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-white/5"
                >
                  <td className="py-4 font-mono text-xs">
                    {item.id.slice(0, 12)}...
                  </td>

                  <td>{item.planId.slice(0, 12)}...</td>

                  <td>
                    <StatusBadge status={item.status} />
                  </td>

                  <td>
                    {formatMoney(item.priceMinor, item.currency)}
                  </td>

                  <td>{formatDate(item.currentPeriodEnd)}</td>
                </tr>
              ))}

              {data.subscriptionHistory.length === 0 && (
                <TableEmptyRow
                  columns={5}
                  message="No subscription history available."
                />
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ENTITLEMENTS                                                               */
/* -------------------------------------------------------------------------- */

function EntitlementsSection({
  data,
}: {
  data: BillingData;
}) {
  const active = data.entitlements.filter(
    (item) =>
      item.status === "ACTIVE" &&
      (item.validUntil === null || item.validUntil > Date.now())
  );

  const expired = data.entitlements.filter(
    (item) =>
      item.status === "EXPIRED" ||
      (item.validUntil !== null && item.validUntil <= Date.now())
  );

  const revoked = data.entitlements.filter(
    (item) => item.status === "REVOKED"
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Entitlement Management"
        description="Inspect the effective permissions and resource limits granted to this business."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard
          title="Active"
          value={active.length}
          description="Currently effective entitlements"
          icon={CheckCircle2}
        />

        <MetricCard
          title="Expired"
          value={expired.length}
          description="Expired entitlement records"
          icon={Clock3}
        />

        <MetricCard
          title="Revoked"
          value={revoked.length}
          description="Revoked entitlement records"
          icon={ShieldCheck}
        />
      </div>

      <GlassCard className="p-6">
        <h3 className="text-lg font-semibold">
          Business Entitlements
        </h3>

        <p className="mt-1 text-sm text-gray-400">
          Values are read from the local entitlement projection.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="text-gray-400">
              <tr className="border-b border-white/10">
                <th className="py-3">Entitlement</th>
                <th>Value</th>
                <th>Source</th>
                <th>Status</th>
                <th>Valid Until</th>
              </tr>
            </thead>

            <tbody>
              {data.entitlements.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-white/5"
                >
                  <td className="py-4 font-mono text-xs">
                    {item.entitlementKey}
                  </td>

                  <td className="max-w-[200px] break-all">
                    {getEntitlementValue(item.valueJson)}
                  </td>

                  <td>
                    {formatLabel(item.source)}
                  </td>

                  <td>
                    <StatusBadge status={item.status} />
                  </td>

                  <td>{formatDate(item.validUntil)}</td>
                </tr>
              ))}

              {data.entitlements.length === 0 && (
                <TableEmptyRow
                  columns={5}
                  message="No entitlement records available."
                />
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* INVOICES AND PAYMENTS                                                      */
/* -------------------------------------------------------------------------- */

function InvoicesSection({
  data,
}: {
  data: BillingData;
}) {
  const outstandingMinor = data.invoices.reduce(
    (total, invoice) =>
      total + Math.max(0, Number(invoice.amountDueMinor) || 0),
    0
  );

  const totalPaidMinor = data.invoices.reduce(
    (total, invoice) =>
      total + (Number(invoice.amountPaidMinor) || 0),
    0
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Invoices & Payments"
        description="Review invoices, payment records and outstanding billing balances."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard
          title="Invoices"
          value={data.invoices.length}
          description="Recorded billing invoices"
          icon={Receipt}
        />

        <MetricCard
          title="Total Paid"
          value={formatMoney(
            totalPaidMinor,
            data.invoices[0]?.currency ?? "NGN"
          )}
          description="Sum of recorded invoice payments"
          icon={CheckCircle2}
        />

        <MetricCard
          title="Outstanding"
          value={formatMoney(
            outstandingMinor,
            data.invoices[0]?.currency ?? "NGN"
          )}
          description="Remaining invoice balances"
          icon={Clock3}
        />
      </div>

      <GlassCard className="p-6">
        <h3 className="text-lg font-semibold">
          Invoices
        </h3>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="text-gray-400">
              <tr className="border-b border-white/10">
                <th className="py-3">Invoice</th>
                <th>Status</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Due</th>
                <th>Issued</th>
                <th>Due Date</th>
              </tr>
            </thead>

            <tbody>
              {data.invoices.map((invoice) => (
                <tr
                  key={invoice.id}
                  className="border-b border-white/5"
                >
                  <td className="py-4 font-medium">
                    {invoice.invoiceNumber}
                  </td>

                  <td>
                    <StatusBadge status={invoice.status} />
                  </td>

                  <td>
                    {formatMoney(
                      invoice.totalMinor,
                      invoice.currency
                    )}
                  </td>

                  <td>
                    {formatMoney(
                      invoice.amountPaidMinor,
                      invoice.currency
                    )}
                  </td>

                  <td>
                    {formatMoney(
                      invoice.amountDueMinor,
                      invoice.currency
                    )}
                  </td>

                  <td>{formatDate(invoice.issuedAt)}</td>

                  <td>{formatDate(invoice.dueAt)}</td>
                </tr>
              ))}

              {data.invoices.length === 0 && (
                <TableEmptyRow
                  columns={7}
                  message="No invoices available."
                />
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>

      <GlassCard className="p-6">
        <h3 className="text-lg font-semibold">
          Payment History
        </h3>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="text-gray-400">
              <tr className="border-b border-white/10">
                <th className="py-3">Payment</th>
                <th>Provider</th>
                <th>Method</th>
                <th>Status</th>
                <th>Amount</th>
                <th>Initiated</th>
              </tr>
            </thead>

            <tbody>
              {data.payments.map((payment) => (
                <tr
                  key={payment.id}
                  className="border-b border-white/5"
                >
                  <td className="py-4 font-mono text-xs">
                    {payment.id.slice(0, 12)}...
                  </td>

                  <td>
                    {payment.provider ?? "—"}
                  </td>

                  <td>
                    {payment.method
                      ? formatLabel(payment.method)
                      : "—"}
                  </td>

                  <td>
                    <StatusBadge status={payment.status} />
                  </td>

                  <td>
                    {formatMoney(
                      payment.amountMinor,
                      payment.currency
                    )}
                  </td>

                  <td>{formatDateTime(payment.initiatedAt)}</td>
                </tr>
              ))}

              {data.payments.length === 0 && (
                <TableEmptyRow
                  columns={6}
                  message="No payment records available."
                />
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SUBSCRIPTION REQUESTS AND DEVICE LEASES                                     */
/* -------------------------------------------------------------------------- */

function ActivitySection({
  data,
}: {
  data: BillingData;
}) {
  return (
    <div className="space-y-6">
      <SectionHeader
        title="Requests & Device Leases"
        description="Review subscription requests and the device licensing records associated with this business."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard
          title="Subscription Requests"
          value={data.requests.length}
          description="Recorded plan transition requests"
          icon={FileText}
        />

        <MetricCard
          title="Device Leases"
          value={data.leases.length}
          description="Locally recorded device leases"
          icon={Smartphone}
        />

        <MetricCard
          title="Active Leases"
          value={
            data.leases.filter(
              (lease) =>
                lease.status === "ACTIVE" &&
                lease.expiresAt > Date.now()
            ).length
          }
          description="Active and unexpired leases"
          icon={ShieldCheck}
        />
      </div>

      <GlassCard className="p-6">
        <h3 className="text-lg font-semibold">
          Subscription Requests
        </h3>

        <p className="mt-1 text-sm text-gray-400">
          Subscription requests are subject to platform review and approval.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="text-gray-400">
              <tr className="border-b border-white/10">
                <th className="py-3">Request</th>
                <th>Type</th>
                <th>Status</th>
                <th>Requested Plan</th>
                <th>Version</th>
                <th>Created</th>
                <th>Effective</th>
              </tr>
            </thead>

            <tbody>
              {data.requests.map((request) => (
                <tr
                  key={request.id}
                  className="border-b border-white/5"
                >
                  <td className="py-4 font-mono text-xs">
                    {request.id.slice(0, 12)}...
                  </td>

                  <td>
                    {formatLabel(request.requestType)}
                  </td>

                  <td>
                    <StatusBadge status={request.status} />
                  </td>

                  <td className="font-mono text-xs">
                    {request.requestedPlanId.slice(0, 12)}...
                  </td>

                  <td>{request.requestedPlanVersion}</td>

                  <td>{formatDate(request.createdAt)}</td>

                  <td>{formatDate(request.effectiveAt)}</td>
                </tr>
              ))}

              {data.requests.length === 0 && (
                <TableEmptyRow
                  columns={7}
                  message="No subscription requests available."
                />
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>

      <GlassCard className="p-6">
        <h3 className="text-lg font-semibold">
          Device Leases
        </h3>

        <p className="mt-1 text-sm text-gray-400">
          Device licensing records and their expiry information.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="text-gray-400">
              <tr className="border-b border-white/10">
                <th className="py-3">Device</th>
                <th>Branch</th>
                <th>Status</th>
                <th>Issued</th>
                <th>Expires</th>
                <th>Grace Period</th>
              </tr>
            </thead>

            <tbody>
              {data.leases.map((lease) => (
                <tr
                  key={lease.id}
                  className="border-b border-white/5"
                >
                  <td className="py-4 font-mono text-xs">
                    {lease.deviceId}
                  </td>

                  <td className="font-mono text-xs">
                    {lease.branchId}
                  </td>

                  <td>
                    <StatusBadge status={lease.status} />
                  </td>

                  <td>{formatDateTime(lease.issuedAt)}</td>

                  <td>{formatDateTime(lease.expiresAt)}</td>

                  <td>{formatDateTime(lease.gracePeriodEnd)}</td>
                </tr>
              ))}

              {data.leases.length === 0 && (
                <TableEmptyRow
                  columns={6}
                  message="No device leases available."
                />
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* MAIN PAGE                                                                  */
/* -------------------------------------------------------------------------- */

export function BillingManagementPage() {
  const app = useApplication();
  const navigate = useNavigate();
  const {
    data,
    status,
    error,
    lastLoadedAt,
    reload,
  } = useBillingManagementData();

  const [activeSection, setActiveSection] =
    useState<BillingSection>("overview");

  const [requestingPlanId, setRequestingPlanId] =
    useState<string | null>(null);

  const [actionError, setActionError] =
    useState<string | null>(null);

  const [actionSuccess, setActionSuccess] =
    useState<string | null>(null);

  
const handlePlanRequest = useCallback(
  async (
    plan: BillingPlanRecord,
    version: BillingPlanVersionRecord
  ) => {
    const confirmed = window.confirm(
      `Submit a subscription request for ${plan.name}, version ${version.planVersion}?`
    );

    if (!confirmed) return;

    setRequestingPlanId(plan.id);
    setActionError(null);
    setActionSuccess(null);

    try {
      const requestType =
        data.subscription === null
          ? "NEW"
          : "UPGRADE";

      const result = await app.billing.requestSubscription({
        planId: plan.id,
        planVersion: version.planVersion,
        requestType,
        subscriptionId: data.subscription?.id,
      });

      const requestId = result.request?.id;

      if (!requestId) {
        throw new Error(
          "The subscription request was submitted, but the backend did not return a request ID."
        );
      }

      setActionSuccess(
        `Subscription request submitted successfully. Request ID: ${requestId}`
      );

      setActiveSection("activity");

      await reload();

      navigate(
        `/business/billing/payment?requestId=${encodeURIComponent(
          requestId
        )}&planId=${encodeURIComponent(
          plan.id
        )}&planVersion=${encodeURIComponent(
          String(version.planVersion)
        )}`
      );
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "Unable to submit subscription request."
      );
    } finally {
      setRequestingPlanId(null);
    }
  },
  [app, data.subscription, reload, navigate]
);

  const renderSection = () => {
    switch (activeSection) {
      case "overview":
        return <OverviewSection data={data} />;

      case "plans":
        return (
          <PlansSection
            data={data}
            onRequest={handlePlanRequest}
            requestingPlanId={requestingPlanId}
          />
        );

      case "subscriptions":
        return <SubscriptionsSection data={data} />;

      case "entitlements":
        return <EntitlementsSection data={data} />;

      case "invoices":
        return <InvoicesSection data={data} />;

      case "activity":
        return <ActivitySection data={data} />;

      default:
        return <OverviewSection data={data} />;
    }
  };

  return (
    <div className="min-h-screen space-y-6 pb-10">
      {/* PAGE HEADER */}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <span>Business Administration</span>
            <ChevronRight size={14} />
            <span>Billing</span>
          </div>

          <h1 className="mt-2 text-3xl font-bold">
            Billing Management
          </h1>

          <p className="mt-2 text-sm text-gray-400">
            Manage subscription plans, business entitlements, invoices and device licensing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-2 text-xs text-gray-400">
            <Database
              size={14}
              className="text-teal-400"
            />
            Local billing data
          </div>

          <GlassButton
            variant="secondary"
            disabled={status === "loading"}
            onClick={() => {
              void reload();
            }}
          >
            {status === "loading" ? (
              <Loader2
                size={16}
                className="mr-2 inline animate-spin"
              />
            ) : (
              <RefreshCw
                size={16}
                className="mr-2 inline"
              />
            )}

            Refresh
          </GlassButton>
        </div>
      </div>

      {/* DATA STATUS */}

      {status === "success" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-emerald-400">
            <CheckCircle2 size={15} />
            Billing records loaded from local storage
          </div>

          <span className="text-xs text-gray-500">
            Last loaded: {formatDateTime(lastLoadedAt)}
          </span>
        </div>
      )}

      {status === "loading" && (
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-gray-400">
          <Loader2
            size={17}
            className="animate-spin text-teal-400"
          />
          Loading local billing records...
        </div>
      )}

      {status === "error" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle
              size={19}
              className="mt-0.5 text-red-400"
            />

            <div>
              <p className="text-sm font-medium text-red-400">
                Unable to load billing information
              </p>

              <p className="mt-1 text-xs text-gray-400">
                {error}
              </p>
            </div>
          </div>

          <GlassButton
            variant="secondary"
            onClick={() => {
              void reload();
            }}
          >
            <RefreshCw
              size={15}
              className="mr-2 inline"
            />
            Retry
          </GlassButton>
        </div>
      )}

      {/* ACTION FEEDBACK */}

      {actionError && (
        <div className="flex items-start gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-4">
          <AlertCircle
            size={18}
            className="text-red-400"
          />

          <div>
            <p className="text-sm font-medium text-red-400">
              Subscription request failed
            </p>

            <p className="mt-1 text-xs text-gray-400">
              {actionError}
            </p>
          </div>
        </div>
      )}

      {actionSuccess && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <CheckCircle2
            size={18}
            className="text-emerald-400"
          />

          <div>
            <p className="text-sm font-medium text-emerald-400">
              Subscription request submitted
            </p>

            <p className="mt-1 break-all text-xs text-gray-400">
              {actionSuccess}
            </p>
          </div>
        </div>
      )}

      {/* NAVIGATION */}

      <GlassCard className="p-2">
        <div className="flex gap-2 overflow-x-auto">
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setActionError(null);
                  setActionSuccess(null);
                }}
                className={`
                  flex items-center gap-2
                  whitespace-nowrap
                  rounded-xl
                  px-4 py-3
                  text-sm
                  transition-all
                  ${
                    active
                      ? "bg-teal-500/15 text-teal-400"
                      : "text-gray-400 hover:bg-white/5 hover:text-white"
                  }
                `}
              >
                <Icon size={17} />
                {item.label}
              </button>
            );
          })}
        </div>
      </GlassCard>

      {/* ACTIVE SECTION */}

      <div key={activeSection}>
        {renderSection()}
      </div>
    </div>
  );
}