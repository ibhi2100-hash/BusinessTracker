import { OpeningEventType, InventoryEventType, salesEventType } from "@business/shared-types";
const INVENTORY_DISPOSITIONS = new Set([
    "RESTOCK",
    "QUARANTINE",
    "DAMAGED",
    "NO_RESTOCK"
]);
// =====================================================
// INVENTORY REDUCER
// =====================================================
export class InventoryReducer {
    reduce(state, event) {
        if (!event) {
            throw new Error("Inventory reducer requires a domain event.");
        }
        switch (event.type) {
            // =============================================
            // OPENING INVENTORY
            // =============================================
            case OpeningEventType.OPENING_INVENTORY_CREATED:
                return this.created(event);
            // =============================================
            // INVENTORY ADDED
            // =============================================
            case InventoryEventType.INVENTORY_ADDED:
                return this.add(event);
            // =============================================
            // INVENTORY UPDATED
            // =============================================
            case InventoryEventType.INVENTORY_UPDATED:
                return this.update(state, event);
            // =============================================
            // INVENTORY RECEIVED
            // =============================================
            case InventoryEventType.INVENTORY_RECEIVED:
                return this.receive(state, event);
            // =============================================
            // INVENTORY ADJUSTED
            // =============================================
            case InventoryEventType.INVENTORY_ADJUSTED:
                return this.adjust(state, event);
            // =============================================
            // INVENTORY TRANSFERRED
            // =============================================
            case InventoryEventType.INVENTORY_TRANSFER:
                return this.transfer(state, event);
            // =============================================
            // SALE
            // =============================================
            case salesEventType.SALE_ADDED:
                return this.sell(state, event);
            // =============================================
            // REFUND
            // =============================================
            case salesEventType.SALE_REFUNDED:
                return this.refund(state, event);
            // =============================================
            // UNSUPPORTED EVENT
            // =============================================
            default:
                return state;
        }
    }
    // =====================================================
    // CREATE OPENING INVENTORY
    // =====================================================
    created(event) {
        const payload = event.payload;
        if (!payload) {
            throw new Error("Opening inventory requires a payload.");
        }
        this.validateProductId(payload.productId);
        this.validateQuantity(payload.quantity, "Opening quantity");
        this.validateCostPrice(payload.costPrice);
        if (!event.businessId || !event.branchId) {
            throw new Error("Business ID and branch ID are required to create inventory.");
        }
        if (!event.aggregateId) {
            throw new Error("Opening inventory requires an aggregate ID.");
        }
        return {
            id: event.aggregateId,
            productId: payload.productId,
            businessId: event.businessId,
            branchId: event.branchId,
            quantity: payload.quantity,
            costPrice: payload.costPrice,
            createdAt: event.createdAt,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // ADD INVENTORY
    // =====================================================
    add(event) {
        const payload = event.payload;
        if (!payload) {
            throw new Error("Inventory addition requires a payload.");
        }
        this.validateProductId(payload.productId);
        this.validateQuantity(payload.quantity, "Added quantity");
        this.validateCostPrice(payload.costPrice);
        if (!payload.id) {
            throw new Error("Inventory ID is required.");
        }
        if (!event.businessId || !event.branchId) {
            throw new Error("Business ID and branch ID are required.");
        }
        return {
            id: payload.id,
            productId: payload.productId,
            businessId: event.businessId,
            branchId: event.branchId,
            quantity: payload.quantity,
            costPrice: payload.costPrice,
            createdAt: event.createdAt,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // UPDATE INVENTORY
    // =====================================================
    update(current, event) {
        const state = this.requireState(current, event);
        const payload = event.payload;
        if (!payload) {
            throw new Error("Inventory update requires a payload.");
        }
        this.assertProduct(payload.productId, state);
        this.validateQuantity(payload.quantity, "Updated quantity");
        return {
            ...state,
            quantity: payload.quantity,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // RECEIVE STOCK
    // =====================================================
    receive(current, event) {
        const state = this.requireState(current, event);
        const payload = event.payload;
        if (!payload) {
            throw new Error("Inventory receipt requires a payload.");
        }
        this.assertProduct(payload.productId, state);
        this.validatePositiveQuantity(payload.quantity, "Received quantity");
        this.validateCostPrice(payload.costPrice);
        return {
            ...state,
            quantity: state.quantity + payload.quantity,
            costPrice: payload.costPrice,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // ADJUST STOCK
    // =====================================================
    adjust(current, event) {
        const state = this.requireState(current, event);
        const payload = event.payload;
        if (!payload) {
            throw new Error("Inventory adjustment requires a payload.");
        }
        this.assertProduct(payload.productId, state);
        this.validatePositiveQuantity(payload.quantity, "Adjustment quantity");
        if (payload.direction !== "increase" &&
            payload.direction !== "decrease") {
            throw new Error("Invalid inventory adjustment direction.");
        }
        const quantity = payload.direction === "increase"
            ? state.quantity + payload.quantity
            : state.quantity - payload.quantity;
        this.assertNonNegativeStock(quantity, event);
        return {
            ...state,
            quantity,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // TRANSFER STOCK OUT
    // =====================================================
    transfer(current, event) {
        const state = this.requireState(current, event);
        const payload = event.payload;
        if (!payload) {
            throw new Error("Inventory transfer requires a payload.");
        }
        this.assertProduct(payload.productId, state);
        this.validatePositiveQuantity(payload.quantity, "Transfer quantity");
        const quantity = state.quantity - payload.quantity;
        this.assertNonNegativeStock(quantity, event);
        return {
            ...state,
            quantity,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // SALE
    // =====================================================
    sell(current, event) {
        const state = this.requireState(current, event);
        const payload = event.payload;
        if (!payload) {
            throw new Error("Sale event requires an inventory payload.");
        }
        this.assertProduct(payload.productId, state);
        this.validatePositiveQuantity(payload.quantity, "Sold quantity");
        const quantity = state.quantity - payload.quantity;
        this.assertNonNegativeStock(quantity, event);
        return {
            ...state,
            quantity,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // SALE REFUNDED
    // =====================================================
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
    refund(current, event) {
        const payload = event.payload;
        this.validateRefundPayload(payload, event);
        /*
         * Find all refund lines for this inventory product.
         *
         * Multiple lines for the same product are supported.
         */
        const matchingItems = payload.items.filter(item => item.productId === current?.productId);
        /*
         * This refund does not affect the current product.
         */
        if (matchingItems.length === 0) {
            return current;
        }
        /*
         * Only RESTOCK items increase sellable stock.
         *
         * QUARANTINE, DAMAGED and NO_RESTOCK are deliberately
         * excluded from the sellable inventory projection.
         */
        const restockItems = matchingItems.filter(item => item.inventoryDisposition === "RESTOCK");
        if (restockItems.length === 0) {
            return current;
        }
        /*
         * A RESTOCK refund must have an existing inventory
         * projection for the product being restored.
         */
        const state = this.requireState(current, event);
        let restoredQuantity = 0;
        for (const item of restockItems) {
            restoredQuantity += item.quantity;
        }
        this.validatePositiveQuantity(restoredQuantity, "Total refunded quantity");
        const quantity = state.quantity + restoredQuantity;
        if (!Number.isSafeInteger(quantity)) {
            throw new Error(`Refund would exceed safe inventory quantity for product ${state.productId}.`);
        }
        return {
            ...state,
            quantity,
            updatedAt: event.createdAt
        };
    }
    // =====================================================
    // REFUND PAYLOAD VALIDATION
    // =====================================================
    validateRefundPayload(payload, event) {
        if (!payload) {
            throw new Error(`SALE_REFUNDED requires a payload. Event: ${event.id}.`);
        }
        if (!payload.refundId) {
            throw new Error(`SALE_REFUNDED requires refundId. Event: ${event.id}.`);
        }
        if (!payload.originalSaleId) {
            throw new Error(`SALE_REFUNDED requires originalSaleId. Event: ${event.id}.`);
        }
        if (String(payload.status).toUpperCase() !==
            "COMPLETED") {
            throw new Error(`SALE_REFUNDED requires COMPLETED status. Event: ${event.id}.`);
        }
        const totalAmount = this.validateMoney(payload.totalAmount, "Refund total");
        const subtotal = this.validateMoney(payload.subtotal, "Refund subtotal");
        const taxAmount = payload.taxAmount === undefined ||
            payload.taxAmount === null
            ? 0
            : this.validateMoney(payload.taxAmount, "Refund tax amount");
        this.assertMoneyEqual(subtotal + taxAmount, totalAmount, `Refund subtotal + tax does not equal total amount. Event: ${event.id}.`);
        if (totalAmount <= 0) {
            throw new Error(`Refund total must be greater than zero. Event: ${event.id}.`);
        }
        if (!Array.isArray(payload.items) ||
            payload.items.length === 0) {
            throw new Error(`SALE_REFUNDED requires at least one refund item. Event: ${event.id}.`);
        }
        if (!Array.isArray(payload.payments) ||
            payload.payments.length === 0) {
            throw new Error(`SALE_REFUNDED requires at least one refund payment. Event: ${event.id}.`);
        }
        /*
         * Validate every refund item, including items belonging
         * to other inventory projections.
         */
        let itemRefundTotal = 0;
        for (const item of payload.items) {
            if (!item.productId) {
                throw new Error(`Refund item requires productId. Event: ${event.id}.`);
            }
            this.validatePositiveQuantity(item.quantity, "Refund item quantity");
            const lineRefundAmount = this.validateMoney(item.lineRefundAmount, "Refund item line amount");
            const lineCostAmount = this.validateMoney(item.lineCostAmount, "Refund item historical cost");
            if (lineRefundAmount <= 0) {
                throw new Error(`Refund item amount must be greater than zero. Event: ${event.id}.`);
            }
            const disposition = String(item.inventoryDisposition ?? "").toUpperCase();
            if (!INVENTORY_DISPOSITIONS.has(disposition)) {
                throw new Error(`Invalid refund inventory disposition "${disposition}". Event: ${event.id}.`);
            }
            if (disposition === "RESTOCK" &&
                lineCostAmount <= 0) {
                throw new Error(`RESTOCK item requires positive historical cost. Event: ${event.id}.`);
            }
            itemRefundTotal += lineRefundAmount;
        }
        /*
         * Item selling amounts must reconcile to subtotal.
         * lineRefundAmount excludes tax.
         */
        this.assertMoneyEqual(itemRefundTotal, subtotal, `Refund item amounts (${itemRefundTotal}) do not equal refund subtotal (${subtotal}). Event: ${event.id}.`);
        /*
         * Validate that payment amounts reconcile to the refund.
         * The ledger generator performs payment account resolution.
         */
        let paymentTotal = 0;
        for (const payment of payload.payments) {
            if (!payment.paymentMethod) {
                throw new Error(`Refund payment requires paymentMethod. Event: ${event.id}.`);
            }
            const status = String(payment.status ?? "COMPLETED").toUpperCase();
            if (status !== "COMPLETED") {
                throw new Error(`Refund contains a payment that is not completed. Event: ${event.id}.`);
            }
            const amount = this.validateMoney(payment.amount, "Refund payment amount");
            if (amount <= 0) {
                throw new Error(`Refund payment amount must be greater than zero. Event: ${event.id}.`);
            }
            paymentTotal += amount;
        }
        this.assertMoneyEqual(paymentTotal, totalAmount, `Refund payments (${paymentTotal}) do not equal refund total (${totalAmount}). Event: ${event.id}.`);
    }
    // =====================================================
    // STATE GUARD
    // =====================================================
    requireState(state, event) {
        if (!state) {
            throw new Error(`Inventory projection not found for aggregate ${event.aggregateId}. ` +
                `Cannot apply event ${event.type}.`);
        }
        return state;
    }
    // =====================================================
    // PRODUCT VALIDATION
    // =====================================================
    validateProductId(productId) {
        if (typeof productId !== "string" ||
            productId.trim().length === 0) {
            throw new Error("Product ID is required.");
        }
    }
    assertProduct(productId, state) {
        this.validateProductId(productId);
        if (productId !== state.productId) {
            throw new Error(`Product mismatch. Expected ${state.productId}, received ${productId}.`);
        }
    }
    // =====================================================
    // QUANTITY VALIDATION
    // =====================================================
    validateQuantity(quantity, field) {
        if (typeof quantity !== "number" ||
            !Number.isSafeInteger(quantity) ||
            quantity < 0) {
            throw new Error(`${field} must be a non-negative safe integer.`);
        }
    }
    validatePositiveQuantity(quantity, field) {
        if (typeof quantity !== "number" ||
            !Number.isSafeInteger(quantity) ||
            quantity <= 0) {
            throw new Error(`${field} must be a positive safe integer.`);
        }
    }
    // =====================================================
    // COST PRICE VALIDATION
    // =====================================================
    validateCostPrice(costPrice) {
        if (typeof costPrice !== "number" ||
            !Number.isFinite(costPrice) ||
            costPrice < 0) {
            throw new Error("Cost price must be a non-negative finite number.");
        }
    }
    // =====================================================
    // MONEY VALIDATION
    // =====================================================
    validateMoney(value, field) {
        if (typeof value !== "number" ||
            !Number.isFinite(value) ||
            value < 0) {
            throw new Error(`${field} must be a non-negative finite number.`);
        }
        return Math.round((value + Number.EPSILON) * 100) / 100;
    }
    assertMoneyEqual(first, second, message) {
        const firstMinor = Math.round((first + Number.EPSILON) * 100);
        const secondMinor = Math.round((second + Number.EPSILON) * 100);
        if (firstMinor !== secondMinor) {
            throw new Error(message);
        }
    }
    // =====================================================
    // STOCK VALIDATION
    // =====================================================
    assertNonNegativeStock(quantity, event) {
        if (!Number.isSafeInteger(quantity) ||
            quantity < 0) {
            throw new Error(`Insufficient inventory for aggregate ${event.aggregateId}. ` +
                `Event ${event.type} would result in invalid or negative stock.`);
        }
    }
}
