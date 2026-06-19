import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeShopifyOrder } from '../../lib/normalize.js';
import { startOrderWorkflow } from '../../lib/idempotency.js';
import type { FastifyInstance } from 'fastify';

function verifyShopifyHmac(rawBody: Buffer, hmacHeader: string, secret: string): boolean {
  const digest = createHmac('sha256', secret)
    .update(rawBody)
    .digest('base64');

  const digestBuffer = Buffer.from(digest);
  const headerBuffer = Buffer.from(hmacHeader);

  if (digestBuffer.length !== headerBuffer.length) return false;
  return timingSafeEqual(digestBuffer, headerBuffer);
}

export async function registerShopifyWebhook(app: FastifyInstance) {
  app.post('/webhooks/shopify', {
    config: { rawBody: true },
  }, async (request, reply) => {
    const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
    if (!secret) {
      return reply.status(500).send({ error: 'SHOPIFY_WEBHOOK_SECRET not configured' });
    }

    const topic = request.headers['x-shopify-topic'];
    const hmac = request.headers['x-shopify-hmac-sha256'];

    if (topic !== 'orders/paid') {
      return reply.send({ received: true, ignored: topic ?? 'unknown' });
    }

    if (!hmac || typeof hmac !== 'string') {
      return reply.status(401).send({ error: 'Missing Shopify HMAC' });
    }

    const rawBody = (request as { rawBody?: Buffer }).rawBody;
    if (!rawBody) {
      return reply.status(400).send({ error: 'Missing raw body' });
    }

    if (!verifyShopifyHmac(rawBody, hmac, secret)) {
      return reply.status(401).send({ error: 'Invalid Shopify HMAC' });
    }

    const order = JSON.parse(rawBody.toString('utf8')) as Parameters<
      typeof normalizeShopifyOrder
    >[0];
    const normalized = normalizeShopifyOrder(order);
    const result = await startOrderWorkflow(normalized);

    return reply.send({
      received: true,
      workflowId: result.workflowId,
      started: result.started,
    });
  });
}
