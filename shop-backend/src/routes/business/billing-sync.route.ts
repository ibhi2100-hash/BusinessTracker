import { Router } from "express";
import { authenticateBusiness } from "../../middlwares/business/business-auth.middleware.js";
import { BillingSyncController } from "../../modules/billing/controllers/billing-sync.controller.js";

export function createBillingSyncRoute(
    controller: BillingSyncController,
): Router {
    const router = Router();


    router.post(
        "/sync",
        authenticateBusiness,
        controller.synchronize.bind(controller)
    );

    router.post(
        "/sync/acknowledge",
        authenticateBusiness,
        controller.acknowledge.bind(controller)
    );

    return router;
}
