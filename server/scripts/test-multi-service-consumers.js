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
import { startActivityConsumer } from '../services/activity-service/src/consumers/activity.consumer.js';
import { startAnalyticsConsumer, REDIS_KEYS } from '../services/analytics-service/src/consumers/analytics.consumer.js';
import { startNotificationConsumer } from '../services/notification-service/src/consumers/notification.consumer.js';

dotenv.config();

async function testMultiServiceConsumers() {
  console.log('================================================================');
  console.log('    EventFlow Multi-Service Independent Consumer Pipeline Test  ');
  console.log('================================================================\n');

  const pool = createDatabasePool();
  const redis = await createRedisClient();
  const kafka = createKafkaClient('multi-service-pipeline-tester');
  const producer = await createKafkaProducer(kafka);

  const testId = Date.now();
  const testUserId = 888;
  const testTaskId = 777;

  // 1. Ensure test user and task exist in DB for FK constraints
  console.log('▶ 1. Seeding base user and task in PostgreSQL...');
  await pool.query(
    'INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING;',
    [testUserId, 'Pipeline Tester', `tester_${testId}@eventflow.dev`, 'hash']
  );
  await pool.query(
    'INSERT INTO tasks (id, title, status, priority, created_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING;',
    [testTaskId, `Pipeline Task #${testTaskId}`, 'pending', 'high', testUserId]
  );
  console.log('  ✔ Base records verified in PostgreSQL.\n');

  // 2. Launch all three independent consumers
  console.log('▶ 2. Starting Activity, Analytics, and Notification Consumers...');
  const activityWorker = await startActivityConsumer(kafka);
  const analyticsWorker = await startAnalyticsConsumer(kafka);
  const notificationWorker = await startNotificationConsumer(kafka);

  console.log('⏳ Waiting 5 seconds for all 3 consumer groups to join and rebalance...');
  await new Promise((r) => setTimeout(r, 5000));

  // 3. Emit Domain Events to Kafka
  console.log('\n▶ 3. Emitting domain events through Kafka...');

  // Event A: USER_REGISTERED -> Consumed by Analytics Service
  const userEvent = createDomainEvent({
    eventType: EVENT_TYPES.USER_REGISTERED,
    entityId: String(testUserId),
    payload: { userId: testUserId, name: 'Pipeline Tester', email: `tester_${testId}@eventflow.dev` }
  });
  await producer.send({
    topic: TOPICS.USER_EVENTS,
    messages: [{ key: String(testUserId), value: JSON.stringify(userEvent) }]
  });
  console.log('  ✔ Sent USER_REGISTERED to user-events');

  // Event B: TASK_CREATED -> Consumed by Activity & Analytics
  const taskCreatedEvent = createDomainEvent({
    eventType: EVENT_TYPES.TASK_CREATED,
    entityId: String(testTaskId),
    payload: { taskId: testTaskId, title: `Pipeline Task #${testTaskId}`, status: 'pending', priority: 'high', createdBy: testUserId }
  });
  await producer.send({
    topic: TOPICS.TASK_EVENTS,
    messages: [{ key: String(testTaskId), value: JSON.stringify(taskCreatedEvent) }]
  });
  console.log('  ✔ Sent TASK_CREATED to task-events');

  // Event C: TASK_ASSIGNED -> Consumed by Activity & Notification
  const taskAssignedEvent = createDomainEvent({
    eventType: EVENT_TYPES.TASK_ASSIGNED,
    entityId: String(testTaskId),
    payload: { taskId: testTaskId, taskTitle: `Pipeline Task #${testTaskId}`, assignedUserIds: [testUserId], assignedBy: testUserId }
  });
  await producer.send({
    topic: TOPICS.TASK_EVENTS,
    messages: [{ key: String(testTaskId), value: JSON.stringify(taskAssignedEvent) }]
  });
  console.log('  ✔ Sent TASK_ASSIGNED to task-events');

  // Event D: TASK_STATUS_CHANGED -> Consumed by Activity, Analytics & Notification
  const taskStatusEvent = createDomainEvent({
    eventType: EVENT_TYPES.TASK_STATUS_CHANGED,
    entityId: String(testTaskId),
    payload: { taskId: testTaskId, previousStatus: 'pending', currentStatus: 'in_progress' }
  });
  await producer.send({
    topic: TOPICS.TASK_EVENTS,
    messages: [{ key: String(testTaskId), value: JSON.stringify(taskStatusEvent) }]
  });
  console.log('  ✔ Sent TASK_STATUS_CHANGED to task-events');

  // 4. Wait for consumers to process in parallel
  console.log('\n⏳ Waiting 6 seconds for asynchronous multi-consumer processing...');
  await new Promise((r) => setTimeout(r, 6000));

  // 5. Verify outcomes across all stores
  console.log('\n--- Multi-Service Consumer Verification Matrix ---');
  let passed = true;

  // A. Verify Activity Service (PostgreSQL task_activity)
  const actRes = await pool.query(
    'SELECT action FROM task_activity WHERE task_id = $1 ORDER BY created_at ASC;',
    [testTaskId]
  );
  const actions = actRes.rows.map((r) => r.action);
  console.log(`  [Activity Service] Recorded Actions: [${actions.join(', ')}]`);
  if (actions.includes('CREATED') && actions.includes('ASSIGNED') && actions.includes('STATUS_CHANGED')) {
    console.log('  ✔ Activity Service Verified: All domain events recorded to PostgreSQL audit trail.');
  } else {
    console.error('  ✖ Activity Service Missing expected actions!');
    passed = false;
  }

  // B. Verify Analytics Service (Redis Overview & Timeline)
  const redisMetrics = await redis.hGetAll(REDIS_KEYS.OVERVIEW);
  const totalTasks = parseInt(redisMetrics['total_tasks'] || '0', 10);
  const inProgress = parseInt(redisMetrics['status:in_progress'] || '0', 10);
  console.log(`  [Analytics Service] Redis Metrics -> total_tasks: ${totalTasks}, status:in_progress: ${inProgress}`);
  if (totalTasks > 0 && inProgress > 0) {
    console.log('  ✔ Analytics Service Verified: Real-time aggregates updated in Redis.');
  } else {
    console.error('  ✖ Analytics Service Redis counters not updated!');
    passed = false;
  }

  // C. Verify Notification Service (PostgreSQL notifications)
  const notifRes = await pool.query(
    'SELECT id, title, type FROM notifications WHERE user_id = $1 ORDER BY created_at DESC;',
    [testUserId]
  );
  console.log(`  [Notification Service] Notifications Created: ${notifRes.rows.length}`);
  if (notifRes.rows.length >= 1) {
    console.log(`  ✔ Notification Service Verified: Generated notification "${notifRes.rows[0].title}" (${notifRes.rows[0].type})`);
  } else {
    console.error('  ✖ Notification Service Failed to create notification!');
    passed = false;
  }

  // Cleanup
  await activityWorker.stop();
  await analyticsWorker.stop();
  await notificationWorker.stop();
  await producer.disconnect();
  await pool.end();
  await redis.quit();

  console.log('\n================================================================');
  if (passed) {
    console.log('   🎉 RESULT: ALL THREE INDEPENDENT CONSUMERS VERIFIED          ');
  } else {
    console.log('   ❌ RESULT: MULTI-SERVICE VERIFICATION FAILED                 ');
    process.exit(1);
  }
  console.log('================================================================\n');
}

testMultiServiceConsumers().catch((err) => {
  console.error('Pipeline test execution failed:', err);
  process.exit(1);
});

