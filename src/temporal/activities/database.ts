import { pool } from '../../lib/db.js';
import type { OrderPaidEvent, OrderRecord } from '../../lib/types.js';

export async function persistOrderAndUpdateInventory(
  event: OrderPaidEvent,
): Promise<OrderRecord> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query<{
      id: string;
      source: 'stripe' | 'shopify';
      external_id: string;
      status: OrderRecord['status'];
      payload: OrderPaidEvent;
    }>(
      `SELECT id, source, external_id, status, payload
       FROM orders
       WHERE source = $1 AND external_id = $2`,
      [event.source, event.externalId],
    );

    let orderId: string;
    if (existing.rows.length > 0) {
      orderId = existing.rows[0].id;
      if (existing.rows[0].status !== 'received') {
        await client.query('COMMIT');
        return {
          id: orderId,
          source: existing.rows[0].source,
          externalId: existing.rows[0].external_id,
          status: existing.rows[0].status,
          payload: existing.rows[0].payload,
        };
      }
    } else {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO orders (source, external_id, status, payload)
         VALUES ($1, $2, 'received', $3::jsonb)
         RETURNING id`,
        [event.source, event.externalId, JSON.stringify(event)],
      );
      orderId = inserted.rows[0].id;

      for (const item of event.lineItems) {
        await client.query(
          `INSERT INTO order_line_items (order_id, sku, quantity)
           VALUES ($1, $2, $3)
           ON CONFLICT (order_id, sku) DO NOTHING`,
          [orderId, item.sku, item.quantity],
        );
      }
    }

    for (const item of event.lineItems) {
      const updated = await client.query(
        `UPDATE inventory
         SET quantity_available = quantity_available - $1,
             version = version + 1
         WHERE sku = $2
           AND quantity_available >= $1`,
        [item.quantity, item.sku],
      );

      if (updated.rowCount === 0) {
        throw new Error(`Insufficient inventory for SKU ${item.sku}`);
      }
    }

    await client.query(
      `UPDATE orders SET status = 'inventory_updated' WHERE id = $1`,
      [orderId],
    );

    await client.query('COMMIT');

    return {
      id: orderId,
      source: event.source,
      externalId: event.externalId,
      status: 'inventory_updated',
      payload: event,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function markOrderShipped(orderId: string): Promise<void> {
  await pool.query(
    `UPDATE orders SET status = 'shipped' WHERE id = $1`,
    [orderId],
  );
}

export async function markOrderPendingWarehouse(orderId: string): Promise<void> {
  await pool.query(
    `UPDATE orders SET status = 'pending_warehouse' WHERE id = $1`,
    [orderId],
  );
}

export async function markOrderFailed(orderId: string): Promise<void> {
  await pool.query(
    `UPDATE orders SET status = 'failed' WHERE id = $1`,
    [orderId],
  );
}

export async function getOrderById(orderId: string): Promise<OrderRecord | null> {
  const { rows } = await pool.query<{
    id: string;
    source: 'stripe' | 'shopify';
    external_id: string;
    status: OrderRecord['status'];
    payload: OrderPaidEvent;
  }>(
    `SELECT id, source, external_id, status, payload FROM orders WHERE id = $1`,
    [orderId],
  );

  if (rows.length === 0) return null;

  const row = rows[0];
  return {
    id: row.id,
    source: row.source,
    externalId: row.external_id,
    status: row.status,
    payload: row.payload,
  };
}
