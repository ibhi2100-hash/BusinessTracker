
import { Router, type Request, type Response, type RequestHandler } from "express";

import { BillingPlanController } from
  "../../modules/billing/controllers/billing-plan.controller.js";

import { BillingSubscriptionController } from
  "../../modules/billing/controllers/billing-subscription.controller.js";

import { BillingEntitlementController } from
  "../../modules/billing/controllers/billing-entitlement.controller.js";

import { BillingActivationController } from
  "../../modules/billing/controllers/billing-activation.controller.js";

// These controllers should be created for device and lease operations.
import { BillingSyncController } from
  "../../modules/billing/controllers/billing-sync.controller.js";

import { BillingDeviceController } from
  "../../modules/billing/controllers/billing-device.controller.js";

import { createBusinessBillingPlanRoutes } from
  "../billing/billingPlansRoute.js";

import { authenticateBusiness } from
  "../../middlwares/business/business-auth.middleware.js";
import { BillingControllerRegistry } from "../../modules/billing/billingControllerRegistry.js";


/**
 * Adapts class controller methods to Express RequestHandlers.
 * This also forwards rejected promises to Express error handling.
 */
function controllerAction(
  action: (
    req: Request,
    res: Response
  ) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    void action(req, res).catch(next);
  };
}

export function createBusinessBillingRoutes(
  controllers: BillingControllerRegistry
): Router {
  const router = Router();

  // Published plan catalogue.
  router.use(
    "/",
    createBusinessBillingPlanRoutes(
      controllers.billingPlanController,
      authenticateBusiness
    )
  );


  // Current subscription.
  router.get(
    "/subscription",
    authenticateBusiness,
    controllerAction(
      controllers.billingSubscriptionController.current.bind(
        controllers.billingSubscriptionController
      )
    )
  );

  // Submit subscription or plan-change request.
  router.post(
    "/subscriptions/requests",
    authenticateBusiness,
    controllerAction(
      controllers.billingSubscriptionController.createRequest.bind(
        controllers.billingSubscriptionController
      )
    )
  );

  // Schedule subscription cancellation.
  router.post(
    "/subscriptions/:subscriptionId/cancel",
    authenticateBusiness,
    controllerAction(
      controllers.billingSubscriptionController.cancelAtPeriodEnd.bind(
        controllers.billingSubscriptionController
      )
    )
  );

  // Effective business entitlements.
  router.get(
    "/entitlements",
    authenticateBusiness,
    controllerAction(
      controllers.billingEntitlements.list.bind(
        controllers.billingEntitlements
      )
    )
  );

  router.get(
    "/entitlements/:key",
    authenticateBusiness,
    controllerAction(
      controllers.billingEntitlements.get.bind(
        controllers.billingEntitlements
      )
    )
  );

  // Business activation.
  router.post(
    "/activate",
    authenticateBusiness,
    controllerAction(
      controllers.billingActivation.activate.bind(
        controllers.billingActivation
      )
    )
  );

  return router;
}
