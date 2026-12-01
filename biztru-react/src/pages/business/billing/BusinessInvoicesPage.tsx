
import { useCallback, useEffect, useState } from "react";

import {
  Receipt,
  CreditCard,
  Clock,
  RefreshCw,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";

import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

import type {
  BillingInvoiceRecord,
} from "../../../Biztru/services/ApplicationService/API/billing/billingplanApi";

function money(amountMinor: string, currency: string) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
  }).format(Number(amountMinor) / 100);
}

function formatDate(timestamp: number | null) {
  if (timestamp === null) return "—";

  return new Date(timestamp).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function InvoiceStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    DRAFT: "text-gray-400 bg-gray-500/10",
    OPEN: "text-blue-400 bg-blue-500/10",
    PAID: "text-emerald-400 bg-emerald-500/10",
    PARTIALLY_PAID: "text-amber-400 bg-amber-500/10",
    OVERDUE: "text-red-400 bg-red-500/10",
    VOID: "text-gray-500 bg-gray-500/10",
  };

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs ${
        styles[status] ?? "bg-white/5 text-gray-400"
      }`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

export default function BusinessInvoicesPage() {
  const app = useApplication();

  const [invoices, setInvoices] = useState<BillingInvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      setInvoices(await app.billing.getInvoices());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load invoices"
      );
    } finally {
      setLoading(false);
    }
  }, [app]);

  useEffect(() => {
    void load();
  }, [load]);

  const outstanding = invoices.reduce((sum, invoice) => {
    if (
      !["OPEN", "OVERDUE", "PARTIALLY_PAID"].includes(invoice.status)
    ) {
      return sum;
    }

    return sum + Number(invoice.amountDueMinor);
  }, 0);

  const paid = invoices.reduce(
    (sum, invoice) => sum + Number(invoice.amountPaidMinor),
    0
  );

  const currency = invoices[0]?.currency ?? "NGN";

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Invoices & Payments</h1>
          <p className="mt-2 text-sm text-gray-400">
            Review your business billing history and invoice balances.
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
          <AlertCircle size={17} className="shrink-0" />
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <GlassCard className="p-5">
          <Receipt className="text-teal-400" size={21} />
          <h3 className="mt-4 text-2xl font-bold">{invoices.length}</h3>
          <p className="mt-1 text-xs text-gray-400">Total invoices</p>
        </GlassCard>

        <GlassCard className="p-5">
          <CreditCard className="text-emerald-400" size={21} />
          <h3 className="mt-4 text-2xl font-bold">
            {money(String(paid), currency)}
          </h3>
          <p className="mt-1 text-xs text-gray-400">Recorded payments</p>
        </GlassCard>

        <GlassCard className="p-5">
          <Clock className="text-amber-400" size={21} />
          <h3 className="mt-4 text-2xl font-bold">
            {money(String(outstanding), currency)}
          </h3>
          <p className="mt-1 text-xs text-gray-400">Outstanding balances</p>
        </GlassCard>
      </div>

      <GlassCard className="p-5">
        <h2 className="text-lg font-semibold">Invoice History</h2>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="border-b border-white/10 text-xs text-gray-500">
              <tr>
                <th className="py-4">Invoice</th>
                <th>Issued</th>
                <th>Due</th>
                <th>Total</th>
                <th>Amount due</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <LoaderCircle className="mx-auto animate-spin text-teal-400" />
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-gray-500">
                    No invoices have been generated.
                  </td>
                </tr>
              ) : (
                invoices.map((invoice) => (
                  <tr key={invoice.id} className="border-b border-white/5">
                    <td className="py-5 font-medium">
                      {invoice.invoiceNumber}
                    </td>
                    <td>{formatDate(invoice.issuedAt)}</td>
                    <td>{formatDate(invoice.dueAt)}</td>
                    <td className="font-semibold">
                      {money(invoice.totalMinor, invoice.currency)}
                    </td>
                    <td>
                      {money(invoice.amountDueMinor, invoice.currency)}
                    </td>
                    <td>
                      <InvoiceStatusBadge status={invoice.status} />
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
