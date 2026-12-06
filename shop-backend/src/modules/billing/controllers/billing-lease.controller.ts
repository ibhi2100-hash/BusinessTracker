
import type { Request, Response } from "express";

import { BillingLeaseService } from "../service/billing-lease.service.js";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    businessId?: string;
  };
}

export class BillingLeaseController {
  constructor(
    private readonly leaseService: BillingLeaseService
  ) {}

  /**
   * POST /business/billing/leases
   *
   * Issue a signed subscription lease to a business device.
   */
  async issue(
    req: AuthenticatedRequest,
    res: Response
  ): Promise<Response> {
    try {
      const businessId = req.user?.businessId;

      if (!businessId) {
        return res.status(400).json({
          message: "Business context is required",
        });
      }

      const {
        subscriptionId,
        deviceId,
        branchId,
      } = req.body;

      if (
        typeof subscriptionId !== "string" ||
        typeof deviceId !== "string"
      ) {
        return res.status(400).json({
          message: "Subscription ID and device ID are required",
        });
      }

      if (
        branchId !== undefined &&
        branchId !== null &&
        typeof branchId !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid branch ID",
        });
      }

      const lease = await this.leaseService.issue({
        businessId,
        subscriptionId,
        deviceId,
        branchId: branchId ?? undefined,
      });

      return res.status(201).json({
        message: "Device lease issued successfully",
        lease: {
          id: lease.id,
          businessId: lease.businessId,
          subscriptionId: lease.subscriptionId,
          deviceId: lease.deviceId,
          branchId: lease.branchId,
          issuedAt: lease.issuedAt,
          expiresAt: lease.expiresAt,
          gracePeriodEnd: lease.gracePeriodEnd,
          status: lease.status,
          entitlementSnapshot: lease.entitlementSnapshot,
          signedToken: lease.signedToken,
        },
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  /**
   * POST /business/billing/leases/:leaseId/revoke
   *
   * Revoke a lease belonging to the authenticated business.
   */
  async revoke(
    req: AuthenticatedRequest,
    res: Response
  ): Promise<Response> {
    try {
      const businessId = req.user?.businessId;

      if (!businessId) {
        return res.status(400).json({
          message: "Business context is required",
        });
      }

      const leaseId = req.params.leaseId;

      if (typeof leaseId !== "string") {
        return res.status(400).json({
          message: "Invalid lease ID",
        });
      }

      const lease = await this.leaseService.revokeForBusiness(
        leaseId,
        businessId,
        String(req.body.reason ?? "Revoked by business administrator")
      );

      return res.status(200).json({
        message: "Device lease revoked successfully",
        lease,
      });
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  private handleError(
    res: Response,
    error: unknown
  ): Response {
    return res.status(400).json({
      message:
        error instanceof Error
          ? error.message
          : "Lease operation failed",
    });
  }
}
