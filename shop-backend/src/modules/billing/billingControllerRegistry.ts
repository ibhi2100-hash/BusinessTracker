import { BillingServiceRegistry } from "./billingServiceRegistry.js";
import { BillingActivationController } from "./controllers/billing-activation.controller.js";
import { BillingDeviceController } from "./controllers/billing-device.controller.js";
import { BillingEntitlementController } from "./controllers/billing-entitlement.controller.js";
import { BillingLeaseController } from "./controllers/billing-lease.controller.js";
import { BillingPlanController } from "./controllers/billing-plan.controller.js";
import { BillingSubscriptionController } from "./controllers/billing-subscription.controller.js";
import { BillingSyncController } from "./controllers/billing-sync.controller.js";
import { BillingPaymentController } from "./controllers/billling-payment.controller.js";

export class BillingControllerRegistry {
    readonly billingPlanController: BillingPlanController
    readonly billingSubscriptionController: BillingSubscriptionController;
    readonly billingSyncController: BillingSyncController;
    readonly billingDeviceController: BillingDeviceController;
    readonly billingEntitlements: BillingEntitlementController;
    readonly billingActivation: BillingActivationController;
    readonly billingPaymentController: BillingPaymentController;
    readonly billingLeasesController: BillingLeaseController;

    constructor(
        private readonly services: BillingServiceRegistry
    ){
        this.billingPlanController = 
            new BillingPlanController(
                this.services.billingPlanService
            );

        this.billingSubscriptionController = 
            new BillingSubscriptionController(
                this.services.billingSubscriptionService
            )

        this.billingDeviceController =
            new BillingDeviceController(
                this.services.billingDevice
            );

        this.billingSyncController = 
            new BillingSyncController(
                this.services.billingSyncService
            )

        this.billingEntitlements = 
            new BillingEntitlementController(
                this.services.billingEntitlementService
            );

        this.billingActivation = 
            new BillingActivationController(
                this.services.billingActivationService
            );

        this.billingPaymentController = 
            new BillingPaymentController(
                this.services.billingPayment,
                this.services.billingProvider,
                this.services.subscriptionCheckoutService,
                this.services.billingPaymentConfirmationService
            );

        this.billingLeasesController = 
            new BillingLeaseController(
                this.services.billingLease
            );
    }




}