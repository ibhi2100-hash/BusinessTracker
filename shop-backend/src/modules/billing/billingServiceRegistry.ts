
import { BillingRepositoryRegistry } from "./billingRepositoryRegistry.js";

import { BillingActivationService } from "./service/billing-activation.service.js";
import { BillingDeviceService } from "./service/billing-device.service.js";
import { BillingEntitlementService } from "./service/billing-entitlement.service.js";
import { BillingLeaseService } from "./service/billing-lease.service.js";
import { BillingPlanService } from "./service/billing-plan.service.js";
import { BillingSubscriptionService } from "./service/billing-subscription.service.js";
import { BillingSyncService } from "./service/billing-sync.service.js";

import {
  loadBillingLeaseConfig,
} from "./config/billingLease.config.js";

export class BillingServiceRegistry {
  readonly billingPlanService: BillingPlanService;

  readonly billingEntitlementService: BillingEntitlementService;

  readonly billingActivationService: BillingActivationService;

  readonly billingSubscriptionService: BillingSubscriptionService;

  readonly billingSyncService: BillingSyncService;

  readonly billingDevice: BillingDeviceService;

  readonly billingLease: BillingLeaseService;

  constructor(
    private readonly repositories: BillingRepositoryRegistry
  ) {
    this.billingPlanService =
      new BillingPlanService(
        this.repositories.billingPlan
      );

    this.billingEntitlementService =
      new BillingEntitlementService(
        this.repositories.billingEntitlementOveride,
        this.repositories.billingEntitlement
      );

    // Load signing configuration and inject it into the lease service.
    this.billingLease =
      new BillingLeaseService(
        loadBillingLeaseConfig()
      );

    this.billingActivationService =
      new BillingActivationService(
        this.billingEntitlementService,
        this.billingLease
      );

    this.billingSubscriptionService =
      new BillingSubscriptionService(
        this.billingEntitlementService
      );

    this.billingDevice =
      new BillingDeviceService();

    this.billingSyncService =
      new BillingSyncService();
  }
}
