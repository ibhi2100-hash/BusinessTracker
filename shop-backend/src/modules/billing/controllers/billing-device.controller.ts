
import type {
  Request,
  Response,
} from "express";

import {
  BillingDeviceService,
} from "../service/billing-device.service.js";

/* -------------------------------------------------------------------------- */
/* AUTH CONTEXT                                                               */
/* -------------------------------------------------------------------------- */

type AuthContext = {
  userId: string;
  businessId: string;
  branchId: string | null;
};

export class BillingDeviceController {
  constructor(
    private readonly billingDeviceService: BillingDeviceService
  ) {}

  /* ---------------------------------------------------------------------- */
  /* AUTHENTICATION                                                          */
  /* ---------------------------------------------------------------------- */

  private getAuth(req: Request): AuthContext {
    const user = req.user;

    if (!user?.id || !user?.businessId) {
      throw new Error("Business authentication required.");
    }

    return {
      userId: user.id,
      businessId: user.businessId,
      branchId: user.branchId ?? null,
    };
  }

  /* ---------------------------------------------------------------------- */
  /* REGISTER DEVICE                                                         */
  /* ---------------------------------------------------------------------- */

  /**
   * POST /business/billing/devices/register
   */
  async register(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);

      const {
        deviceId,
        fingerprint,
        name,
      } = req.body ?? {};

      if (
        typeof fingerprint !== "string" ||
        !fingerprint.trim() ||
        typeof name !== "string" ||
        !name.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Device fingerprint and name are required.",
        });
      }

      if (
        deviceId !== undefined &&
        (
          typeof deviceId !== "string" ||
          !deviceId.trim()
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid device ID.",
        });
      }

      const device =
        await this.billingDeviceService.registerDevice({
          businessId: auth.businessId,
          userId: auth.userId,
          deviceId,
          fingerprint: fingerprint.trim(),
          name: name.trim(),
          branchId: auth.branchId,
        });

      return res.status(201).json({
        success: true,
        message: "Device registered successfully.",
        device,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* LIST DEVICES                                                            */
  /* ---------------------------------------------------------------------- */

  /**
   * GET /business/billing/devices
   */
  async list(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);

      const devices =
        await this.billingDeviceService.getBusinessDevices(
          auth.businessId
        );

      return res.status(200).json({
        success: true,
        devices,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* GET DEVICE                                                              */
  /* ---------------------------------------------------------------------- */

  /**
   * GET /business/billing/devices/:deviceId
   */
  async get(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);
      const deviceId = req.params.deviceId;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid device ID.",
        });
      }

      const device =
        await this.billingDeviceService.getDevice(
          auth.businessId,
          deviceId
        );

      return res.status(200).json({
        success: true,
        device,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* ISSUE LEASE                                                             */
  /* ---------------------------------------------------------------------- */

  /**
   * POST /business/billing/devices/:deviceId/lease
   */
  async issueLease(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);
      const deviceId = req.params.deviceId;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid device ID.",
        });
      }

      const result =
        await this.billingDeviceService.issueLease(
          auth.businessId,
          deviceId
        );

      return res.status(201).json({
        success: true,
        message: "Device lease issued successfully.",
        ...result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* RENEW LEASE                                                             */
  /* ---------------------------------------------------------------------- */

  /**
   * POST /business/billing/devices/:deviceId/lease/renew
   */
  async renewLease(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);
      const deviceId = req.params.deviceId;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid device ID.",
        });
      }

      const result =
        await this.billingDeviceService.renewLease(
          auth.businessId,
          deviceId
        );

      return res.status(200).json({
        success: true,
        message: "Device lease renewed successfully.",
        ...result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* REVOKE DEVICE                                                           */
  /* ---------------------------------------------------------------------- */

  /**
   * POST /business/billing/devices/:deviceId/revoke
   */
  async revoke(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);
      const deviceId = req.params.deviceId;
      const { reason } = req.body ?? {};

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim() ||
        typeof reason !== "string" ||
        !reason.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Device ID and revocation reason are required.",
        });
      }

      const result =
        await this.billingDeviceService.revokeDevice(
          auth.businessId,
          deviceId,
          reason.trim()
        );

      return res.status(200).json({
        success: true,
        message: "Device revoked successfully.",
        ...result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* BLOCK DEVICE                                                            */
  /* ---------------------------------------------------------------------- */

  /**
   * POST /business/billing/devices/:deviceId/block
   */
  async block(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);
      const deviceId = req.params.deviceId;
      const { reason } = req.body ?? {};

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim() ||
        typeof reason !== "string" ||
        !reason.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Device ID and blocking reason are required.",
        });
      }

      const result =
        await this.billingDeviceService.blockDevice(
          auth.businessId,
          deviceId,
          reason.trim()
        );

      return res.status(200).json({
        success: true,
        message: "Device blocked successfully.",
        ...result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* ERROR HANDLING                                                          */
  /* ---------------------------------------------------------------------- */

  private handleError(
    res: Response,
    error: unknown
  ): Response {
    const message =
      error instanceof Error
        ? error.message
        : "Device operation failed.";

    const normalizedMessage = message.toLowerCase();

    let status = 500;

    if (
      normalizedMessage.includes("authentication required") ||
      normalizedMessage.includes("unauthorized")
    ) {
      status = 401;
    } else if (
      normalizedMessage.includes("not found")
    ) {
      status = 404;
    } else if (
      normalizedMessage.includes("not active") ||
      normalizedMessage.includes("revoked") ||
      normalizedMessage.includes("blocked") ||
      normalizedMessage.includes("forbidden")
    ) {
      status = 403;
    } else if (
      normalizedMessage.includes("required") ||
      normalizedMessage.includes("invalid") ||
      normalizedMessage.includes("already exists") ||
      normalizedMessage.includes("must ")
    ) {
      status = 400;
    }

    if (status === 500) {
      console.error("[BILLING DEVICE CONTROLLER ERROR]", error);
    }

    return res.status(status).json({
      success: false,
      message:
        status === 500
          ? "An internal error occurred during the device operation."
          : message,
    });
  }
}
