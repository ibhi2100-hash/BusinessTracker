
import type {
    ProjectionConsumer,
} from "@business/event-bus";

import {
    salesEventType,
} from "@business/shared-types";

import type {
    DomainEvent,
} from "@business/shared-types";

import type {
    SalesEventPayload,
} from "@business/projection-families";

import {
    SalesReducer,
} from "@business/projection-families";

import {
    SQLiteSalesRepository,
} from "../repositories/SQLiteProjectionRepository/SQLiteSalesRepository";

import {
    changeNotifier,
} from "./changeNoifier";

import type {
    SQLiteStatementOperation,
} from "../../../../storage/statement/worker/WorkerProtocol";

// =====================================================
// SALES CONSUMER
// =====================================================

export class SalesConsumer
    implements ProjectionConsumer<DomainEvent<SalesEventPayload>> {

    readonly name = "sales";

    private readonly repository: SQLiteSalesRepository;

    private readonly reducer: SalesReducer;

    /**
     * Live projection state.
     *
     * Loaded from SQLite by prepareLiveState().
     * Used only during live projection operation building.
     */
    private readonly liveStates = new Map<string, any>();

    /**
     * Historical rebuild state.
     *
     * Reconstructed from ordered historical events.
     */
    private readonly rebuildStates = new Map<string, any>();

    /**
     * Tracks whether live state preparation has completed.
     */
    private liveStatePrepared = false;

    /**
     * Tracks whether the current batch changes sales.
     */
    private pendingSalesChange = false;

    constructor(
        repository: SQLiteSalesRepository
    ) {

        this.repository = repository;

        this.reducer = new SalesReducer();

    }

    // =================================================
    // LIVE STATE PREPARATION
    // =================================================

    /**
     * Loads existing sale projections required by
     * mutation events.
     *
     * SALE_ADDED establishes a new sale state.
     *
     * SALE_VOIDED and SALE_REFUNDED require an existing
     * sale unless SALE_ADDED for that sale has already
     * appeared earlier in the same batch.
     *
     * No database writes are performed here.
     */
    async prepareLiveState(
        events: readonly DomainEvent<SalesEventPayload>[]
    ): Promise<void> {

        this.resetLiveState();

        const preparedSaleIds = new Set<string>();

        try {

            for (const event of events) {

                if (!this.isSalesEvent(event)) {
                    continue;
                }

                const saleId = this.getSaleId(event);

                // -------------------------------------
                // SALE CREATION
                // -------------------------------------

                if (event.type === salesEventType.SALE_ADDED) {

                    // The creation event will establish
                    // the initial state during reduction.
                    preparedSaleIds.add(saleId);

                    continue;
                }

                // -------------------------------------
                // A previous event already established
                // this sale's state in the current batch.
                // -------------------------------------

                if (preparedSaleIds.has(saleId)) {
                    continue;
                }

                // -------------------------------------
                // LOAD EXISTING SALE
                // -------------------------------------

                const existing =
                    await this.repository.findById(saleId);

                if (!existing) {

                    throw new Error(
                        `Sales projection not found for sale ${saleId}. ` +
                        `Business: ${event.businessId}, ` +
                        `Branch: ${event.branchId}, ` +
                        `Event: ${event.type}, ` +
                        `Aggregate: ${event.aggregateId}.`
                    );

                }

                this.liveStates.set(saleId, existing);

                preparedSaleIds.add(saleId);

            }

            this.liveStatePrepared = true;

        } catch (error) {

            this.resetLiveState();

            throw error;

        }
    }

    // =================================================
    // PROJECTION OPERATION BUILDER
    // =================================================

    /**
     * Generates SQLite operations for the sales projection.
     *
     * This method performs no database reads or writes.
     *
     * Live mode:
     *   Uses liveStates populated by prepareLiveState().
     *
     * Rebuild mode:
     *   Uses rebuildStates populated from historical events.
     *
     * All operations are returned to the projection bus
     * for inclusion in its shared transaction.
     */
    buildOperations(
        events: readonly DomainEvent<SalesEventPayload>[]
    ): SQLiteStatementOperation[] {

        const operations: SQLiteStatementOperation[] = [];

        const states = this.liveStatePrepared
            ? this.liveStates
            : this.rebuildStates;

        for (const event of events) {

            if (!this.isSalesEvent(event)) {
                continue;
            }

            const saleId = this.getSaleId(event);

            const existing = states.get(saleId) ?? null;

            // =========================================
            // SALE ADDED
            // =========================================

            if (event.type === salesEventType.SALE_ADDED) {

                if (existing) {

                    throw new Error(
                        `Duplicate SALE_ADDED event for sale ${saleId}. ` +
                        `A sale with this ID already exists in the current batch state.`
                    );

                }

                const sale = this.reducer.reduce(
                    null,
                    event
                );

                if (!sale) {

                    throw new Error(
                        `Sales reducer returned an empty state ` +
                        `for SALE_ADDED. Sale: ${saleId}.`
                    );

                }

                states.set(saleId, sale);

                operations.push(
                    this.repository.upsertOperation(sale)
                );

                this.markSalesChanged();

                continue;
            }

            // =========================================
            // SALE VOIDED
            // =========================================

            if (event.type === salesEventType.SALE_VOIDED) {

                if (!existing) {

                    throw new Error(
                        `Cannot void sale ${saleId}. ` +
                        `Existing sale state is missing. ` +
                        `Business: ${event.businessId}, ` +
                        `Branch: ${event.branchId}, ` +
                        `Aggregate: ${event.aggregateId}.`
                    );

                }

                const voided = this.reducer.reduce(
                    existing,
                    event
                );

                if (!voided) {

                    throw new Error(
                        `Sales reducer returned an empty state ` +
                        `for SALE_VOIDED. Sale: ${saleId}.`
                    );

                }

                states.set(saleId, voided);

                operations.push(
                    this.repository.updateOperation(voided)
                );

                this.markSalesChanged();

                continue;
            }

            // =========================================
            // SALE REFUNDED
            // =========================================

            if (event.type === salesEventType.SALE_REFUNDED) {

                if (!existing) {

                    throw new Error(
                        `Cannot refund sale ${saleId}. ` +
                        `Existing sale state is missing. ` +
                        `Business: ${event.businessId}, ` +
                        `Branch: ${event.branchId}, ` +
                        `Aggregate: ${event.aggregateId}.`
                    );

                }

                const refunded = this.reducer.reduce(
                    existing,
                    event
                );

                if (!refunded) {

                    throw new Error(
                        `Sales reducer returned an empty state ` +
                        `for SALE_REFUNDED. Sale: ${saleId}.`
                    );

                }

                states.set(saleId, refunded);

                operations.push(
                    this.repository.updateOperation(refunded)
                );

                this.markSalesChanged();

                continue;
            }
        }

        return operations;
    }

    // =================================================
    // AFTER COMMIT
    // =================================================

    /**
     * Called only after the complete projection transaction
     * has committed successfully.
     */
    afterCommit(
        _events: readonly DomainEvent<SalesEventPayload>[]
    ): void {

        if (this.pendingSalesChange) {

            changeNotifier.notify(["sales"]);

        }

        this.resetLiveState();
    }

    // =================================================
    // AFTER ROLLBACK
    // =================================================

    /**
     * Called when operation preparation or the shared
     * projection transaction fails.
     */
    afterRollback(): void {

        this.resetLiveState();

    }

    // =================================================
    // LIVE STATE RESET
    // =================================================

    resetLiveState(): void {

        this.liveStates.clear();

        this.liveStatePrepared = false;

        this.pendingSalesChange = false;

    }

    // =================================================
    // HISTORICAL REBUILD RESET
    // =================================================

    /**
     * Call before starting a fresh historical rebuild.
     *
     * Do not call between batches of the same rebuild.
     */
    resetBuildState(): void {

        this.rebuildStates.clear();

    }

    // =================================================
    // CHANGE TRACKING
    // =================================================

    private markSalesChanged(): void {

        if (this.liveStatePrepared) {

            this.pendingSalesChange = true;

        }

    }

    // =================================================
    // LEGACY DIRECT HANDLER
    // =================================================

    /**
     * Compatibility handler for non-atomic execution paths.
     *
     * New live projection processing must use:
     *
     * prepareLiveState()
     * buildOperations()
     * transaction.run()
     * afterCommit()
     *
     * This method writes independently and must not be
     * invoked by the new atomic projection bus.
     */
    async handle(
        events: readonly DomainEvent<SalesEventPayload>[]
    ): Promise<void> {

        const states = new Map<string, any>();

        let salesChanged = false;

        for (const event of events) {

            if (!this.isSalesEvent(event)) {
                continue;
            }

            const saleId = this.getSaleId(event);

            const existing =
                states.get(saleId) ??
                (
                    event.type === salesEventType.SALE_ADDED
                        ? null
                        : await this.repository.findById(saleId)
                );

            // -----------------------------------------
            // SALE ADDED
            // -----------------------------------------

            if (event.type === salesEventType.SALE_ADDED) {

                if (existing) {

                    throw new Error(
                        `Sale ${saleId} already exists.`
                    );

                }

                const sale = this.reducer.reduce(
                    null,
                    event
                );

                if (!sale) {

                    throw new Error(
                        `Sales reducer returned an empty state ` +
                        `for SALE_ADDED. Sale: ${saleId}.`
                    );

                }

                await this.repository.upsert(sale);

                states.set(saleId, sale);

                salesChanged = true;

                continue;
            }

            // -----------------------------------------
            // EXISTING SALE REQUIRED
            // -----------------------------------------

            if (!existing) {

                throw new Error(
                    `Sales projection not found for sale ${saleId}. ` +
                    `Cannot process ${event.type}.`
                );

            }

            // -----------------------------------------
            // REDUCE MUTATION
            // -----------------------------------------

            const next = this.reducer.reduce(
                existing,
                event
            );

            if (!next) {

                throw new Error(
                    `Sales reducer returned an empty state ` +
                    `for ${event.type}. Sale: ${saleId}.`
                );

            }

            await this.repository.upsert(next);

            states.set(saleId, next);

            salesChanged = true;
        }

        if (salesChanged) {

            changeNotifier.notify(["sales"]);

        }
    }

    // =================================================
    // EVENT CLASSIFICATION
    // =================================================

    private isSalesEvent(
        event: DomainEvent<SalesEventPayload>
    ): boolean {

        switch (event.type) {

            case salesEventType.SALE_ADDED:

            case salesEventType.SALE_VOIDED:

            case salesEventType.SALE_REFUNDED:

                return true;

            default:

                return false;
        }
    }

    // =================================================
    // SALE ID EXTRACTION
    // =================================================

    /**
     * Uses the same aggregateId contract already used
     * by the original SalesConsumer.
     */
    
  private getSaleId(
      event: DomainEvent<SalesEventPayload>
  ): string {

      /*
      * SALE_REFUNDED belongs to a REFUND aggregate.
      *
      * Its aggregateId identifies the refund, not the
      * original sale being updated.
      *
      * The original sale ID is explicitly supplied
      * in the canonical refund payload.
      */
      const saleId =
          event.type === salesEventType.SALE_REFUNDED
              ? (event.payload as any)?.originalSaleId
              : event.aggregateId;

      if (
          typeof saleId !== "string" ||
          saleId.trim().length === 0
      ) {

          throw new Error(
              `Invalid sales event. ` +
              `Missing originalSaleId for SALE_REFUNDED ` +
              `or aggregateId for ${event.type}. ` +
              `Aggregate: ${event.aggregateId}.`
          );

      }

      return saleId;
  }

}
