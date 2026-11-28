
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

export interface BusinessBillingControllers {
  plan: BillingPlanController;
  subscription: BillingSubscriptionController;
  entitlement: BillingEntitlementController;
  activation: BillingActivationController;
  sync: BillingSyncController;
  device: BillingDeviceController;
}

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
  controllers: BusinessBillingControllers
): Router {
  const router = Router();

  // Published plan catalogue.
  router.use(
    "/",
    createBusinessBillingPlanRoutes(
      controllers.plan,
      authenticateBusiness
    )
  );


  // Current subscription.
  router.get(
    "/subscription",
    authenticateBusiness,
    controllerAction(
      controllers.subscription.current.bind(
        controllers.subscription
      )
    )
  );

  // Submit subscription or plan-change request.
  router.post(
    "/subscriptions/requests",
    authenticateBusiness,
    controllerAction(
      controllers.subscription.createRequest.bind(
        controllers.subscription
      )
    )
  );

  // Schedule subscription cancellation.
  router.post(
    "/subscriptions/:subscriptionId/cancel",
    authenticateBusiness,
    controllerAction(
      controllers.subscription.cancelAtPeriodEnd.bind(
        controllers.subscription
      )
    )
  );

  // Effective business entitlements.
  router.get(
    "/entitlements",
    authenticateBusiness,
    controllerAction(
      controllers.entitlement.list.bind(
        controllers.entitlement
      )
    )
  );

  router.get(
    "/entitlements/:key",
    authenticateBusiness,
    controllerAction(
      controllers.entitlement.get.bind(
        controllers.entitlement
      )
    )
  );

  // Business activation.
  router.post(
    "/activate",
    authenticateBusiness,
    controllerAction(
      controllers.activation.activate.bind(
        controllers.activation
      )
    )
  );

  return router;
}
