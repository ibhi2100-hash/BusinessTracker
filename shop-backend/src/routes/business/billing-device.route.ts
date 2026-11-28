
import { Router } from "express";

import { BillingDeviceController } from "../../modules/billing/controllers/billing-device.controller.js"; 
import { authenticateBusiness } from "../../middlwares/business/business-auth.middleware.js"; 

export function createBillingDeviceRoute(
    controller: BillingDeviceController,
): Router{
    const router = Router();


    router.post(
        "/register",
        authenticateBusiness,
        controller.register.bind(controller)
    );

    router.get(
        "/",
        authenticateBusiness,
        controller.list.bind(controller)
    );

    router.get(
        "/:deviceId",
        authenticateBusiness,
        controller.get.bind(controller)
    );

    router.post(
        "/:deviceId/lease",
        authenticateBusiness,
        controller.issueLease.bind(controller)
    );

    router.post(
        "/:deviceId/lease/renew",
        authenticateBusiness,
        controller.renewLease.bind(controller)
    );

    router.post(
        "/:deviceId/revoke",
        authenticateBusiness,
        controller.revoke.bind(controller)
    );

    router.post(
        "/:deviceId/block",
        authenticateBusiness,
        controller.block.bind(controller)
    );

    return router;
}
