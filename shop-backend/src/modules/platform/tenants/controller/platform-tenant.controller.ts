import type { Request, Response } from "express";
import { PlatformTenantService } from "../service/platform-tenant.service.js"

type AuthenticatedPlatformRequest = Request & {
  platformUserId?: string;
  user?: { id?: string };
  platformUser?: { id?: string };
};

export class PlatformTenantController {
  constructor(private readonly tenantService: PlatformTenantService) {}

  private businessId(req: Request): string {
    const businessId = req.params.businessId;

    if (typeof businessId !== "string" || businessId.trim() === "") {
      throw new Error("Business ID is required.");
    }

    return businessId;
  }

  private context(req: AuthenticatedPlatformRequest): {
    actorPlatformUserId: string;
  } {
    const actorPlatformUserId =
      req.platformUserId ?? req.platformUser?.id ?? req.user?.id;

    if (!actorPlatformUserId) {
      throw new Error("Platform user ID is required.");
    }

    return { actorPlatformUserId };
  }

  private async execute(
    res: Response,
    operation: () => Promise<unknown>,
    statusCode = 200,
  ) {
    try {
      const data = await operation();
      return res.status(statusCode).json({ success: true, data });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unexpected server error.";

      const status =
        message === "Tenant not found." ? 404 :
        message.includes("already") ||
        message.includes("cannot be reactivated") ||
        message.includes("does not belong") ? 409 :
        message.includes("required") ||
        message.includes("exceed") ||
        message.includes("positive integer") ||
        message.includes("between 1 and 100") ? 400 :
        500;

      return res.status(status).json({
        success: false,
        message: status === 500 ? "Unable to complete tenant operation." : message,
      });
    }
  }

  list = async (req: Request, res: Response): Promise<Response> => {
    return this.execute(res, () =>
      this.tenantService.listTenants({
        ...(typeof req.query.search === "string"
          ? { search: req.query.search }
          : {}),
        ...(typeof req.query.status === "string"
          ? {
              status: req.query.status as
                "ONBOARDING" | "ACTIVE" | "SUSPENDED",
            }
          : {}),
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 25,
        sortBy: typeof req.query.sortBy === "string"
          ? req.query.sortBy as "createdAt" | "name" | "updatedAt"
          : "createdAt",
        sortOrder: req.query.sortOrder === "asc" ? "asc" : "desc",
      }),
    );
  };

  getById = async (req: Request, res: Response): Promise<Response> => {
    return this.execute(res, () =>
      this.tenantService.getTenant(this.businessId(req)),
    );
  };

  branches = async (req: Request, res: Response): Promise<Response> => {
    return this.execute(res, () =>
      this.tenantService.getTenantBranches(this.businessId(req)),
    );
  };

  employees = async (req: Request, res: Response): Promise<Response> => {
    return this.execute(res, () =>
      this.tenantService.getTenantEmployees(this.businessId(req), {
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 25,
        ...(typeof req.query.branchId === "string"
          ? { branchId: req.query.branchId }
          : {}),
        ...(typeof req.query.employmentStatus === "string"
          ? {
              employmentStatus: req.query.employmentStatus as
                "INVITED" | "ACTIVE" | "SUSPENDED" | "REMOVED",
            }
          : {}),
        ...(typeof req.query.search === "string"
          ? { search: req.query.search }
          : {}),
      }),
    );
  };

  operationalOverview = async (
    req: Request,
    res: Response,
  ): Promise<Response> => {
    return this.execute(res, () =>
      this.tenantService.getTenantOperationalOverview(this.businessId(req)),
    );
  };

  suspend = async (
    req: AuthenticatedPlatformRequest,
    res: Response,
  ): Promise<Response> => {
    return this.execute(res, () =>
      this.tenantService.suspendTenant(this.businessId(req), {
        ...this.context(req),
        reason: req.body?.reason,
      }),
    );
  };

  reactivate = async (
    req: AuthenticatedPlatformRequest,
    res: Response,
  ): Promise<Response> => {
    return this.execute(res, () =>
      this.tenantService.reactivateTenant(this.businessId(req), {
        ...this.context(req),
        reason: req.body?.reason,
      }),
    );
  };
}