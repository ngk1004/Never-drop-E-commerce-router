-- Dead-letter / retry queue for warehouse failures

CREATE TYPE retry_queue_status AS ENUM (
  'pending',
  'processing',
  'completed',
  'exhausted'
);

CREATE TABLE order_retry_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt > 0),
  next_retry_at TIMESTAMPTZ NOT NULL,
  status retry_queue_status NOT NULL DEFAULT 'pending',
  last_error TEXT,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_retry_queue_status_next_retry
  ON order_retry_queue(status, next_retry_at);

CREATE INDEX idx_order_retry_queue_order_id
  ON order_retry_queue(order_id);

CREATE TRIGGER order_retry_queue_updated_at
  BEFORE UPDATE ON order_retry_queue
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
