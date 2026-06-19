import 'dotenv/config';
import Fastify from 'fastify';
import { registerStripeWebhook } from './webhooks/stripe.js';
import { registerShopifyWebhook } from './webhooks/shopify.js';

const app = Fastify({
  logger: true,
});

app.addContentTypeParser(
  'application/json',
  { parseAs: 'buffer' },
  (req, body, done) => {
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
    (req as { rawBody?: Buffer }).rawBody = buffer;
    try {
      const json = JSON.parse(buffer.toString('utf8'));
      done(null, json);
    } catch (err) {
      done(err as Error, undefined);
    }
  },
);

app.get('/health', async () => ({ status: 'ok' }));

await registerStripeWebhook(app);
await registerShopifyWebhook(app);

const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: '0.0.0.0' });
console.log(`API listening on http://localhost:${port}`);
