
import type { ProjectionConsumer } from "@business/event-bus";
import {
  BusinessEventTypes,
  type Business,
  type DomainEvent,
  type SQLiteStatementOperation,
} from "@business/shared-types";

import { BusinessReducer } from "@business/projection-families";
import type { BusinessPayload } from "@business/projection-families";

import { SQLiteBusinessRepository } from "../repositories/SQLiteProjectionRepository/SQLiteBusinessRepository";
import { changeNotifier } from "./changeNoifier";

export class BusinessConsumer implements ProjectionConsumer<DomainEvent> {
  readonly name = "businesses";

  private readonly repository: SQLiteBusinessRepository;
  private readonly reducer = new BusinessReducer();

  /**
   * Temporary state for one live projection batch.
   *
   * This state is populated by prepareLiveState(),
   * updated by buildOperations(), and cleared after
   * commit or rollback.
   */
  private readonly liveStates = new Map<string, Business | null>();

  /**
   * Separate state for historical projection rebuilding.
   */
  private buildStates = new Map<string, Business | null>();

  constructor(repository: SQLiteBusinessRepository) {
    this.repository = repository;
  }

  private getBusinessId(event: DomainEvent): string {
    const businessId = event.aggregateId || event.businessId;

    if (!businessId) {
      throw new Error(
        `BusinessConsumer: missing business ID for event ${event.type}.`
      );
    }

    return businessId;
  }

  /**
   * LIVE PROCESSING
   *
   * Called once with the complete batch before buildOperations().
   *
   * For an activation event, load the existing projection.
   * For a creation event, start from null.
   *
   * The map remains available while buildOperations() processes
   * the events individually.
   */
  async prepareLiveState(
    events: readonly DomainEvent[]
  ): Promise<void> {
    this.liveStates.clear();

    for (const event of events) {
      if (
        event.type !== BusinessEventTypes.BUSINESS_CREATED &&
        event.type !== BusinessEventTypes.BUSINESS_ACTIVATION
      ) {
        continue;
      }

      const businessId = this.getBusinessId(event);

      // Initialize each business only once, preserving event order.
      if (this.liveStates.has(businessId)) {
        continue;
      }

      if (event.type === BusinessEventTypes.BUSINESS_CREATED) {
        this.liveStates.set(businessId, null);
        continue;
      }

      const existingBusiness =
        await this.repository.findById(businessId);

      if (!existingBusiness) {
        throw new Error(
          `BusinessConsumer.prepareLiveState: ` +
          `Business projection ${businessId} does not exist. ` +
          `The BUSINESS_CREATED event must be projected first.`
        );
      }

      this.liveStates.set(businessId, existingBusiness);
    }
  }

  /**
   * COMPATIBILITY PATH
   *
   * The configured atomic ProjectionEventBus does not call
   * this method during normal publication.
   */
  async handle(
    events: readonly DomainEvent<BusinessPayload>[]
  ): Promise<void> {
    for (const event of events) {
      switch (event.type) {
        case BusinessEventTypes.BUSINESS_CREATED: {
          const business = this.reducer.reduce(null, event);

          await this.repository.upsert(business);

          changeNotifier.notify(["businesses"]);
          break;
        }

        case BusinessEventTypes.BUSINESS_ACTIVATION: {
          const businessId = this.getBusinessId(event);

          const current =
            await this.repository.findById(businessId);

          if (!current) {
            throw new Error(
              `BusinessConsumer.handle: Business ${businessId} not found.`
            );
          }

          const activated =
            this.reducer.reduce(current, event);

          await this.repository.activateBusiness(activated);

          changeNotifier.notify(["businesses"]);
          break;
        }
      }
    }
  }

  /**
   * LIVE ATOMIC OPERATION GENERATION
   *
   * The event bus calls this method instead of handle()
   * when a batchExecutor is configured.
   */
  buildOperations(
    events: readonly DomainEvent<BusinessPayload>[]
  ): SQLiteStatementOperation[] {
    const operations: SQLiteStatementOperation[] = [];

    for (const event of events) {
      switch (event.type) {
        case BusinessEventTypes.BUSINESS_CREATED: {
          const businessId = this.getBusinessId(event);

          const business =
            this.reducer.reduce(null, event);

          this.liveStates.set(businessId, business);

          operations.push(
            this.repository.upsertOperation(business)
          );

          break;
        }

        case BusinessEventTypes.BUSINESS_ACTIVATION: {
          const businessId = this.getBusinessId(event);

          const current =
            this.liveStates.get(businessId);

          if (!current) {
            throw new Error(
              `BusinessConsumer.buildOperations: ` +
              `Business projection ${businessId} not found. ` +
              `Ensure BUSINESS_CREATED was committed before activation.`
            );
          }

          const activated =
            this.reducer.reduce(current, event);

          this.liveStates.set(businessId, activated);

          operations.push(
            this.repository.activateBusinessOperation(activated)
          );

          break;
        }
      }
    }

    return operations;
  }

  /**
   * Called only after the complete projection transaction commits.
   */
  afterCommit(events: readonly DomainEvent[]): void {
    const changed = events.some(
      event =>
        event.type === BusinessEventTypes.BUSINESS_CREATED ||
        event.type === BusinessEventTypes.BUSINESS_ACTIVATION
    );

    this.liveStates.clear();

    if (changed) {
      changeNotifier.notify(["businesses"]);
    }
  }

  /**
   * Clear temporary state if the projection transaction fails.
   */
  afterRollback(): void {
    this.liveStates.clear();
  }

  /**
   * HISTORICAL REBUILD
   *
   * This state is deliberately independent of liveStates.
   * Do not query the existing projection during rebuild.
   */
  buildHistoricalOperations(
    events: readonly DomainEvent<BusinessPayload>[]
  ): SQLiteStatementOperation[] {
    const operations: SQLiteStatementOperation[] = [];

    for (const event of events) {
      const businessId = this.getBusinessId(event);

      switch (event.type) {
        case BusinessEventTypes.BUSINESS_CREATED: {
          const business =
            this.reducer.reduce(null, event);

          this.buildStates.set(businessId, business);

          operations.push(
            this.repository.upsertOperation(business)
          );

          break;
        }

        case BusinessEventTypes.BUSINESS_ACTIVATION: {
          const current =
            this.buildStates.get(businessId);

          if (!current) {
            throw new Error(
              `Business historical rebuild: ` +
              `BUSINESS_CREATED is missing before activation ` +
              `for business ${businessId}.`
            );
          }

          const activated =
            this.reducer.reduce(current, event);

          this.buildStates.set(businessId, activated);

          operations.push(
            this.repository.activateBusinessOperation(activated)
          );

          break;
        }
      }
    }

    return operations;
  }

  /**
   * The existing ProjectionEventBus calls this during historical
   * rebuild, so preserve the normal interface.
   */
  resetBuildState(): void {
    this.buildStates.clear();
  }
}
