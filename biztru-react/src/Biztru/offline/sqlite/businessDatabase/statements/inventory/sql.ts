export const INVENTORY_UPSERT = `
INSERT INTO inventories (
    id,
    productId,
    branchId,
    businessId,
    quantity,
    costPrice,
    createdAt,
    updatedAt
)
VALUES (
    ?, ?, ?, ?, ?, ?, ?, ?
)

ON CONFLICT(id)
DO UPDATE SET
    productId = excluded.productId,
    branchId = excluded.branchId,
    businessId = excluded.businessId,
    quantity = excluded.quantity,
    costPrice = excluded.costPrice,
    updatedAt = excluded.updatedAt
`;

export const FIND_BY_ID = `
SELECT *
FROM inventories
WHERE id = ?
LIMIT 1
`;

export const FIND_BY_PRODUCTID = `
SELECT *
FROM inventories
WHERE productId = ?
LIMIT 1
`;

export const FIND_BY_BRANCH_ID = `
  SELECT *
  FROM inventories
  WHERE branchId = ?
    AND businessId = ?
`;
export const FIND_BY_PRODUCT_BRANCH = `
  SELECT *
  FROM inventories
  WHERE productId = ?
    AND branchId = ?
    AND businessId = ?
  LIMIT 1
`;