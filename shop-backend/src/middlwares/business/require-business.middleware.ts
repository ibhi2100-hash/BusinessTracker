import { Request, Response, NextFunction } from "express";

export function requireBusinessContext(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.user?.businessId) {
    return res.status(403).json({
      success: false,
      message: "Business registration required",
      diagnostic: "MISSING_BUSINESS_CONTEXT",
    });
  }

  return next();
}