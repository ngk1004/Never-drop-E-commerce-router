import * as databaseActivities from './database.js';
import * as warehouseActivities from './warehouse.js';
import * as retryQueueActivities from './retryQueue.js';

export const activities = {
  ...databaseActivities,
  ...warehouseActivities,
  ...retryQueueActivities,
};

export type Activities = typeof activities;
