
import type { Request, Response } from "express";

import { BillingPaymentService } from "../service/billing-payment.service.js";
import { BillingProviderService } from "../service/billing-provider.service.js";
import { SubscriptionCheckoutService } from "../service/billing-subscription-checkout.service.js";

import { serializeBigInt } from "../../../utils/serializeBigInt.js";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    businessId?: string;
  };
}

export class BillingPaymentController {
  constructor(
    private readonly paymentService: BillingPaymentService,
    private readonly providerService: BillingProviderService,
    private readonly checkoutService: SubscriptionCheckoutService,
  ) {}

  async list(
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<Response> {
    try {
      const businessId = req.user?.businessId;

      if (!businessId) {
        return res.status(400).json({
          message: "Business context is required",
        });
      }

      const payments =
        await this.paymentService.listPayments(businessId);

      return res.status(200).json(
        serializeBigInt({
          payments,
        }),
      );
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  async get(
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<Response> {
    try {
      const businessId = req.user?.businessId;
      const paymentId = req.params.paymentId;

      if (!businessId) {
        return res.status(400).json({
          message: "Business context is required",
        });
      }

      if (typeof paymentId !== "string") {
        return res.status(400).json({
          message: "Invalid payment ID",
        });
      }

      const payment = await this.paymentService.getPayment(
        businessId,
        paymentId,
      );

      if (!payment) {
        return res.status(404).json({
          message: "Payment not found",
        });
      }

      return res.status(200).json(
        serializeBigInt({
          payment,
        }),
      );
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  async initiate(
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<Response> {
    try {
      const businessId = req.user?.businessId;
      const userId = req.user?.id;

      if (!businessId || !userId) {
        return res.status(400).json({
          message: "Authenticated business context is required",
        });
      }

      const requestId = req.body?.requestId;

      if (
        typeof requestId !== "string" ||
        !requestId.trim()
      ) {
        return res.status(400).json({
          message: "A valid subscription request ID is required",
        });
      }

      const idempotencyKey = req.get("idempotency-key");

      if (
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim()
      ) {
        return res.status(400).json({
          message: "An idempotency key is required",
        });
      }

      const result = await this.checkoutService.initialize({
        businessId,
        userId,
        requestId: requestId.trim(),
        idempotencyKey: idempotencyKey.trim(),
      });

      return res.status(200).json(
        serializeBigInt({
          success: true,
          message: "Payment initialized successfully",
          payment: result.payment,
          checkout: result.checkout,
        }),
      );
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  async verify(
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<Response> {
    try {
      const businessId = req.user?.businessId;
      const paymentId = req.params.paymentId;

      if (!businessId) {
        return res.status(400).json({
          message: "Business context is required",
        });
      }

      if (typeof paymentId !== "string") {
        return res.status(400).json({
          message: "Invalid payment ID",
        });
      }

      const payment = await this.paymentService.getPayment(
        businessId,
        paymentId,
      );

      if (!payment) {
        return res.status(404).json({
          message: "Payment not found",
        });
      }

      const result =
        await this.providerService.verifyPayment(payment.id);

      return res.status(200).json(
        serializeBigInt(result),
      );
    } catch (error) {
      return this.handleError(res, error);
    }
  }
  async verifyByReference(
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<Response> {
    try {
      const businessId = req.user?.businessId;
      const reference = req.body?.reference;

      if (!businessId) {
        return res.status(400).json({
          success: false,
          message: "Business context is required",
        });
      }

      if (
        typeof reference !== "string" ||
        !reference.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "A valid payment reference is required",
        });
      }

      const payment =
        await this.paymentService.getPaymentByProviderReference(
          businessId,
          reference.trim(),
        );

      if (!payment) {
        return res.status(404).json({
          success: false,
          message: "Payment not found",
        });
      }

      const result =
        await this.providerService.verifyPayment(payment.id);

      return res.status(200).json(
        serializeBigInt({
          success: true,
          ...result,
        }),
      );
    } catch (error) {
      return this.handleError(res, error);
    }
  }  
  private handleError(
    res: Response,
    error: unknown,
  ): Response {
    return res.status(400).json({
      message:
        error instanceof Error
          ? error.message
          : "Payment operation failed",
    });
  }
}
