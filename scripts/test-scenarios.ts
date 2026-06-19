import 'dotenv/config';
import { Connection, Client, WorkflowExecutionAlreadyStartedError } from '@temporalio/client';
import { pool } from '../src/lib/db.js';
import { orderWorkflowId, TASK_QUEUE, type OrderPaidEvent } from '../src/lib/types.js';
import { processOrderWorkflow } from '../src/temporal/workflows/processOrder.js';
import { retryWarehouseShipmentWorkflow } from '../src/temporal/workflows/retryWarehouseShipment.js';

const WAREHOUSE_URL = process.env.WAREHOUSE_API_URL ?? 'http://localhost:4001';

async function setMaintenance(enabled: boolean) {
  await fetch(`${WAREHOUSE_URL}/maintenance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
}

async function waitForWorkflow(
  client: Client,
  workflowId: string,
  timeoutMs = 60_000,
): Promise<string> {
  const handle = client.workflow.getHandle(workflowId);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const desc = await handle.describe();
    if (desc.status.name === 'COMPLETED') {
      return (await handle.result()) as string;
    }
    if (desc.status.name === 'FAILED') {
      throw new Error(`Workflow ${workflowId} failed`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Workflow ${workflowId} timed out`);
}

async function resetDatabase() {
  await pool.query('DELETE FROM order_retry_queue');
  await pool.query('DELETE FROM order_line_items');
  await pool.query('DELETE FROM orders');
  await pool.query(
    `UPDATE inventory SET quantity_available = CASE sku
      WHEN 'SKU-001' THEN 100
      WHEN 'SKU-002' THEN 50
      WHEN 'SKU-003' THEN 25
     END, version = 0`,
  );
}

function stripeEventPayload(sessionId: string): OrderPaidEvent {
  return {
    source: 'stripe',
    externalId: sessionId,
    lineItems: [{ sku: 'SKU-001', quantity: 1 }],
    rawPayload: { id: sessionId },
  };
}

function shopifyEventPayload(orderId: string): OrderPaidEvent {
  return {
    source: 'shopify',
    externalId: orderId,
    lineItems: [{ sku: 'SKU-002', quantity: 2 }],
    rawPayload: { id: Number(orderId) },
  };
}

async function runScenario(name: string, fn: () => Promise<void>) {
  process.stdout.write(`\n=== ${name} ===\n`);
  await fn();
  console.log(`PASS: ${name}`);
}

async function main() {
  const connection = await Connection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  });
  const client = new Client({ connection });

  await runScenario('Happy path (Stripe)', async () => {
    await resetDatabase();
    await setMaintenance(false);

    const event = stripeEventPayload(`cs_test_happy_${Date.now()}`);
    const workflowId = orderWorkflowId(event.source, event.externalId);

    await client.workflow.start(processOrderWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId,
      args: [event],
    });

    const result = await waitForWorkflow(client, workflowId);
    if (result !== 'shipped') throw new Error(`Expected shipped, got ${result}`);

    const { rows } = await pool.query(
      `SELECT status FROM orders WHERE external_id = $1`,
      [event.externalId],
    );
    if (rows[0]?.status !== 'shipped') {
      throw new Error(`Order status should be shipped, got ${rows[0]?.status}`);
    }

    const inv = await pool.query(
      `SELECT quantity_available FROM inventory WHERE sku = 'SKU-001'`,
    );
    if (inv.rows[0]?.quantity_available !== 99) {
      throw new Error(`Inventory should be 99, got ${inv.rows[0]?.quantity_available}`);
    }
  });

  await runScenario('Warehouse down → DLQ enqueue', async () => {
    await resetDatabase();
    await setMaintenance(true);

    const event = stripeEventPayload(`cs_test_dlq_${Date.now()}`);
    const workflowId = orderWorkflowId(event.source, event.externalId);

    await client.workflow.start(processOrderWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId,
      args: [event],
    });

    const result = await waitForWorkflow(client, workflowId);
    if (result !== 'pending_warehouse') {
      throw new Error(`Expected pending_warehouse, got ${result}`);
    }

    const retryRows = await pool.query(
      `SELECT rq.status, rq.attempt FROM order_retry_queue rq
       JOIN orders o ON o.id = rq.order_id
       WHERE o.external_id = $1`,
      [event.externalId],
    );
    if (retryRows.rows.length !== 1) {
      throw new Error(`Expected 1 retry queue row, got ${retryRows.rows.length}`);
    }
    if (retryRows.rows[0].status !== 'pending') {
      throw new Error(`Retry queue status should be pending`);
    }
  });

  await runScenario('Retry workflow succeeds after warehouse recovery', async () => {
    await resetDatabase();
    await setMaintenance(true);

    const event = stripeEventPayload(`cs_test_retry_${Date.now()}`);
    const workflowId = orderWorkflowId(event.source, event.externalId);

    await client.workflow.start(processOrderWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId,
      args: [event],
    });
    await waitForWorkflow(client, workflowId);

    const orderRow = await pool.query<{ id: string }>(
      `SELECT id FROM orders WHERE external_id = $1`,
      [event.externalId],
    );
    const orderId = orderRow.rows[0].id;

    await setMaintenance(false);

    const retryWorkflowIdValue = `retry-${orderId}-attempt-1`;
    try {
      const existing = client.workflow.getHandle(retryWorkflowIdValue);
      await existing.terminate('test override for immediate retry');
    } catch {
      // no existing delayed retry workflow
    }

    await client.workflow.start(retryWarehouseShipmentWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId: retryWorkflowIdValue,
      args: [{ orderId, attempt: 1 }],
    });

    const retryResult = await waitForWorkflow(client, retryWorkflowIdValue);
    if (retryResult !== 'shipped') {
      throw new Error(`Expected retry to ship, got ${retryResult}`);
    }

    const statusRow = await pool.query(
      `SELECT status FROM orders WHERE id = $1`,
      [orderId],
    );
    if (statusRow.rows[0]?.status !== 'shipped') {
      throw new Error('Order should be shipped after retry');
    }
  });

  await runScenario('Duplicate webhook idempotency', async () => {
    await resetDatabase();
    await setMaintenance(false);

    const event = stripeEventPayload(`cs_test_dup_${Date.now()}`);
    const workflowId = orderWorkflowId(event.source, event.externalId);

    await client.workflow.start(processOrderWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId,
      args: [event],
    });

    let duplicateStarted = true;
    try {
      await client.workflow.start(processOrderWorkflow, {
        taskQueue: TASK_QUEUE,
        workflowId,
        args: [event],
      });
    } catch (err) {
      if (err instanceof WorkflowExecutionAlreadyStartedError) {
        duplicateStarted = false;
      } else {
        throw err;
      }
    }

    if (duplicateStarted) {
      throw new Error('Duplicate workflow should not start');
    }

    await waitForWorkflow(client, workflowId);

    const count = await pool.query(
      `SELECT COUNT(*)::int AS count FROM orders WHERE external_id = $1`,
      [event.externalId],
    );
    if (count.rows[0].count !== 1) {
      throw new Error(`Expected 1 order, got ${count.rows[0].count}`);
    }
  });

  await runScenario('Shopify order through shared pipeline', async () => {
    await resetDatabase();
    await setMaintenance(false);

    const event = shopifyEventPayload(String(Date.now()));
    const workflowId = orderWorkflowId(event.source, event.externalId);

    await client.workflow.start(processOrderWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId,
      args: [event],
    });

    const result = await waitForWorkflow(client, workflowId);
    if (result !== 'shipped') throw new Error(`Expected shipped, got ${result}`);

    const inv = await pool.query(
      `SELECT quantity_available FROM inventory WHERE sku = 'SKU-002'`,
    );
    if (inv.rows[0]?.quantity_available !== 48) {
      throw new Error(`SKU-002 inventory should be 48, got ${inv.rows[0]?.quantity_available}`);
    }
  });

  console.log('\nAll scenarios passed.');
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
