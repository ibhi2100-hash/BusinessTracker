import { DomainEvent, Sales, Mode, PaymentMethod } from "@business/shared-types";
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
        inventoryDisposition: "RESTOCK" | "QUARANTINE" | "DAMAGED" | "NO_RESTOCK";
    }>;
}
export type SalesEventPayload = SaleAddedPayload | SaleVoidedPayload | SaleRefundedPayload;
export declare class SalesReducer implements ProjectionReducer<Sales, DomainEvent> {
    reduce(state: Sales | null, event: DomainEvent<SalesEventPayload>): Sales;
    private onSaleAdded;
    private onSaleVoided;
    private onSaleRefunded;
}
