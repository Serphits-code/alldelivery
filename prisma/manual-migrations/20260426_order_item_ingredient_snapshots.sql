ALTER TABLE "order_items"
  ADD COLUMN IF NOT EXISTS "ingredientsSnapshot" TEXT;

ALTER TABLE "order_item_extras"
  ADD COLUMN IF NOT EXISTS "nameSnapshot" TEXT;

UPDATE "order_items" AS oi
SET "ingredientsSnapshot" = snapshot_data.snapshot
FROM (
  SELECT
    order_items.id,
    COALESCE(
      json_agg(ingredients.name ORDER BY ingredients.name) FILTER (WHERE ingredients.name IS NOT NULL),
      '[]'::json
    )::text AS snapshot
  FROM "order_items" AS order_items
  LEFT JOIN "product_ingredients" AS product_ingredients ON product_ingredients."productId" = order_items."productId"
  LEFT JOIN "ingredients" AS ingredients ON ingredients.id = product_ingredients."ingredientId"
  GROUP BY order_items.id
) AS snapshot_data
WHERE snapshot_data.id = oi.id
  AND oi."ingredientsSnapshot" IS NULL;

UPDATE "order_item_extras" AS order_item_extras
SET "nameSnapshot" = extras.name
FROM "extras" AS extras
WHERE extras.id = order_item_extras."extraId"
  AND order_item_extras."nameSnapshot" IS NULL;