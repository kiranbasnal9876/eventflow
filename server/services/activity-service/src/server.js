import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createKafkaClient, createDatabasePool } from '@eventflow/shared';
import { startActivityConsumer } from './consumers/activity.consumer.js';

dotenv.config();

const app = express();
const PORT = process.env.ACTIVITY_PORT || 5002;
const pool = createDatabasePool();

app.use(cors());
app.use(express.json());

// Health check with DB status
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      service: 'activity-service',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      service: 'activity-service',
      database: 'disconnected',
      error: err.message
    });
  }
});

// GET /api/v1/activity - Retrieve recent global task activities
app.get('/api/v1/activity', async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '50', 10)));
    const query = `
      SELECT act.id, act.task_id, act.action, act.details, act.created_at,
             t.title AS task_title, t.status AS task_status, t.priority AS task_priority,
             json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS user
      FROM task_activity act
      LEFT JOIN tasks t ON t.id = act.task_id
      LEFT JOIN users u ON u.id = act.user_id
      ORDER BY act.created_at DESC
      LIMIT $1;
    `;
    const result = await pool.query(query, [limit]);
    res.json({
      success: true,
      data: { activities: result.rows }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// API endpoint to retrieve activity logs for a specific task
app.get('/api/v1/activity/task/:taskId', async (req, res) => {
  try {
    const { taskId } = req.params;
    const query = `
      SELECT act.id, act.task_id, act.action, act.details, act.created_at,
             json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS user
      FROM task_activity act
      LEFT JOIN users u ON u.id = act.user_id
      WHERE act.task_id = $1
      ORDER BY act.created_at DESC;
    `;
    const result = await pool.query(query, [taskId]);
    res.json({
      success: true,
      data: { activities: result.rows }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

const server = app.listen(PORT, async () => {
  console.log(`[Activity Service] running on port ${PORT}`);
  try {
    const kafka = createKafkaClient('eventflow-activity-service');
    const { stop } = await startActivityConsumer(kafka);
    console.log('[Activity Service] Kafka Consumer running successfully.');

    // Graceful shutdown
    process.on('SIGTERM', async () => {
      await stop();
      await pool.end();
      server.close();
    });
    process.on('SIGINT', async () => {
      await stop();
      await pool.end();
      server.close();
    });
  } catch (err) {
    console.error('[Activity Service] Failed to initialize Kafka consumer:', err.message);
  }
});

export default app;
