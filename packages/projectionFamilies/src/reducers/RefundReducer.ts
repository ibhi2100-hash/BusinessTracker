
import {
  DomainEvent,
  RefundProjection,
  RefundItem,
  RefundPayment,
  salesEventType,
} from "@business/shared-types";

/**
 * Canonical refund event payload.
 *
 * SALE_REFUNDED is the event emitted by SalesApi.
 * aggregateId and payload.refundId must identify the refund,
 * while originalSaleId identifies the sale being refunded.
 */
export interface RefundSaleEventPayload {
  refundId: string;
  originalSaleId: string;

  status: "COMPLETED";

  refundNumber?: string | null;
  customerId?: string | null;
  customerRef?: string | null;
  reason?: string | null;
  refundMethod?: string | null;

  subtotal: number;
  taxAmount?: number;
  totalAmount: number;

  userId?: string | null;
  approvedBy?: string | null;
  mode?: "LIVE" | "TEST";

  items: Array<{
    id: string;
    saleItemId?: string | null;

    productId: string;
    productName?: string | null;

    quantity: number;
    unitPrice: number;
    unitCostPrice: number;

    lineRefundAmount: number;
    lineCostAmount: number;

    inventoryDisposition:
      | "RESTOCK"
      | "QUARANTINE"
      | "DAMAGED"
      | "NO_RESTOCK";
  }>;

  payments: Array<{
    id: string;
    paymentMethod: string;
    amount: number;
    status?: string;
    reference?: string | null;
    completedAt?: number | null;
  }>;
}

const MONEY_TOLERANCE = 0.000001;

export class RefundReducer {
  reduce(
    _state: RefundProjection | null,
    event: DomainEvent<RefundSaleEventPayload>,
  ): RefundProjection {
    // --------------------------------------------------------------
    // 1. Validate canonical event
    // --------------------------------------------------------------

    if (event.type !== salesEventType.SALE_REFUNDED) {
      throw new Error(
        `RefundReducer: unsupported event ${event.type}`,
      );
    }

    const p = event.payload;

    if (!p) {
      throw new Error("SALE_REFUNDED requires an event payload");
    }

    if (!p.refundId || p.refundId !== event.aggregateId) {
      throw new Error(
        "SALE_REFUNDED requires payload.refundId to equal aggregateId",
      );
    }

    if (!p.originalSaleId) {
      throw new Error(
        "SALE_REFUNDED requires originalSaleId",
      );
    }

    if (!p.refundNumber) {
      throw new Error(
        "SALE_REFUNDED requires refundNumber",
      );
    }

    if (!event.businessId || !event.branchId) {
      throw new Error(
        "SALE_REFUNDED requires businessId and branchId",
      );
    }

    if (p.status !== "COMPLETED") {
      throw new Error(
        `Invalid refund status: ${p.status}`,
      );
    }

    // --------------------------------------------------------------
    // 2. Validate refund amounts
    // --------------------------------------------------------------

    const subtotal = Number(p.subtotal);
    const taxAmount = Number(p.taxAmount ?? 0);
    const totalAmount = Number(p.totalAmount);

    if (
      !Number.isFinite(subtotal) ||
      subtotal < 0
    ) {
      throw new Error(
        `Invalid refund subtotal: ${p.subtotal}`,
      );
    }

    if (
      !Number.isFinite(taxAmount) ||
      taxAmount < 0
    ) {
      throw new Error(
        `Invalid refund tax amount: ${p.taxAmount}`,
      );
    }

    if (
      !Number.isFinite(totalAmount) ||
      totalAmount <= 0
    ) {
      throw new Error(
        `Invalid refund total: ${p.totalAmount}`,
      );
    }

    if (
      Math.abs(subtotal + taxAmount - totalAmount) >
      MONEY_TOLERANCE
    ) {
      throw new Error(
        "Refund subtotal plus taxAmount must equal totalAmount",
      );
    }

    if (!Array.isArray(p.items) || p.items.length === 0) {
      throw new Error(
        "SALE_REFUNDED requires at least one refund item",
      );
    }

    if (
      !Array.isArray(p.payments) ||
      p.payments.length === 0
    ) {
      throw new Error(
        "SALE_REFUNDED requires at least one refund payment",
      );
    }

    const now = event.createdAt ?? Date.now();

    // --------------------------------------------------------------
    // 3. Build refund items
    // --------------------------------------------------------------

    const items: RefundItem[] = p.items.map((item) => {
      if (!item.id) {
        throw new Error(
          `Refund item for product ${item.productId} is missing its ID`,
        );
      }

      if (!item.productId) {
        throw new Error(
          "Refund item is missing productId",
        );
      }

      if (
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0
      ) {
        throw new Error(
          `Invalid refunded quantity for product ${item.productId}`,
        );
      }

      if (
        !Number.isFinite(item.lineRefundAmount) ||
        item.lineRefundAmount < 0
      ) {
        throw new Error(
          `Invalid refund amount for product ${item.productId}`,
        );
      }

      if (
        !Number.isFinite(item.lineCostAmount) ||
        item.lineCostAmount < 0
      ) {
        throw new Error(
          `Invalid historical cost for product ${item.productId}`,
        );
      }

      if (
        !Number.isFinite(item.unitPrice) ||
        item.unitPrice < 0
      ) {
        throw new Error(
          `Invalid unit price for product ${item.productId}`,
        );
      }

      if (
        !Number.isFinite(item.unitCostPrice) ||
        item.unitCostPrice < 0
      ) {
        throw new Error(
          `Invalid unit cost for product ${item.productId}`,
        );
      }

      const validDispositions = [
        "RESTOCK",
        "QUARANTINE",
        "DAMAGED",
        "NO_RESTOCK",
      ];

      if (
        !validDispositions.includes(
          item.inventoryDisposition,
        )
      ) {
        throw new Error(
          `Invalid inventory disposition for product ${item.productId}`,
        );
      }

      return {
        id: item.id,
        refundId: p.refundId,

        businessId: event.businessId,
        branchId: event.branchId!,

        originalSaleId: p.originalSaleId,
        saleItemId: item.saleItemId ?? null,

        productId: item.productId,
        productName: item.productName ?? null,

        quantity: item.quantity,

        unitPrice: item.unitPrice,
        unitCostPrice: item.unitCostPrice,

        lineRefundAmount: item.lineRefundAmount,
        lineCostAmount: item.lineCostAmount,

        inventoryDisposition: item.inventoryDisposition,

        createdAt: now,
      };
    });

    // --------------------------------------------------------------
    // 4. Reconcile item refund amounts against subtotal
    // --------------------------------------------------------------

    const itemRefundTotal = items.reduce(
      (sum, item) => sum + item.lineRefundAmount,
      0,
    );

    if (
      Math.abs(itemRefundTotal - subtotal) >
      MONEY_TOLERANCE
    ) {
      throw new Error(
        `Refund item amounts (${itemRefundTotal}) do not equal subtotal (${subtotal})`,
      );
    }

    // --------------------------------------------------------------
    // 5. Build refund payments
    // --------------------------------------------------------------

    const payments: RefundPayment[] = p.payments.map(
      (payment) => {
        if (!payment.id) {
          throw new Error(
            "Refund payment is missing its ID",
          );
        }

        if (!payment.paymentMethod) {
          throw new Error(
            "Refund payment is missing paymentMethod",
          );
        }

        if (
          !Number.isFinite(payment.amount) ||
          payment.amount <= 0
        ) {
          throw new Error(
            `Invalid refund payment amount: ${payment.amount}`,
          );
        }

        const status = payment.status ?? "COMPLETED";

        if (status !== "COMPLETED") {
          throw new Error(
            `Refund payment ${payment.id} is not completed`,
          );
        }

        return {
          id: payment.id,
          refundId: p.refundId,

          businessId: event.businessId,
          branchId: event.branchId!,

          paymentMethod: payment.paymentMethod,
          amount: payment.amount,

          status,

          reference: payment.reference ?? null,

          createdAt: now,
          completedAt: payment.completedAt ?? now,
        };
      },
    );

    // --------------------------------------------------------------
    // 6. Reconcile payments against total refund
    // --------------------------------------------------------------

    const paymentTotal = payments.reduce(
      (sum, payment) => sum + payment.amount,
      0,
    );

    if (
      Math.abs(paymentTotal - totalAmount) >
      MONEY_TOLERANCE
    ) {
      throw new Error(
        `Refund payments (${paymentTotal}) do not equal refund total (${totalAmount})`,
      );
    }

    // --------------------------------------------------------------
    // 7. Return refund projection
    // --------------------------------------------------------------

    return {
      id: p.refundId,

      businessId: event.businessId,
      branchId: event.branchId!,

      originalSaleId: p.originalSaleId,

      refundNumber: p.refundNumber,

      customerId: p.customerId ?? null,
      customerRef: p.customerRef ?? null,

      reason: p.reason ?? null,

      status: p.status,

      refundMethod: p.refundMethod ?? null,

      subtotal,
      taxAmount,
      totalAmount,

      userId:
        p.userId ??
        event.actor?.userId ??
        null,

      approvedBy: p.approvedBy ?? null,

      mode: p.mode ?? event.mode ?? "LIVE",

      createdAt: now,
      completedAt: now,
      updatedAt: now,

      items,
      payments,
    };
  }
}
