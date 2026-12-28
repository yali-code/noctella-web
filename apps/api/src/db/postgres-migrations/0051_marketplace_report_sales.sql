-- Sales imported from marketplace reports (eBay now, Etsy next). Additive only: one new table.
-- One row per marketplace transaction; the row id is the idempotency key, so a report can be processed again safely.
-- Buyer names, usernames, emails, streets and postcodes are never stored. Rollback: drop the table.
CREATE TABLE IF NOT EXISTS marketplace_report_sales (
  id text PRIMARY KEY,
  channel text NOT NULL,
  source_row_id text NOT NULL,
  sale_date text NOT NULL,
  decision text NOT NULL,
  currency text NOT NULL,
  order_number text,
  title text,
  custom_label text,
  listing_id text,
  product_id text,
  match_method text,
  internal_order_id text,
  marketplace_order_id text,
  ship_country text,
  ship_city text,
  item_subtotal numeric(18,6),
  shipping numeric(18,6),
  fx_rate numeric(18,6),
  subtotal_eur numeric(18,6),
  shipping_eur numeric(18,6),
  marketplace_fee_eur numeric(18,6),
  ad_fee_eur numeric(18,6),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_marketplace_report_sales_channel_date ON marketplace_report_sales(channel, sale_date);
CREATE INDEX IF NOT EXISTS idx_marketplace_report_sales_order ON marketplace_report_sales(internal_order_id);
-- The eBay statement row keeps the sold quantity so a multi-quantity sale is never processed as one unit.
ALTER TABLE ebay_statement_rows ADD COLUMN IF NOT EXISTS quantity integer;
