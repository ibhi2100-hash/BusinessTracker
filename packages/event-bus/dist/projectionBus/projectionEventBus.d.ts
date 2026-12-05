import { ProjectionConsumer } from "../contracts/EventBus.js";
import { DomainEvent, SQLiteStatementOperation } from "@business/shared-types";
export type ProjectionBatchExecutor = (operations: readonly SQLiteStatementOperation[]) => Promise<void>;
export declare class ProjectionEventBus {
    private readonly batchExecutor?;
    private readonly consumers;
    constructor(batchExecutor?: ProjectionBatchExecutor | undefined);
    subscribe(consumer: ProjectionConsumer<DomainEvent>): void;
    unsubscribe(consumer: ProjectionConsumer<DomainEvent>): void;
    getConsumers(): readonly ProjectionConsumer<DomainEvent>[];
    publish(event: DomainEvent): Promise<void>;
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
    publishMany(events: readonly DomainEvent[]): Promise<void>;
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
    publishHistoricalMany(events: readonly DomainEvent[]): Promise<void>;
    /**
     * Reset all consumers before starting a fresh historical replay.
     */
    resetHistoricalBuildState(): void;
}
