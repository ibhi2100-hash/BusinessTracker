
import { useCallback } from "react";

import { useApplication } from "../../Biztru/services/ApplicationService/ApplicationContext"; 
import { useLiveQuery } from "../useLiveQuery"; 

import type { BillingInvoiceRecord } from "../../Biztru/services/ApplicationService/API/billing/billingplanApi"; 

export function useLiveBillingInvoices(
  businessId: string | null
) {
  const app = useApplication();

  const query = useCallback(
    async (): Promise<BillingInvoiceRecord[]> => {
      if (!businessId) return [];

      return app.billing.getInvoices();
    },
    [
      app,
      businessId
    ]
  );

  return useLiveQuery<BillingInvoiceRecord[]>(
    [
      "billing",
      "invoices",
      businessId ?? "no-business",
      ],
    query,
    []
  );
}
