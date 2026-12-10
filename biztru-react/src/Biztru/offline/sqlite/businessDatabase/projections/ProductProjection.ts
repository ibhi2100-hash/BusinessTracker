
import type { ProjectionConsumer } from "@business/event-bus";

import {
  InventoryEventType,
} from "@business/shared-types";

import type {
  DomainEvent,
  Product,
  SQLiteStatementOperation,
} from "@business/shared-types";

import {
  ProductReducer,
} from "@business/projection-families";

import {
  SQLiteProductRepository,
} from "../repositories/SQLiteProjectionRepository/SQLiteProductRepository";

import {
  changeNotifier,
} from "./changeNoifier";

import type {
  ProductPayload,
} from "../../../../services/ApplicationService/API/Product/ProductRequest";


export class ProductConsumer
  implements ProjectionConsumer<DomainEvent>
{
  readonly name = "products";

  private readonly repository: SQLiteProductRepository;

  /**
   * Temporary projection state for the current live batch.
   *
   * The bus calls prepareLiveState() before buildOperations().
   * buildOperations() then updates this map as events are processed.
   */
  private readonly liveState = new Map<string, Product | null>();

  constructor(
    repository: SQLiteProductRepository
  ) {
    this.repository = repository;
  }

  // ============================================================
  // LEGACY / NON-BATCH EXECUTION
  // ============================================================

  async handle(
    events: readonly DomainEvent<ProductPayload>[]
  ): Promise<void> {

    for (const event of events) {

      switch (event.type) {

        case InventoryEventType.PRODUCT_CREATED: {
          const product =
            new ProductReducer().reduce(null, event);

          await this.repository.upsert(product);

          changeNotifier.notify(["products"]);

          break;
        }

        case InventoryEventType.PRODUCT_UPDATED:
        case InventoryEventType.PRODUCT_BARCODE_ASSIGN: {

          const previousProduct =
            await this.repository.findById(event.aggregateId);

          if (!previousProduct) {
            throw new Error(
              `Product ${event.aggregateId} does not exist in local database.`
            );
          }

          const product =
            new ProductReducer().reduce(previousProduct, event);

          await this.repository.upsert(product);

          changeNotifier.notify(["products"]);

          break;
        }

        default:
          break;
      }
    }
  }

  // ============================================================
  // LIVE BATCH PREPARATION
  // ============================================================

  async prepareLiveState(
    events: readonly DomainEvent[]
  ): Promise<void> {

    this.liveState.clear();

    const productIds = new Set<string>();

    for (const event of events) {

      switch (event.type) {

        case InventoryEventType.PRODUCT_UPDATED:
        case InventoryEventType.PRODUCT_BARCODE_ASSIGN: {
          productIds.add(event.aggregateId);
          break;
        }

        default:
          break;
      }
    }

    /*
     * Load existing products before the bus starts building
     * synchronous SQLite operations.
     */
    await Promise.all(
      [...productIds].map(async productId => {

        const product =
          await this.repository.findById(productId);

        this.liveState.set(productId, product);
      })
    );
  }

  // ============================================================
  // LIVE BATCH OPERATION BUILDING
  // ============================================================

  buildOperations(
    events: readonly DomainEvent[]
  ): SQLiteStatementOperation[] {

    const operations: SQLiteStatementOperation[] = [];

    for (const event of events) {

      switch (event.type) {

        case InventoryEventType.PRODUCT_CREATED: {

          const product =
            new ProductReducer().reduce(null, event);

          /*
           * Store the newly created state.
           *
           * This allows a subsequent update or barcode event
           * for the same product in this batch to use it.
           */
          this.liveState.set(event.aggregateId, product);

          operations.push(
            this.repository.upsertOperation(product)
          );

          break;
        }

        case InventoryEventType.PRODUCT_UPDATED:
        case InventoryEventType.PRODUCT_BARCODE_ASSIGN: {

          const previousProduct =
            this.liveState.get(event.aggregateId);

          if (!previousProduct) {
            throw new Error(
              `Cannot project ${event.type}: product ${event.aggregateId} does not exist in the prepared projection state.`
            );
          }

          const product =
            new ProductReducer().reduce(previousProduct, event);

          /*
           * Advance in-memory state so subsequent events
           * for this product are reduced against the latest state.
           */
          this.liveState.set(event.aggregateId, product);

          operations.push(
            this.repository.upsertOperation(product)
          );

          break;
        }

        default:
          break;
      }
    }

    return operations;
  }

  // ============================================================
  // AFTER SUCCESSFUL DATABASE COMMIT
  // ============================================================

  afterCommit(
    events: readonly DomainEvent[]
  ): void {

    const hasProductChanges = events.some(event =>
      event.type === InventoryEventType.PRODUCT_CREATED ||
      event.type === InventoryEventType.PRODUCT_UPDATED ||
      event.type === InventoryEventType.PRODUCT_BARCODE_ASSIGN
    );

    if (hasProductChanges) {
      changeNotifier.notify(["products"]);
    }

    this.liveState.clear();
  }

  // ============================================================
  // TRANSACTION ROLLBACK
  // ============================================================

  afterRollback(): void {
    this.liveState.clear();
  }

  // ============================================================
  // HISTORICAL BUILD STATE
  // ============================================================

  resetBuildState(): void {
    this.liveState.clear();
  }
}
