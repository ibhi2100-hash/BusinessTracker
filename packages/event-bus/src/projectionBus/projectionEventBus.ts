
import {
    ProjectionConsumer,
} from "../contracts/EventBus.js";

import {
    DomainEvent,
    SQLiteStatementOperation,
} from "@business/shared-types";

export type ProjectionBatchExecutor = (
    operations: readonly SQLiteStatementOperation[]
) => Promise<void>;

/**
 * Optional lifecycle contract for consumers that need
 * preparation and cleanup around an atomic projection batch.
 */
type LifecycleProjectionConsumer =
    ProjectionConsumer<DomainEvent> & {
        prepareLiveState?: (
            events: readonly DomainEvent[]
        ) => Promise<void>;

        afterCommit?: (
            events: readonly DomainEvent[]
        ) => void | Promise<void>;

        afterRollback?: () => void | Promise<void>;

        resetBuildState?: () => void;
    };

export class ProjectionEventBus {

    private readonly consumers =
        new Set<ProjectionConsumer<DomainEvent>>();

    constructor(
        private readonly batchExecutor?: ProjectionBatchExecutor
    ) {}

    subscribe(
        consumer: ProjectionConsumer<DomainEvent>
    ): void {
        this.consumers.add(consumer);
    }

    unsubscribe(
        consumer: ProjectionConsumer<DomainEvent>
    ): void {
        this.consumers.delete(consumer);
    }

    getConsumers():
        readonly ProjectionConsumer<DomainEvent>[] {
        return [...this.consumers];
    }

    async publish(
        event: DomainEvent
    ): Promise<void> {
        await this.publishMany([event]);
    }

    /**
     * LIVE PROJECTION PUBLICATION
     *
     * Sequence:
     * 1. Prepare every consumer using the complete event batch.
     * 2. Build operations in event order and consumer order.
     * 3. Execute all operations in one transaction.
     * 4. Notify consumers after successful commit.
     *
     * If preparation, operation building, or transaction execution
     * fails, all consumers receive rollback cleanup.
     */
    async publishMany(
        events: readonly DomainEvent[]
    ): Promise<void> {

        if (events.length === 0) {
            return;
        }

        const consumers = [...this.consumers];

        // ---------------------------------------------
        // LEGACY MODE
        // ---------------------------------------------

        if (!this.batchExecutor) {

            for (const event of events) {
                for (const consumer of consumers) {
                    await consumer.handle([event]);
                }
            }

            return;
        }

        const lifecycleConsumers =
            consumers as LifecycleProjectionConsumer[];

        const operations: SQLiteStatementOperation[] = [];

        // ---------------------------------------------
        // PREPARE + BUILD + TRANSACTION
        // ---------------------------------------------

        try {

            /*
             * IMPORTANT:
             * Prepare using the COMPLETE batch.
             *
             * InventoryConsumer needs this to determine
             * whether a creation event precedes a sale.
             */
            for (const consumer of lifecycleConsumers) {

                if (consumer.prepareLiveState) {
                    await consumer.prepareLiveState(events);
                }
            }

            /*
             * Preserve event order, then consumer order.
             *
             * Each consumer builds operations without writing
             * independently to the database.
             */
            for (const event of events) {

                for (const consumer of consumers) {

                    const consumerOperations =
                        consumer.buildOperations([event]);

                    operations.push(
                        ...consumerOperations
                    );
                }
            }

            /*
             * Exactly one transaction for the complete
             * projection batch.
             */
            if (operations.length > 0) {
                await this.batchExecutor(operations);
            }

        } catch (error) {

            /*
             * The transaction did not complete successfully.
             * Clear temporary consumer state.
             */
            await Promise.allSettled(
                lifecycleConsumers.map(async consumer => {
                    await consumer.afterRollback?.();
                })
            );

            throw error;
        }

        // ---------------------------------------------
        // AFTER COMMIT
        // ---------------------------------------------

        /*
         * This is deliberately outside the try/catch above.
         *
         * The database has already committed. A notification
         * failure must not be treated as a database rollback.
         */
        for (const consumer of lifecycleConsumers) {
            await consumer.afterCommit?.(events);
        }
    }

    /**
     * HISTORICAL REBUILD PUBLICATION
     *
     * Do not call prepareLiveState().
     *
     * Consumers reconstruct their state from the ordered
     * historical event stream using their rebuild state.
     *
     * Call resetBuildState() once before starting a fresh
     * complete historical replay, not between successful batches.
     */
    async publishHistoricalMany(
        events: readonly DomainEvent[]
    ): Promise<void> {

        if (events.length === 0) {
            return;
        }

        if (!this.batchExecutor) {
            throw new Error(
                "Historical projection rebuild requires an atomic batch executor."
            );
        }

        const consumers = [...this.consumers];

        const lifecycleConsumers =
            consumers as LifecycleProjectionConsumer[];

        const operations: SQLiteStatementOperation[] = [];

        try {

            for (const event of events) {

                for (const consumer of consumers) {

                    const historicalConsumer = consumer as
                        ProjectionConsumer<DomainEvent> & {
                            buildHistoricalOperations?: (
                                events: readonly DomainEvent[]
                            ) => SQLiteStatementOperation[];
                        };

                    const consumerOperations =
                        historicalConsumer.buildHistoricalOperations
                            ? historicalConsumer.buildHistoricalOperations([event])
                            : consumer.buildOperations([event]);
                    operations.push(
                        ...consumerOperations
                    );
                }
            }

            if (operations.length > 0) {
                await this.batchExecutor(operations);
            }

        } catch (error) {

            /*
             * buildOperations() mutates in-memory rebuild state.
             * If this batch fails, restart the complete rebuild
             * from its beginning rather than continuing with
             * potentially advanced in-memory state.
             */
            for (const consumer of lifecycleConsumers) {
                consumer.resetBuildState?.();
            }

            throw error;
        }
    }

    /**
     * Reset all consumers before starting a fresh historical replay.
     */
    resetHistoricalBuildState(): void {

        const consumers =
            [...this.consumers] as LifecycleProjectionConsumer[];

        for (const consumer of consumers) {
            consumer.resetBuildState?.();
        }
    }
}
