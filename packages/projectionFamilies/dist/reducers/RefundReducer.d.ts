import { DomainEvent, RefundProjection } from "@business/shared-types";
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
        inventoryDisposition: "RESTOCK" | "QUARANTINE" | "DAMAGED" | "NO_RESTOCK";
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
export declare class RefundReducer {
    reduce(_state: RefundProjection | null, event: DomainEvent<RefundSaleEventPayload>): RefundProjection;
}
