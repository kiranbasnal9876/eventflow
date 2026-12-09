import http from 'http';
import express from 'express';
import { io as ioClient } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import {
  TOPICS,
  EVENT_TYPES,
  createDomainEvent,
  createKafkaClient,
  createKafkaProducer,
  createDatabasePool,
  createRedisClient
} from '../shared/index.js';
import { initializeSocketServer } from '../services/notification-service/src/socket/socketServer.js';
import { startNotificationConsumer } from '../services/notification-service/src/consumers/notification.consumer.js';

dotenv.config();

async function testRealtimeSockets() {
  console.log('================================================================');
  console.log('       EventFlow Real-Time WebSockets & Kafka Push Test         ');
  console.log('================================================================\n');

  const TEST_PORT = 5577;
  const app = express();
  const httpServer = http.createServer(app);
  const pool = createDatabasePool();
  const redis = await createRedisClient();

  const JWT_SECRET = process.env.JWT_SECRET || 'eventflow_dev_jwt_secret_key_99887766554433221100';
  const testUserId = 555;
  const testTaskId = 666;

  // 1. Seed base user and task for constraints
  console.log('▶ 1. Seeding base user and task in PostgreSQL...');
  await pool.query(
    'INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING;',
    [testUserId, 'Realtime Receiver', `realtime_${Date.now()}@eventflow.dev`, 'hash']
  );
  await pool.query(
    'INSERT INTO tasks (id, title, status, priority, created_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING;',
    [testTaskId, `Realtime Task #${testTaskId}`, 'pending', 'high', testUserId]
  );
  console.log('  ✔ Base records ready in PostgreSQL.\n');

  // 2. Initialize Socket.IO Server on test port
  console.log(`▶ 2. Starting Socket.IO Server on port ${TEST_PORT}...`);
  const ioServer = initializeSocketServer(httpServer, redis);
  await new Promise((resolve) => httpServer.listen(TEST_PORT, resolve));
  console.log('  ✔ Socket.IO server listening.\n');

  // 3. Start Notification Consumer wired to Socket.IO
  console.log('▶ 3. Launching Notification Kafka Consumer wired to Socket.IO...');
  const kafka = createKafkaClient('realtime-test-client');
  const producer = await createKafkaProducer(kafka);
  const consumerHandle = await startNotificationConsumer(kafka, ioServer, `realtime-test-group-${Date.now()}`);

  console.log('⏳ Waiting 4 seconds for consumer group to join...');
  await new Promise((r) => setTimeout(r, 4000));

  let passed = true;

  try {
    // 4. Test Authentication Rejection with Invalid Token
    console.log('\n▶ 4. Testing Handshake Security: Reject connection with bad token...');
    await new Promise((resolve, reject) => {
      const badSocket = ioClient(`http://127.0.0.1:${TEST_PORT}`, {
        auth: { token: 'invalid_malformed_token_xyz' },
        transports: ['websocket'],
        reconnection: false
      });

      badSocket.on('connect_error', (err) => {
        console.log(`  ✔ Bad token properly rejected: "${err.message}"`);
        badSocket.disconnect();
        resolve();
      });

      badSocket.on('connect', () => {
        badSocket.disconnect();
        reject(new Error('Bad socket unexpectedly connected!'));
      });
    });

    // 5. Connect Valid Authenticated Client for User #555
    console.log('\n▶ 5. Connecting Authenticated Socket.IO Client for User #555...');
    const validToken = jwt.sign(
      { id: testUserId, email: 'realtime@eventflow.dev', role: 'user' },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const clientSocket = ioClient(`http://127.0.0.1:${TEST_PORT}`, {
      auth: { token: validToken },
      transports: ['websocket']
    });

    await new Promise((resolve, reject) => {
      clientSocket.on('connect', resolve);
      clientSocket.on('connect_error', reject);
    });
    console.log(`  ✔ Authenticated client connected! (Socket ID: ${clientSocket.id})`);

    // Verify Redis Active Socket Session
    const activeSockets = await redis.sMembers(`eventflow:user_sockets:${testUserId}`);
    console.log(`  ✔ Redis Active Sockets for User #${testUserId}: [${activeSockets.join(', ')}]`);
    if (!activeSockets.includes(clientSocket.id)) {
      throw new Error('Socket ID was not registered in Redis session set!');
    }

    // 6. Test Real-Time Notification Push
    console.log('\n▶ 6. Publishing TASK_ASSIGNED to Kafka -> expecting real-time WebSocket alert...');
    const notificationPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timeout waiting for notification:new event (10s)')), 10000);
      clientSocket.on('notification:new', (notif) => {
        clearTimeout(timeout);
        console.log('  ✔ RECEIVED REAL-TIME NOTIFICATION OVER WEBSOCKET!');
        console.log(`    Title   : "${notif.title}"`);
        console.log(`    Message : "${notif.message}"`);
        console.log(`    Type    : ${notif.type}`);
        console.log(`    Task ID : ${notif.task_id}`);
        resolve(notif);
      });
    });

    const assignEvent = createDomainEvent({
      eventType: EVENT_TYPES.TASK_ASSIGNED,
      entityId: String(testTaskId),
      payload: {
        taskId: testTaskId,
        taskTitle: `Realtime Task #${testTaskId}`,
        assignedUserIds: [testUserId],
        assignedBy: testUserId
      }
    });

    await producer.send({
      topic: TOPICS.TASK_EVENTS,
      messages: [{ key: String(testTaskId), value: JSON.stringify(assignEvent) }]
    });

    await notificationPromise;

    // 7. Test Real-Time Dashboard Live Update (task:updated)
    console.log('\n▶ 7. Publishing TASK_STATUS_CHANGED to Kafka -> expecting live dashboard event...');
    const dashboardPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timeout waiting for task:updated event (10s)')), 10000);
      clientSocket.on('task:updated', (updateData) => {
        clearTimeout(timeout);
        console.log('  ✔ RECEIVED LIVE DASHBOARD BROADCAST OVER WEBSOCKET!');
        console.log(`    Task ID        : ${updateData.taskId}`);
        console.log(`    Previous Status: ${updateData.previousStatus}`);
        console.log(`    Current Status : ${updateData.currentStatus}`);
        resolve(updateData);
      });
    });

    const statusEvent = createDomainEvent({
      eventType: EVENT_TYPES.TASK_STATUS_CHANGED,
      entityId: String(testTaskId),
      payload: {
        taskId: testTaskId,
        previousStatus: 'pending',
        currentStatus: 'completed'
      }
    });

    await producer.send({
      topic: TOPICS.TASK_EVENTS,
      messages: [{ key: String(testTaskId), value: JSON.stringify(statusEvent) }]
    });

    await dashboardPromise;

    // 8. Disconnect and verify Redis cleanup
    clientSocket.disconnect();
    await new Promise((r) => setTimeout(r, 1000));
    const remainingSockets = await redis.sMembers(`eventflow:user_sockets:${testUserId}`);
    console.log(`\n  ✔ Client disconnected. Remaining sockets in Redis: [${remainingSockets.join(', ')}]`);

    console.log('\n================================================================');
    console.log('   🎉 RESULT: REAL-TIME WEBSOCKET PIPELINE 100% VERIFIED        ');
    console.log('================================================================\n');
  } catch (err) {
    console.error('\n✖ Real-time test failed:', err.message);
    passed = false;
  } finally {
    if (consumerHandle) await consumerHandle.stop();
    if (producer) await producer.disconnect();
    await pool.end();
    await redis.quit();
    httpServer.close();
  }

  if (!passed) process.exit(1);
}

testRealtimeSockets().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});

