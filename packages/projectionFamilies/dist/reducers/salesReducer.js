import { salesEventType, } from "@business/shared-types";
const MONEY_TOLERANCE = 0.000001;
export class SalesReducer {
    reduce(state, event) {
        switch (event.type) {
            case salesEventType.SALE_ADDED:
                return this.onSaleAdded(event);
            case salesEventType.SALE_VOIDED:
                return this.onSaleVoided(state, event);
            case salesEventType.SALE_REFUNDED:
                return this.onSaleRefunded(state, event);
            default:
                if (!state) {
                    throw new Error(`SalesReducer: cannot apply ${event.type} without existing state`);
                }
                return state;
        }
    }
    // ------------------------------------------------------------
    // SALE_ADDED
    // ------------------------------------------------------------
    onSaleAdded(event) {
        const p = event.payload;
        const quantity = Math.max(0, Math.floor(Number(p.quantity) || 0));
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
            branchId: event.branchId,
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
            status: "completed",
            saleGroupId: p.saleGroupId,
            mode: (p.mode ?? event.mode ?? "LIVE"),
            createdAt: now,
            updatedAt: now,
        };
    }
    // ------------------------------------------------------------
    // SALE_VOIDED
    // ------------------------------------------------------------
    onSaleVoided(state, event) {
        if (!state) {
            throw new Error(`SALE_VOIDED requires existing sale ${event.aggregateId}`);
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
    onSaleRefunded(state, event) {
        if (!state) {
            throw new Error(`SALE_REFUNDED requires existing sale ${event.payload.originalSaleId}`);
        }
        const p = event.payload;
        if (p.originalSaleId !== state.id) {
            throw new Error(`Refund sale ID mismatch. Expected ${state.id}, received ${p.originalSaleId}`);
        }
        if (!Array.isArray(p.items) || p.items.length === 0) {
            throw new Error("SALE_REFUNDED requires refund items");
        }
        // This projection represents one product line.
        // Only apply the refund items belonging to this sale line.
        const matchingItems = p.items.filter(item => item.productId === state.productId);
        if (matchingItems.length === 0) {
            throw new Error(`Refund ${p.refundId} contains no items for sale product ${state.productId}`);
        }
        const refundedQuantity = matchingItems.reduce((sum, item) => sum + Number(item.quantity), 0);
        const refundedAmount = matchingItems.reduce((sum, item) => sum + Number(item.lineRefundAmount), 0);
        const refundedCost = matchingItems.reduce((sum, item) => sum + Number(item.lineCostAmount), 0);
        if (!Number.isSafeInteger(refundedQuantity) ||
            refundedQuantity <= 0) {
            throw new Error("Invalid refunded quantity");
        }
        if (!Number.isFinite(refundedAmount) ||
            refundedAmount < 0) {
            throw new Error("Invalid refunded amount");
        }
        if (!Number.isFinite(refundedCost) ||
            refundedCost < 0) {
            throw new Error("Invalid refunded historical cost");
        }
        const availableQuantity = state.quantity;
        if (refundedQuantity > availableQuantity) {
            throw new Error(`Refund quantity ${refundedQuantity} exceeds remaining sale quantity ${availableQuantity}`);
        }
        const availableAmount = state.total;
        const availableCost = state.costPrice;
        if (refundedAmount > availableAmount + MONEY_TOLERANCE) {
            throw new Error(`Refund amount ${refundedAmount} exceeds remaining sale amount ${availableAmount}`);
        }
        if (refundedCost > availableCost + MONEY_TOLERANCE) {
            throw new Error(`Refund cost ${refundedCost} exceeds remaining sale cost ${availableCost}`);
        }
        const remainingQuantity = availableQuantity - refundedQuantity;
        const remainingAmount = Math.max(0, availableAmount - refundedAmount);
        const remainingCost = Math.max(0, availableCost - refundedCost);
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
