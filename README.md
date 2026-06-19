# Never Drop E-Commerce Router

Production-grade order processing: Stripe and Shopify payment webhooks trigger Temporal workflows that persist orders, update Postgres inventory, and notify a warehouse API. When the warehouse is down, orders are never lost — they land in a Postgres dead-letter queue and automatically retry every hour.

## Architecture

```mermaid
flowchart TD
    subgraph triggers [Payment Webhooks]
        Stripe[Stripe checkout.session.completed]
        Shopify[Shopify orders/paid]
    end

    subgraph api [Fastify API :3000]
        Verify[Signature verification]
        StartWF[Start processOrderWorkflow]
    end

    subgraph temporal [Temporal Task Queue]
        PO[processOrderWorkflow]
        RW[retryWarehouseShipmentWorkflow]
    end

    subgraph storage [Postgres]
        Orders[(orders + line_items)]
        Inventory[(inventory)]
        DLQ[(order_retry_queue)]
    end

    Warehouse[Warehouse API POST /shipments]

    Stripe --> Verify
    Shopify --> Verify
    Verify --> StartWF --> PO
    PO --> Orders
    PO --> Inventory
    PO --> Warehouse
    Warehouse -->|success| Orders
    Warehouse -->|failure| DLQ
    PO -->|startDelay 1hr| RW
    RW --> Warehouse
    RW -->|exhausted after 5 attempts| DLQ
```

## The Never Drop Pattern

A beginner workflow fails when the warehouse API returns 503 and the order is lost. This system implements the **Error Trigger equivalent**:

1. **Main workflow** (`processOrderWorkflow`) persists the order and decrements inventory.
2. Warehouse call fails after Temporal activity retries → catch block runs.
3. Original order payload is inserted into `order_retry_queue` (observable DLQ).
4. A delayed `retryWarehouseShipmentWorkflow` is scheduled via Temporal `startDelay` (default: 1 hour).
5. Up to 5 retry attempts; exhausted orders are marked `failed` with DLQ status `exhausted`.

Duplicate webhooks are safe via Temporal workflow IDs (`order-{source}-{externalId}`).

## Tech Stack

- Node.js 22, TypeScript, Fastify 5
- Temporal for durable workflows and delayed retries
- Postgres for orders, inventory, and DLQ
- Stripe + Shopify webhook verification

## Prerequisites

- Node.js 22+
- Docker (for Postgres and Temporal)

## Local Development

### 1. Start infrastructure

```bash
docker compose up -d
```

- Postgres: `localhost:5432` (user `orders`, password `orders`, db `orders`)
- Temporal: `localhost:7233` (UI at `http://localhost:8233`)

### 2. Install dependencies

```bash
npm install
cp .env.example .env
```

### 3. Run migrations

```bash
npm run db:migrate
```

### 4. Start services (three terminals)

```bash
npm run dev:warehouse   # Mock warehouse on :4001
npm run dev:worker      # Temporal worker
npm run dev:api         # Webhook API on :3000
```

### 5. Run end-to-end tests

With warehouse, worker, and API running:

```bash
npm run test:scenarios
```

Tests cover: happy path, warehouse downtime → DLQ, retry after recovery, duplicate idempotency, and Shopify pipeline.

## Mock Warehouse

The mock warehouse simulates third-party outages:

```bash
# Enable maintenance mode (503 on all shipments)
curl -X POST http://localhost:4001/maintenance -d '{"enabled":true}'

# Disable maintenance mode
curl -X POST http://localhost:4001/maintenance -d '{"enabled":false}'

# List shipments
curl http://localhost:4001/shipments
```

## Webhook Endpoints

| Endpoint | Event | Verification |
|----------|-------|--------------|
| `POST /webhooks/stripe` | `checkout.session.completed` | Stripe signature |
| `POST /webhooks/shopify` | `orders/paid` | HMAC-SHA256 |

Configure `STRIPE_WEBHOOK_SECRET` and `SHOPIFY_WEBHOOK_SECRET` in `.env`.

## Environment Variables

See `.env.example` for all options. Key variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql://orders:orders@localhost:5432/orders` | Postgres connection |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal server |
| `WAREHOUSE_API_URL` | `http://localhost:4001` | Warehouse shipment API |
| `RETRY_DELAY_MS` | `3600000` | Delay between retries (1 hour) |
| `MAX_RETRY_ATTEMPTS` | `5` | Max warehouse retry attempts |

## Design Notes

- **Inventory is not rolled back** on warehouse failure — the customer has paid; inventory stays reserved.
- **Postgres DLQ** instead of Redis — queryable audit trail; Temporal handles scheduling.
- **Stripe line items** — webhook handler uses metadata JSON or falls back to `SKU-001` for demos.

## License

Private
