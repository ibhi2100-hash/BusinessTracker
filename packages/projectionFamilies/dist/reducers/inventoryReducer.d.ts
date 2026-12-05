import { Inventory, DomainEvent } from "@business/shared-types";
import { ProjectionReducer } from "../contracts/ProjectionReducer.js";
export interface InventoryPayload {
    productId: string;
    quantity: number;
}
export interface CreateInventoryPayload extends InventoryPayload {
    id: string;
    costPrice: number;
}
export interface ReceivePayload extends InventoryPayload {
    costPrice: number;
    note?: string;
}
export interface AdjustPayload extends InventoryPayload {
    direction: "increase" | "decrease";
}
/**
 * Inventory disposition used by SALE_REFUNDED.
 *
 * Only RESTOCK increases sellable inventory.
 */
export type RefundInventoryDisposition = "RESTOCK" | "QUARANTINE" | "DAMAGED" | "NO_RESTOCK";
/**
 * Each refund item represents the actual quantity
 * being refunded for a particular product.
 *
 * This matches the SALE_REFUNDED payload consumed
 * by the ledger generator.
 */
export interface RefundItemPayload {
    productId: string;
    quantity: number;
    lineRefundAmount: number;
    lineCostAmount: number;
    inventoryDisposition: RefundInventoryDisposition;
}
/**
 * Canonical BizTru refund payload.
 *
 * SALE_REFUNDED is the only refund event.
 */
export interface SaleRefundedPayload {
    refundId: string;
    originalSaleId: string;
    status: "COMPLETED";
    subtotal: number;
    taxAmount?: number;
    totalAmount: number;
    items: RefundItemPayload[];
    payments: Array<{
        paymentMethod: string;
        amount: number;
        status?: string;
    }>;
}
export declare class InventoryReducer implements ProjectionReducer<Inventory, DomainEvent> {
    reduce(state: Inventory | null, event: DomainEvent): Inventory | null;
    private created;
    private add;
    private update;
    private receive;
    private adjust;
    private transfer;
    private sell;
    /**
     * SALE_REFUNDED is the only refund event.
     *
     * The event contains multiple refund items:
     *
     * payload.items = [
     *   {
     *     productId,
     *     quantity,
     *     lineRefundAmount,
     *     lineCostAmount,
     *     inventoryDisposition
     *   }
     * ]
     *
     * Each inventory projection represents one product.
     *
     * Therefore:
     *
     * 1. Validate the refund payload.
     * 2. Find all items matching the current product.
     * 3. Ignore items belonging to other products.
     * 4. Restore only RESTOCK quantities.
     * 5. Never restore damaged or quarantined goods
     *    into sellable inventory.
     *
     * The current inventory quantity is incremented.
     * Historical stock snapshots are never restored.
     */
    private refund;
    private validateRefundPayload;
    private requireState;
    private validateProductId;
    private assertProduct;
    private validateQuantity;
    private validatePositiveQuantity;
    private validateCostPrice;
    private validateMoney;
    private assertMoneyEqual;
    private assertNonNegativeStock;
}
