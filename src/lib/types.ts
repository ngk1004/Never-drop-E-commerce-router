export type OrderSource = 'stripe' | 'shopify';

export type OrderStatus =
  | 'received'
  | 'inventory_updated'
  | 'shipped'
  | 'pending_warehouse'
  | 'failed';

export type RetryQueueStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'exhausted';

export interface OrderPaidEvent {
  source: OrderSource;
  externalId: string;
  lineItems: { sku: string; quantity: number }[];
  rawPayload: unknown;
}

export interface OrderRecord {
  id: string;
  source: OrderSource;
  externalId: string;
  status: OrderStatus;
  payload: OrderPaidEvent;
}

export interface RetryQueueRecord {
  id: string;
  orderId: string;
  attempt: number;
  nextRetryAt: Date;
  status: RetryQueueStatus;
  lastError: string | null;
  payload: OrderPaidEvent;
}

export const TASK_QUEUE = 'order-processing';

export function orderWorkflowId(source: OrderSource, externalId: string): string {
  return `order-${source}-${externalId}`;
}

export function retryWorkflowId(orderId: string, attempt: number): string {
  return `retry-${orderId}-attempt-${attempt}`;
}
