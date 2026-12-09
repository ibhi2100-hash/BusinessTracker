
import type {
  Request,
  Response,
} from "express";

import { AuthService } from "../service/auth.service.js";

import {
  setAuthCookies,
  setRefreshCookie,
} from "../../../lib/cookies.js";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email?: string;
    businessId?: string | null;
    branchId?: string | null;
    role?: string;
  };
}

export class AuthController {
  constructor(
    private readonly authService: AuthService
  ) {}

  /**
   * Register a new business owner.
   *
   * The user initially receives an onboarding token:
   * businessId = null
   * branchId = null
   */
  async register(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const result =
        await this.authService.registerBusinessOwner(
          req.body
        );

      if (!result) {
        return res.status(400).json({
          success: false,
          message: "Registration failed.",
        });
      }

      const {
        user,
        accessToken,
        accessExpiresIn,
        refreshToken,
      } = result;

      setAuthCookies(
        res,
        accessToken,
        refreshToken
      );

      return res.status(201).json({
        success: true,
        user: this.safeUser(user),
        accessToken,
        accessExpiresIn,
      });

    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "Email already in use"
      ) {
        return res.status(409).json({
          success: false,
          message: error.message,
        });
      }

      return res.status(400).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Registration failed.",
      });
    }
  }

  /**
   * Login.
   *
   * The service determines whether the user
   * receives an onboarding or business token
   * based on the persisted database state.
   */
  async login(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const ipAddress = req.ip;
      const userAgent = req.get("user-agent");

      const result =
        await this.authService.loginUser(
          req.body,
          {
            ...(ipAddress
              ? { ipAddress }
              : {}),
            ...(userAgent
              ? { userAgent }
              : {}),
          }
        );

      setAuthCookies(
        res,
        result.accessToken,
        result.refreshToken
      );

      return res.status(200).json({
        success: true,
        user: this.safeUser(result.user),
        accessToken: result.accessToken,
        accessExpiresIn: result.accessExpiresIn,
      });

    } catch (error) {
      return res.status(401).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Login failed.",
      });
    }
  }

  /**
   * Refresh the current session.
   *
   * The service:
   * 1. Verifies the refresh token.
   * 2. Reads the latest user authorization state.
   * 3. Issues the appropriate access token.
   * 4. Rotates the existing refresh token.
   */
  async refresh(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const refreshToken =
        req.cookies?.refreshToken;

      if (!refreshToken) {
        return res.status(401).json({
          success: false,
          message: "Missing refresh token.",
        });
      }

      const result =
        await this.authService.refreshSession(
          refreshToken
        );

      setAuthCookies(
        res,
        result.accessToken,
        result.refreshToken
      );

      return res.status(200).json({
        success: true,
        accessToken: result.accessToken,
        accessExpiresIn: result.accessExpiresIn,
        user: this.safeUser(result.user),
        business: result.business,
        activeBranch: result.activeBranch,
        branches: result.branches,
      });

    } catch (error) {
      return res.status(401).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Session refresh failed.",
      });
    }
  }

  /**
   * Logout and revoke the current session.
   */
  async logout(
    req: Request,
    res: Response
  ): Promise<Response> {
    try {
      const refreshToken =
        req.cookies?.refreshToken;

      if (refreshToken) {
        await this.authService.logout(
          refreshToken
        );
      }

      res.clearCookie("refreshToken", {
        httpOnly: true,
        secure:
          process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      });

      res.clearCookie("accessToken", {
        httpOnly: true,
        secure:
          process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      });

      return res.status(200).json({
        success: true,
        message: "Logged out successfully.",
      });

    } catch (error) {
      return res.status(500).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Logout failed.",
      });
    }
  }

  /**
   * Get the currently authenticated user's
   * latest persisted business context.
   */
  async me(
    req: AuthenticatedRequest,
    res: Response
  ): Promise<Response> {
    try {
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const result =
        await this.authService.getCurrentUser(
          userId
        );

      return res.status(200).json({
        success: true,
        user: this.safeUser(result.user),
        business: result.business,
        activeBranch: result.activeBranch,
        branches: result.branches,
      });

    } catch (error) {
      return res.status(401).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Unable to retrieve current user.",
      });
    }
  }

  /**
   * Activate the user's business authorization context.
   *
   * This endpoint must use the normal authMiddleware,
   * NOT authenticateBusiness, because the user may
   * still have an onboarding token with null businessId.
   *
   * The onboarding consumer must have already committed:
   * - Business projection
   * - Initial branch projection
   * - User.businessId
   * - User.branchId
   * - User.onboardingCompleted
   * - Business.onboardingCompleted
   */
  async activateBusinessContext(
    req: AuthenticatedRequest,
    res: Response
  ): Promise<Response> {
    try {
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const refreshToken =
        req.cookies?.refreshToken;

      if (!refreshToken) {
        return res.status(401).json({
          success: false,
          message: "Missing refresh token.",
        });
      }

      const result =
        await this.authService.activateBusinessContext(
          userId,
          refreshToken
        );

      // Replace both authentication cookies with
      // the newly issued business-context credentials.
      setAuthCookies(
        res,
        result.accessToken,
        result.refreshToken
      );

      return res.status(200).json({
        success: true,
        message: "Business context activated successfully.",

        user: this.safeUser(result.user),

        business: result.business,

        activeBranch: result.activeBranch,

        branches: result.branches,

        accessToken: result.accessToken,

        accessExpiresIn: result.accessExpiresIn,
      });

    } catch (error) {
      return res.status(409).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Unable to activate business context.",
      });
    }
  }

  /**
   * Remove sensitive authentication fields
   * before returning user data to the frontend.
   */
  private safeUser(user: any) {
    if (!user) {
      return null;
    }

    const {
      password,
      passwordHash,
      refreshToken,
      refreshTokenHash,
      ...safeUser
    } = user;

    return safeUser;
  }
}
