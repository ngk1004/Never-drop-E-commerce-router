import { WorkflowExecutionAlreadyStartedError } from '@temporalio/client';
import { getTemporalClient } from '../temporal/client.js';
import { processOrderWorkflow } from '../temporal/workflows/processOrder.js';
import { orderWorkflowId, TASK_QUEUE, type OrderPaidEvent } from './types.js';

export async function startOrderWorkflow(
  event: OrderPaidEvent,
): Promise<{ started: boolean; workflowId: string }> {
  const client = await getTemporalClient();
  const workflowId = orderWorkflowId(event.source, event.externalId);

  try {
    await client.workflow.start(processOrderWorkflow, {
      taskQueue: TASK_QUEUE,
      workflowId,
      args: [event],
    });
    return { started: true, workflowId };
  } catch (err) {
    if (err instanceof WorkflowExecutionAlreadyStartedError) {
      return { started: false, workflowId };
    }
    throw err;
  }
}
