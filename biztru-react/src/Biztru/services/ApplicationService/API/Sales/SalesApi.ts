
import { BusinessManager } from "../../../../Composer/BusinessManager";
import { AggregateType } from "../../../../../offline/domain/aggregate";
import type {
  BuyingAnalysisRow,
  Sales,
  InventoryDisposition,
} from "@business/shared-types";
import { salesEventType } from "@business/shared-types";
import type { CommandIntent } from "../../../../BizTru_Karnel/CommandFactory/CommandIntent";

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

export type SaleMode = "OPENING" | "LIVE";

export type SalePaymentMethod = "cash" | "transfer" | "card" | "other";

/**
 * costPrice and unitCostPrice are accepted for compatibility with
 * existing callers, but they are NOT trusted for ledger accounting.
 *
 * Historical cost is read from the branch inventory projection.
 */
export interface SaleLinePayload {
  productId: string;
  productName?: string;
  quantity: number;

  /** Selling value for this sale line, excluding tax. */
  amount: number;

  /** Legacy/client-provided values. Not authoritative. */
  costPrice?: number;
  unitPrice?: number;
  unitCostPrice?: number;
}

export interface BuyAnalysisPayload {
  businessId: string;
  branchId: string;
  currentStart: number;
  currentEnd: number;
  previousStart: number;
  previousEnd: number;
  currentDays: number;
  previousDays: number;
}

export interface CreateSaleRequest {
  aggregateId?: string;
  type?: typeof salesEventType.SALE_ADDED;
  mode: SaleMode;
  payload: SaleLinePayload & {
    branchId?: string;
    businessId?: string;
    note?: string;
    paymentMethod?: SalePaymentMethod;
    customerRef?: string;
    customerId?: string;
    taxAmount?: number;
    saleGroupId?: string;
  };
}

export interface CreateBatchSaleRequest {
  mode: SaleMode;
  saleId?: string;
  branchId?: string;
  businessId?: string;
  paymentMethod?: SalePaymentMethod;
  customerRef?: string;
  note?: string;
  lines: SaleLinePayload[];
}

export interface VoidSaleRequest {
  saleId: string;
  mode: SaleMode;
  reason?: string;
  branchId?: string;
}

export interface RefundSaleRequest {
  saleId: string;
  mode: SaleMode;
  branchId: string;

  refundNumber?: string;
  customerId?: string | null;
  customerRef?: string | null;
  reason?: string | null;

  /** Refund subtotal, excluding tax. */
  subtotal: number;

  /** Tax being reversed. */
  taxAmount?: number;

  /** Actual money returned: subtotal + tax. */
  totalAmount: number;

  refundMethod?: string | null;
  approvedBy?: string | null;

  items: Array<{
    id?: string;
    saleItemId?: string | null;
    productId: string;
    productName?: string | null;
    quantity: number;
    unitPrice: number;
    unitCostPrice: number;
    lineRefundAmount: number;
    lineCostAmount: number;
    inventoryDisposition: InventoryDisposition;
  }>;

  payments: Array<{
    id?: string;
    paymentMethod: string;
    amount: number;
    reference?: string | null;
  }>;
}

/**
 * Canonical refund event payload.
 *
 * This is deliberately the multi-item SALE_REFUNDED contract.
 * Do not replace it with the old flat productId/quantity payload.
 */
interface SaleRefundedPayload {
  refundId: string;
  originalSaleId: string;
  refundNumber: string;
  customerId: string | null;
  customerRef: string | null;
  reason: string;
  status: "COMPLETED";
  refundMethod: string | null;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  approvedBy: string | null;
  mode: SaleMode;
  items: Array<{
    id: string;
    saleItemId: string | null;
    productId: string;
    productName: string | null;
    quantity: number;
    unitPrice: number;
    unitCostPrice: number;
    lineRefundAmount: number;
    lineCostAmount: number;
    inventoryDisposition: InventoryDisposition;
  }>;
  payments: Array<{
    id: string;
    paymentMethod: string;
    amount: number;
    status: "COMPLETED";
    reference: string | null;
    completedAt: number;
  }>;
  branchId: string;
}

export interface SaleFilters {
  branchId?: string;
  businessId: string;
  productId?: string;
  from?: string;
  to?: string;
  status?: "completed" | "voided" | "refunded" | "all";
  limit?: number;
  offset?: number;
}

export interface SaleReadModel {
  id: string;
  productId: string;
  productName?: string;
  quantity: number;
  amount: number;
  costPrice: number;
  profit: number;
  paymentMethod?: string;
  customerRef?: string;
  note?: string;
  status: "completed" | "voided" | "refunded";
  branchId?: string;
  businessId?: string;
  createdAt: string;
  mode: SaleMode;
}

export interface SalesSummary {
  totalSales: number;
  totalCost: number;
  totalProfit: number;
  totalQuantity: number;
  transactionCount: number;
  voidedCount: number;
  refundedAmount: number;
  from?: string;
  to?: string;
}

export interface ProductSalesSummary {
  productId: string;
  productName?: string;
  quantitySold: number;
  revenue: number;
  cost: number;
  profit: number;
  transactionCount: number;
}

/* ------------------------------------------------------------------ */
/* Validation and money helpers                                       */
/* ------------------------------------------------------------------ */

const VALID_DISPOSITIONS: InventoryDisposition[] = [
  "RESTOCK",
  "QUARANTINE",
  "DAMAGED",
  "NO_RESTOCK",
];

function validateMoney(value: number, field: string): number {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`Invalid ${field}: ${value}`);
  }

  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function toMinorUnits(value: number): number {
  return Math.round(validateMoney(value, "money value") * 100);
}

function validateQuantity(value: number, field: string): number {
  const quantity = Number(value);

  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error(`${field} must be a positive whole number`);
  }

  return quantity;
}

function assertMoneyEqual(
  actual: number,
  expected: number,
  message: string
): void {
  if (toMinorUnits(actual) !== toMinorUnits(expected)) {
    throw new Error(message);
  }
}

/* ------------------------------------------------------------------ */
/* SalesApi                                                           */
/* ------------------------------------------------------------------ */

export class SalesApi {
  private readonly manager: BusinessManager;

  constructor(manager: BusinessManager) {
    this.manager = manager;
  }

  /* ================================================================ */
  /* Internal helpers                                                 */
  /* ================================================================ */

  private async getApp() {
    const app = await this.manager.current();

    if (!app) {
      throw new Error("Business does not exist");
    }

    return app;
  }

  /**
   * Resolve the authoritative inventory cost for a product.
   *
   * Inventory identity is scoped by:
   * businessId + branchId + productId.
   *
   * Never use a client-provided cost as the accounting source of truth.
   */
  private async getHistoricalUnitCost(
    app: Awaited<ReturnType<SalesApi["getApp"]>>,
    businessId: string,
    branchId: string,
    productId: string
  ): Promise<number> {
    const inventory =
      await app.storage.repositories.inventory.findByProductBranch(
        productId,
        branchId,
        businessId
      );

    if (!inventory) {
      throw new Error(
        `Cannot complete sale: inventory record not found for product ${productId} in the selected branch.`
      );
    }

    const unitCost = Number(inventory.costPrice);

    if (!Number.isFinite(unitCost) || unitCost < 0) {
      throw new Error(
        `Cannot complete sale: invalid historical inventory cost for product ${productId}.`
      );
    }

    return unitCost;
  }

  private resolveSaleContext(request: CreateSaleRequest): {
    businessId: string;
    branchId: string;
  } {
    const businessId = request.payload.businessId?.trim();
    const branchId = request.payload.branchId?.trim();

    if (!businessId) {
      throw new Error("Sale requires a businessId");
    }

    if (!branchId) {
      throw new Error("Sale requires a branchId");
    }

    return { businessId, branchId };
  }

  /* ================================================================ */
  /* WRITE – Sales                                                     */
  /* ================================================================ */

  /**
   * Create one sale line.
   *
   * The historical unit cost is captured from inventory before the
   * SALE_ADDED event is emitted.
   *
   * The event includes:
   * - productId and quantity for the inventory reducer
   * - amount/subtotal for revenue
   * - unitCostPrice and lineCostAmount for historical COGS
   * - totalCostAmount for ledger-level cost resolution
   */
  async createSale(
    request: CreateSaleRequest
  ): Promise<{ saleId: string }> {
    if (!request.mode) {
      throw new Error("Sale mode is required");
    }

    if (
      request.type !== undefined &&
      request.type !== salesEventType.SALE_ADDED
    ) {
      throw new Error("createSale only supports SALE_ADDED events");
    }

    const productId = request.payload.productId?.trim();

    if (!productId) {
      throw new Error("Sale requires a productId");
    }

    const quantity = validateQuantity(
      request.payload.quantity,
      "Sale quantity"
    );

    const amount = validateMoney(
      request.payload.amount,
      "sale amount"
    );

    if (amount <= 0) {
      throw new Error("Sale amount must be greater than zero");
    }

    const taxAmount = validateMoney(
      request.payload.taxAmount ?? 0,
      "sale tax amount"
    );

    const { businessId, branchId } = this.resolveSaleContext(request);
    const app = await this.getApp();

    /*
     * Capture the cost before the sale event is published.
     * This is the cost snapshot used by the ledger forever.
     */
    const unitCostPrice = await this.getHistoricalUnitCost(
      app,
      businessId,
      branchId,
      productId
    );

    const lineCostAmount = validateMoney(
      unitCostPrice * quantity,
      "historical sale line cost"
    );

    const unitPrice = validateMoney(
      request.payload.unitPrice ?? amount / quantity,
      "sale unit price"
    );

    const saleId = request.aggregateId?.trim() || crypto.randomUUID();
    const createdAt = new Date().toISOString();

    const salePayload = {
      ...request.payload,

      saleId,
      productId,
      productName: request.payload.productName ?? null,

      businessId,
      branchId,

      quantity,

      // Revenue values.
      amount,
      subtotal: amount,
      taxAmount,
      totalAmount: validateMoney(amount + taxAmount, "sale total"),

      unitPrice,
      lineTotal: amount,

      // Historical cost snapshot.
      unitCostPrice,
      lineCostAmount,
      totalCostAmount: lineCostAmount,

      // Retain the legacy field as total line cost.
      costPrice: lineCostAmount,

      profit: amount - lineCostAmount,

      status: "completed" as const,
      createdAt,

      // Explicit line item snapshot for consumers that read items[].
      items: [
        {
          productId,
          productName: request.payload.productName ?? null,
          quantity,
          unitPrice,
          unitCostPrice,
          lineTotal: amount,
          lineCostAmount,
        },
      ],
    };

    const salesIntent: CommandIntent<typeof salePayload> = {
      aggregateType: AggregateType.SALE,
      aggregateId: saleId,
      type: salesEventType.SALE_ADDED,
      mode: request.mode,
      payload: salePayload,
    };

    const salesCommand =
      await app.domain.commandFactory.create(salesIntent);

    if (!salesCommand) {
      throw new Error("Unable to create sale command");
    }

    await app.domain.kernel.execute(salesCommand);

    return { saleId };
  }

  /**
   * Checkout a cart as one logical sale.
   *
   * Each line is a separate SALE_ADDED event with its own historical
   * cost snapshot. saleGroupId connects the lines for read models.
   */
  async createBatchSale(
    request: CreateBatchSaleRequest
  ): Promise<{ saleId: string; lineIds: string[] }> {
    if (!request.lines?.length) {
      throw new Error("Batch sale requires at least one line");
    }

    if (!request.businessId?.trim()) {
      throw new Error("Batch sale requires a businessId");
    }

    if (!request.branchId?.trim()) {
      throw new Error("Batch sale requires a branchId");
    }

    const saleId = request.saleId?.trim() || crypto.randomUUID();

    /*
     * Preflight every line before executing any sale command.
     * This prevents a missing product or invalid cost on a later
     * cart line from being discovered after earlier lines were posted.
     */
    const app = await this.getApp();

    for (const line of request.lines) {
      const productId = line.productId?.trim();

      if (!productId) {
        throw new Error("Every batch sale line requires a productId");
      }

      validateQuantity(line.quantity, `Quantity for ${productId}`);

      const amount = validateMoney(
        line.amount,
        `sale amount for ${productId}`
      );

      if (amount <= 0) {
        throw new Error(
          `Sale amount for product ${productId} must be greater than zero`
        );
      }

      await this.getHistoricalUnitCost(
        app,
        request.businessId,
        request.branchId,
        productId
      );
    }

    const lineIds: string[] = [];

    for (const line of request.lines) {
      const lineId = crypto.randomUUID();

      await this.createSale({
        aggregateId: lineId,
        mode: request.mode,
        type: salesEventType.SALE_ADDED,
        payload: {
          ...line,
          businessId: request.businessId,
          branchId: request.branchId,
          paymentMethod: request.paymentMethod,
          customerRef: request.customerRef,
          note: request.note,
          saleGroupId: saleId,
        },
      });

      lineIds.push(lineId);
    }

    return { saleId, lineIds };
  }

  /* ================================================================ */
  /* WRITE – Void                                                      */
  /* ================================================================ */

  async voidSale(request: VoidSaleRequest): Promise<void> {
    if (!request.saleId?.trim()) {
      throw new Error("Void requires a saleId");
    }

    const app = await this.getApp();

    const voidIntent: CommandIntent<any> = {
      aggregateType: AggregateType.SALE,
      aggregateId: request.saleId,
      type: salesEventType.SALE_VOIDED,
      mode: request.mode,
      payload: {
        saleId: request.saleId,
        reason: request.reason ?? "Voided by user",
        branchId: request.branchId,
        voidedAt: new Date().toISOString(),
        status: "voided",
      },
    };

    const command =
      await app.domain.commandFactory.create(voidIntent);

    if (!command) {
      throw new Error("Unable to create void-sale command");
    }

    await app.domain.kernel.execute(command);
  }

  /* ================================================================ */
  /* WRITE – Refund                                                    */
  /* ================================================================ */

  /**
   * Complete a partial or full refund.
   *
   * Emits the canonical salesEventType.SALE_REFUNDED event.
   *
   * The payload carries item-level historical costs and payment splits.
   * Only RESTOCK items should restore sellable inventory and reverse COGS.
   */
  async refundSale(
    request: RefundSaleRequest
  ): Promise<{ refundId: string; refundNumber: string }> {
    if (!request.saleId?.trim()) {
      throw new Error("Refund requires an original sale ID");
    }

    if (!request.branchId?.trim()) {
      throw new Error("Refund requires a branch ID");
    }

    if (!request.mode) {
      throw new Error("Refund requires a sale mode");
    }

    if (!request.items?.length) {
      throw new Error("Refund requires at least one refund item");
    }

    if (!request.payments?.length) {
      throw new Error("Refund requires at least one refund payment");
    }

    const subtotal = validateMoney(
      request.subtotal,
      "refund subtotal"
    );

    const taxAmount = validateMoney(
      request.taxAmount ?? 0,
      "refund tax amount"
    );

    const totalAmount = validateMoney(
      request.totalAmount,
      "refund total"
    );

    if (subtotal <= 0 || totalAmount <= 0) {
      throw new Error("Refund amount must be greater than zero");
    }

    assertMoneyEqual(
      subtotal + taxAmount,
      totalAmount,
      "Refund subtotal plus tax must equal the refund total"
    );

    const refundItems: SaleRefundedPayload["items"] =
      request.items.map((item) => {
        const productId = item.productId?.trim();

        if (!productId) {
          throw new Error("Refund item requires a productId");
        }

        const quantity = validateQuantity(
          item.quantity,
          `Refund quantity for ${productId}`
        );

        const unitPrice = validateMoney(
          item.unitPrice,
          "refund item unit price"
        );

        const unitCostPrice = validateMoney(
          item.unitCostPrice,
          "refund item historical unit cost"
        );

        const lineRefundAmount = validateMoney(
          item.lineRefundAmount,
          "refund item line amount"
        );

        const lineCostAmount = validateMoney(
          item.lineCostAmount,
          "refund item historical line cost"
        );

        if (lineRefundAmount <= 0) {
          throw new Error(
            `Refund item ${productId} must have a positive refund amount`
          );
        }

        if (!VALID_DISPOSITIONS.includes(item.inventoryDisposition)) {
          throw new Error(
            `Invalid inventory disposition for ${productId}`
          );
        }

        if (
          item.inventoryDisposition === "RESTOCK" &&
          lineCostAmount <= 0
        ) {
          throw new Error(
            `RESTOCK item ${productId} requires positive historical cost`
          );
        }

        const maximumHistoricalCost =
          unitCostPrice * quantity;

        if (
          toMinorUnits(lineCostAmount) >
          toMinorUnits(maximumHistoricalCost)
        ) {
          throw new Error(
            `Refund item ${productId} historical cost exceeds ` +
            `quantity multiplied by original unit cost`
          );
        }

        return {
          id: item.id ?? crypto.randomUUID(),
          saleItemId: item.saleItemId ?? null,
          productId,
          productName: item.productName ?? null,
          quantity,
          unitPrice,
          unitCostPrice,
          lineRefundAmount,
          lineCostAmount,
          inventoryDisposition: item.inventoryDisposition,
        };
      });

    const itemSubtotal = refundItems.reduce(
      (sum, item) => sum + item.lineRefundAmount,
      0
    );

    assertMoneyEqual(
      itemSubtotal,
      subtotal,
      "Refund item amounts do not equal the refund subtotal"
    );

    const refundPayments: SaleRefundedPayload["payments"] =
      request.payments.map((payment) => {
        if (!payment.paymentMethod?.trim()) {
          throw new Error("Refund payment requires a payment method");
        }

        const amount = validateMoney(
          payment.amount,
          "refund payment amount"
        );

        if (amount <= 0) {
          throw new Error("Refund payment amount must be positive");
        }

        return {
          id: payment.id ?? crypto.randomUUID(),
          paymentMethod: payment.paymentMethod,
          amount,
          status: "COMPLETED" as const,
          reference: payment.reference ?? null,
          completedAt: Date.now(),
        };
      });

    const paymentTotal = refundPayments.reduce(
      (sum, payment) => sum + payment.amount,
      0
    );

    assertMoneyEqual(
      paymentTotal,
      totalAmount,
      "Completed refund payments must equal the refund total"
    );

    const refundId = crypto.randomUUID();

    const refundNumber =
      request.refundNumber?.trim() ||
      `REF-${refundId.slice(0, 8).toUpperCase()}`;

    const refundPayload: SaleRefundedPayload = {
      refundId,
      originalSaleId: request.saleId,
      refundNumber,
      customerId: request.customerId ?? null,
      customerRef: request.customerRef ?? null,
      reason: request.reason ?? "Customer refund",
      status: "COMPLETED",
      refundMethod: request.refundMethod ?? null,
      subtotal,
      taxAmount,
      totalAmount,
      approvedBy: request.approvedBy ?? null,
      mode: request.mode,
      items: refundItems,
      payments: refundPayments,
      branchId: request.branchId,
    };

    const app = await this.getApp();

    const refundIntent: CommandIntent<SaleRefundedPayload> = {
      aggregateType: "REFUND" as AggregateType,
      aggregateId: refundId,
      type: salesEventType.SALE_REFUNDED,
      mode: request.mode,
      payload: refundPayload,
    };

    const refundCommand =
      await app.domain.commandFactory.create(refundIntent);

    if (!refundCommand) {
      throw new Error("Unable to create refund command");
    }

    await app.domain.kernel.execute(refundCommand);

    return {
      refundId,
      refundNumber,
    };
  }

  /* ================================================================ */
  /* READ – Sales projections                                          */
  /* ================================================================ */

  async getSale(saleId: string): Promise<Sales | null> {
    const app = await this.getApp();
    return app.storage.repositories.sales.findById(saleId);
  }

  async listSales(filters: SaleFilters): Promise<Sales[]> {
    const app = await this.getApp();

    return app.storage.repositories.sales.list({
      businessId: filters.businessId,
      branchId: filters.branchId,
      productId: filters.productId,
      from: filters.from,
      to: filters.to,
      status: filters.status ?? "all",
      limit: filters.limit ?? 100,
      offset: filters.offset ?? 0,
    });
  }

  async getSaleGroup(saleGroupId: string): Promise<Sales[]> {
    const app = await this.getApp();

    return app.storage.repositories.sales.findByGroup(saleGroupId);
  }

  /* ================================================================ */
  /* READ – Sales summaries                                             */
  /* ================================================================ */

  async getSalesSummary(filters: SaleFilters): Promise<SalesSummary> {
    const rows = await this.listSales({
      ...filters,
      status: "all",
      limit: 10_000,
    });

    let totalSales = 0;
    let totalCost = 0;
    let totalQuantity = 0;
    let transactionCount = 0;
    let voidedCount = 0;
    let refundedAmount = 0;

    for (const row of rows) {
      if (row.status === "voided") {
        voidedCount += 1;
        continue;
      }

      if (row.status === "refunded") {
        refundedAmount += row.total;
        totalSales -= row.total;
        totalCost -= row.costPrice;
        continue;
      }

      totalSales += row.total;
      totalCost += row.costPrice;
      totalQuantity += row.quantity;
      transactionCount += 1;
    }

    return {
      totalSales,
      totalCost,
      totalProfit: totalSales - totalCost,
      totalQuantity,
      transactionCount,
      voidedCount,
      refundedAmount,
      from: filters.from,
      to: filters.to,
    };
  }

  async getProductSalesSummary(filters: {
    businessId: string;
    branchId?: string;
    from?: string;
    to?: string;
  }): Promise<ProductSalesSummary[]> {
    const rows = await this.listSales({
      ...filters,
      status: "completed",
      limit: 10_000,
    });

    const map = new Map<string, ProductSalesSummary>();

    for (const row of rows) {
      const existing = map.get(row.productId) ?? {
        productId: row.productId,
        productName: row.productName ?? undefined,
        quantitySold: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
        transactionCount: 0,
      };

      existing.quantitySold += row.quantity;
      existing.revenue += row.total;
      existing.cost += row.costPrice;
      existing.profit += row.total - row.costPrice;
      existing.transactionCount += 1;

      map.set(row.productId, existing);
    }

    return Array.from(map.values()).sort(
      (a, b) => b.revenue - a.revenue
    );
  }

  async getTodaySummary(
    businessId: string,
    branchId?: string
  ): Promise<SalesSummary> {
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    const end = new Date();
    end.setHours(23, 59, 59, 999);

    return this.getSalesSummary({
      businessId,
      branchId,
      from: start.toISOString(),
      to: end.toISOString(),
    });
  }

  async getGrossMargin(filters: {
    businessId: string;
    branchId?: string;
    from?: string;
    to?: string;
  }): Promise<{ marginPercent: number; summary: SalesSummary }> {
    const summary = await this.getSalesSummary(filters);

    const marginPercent =
      summary.totalSales > 0
        ? (summary.totalProfit / summary.totalSales) * 100
        : 0;

    return { marginPercent, summary };
  }

  async buyAnalysis(
    buyAnalysis: BuyAnalysisPayload
  ): Promise<BuyingAnalysisRow[] | null> {
    const app = await this.getApp();

    return app.storage.repositories.sales.getBuyingAnalysis(
      buyAnalysis
    );
  }
}
