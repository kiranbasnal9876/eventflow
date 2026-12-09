import express from 'express';
import cors from 'cors';
import http from 'http';
import dotenv from 'dotenv';
import { createKafkaClient, createDatabasePool, createRedisClient } from '@eventflow/shared';
import { startNotificationConsumer } from './consumers/notification.consumer.js';
import { initializeSocketServer, ONLINE_USERS_REDIS_KEY } from './socket/socketServer.js';

dotenv.config();

const app = express();
const PORT = process.env.NOTIFICATION_PORT || 5001;
const pool = createDatabasePool();

app.use(cors());
app.use(express.json());

// Health check with DB and Redis status
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      service: 'notification-service',
      database: 'connected',
      realtime: 'socket.io-enabled',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      service: 'notification-service',
      error: err.message
    });
  }
});

// GET /api/v1/notifications/user/:userId - Fetch notifications for a user
app.get('/api/v1/notifications/user/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const query = `
      SELECT id, user_id, task_id, type, title, message, is_read, read_at, created_at
      FROM notifications
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 50;
    `;
    const result = await pool.query(query, [userId]);

    const unreadCountRes = await pool.query(
      'SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND is_read = FALSE;',
      [userId]
    );

    res.json({
      success: true,
      data: {
        unreadCount: parseInt(unreadCountRes.rows[0].count, 10),
        notifications: result.rows
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// PUT /api/v1/notifications/user/:userId/read-all - Mark all notifications read for a user
app.put('/api/v1/notifications/user/:userId/read-all', async (req, res) => {
  try {
    const { userId } = req.params;
    await pool.query(
      `UPDATE notifications
       SET is_read = TRUE, read_at = NOW()
       WHERE user_id = $1 AND is_read = FALSE;`,
      [userId]
    );

    res.json({
      success: true,
      message: 'All notifications marked as read'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// PUT /api/v1/notifications/:id/read - Mark notification as read
app.put('/api/v1/notifications/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    const updateSql = `
      UPDATE notifications 
      SET is_read = TRUE, read_at = NOW()
      WHERE id = $1
      RETURNING *;
    `;
    const result = await pool.query(updateSql, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: { message: 'Notification not found' } });
    }

    res.json({
      success: true,
      message: 'Notification marked as read',
      data: { notification: result.rows[0] }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// GET /api/v1/notifications/online-users - Fetch currently online user IDs from Redis
app.get('/api/v1/notifications/online-users', async (req, res) => {
  try {
    if (!redisClient) redisClient = await createRedisClient();
    const members = await redisClient.sMembers(ONLINE_USERS_REDIS_KEY);
    res.json({
      success: true,
      data: { onlineUserIds: members.map((id) => Number(id)) }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// Create HTTP server for both Express and Socket.IO
const httpServer = http.createServer(app);

let io = null;
let redisClient = null;
let consumerHandle = null;

httpServer.listen(PORT, async () => {
  console.log(`[Notification Service] running on port ${PORT} (HTTP + WebSockets)`);
  try {
    redisClient = await createRedisClient();
    io = initializeSocketServer(httpServer, redisClient, pool);
    console.log('[Notification Service] Socket.IO server attached and listening for WebSocket clients.');

    const kafka = createKafkaClient('eventflow-notification-service');
    consumerHandle = await startNotificationConsumer(kafka, io);
    console.log('[Notification Service] Kafka Consumer running and connected to Socket.IO dispatcher.');
  } catch (err) {
    console.error('[Notification Service] Initialization error:', err.message);
  }
});

// Graceful Shutdown
async function shutdown() {
  console.log('\n[Notification Service] Shutting down...');
  if (consumerHandle) await consumerHandle.stop();
  if (redisClient) await redisClient.quit();
  await pool.end();
  httpServer.close();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export { app, httpServer, io };
export default app;
