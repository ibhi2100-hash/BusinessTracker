
import type {
  Request,
  Response,
} from "express";

import {
  BillingSyncService,
} from "../service/billing-sync.service.js";

import type { AuthUser } from
  "../../../types/auth-user.js";

export class BillingSyncController {
  constructor(
    private readonly billingSyncService: BillingSyncService
  ) {}

  private getAuth(req: Request): {
    userId: string;
    businessId: string;
  } {
    const auth = req.user as AuthUser | undefined;

    if (!auth?.id || !auth?.businessId) {
      throw new Error("Business authentication required.");
    }

    return {
      userId: auth.id,
      businessId: auth.businessId,
    };
  }

  async synchronize(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);

      const { deviceId, cursor } = req.body;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim()
      ) {
        return res.status(400).json({
          message: "Device ID is required.",
        });
      }

      if (
        cursor !== null &&
        cursor !== undefined &&
        typeof cursor !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid synchronization cursor.",
        });
      }

      const result =
        await this.billingSyncService.synchronize({
          businessId: auth.businessId,
          userId: auth.userId,
          deviceId: deviceId.trim(),
          cursor: cursor ?? null,
        });

      return res.status(200).json(result);

    } catch (error) {
      return this.handleError(res, error);
    }
  }

  async acknowledge(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(req);

      const { deviceId, cursor } = req.body;

      if (
        typeof deviceId !== "string" ||
        !deviceId.trim() ||
        typeof cursor !== "string"
      ) {
        return res.status(400).json({
          message: "Device ID and cursor are required.",
        });
      }

      const result =
        await this.billingSyncService.acknowledge({
          businessId: auth.businessId,
          deviceId: deviceId.trim(),
          cursor,
        });

      return res.status(200).json({
        message: "Billing synchronization acknowledged.",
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
    console.error("[BILLING SYNC CONTROLLER ERROR]", error);

    const message =
      error instanceof Error
        ? error.message
        : "Billing synchronization failed.";

    const status =
      message.includes("not found") ? 404 :
      message.includes("not active") ||
      message.includes("not registered") ? 403 :
      message.includes("authentication") ? 401 :
      400;

    return res.status(status).json({ message });
  }
}
