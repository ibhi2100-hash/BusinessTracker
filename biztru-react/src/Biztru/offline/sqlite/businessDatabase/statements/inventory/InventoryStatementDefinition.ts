import * as SQL from "./sql";
import type{ StatementDefinition } from "../../../PreparedStatement/StatementRegistry/statementDefinition";
import { inventoryKeys } from "./inventoryStatementKeys";

export const InventoryStatementDefinition: StatementDefinition[] = [

    {
        key: inventoryKeys.inventoryUpsert,
        sql: SQL.INVENTORY_UPSERT,
    },

    {
        key: inventoryKeys.findById,
        sql: SQL.FIND_BY_ID,
    },

    {
        key: inventoryKeys.inventoryUpdate,
        sql: SQL.INVENTORY_UPSERT,
    },

    {
        key: inventoryKeys.findByProductId,
        sql: SQL.FIND_BY_PRODUCTID
    },

    {
        key: inventoryKeys.findByBranchId,
        sql: SQL.FIND_BY_BRANCH_ID,
    },

    {
        key: inventoryKeys.findByProductBranch,
        sql: SQL.FIND_BY_PRODUCT_BRANCH
    }

];