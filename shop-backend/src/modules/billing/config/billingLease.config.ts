
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { LeaseConfig } from "../service/billing-lease.service.js";

export function loadBillingLeaseConfig(): LeaseConfig {
  const privateKeyPath =
    process.env.BILLING_LEASE_PRIVATE_KEY_PATH;

  const publicKeyPath =
    process.env.BILLING_LEASE_PUBLIC_KEY_PATH;

  const keyId =
    process.env.BILLING_LEASE_KEY_ID;

  if (!privateKeyPath || !publicKeyPath || !keyId) {
    throw new Error(
      "Billing lease environment configuration is incomplete",
    );
  }

  const leaseDurationHours = Number(
    process.env.BILLING_LEASE_DURATION_HOURS ?? 168,
  );

  const gracePeriodHours = Number(
    process.env.BILLING_LEASE_GRACE_PERIOD_HOURS ?? 72,
  );

  if (
    !Number.isFinite(leaseDurationHours) ||
    !Number.isFinite(gracePeriodHours)
  ) {
    throw new Error(
      "Invalid billing lease duration environment variables",
    );
  }

  return {
    privateKeyPem: readFileSync(
      resolve(process.cwd(), privateKeyPath),
      "utf8",
    ),

    publicKeyPem: readFileSync(
      resolve(process.cwd(), publicKeyPath),
      "utf8",
    ),

    keyId,
    leaseDurationHours,
    gracePeriodHours,
  };
}
