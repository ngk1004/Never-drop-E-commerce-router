import { ApplicationFailure } from '@temporalio/activity';
import type { OrderPaidEvent } from '../../lib/types.js';

const WAREHOUSE_API_URL =
  process.env.WAREHOUSE_API_URL ?? 'http://localhost:4001';

export interface WarehouseShipmentRequest {
  orderId: string;
  source: OrderPaidEvent['source'];
  externalId: string;
  lineItems: OrderPaidEvent['lineItems'];
}

export async function notifyWarehouse(
  orderId: string,
  event: OrderPaidEvent,
): Promise<{ shipmentId: string }> {
  const body: WarehouseShipmentRequest = {
    orderId,
    source: event.source,
    externalId: event.externalId,
    lineItems: event.lineItems,
  };

  let response: Response;
  try {
    response = await fetch(`${WAREHOUSE_API_URL}/shipments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw ApplicationFailure.retryable(
      `Warehouse API unreachable: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (response.status >= 500) {
    const text = await response.text();
    throw ApplicationFailure.retryable(
      `Warehouse API unavailable (${response.status}): ${text}`,
    );
  }

  if (!response.ok) {
    const text = await response.text();
    throw ApplicationFailure.nonRetryable(
      `Warehouse rejected shipment (${response.status}): ${text}`,
    );
  }

  const data = (await response.json()) as { shipmentId: string };
  return data;
}
