
import { BillingRepositoryRegistry } from "./billingRepositoryRegistry.js";

import { BillingActivationService } from "./service/billing-activation.service.js";
import { BillingDeviceService } from "./service/billing-device.service.js";
import { BillingEntitlementService } from "./service/billing-entitlement.service.js";
import { BillingLeaseService } from "./service/billing-lease.service.js";
import { BillingPlanService } from "./service/billing-plan.service.js";
import { BillingSubscriptionService } from "./service/billing-subscription.service.js";
import { BillingSyncService } from "./service/billing-sync.service.js";
import { BillingPaymentService } from "./service/billing-payment.service.js";
import { BillingProviderService } from "./service/billing-provider.service.js";
import { SubscriptionCheckoutService } from "./service/billing-subscription-checkout.service.js";
import { BillingInvoiceService } from "./service/billing-invoice.service.js";

import { loadBillingLeaseConfig } from "./config/billingLease.config.js";

import { BillingProvider } from "../../infrastructure/postgresql/prisma/generated/enums.js";

import { BillingProviderRegistry } from "./providers/billingProviderRegistry.js";
import { PaystackAdapter } from "./providers/paystack/paystack.adapter.js";
import { BillingPaymentConfirmationService } from "./service/billing-payment-confirmation.service.js";


export class BillingServiceRegistry {
  readonly billingPlanService: BillingPlanService;
  readonly billingEntitlementService: BillingEntitlementService;
  readonly billingActivationService: BillingActivationService;
  readonly billingSubscriptionService: BillingSubscriptionService;
  readonly billingSyncService: BillingSyncService;
  readonly billingDevice: BillingDeviceService;
  readonly billingLease: BillingLeaseService;
  readonly billingPayment: BillingPaymentService;
  readonly billingProviderRegistry: BillingProviderRegistry;
  readonly billingProvider: BillingProviderService;
  readonly billingInvoiceService: BillingInvoiceService;
  readonly subscriptionCheckoutService: SubscriptionCheckoutService;
  readonly billingPaymentConfirmationService: BillingPaymentConfirmationService;
  constructor(
    private readonly repositories: BillingRepositoryRegistry
  ) {
    this.billingPlanService = new BillingPlanService(
      this.repositories.billingPlan
    );

    this.billingEntitlementService = new BillingEntitlementService(
      this.repositories.billingEntitlementOveride,
      this.repositories.billingEntitlement
    );

    this.billingLease = new BillingLeaseService(
      loadBillingLeaseConfig()
    );

    this.billingActivationService = new BillingActivationService(
      this.billingEntitlementService,
      this.billingLease
    );

    this.billingSubscriptionService = new BillingSubscriptionService(
      this.billingEntitlementService
    );

    this.billingDevice = new BillingDeviceService();

    this.billingSyncService = new BillingSyncService();

    this.billingPayment = new BillingPaymentService();

    // Register every payment provider here.
    this.billingProviderRegistry = new BillingProviderRegistry({
      [BillingProvider.PAYSTACK]: new PaystackAdapter(
        process.env.PAYSTACK_SECRET_KEY ?? ""
      ),

      // Add additional adapters here when implemented.
      // [BillingProvider.FLUTTERWAVE]: new FlutterwaveAdapter(
      //   process.env.FLUTTERWAVE_SECRET_KEY ?? ""
      // ),
    });

    this.billingProvider = new BillingProviderService(
      this.billingProviderRegistry
    );
    this.billingInvoiceService = 
      new BillingInvoiceService()

    const callbackUrl =
      process.env.BILLING_PAYMENT_CALLBACK_URL;

    if (!callbackUrl) {
      throw new Error(
        "BILLING_PAYMENT_CALLBACK_URL must be configured",
      );
    }

    this.subscriptionCheckoutService =
      new SubscriptionCheckoutService(
        this.billingInvoiceService,
        this.billingPayment,
        this.billingProvider,
        callbackUrl,
      );

    this.billingPaymentConfirmationService =
      new BillingPaymentConfirmationService(
        this.billingProvider,
        this.billingEntitlementService,
        this.billingLease
      );
  }
}
