
import type { ProjectionConsumer } from "@business/event-bus";
import {
  salesEventType,
} from "@business/shared-types";
import type { DomainEvent } from "@business/shared-types";

import { RefundReducer } from "@business/projection-families";
import { SQLiteRefundRepository } from "../repositories/SQLiteProjectionRepository/SQLiteRefundRepository";
import { changeNotifier } from "./changeNoifier";

import type { SQLiteStatementOperation } from "../../../../storage/statement/worker/WorkerProtocol";

export class RefundConsumer
  implements ProjectionConsumer<DomainEvent>
{
  readonly name = "refunds";

  private readonly repository: SQLiteRefundRepository;
  private readonly reducer = new RefundReducer();

  constructor(repository: SQLiteRefundRepository) {
    this.repository = repository;
  }

  /**
   * Compatibility path only.
   *
   * This method performs immediate writes and therefore must not be
   * called by the atomic projection coordinator.
   */
  async handle(
    events: readonly DomainEvent<any>[],
  ): Promise<void> {
    let changed = false;

    for (const event of events) {
      if (event.type !== salesEventType.SALE_REFUNDED) {
        continue;
      }

      const refund = this.reducer.reduce(null, event);

      if (!refund) {
        throw new Error(
          `RefundReducer returned no refund for event ${event.type}, ` +
          `aggregate ${event.aggregateId}.`,
        );
      }

      await this.repository.upsert(refund);
      changed = true;
    }

    if (changed) {
      changeNotifier.notify([
        "refunds",
        "sales",
        "finance",
        "inventory",
      ]);
    }
  }

  /**
   * Builds all refund-related operations.
   *
   * The returned operations must be combined with sales, inventory,
   * and ledger operations before the transaction is executed.
   */
  buildOperations(
    events: readonly DomainEvent<any>[],
  ): SQLiteStatementOperation[] {
    const operations: SQLiteStatementOperation[] = [];

    for (const event of events) {
      if (event.type !== salesEventType.SALE_REFUNDED) {
        continue;
      }

      const refund = this.reducer.reduce(null, event);

      if (!refund) {
        throw new Error(
          `RefundReducer returned no refund for event ${event.type}, ` +
          `aggregate ${event.aggregateId}.`,
        );
      }

      operations.push(
        this.repository.refundOperation(refund),
      );

      for (const item of refund.items) {
        operations.push(
          this.repository.itemOperation(item),
        );
      }

      for (const payment of refund.payments) {
        operations.push(
          this.repository.paymentOperation(payment),
        );
      }
    }

    return operations;
  }

  /**
   * The atomic coordinator invokes this only after successful commit.
   */
  afterCommit(
    events: readonly DomainEvent<any>[],
  ): void {
    if (
      events.some(
        event => event.type === salesEventType.SALE_REFUNDED,
      )
    ) {
      changeNotifier.notify([
        "refunds",
        "sales",
        "finance",
        "inventory",
      ]);
    }
  }
}
