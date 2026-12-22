-- Additive, empty by design. Code activation requires a separately approved import.
-- No Product, barcode, stock or historical data is updated.
CREATE TABLE IF NOT EXISTS category_sku_codes (
  category_id TEXT PRIMARY KEY,
  parent_category_id TEXT,
  code TEXT NOT NULL
);
