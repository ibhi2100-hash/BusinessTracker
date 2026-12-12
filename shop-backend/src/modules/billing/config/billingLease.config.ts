
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";

import type { LeaseConfig } from "../service/billing-lease.service.js";

function resolveKeyPath(path: string): string {
  return isAbsolute(path)
    ? path
    : resolve(process.cwd(), path);
}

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
    leaseDurationHours <= 0 ||
    !Number.isFinite(gracePeriodHours) ||
    gracePeriodHours < 0
  ) {
    throw new Error(
      "Invalid billing lease duration environment variables",
    );
  }

  const resolvedPrivateKeyPath =
    resolveKeyPath(privateKeyPath);

  const resolvedPublicKeyPath =
    resolveKeyPath(publicKeyPath);

  try {
    return {
      privateKeyPem: readFileSync(
        resolvedPrivateKeyPath,
        "utf8",
      ),

      publicKeyPem: readFileSync(
        resolvedPublicKeyPath,
        "utf8",
      ),

      keyId,
      leaseDurationHours,
      gracePeriodHours,
    };
  } catch (error) {
    throw new Error(
      `Failed to load billing lease keys. ` +
      `Private key: ${resolvedPrivateKeyPath}. ` +
      `Public key: ${resolvedPublicKeyPath}.`,
      { cause: error },
    );
  }
}
