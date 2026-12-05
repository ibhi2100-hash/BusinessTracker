

import {
  Account,
  LedgerEntry,
  DomainEvent,
  expenseEventType,
  salesEventType,
  financeEventType,
  InventoryEventType,
  OpeningEventType,
} from "@business/shared-types";

type Direction = "DEBIT" | "CREDIT";
type LedgerPayload = Record<string, any>;

type PaymentLike = {
  paymentMethod?: string | null;
  amount: number;
  status?: string | null;
};

type RefundInventoryDisposition =
  | "RESTOCK"
  | "QUARANTINE"
  | "DAMAGED"
  | "NO_RESTOCK";

interface SaleRefundedItem {
  productId: string;
  quantity: number;
  lineRefundAmount: number;
  lineCostAmount: number;
  inventoryDisposition: RefundInventoryDisposition;
}

interface SaleRefundedPayload {
  refundId: string;
  originalSaleId: string;
  status: "COMPLETED";
  subtotal: number;
  taxAmount?: number;
  totalAmount: number;
  items: SaleRefundedItem[];
  payments: PaymentLike[];
}

const TAX_PAYABLE_ACCOUNT = "TAX_PAYABLE" as Account;
const BANK_ACCOUNT = "BANK" as Account;

const INVENTORY_DISPOSITIONS = new Set<string>([
  "RESTOCK",
  "QUARANTINE",
  "DAMAGED",
  "NO_RESTOCK",
]);

/* ------------------------------------------------------------------ */
/* MONEY AND VALIDATION                                                */
/* ------------------------------------------------------------------ */

function toAmount(value: unknown, field: string): number {
  if (value === undefined || value === null || value === "") {
    throw new Error(`Missing ${field}.`);
  }

  const amount = Number(value);

  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`Invalid ${field}: ${String(value)}.`);
  }

  return amount;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toMinorUnits(value: number): number {
  return Math.round(roundMoney(value) * 100);
}

function assertPositiveAmount(value: number, field: string): void {
  if (value <= 0) {
    throw new Error(`${field} must be greater than zero.`);
  }
}

function assertAmountsEqual(
  first: number,
  second: number,
  message: string,
): void {
  if (toMinorUnits(first) !== toMinorUnits(second)) {
    throw new Error(message);
  }
}

function getOptionalAmount(
  value: unknown,
  field: string,
  fallback = 0,
): number {
  if (value === undefined || value === null) {
    return fallback;
  }

  return roundMoney(toAmount(value, field));
}

/* ------------------------------------------------------------------ */
/* PAYMENT ACCOUNT RESOLUTION                                          */
/* ------------------------------------------------------------------ */

function resolvePaymentAccount(paymentMethod: unknown): Account {
  const method = String(paymentMethod ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");

  switch (method) {
    case "CASH":
      return Account.CASH;

    case "BANK":
    case "TRANSFER":
    case "BANK_TRANSFER":
      return BANK_ACCOUNT;

    default:
      throw new Error(
        `Unsupported ledger payment method: ${String(paymentMethod)}.`,
      );
  }
}

function resolvePaymentBreakdown(
  payments: PaymentLike[],
  expectedTotal: number,
  field: string,
): Array<{ account: Account; amount: number }> {
  if (!Array.isArray(payments) || payments.length === 0) {
    throw new Error(`${field} requires at least one payment.`);
  }

  const resolved: Array<{ account: Account; amount: number }> = [];

  let paymentTotal = 0;

  for (const payment of payments) {
    const status = String(payment.status ?? "COMPLETED").toUpperCase();

    if (status !== "COMPLETED") {
      throw new Error(
        `${field} contains a payment that is not completed.`,
      );
    }

    const amount = roundMoney(
      toAmount(payment.amount, `${field} amount`),
    );

    assertPositiveAmount(amount, `${field} amount`);

    resolved.push({
      account: resolvePaymentAccount(payment.paymentMethod),
      amount,
    });

    paymentTotal = roundMoney(paymentTotal + amount);
  }

  assertAmountsEqual(
    paymentTotal,
    expectedTotal,
    `${field} total (${paymentTotal}) does not equal transaction total (${expectedTotal}).`,
  );

  return resolved;
}

/* ------------------------------------------------------------------ */
/* LEDGER ENTRY BUILDERS                                               */
/* ------------------------------------------------------------------ */

function buildEntry(
  event: DomainEvent<any>,
  index: number,
  account: Account,
  direction: Direction,
  amount: number,
): LedgerEntry {
  if (!event.id) {
    throw new Error("Ledger generation requires an event ID.");
  }

  if (!event.businessId || !event.branchId) {
    throw new Error(
      `Ledger generation requires businessId and branchId. Event: ${event.id}.`,
    );
  }

  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(
      `Invalid amount for ${event.type}: ${amount}.`,
    );
  }

  return {
    id: `${event.id}-${index}`,
    eventId: event.id,
    businessId: event.businessId,
    branchId: event.branchId,
    type: event.type,
    account,
    direction,
    amount: roundMoney(amount),
    index,
    createdAt: event.createdAt,
  };
}

/**
 * Dr debitAccount
 * Cr creditAccount
 */
function addPair(
  entries: LedgerEntry[],
  event: DomainEvent<any>,
  debitAccount: Account,
  creditAccount: Account,
  amount: number,
): void {
  const value = roundMoney(amount);

  if (value <= 0) return;

  const index = entries.length;

  entries.push(
    buildEntry(event, index, debitAccount, "DEBIT", value),
    buildEntry(event, index + 1, creditAccount, "CREDIT", value),
  );
}

/* ------------------------------------------------------------------ */
/* SALE COST RESOLUTION                                                */
/* ------------------------------------------------------------------ */

/**
 * Resolves the historical cost of goods sold.
 *
 * Supported:
 * - totalCostAmount
 * - costAmount
 * - totalCost
 * - items[].lineCostAmount
 * - items[].quantity * items[].unitCostPrice
 * - items[].quantity * items[].unitCost
 * - items[].quantity * items[].costPrice
 *
 * An ambiguous top-level costPrice is deliberately not accepted.
 * It could be a unit cost rather than the aggregate sale cost.
 */
function resolveSaleCost(payload: LedgerPayload): number {
  const explicitCost =
    payload.totalCostAmount ??
    payload.costAmount ??
    payload.totalCost;

  if (explicitCost !== undefined && explicitCost !== null) {
    return roundMoney(
      toAmount(explicitCost, "sale total cost"),
    );
  }

  if (Array.isArray(payload.items) && payload.items.length > 0) {
    let totalCost = 0;

    for (const item of payload.items) {
      if (
        item.lineCostAmount !== undefined &&
        item.lineCostAmount !== null
      ) {
        totalCost += toAmount(
          item.lineCostAmount,
          "sale item line cost",
        );

        continue;
      }

      const quantity = toAmount(
        item.quantity,
        "sale item quantity",
      );

      const unitCost = toAmount(
        item.unitCostPrice ??
          item.unitCost ??
          item.costPrice,
        "sale item unit cost",
      );

      totalCost += quantity * unitCost;
    }

    return roundMoney(totalCost);
  }

  throw new Error(
    `Sale event is missing historical cost data. ` +
    `Provide totalCostAmount or item-level lineCostAmount. Event payload cannot safely determine COGS.`,
  );
}

/* ------------------------------------------------------------------ */
/* SALE AMOUNT RESOLUTION                                              */
/* ------------------------------------------------------------------ */

function resolveSaleAmounts(payload: LedgerPayload): {
  totalAmount: number;
  subtotal: number;
  taxAmount: number;
} {
  const totalAmount = roundMoney(
    toAmount(payload.amount, "sale amount"),
  );

  const taxAmount = getOptionalAmount(
    payload.taxAmount,
    "sale tax amount",
  );

  const subtotal = roundMoney(
    payload.subtotal !== undefined && payload.subtotal !== null
      ? toAmount(payload.subtotal, "sale subtotal")
      : totalAmount - taxAmount,
  );

  if (subtotal < 0) {
    throw new Error("Sale subtotal cannot be negative.");
  }

  assertAmountsEqual(
    subtotal + taxAmount,
    totalAmount,
    "Sale subtotal + tax does not equal sale amount.",
  );

  return {
    totalAmount,
    subtotal,
    taxAmount,
  };
}

/* ------------------------------------------------------------------ */
/* LEDGER VALIDATION                                                   */
/* ------------------------------------------------------------------ */

function validateLedgerEntries(
  event: DomainEvent<any>,
  entries: LedgerEntry[],
): void {
  if (entries.length === 0) return;

  const totalDebit = roundMoney(
    entries
      .filter(entry => entry.direction === "DEBIT")
      .reduce((sum, entry) => sum + entry.amount, 0),
  );

  const totalCredit = roundMoney(
    entries
      .filter(entry => entry.direction === "CREDIT")
      .reduce((sum, entry) => sum + entry.amount, 0),
  );

  if (toMinorUnits(totalDebit) !== toMinorUnits(totalCredit)) {
    throw new Error(
      `Unbalanced ledger for event ${event.type} (${event.id}): ` +
        `Dr ${totalDebit} !== Cr ${totalCredit}.`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* SALE LEDGER GENERATION                                              */
/* ------------------------------------------------------------------ */

/**
 * SALE_ADDED
 *
 * Dr CASH/BANK       totalAmount
 * Cr REVENUE         subtotal
 * Cr TAX_PAYABLE     taxAmount
 * Dr COGS            historicalCost
 * Cr INVENTORY       historicalCost
 */
function generateSaleEntries(
  event: DomainEvent<any>,
): LedgerEntry[] {
  const payload = event.payload ?? {};

  const {
    totalAmount,
    subtotal,
    taxAmount,
  } = resolveSaleAmounts(payload);

  const totalCost = resolveSaleCost(payload);

  assertPositiveAmount(totalAmount, "Sale total");

  const entries: LedgerEntry[] = [];

  if (Array.isArray(payload.payments) && payload.payments.length > 0) {
    const payments = resolvePaymentBreakdown(
      payload.payments,
      totalAmount,
      "Sale payments",
    );

    for (const payment of payments) {
      entries.push(
        buildEntry(
          event,
          entries.length,
          payment.account,
          "DEBIT",
          payment.amount,
        ),
      );
    }
  } else {
    // Legacy sale events without payment breakdown are treated as cash.
    entries.push(
      buildEntry(
        event,
        entries.length,
        Account.CASH,
        "DEBIT",
        totalAmount,
      ),
    );
  }

  if (subtotal > 0) {
    entries.push(
      buildEntry(
        event,
        entries.length,
        Account.REVENUE,
        "CREDIT",
        subtotal,
      ),
    );
  }

  if (taxAmount > 0) {
    entries.push(
      buildEntry(
        event,
        entries.length,
        TAX_PAYABLE_ACCOUNT,
        "CREDIT",
        taxAmount,
      ),
    );
  }

  if (totalCost > 0) {
    addPair(
      entries,
      event,
      Account.COGS,
      Account.INVENTORY,
      totalCost,
    );
  }

  return entries;
}

/* ------------------------------------------------------------------ */
/* SALE_REFUNDED LEDGER GENERATION                                     */
/* ------------------------------------------------------------------ */

/**
 * SALE_REFUNDED is the single refund event used by BizTru.
 *
 * Expected payload:
 *
 * {
 *   refundId: string,
 *   originalSaleId: string,
 *   status: "COMPLETED",
 *   subtotal: number,
 *   taxAmount: number,
 *   totalAmount: number,
 *   items: [{
 *     productId: string,
 *     quantity: number,
 *     lineRefundAmount: number,
 *     lineCostAmount: number,
 *     inventoryDisposition:
 *       "RESTOCK" | "QUARANTINE" | "DAMAGED" | "NO_RESTOCK"
 *   }],
 *   payments: [{
 *     paymentMethod: "CASH" | "BANK" | "TRANSFER",
 *     amount: number,
 *     status: "COMPLETED"
 *   }]
 * }
 *
 * Accounting:
 *
 * Dr SALES_RETURNS       subtotal
 * Dr TAX_PAYABLE         taxAmount
 * Cr CASH/BANK           totalAmount
 *
 * For RESTOCK items only:
 * Dr INVENTORY           historical item cost
 * Cr COGS                historical item cost
 *
 * Non-restocked items do not reverse COGS or increase inventory.
 */
function generateSaleRefundedEntries(
  event: DomainEvent<SaleRefundedPayload>,
): LedgerEntry[] {
  const payload = event.payload;

  if (!payload) {
    throw new Error(
      `SALE_REFUNDED requires a payload. Event: ${event.id}.`,
    );
  }

  if (!payload.refundId) {
    throw new Error(
      `SALE_REFUNDED requires refundId. Event: ${event.id}.`,
    );
  }

  if (!payload.originalSaleId) {
    throw new Error(
      `SALE_REFUNDED requires originalSaleId. Event: ${event.id}.`,
    );
  }

  if (String(payload.status).toUpperCase() !== "COMPLETED") {
    throw new Error(
      `SALE_REFUNDED requires COMPLETED status. Event: ${event.id}.`,
    );
  }

  const totalAmount = roundMoney(
    toAmount(payload.totalAmount, "refund total"),
  );

  const subtotal = roundMoney(
    toAmount(payload.subtotal, "refund subtotal"),
  );

  const taxAmount = getOptionalAmount(
    payload.taxAmount,
    "refund tax amount",
  );

  assertPositiveAmount(totalAmount, "Refund total");

  assertAmountsEqual(
    subtotal + taxAmount,
    totalAmount,
    `Refund subtotal + tax does not equal total amount. Event: ${event.id}.`,
  );

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error(
      `SALE_REFUNDED requires at least one refund item. Event: ${event.id}.`,
    );
  }

  if (
    !Array.isArray(payload.payments) ||
    payload.payments.length === 0
  ) {
    throw new Error(
      `SALE_REFUNDED requires completed refund payments. Event: ${event.id}.`,
    );
  }

  const entries: LedgerEntry[] = [];

  /*
   * 1. Reverse recognized sales revenue.
   *
   * SALES_RETURNS is a contra-revenue account.
   */
  if (subtotal > 0) {
    entries.push(
      buildEntry(
        event,
        entries.length,
        Account.SALES_RETURNS,
        "DEBIT",
        subtotal,
      ),
    );
  }

  /*
   * 2. Reverse the tax liability created by the original sale.
   */
  if (taxAmount > 0) {
    entries.push(
      buildEntry(
        event,
        entries.length,
        TAX_PAYABLE_ACCOUNT,
        "DEBIT",
        taxAmount,
      ),
    );
  }

  /*
   * 3. Credit the actual account used to issue the refund.
   *
   * The refund payment breakdown must equal totalAmount.
   */
  const refundPayments = resolvePaymentBreakdown(
    payload.payments,
    totalAmount,
    "Refund payments",
  );

  for (const payment of refundPayments) {
    entries.push(
      buildEntry(
        event,
        entries.length,
        payment.account,
        "CREDIT",
        payment.amount,
      ),
    );
  }

  /*
   * 4. Restore inventory and reverse COGS only for RESTOCK.
   */
  let itemRefundTotal = 0;

  for (const item of payload.items) {
    if (!item.productId) {
      throw new Error(
        `Refund item requires productId. Event: ${event.id}.`,
      );
    }

    const disposition = String(
      item.inventoryDisposition ?? "",
    ).toUpperCase();

    if (!INVENTORY_DISPOSITIONS.has(disposition)) {
      throw new Error(
        `Invalid inventory disposition "${disposition}". Event: ${event.id}.`,
      );
    }

    const quantity = toAmount(
      item.quantity,
      "refund item quantity",
    );

    assertPositiveAmount(quantity, "Refund item quantity");

    const lineRefundAmount = roundMoney(
      toAmount(
        item.lineRefundAmount,
        "refund item line amount",
      ),
    );

    const lineCostAmount = roundMoney(
      toAmount(
        item.lineCostAmount,
        "refund item historical cost",
      ),
    );

    assertPositiveAmount(
      lineRefundAmount,
      "Refund item line amount",
    );

    itemRefundTotal = roundMoney(
      itemRefundTotal + lineRefundAmount,
    );

    if (disposition === "RESTOCK") {
      assertPositiveAmount(
        lineCostAmount,
        "RESTOCK item historical cost",
      );

      addPair(
        entries,
        event,
        Account.INVENTORY,
        Account.COGS,
        lineCostAmount,
      );
    }
  }

  /*
   * 5. Refund item selling amounts must reconcile to subtotal.
   *
   * This assumes lineRefundAmount excludes tax.
   */
  assertAmountsEqual(
    itemRefundTotal,
    subtotal,
    `Refund item amounts (${itemRefundTotal}) do not equal refund subtotal (${subtotal}). Event: ${event.id}.`,
  );

  return entries;
}

/* ------------------------------------------------------------------ */
/* INVENTORY LEDGER GENERATION                                         */
/* ------------------------------------------------------------------ */

/**
 * Opening inventory:
 * Dr INVENTORY
 * Cr OWNER_CAPITAL
 *
 * Purchased/received inventory:
 * Dr INVENTORY
 * Cr CASH
 *
 * Assumption: costPrice is the unit cost.
 */
function generateInventoryAddedEntries(
  event: DomainEvent<any>,
): LedgerEntry[] {
  const payload = event.payload ?? {};

  const unitCost = toAmount(
    payload.costPrice ?? payload.unitCostPrice,
    "inventory unit cost",
  );

  const quantity = toAmount(
    payload.quantity,
    "inventory quantity",
  );

  assertPositiveAmount(quantity, "Inventory quantity");

  const value = roundMoney(unitCost * quantity);

  assertPositiveAmount(value, "Inventory value");

  const isOpeningInventory =
    event.type === OpeningEventType.OPENING_INVENTORY_CREATED ||
    event.mode === "OPENING";

  if (isOpeningInventory) {
    return [
      buildEntry(
        event,
        0,
        Account.INVENTORY,
        "DEBIT",
        value,
      ),
      buildEntry(
        event,
        1,
        Account.OWNER_CAPITAL,
        "CREDIT",
        value,
      ),
    ];
  }

  return [
    buildEntry(
      event,
      0,
      Account.INVENTORY,
      "DEBIT",
      value,
    ),
    buildEntry(
      event,
      1,
      Account.CASH,
      "CREDIT",
      value,
    ),
  ];
}

/* ------------------------------------------------------------------ */
/* INVENTORY ADJUSTMENT                                                */
/* ------------------------------------------------------------------ */

/**
 * Increase:
 * Dr INVENTORY
 * Cr OWNER_CAPITAL
 *
 * Decrease:
 * Dr OWNER_CAPITAL
 * Cr INVENTORY
 *
 * This is a simplified adjustment treatment. A production stock-loss
 * workflow may instead use an INVENTORY_SHRINKAGE/EXPENSE account.
 */
function generateInventoryAdjustmentEntries(
  event: DomainEvent<any>,
): LedgerEntry[] {
  const payload = event.payload ?? {};

  const unitCost = toAmount(
    payload.costPrice ?? payload.unitCostPrice,
    "adjustment unit cost",
  );

  const quantity = toAmount(
    payload.quantity,
    "adjustment quantity",
  );

  assertPositiveAmount(quantity, "Adjustment quantity");

  const value = roundMoney(unitCost * quantity);

  assertPositiveAmount(value, "Inventory adjustment value");

  const direction = String(payload.direction ?? "").toLowerCase();

  if (direction === "increase") {
    return [
      buildEntry(
        event,
        0,
        Account.INVENTORY,
        "DEBIT",
        value,
      ),
      buildEntry(
        event,
        1,
        Account.OWNER_CAPITAL,
        "CREDIT",
        value,
      ),
    ];
  }

  if (direction === "decrease") {
    return [
      buildEntry(
        event,
        0,
        Account.OWNER_CAPITAL,
        "DEBIT",
        value,
      ),
      buildEntry(
        event,
        1,
        Account.INVENTORY,
        "CREDIT",
        value,
      ),
    ];
  }

  throw new Error(
    `Invalid inventory adjustment direction: ${payload.direction}.`,
  );
}

/* ------------------------------------------------------------------ */
/* FINANCE HELPERS                                                     */
/* ------------------------------------------------------------------ */

function generateSimplePair(
  event: DomainEvent<any>,
  debitAccount: Account,
  creditAccount: Account,
  amountValue: unknown,
  field: string,
): LedgerEntry[] {
  const amount = roundMoney(toAmount(amountValue, field));

  assertPositiveAmount(amount, field);

  return [
    buildEntry(
      event,
      0,
      debitAccount,
      "DEBIT",
      amount,
    ),
    buildEntry(
      event,
      1,
      creditAccount,
      "CREDIT",
      amount,
    ),
  ];
}

/* ------------------------------------------------------------------ */
/* MAIN LEDGER GENERATOR                                               */
/* ------------------------------------------------------------------ */

export function generateLedgerEntries(
  event: DomainEvent<any>,
): LedgerEntry[] {
  if (!event) {
    throw new Error(
      "Cannot generate ledger entries without an event.",
    );
  }

  const payload = event.payload ?? {};

  let entries: LedgerEntry[] = [];

  switch (event.type) {
    /* ============================================================ */
    /* SALES                                                        */
    /* ============================================================ */

    case salesEventType.SALE_ADDED: {
      entries = generateSaleEntries(event);
      break;
    }

    /*
     * The only refund event supported for new refunds.
     * REFUND_COMPLETED is deliberately not handled.
     */
    case salesEventType.SALE_REFUNDED: {
      entries = generateSaleRefundedEntries(
        event as DomainEvent<SaleRefundedPayload>,
      );
      break;
    }

    /* ============================================================ */
    /* INVENTORY                                                    */
    /* ============================================================ */

    case OpeningEventType.OPENING_INVENTORY_CREATED:
    case InventoryEventType.INVENTORY_ADDED:
    case InventoryEventType.INVENTORY_RECEIVED: {
      entries = generateInventoryAddedEntries(event);
      break;
    }

    case InventoryEventType.INVENTORY_ADJUSTED: {
      entries = generateInventoryAdjustmentEntries(event);
      break;
    }

    case InventoryEventType.PRODUCT_CREATED: {
      return [];
    }

    /* ============================================================ */
    /* FINANCE                                                      */
    /* ============================================================ */

    /*
     * Capital contribution:
     * Dr Cash
     * Cr Owner Capital
     */
    case financeEventType.OPENING_CAPITAL:
    case financeEventType.CASH_ADDED:
    case financeEventType.CAPITAL_INJECTION: {
      entries = generateSimplePair(
        event,
        Account.CASH,
        Account.OWNER_CAPITAL,
        payload.amount,
        "capital amount",
      );
      break;
    }

    /*
     * Asset purchase:
     * Dr Fixed Assets
     * Cr Cash
     */
    case financeEventType.ASSET_ADDED: {
      entries = generateSimplePair(
        event,
        Account.FIXED_ASSETS,
        Account.CASH,
        payload.cost,
        "asset cost",
      );
      break;
    }

    /*
     * Simplified asset disposal:
     * Dr Cash
     * Cr Fixed Assets
     */
    case financeEventType.ASSET_DISPOSED: {
      entries = generateSimplePair(
        event,
        Account.CASH,
        Account.FIXED_ASSETS,
        payload.value,
        "asset disposal value",
      );
      break;
    }

    /*
     * Liability added:
     * Dr Cash
     * Cr Liabilities
     */
    case financeEventType.LIABILITY_ADDED: {
      entries = generateSimplePair(
        event,
        Account.CASH,
        Account.LIABILITIES,
        payload.principalAmount,
        "liability principal",
      );
      break;
    }

    /*
     * Liability repayment:
     * Dr Liabilities
     * Cr Cash
     */
    case financeEventType.LIABILITY_REPAYMENT: {
      entries = generateSimplePair(
        event,
        Account.LIABILITIES,
        Account.CASH,
        payload.amount,
        "liability repayment",
      );
      break;
    }

    /*
     * Legacy finance expense:
     * Dr Expense
     * Cr Cash
     */
    case financeEventType.EXPENSES_ADDED: {
      entries = generateSimplePair(
        event,
        Account.EXPENSE,
        Account.CASH,
        payload.amount,
        "expense amount",
      );
      break;
    }

    /* ============================================================ */
    /* EXPENSE DOMAIN                                               */
    /* ============================================================ */

    case expenseEventType.EXPENSE_RECORDED: {
      entries = generateSimplePair(
        event,
        Account.EXPENSE,
        Account.CASH,
        payload.amount,
        "expense amount",
      );
      break;
    }

    /*
     * Expense voided:
     * Dr Cash
     * Cr Expense
     */
    case expenseEventType.EXPENSE_VOIDED: {
      const amount = roundMoney(
        toAmount(payload.amount, "voided expense amount"),
      );

      if (amount <= 0) return [];

      entries = [
        buildEntry(
          event,
          0,
          Account.CASH,
          "DEBIT",
          amount,
        ),
        buildEntry(
          event,
          1,
          Account.EXPENSE,
          "CREDIT",
          amount,
        ),
      ];

      break;
    }

    /*
     * Expense reimbursed:
     * Dr Cash
     * Cr Expense
     */
    case expenseEventType.EXPENSE_REIMBURSED: {
      const amount = roundMoney(
        toAmount(payload.amount, "reimbursement amount"),
      );

      if (amount <= 0) return [];

      entries = [
        buildEntry(
          event,
          0,
          Account.CASH,
          "DEBIT",
          amount,
        ),
        buildEntry(
          event,
          1,
          Account.EXPENSE,
          "CREDIT",
          amount,
        ),
      ];

      break;
    }

    /* ============================================================ */
    /* OWNER EQUITY                                                 */
    /* ============================================================ */

    /*
     * Owner drawings:
     * Dr Owner Drawings
     * Cr Cash
     */
    case financeEventType.CAPITAL_DRAWINGS: {
      entries = generateSimplePair(
        event,
        Account.OWNER_DRAWINGS,
        Account.CASH,
        payload.amount,
        "drawings amount",
      );
      break;
    }

    /* ============================================================ */
    /* BRANCH TRANSFERS                                             */
    /* ============================================================ */

    /*
     * Transfer out:
     * Dr Inter-Branch
     * Cr Cash
     */
    case financeEventType.BRANCH_TRANSFER_OUT: {
      entries = generateSimplePair(
        event,
        Account.INTER_BRANCH,
        Account.CASH,
        payload.amount,
        "branch transfer amount",
      );
      break;
    }

    /*
     * Transfer in:
     * Dr Cash
     * Cr Inter-Branch
     */
    case financeEventType.BRANCH_TRANSFER_IN: {
      const amount = roundMoney(
        toAmount(payload.amount, "branch transfer amount"),
      );

      assertPositiveAmount(amount, "Branch transfer amount");

      if (!payload.toBranchId) {
        throw new Error(
          `Branch transfer requires toBranchId: ${event.id}.`,
        );
      }

      entries = [
        {
          ...buildEntry(
            event,
            0,
            Account.CASH,
            "DEBIT",
            amount,
          ),
          branchId: payload.toBranchId,
        },
        {
          ...buildEntry(
            event,
            1,
            Account.INTER_BRANCH,
            "CREDIT",
            amount,
          ),
          branchId: payload.toBranchId,
        },
      ];

      break;
    }

    /* ============================================================ */
    /* UNSUPPORTED EVENT                                             */
    /* ============================================================ */

    default: {
      return [];
    }
  }

  validateLedgerEntries(event, entries);

  return entries;
}
