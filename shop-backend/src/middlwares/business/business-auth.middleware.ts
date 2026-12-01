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
    // 1. Verify bearer token
    // --------------------------------------------------

    
   const requestId = req.headers["x-client-request-id"];
const authorization = req.headers.authorization;

console.log("[BUSINESS AUTH HEADER DEBUG]", {
  requestId,
  method: req.method,
  originalUrl: req.originalUrl,
  headerPresent: Boolean(authorization),
  headerLength: authorization?.length ?? 0,
  scheme: authorization?.trim().split(/\s+/)[0] ?? null,
  partsCount: authorization?.trim().split(/\s+/).length ?? 0,
});

if (!authorization) {
  return res.status(401).json({
    success: false,
    message: "Business authentication required",
    source: "authenticateBusiness",
    diagnostic: "MISSING_AUTHORIZATION_HEADER",
    requestId: requestId ?? null,
  });
}

const match = authorization.trim().match(/^Bearer\s+(\S+)$/i);

if (!match) {
  return res.status(401).json({
    success: false,
    message: "Invalid authorization header",
    source: "authenticateBusiness",
    diagnostic: "INVALID_AUTHORIZATION_FORMAT",
    requestId: requestId ?? null,
  });
}

const accessToken = match[1];

    const parts = authorization?.trim().split(/\s+/);

    if (
      parts?.length !== 2 ||
      parts[0] !== "Bearer" ||
      !parts[1]
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authorization header",
      });
    }

    let decoded: ReturnType<
      TokenService["verifyAccessToken"]
    >;

    try {
      decoded = tokenService.verifyAccessToken(parts[1]);
    
    } catch {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired business access token",
      });
    }

    if (
      !decoded.userId ||
      !decoded.businessId ||
      !decoded.branchId
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid business access token claims",
      });
    }

    // --------------------------------------------------
    // 2. Verify user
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
    // 3. Verify business membership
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
    // 4. Verify business status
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

    // ONBOARDING and ACTIVE are both allowed.
    // Subscription and entitlement access are checked separately.

    // --------------------------------------------------
    // 5. Verify branch ownership and status
    // --------------------------------------------------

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
    // 6. Verify user's branch assignment
    // --------------------------------------------------

    // A user assigned to a particular branch cannot
    // authenticate using another branch's token.
    //
    // A null user.branchId represents business-wide
    // branch access in this implementation.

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
    // 7. Attach database-verified identity
    // --------------------------------------------------

    req.user = {
      id: user.id,
      email: user.email,
      businessId: business.id,
      branchId: branch.id,
      role: user.role as "ADMIN" | "STAFF",
    };

    console.log("[BUSINESS AUTH] AUTHENTICATION SUCCESS", {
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