import { BillingRepositoryRegistry } from "./billingRepositoryRegistry.js";
import { BillingDeviceService } from "./service/billing-device.service.js";
import { BillingEntitlementService } from "./service/billing-entitlement.service.js";
import { BillingPlanService } from "./service/billing-plan.service.js";
import { BillingSubscriptionService } from "./service/billing-subscription.service.js";
import { BillingSyncService } from "./service/billing-sync.service.js";

export class BillingServiceRegistry {
    readonly billingPlanService: BillingPlanService
    readonly billingEntitlementService: BillingEntitlementService;
    readonly billingSubscriptionService: BillingSubscriptionService;
    readonly billingSyncService: BillingSyncService;
    readonly billingDevice: BillingDeviceService;
    constructor(
        private readonly repositories: BillingRepositoryRegistry
    ){
        this.billingPlanService = 
            new BillingPlanService(
                this.repositories.billingPlan
            )
        this.billingEntitlementService =
            new BillingEntitlementService(
                this.repositories.billingEntitlementOveride,
                this.repositories.billingEntitlement
            );

        this.billingSubscriptionService = 
            new BillingSubscriptionService(
               this.billingEntitlementService
            )

        this.billingDevice = 
            new BillingDeviceService();

        this.billingSyncService = 
            new BillingSyncService();
    }
}