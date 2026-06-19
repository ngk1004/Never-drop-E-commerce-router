import { proxyActivities } from '@temporalio/workflow';
import type { Activities } from '../activities/index.js';
import type { OrderPaidEvent } from '../../lib/types.js';

const {
  persistOrderAndUpdateInventory,
  markOrderShipped,
  markOrderPendingWarehouse,
  enqueueRetry,
  startDelayedRetryWorkflow,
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

export async function processOrderWorkflow(event: OrderPaidEvent): Promise<string> {
  const order = await persistOrderAndUpdateInventory(event);

  if (order.status === 'shipped' || order.status === 'pending_warehouse') {
    return order.status;
  }

  try {
    await warehouseActivities.notifyWarehouse(order.id, event);
    await markOrderShipped(order.id);
    return 'shipped';
  } catch (err) {
    const message = errorMessage(err);
    await enqueueRetry({
      orderId: order.id,
      payload: event,
      attempt: 1,
      lastError: message,
    });
    await markOrderPendingWarehouse(order.id);
    await startDelayedRetryWorkflow({ orderId: order.id, attempt: 1 });
    return 'pending_warehouse';
  }
}
