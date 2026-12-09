import { TOPICS, EVENT_TYPES, startConsumerGroup, createRedisClient, createKafkaProducer } from '@eventflow/shared';

let redisClient = null;

async function getRedis() {
  if (!redisClient) {
    redisClient = await createRedisClient();
  }
  return redisClient;
}

export const REDIS_KEYS = {
  OVERVIEW: 'eventflow:analytics:overview',
  TIMELINE: 'eventflow:analytics:timeline'
};

/**
 * Hydrates Redis overview counters from PostgreSQL state so metrics match reality on startup
 */
export async function syncOverviewFromDatabase(redis, pool) {
  const userCountRes = await pool.query('SELECT COUNT(*) AS count FROM users;');
  const taskTotalRes = await pool.query('SELECT COUNT(*) AS count FROM tasks;');
  const statusRes = await pool.query('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status;');
  const priorityRes = await pool.query('SELECT priority, COUNT(*) AS count FROM tasks GROUP BY priority;');

  const statusMap = { pending: '0', in_progress: '0', completed: '0', archived: '0' };
  for (const row of statusRes.rows) {
    statusMap[row.status] = String(row.count);
  }

  const priorityMap = { low: '0', medium: '0', high: '0', urgent: '0' };
  for (const row of priorityRes.rows) {
    priorityMap[row.priority] = String(row.count);
  }

  await redis.hSet(REDIS_KEYS.OVERVIEW, {
    total_users: String(userCountRes.rows[0].count),
    total_tasks: String(taskTotalRes.rows[0].count),
    'status:pending': statusMap.pending,
    'status:in_progress': statusMap.in_progress,
    'status:completed': statusMap.completed,
    'status:archived': statusMap.archived,
    'priority:low': priorityMap.low,
    'priority:medium': priorityMap.medium,
    'priority:high': priorityMap.high,
    'priority:urgent': priorityMap.urgent
  });
}

async function decrementNonNegative(redis, hashKey, field) {
  const val = await redis.hIncrBy(hashKey, field, -1);
  if (val < 0) {
    await redis.hSet(hashKey, field, '0');
  }
}

export async function startAnalyticsConsumer(kafka) {
  const redis = await getRedis();
  const producer = await createKafkaProducer(kafka);

  return startConsumerGroup({
    kafka,
    groupId: 'eventflow-analytics-service-group',
    topics: [TOPICS.TASK_EVENTS, TOPICS.USER_EVENTS],
    fromBeginning: false,
    enableDlq: true,
    producer,
    onMessage: async ({ event }) => {
      const { eventType, entityId, timestamp, payload } = event;
      console.log(`[@eventflow/analytics-service] Updating metrics for event ${eventType} (${entityId})`);

      // 1. Maintain Rolling Event Timeline (last 50 events)
      const eventSummary = JSON.stringify({ eventType, entityId, timestamp, payload });
      await redis.lPush(REDIS_KEYS.TIMELINE, eventSummary);
      await redis.lTrim(REDIS_KEYS.TIMELINE, 0, 49);

      // 2. Atomic Aggregate Counters
      switch (eventType) {
        case EVENT_TYPES.USER_REGISTERED:
          await redis.hIncrBy(REDIS_KEYS.OVERVIEW, 'total_users', 1);
          break;

        case EVENT_TYPES.TASK_CREATED:
          await redis.hIncrBy(REDIS_KEYS.OVERVIEW, 'total_tasks', 1);
          if (payload.status) {
            await redis.hIncrBy(REDIS_KEYS.OVERVIEW, `status:${payload.status}`, 1);
          }
          if (payload.priority) {
            await redis.hIncrBy(REDIS_KEYS.OVERVIEW, `priority:${payload.priority}`, 1);
          }
          break;

        case EVENT_TYPES.TASK_UPDATED:
          if (payload.previousPriority && payload.currentPriority && payload.previousPriority !== payload.currentPriority) {
            await decrementNonNegative(redis, REDIS_KEYS.OVERVIEW, `priority:${payload.previousPriority}`);
            await redis.hIncrBy(REDIS_KEYS.OVERVIEW, `priority:${payload.currentPriority}`, 1);
          }
          break;

        case EVENT_TYPES.TASK_STATUS_CHANGED:
          if (payload.previousStatus) {
            await decrementNonNegative(redis, REDIS_KEYS.OVERVIEW, `status:${payload.previousStatus}`);
          }
          if (payload.currentStatus) {
            await redis.hIncrBy(REDIS_KEYS.OVERVIEW, `status:${payload.currentStatus}`, 1);
          }
          if (payload.previousPriority && payload.currentPriority && payload.previousPriority !== payload.currentPriority) {
            await decrementNonNegative(redis, REDIS_KEYS.OVERVIEW, `priority:${payload.previousPriority}`);
            await redis.hIncrBy(REDIS_KEYS.OVERVIEW, `priority:${payload.currentPriority}`, 1);
          }
          break;

        case EVENT_TYPES.TASK_DELETED:
          await decrementNonNegative(redis, REDIS_KEYS.OVERVIEW, 'total_tasks');
          if (payload.status) {
            await decrementNonNegative(redis, REDIS_KEYS.OVERVIEW, `status:${payload.status}`);
          }
          if (payload.priority) {
            await decrementNonNegative(redis, REDIS_KEYS.OVERVIEW, `priority:${payload.priority}`);
          }
          break;

        default:
          break;
      }
    }
  });
}
