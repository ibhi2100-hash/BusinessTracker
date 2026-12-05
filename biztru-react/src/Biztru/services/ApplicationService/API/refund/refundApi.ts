
import { BusinessManager } from "../../../../Composer/BusinessManager";

import type {
  RefundProjection,
  RefundItem,
  RefundPayment,
} from "@business/shared-types";

/* ------------------------------------------------------------------ */
/* TYPES                                                              */
/* ------------------------------------------------------------------ */

export type RefundMode = "OPENING" | "LIVE";

export type RefundStatus =
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "REJECTED";

export interface RefundFilters {
  businessId: string;
  branchId?: string | null;
  originalSaleId?: string | null;
  from?: number | null;
  to?: number | null;
  status?: RefundStatus | "all";
  limit?: number;
  offset?: number;
}

export interface RefundSummary {
  completedRefundAmount: number;
  completedRefundCount: number;
  pendingRefundAmount: number;
}

export interface RefundDetails {
  refund: RefundProjection;
  items: RefundItem[];
  payments: RefundPayment[];
}

export interface CreateRefundRequest {
  refund: RefundProjection;
}

export interface RefundSalesSummary {
  originalSaleId: string;
  refundCount: number;
  totalRefunded: number;
  completedRefunded: number;
  pendingRefunded: number;
}

/* ------------------------------------------------------------------ */
/* REFUND API                                                         */
/* ------------------------------------------------------------------ */

export class RefundApi {
  private readonly manager: BusinessManager;

  constructor(manager: BusinessManager) {
    this.manager = manager;
  }

  /* ================================================================ */
  /* WRITE - LOCAL PROJECTION                                         */
  /* ================================================================ */

  /**
   * Persist a refund projection and its child records.
   *
   * This is intended for projection persistence after the
   * refund domain operation has been validated and completed.
   */
  async saveRefund(refund: RefundProjection): Promise<void> {
    const app = await this.manager.current();

    if (!app) {
      throw new Error("Business does not exist");
    }

    if (!refund.id || !refund.businessId || !refund.originalSaleId) {
      throw new Error("Invalid refund details");
    }

    await app.storage.repositories.refunds.upsert(refund);
  }

  /* ================================================================ */
  /* READ - SINGLE REFUND                                              */
  /* ================================================================ */

  async getRefund(refundId: string): Promise<RefundProjection | null> {
    const app = await this.manager.current();

    if (!app) {
      throw new Error("Business does not exist");
    }

    return app.storage.repositories.refunds.findById(refundId);
  }

  /**
   * Refund details including items and payment records.
   *
   * Your repository currently returns these relationships
   * as part of RefundProjection.
   */
  async getRefundDetails(
    refundId: string
  ): Promise<RefundDetails | null> {
    const refund = await this.getRefund(refundId);

    if (!refund) return null;

    return {
      refund,
      items: refund.items,
      payments: refund.payments,
    };
  }

  /* ================================================================ */
  /* READ - REFUND LIST                                                */
  /* ================================================================ */

  async listRefunds(
    filters: RefundFilters
  ): Promise<RefundProjection[]> {
    const app = await this.manager.current();

    if (!app) {
      throw new Error("Business does not exist");
    }

    if (!filters.businessId) {
      throw new Error("Refund list requires businessId");
    }

    return app.storage.repositories.refunds.list({
      businessId: filters.businessId,
      branchId: filters.branchId,
      originalSaleId: filters.originalSaleId,
      from: filters.from,
      to: filters.to,
      status: filters.status ?? "all",
      limit: filters.limit ?? 100,
      offset: filters.offset ?? 0,
    });
  }

  /* ================================================================ */
  /* READ - REFUND HISTORY                                             */
  /* ================================================================ */

  async getRefundsBySale(
    businessId: string,
    originalSaleId: string
  ): Promise<RefundProjection[]> {
    const app = await this.manager.current();

    if (!app) {
      throw new Error("Business does not exist");
    }

    if (!businessId || !originalSaleId) {
      throw new Error("Business ID and original sale ID are required");
    }

    return app.storage.repositories.refunds.findBySale(
      businessId,
      originalSaleId
    );
  }

  /* ================================================================ */
  /* ANALYTICS - REFUND SUMMARY                                        */
  /* ================================================================ */

  async getRefundSummary(filters: {
    businessId: string;
    branchId?: string | null;
    from: number;
    to: number;
  }): Promise<RefundSummary> {
    const app = await this.manager.current();

    if (!app) {
      throw new Error("Business does not exist");
    }

    return app.storage.repositories.refunds.summary({
      businessId: filters.businessId,
      branchId: filters.branchId,
      from: filters.from,
      to: filters.to,
    });
  }

  /* ================================================================ */
  /* ANALYTICS - REFUNDS BY ORIGINAL SALE                              */
  /* ================================================================ */

  async getSaleRefundSummary(
    businessId: string,
    originalSaleId: string
  ): Promise<RefundSalesSummary> {
    const refunds = await this.getRefundsBySale(
      businessId,
      originalSaleId
    );

    let totalRefunded = 0;
    let completedRefunded = 0;
    let pendingRefunded = 0;

    for (const refund of refunds) {
      if (refund.status === "COMPLETED") {
        completedRefunded += refund.totalAmount;
      }

      if (
        refund.status === "PENDING" ||
        refund.status === "PROCESSING"
      ) {
        pendingRefunded += refund.totalAmount;
      }
    }

    totalRefunded = completedRefunded;

    return {
      originalSaleId,
      refundCount: refunds.length,
      totalRefunded,
      completedRefunded,
      pendingRefunded,
    };
  }

  /* ================================================================ */
  /* ANALYTICS - REFUND COUNTS                                         */
  /* ================================================================ */

  async getRefundCounts(filters: RefundFilters): Promise<{
    total: number;
    completed: number;
    pending: number;
    failed: number;
    cancelled: number;
  }> {
    const refunds = await this.listRefunds({
      ...filters,
      limit: 10_000,
      offset: 0,
    });

    return {
      total: refunds.length,
      completed: refunds.filter(
        r => r.status === "COMPLETED"
      ).length,
      pending: refunds.filter(
        r => r.status === "PENDING" || r.status === "PROCESSING"
      ).length,
      failed: refunds.filter(
        r => r.status === "FAILED"
      ).length,
      cancelled: refunds.filter(
        r => r.status === "CANCELLED" || r.status === "REJECTED"
      ).length,
    };
  }
}
