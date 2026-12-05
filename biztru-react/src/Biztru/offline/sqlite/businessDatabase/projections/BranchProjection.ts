
import type { ProjectionConsumer } from "@business/event-bus";
import {
  BusinessEventTypes,
} from "@business/shared-types";
import type { DomainEvent } from "@business/shared-types";
import { BranchReducer } from "@business/projection-families";

import { SQLiteBranchRepository } from "../repositories/SQLiteProjectionRepository/SQLiteBranchRepository";
import { changeNotifier } from "./changeNoifier";

import type { SQLiteStatementOperation } from "../../../../storage/statement/worker/WorkerProtocol";
import type { BranchPayload } from "../../../../services/ApplicationService/API/branch/branchRequest";

export class BranchConsumer
  implements ProjectionConsumer<DomainEvent>
{
  readonly name = "branches";

  private readonly repository: SQLiteBranchRepository;
  private readonly reducer = new BranchReducer();

  constructor(repository: SQLiteBranchRepository) {
    this.repository = repository;
  }

  /**
   * Compatibility path only.
   *
   * The atomic projection coordinator must use buildOperations()
   * and notify through afterCommit() after its transaction succeeds.
   */
  async handle(
    events: readonly DomainEvent<BranchPayload>[],
  ): Promise<void> {
    let changed = false;

    for (const event of events) {
      if (event.type !== BusinessEventTypes.BRANCH_CREATED) {
        continue;
      }

      const branch = this.reducer.reduce(null, event);

      if (!branch) {
        throw new Error(
          `BranchReducer returned no branch for event ${event.type}, ` +
          `aggregate ${event.aggregateId}.`,
        );
      }

      await this.repository.upsert(branch);
      changed = true;
    }

    if (changed) {
      changeNotifier.notify(["branches"]);
    }
  }

  /**
   * Pure operation preparation.
   * No database writes, reads, or mutable rebuild state.
   */
  buildOperations(
    events: readonly DomainEvent<BranchPayload>[],
  ): SQLiteStatementOperation[] {
    const operations: SQLiteStatementOperation[] = [];

    for (const event of events) {
      if (event.type !== BusinessEventTypes.BRANCH_CREATED) {
        continue;
      }

      const branch = this.reducer.reduce(null, event);

      if (!branch) {
        throw new Error(
          `BranchReducer returned no branch for event ${event.type}, ` +
          `aggregate ${event.aggregateId}.`,
        );
      }

      operations.push(
        this.repository.insertOperation(branch),
      );
    }

    return operations;
  }

  /**
   * Called by the atomic coordinator only after COMMIT succeeds.
   */
  afterCommit(
    events: readonly DomainEvent<BranchPayload>[],
  ): void {
    if (
      events.some(
        event => event.type === BusinessEventTypes.BRANCH_CREATED,
      )
    ) {
      changeNotifier.notify(["branches"]);
    }
  }
}
