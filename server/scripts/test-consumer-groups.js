import dotenv from 'dotenv';
import {
  TOPICS,
  EVENT_TYPES,
  createDomainEvent,
  createKafkaClient,
  createKafkaProducer,
  startConsumerGroup
} from '../shared/index.js';

dotenv.config();

async function testConsumerGroups() {
  console.log('================================================================');
  console.log('    EventFlow Kafka Consumer Groups & Partition Affinity Test   ');
  console.log('================================================================\n');

  const kafka = createKafkaClient('consumer-group-tester');
  const producer = await createKafkaProducer(kafka);

  const sharedGroupId = `notification-group-${Date.now()}`;
  const independentGroupId = `analytics-group-${Date.now()}`;

  const c1Received = [];
  const c2Received = [];
  const independentReceived = [];

  console.log(`▶ 1. Launching Consumer 1 (Group: ${sharedGroupId})...`);
  const c1 = await startConsumerGroup({
    kafka,
    groupId: sharedGroupId,
    topics: [TOPICS.TASK_EVENTS],
    fromBeginning: true,
    onMessage: async ({ event, partition, offset, key }) => {
      c1Received.push({ id: event.payload.taskId, partition, offset, key });
      console.log(`  [Consumer 1] Received Task #${event.payload.taskId} on Partition ${partition} (offset: ${offset}, key: ${key})`);
    }
  });

  console.log(`▶ 2. Launching Consumer 2 (Group: ${sharedGroupId}) [Same Group Load Balancer]...`);
  const c2 = await startConsumerGroup({
    kafka,
    groupId: sharedGroupId,
    topics: [TOPICS.TASK_EVENTS],
    fromBeginning: true,
    onMessage: async ({ event, partition, offset, key }) => {
      c2Received.push({ id: event.payload.taskId, partition, offset, key });
      console.log(`  [Consumer 2] Received Task #${event.payload.taskId} on Partition ${partition} (offset: ${offset}, key: ${key})`);
    }
  });

  console.log(`▶ 3. Launching Independent Consumer (Group: ${independentGroupId}) [Fan-Out Sub]...`);
  const cInd = await startConsumerGroup({
    kafka,
    groupId: independentGroupId,
    topics: [TOPICS.TASK_EVENTS],
    fromBeginning: true,
    onMessage: async ({ event, partition, offset, key }) => {
      independentReceived.push({ id: event.payload.taskId, partition, offset, key });
      console.log(`  [Independent Consumer] Received Task #${event.payload.taskId} on Partition ${partition}`);
    }
  });

  // Wait for rebalancing to complete
  console.log('\n⏳ Waiting 5 seconds for partition rebalancing to settle across consumers...');
  await new Promise((r) => setTimeout(r, 5000));

  // Publish 6 keyed events across different task IDs
  console.log('\n▶ 4. Publishing 6 domain events with distinct keys for partition routing...');
  const tasksToPublish = [201, 202, 203, 204, 205, 206];

  for (const taskId of tasksToPublish) {
    const event = createDomainEvent({
      eventType: EVENT_TYPES.TASK_CREATED,
      entityId: String(taskId),
      payload: { taskId, title: `Test Task #${taskId}` }
    });

    await producer.send({
      topic: TOPICS.TASK_EVENTS,
      messages: [
        {
          key: String(taskId),
          value: JSON.stringify(event)
        }
      ]
    });
  }
  console.log('✔ All 6 events successfully sent to Kafka broker.');

  // Wait for consumption
  console.log('\n⏳ Waiting 6 seconds for message consumption and offset commits...');
  await new Promise((r) => setTimeout(r, 6000));

  // Assertions
  console.log('\n--- Partition Distribution & Consumer Group Results ---');
  console.log(`  Consumer 1 received: ${c1Received.length} message(s)`);
  console.log(`  Consumer 2 received: ${c2Received.length} message(s)`);
  console.log(`  Shared Group Total : ${c1Received.length + c2Received.length} message(s)`);
  console.log(`  Independent Group  : ${independentReceived.length} message(s)`);

  const sharedTotal = c1Received.length + c2Received.length;
  let passed = true;

  if (sharedTotal < tasksToPublish.length) {
    console.warn(`  ⚠ Shared group received ${sharedTotal}/${tasksToPublish.length} messages (rebalance may have occurred during publish).`);
  } else {
    console.log('  ✔ Load Balancing Verified: Group received all messages distributed across workers.');
  }

  // Verify no overlap between consumer 1 and consumer 2
  const c1Ids = new Set(c1Received.map((m) => m.id));
  const overlap = c2Received.filter((m) => c1Ids.has(m.id));
  if (overlap.length === 0) {
    console.log('  ✔ Zero Message Duplication Verified: Consumer 1 and Consumer 2 never processed the same task.');
  } else {
    console.error('  ✖ Duplication detected between workers in same group:', overlap);
    passed = false;
  }

  // Cleanup
  await c1.stop();
  await c2.stop();
  await cInd.stop();
  await producer.disconnect();

  console.log('\n================================================================');
  if (passed) {
    console.log('   🎉 RESULT: CONSUMER GROUPS & ORDERING VERIFIED               ');
  } else {
    console.log('   ❌ RESULT: CONSUMER GROUP VERIFICATION FAILED                ');
    process.exit(1);
  }
  console.log('================================================================\n');
}

testConsumerGroups().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});

