# Never Drop E-Commerce Router

```
    ╔══════════════════════════════════════════════════════════════╗
    ║                                                              ║
    ║   ███╗   ██╗███████╗██╗   ██╗███████╗██████╗                 ║
    ║   ████╗  ██║██╔════╝██║   ██║██╔════╝██╔══██╗                ║
    ║   ██╔██╗ ██║█████╗  ██║   ██║█████╗  ██████╔╝                ║
    ║   ██║╚██╗██║██╔══╝  ╚██╗ ██╔╝██╔══╝  ██╔══██╗                ║
    ║   ██║ ╚████║███████╗ ╚████╔╝ ███████╗██║  ██║                ║
    ║   ╚═╝  ╚═══╝╚══════╝  ╚═══╝  ╚══════╝╚═╝  ╚═╝                ║
    ║                                                              ║
    ║        DROP  ·  E-Commerce Order Router  ·  Zero Data Loss   ║
    ║                                                              ║
    ╚══════════════════════════════════════════════════════════════╝

         .---.
        /     \        Hey! I'm Drop. Your order never falls.
       |  o o  |       Warehouse down? We catch, queue, retry.
        \  ~  /
    ___/███\___       █ = saved order   ✗ = lost forever (not here)
   /█████████\
  |███████████|
   \___________/
```

When a customer pays, their order should reach the warehouse, even when the warehouse API is down for maintenance.

This project handles that flow: payment confirmed, order saved, inventory updated, shipment sent to your warehouse. If the warehouse fails, the order is **not** discarded. It lands in a retry queue and automatically tries again (every hour, up to five times).

Built for Stripe and Shopify stores that cannot afford to lose orders during third-party outages.

## Use cases

**You run an online store and use an external warehouse**

A Stripe or Shopify payment webhook fires. This router saves the order, updates stock, and tells the warehouse to ship. You get one pipeline for both payment providers.

**Your warehouse API goes offline**

Without a retry strategy, failed API calls mean lost orders and angry customers. Here, failed shipments are queued and retried automatically. No manual recovery, no cron scripts.

**You need proof before wiring up live webhooks**

Run the built-in demo locally. No Stripe or Shopify accounts required. Five scenarios show happy path, outage handling, recovery, and duplicate payment safety.

**You sell on Stripe and Shopify at the same time**

Both channels normalize into the same order flow, so inventory and warehouse logic stay consistent.

## Run it yourself

You need **Node.js 22+** and **Docker** (for Postgres and Temporal). About 10 minutes from clone to a passing demo.

### 1. Get the project

```bash
git clone https://github.com/ngk1004/Never-drop-E-commerce-router.git
cd Never-drop-E-commerce-router
npm install
npm run help
```

`npm run help` shows every command, the demo walkthrough, and fixes for common issues. Run it anytime you are stuck.

### 2. Start the database and workflow engine

```bash
docker compose up -d
cp .env.example .env
npm run db:migrate
```

If you already use **local Postgres on macOS** (not Docker), create a `.env` file with:

```bash
DATABASE_URL=postgresql://localhost/orders
```

Then run `npm run db:migrate`.

### 3. Run the demo (three terminals)

No payment provider setup. No webhook secrets.

**Terminal 1:** fake warehouse API

```bash
npm run dev:warehouse
```

**Terminal 2:** background worker (processes orders)

```bash
npm run dev:worker
```

Wait until both say they are listening.

**Terminal 3:** run the full demo

```bash
npm run test:scenarios
```

You should see **five tests pass:**

1. Order ships when everything works
2. Order is **saved and queued** when the warehouse is down
3. Order **ships after** the warehouse comes back
4. Duplicate payments do **not** double charge inventory
5. Shopify orders follow the same path as Stripe

That is the core promise: **orders do not drop when the warehouse fails.**

### 4. (Optional) Break the warehouse yourself

With Terminal 1 still running:

```bash
# Simulate warehouse maintenance (503 errors)
curl -X POST http://localhost:4001/maintenance \
  -H 'Content-Type: application/json' \
  -d '{"enabled":true}'

# Turn the warehouse back on
curl -X POST http://localhost:4001/maintenance \
  -H 'Content-Type: application/json' \
  -d '{"enabled":false}'

# See shipments that went through
curl http://localhost:4001/shipments
```

Run `npm run test:scenarios` again to watch orders survive the outage.

## Going further (optional)

Want **live** Stripe or Shopify webhooks instead of the demo?

1. Finish the setup steps above.
2. Add your webhook secrets to `.env` (`STRIPE_WEBHOOK_SECRET`, `SHOPIFY_WEBHOOK_SECRET`).
3. Start the API in a third terminal: `npm run dev:api`
4. Point your providers at:
   1. `POST http://localhost:3000/webhooks/stripe` for event `checkout.session.completed`
   2. `POST http://localhost:3000/webhooks/shopify` for event `orders/paid`

You only need this if you are connecting real stores. The demo does not require it.

## Quick reference

| What you want | Command |
|---------------|---------|
| Guided help in the terminal | `npm run help` |
| Run the zero config demo | `npm run test:scenarios` |
| Mock warehouse | `npm run dev:warehouse` |
| Order processor (keep this running) | `npm run dev:worker` |
| Live webhook server | `npm run dev:api` |

**Local URLs after setup**

| Service | Address |
|---------|---------|
| Mock warehouse | http://localhost:4001 |
| Webhook API | http://localhost:3000 |
| Temporal dashboard | http://localhost:8233 |

## Something went wrong?

Run `npm run help` first. It lists fixes for the most common issues.

| Problem | Try this |
|---------|----------|
| `role "orders" does not exist` | Use `DATABASE_URL=postgresql://localhost/orders` in `.env` |
| Cannot connect to Temporal on port 7233 | `docker compose up -d` |
| Tests hang or time out | Is `npm run dev:worker` running? |
| Port 4001 already in use | Warehouse is already running. That is fine. |

**Questions?** Open an issue on GitHub or run `npm run help` for a full command tour.
