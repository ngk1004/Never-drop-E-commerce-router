export type { OrderPaidEvent, OrderSource } from './types.js';

export interface StripeLineItemMetadata {
  sku?: string;
  quantity?: string;
}

export interface StripeCheckoutSession {
  id: string;
  metadata?: {
    line_items?: string;
    [key: string]: string | undefined;
  };
  line_items?: {
    data: Array<{
      quantity: number;
      price?: {
        product?: string;
        metadata?: StripeLineItemMetadata;
      };
    }>;
  };
}

export function normalizeStripeCheckout(
  session: StripeCheckoutSession,
): import('./types.js').OrderPaidEvent {
  const lineItems: { sku: string; quantity: number }[] = [];

  if (session.metadata?.line_items) {
    try {
      const parsed = JSON.parse(session.metadata.line_items) as Array<{
        sku: string;
        quantity: number;
      }>;
      for (const item of parsed) {
        lineItems.push({ sku: item.sku, quantity: item.quantity });
      }
    } catch {
      // fall through to line_items expansion
    }
  }

  if (lineItems.length === 0 && session.line_items?.data) {
    for (const item of session.line_items.data) {
      const sku =
        item.price?.metadata?.sku ??
        item.price?.product ??
        `stripe-item-${item.quantity}`;
      lineItems.push({ sku, quantity: item.quantity });
    }
  }

  if (lineItems.length === 0) {
    lineItems.push({ sku: 'SKU-001', quantity: 1 });
  }

  return {
    source: 'stripe',
    externalId: session.id,
    lineItems,
    rawPayload: session,
  };
}

export interface ShopifyLineItem {
  sku: string | null;
  quantity: number;
  variant_id?: number;
}

export interface ShopifyOrder {
  id: number;
  line_items: ShopifyLineItem[];
}

export function normalizeShopifyOrder(
  order: ShopifyOrder,
): import('./types.js').OrderPaidEvent {
  const lineItems = order.line_items.map((item) => ({
    sku: item.sku ?? `shopify-variant-${item.variant_id ?? item.quantity}`,
    quantity: item.quantity,
  }));

  return {
    source: 'shopify',
    externalId: String(order.id),
    lineItems,
    rawPayload: order,
  };
}
