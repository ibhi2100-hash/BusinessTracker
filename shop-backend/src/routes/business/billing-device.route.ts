
import { Router } from "express";

import { BillingDeviceController } from "../../modules/billing/controllers/billing-device.controller.js"; 
import { authenticateBusiness } from "../../middlwares/business/business-auth.middleware.js"; 

export function createBillingDeviceRoute(
    controller: BillingDeviceController,
): Router{
    const router = Router();


    router.post(
        "/devices/register",
        authenticateBusiness,
        controller.register.bind(controller)
    );

    router.get(
        "/devices/",
        authenticateBusiness,
        controller.list.bind(controller)
    );

    router.get(
        "/devices/:deviceId",
        authenticateBusiness,
        controller.get.bind(controller)
    );

    router.post(
        "/devices/:deviceId/lease",
        authenticateBusiness,
        controller.issueLease.bind(controller)
    );

    router.post(
        "/devices/:deviceId/lease/renew",
        authenticateBusiness,
        controller.renewLease.bind(controller)
    );

    router.post(
        "/devices/:deviceId/revoke",
        authenticateBusiness,
        controller.revoke.bind(controller)
    );

    router.post(
        "/devices/:deviceId/block",
        authenticateBusiness,
        controller.block.bind(controller)
    );

    return router;
}
