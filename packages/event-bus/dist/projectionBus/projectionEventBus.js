export class ProjectionEventBus {
    constructor(batchExecutor) {
        this.batchExecutor = batchExecutor;
        this.consumers = new Set();
    }
    subscribe(consumer) {
        this.consumers.add(consumer);
    }
    unsubscribe(consumer) {
        this.consumers.delete(consumer);
    }
    getConsumers() {
        return [...this.consumers];
    }
    async publish(event) {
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
    async publishMany(events) {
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
        const lifecycleConsumers = consumers;
        const operations = [];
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
                    const consumerOperations = consumer.buildOperations([event]);
                    operations.push(...consumerOperations);
                }
            }
            /*
             * Exactly one transaction for the complete
             * projection batch.
             */
            if (operations.length > 0) {
                await this.batchExecutor(operations);
            }
        }
        catch (error) {
            /*
             * The transaction did not complete successfully.
             * Clear temporary consumer state.
             */
            await Promise.allSettled(lifecycleConsumers.map(async (consumer) => {
                await consumer.afterRollback?.();
            }));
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
    async publishHistoricalMany(events) {
        if (events.length === 0) {
            return;
        }
        if (!this.batchExecutor) {
            throw new Error("Historical projection rebuild requires an atomic batch executor.");
        }
        const consumers = [...this.consumers];
        const lifecycleConsumers = consumers;
        const operations = [];
        try {
            for (const event of events) {
                for (const consumer of consumers) {
                    const consumerOperations = consumer.buildOperations([event]);
                    operations.push(...consumerOperations);
                }
            }
            if (operations.length > 0) {
                await this.batchExecutor(operations);
            }
        }
        catch (error) {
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
    resetHistoricalBuildState() {
        const consumers = [...this.consumers];
        for (const consumer of consumers) {
            consumer.resetBuildState?.();
        }
    }
}
