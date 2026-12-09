import { TOPICS, EVENT_TYPES, startConsumerGroup, createDatabasePool, createKafkaProducer } from '@eventflow/shared';

const pool = createDatabasePool();

export async function startActivityConsumer(kafka) {
  const producer = await createKafkaProducer(kafka);

  return startConsumerGroup({
    kafka,
    groupId: 'eventflow-activity-service-group',
    topics: [TOPICS.TASK_EVENTS],
    fromBeginning: false,
    enableDlq: true,
    producer,
    onMessage: async ({ event }) => {
      const { eventId, eventType, payload } = event;
      console.log(`[@eventflow/activity-service] Consuming event ${eventType} for Task #${payload.taskId}`);

      if (eventType === EVENT_TYPES.TASK_DELETED) {
        // Parent task row is deleted (FK ON DELETE CASCADE removes task_activity rows)
        console.log(`[@eventflow/activity-service] Recorded cascade deletion for Task #${payload.taskId} ("${payload.title || ''}")`);
        return;
      }

      let action = null;
      const userId = payload.createdBy || payload.updatedBy || payload.assignedBy || null;
      let details = { eventId };

      switch (eventType) {
        case EVENT_TYPES.TASK_CREATED:
          action = 'CREATED';
          details = { ...details, title: payload.title, status: payload.status, priority: payload.priority };
          break;
        case EVENT_TYPES.TASK_UPDATED:
          action = 'UPDATED';
          details = { ...details, currentStatus: payload.currentStatus, priority: payload.priority };
          break;
        case EVENT_TYPES.TASK_STATUS_CHANGED:
          action = 'STATUS_CHANGED';
          details = { ...details, previousStatus: payload.previousStatus, currentStatus: payload.currentStatus };
          break;
        case EVENT_TYPES.TASK_ASSIGNED:
          action = 'ASSIGNED';
          details = { ...details, assignedUsers: payload.assignedUserIds };
          break;
        default:
          return;
      }

      if (action && payload.taskId) {
        // Deduplicate if already logged synchronously with same eventId
        const existingRes = await pool.query(
          `SELECT 1 FROM task_activity WHERE task_id = $1 AND details->>'eventId' = $2 LIMIT 1;`,
          [payload.taskId, eventId]
        );
        if (existingRes.rows.length > 0) {
          console.log(`[@eventflow/activity-service] Skipping duplicate audit entry for event ${eventId}`);
          return;
        }

        // Verify task still exists before inserting to avoid FK race condition after quick delete
        const taskExists = await pool.query('SELECT 1 FROM tasks WHERE id = $1 LIMIT 1;', [payload.taskId]);
        if (taskExists.rows.length === 0) {
          return;
        }

        const insertSql = `
          INSERT INTO task_activity (task_id, user_id, action, details)
          VALUES ($1, $2, $3, $4);
        `;
        await pool.query(insertSql, [
          payload.taskId,
          userId,
          action,
          JSON.stringify(details)
        ]);
        console.log(`[@eventflow/activity-service] Successfully recorded ${action} audit entry for Task #${payload.taskId}`);
      }
    }
  });
}
