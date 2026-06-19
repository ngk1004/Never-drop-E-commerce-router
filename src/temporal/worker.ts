import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { Worker } from '@temporalio/worker';
import { activities } from './activities/index.js';

async function run() {
  const worker = await Worker.create({
    workflowsPath: fileURLToPath(
      new URL('./workflows/index.ts', import.meta.url),
    ),
    activities,
    taskQueue: 'order-processing',
  });

  console.log('Temporal worker listening on task queue: order-processing');
  await worker.run();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
