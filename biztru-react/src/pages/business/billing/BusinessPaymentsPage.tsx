
import { useCallback, useEffect, useState } from "react";

import {
  CreditCard,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";

import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

import type {
  BillingPaymentRecord,
} from "../../../Biztru/services/ApplicationService/API/billing/billingplanApi";

function formatMoney(amountMinor: string, currency: string) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
  }).format(Number(amountMinor) / 100);
}

function formatDate(timestamp: number | null) {
  if (timestamp === null) return "—";

  return new Date(timestamp).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function PaymentStatus({ status }: { status: string }) {
  const normalized = status.toUpperCase();

  if (normalized === "SUCCEEDED" || normalized === "SUCCESSFUL" ||
      normalized === "CONFIRMED") {
    return (
      <div className="flex items-center gap-2 text-emerald-400">
        <CheckCircle2 size={18} />
        {status}
      </div>
    );
  }

  if (normalized === "FAILED" || normalized === "REVERSED") {
    return (
      <div className="flex items-center gap-2 text-red-400">
        <XCircle size={18} />
        {status}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 text-amber-400">
      <Clock size={18} />
      {status}
    </div>
  );
}

export default function BusinessPaymentsPage() {
  const app = useApplication();

  const [payments, setPayments] = useState<BillingPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      setPayments(await app.billing.getPayments({}));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load payments"
      );
    } finally {
      setLoading(false);
    }
  }, [app]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Payment History</h1>
          <p className="mt-2 text-sm text-gray-400">
            View transactions recorded against your business account.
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
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      <GlassCard className="p-5">
        <div className="flex items-center gap-3">
          <CreditCard className="text-teal-400" size={22} />
          <h2 className="font-semibold">Transactions</h2>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-white/10 text-xs text-gray-500">
              <tr>
                <th className="py-4">Provider reference</th>
                <th>Provider</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <LoaderCircle className="mx-auto animate-spin text-teal-400" />
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-500">
                    No payment records available.
                  </td>
                </tr>
              ) : (
                payments.map((payment) => (
                  <tr key={payment.id} className="border-b border-white/5">
                    <td className="py-5 font-mono text-xs">
                      {payment.providerReference ?? payment.id}
                    </td>

                    <td>{payment.provider ?? "—"}</td>
                    <td>{payment.method ?? "—"}</td>

                    <td className="font-semibold">
                      {formatMoney(payment.amountMinor, payment.currency)}
                    </td>

                    <td>
                      <PaymentStatus status={payment.status} />
                    </td>

                    <td>
                      {formatDate(
                        payment.confirmedAt ??
                        payment.initiatedAt ??
                        payment.createdAt
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
