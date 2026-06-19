import Stripe from 'stripe';
import { normalizeStripeCheckout } from '../../lib/normalize.js';
import { startOrderWorkflow } from '../../lib/idempotency.js';
import type { FastifyInstance } from 'fastify';

export async function registerStripeWebhook(app: FastifyInstance) {
  app.post('/webhooks/stripe', {
    config: { rawBody: true },
  }, async (request, reply) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) {
      return reply.status(500).send({ error: 'STRIPE_WEBHOOK_SECRET not configured' });
    }

    const signature = request.headers['stripe-signature'];
    if (!signature || typeof signature !== 'string') {
      return reply.status(400).send({ error: 'Missing Stripe signature' });
    }

    const rawBody = (request as { rawBody?: Buffer }).rawBody;
    if (!rawBody) {
      return reply.status(400).send({ error: 'Missing raw body' });
    }

    let event: Stripe.Event;
    try {
      event = Stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch (err) {
      return reply.status(400).send({
        error: `Webhook signature verification failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    if (event.type !== 'checkout.session.completed') {
      return reply.send({ received: true, ignored: event.type });
    }

    const session = event.data.object as Stripe.Checkout.Session;
    const normalized = normalizeStripeCheckout({
      id: session.id,
      metadata: session.metadata ?? undefined,
      line_items: undefined,
    });

    const result = await startOrderWorkflow(normalized);
    return reply.send({
      received: true,
      workflowId: result.workflowId,
      started: result.started,
    });
  });
}
