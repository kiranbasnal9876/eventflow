import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createKafkaClient, createRedisClient, createDatabasePool } from '@eventflow/shared';
import { startAnalyticsConsumer, syncOverviewFromDatabase, REDIS_KEYS } from './consumers/analytics.consumer.js';

dotenv.config();

const app = express();
const PORT = process.env.ANALYTICS_PORT || 5003;
const pool = createDatabasePool();
let redis = null;

app.use(cors());
app.use(express.json());

// Health Check with Redis verification
app.get('/health', async (req, res) => {
  try {
    if (!redis) redis = await createRedisClient();
    await redis.ping();
    res.json({
      status: 'ok',
      service: 'analytics-service',
      redis: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      service: 'analytics-service',
      redis: 'disconnected',
      error: err.message
    });
  }
});

// GET /api/v1/analytics/overview - Fetch real-time dashboard metrics from Redis
app.get('/api/v1/analytics/overview', async (req, res) => {
  try {
    if (!redis) redis = await createRedisClient();
    const rawMetrics = await redis.hGetAll(REDIS_KEYS.OVERVIEW);

    const overview = {
      totalTasks: parseInt(rawMetrics['total_tasks'] || '0', 10),
      totalUsers: parseInt(rawMetrics['total_users'] || '0', 10),
      tasksByStatus: {
        pending: parseInt(rawMetrics['status:pending'] || '0', 10),
        in_progress: parseInt(rawMetrics['status:in_progress'] || '0', 10),
        completed: parseInt(rawMetrics['status:completed'] || '0', 10),
        archived: parseInt(rawMetrics['status:archived'] || '0', 10)
      },
      tasksByPriority: {
        low: parseInt(rawMetrics['priority:low'] || '0', 10),
        medium: parseInt(rawMetrics['priority:medium'] || '0', 10),
        high: parseInt(rawMetrics['priority:high'] || '0', 10),
        urgent: parseInt(rawMetrics['priority:urgent'] || '0', 10)
      }
    };

    res.json({ success: true, data: { overview } });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// POST /api/v1/analytics/sync - Reconcile Redis counters with PostgreSQL
app.post('/api/v1/analytics/sync', async (req, res) => {
  try {
    if (!redis) redis = await createRedisClient();
    await syncOverviewFromDatabase(redis, pool);
    res.json({ success: true, message: 'Analytics counters synced from PostgreSQL' });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

// GET /api/v1/analytics/timeline - Fetch recent 50 streaming domain events
app.get('/api/v1/analytics/timeline', async (req, res) => {
  try {
    if (!redis) redis = await createRedisClient();
    const rawEvents = await redis.lRange(REDIS_KEYS.TIMELINE, 0, 49);
    const timeline = rawEvents.map((e) => JSON.parse(e));

    res.json({ success: true, data: { count: timeline.length, timeline } });
  } catch (err) {
    res.status(500).json({ success: false, error: { message: err.message } });
  }
});

const server = app.listen(PORT, async () => {
  console.log(`[Analytics Service] running on port ${PORT}`);
  try {
    redis = await createRedisClient();
    await syncOverviewFromDatabase(redis, pool);
    console.log('[Analytics Service] Redis metrics hydrated from PostgreSQL.');

    const kafka = createKafkaClient('eventflow-analytics-service');
    const { stop } = await startAnalyticsConsumer(kafka);
    console.log('[Analytics Service] Kafka Consumer running successfully.');

    // Graceful shutdown
    process.on('SIGTERM', async () => {
      await stop();
      if (redis) await redis.quit();
      await pool.end();
      server.close();
    });
    process.on('SIGINT', async () => {
      await stop();
      if (redis) await redis.quit();
      await pool.end();
      server.close();
    });
  } catch (err) {
    console.error('[Analytics Service] Failed to initialize:', err.message);
  }
});

export default app;
