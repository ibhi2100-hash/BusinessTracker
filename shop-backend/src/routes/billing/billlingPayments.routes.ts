
import { Router, type Request, type Response } from "express";

import { BillingPaymentController } from "../../modules/billing/controllers/billling-payment.controller.js";

import { authenticateBusiness } from
  "../../middlwares/business/business-auth.middleware.js";

/**
 * Adapts controller methods to Express RequestHandlers.
 */
function controllerAction(
  action: (
    req: Request,
    res: Response
  ) => Promise<unknown>
) {
  return (req: Request, res: Response, next: (error?: unknown) => void) => {
    void action(req, res).catch(next);
  };
}

/* -------------------------------------------------------------------------- */
/* BUSINESS BILLING PAYMENT ROUTES                                            */
/* Mount: /business/billing                                                   */
/* -------------------------------------------------------------------------- */

export function createBusinessBillingPaymentRoutes(
  controller: BillingPaymentController
): Router {
  const router = Router();

  // List all payments belonging to the authenticated business.
  router.get(
    "/payments",
    authenticateBusiness,
    controllerAction(
      controller.list.bind(controller)
    )
  );

  // Get one payment belonging to the authenticated business.
  router.get(
    "/payments/:paymentId",
    authenticateBusiness,
    controllerAction(
      controller.get.bind(controller)
    )
  );

  // Initialize a payment with the configured payment provider.
  router.post(
    "/payments/initialize",
    authenticateBusiness,
    controllerAction(
      controller.initiate.bind(controller)
    )
  );

  // Verify payment directly against the payment provider.
  router.post(
    "/payments/:paymentId/verify",
    authenticateBusiness,
    controllerAction(
      controller.verify.bind(controller)
    )
  );

  router.post(
    "/payments/verify",
    authenticateBusiness,
    controllerAction(
      controller.verifyByReference.bind(controller)
    )
  );

  return router;
}
