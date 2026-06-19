import {
  WorkflowExecutionAlreadyStartedError,
} from '@temporalio/client';
import { pool } from '../../lib/db.js';
import { RETRY_DELAY_MS } from '../../lib/constants.js';
import {
  retryWorkflowId,
  TASK_QUEUE,
  type OrderPaidEvent,
  type RetryQueueRecord,
} from '../../lib/types.js';
import { getTemporalClient } from '../client.js';
import { retryWarehouseShipmentWorkflow } from '../workflows/retryWarehouseShipment.js';

export interface EnqueueRetryInput {
  orderId: string;
  payload: OrderPaidEvent;
  attempt: number;
  lastError: string;
  delayMs?: number;
}

export async function enqueueRetry(input: EnqueueRetryInput): Promise<string> {
  const delayMs = input.delayMs ?? RETRY_DELAY_MS;
  const nextRetryAt = new Date(Date.now() + delayMs);

  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO order_retry_queue
       (order_id, attempt, next_retry_at, status, last_error, payload)
     VALUES ($1, $2, $3, 'pending', $4, $5::jsonb)
     RETURNING id`,
    [
      input.orderId,
      input.attempt,
      nextRetryAt.toISOString(),
      input.lastError,
      JSON.stringify(input.payload),
    ],
  );

  return rows[0].id;
}

export async function markRetryProcessing(
  orderId: string,
  attempt: number,
): Promise<RetryQueueRecord | null> {
  const { rows } = await pool.query<{
    id: string;
    order_id: string;
    attempt: number;
    next_retry_at: Date;
    status: RetryQueueRecord['status'];
    last_error: string | null;
    payload: OrderPaidEvent;
  }>(
    `UPDATE order_retry_queue
     SET status = 'processing'
     WHERE order_id = $1
       AND attempt = $2
       AND status = 'pending'
     RETURNING id, order_id, attempt, next_retry_at, status, last_error, payload`,
    [orderId, attempt],
  );

  if (rows.length === 0) return null;

  const row = rows[0];
  return {
    id: row.id,
    orderId: row.order_id,
    attempt: row.attempt,
    nextRetryAt: row.next_retry_at,
    status: row.status,
    lastError: row.last_error,
    payload: row.payload,
  };
}

export async function markRetryCompleted(
  orderId: string,
  attempt: number,
): Promise<void> {
  await pool.query(
    `UPDATE order_retry_queue
     SET status = 'completed'
     WHERE order_id = $1 AND attempt = $2`,
    [orderId, attempt],
  );
}

export async function markRetryExhausted(
  orderId: string,
  attempt: number,
  lastError: string,
): Promise<void> {
  await pool.query(
    `UPDATE order_retry_queue
     SET status = 'exhausted', last_error = $3
     WHERE order_id = $1 AND attempt = $2`,
    [orderId, attempt, lastError],
  );
}

export async function startDelayedRetryWorkflow(input: {
  orderId: string;
  attempt: number;
  delayMs?: number;
}): Promise<{ workflowId: string; started: boolean }> {
  const client = await getTemporalClient();
  const workflowId = retryWorkflowId(input.orderId, input.attempt);
  const delayMs = input.delayMs ?? RETRY_DELAY_MS;

  try {
    await client.workflow.start(retryWarehouseShipmentWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId,
      args: [{ orderId: input.orderId, attempt: input.attempt }],
      startDelay: delayMs,
    });
    return { workflowId, started: true };
  } catch (err) {
    if (err instanceof WorkflowExecutionAlreadyStartedError) {
      return { workflowId, started: false };
    }
    throw err;
  }
}
