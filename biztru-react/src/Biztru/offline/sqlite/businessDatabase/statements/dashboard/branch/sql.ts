
/* ================================================================
   BRANCH DASHBOARD SQL
   Scope: One branch belonging to one business.

   ACCOUNTING RULES

   Revenue:
     REVENUE CREDIT - SALES_RETURNS DEBIT

   COGS:
     COGS DEBIT - COGS CREDIT

   Expenses:
     EXPENSE DEBIT - EXPENSE CREDIT

   Asset balances:
     DEBIT - CREDIT

   Liability and capital balances:
     CREDIT - DEBIT

   Owner drawings:
     DEBIT - CREDIT

   Balance sheet figures:
     Lifetime balances as of the latest ledger entries.

   Performance figures:
     Calculated within the selected reporting period.

   Refunds:
     Recognized on their ledger posting date.

   Date parameters:
     startDate = inclusive
     endDate   = exclusive
   ================================================================ */


/* ----------------------------------------------------------------
   1. BRANCH ACCOUNT BALANCES
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_BALANCES = `
  SELECT
    account,

    COALESCE(
      SUM(
        CASE

          WHEN account IN (
            'CASH',
            'BANK',
            'INVENTORY'
          )
          THEN
            CASE
              WHEN direction = 'DEBIT' THEN amount
              WHEN direction = 'CREDIT' THEN -amount
              ELSE 0
            END

          WHEN account IN (
            'LIABILITIES',
            'OWNER_CAPITAL'
          )
          THEN
            CASE
              WHEN direction = 'CREDIT' THEN amount
              WHEN direction = 'DEBIT' THEN -amount
              ELSE 0
            END

          WHEN account = 'OWNER_DRAWINGS'
          THEN
            CASE
              WHEN direction = 'DEBIT' THEN amount
              WHEN direction = 'CREDIT' THEN -amount
              ELSE 0
            END

          ELSE 0

        END
      ),
      0
    ) AS balance

  FROM ledger

  WHERE businessId = ?
    AND branchId = ?

    AND account IN (
      'CASH',
      'BANK',
      'INVENTORY',
      'LIABILITIES',
      'OWNER_CAPITAL',
      'OWNER_DRAWINGS'
    )

  GROUP BY account
`;


/* ----------------------------------------------------------------
   2. BRANCH NET REVENUE
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_REVENUE = `
  SELECT

    COALESCE(
      SUM(
        CASE

          WHEN account = 'REVENUE'
           AND direction = 'CREDIT'
          THEN amount

          WHEN account = 'SALES_RETURNS'
           AND direction = 'DEBIT'
          THEN -amount

          ELSE 0

        END
      ),
      0
    ) AS total

  FROM ledger

  WHERE businessId = ?
    AND branchId = ?

    AND account IN (
      'REVENUE',
      'SALES_RETURNS'
    )

    AND createdAt >= ?
    AND createdAt < ?
`;


/* ----------------------------------------------------------------
   3. BRANCH NET COST OF GOODS SOLD
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_COGS = `
  SELECT

    COALESCE(
      SUM(
        CASE

          WHEN direction = 'DEBIT'
          THEN amount

          WHEN direction = 'CREDIT'
          THEN -amount

          ELSE 0

        END
      ),
      0
    ) AS total

  FROM ledger

  WHERE businessId = ?
    AND branchId = ?

    AND account = 'COGS'

    AND createdAt >= ?
    AND createdAt < ?
`;


/* ----------------------------------------------------------------
   4. BRANCH NET EXPENSES
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_EXPENSES = `
  SELECT

    COALESCE(
      SUM(
        CASE

          WHEN direction = 'DEBIT'
          THEN amount

          WHEN direction = 'CREDIT'
          THEN -amount

          ELSE 0

        END
      ),
      0
    ) AS total

  FROM ledger

  WHERE businessId = ?
    AND branchId = ?

    AND account = 'EXPENSE'

    AND createdAt >= ?
    AND createdAt < ?
`;


/* ----------------------------------------------------------------
   5. BRANCH TODAY NET SALES
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_TODAY_SALES = `
  SELECT

    COALESCE(
      SUM(
        CASE

          WHEN account = 'REVENUE'
           AND direction = 'CREDIT'
          THEN amount

          WHEN account = 'SALES_RETURNS'
           AND direction = 'DEBIT'
          THEN -amount

          ELSE 0

        END
      ),
      0
    ) AS total

  FROM ledger

  WHERE businessId = ?
    AND branchId = ?

    AND account IN (
      'REVENUE',
      'SALES_RETURNS'
    )

    AND createdAt >= ?
    AND createdAt < ?
`;


/* ----------------------------------------------------------------
   6. BRANCH INVENTORY SUMMARY
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_INVENTORY = `
  WITH product_inventory AS (

    SELECT
      productId,

      COALESCE(
        SUM(quantity),
        0
      ) AS totalQuantity

    FROM inventories

    WHERE businessId = ?
      AND branchId = ?

    GROUP BY productId
  )

  SELECT

    COUNT(
      CASE
        WHEN totalQuantity > 0 THEN 1
      END
    ) AS stockedProducts,

    COALESCE(
      SUM(totalQuantity),
      0
    ) AS totalUnits,

    COUNT(
      CASE
        WHEN totalQuantity <= 0 THEN 1
      END
    ) AS outOfStockRows

  FROM product_inventory
`;


/* ----------------------------------------------------------------
   7. BRANCH PRODUCT COUNT
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_PRODUCT_COUNT = `
  SELECT

    COUNT(
      DISTINCT productId
    ) AS totalProducts

  FROM inventories

  WHERE businessId = ?
    AND branchId = ?
`;


/* ----------------------------------------------------------------
   8. COMPLETE BRANCH DASHBOARD SUMMARY
   ---------------------------------------------------------------- */

export const BRANCH_DASHBOARD_SUMMARY = `

  WITH

  /* ==============================================================
     BRANCH LEDGER DATA
     ============================================================== */

  ledger_data AS (

    SELECT
      account,
      direction,
      amount,
      createdAt

    FROM ledger

    WHERE businessId = ?
      AND branchId = ?
  ),


  /* ==============================================================
     ACCOUNT BALANCES
     These are lifetime balances, not period balances.
     ============================================================== */

  balances AS (

    SELECT

      account,

      COALESCE(
        SUM(
          CASE

            /* ASSETS: debit normal */

            WHEN account IN (
              'CASH',
              'BANK',
              'INVENTORY'
            )
            THEN
              CASE
                WHEN direction = 'DEBIT' THEN amount
                WHEN direction = 'CREDIT' THEN -amount
                ELSE 0
              END


            /* LIABILITIES AND CAPITAL: credit normal */

            WHEN account IN (
              'LIABILITIES',
              'OWNER_CAPITAL'
            )
            THEN
              CASE
                WHEN direction = 'CREDIT' THEN amount
                WHEN direction = 'DEBIT' THEN -amount
                ELSE 0
              END


            /* DRAWINGS: debit normal */

            WHEN account = 'OWNER_DRAWINGS'
            THEN
              CASE
                WHEN direction = 'DEBIT' THEN amount
                WHEN direction = 'CREDIT' THEN -amount
                ELSE 0
              END

            ELSE 0

          END
        ),
        0
      ) AS balance

    FROM ledger_data

    WHERE account IN (
      'CASH',
      'BANK',
      'INVENTORY',
      'LIABILITIES',
      'OWNER_CAPITAL',
      'OWNER_DRAWINGS'
    )

    GROUP BY account
  ),


  /* ==============================================================
     PERIOD FINANCIAL PERFORMANCE
     ============================================================== */

  period AS (

    SELECT

      /* NET REVENUE */

      COALESCE(
        SUM(
          CASE

            WHEN account = 'REVENUE'
             AND direction = 'CREDIT'
            THEN amount

            WHEN account = 'SALES_RETURNS'
             AND direction = 'DEBIT'
            THEN -amount

            ELSE 0

          END
        ),
        0
      ) AS revenue,


      /* NET COST OF GOODS SOLD */

      COALESCE(
        SUM(
          CASE

            WHEN account = 'COGS'
             AND direction = 'DEBIT'
            THEN amount

            WHEN account = 'COGS'
             AND direction = 'CREDIT'
            THEN -amount

            ELSE 0

          END
        ),
        0
      ) AS cogs,


      /* NET EXPENSES */

      COALESCE(
        SUM(
          CASE

            WHEN account = 'EXPENSE'
             AND direction = 'DEBIT'
            THEN amount

            WHEN account = 'EXPENSE'
             AND direction = 'CREDIT'
            THEN -amount

            ELSE 0

          END
        ),
        0
      ) AS expenses

    FROM ledger_data

    WHERE createdAt >= ?
      AND createdAt < ?
  ),


  /* ==============================================================
     INVENTORY AGGREGATION
     First aggregate multiple inventory rows per product.
     ============================================================== */

  product_inventory AS (

    SELECT

      productId,

      COALESCE(
        SUM(quantity),
        0
      ) AS totalQuantity

    FROM inventories

    WHERE businessId = ?
      AND branchId = ?

    GROUP BY productId
  ),


  /* ==============================================================
     INVENTORY STATISTICS
     ============================================================== */

  inventory_stats AS (

    SELECT

      COUNT(*) AS totalProducts,

      COUNT(
        CASE
          WHEN totalQuantity > 0 THEN 1
        END
      ) AS stockedProducts,

      COALESCE(
        SUM(totalQuantity),
        0
      ) AS totalUnits,

      COUNT(
        CASE
          WHEN totalQuantity <= 0 THEN 1
        END
      ) AS outOfStockRows

    FROM product_inventory
  )


  /* ==============================================================
     FINAL DASHBOARD RESULT
     Always returns exactly one row.
     ============================================================== */

  SELECT


    /* ------------------------------------------------------------
       ASSET BALANCES
       ------------------------------------------------------------ */

    COALESCE(
      (
        SELECT balance
        FROM balances
        WHERE account = 'CASH'
      ),
      0
    ) AS cash,


    COALESCE(
      (
        SELECT balance
        FROM balances
        WHERE account = 'BANK'
      ),
      0
    ) AS bank,


    COALESCE(
      (
        SELECT balance
        FROM balances
        WHERE account = 'INVENTORY'
      ),
      0
    ) AS inventoryValue,


    /* ------------------------------------------------------------
       LIABILITY AND EQUITY BALANCES
       ------------------------------------------------------------ */

    COALESCE(
      (
        SELECT balance
        FROM balances
        WHERE account = 'LIABILITIES'
      ),
      0
    ) AS liabilities,


    COALESCE(
      (
        SELECT balance
        FROM balances
        WHERE account = 'OWNER_CAPITAL'
      ),
      0
    ) AS ownerCapital,


    COALESCE(
      (
        SELECT balance
        FROM balances
        WHERE account = 'OWNER_DRAWINGS'
      ),
      0
    ) AS ownerDrawings,


    /* ------------------------------------------------------------
       PERIOD FINANCIAL PERFORMANCE
       ------------------------------------------------------------ */

    COALESCE(
      (
        SELECT revenue
        FROM period
      ),
      0
    ) AS revenue,


    COALESCE(
      (
        SELECT cogs
        FROM period
      ),
      0
    ) AS cogs,


    COALESCE(
      (
        SELECT expenses
        FROM period
      ),
      0
    ) AS expenses,


    /* ------------------------------------------------------------
       GROSS PROFIT
       Net revenue - Net COGS
       ------------------------------------------------------------ */

    COALESCE(
      (
        SELECT revenue - cogs
        FROM period
      ),
      0
    ) AS grossProfit,


    /* ------------------------------------------------------------
       NET PROFIT
       Net revenue - Net COGS - Net Expenses
       ------------------------------------------------------------ */

    COALESCE(
      (
        SELECT revenue - cogs - expenses
        FROM period
      ),
      0
    ) AS netProfit,


    /* ------------------------------------------------------------
       INVENTORY STATISTICS
       ------------------------------------------------------------ */

    COALESCE(
      (
        SELECT totalProducts
        FROM inventory_stats
      ),
      0
    ) AS totalProducts,


    COALESCE(
      (
        SELECT stockedProducts
        FROM inventory_stats
      ),
      0
    ) AS stockedProducts,


    COALESCE(
      (
        SELECT totalUnits
        FROM inventory_stats
      ),
      0
    ) AS totalUnits,


    COALESCE(
      (
        SELECT outOfStockRows
        FROM inventory_stats
      ),
      0
    ) AS outOfStockRows

`;

