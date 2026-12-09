import { dbPool, withTransaction } from '../../config/db.js';
import { getKafkaProducer } from '../../config/kafka.js';
import { TOPICS, EVENT_TYPES, createDomainEvent } from '@eventflow/shared';

export class TaskService {
  /**
   * Helper to build and publish a Kafka event without failing the HTTP request
   */
  static createEvent(eventType, entityId, payload) {
    return createDomainEvent({
      eventType,
      entityId: String(entityId),
      payload
    });
  }

  static async publishDomainEvent(domainEvent) {
    try {
      const producer = await getKafkaProducer();
      await producer.send({
        topic: TOPICS.TASK_EVENTS,
        messages: [
          {
            key: String(domainEvent.entityId),
            value: JSON.stringify(domainEvent),
            headers: { 'event-type': domainEvent.eventType }
          }
        ]
      });
    } catch (err) {
      console.error(`[@eventflow/api-service] Non-fatal Kafka publish error for ${domainEvent.eventType}:`, err.message);
    }
  }

  /**
   * Create a new task with creator and optional initial assignees
   */
  static async createTask(data, creatorId) {
    return withTransaction(dbPool, async (client) => {
      const { title, description, status, priority, due_date, assigned_to } = data;

      // 1. Insert Task
      const insertTaskSql = `
        INSERT INTO tasks (title, description, status, priority, due_date, created_by)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *;
      `;
      const taskRes = await client.query(insertTaskSql, [
        title,
        description,
        status,
        priority,
        due_date ? new Date(due_date) : null,
        creatorId
      ]);
      const task = taskRes.rows[0];

      // 2. Insert Assignees if provided
      const assignees = [];
      if (Array.isArray(assigned_to) && assigned_to.length > 0) {
        for (const uid of assigned_to) {
          const assignSql = `
            INSERT INTO task_assignments (task_id, user_id, assigned_by)
            VALUES ($1, $2, $3)
            ON CONFLICT (task_id, user_id) DO NOTHING
            RETURNING user_id;
          `;
          const assignRes = await client.query(assignSql, [task.id, uid, creatorId]);
          if (assignRes.rows.length > 0) {
            assignees.push(uid);
          }
        }
      }

      const domainEvent = this.createEvent(EVENT_TYPES.TASK_CREATED, task.id, {
        taskId: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        createdBy: creatorId,
        assignees
      });

      // 3. Record Initial Activity (tagged with eventId to prevent consumer duplication)
      const activitySql = `
        INSERT INTO task_activity (task_id, user_id, action, details)
        VALUES ($1, $2, $3, $4);
      `;
      await client.query(activitySql, [
        task.id,
        creatorId,
        'CREATED',
        JSON.stringify({
          eventId: domainEvent.eventId,
          title: task.title,
          status: task.status,
          priority: task.priority
        })
      ]);

      // 4. Asynchronously publish TASK_CREATED event
      this.publishDomainEvent(domainEvent);

      return this.getTaskByIdWithClient(client, task.id);
    });
  }

  /**
   * Internal helper to read task with creator & assignees using a given queryable client
   */
  static async getTaskByIdWithClient(queryable, taskId) {
    const taskSql = `
      SELECT 
        t.id, t.title, t.description, t.status, t.priority, t.due_date, t.created_at, t.updated_at,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS creator,
        COALESCE(
          json_agg(
            json_build_object('id', au.id, 'name', au.name, 'email', au.email)
          ) FILTER (WHERE au.id IS NOT NULL), 
          '[]'
        ) AS assignees
      FROM tasks t
      JOIN users u ON u.id = t.created_by
      LEFT JOIN task_assignments ta ON ta.task_id = t.id
      LEFT JOIN users au ON au.id = ta.user_id
      WHERE t.id = $1
      GROUP BY t.id, u.id;
    `;
    const taskRes = await queryable.query(taskSql, [taskId]);
    return taskRes.rows[0];
  }

  /**
   * List tasks with filters, search, and pagination
   */
  static async getTasks({ status, priority, search, assigned_to, page = 1, limit = 10 }) {
    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10)));
    const offset = (pageNum - 1) * limitNum;

    const conditions = [];
    const params = [];
    let paramIdx = 1;

    if (status) {
      conditions.push(`t.status = $${paramIdx++}`);
      params.push(status);
    }

    if (priority) {
      conditions.push(`t.priority = $${paramIdx++}`);
      params.push(priority);
    }

    if (search) {
      conditions.push(`(t.title ILIKE $${paramIdx} OR t.description ILIKE $${paramIdx})`);
      params.push(`%${search}%`);
      paramIdx++;
    }

    if (assigned_to) {
      conditions.push(`EXISTS (SELECT 1 FROM task_assignments ta WHERE ta.task_id = t.id AND ta.user_id = $${paramIdx++})`);
      params.push(parseInt(assigned_to, 10));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Count Total
    const countSql = `SELECT COUNT(*) FROM tasks t ${whereClause};`;
    const countRes = await dbPool.query(countSql, params);
    const total = parseInt(countRes.rows[0].count, 10);

    // Fetch Paginated Tasks with Creator and Assignees
    const fetchSql = `
      SELECT 
        t.id, t.title, t.description, t.status, t.priority, t.due_date, t.created_at, t.updated_at,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS creator,
        COALESCE(
          json_agg(
            json_build_object('id', au.id, 'name', au.name, 'email', au.email)
          ) FILTER (WHERE au.id IS NOT NULL), 
          '[]'
        ) AS assignees
      FROM tasks t
      JOIN users u ON u.id = t.created_by
      LEFT JOIN task_assignments ta ON ta.task_id = t.id
      LEFT JOIN users au ON au.id = ta.user_id
      ${whereClause}
      GROUP BY t.id, u.id
      ORDER BY t.created_at DESC
      LIMIT $${paramIdx++} OFFSET $${paramIdx++};
    `;

    const tasksRes = await dbPool.query(fetchSql, [...params, limitNum, offset]);

    return {
      tasks: tasksRes.rows,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    };
  }

  /**
   * Get Task Details by ID (including creator, assignees, and activity history)
   */
  static async getTaskById(taskId) {
    const task = await this.getTaskByIdWithClient(dbPool, taskId);
    if (!task) {
      const error = new Error(`Task with ID ${taskId} not found`);
      error.statusCode = 404;
      error.isOperational = true;
      throw error;
    }

    // Fetch recent activity
    const activitySql = `
      SELECT act.id, act.action, act.details, act.created_at,
             json_build_object('id', u.id, 'name', u.name) AS user
      FROM task_activity act
      LEFT JOIN users u ON u.id = act.user_id
      WHERE act.task_id = $1
      ORDER BY act.created_at DESC
      LIMIT 20;
    `;
    const actRes = await dbPool.query(activitySql, [taskId]);
    task.activities = actRes.rows;

    return task;
  }

  /**
   * Update task fields (status, priority, title, description, due_date)
   */
  static async updateTask(taskId, updateData, userId) {
    const current = await this.getTaskById(taskId);

    const fields = [];
    const values = [];
    let idx = 1;

    if (updateData.title !== undefined) {
      fields.push(`title = $${idx++}`);
      values.push(updateData.title);
    }
    if (updateData.description !== undefined) {
      fields.push(`description = $${idx++}`);
      values.push(updateData.description);
    }
    if (updateData.status !== undefined) {
      fields.push(`status = $${idx++}`);
      values.push(updateData.status);
    }
    if (updateData.priority !== undefined) {
      fields.push(`priority = $${idx++}`);
      values.push(updateData.priority);
    }
    if (updateData.due_date !== undefined) {
      fields.push(`due_date = $${idx++}`);
      values.push(updateData.due_date ? new Date(updateData.due_date) : null);
    }

    if (fields.length === 0) {
      return current;
    }

    fields.push(`updated_at = NOW()`);
    values.push(taskId);

    const updateSql = `
      UPDATE tasks 
      SET ${fields.join(', ')}
      WHERE id = $${idx}
      RETURNING *;
    `;

    const result = await dbPool.query(updateSql, values);
    const updated = result.rows[0];

    // Determine event type
    const statusChanged = updateData.status && updateData.status !== current.status;
    const eventType = statusChanged ? EVENT_TYPES.TASK_STATUS_CHANGED : EVENT_TYPES.TASK_UPDATED;

    const domainEvent = this.createEvent(eventType, taskId, {
      taskId,
      title: updated.title,
      previousStatus: current.status,
      currentStatus: updated.status,
      previousPriority: current.priority,
      currentPriority: updated.priority,
      priority: updated.priority,
      updatedBy: userId
    });

    // Log Activity
    const activitySql = `
      INSERT INTO task_activity (task_id, user_id, action, details)
      VALUES ($1, $2, $3, $4);
    `;
    await dbPool.query(activitySql, [
      taskId,
      userId,
      statusChanged ? 'STATUS_CHANGED' : 'UPDATED',
      JSON.stringify({
        eventId: domainEvent.eventId,
        previous: { status: current.status, priority: current.priority },
        updated: updateData
      })
    ]);

    // Publish Kafka Event
    this.publishDomainEvent(domainEvent);

    return this.getTaskById(taskId);
  }

  /**
   * Assign task to one or more users (additive)
   */
  static async assignTask(taskId, userIds, assignedByUserId) {
    const task = await this.getTaskById(taskId);

    const newlyAssigned = [];
    for (const uid of userIds) {
      const sql = `
        INSERT INTO task_assignments (task_id, user_id, assigned_by)
        VALUES ($1, $2, $3)
        ON CONFLICT (task_id, user_id) DO NOTHING
        RETURNING user_id;
      `;
      const res = await dbPool.query(sql, [taskId, uid, assignedByUserId]);
      if (res.rows.length > 0) {
        newlyAssigned.push(uid);
      }
    }

    if (newlyAssigned.length > 0) {
      const domainEvent = this.createEvent(EVENT_TYPES.TASK_ASSIGNED, taskId, {
        taskId,
        taskTitle: task.title,
        assignedUserIds: newlyAssigned,
        assignedBy: assignedByUserId
      });

      const activitySql = `
        INSERT INTO task_activity (task_id, user_id, action, details)
        VALUES ($1, $2, $3, $4);
      `;
      await dbPool.query(activitySql, [
        taskId,
        assignedByUserId,
        'ASSIGNED',
        JSON.stringify({ eventId: domainEvent.eventId, assignedUsers: newlyAssigned })
      ]);

      this.publishDomainEvent(domainEvent);
    }

    return this.getTaskById(taskId);
  }

  /**
   * Replace full list of task assignees cleanly
   */
  static async replaceTaskAssignees(taskId, userIds, assignedByUserId) {
    const task = await this.getTaskById(taskId);
    const existingIds = new Set((task.assignees || []).map((u) => Number(u.id)));
    const targetIds = [...new Set(userIds.map((id) => Number(id)))];

    return withTransaction(dbPool, async (client) => {
      if (targetIds.length === 0) {
        await client.query('DELETE FROM task_assignments WHERE task_id = $1;', [taskId]);
      } else {
        await client.query(
          'DELETE FROM task_assignments WHERE task_id = $1 AND NOT (user_id = ANY($2::bigint[]));',
          [taskId, targetIds]
        );
      }

      const newlyAssigned = [];
      for (const uid of targetIds) {
        if (!existingIds.has(uid)) {
          const res = await client.query(
            `INSERT INTO task_assignments (task_id, user_id, assigned_by)
             VALUES ($1, $2, $3)
             ON CONFLICT (task_id, user_id) DO NOTHING
             RETURNING user_id;`,
            [taskId, uid, assignedByUserId]
          );
          if (res.rows.length > 0) {
            newlyAssigned.push(uid);
          }
        }
      }

      if (newlyAssigned.length > 0) {
        const domainEvent = this.createEvent(EVENT_TYPES.TASK_ASSIGNED, taskId, {
          taskId,
          taskTitle: task.title,
          assignedUserIds: newlyAssigned,
          assignedBy: assignedByUserId
        });

        await client.query(
          `INSERT INTO task_activity (task_id, user_id, action, details)
           VALUES ($1, $2, 'ASSIGNED', $3);`,
          [taskId, assignedByUserId, JSON.stringify({ eventId: domainEvent.eventId, assignedUsers: newlyAssigned })]
        );

        this.publishDomainEvent(domainEvent);
      }

      return this.getTaskByIdWithClient(client, taskId);
    });
  }

  /**
   * Delete task by ID
   */
  static async deleteTask(taskId, userId) {
    const task = await this.getTaskById(taskId);

    const deleteSql = 'DELETE FROM tasks WHERE id = $1 RETURNING id;';
    await dbPool.query(deleteSql, [taskId]);

    const domainEvent = this.createEvent(EVENT_TYPES.TASK_DELETED, taskId, {
      taskId,
      deletedBy: userId,
      title: task.title,
      status: task.status,
      priority: task.priority
    });

    this.publishDomainEvent(domainEvent);

    return { message: `Task ${taskId} deleted successfully` };
  }
}
