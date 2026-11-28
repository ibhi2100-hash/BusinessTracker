import { BillingServiceRegistry } from "./billingServiceRegistry.js";
import { BillingDeviceController } from "./controllers/billing-device.controller.js";
import { BillingPlanController } from "./controllers/billing-plan.controller.js";
import { BillingSubscriptionController } from "./controllers/billing-subscription.controller.js";
import { BillingSyncController } from "./controllers/billing-sync.controller.js";

export class BillingControllerRegistry {
    readonly billingPlanController: BillingPlanController
    readonly billingSubscriptionController: BillingSubscriptionController;
    readonly billingSyncController: BillingSyncController;
    readonly billingDeviceController: BillingDeviceController;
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
    }




}