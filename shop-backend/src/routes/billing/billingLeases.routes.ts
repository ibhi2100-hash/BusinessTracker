
import { Router, type Request, type Response } from "express";

import { BillingLeaseController } from
  "../../modules/billing/controllers/billing-lease.controller.js";

import { authenticateBusiness } from
  "../../middlwares/business/business-auth.middleware.js";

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
/* BUSINESS BILLING LEASE ROUTES                                              */
/* Mount: /business/billing                                                   */
/* -------------------------------------------------------------------------- */

export function createBusinessBillingLeaseRoutes(
  controller: BillingLeaseController
): Router {
  const router = Router();

  // Issue a signed lease to a device.
  router.post(
    "/leases",
    authenticateBusiness,
    controllerAction(
      controller.issue.bind(controller)
    )
  );

  // Revoke a lease belonging to the authenticated business.
  router.post(
    "/leases/:leaseId/revoke",
    authenticateBusiness,
    controllerAction(
      controller.revoke.bind(controller)
    )
  );

  return router;
}
