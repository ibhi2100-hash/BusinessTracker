
import type {
  Request,
  Response,
} from "express";

import {
  BillingDeviceService,
} from "../service/billing-device.service.js";

type AuthContext = {
  userId: string;
  businessId: string;
};

export class BillingDeviceController {
  constructor(
    private readonly billingDeviceService: BillingDeviceService
  ) {}

  private getAuth(res: Response): AuthContext {
    const auth = res.locals.auth as AuthContext | undefined;

    if (!auth?.userId || !auth?.businessId) {
      throw new Error("Business authentication required.");
    }

    return auth;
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
      const auth = this.getAuth(res);

      const {
        deviceId,
        fingerprint,
        name,
        branchId,
      } = req.body;

      if (
        typeof fingerprint !== "string" ||
        !fingerprint.trim() ||
        typeof name !== "string" ||
        !name.trim()
      ) {
        return res.status(400).json({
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
          message: "Invalid device ID.",
        });
      }

      if (
        branchId !== undefined &&
        branchId !== null &&
        typeof branchId !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid branch ID.",
        });
      }

      const device =
        await this.billingDeviceService.registerDevice({
          businessId: auth.businessId,
          userId: auth.userId,
          deviceId,
          fingerprint,
          name,
          branchId: branchId ?? null,
        });

      return res.status(201).json({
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
      const auth = this.getAuth(res);

      const devices =
        await this.billingDeviceService.getBusinessDevices(
          auth.businessId
        );

      return res.status(200).json({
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
      const auth = this.getAuth(res);
      const deviceId = req.params.deviceId;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim()
      ) {
        return res.status(400).json({
          message: "Invalid device ID.",
        });
      }

      const device =
        await this.billingDeviceService.getDevice(
          auth.businessId,
          deviceId
        );

      return res.status(200).json({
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
   *
   * Issues a lease for an eligible device.
   */
  async issueLease(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(res);
      const deviceId = req.params.deviceId;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim()
      ) {
        return res.status(400).json({
          message: "Invalid device ID.",
        });
      }

      const result =
        await this.billingDeviceService.issueLease(
          auth.businessId,
          deviceId
        );

      return res.status(201).json({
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
      const auth = this.getAuth(res);
      const deviceId = req.params.deviceId;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim()
      ) {
        return res.status(400).json({
          message: "Invalid device ID.",
        });
      }

      const result =
        await this.billingDeviceService.renewLease(
          auth.businessId,
          deviceId
        );

      return res.status(200).json({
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
      const auth = this.getAuth(res);
      const deviceId = req.params.deviceId;

      const { reason } = req.body;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim() ||
        typeof reason !== "string" ||
        !reason.trim()
      ) {
        return res.status(400).json({
          message: "Device ID and revocation reason are required.",
        });
      }

      const result =
        await this.billingDeviceService.revokeDevice(
          auth.businessId,
          deviceId,
          reason
        );

      return res.status(200).json({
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
      const auth = this.getAuth(res);
      const deviceId = req.params.deviceId;

      const { reason } = req.body;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim() ||
        typeof reason !== "string" ||
        !reason.trim()
      ) {
        return res.status(400).json({
          message: "Device ID and blocking reason are required.",
        });
      }

      const result =
        await this.billingDeviceService.blockDevice(
          auth.businessId,
          deviceId,
          reason
        );

      return res.status(200).json({
        message: "Device blocked successfully.",
        ...result,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  private handleError(
    res: Response,
    error: unknown
  ): Response {
    const message =
      error instanceof Error
        ? error.message
        : "Device operation failed.";

    const status =
      message.includes("not found") ? 404 :
      message.includes("not active") ||
      message.includes("revoked") ||
      message.includes("blocked") ? 403 :
      message.includes("authentication") ? 401 :
      400;

    return res.status(status).json({ message });
  }
}
