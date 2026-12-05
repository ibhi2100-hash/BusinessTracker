
import type { ProjectionConsumer } from "@business/event-bus";

import {
    OpeningEventType,
    InventoryEventType,
    salesEventType,
} from "@business/shared-types";

import type {
    DomainEvent,
    Inventory,
} from "@business/shared-types";

import { InventoryReducer } from "@business/projection-families";

import {
    SQLiteInventoryRepository,
} from "../repositories/SQLiteProjectionRepository/SQLiteInventoryRepository";

import { changeNotifier } from "./changeNoifier";

import type {
    SQLiteStatementOperation,
} from "../../../../storage/statement/worker/WorkerProtocol";

// =====================================================
// INVENTORY CONSUMER
// =====================================================

export class InventoryConsumer
    implements ProjectionConsumer<DomainEvent<any>> {

    readonly name = "inventories";

    private readonly repository: SQLiteInventoryRepository;

    private readonly reducer: InventoryReducer;

    /**
     * Live projection state.
     *
     * Seeded from SQLite by prepareLiveState().
     * Used only while preparing a live projection batch.
     */
    private readonly liveStates = new Map<string, Inventory>();

    /**
     * Historical rebuild state.
     *
     * Reconstructed from ordered historical events.
     * Never populated from the live projection.
     */
    private readonly rebuildStates = new Map<string, Inventory>();

    private liveStatePrepared = false;

    /**
     * Tracks whether the current live batch actually
     * generated inventory projection operations.
     */
    private pendingInventoryChange = false;

    private pendingSalesChange = false;

    constructor(
        repository: SQLiteInventoryRepository
    ) {
        this.repository = repository;
        this.reducer = new InventoryReducer();
    }

    // =================================================
    // LIVE STATE PREPARATION
    // =================================================

    /**
     * Must be called by the live projection bus before
     * buildOperations().
     *
     * Loads the current inventory state from SQLite for
     * products whose first event in this batch is not
     * an inventory creation event.
     *
     * If a creation event appears first, the reducer
     * will establish the state from that event instead.
     *
     * IMPORTANT:
     * This method reads state but does not write to SQLite.
     */
      
  async prepareLiveState(
      events: readonly DomainEvent<any>[]
  ): Promise<void> {

      this.resetLiveState();

      const seededKeys = new Set<string>();
      const creationKeys = new Set<string>();

      try {

          for (const event of events) {

              if (!this.isInventoryEvent(event)) {
                  continue;
              }

              /*
              * IMPORTANT:
              * Expand multi-item events before accessing productId.
              *
              * SALE_ADDED:
              *   One event becomes one event per sold product.
              *
              * SALE_REFUNDED:
              *   One event becomes one event per RESTOCK item.
              *   Other refund dispositions do not affect inventory.
              */
              const itemEvents =
                  this.expandInventoryEvents(event);

              for (const itemEvent of itemEvents) {

                  const productId =
                      this.getProductId(itemEvent);

                  const stateKey = this.getStateKey(
                      itemEvent,
                      productId
                  );

                  // -------------------------------------
                  // CREATION EVENT
                  // -------------------------------------

                  if (this.isCreationEvent(itemEvent)) {

                      creationKeys.add(stateKey);

                      continue;
                  }

                  // -------------------------------------
                  // STATE ALREADY CREATED IN THIS BATCH
                  // -------------------------------------

                  if (creationKeys.has(stateKey)) {
                      continue;
                  }

                  // -------------------------------------
                  // STATE ALREADY LOADED
                  // -------------------------------------

                  if (seededKeys.has(stateKey)) {
                      continue;
                  }

                  // -------------------------------------
                  // VALIDATE BUSINESS CONTEXT
                  // -------------------------------------

                  if (
                      !itemEvent.businessId ||
                      !itemEvent.branchId
                  ) {

                      throw new Error(
                          `Cannot prepare live inventory state. ` +
                          `Missing businessId or branchId for event ${itemEvent.type}.`
                      );

                  }

                  // -------------------------------------
                  // LOAD CURRENT INVENTORY
                  // -------------------------------------

                  const current =
                      await this.repository.findByProductBranch(
                          productId,
                          itemEvent.branchId,
                          itemEvent.businessId
                      );

                  if (!current) {

                      throw new Error(
                          `Inventory projection not found for product ${productId}. ` +
                          `Business: ${itemEvent.businessId}, ` +
                          `Branch: ${itemEvent.branchId}, ` +
                          `Event: ${itemEvent.type}, ` +
                          `Aggregate: ${itemEvent.aggregateId}. ` +
                          `Ensure opening inventory has been created.`
                      );

                  }

                  this.liveStates.set(
                      stateKey,
                      current
                  );

                  seededKeys.add(stateKey);
              }
          }

          this.liveStatePrepared = true;

      } catch (error) {

          this.resetLiveState();

          throw error;
      }
  }


    // =================================================
    // ATOMIC PROJECTION OPERATION BUILDER
    // =================================================

    /**
     * Builds inventory SQLite operations.
     *
     * This method performs no database reads or writes.
     *
     * Live processing:
     *   Uses liveStates populated by prepareLiveState().
     *
     * Historical rebuilding:
     *   Uses rebuildStates populated by historical events.
     *
     * The projection bus must execute the returned
     * operations together with operations from every
     * other projection consumer in one transaction.
     */
    buildOperations(
        events: readonly DomainEvent<any>[]
    ): SQLiteStatementOperation[] {

        const operations: SQLiteStatementOperation[] = [];

        const states = this.liveStatePrepared
            ? this.liveStates
            : this.rebuildStates;

        for (const event of events) {

            if (!this.isInventoryEvent(event)) {
                continue;
            }

            const itemEvents = this.expandInventoryEvents(event);

            for (const itemEvent of itemEvents) {

                const productId = this.getProductId(itemEvent);

                const stateKey = this.getStateKey(
                    itemEvent,
                    productId
                );

                let current: Inventory | null = null;

                // -------------------------------------
                // Determine current state
                // -------------------------------------

                if (!this.isCreationEvent(itemEvent)) {

                    current = states.get(stateKey) ?? null;

                    if (!current) {

                        const mode = this.liveStatePrepared
                            ? "live projection"
                            : "historical rebuild";

                        throw new Error(
                            `Inventory state missing for product ${productId}. ` +
                            `Mode: ${mode}. ` +
                            `Business: ${itemEvent.businessId}, ` +
                            `Branch: ${itemEvent.branchId}, ` +
                            `Event: ${itemEvent.type}, ` +
                            `Aggregate: ${itemEvent.aggregateId}. ` +
                            (
                                this.liveStatePrepared
                                    ? "Ensure prepareLiveState() loaded the existing inventory."
                                    : "Ensure the inventory creation event is included before subsequent inventory events."
                            )
                        );

                    }
                }

                // -------------------------------------
                // Reduce event
                // -------------------------------------

                const next = this.reducer.reduce(
                    current,
                    itemEvent
                );

                if (!next) {

                    throw new Error(
                        `Inventory reducer returned an empty state. ` +
                        `Event: ${itemEvent.type}, ` +
                        `Product: ${productId}, ` +
                        `Aggregate: ${itemEvent.aggregateId}.`
                    );

                }

                // -------------------------------------
                // Update in-memory batch state
                // -------------------------------------

                states.set(stateKey, next);

                // -------------------------------------
                // Generate SQLite operation
                // -------------------------------------

                operations.push(
                    this.repository.upsertOperation(next)
                );

                if (this.liveStatePrepared) {
                    this.pendingInventoryChange = true;

                    if (
                        itemEvent.type === salesEventType.SALE_ADDED ||
                        itemEvent.type === salesEventType.SALE_REFUNDED
                    ) {
                        this.pendingSalesChange = true;
                    }
                }
            }
        }

        return operations;
    }

    // =================================================
    // AFTER COMMIT
    // =================================================

    /**
     * Called by the projection bus only after the
     * complete projection transaction commits.
     *
     * Notifications must never be sent from
     * buildOperations().
     */
    afterCommit(
        _events: readonly DomainEvent<any>[]
    ): void {

        const changedProjections: string[] = [];

        if (this.pendingInventoryChange) {
            changedProjections.push("inventories");
        }

        if (this.pendingSalesChange) {
            changedProjections.push("sales");
        }

        if (changedProjections.length > 0) {
            changeNotifier.notify(changedProjections);
        }

        // Release temporary live state after commit.
        this.resetLiveState();
    }

    // =================================================
    // LIVE ROLLBACK CLEANUP
    // =================================================

    /**
     * The projection bus should call this when its
     * transaction fails or operation preparation fails.
     *
     * It prevents partially prepared in-memory state
     * from contaminating the next live operation.
     */
    afterRollback(): void {
        this.resetLiveState();
    }

    resetLiveState(): void {

        this.liveStates.clear();

        this.liveStatePrepared = false;

        this.pendingInventoryChange = false;

        this.pendingSalesChange = false;
    }

    // =================================================
    // HISTORICAL REBUILD RESET
    // =================================================

    /**
     * Call before starting a fresh historical rebuild.
     *
     * Do not call between batches belonging to the same
     * historical rebuild.
     */
    resetBuildState(): void {
        this.rebuildStates.clear();
    }

    // =================================================
    // LEGACY DIRECT HANDLER
    // =================================================

    /**
     * Compatibility handler for consumers or execution
     * paths that still use EventConsumer.handle().
     *
     * WARNING:
     * This method performs sequential independent writes.
     * It is not the atomic projection-bus execution path.
     *
     * New live operations should use:
     * prepareLiveState -> buildOperations -> transaction
     * -> afterCommit.
     */
    async handle(
        events: readonly DomainEvent<any>[]
    ): Promise<void> {

        const states = new Map<string, Inventory>();

        let inventoryChanged = false;

        let salesChanged = false;

        for (const event of events) {

            if (!this.isInventoryEvent(event)) {
                continue;
            }

            const itemEvents = this.expandInventoryEvents(event);

            for (const itemEvent of itemEvents) {

                const productId = this.getProductId(itemEvent);

                const stateKey = this.getStateKey(
                    itemEvent,
                    productId
                );

                let current: Inventory | null = null;

                if (!this.isCreationEvent(itemEvent)) {

                    current = states.get(stateKey) ?? null;
                    if(!itemEvent.businessId || !itemEvent.branchId) {

                        throw new Error(
                            `Cannot build inventory state. ` +
                            `Missing businessId or branchId for event ${itemEvent.type}.`
                        );

                    }
                    if (!current) {

                        current =
                            await this.repository.findByProductBranch(
                                productId,
                                itemEvent.branchId,
                                itemEvent.businessId
                            );

                    }

                    if (!current) {

                        throw new Error(
                            `Inventory projection not found for product ${productId}. ` +
                            `Business: ${itemEvent.businessId}, ` +
                            `Branch: ${itemEvent.branchId}, ` +
                            `Event: ${itemEvent.type}.`
                        );

                    }
                }

                const next = this.reducer.reduce(
                    current,
                    itemEvent
                );

                if (!next) {

                    throw new Error(
                        `Inventory reducer returned an empty state ` +
                        `for event ${itemEvent.type}, ` +
                        `product ${productId}.`
                    );

                }

                await this.repository.upsert(next);

                states.set(stateKey, next);

                inventoryChanged = true;

                if (
                    itemEvent.type === salesEventType.SALE_ADDED ||
                    itemEvent.type === salesEventType.SALE_REFUNDED
                ) {
                    salesChanged = true;
                }
            }
        }

        const changedProjections: string[] = [];

        if (inventoryChanged) {
            changedProjections.push("inventories");
        }

        if (salesChanged) {
            changedProjections.push("sales");
        }

        if (changedProjections.length > 0) {
            changeNotifier.notify(changedProjections);
        }
    }

    // =================================================
    // EVENT CLASSIFICATION
    // =================================================

    private isInventoryEvent(
        event: DomainEvent<any>
    ): boolean {

        switch (event.type) {

            case OpeningEventType.OPENING_INVENTORY_CREATED:

            case InventoryEventType.INVENTORY_ADDED:

            case InventoryEventType.INVENTORY_UPDATED:

            case InventoryEventType.INVENTORY_RECEIVED:

            case InventoryEventType.INVENTORY_ADJUSTED:

            case InventoryEventType.INVENTORY_TRANSFER:

            case salesEventType.SALE_ADDED:

            case salesEventType.SALE_REFUNDED:

                return true;

            default:

                return false;
        }
    }

    // =================================================
    // CREATION EVENT CLASSIFICATION
    // =================================================

    private isCreationEvent(
        event: DomainEvent<any>
    ): boolean {

        return (
            event.type === OpeningEventType.OPENING_INVENTORY_CREATED ||
            event.type === InventoryEventType.INVENTORY_ADDED
        );
    }

    // =================================================
    // EVENT EXPANSION
    // =================================================

    /**
     * Converts multi-item sale/refund events into
     * item-level reducer events.
     *
     * SALE_REFUNDED:
     * Only RESTOCK items affect sellable inventory.
     *
     * SALE_ADDED:
     * Supports either a single-product payload or an
     * items array.
     *
     * Other inventory events retain their original shape.
     */
    private expandInventoryEvents(
        event: DomainEvent<any>
    ): DomainEvent<any>[] {

        const payload = event.payload;

        if (!payload || typeof payload !== "object") {

            throw new Error(
                `Invalid inventory event payload for ${event.type}.`
            );

        }

        if (event.type === salesEventType.SALE_REFUNDED) {

            if (!Array.isArray(payload.items)) {

                throw new Error(
                    `SALE_REFUNDED event ${event.aggregateId} ` +
                    `must contain an items array.`
                );

            }

            return payload.items
                .filter((item: any) =>
                    item.inventoryDisposition === "RESTOCK"
                )
                .map((item: any) => ({
                    ...event,
                    payload: {
                        ...payload,
                        ...item,
                        productId: item.productId,
                        quantity: item.quantity,
                    },
                }));
        }

        if (
            event.type === salesEventType.SALE_ADDED &&
            Array.isArray(payload.items)
        ) {

            return payload.items.map((item: any) => ({
                ...event,
                payload: {
                    ...payload,
                    ...item,
                    productId: item.productId,
                    quantity: item.quantity,
                },
            }));
        }

        return [event];
    }

    // =================================================
    // PRODUCT ID EXTRACTION
    // =================================================

    private getProductId(
        event: DomainEvent<any>
    ): string {

        const productId = event.payload?.productId;

        if (
            typeof productId !== "string" ||
            productId.trim().length === 0
        ) {

            throw new Error(
                `Invalid inventory event payload. ` +
                `Missing productId for event ${event.type}, ` +
                `aggregate ${event.aggregateId}.`
            );

        }

        return productId;
    }

    // =================================================
    // STATE KEY
    // =================================================

    private getStateKey(
        event: DomainEvent<any>,
        productId: string
    ): string {

        if (
            !event.businessId ||
            !event.branchId
        ) {

            throw new Error(
                `Cannot build inventory state key. ` +
                `Missing businessId or branchId for event ${event.type}.`
            );

        }

        return [
            event.businessId,
            event.branchId,
            productId,
        ].join(":");
    }
}
