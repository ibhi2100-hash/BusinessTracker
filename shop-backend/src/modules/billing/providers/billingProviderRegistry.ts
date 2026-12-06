import { BillingProvider } from "../../../infrastructure/postgresql/prisma/generated/enums.js";

import type {
  BillingProviderAdapter,
} from "./billingProvider.types.js";

export class BillingProviderRegistry {
  private readonly adapters: Map<
    BillingProvider,
    BillingProviderAdapter
  >;

  constructor(
    adapters: Partial<Record<BillingProvider, BillingProviderAdapter>>
  ) {
    this.adapters = new Map();

    for (const [provider, adapter] of Object.entries(adapters)) {
      if (!adapter) continue;

      this.adapters.set(
        provider as BillingProvider,
        adapter
      );
    }
  }

  get(provider: BillingProvider): BillingProviderAdapter {
    const adapter = this.adapters.get(provider);

    if (!adapter) {
      throw new Error(
        `Billing provider ${provider} is not configured`
      );
    }

    return adapter;
  }

  has(provider: BillingProvider): boolean {
    return this.adapters.has(provider);
  }
}