
import type { ProjectionConsumer } from "@business/event-bus";
import type { DomainEvent } from "@business/shared-types";

import { generateLedgerEntries } from "@business/ledger-engine";
import { SQLiteLedgerRepository } from "../repositories/SQLiteLedgerRepository/SQLiteLedgerRepository";
import { changeNotifier } from "./changeNoifier";

import type { SQLiteStatementOperation } from "../../../../storage/statement/worker/WorkerProtocol";

export class LedgerConsumer
  implements ProjectionConsumer<DomainEvent>
{
  readonly name = "ledger";

  private readonly repository: SQLiteLedgerRepository;

  constructor(repository: SQLiteLedgerRepository) {
    this.repository = repository;
  }

  /**
   * Compatibility path only.
   * The atomic coordinator must use buildOperations().
   */
  async handle(
    events: readonly DomainEvent[],
  ): Promise<void> {
    let changed = false;

    for (const event of events) {
      const entries = generateLedgerEntries(event);

      if (!entries || entries.length === 0) {
        continue;
      }

      await this.repository.append(entries);
      changed = true;
    }

    if (changed) {
      changeNotifier.notify(["ledger"]);
    }
  }

  /**
   * Converts every applicable event into ledger SQL operations.
   * This method performs no database writes.
   */
  buildOperations(
    events: readonly DomainEvent[],
  ): SQLiteStatementOperation[] {
    const operations: SQLiteStatementOperation[] = [];

    for (const event of events) {
      const entries = generateLedgerEntries(event);

      if (!entries || entries.length === 0) {
        continue;
      }

      operations.push(
        ...this.repository.appendOperations(entries),
      );
    }

    return operations;
  }

  /**
   * Notifications happen only after the encompassing transaction commits.
   */
  afterCommit(
    events: readonly DomainEvent[],
  ): void {
    const hasLedgerEntries = events.some(event => {
      const entries = generateLedgerEntries(event);
      return Boolean(entries && entries.length > 0);
    });

    if (hasLedgerEntries) {
      changeNotifier.notify(["ledger"]);
    }
  }
}
