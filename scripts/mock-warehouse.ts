import 'dotenv/config';
import { createServer } from 'node:http';

let maintenanceMode = process.env.MAINTENANCE === 'true';
const shipments: Array<{ shipmentId: string; body: unknown; createdAt: string }> = [];

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', maintenanceMode }));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/maintenance') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { enabled: boolean };
    maintenanceMode = Boolean(body.enabled);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ maintenanceMode }));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/shipments') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(shipments));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/shipments') {
    if (maintenanceMode) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Warehouse under maintenance' }));
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));

    const shipment = {
      shipmentId: `SHP-${Date.now()}`,
      body,
      createdAt: new Date().toISOString(),
    };
    shipments.push(shipment);

    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ shipmentId: shipment.shipmentId }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const port = Number(process.env.WAREHOUSE_PORT ?? 4001);
server.listen(port, () => {
  console.log(`Mock warehouse listening on http://localhost:${port}`);
  console.log(`Maintenance mode: ${maintenanceMode}`);
});
