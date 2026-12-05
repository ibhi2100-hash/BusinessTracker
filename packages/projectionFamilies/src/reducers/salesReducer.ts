
import {
  DomainEvent,
  Sales,
  SaleStatus,
  Mode,
  PaymentMethod,
  salesEventType,
} from "@business/shared-types";

import { ProjectionReducer } from "../contracts/ProjectionReducer.js";

export interface SaleAddedPayload {
  saleId?: string;

  productId: string;
  productName: string;

  unitCostPrice: number;
  unitPrice: number;

  costPrice: number;
  quantity: number;

  amount: number;
  total: number;

  paymentMethod: PaymentMethod;

  customerId: string | null;
  customerRef: string | null;
  invoiceId: string | null;
  note: string | null;
  saleGroupId: string | null;

  mode?: Mode;
  costIsLineTotal?: boolean;
}

export interface SaleVoidedPayload {
  saleId?: string;
  reason?: string;
}

export interface SaleRefundedPayload {
  refundId: string;
  originalSaleId: string;

  status: "COMPLETED";

  subtotal: number;
  taxAmount?: number;
  totalAmount: number;

  items: Array<{
    productId: string;
    quantity: number;
    lineRefundAmount: number;
    lineCostAmount: number;
    inventoryDisposition:
      | "RESTOCK"
      | "QUARANTINE"
      | "DAMAGED"
      | "NO_RESTOCK";
  }>;
}

export type SalesEventPayload =
  | SaleAddedPayload
  | SaleVoidedPayload
  | SaleRefundedPayload;

const MONEY_TOLERANCE = 0.000001;

export class SalesReducer
  implements ProjectionReducer<Sales, DomainEvent>
{
  reduce(
    state: Sales | null,
    event: DomainEvent<SalesEventPayload>
  ): Sales {
    switch (event.type) {
      case salesEventType.SALE_ADDED:
        return this.onSaleAdded(
          event as DomainEvent<SaleAddedPayload>
        );

      case salesEventType.SALE_VOIDED:
        return this.onSaleVoided(
          state,
          event as DomainEvent<SaleVoidedPayload>
        );

      case salesEventType.SALE_REFUNDED:
        return this.onSaleRefunded(
          state,
          event as DomainEvent<SaleRefundedPayload>
        );

      default:
        if (!state) {
          throw new Error(
            `SalesReducer: cannot apply ${event.type} without existing state`
          );
        }

        return state;
    }
  }

  // ------------------------------------------------------------
  // SALE_ADDED
  // ------------------------------------------------------------

  private onSaleAdded(
    event: DomainEvent<SaleAddedPayload>
  ): Sales {
    const p = event.payload;

    const quantity = Math.max(
      0,
      Math.floor(Number(p.quantity) || 0)
    );

    const total = Number(p.amount);

    const cost = Number(p.costPrice);

    if (!Number.isFinite(total) || total < 0) {
      throw new Error("SALE_ADDED has an invalid sale amount");
    }

    if (!Number.isFinite(cost) || cost < 0) {
      throw new Error("SALE_ADDED has an invalid historical cost");
    }

    const now = event.createdAt ?? Date.now();

    return {
      id: p.saleId ?? event.aggregateId,

      businessId: event.businessId,
      branchId: event.branchId!,

      productId: p.productId,
      productName: p.productName,

      quantity,

      unitCostPrice: p.unitCostPrice,
      unitPrice: p.unitPrice,

      price: total,
      costPrice: cost,

      total,

      profit: total - cost,

      userId: event.actor?.userId,

      customerId: p.customerId,
      customerRef: p.customerRef,
      invoiceId: p.invoiceId,

      paymentMethod: p.paymentMethod,
      note: p.note,

      status: "completed" as SaleStatus,

      saleGroupId: p.saleGroupId,

      mode: (p.mode ?? event.mode ?? "LIVE") as Mode,

      createdAt: now,
      updatedAt: now,
    };
  }

  // ------------------------------------------------------------
  // SALE_VOIDED
  // ------------------------------------------------------------

  private onSaleVoided(
    state: Sales | null,
    event: DomainEvent<SaleVoidedPayload>
  ): Sales {
    if (!state) {
      throw new Error(
        `SALE_VOIDED requires existing sale ${event.aggregateId}`
      );
    }

    return {
      ...state,
      status: "voided",
      note: event.payload.reason ?? state.note ?? "Voided",
      updatedAt: event.createdAt ?? Date.now(),
    };
  }

  // ------------------------------------------------------------
  // SALE_REFUNDED
  // ------------------------------------------------------------

  private onSaleRefunded(
    state: Sales | null,
    event: DomainEvent<SaleRefundedPayload>
  ): Sales {
    if (!state) {
      throw new Error(
        `SALE_REFUNDED requires existing sale ${event.payload.originalSaleId}`
      );
    }

    const p = event.payload;

    if (p.originalSaleId !== state.id) {
      throw new Error(
        `Refund sale ID mismatch. Expected ${state.id}, received ${p.originalSaleId}`
      );
    }

    if (!Array.isArray(p.items) || p.items.length === 0) {
      throw new Error("SALE_REFUNDED requires refund items");
    }

    // This projection represents one product line.
    // Only apply the refund items belonging to this sale line.
    const matchingItems = p.items.filter(
      item => item.productId === state.productId
    );

    if (matchingItems.length === 0) {
      throw new Error(
        `Refund ${p.refundId} contains no items for sale product ${state.productId}`
      );
    }

    const refundedQuantity = matchingItems.reduce(
      (sum, item) => sum + Number(item.quantity),
      0
    );

    const refundedAmount = matchingItems.reduce(
      (sum, item) => sum + Number(item.lineRefundAmount),
      0
    );

    const refundedCost = matchingItems.reduce(
      (sum, item) => sum + Number(item.lineCostAmount),
      0
    );

    if (
      !Number.isSafeInteger(refundedQuantity) ||
      refundedQuantity <= 0
    ) {
      throw new Error("Invalid refunded quantity");
    }

    if (
      !Number.isFinite(refundedAmount) ||
      refundedAmount < 0
    ) {
      throw new Error("Invalid refunded amount");
    }

    if (
      !Number.isFinite(refundedCost) ||
      refundedCost < 0
    ) {
      throw new Error("Invalid refunded historical cost");
    }

    const availableQuantity = state.quantity;

    if (refundedQuantity > availableQuantity) {
      throw new Error(
        `Refund quantity ${refundedQuantity} exceeds remaining sale quantity ${availableQuantity}`
      );
    }

    const availableAmount = state.total;
    const availableCost = state.costPrice;

    if (refundedAmount > availableAmount + MONEY_TOLERANCE) {
      throw new Error(
        `Refund amount ${refundedAmount} exceeds remaining sale amount ${availableAmount}`
      );
    }

    if (refundedCost > availableCost + MONEY_TOLERANCE) {
      throw new Error(
        `Refund cost ${refundedCost} exceeds remaining sale cost ${availableCost}`
      );
    }

    const remainingQuantity =
      availableQuantity - refundedQuantity;

    const remainingAmount = Math.max(
      0,
      availableAmount - refundedAmount
    );

    const remainingCost = Math.max(
      0,
      availableCost - refundedCost
    );

    // Fully refunded only when no quantity remains.
    const fullyRefunded = remainingQuantity === 0;

    const now = event.createdAt ?? Date.now();

    return {
      ...state,

      quantity: remainingQuantity,

      price: remainingAmount,
      total: remainingAmount,

      costPrice: remainingCost,

      profit: remainingAmount - remainingCost,

      status: fullyRefunded
        ? "refunded"
        : state.status,

      note: fullyRefunded
        ? `Fully refunded. ${p.refundId}`
        : `Partially refunded. ${p.refundId}`,

      updatedAt: now,
    };
  }
}
