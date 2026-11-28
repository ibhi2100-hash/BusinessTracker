
import type {
  Request,
  Response,
} from "express";

import {
  BillingSyncService,
} from "../service/billing-sync.service.js";

/**
 * Expected authentication middleware contract.
 *
 * Your authentication middleware must populate res.locals.auth.
 * Do not accept businessId or userId from the request body.
 */
type AuthContext = {
  userId: string;
  businessId: string;
};

export class BillingSyncController {
  constructor(
    private readonly billingSyncService: BillingSyncService
  ) {}

  private getAuth(res: Response): AuthContext {
    const auth = res.locals.auth as AuthContext | undefined;

    if (!auth?.userId || !auth?.businessId) {
      throw new Error("Business authentication required.");
    }

    return auth;
  }

  /* ---------------------------------------------------------------------- */
  /* SYNCHRONIZE                                                             */
  /* ---------------------------------------------------------------------- */

  /**
   * POST /business/billing/sync
   *
   * First request:
   * cursor = null
   *
   * Subsequent requests:
   * cursor = previously received cursor
   */
  async synchronize(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(res);

      const {
        deviceId,
        cursor,
      } = req.body;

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
          deviceId,
          cursor: cursor ?? null,
        });

      return res.status(200).json(result);
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* ACKNOWLEDGE                                                             */
  /* ---------------------------------------------------------------------- */

  /**
   * POST /business/billing/sync/acknowledge
   *
   * Called only after successful local SQLite commit.
   */
  async acknowledge(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const auth = this.getAuth(res);

      const {
        deviceId,
        cursor,
      } = req.body;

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
          deviceId,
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
