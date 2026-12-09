import { TOPICS, EVENT_TYPES, startConsumerGroup, createDatabasePool, createKafkaProducer } from '@eventflow/shared';

const pool = createDatabasePool();

function emitToUsers(io, userIds, eventName, data) {
  if (!io || !Array.isArray(userIds) || userIds.length === 0) return;
  let target = io;
  for (const uid of [...new Set(userIds)]) {
    target = target.to(`user:${uid}`);
  }
  target.emit(eventName, data);
}

/**
 * Starts the Notification Service Kafka Consumer for Task and Chat events
 * with Socket.IO real-time broadcasting.
 *
 * @param {import('kafkajs').Kafka} kafka
 * @param {import('socket.io').Server} [io]
 */
export async function startNotificationConsumer(
  kafka,
  io = null,
  groupId = 'eventflow-notification-service-group'
) {
  const producer = await createKafkaProducer(kafka);

  const handle = await startConsumerGroup({
    kafka,
    groupId,
    topics: [TOPICS.TASK_EVENTS, TOPICS.CHAT_EVENTS],
    fromBeginning: false,
    enableDlq: true,
    producer,
    onMessage: async ({ event }) => {
      const { eventType, payload } = event;
      console.log(`[@eventflow/notification-service] Consumed event: ${eventType}`);

      // --- TASK EVENTS ---
      if (eventType === EVENT_TYPES.TASK_CREATED) {
        if (Array.isArray(payload.assignees) && payload.assignees.length > 0) {
          for (const userId of payload.assignees) {
            const title = 'New Task Assigned';
            const message = `You have been assigned to new task: "${payload.title || `#${payload.taskId}`}"`;

            const res = await pool.query(
              `INSERT INTO notifications (user_id, task_id, type, title, message)
               VALUES ($1, $2, 'TASK_ASSIGNED', $3, $4)
               RETURNING *;`,
              [userId, payload.taskId, title, message]
            );
            if (io) {
              io.to(`user:${userId}`).emit('notification:new', res.rows[0]);
            }
          }
        }

        if (io) {
          io.to('dashboard:metrics').emit('task:created', {
            taskId: payload.taskId,
            title: payload.title,
            status: payload.status,
            priority: payload.priority,
            createdBy: payload.createdBy
          });
        }
      } else if (eventType === EVENT_TYPES.TASK_ASSIGNED) {
        const { taskId, taskTitle, assignedUserIds } = payload;
        if (!Array.isArray(assignedUserIds) || assignedUserIds.length === 0) return;

        for (const userId of assignedUserIds) {
          const title = 'New Task Assigned';
          const message = `You have been assigned to task: "${taskTitle || `#${taskId}`}"`;

          const res = await pool.query(
            `INSERT INTO notifications (user_id, task_id, type, title, message)
             VALUES ($1, $2, 'TASK_ASSIGNED', $3, $4)
             RETURNING *;`,
            [userId, taskId, title, message]
          );
          const notification = res.rows[0];
          console.log(`[@eventflow/notification-service] Saved notification #${notification.id} for user ${userId}`);

          if (io) {
            io.to(`user:${userId}`).emit('notification:new', notification);
            console.log(`[@eventflow/notification-service] Pushed real-time alert to user:${userId}`);
          }
        }

        if (io) {
          io.to('dashboard:metrics').to(`task:${taskId}`).emit('task:updated', { taskId });
        }
      } else if (eventType === EVENT_TYPES.TASK_UPDATED) {
        if (io) {
          io.to('dashboard:metrics').to(`task:${payload.taskId}`).emit('task:updated', {
            taskId: payload.taskId,
            title: payload.title,
            currentStatus: payload.currentStatus,
            priority: payload.priority
          });
        }
      } else if (eventType === EVENT_TYPES.TASK_STATUS_CHANGED) {
        const { taskId, currentStatus, previousStatus } = payload;
        const usersRes = await pool.query(
          `SELECT DISTINCT user_id FROM task_assignments WHERE task_id = $1
           UNION
           SELECT created_by AS user_id FROM tasks WHERE id = $1;`,
          [taskId]
        );

        for (const row of usersRes.rows) {
          const title = 'Task Status Updated';
          const message = `Task #${taskId} transitioned from ${previousStatus || 'unknown'} to ${currentStatus}`;

          const res = await pool.query(
            `INSERT INTO notifications (user_id, task_id, type, title, message)
             VALUES ($1, $2, 'STATUS_UPDATED', $3, $4)
             RETURNING *;`,
            [row.user_id, taskId, title, message]
          );
          if (io) {
            io.to(`user:${row.user_id}`).emit('notification:new', res.rows[0]);
          }
        }

        if (io) {
          io.to('dashboard:metrics').to(`task:${taskId}`).emit('task:updated', {
            taskId,
            previousStatus,
            currentStatus
          });
          console.log(`[@eventflow/notification-service] Broadcast task:updated to dashboard & task:${taskId}`);
        }
      } else if (eventType === EVENT_TYPES.TASK_DELETED) {
        if (io) {
          io.to('dashboard:metrics').emit('task:deleted', { taskId: payload.taskId });
        }
      }

      // --- CHAT & GROUP COMMUNICATION EVENTS ---
      else if (eventType === EVENT_TYPES.MESSAGE_SENT) {
        const { conversationId, conversationType, conversationName, message, memberIds } = payload;
        emitToUsers(io, memberIds, 'chat:message', {
          conversationId,
          conversationType,
          conversationName,
          message
        });
      } else if (eventType === EVENT_TYPES.GROUP_CREATED) {
        const { conversationId, name, createdBy, memberIds } = payload;
        emitToUsers(io, memberIds, 'chat:group_updated', {
          action: 'GROUP_CREATED',
          conversationId,
          name
        });

        for (const uid of memberIds || []) {
          if (Number(uid) === Number(createdBy)) continue;
          const res = await pool.query(
            `INSERT INTO notifications (user_id, task_id, type, title, message)
             VALUES ($1, NULL, 'GROUP_ADDED', $2, $3)
             RETURNING *;`,
            [uid, 'Added to Communication Group', `Admin added you to group "${name}"`]
          );
          if (io) {
            io.to(`user:${uid}`).emit('notification:new', res.rows[0]);
          }
        }
      } else if (eventType === EVENT_TYPES.GROUP_MEMBER_ADDED) {
        const { conversationId, name, addedUserIds, memberIds } = payload;
        emitToUsers(io, memberIds, 'chat:group_updated', {
          action: 'GROUP_MEMBER_ADDED',
          conversationId,
          name
        });

        for (const uid of addedUserIds || []) {
          const res = await pool.query(
            `INSERT INTO notifications (user_id, task_id, type, title, message)
             VALUES ($1, NULL, 'GROUP_ADDED', $2, $3)
             RETURNING *;`,
            [uid, 'Added to Communication Group', `Admin added you to group "${name}"`]
          );
          if (io) {
            io.to(`user:${uid}`).emit('notification:new', res.rows[0]);
          }
        }
      } else if (eventType === EVENT_TYPES.GROUP_MEMBER_REMOVED) {
        const { conversationId, name, removedUserId, memberIds } = payload;
        emitToUsers(io, memberIds, 'chat:group_updated', {
          action: 'GROUP_MEMBER_REMOVED',
          conversationId,
          name,
          removedUserId
        });
      }
    }
  });

  return {
    consumer: handle.consumer,
    stop: async () => {
      await handle.stop();
      await producer.disconnect();
    }
  };
}
