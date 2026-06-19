-- Orders and inventory schema

CREATE TYPE order_source AS ENUM ('stripe', 'shopify');
CREATE TYPE order_status AS ENUM (
  'received',
  'inventory_updated',
  'shipped',
  'pending_warehouse',
  'failed'
);

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source order_source NOT NULL,
  external_id TEXT NOT NULL,
  status order_status NOT NULL DEFAULT 'received',
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source, external_id)
);

CREATE TABLE order_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  UNIQUE (order_id, sku)
);

CREATE TABLE inventory (
  sku TEXT PRIMARY KEY,
  quantity_available INTEGER NOT NULL DEFAULT 0 CHECK (quantity_available >= 0),
  version INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_order_line_items_order_id ON order_line_items(order_id);

-- Seed demo inventory
INSERT INTO inventory (sku, quantity_available, version) VALUES
  ('SKU-001', 100, 0),
  ('SKU-002', 50, 0),
  ('SKU-003', 25, 0);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
