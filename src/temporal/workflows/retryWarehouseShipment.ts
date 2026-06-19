import { proxyActivities } from '@temporalio/workflow';
import type { Activities } from '../activities/index.js';

const MAX_RETRY_ATTEMPTS = 5;
const RETRY_DELAY_MS = 3_600_000;

export interface RetryWarehouseInput {
  orderId: string;
  attempt: number;
}

const {
  markRetryProcessing,
  markOrderShipped,
  markRetryCompleted,
  enqueueRetry,
  startDelayedRetryWorkflow,
  markRetryExhausted,
  markOrderFailed,
  getOrderById,
} = proxyActivities<Activities>({
  startToCloseTimeout: '2 minutes',
});

const warehouseActivities = proxyActivities<Pick<Activities, 'notifyWarehouse'>>({
  startToCloseTimeout: '30 seconds',
  retry: {
    maximumAttempts: 3,
    initialInterval: '1 second',
    backoffCoefficient: 2,
  },
});

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export async function retryWarehouseShipmentWorkflow(
  input: RetryWarehouseInput,
): Promise<string> {
  const record = await markRetryProcessing(input.orderId, input.attempt);
  if (!record) {
    const order = await getOrderById(input.orderId);
    if (order?.status === 'shipped') return 'already_shipped';
    return 'retry_record_not_found';
  }

  try {
    await warehouseActivities.notifyWarehouse(input.orderId, record.payload);
    await markOrderShipped(input.orderId);
    await markRetryCompleted(input.orderId, input.attempt);
    return 'shipped';
  } catch (err) {
    const message = errorMessage(err);
    const nextAttempt = input.attempt + 1;

    if (nextAttempt > MAX_RETRY_ATTEMPTS) {
      await markRetryExhausted(input.orderId, input.attempt, message);
      await markOrderFailed(input.orderId);
      return 'exhausted';
    }

    await enqueueRetry({
      orderId: input.orderId,
      payload: record.payload,
      attempt: nextAttempt,
      lastError: message,
      delayMs: RETRY_DELAY_MS,
    });

    await startDelayedRetryWorkflow({
      orderId: input.orderId,
      attempt: nextAttempt,
      delayMs: RETRY_DELAY_MS,
    });

    return 'rescheduled';
  }
}
