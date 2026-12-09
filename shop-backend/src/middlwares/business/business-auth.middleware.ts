
import type {
  Request,
  Response,
  NextFunction,
  RequestHandler,
} from "express";

import { TokenService } from
  "../../modules/auth/service/token.service.js";

import type { AuthUser } from
  "../../types/auth-user.js";

import { prisma } from
  "../../infrastructure/postgresql/prismaClient.js";

const tokenService = new TokenService();

interface AuthenticatedBusinessRequest extends Request {
  user?: AuthUser;
}

export const authenticateBusiness: RequestHandler = async (
  req: AuthenticatedBusinessRequest,
  res: Response,
  next: NextFunction
) => {
  try {

    // --------------------------------------------------
    // 1. VERIFY BEARER TOKEN
    // --------------------------------------------------

    const requestId = req.headers["x-client-request-id"];
    const authorization = req.headers.authorization;

    if (!authorization) {
      return res.status(401).json({
        success: false,
        message: "Business authentication required",
        source: "authenticateBusiness",
        diagnostic: "MISSING_AUTHORIZATION_HEADER",
        requestId: requestId ?? null,
      });
    }

    const match = authorization
      .trim()
      .match(/^Bearer\s+(\S+)$/i);

    if (!match) {
      return res.status(401).json({
        success: false,
        message: "Invalid authorization header",
        diagnostic: "INVALID_AUTHORIZATION_FORMAT",
        requestId: requestId ?? null,
      });
    }

    const accessToken = match[1]!;

    let decoded: ReturnType<
      TokenService["verifyAccessToken"]
    >;

    try {
      decoded = tokenService.verifyAccessToken(accessToken);
    } catch {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired business access token",
      });
    }

    if (
      !decoded.userId ||
      !decoded.businessId
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid business access token claims",
        diagnostic: "MISSING_REQUIRED_BUSINESS_CLAIMS",
        requestId: requestId ?? null,
      });
    }

    // --------------------------------------------------
    // 2. VERIFY USER
    // --------------------------------------------------

    const user = await prisma.user.findUnique({

      where: {
        id: decoded.userId,
      },

      select: {
        id: true,
        email: true,
        businessId: true,
        branchId: true,
        role: true,
        isActive: true,
      },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User account no longer exists",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "User account is inactive",
      });
    }

    // --------------------------------------------------
    // 3. VERIFY BUSINESS MEMBERSHIP
    // --------------------------------------------------

    if (
      !user.businessId ||
      user.businessId !== decoded.businessId
    ) {
      return res.status(403).json({
        success: false,
        message: "User does not belong to this business",
      });
    }

    // --------------------------------------------------
    // 4. VERIFY BUSINESS
    // --------------------------------------------------

    const business = await prisma.business.findUnique({

      where: {
        id: decoded.businessId,
      },

      select: {
        id: true,
        status: true,
        onboardingCompleted: true,
      },
    });

    if (!business) {
      return res.status(403).json({
        success: false,
        message: "Business account was not found",
      });
    }

    if (business.status === "SUSPENDED") {
      return res.status(403).json({
        success: false,
        message: "Business account has been suspended",
      });
    }

    // --------------------------------------------------
    // 5. VERIFY ONBOARDING
    // --------------------------------------------------

    if (!business.onboardingCompleted) {
      return res.status(403).json({
        success: false,
        message: "Business onboarding is incomplete",
      });
    }

    // --------------------------------------------------
    // 6. RESOLVE ACCESS SCOPE
    // --------------------------------------------------

    /*
     * BUSINESS-WIDE ACCESS
     *
     * Owner:
     * businessId = required
     * branchId   = null
     *
     * No branch lookup is performed.
     */

    if (decoded.branchId === null || decoded.branchId === undefined) {

      // A business-wide token must not be used by
      // an account assigned to a specific branch.

      if (user.branchId !== null) {
        return res.status(403).json({
          success: false,
          message: "User is restricted to branch-level access",
        });
      }

      req.user = {
        id: user.id,
        email: user.email,
        businessId: business.id,
        branchId: null,
        role: user.role as "ADMIN" | "STAFF",
      };

      console.log("[BUSINESS AUTH] BUSINESS-WIDE ACCESS", {
        userId: user.id,
        businessId: business.id,
        branchId: null,
      });

      return next();
    }

    /*
     * BRANCH-SPECIFIC ACCESS
     *
     * Employee:
     * businessId = required
     * branchId   = required
     */

    const branch = await prisma.branch.findUnique({

      where: {
        id: decoded.branchId,
      },

      select: {
        id: true,
        businessId: true,
        isActive: true,
      },
    });

    if (!branch) {
      return res.status(403).json({
        success: false,
        message: "Business branch was not found",
      });
    }

    if (branch.businessId !== business.id) {
      return res.status(403).json({
        success: false,
        message: "Branch does not belong to this business",
      });
    }

    if (!branch.isActive) {
      return res.status(403).json({
        success: false,
        message: "Business branch is inactive",
      });
    }

    // --------------------------------------------------
    // 7. VERIFY USER BRANCH ASSIGNMENT
    // --------------------------------------------------

    if (
      user.branchId &&
      user.branchId !== branch.id
    ) {
      return res.status(403).json({
        success: false,
        message: "User is not assigned to this branch",
      });
    }

    // --------------------------------------------------
    // 8. ATTACH VERIFIED IDENTITY
    // --------------------------------------------------

    req.user = {
      id: user.id,
      email: user.email,
      businessId: business.id,
      branchId: branch.id,
      role: user.role as "ADMIN" | "STAFF",
    };

    console.log("[BUSINESS AUTH] BRANCH ACCESS", {
      userId: user.id,
      businessId: business.id,
      branchId: branch.id,
    });

    return next();

  } catch (error) {

    console.error(
      "[BUSINESS AUTH] Authentication failed:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Unable to verify business access",
    });
  }
};
