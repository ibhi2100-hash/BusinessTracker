
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";

import {
  CheckCircle2,
  XCircle,
  Clock,
  LoaderCircle,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

import { GlassCard } from "../../../components/ui/GlassCard";
import { GlassButton } from "../../../components/ui/GlassButton";

import { useApplication } from "../../../Biztru/services/ApplicationService/ApplicationContext";

type PaymentStatus =
  | "VERIFYING"
  | "SUCCEEDED"
  | "PENDING"
  | "FAILED"
  | "REQUIRES_RECONCILIATION";

type ApiRecord = Record<string, any>;

type NormalizedPaymentResult = {
  status: PaymentStatus;
  subscriptionStatus: string | null;
  paymentId: string | null;
  invoiceId: string | null;
  businessId: string | null;
  message: string | null;
  fullyActivated: boolean;
  raw: ApiRecord;
};

/**
 * Safely unwrap:
 *
 * Axios:
 * response.data.data
 *
 * API wrapper:
 * {
 *   success: true,
 *   message: "...",
 *   data: {
 *     success: true,
 *     payment: {...},
 *     invoice: {...},
 *     subscription: {...}
 *   }
 * }
 *
 * Already-unwrapped:
 * {
 *   success: true,
 *   payment: {...},
 *   invoice: {...},
 *   subscription: {...}
 * }
 */
function unwrapResponse(response: unknown): ApiRecord {
  let current: unknown = response;

  for (let i = 0; i < 4; i++) {
    if (
      !current ||
      typeof current !== "object" ||
      Array.isArray(current)
    ) {
      break;
    }

    const record = current as ApiRecord;

    if (
      record.payment ||
      record.subscription ||
      record.status ||
      record.verified !== undefined
    ) {
      return record;
    }

    if (
      record.data &&
      typeof record.data === "object"
    ) {
      current = record.data;
      continue;
    }

    return record;
  }

  return (
    current &&
    typeof current === "object"
      ? current as ApiRecord
      : {}
  );
}

/**
 * Normalize both the current backend response and the
 * previous verification response contract.
 */
function normalizePaymentResult(
  response: unknown,
): NormalizedPaymentResult {
  const root = unwrapResponse(response);

  const payment = root.payment ?? {};
  const invoice = root.invoice ?? {};
  const subscription = root.subscription ?? {};

  const paymentStatus = String(
    payment.status ?? root.providerStatus ?? ""
  ).toUpperCase();

  const invoiceStatus = String(
    invoice.status ?? ""
  ).toUpperCase();

  const subscriptionStatus = String(
    subscription.status ??
    root.subscriptionStatus ??
    ""
  ).toUpperCase();

  const amountDue = invoice.amountDueMinor;

  const invoiceFullyPaid =
    invoiceStatus === "PAID" &&
    (
      amountDue === undefined ||
      amountDue === null ||
      String(amountDue) === "0"
    );

  const paymentConfirmed =
    paymentStatus === "CONFIRMED" ||
    paymentStatus === "SUCCEEDED" ||
    root.status === "SUCCEEDED";

  const subscriptionActive =
    subscriptionStatus === "ACTIVE";

  /*
   * Current complete confirmation response:
   * payment CONFIRMED
   * invoice PAID
   * subscription ACTIVE
   */
  const fullyActivated =
    paymentConfirmed &&
    invoiceFullyPaid &&
    subscriptionActive;

  /*
   * Backward compatibility with the older API contract.
   * The old response may not contain invoice details.
   */
  const legacySucceeded =
    root.status === "SUCCEEDED" &&
    subscriptionActive &&
    !root.invoice &&
    !root.payment;

  let status: PaymentStatus = "PENDING";

  if (fullyActivated || legacySucceeded) {
    status = "SUCCEEDED";
  } else if (
    root.status === "FAILED" ||
    paymentStatus === "FAILED"
  ) {
    status = "FAILED";
  } else if (
    root.status === "REQUIRES_RECONCILIATION"
  ) {
    status = "REQUIRES_RECONCILIATION";
  } else if (
    paymentConfirmed &&
    (!invoiceFullyPaid || !subscriptionActive)
  ) {
    status = "PENDING";
  }

  return {
    status,
    subscriptionStatus: subscriptionStatus || null,
    paymentId: payment.id ?? root.paymentId ?? null,
    invoiceId: invoice.id ?? null,
    businessId: root.businessId ?? null,
    message: root.message ?? null,
    fullyActivated,
    raw: root,
  };
}

export default function BusinessPaymentCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const app = useApplication();

  const reference =
    params.get("reference") ??
    params.get("trxref");

  const [loading, setLoading] = useState(true);

  const [status, setStatus] =
    useState<PaymentStatus>("VERIFYING");

  const [error, setError] = useState("");

  const verificationInProgress = useRef(false);
  const mounted = useRef(false);
  const redirectStarted = useRef(false);

  const verifyPayment = useCallback(async () => {
    if (!reference) {
      setStatus("FAILED");
      setError("Payment reference is missing.");
      setLoading(false);
      return;
    }

    if (verificationInProgress.current) {
      return;
    }

    if (redirectStarted.current) {
      return;
    }

    verificationInProgress.current = true;

    try {
      setLoading(true);
      setError("");

      /*
       * Your BillingApi sends:
       *
       * POST /business/billing/payments/verify
       * { reference }
       *
       * The backend resolves the internal payment and executes
       * the complete confirmation transaction.
       */
      const response: unknown =
        await app.billing.verifyPayment(reference);

      if (!mounted.current) {
        return;
      }

      const result =
        normalizePaymentResult(response);

      setStatus(result.status);

      /*
       * The new backend response must prove all three:
       *
       * 1. Payment CONFIRMED
       * 2. Invoice PAID
       * 3. Subscription ACTIVE
       */
      if (result.fullyActivated) {
        redirectStarted.current = true;

        navigate(
          "/business/billing/subscription",
          {
            replace: true,
            state: {
              subscriptionActivated: true,
              paymentConfirmed: true,
              paymentId: result.paymentId,
              invoiceId: result.invoiceId,
              businessId: result.businessId,
              paymentReference: reference,
            },
          }
        );

        return;
      }

      /*
       * Backward-compatible legacy success response.
       */
      if (
        result.status === "SUCCEEDED" &&
        result.subscriptionStatus === "ACTIVE"
      ) {
        redirectStarted.current = true;

        navigate(
          "/business/billing/subscription",
          {
            replace: true,
            state: {
              subscriptionActivated: true,
              paymentConfirmed: true,
              paymentReference: reference,
            },
          }
        );

        return;
      }

      if (result.status === "FAILED") {
        setError(
          result.message ??
          "Your payment could not be completed."
        );
      } else if (
        result.status === "REQUIRES_RECONCILIATION"
      ) {
        setError(
          "Your payment requires additional processing. Please contact support if this status persists."
        );
      } else if (
        result.raw.payment?.status === "CONFIRMED" &&
        result.raw.invoice?.status !== "PAID"
      ) {
        setError(
          "Your payment was received, but invoice settlement is still pending. Please check again shortly."
        );
      } else if (
        result.raw.invoice?.status === "PAID" &&
        result.subscriptionStatus !== "ACTIVE"
      ) {
        setError(
          "Your invoice is paid. Your subscription activation is still being synchronized."
        );
      } else {
        setError(
          result.message ??
          "Your payment is still being confirmed. Please check again shortly."
        );
      }
    } catch (err) {
      if (!mounted.current) {
        return;
      }

      setStatus("PENDING");

      setError(
        err instanceof Error
          ? err.message
          : "Unable to verify payment."
      );
    } finally {
      verificationInProgress.current = false;

      if (mounted.current && !redirectStarted.current) {
        setLoading(false);
      }
    }
  }, [app, navigate, reference]);

  useEffect(() => {
    mounted.current = true;

    void verifyPayment();

    return () => {
      mounted.current = false;
    };
  }, [verifyPayment]);

  const isSuccessful = status === "SUCCEEDED";
  const isFailed = status === "FAILED";

  const requiresReconciliation =
    status === "REQUIRES_RECONCILIATION";

  return (
    <GlassCard className="mx-auto max-w-xl space-y-6 p-8 text-center">

      {/* STATUS ICON */}

      <div className="flex justify-center">
        {loading ? (
          <LoaderCircle
            size={42}
            className="animate-spin text-teal-400"
          />
        ) : isSuccessful ? (
          <CheckCircle2
            size={46}
            className="text-emerald-400"
          />
        ) : isFailed ? (
          <XCircle
            size={46}
            className="text-red-400"
          />
        ) : requiresReconciliation ? (
          <AlertCircle
            size={46}
            className="text-amber-400"
          />
        ) : (
          <Clock
            size={46}
            className="text-amber-400"
          />
        )}
      </div>

      {/* STATUS HEADING */}

      <div className="space-y-2">
        <h1 className="text-2xl font-bold">
          {loading
            ? "Verifying Payment"
            : isSuccessful
            ? "Payment Successful"
            : isFailed
            ? "Payment Failed"
            : requiresReconciliation
            ? "Payment Requires Attention"
            : "Payment Processing"}
        </h1>

        <p className="text-sm text-gray-400">
          {loading
            ? "Confirming your transaction and synchronizing your business subscription."
            : error ||
              "Your payment status is being synchronized with your business subscription."}
        </p>
      </div>

      {/* REFERENCE */}

      {reference && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left">
          <p className="text-xs text-gray-500">
            Payment reference
          </p>

          <p className="mt-1 break-all text-sm font-medium text-gray-200">
            {reference}
          </p>
        </div>
      )}

      {/* SUCCESS INFORMATION */}

      {isSuccessful && (
        <div className="space-y-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <div className="flex items-center justify-center gap-2 text-emerald-400">
            <CheckCircle2 size={18} />
            <span className="text-sm font-semibold">
              Subscription activated
            </span>
          </div>

          <p className="text-xs text-gray-400">
            Your invoice has been settled and your business subscription is active.
          </p>
        </div>
      )}

      {/* ACTIONS */}

      {!loading && (
        <div className="space-y-3">
          {!isFailed && !isSuccessful && (
            <GlassButton
              className="w-full"
              onClick={() => void verifyPayment()}
            >
              <RefreshCw size={16} className="mr-2" />
              Check Payment Again
            </GlassButton>
          )}

          {isSuccessful && (
            <GlassButton
              className="w-full"
              onClick={() =>
                navigate(
                  "/business/billing/subscription",
                  {
                    replace: true,
                    state: {
                      subscriptionActivated: true,
                      paymentConfirmed: true,
                      paymentReference: reference,
                    },
                  }
                )
              }
            >
              View Business Subscription
            </GlassButton>
          )}

          <GlassButton
            variant="secondary"
            className="w-full"
            onClick={() =>
              navigate("/business/billing/subscription")
            }
          >
            Return to Subscription
          </GlassButton>
        </div>
      )}

    </GlassCard>
  );
}
