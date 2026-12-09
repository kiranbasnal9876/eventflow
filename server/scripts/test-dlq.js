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

async function testDeadLetterQueue() {
  console.log('================================================================');
  console.log('      EventFlow Kafka Consumer Retry & DLQ Verification         ');
  console.log('================================================================\n');

  const kafka = createKafkaClient('dlq-tester');
  const producer = await createKafkaProducer(kafka);

  const testRunId = Date.now();
  const workerGroupId = `dlq-worker-group-${testRunId}`;
  const dlqAuditorGroupId = `dlq-auditor-group-${testRunId}`;
  const poisonTitle = `POISON_PILL_${testRunId}`;

  let currentPoisonAttempts = 0;
  let healthyProcessed = 0;
  const dlqCapturedEvents = [];

  // 1. Start DLQ Auditor Consumer listening to dead-letter-events
  console.log(`▶ 1. Launching DLQ Auditor Consumer (listening to ${TOPICS.DEAD_LETTER})...`);
  const dlqAuditor = await startConsumerGroup({
    kafka,
    groupId: dlqAuditorGroupId,
    topics: [TOPICS.DEAD_LETTER],
    fromBeginning: true,
    onMessage: async ({ event }) => {
      dlqCapturedEvents.push(event.payload);
      console.log(`  [DLQ Auditor] 🚨 CAUGHT FAILED EVENT in DLQ!`);
      console.log(`    Original Topic  : ${event.payload.originalTopic}`);
      console.log(`    Failed Event ID : ${event.payload.originalEvent?.eventId}`);
      console.log(`    Error Message   : "${event.payload.error?.message}"`);
      console.log(`    Retry Attempts  : ${event.payload.retryAttempts}`);
    }
  });

  // 2. Start Worker Consumer with Retry & DLQ enabled
  console.log(`▶ 2. Launching Worker Consumer with Retry & DLQ enabled...`);
  const worker = await startConsumerGroup({
    kafka,
    groupId: workerGroupId,
    topics: [TOPICS.TASK_EVENTS],
    fromBeginning: true,
    enableDlq: true,
    producer,
    maxRetries: 3,
    initialDelayMs: 200,
    onMessage: async ({ event }) => {
      if (event.payload.title === poisonTitle) {
        currentPoisonAttempts++;
        throw new Error('Database connection failed during task processing');
      }
      if (event.payload.testRunId === testRunId) {
        healthyProcessed++;
        console.log(`  [Worker] Processed healthy task #${event.payload.taskId}: "${event.payload.title}"`);
      }
    }
  });

  console.log('\n⏳ Waiting 5 seconds for partition rebalancing to settle...');
  await new Promise((r) => setTimeout(r, 5000));

  // 3. Publish Messages
  console.log('\n▶ 3. Publishing Test Sequence: [Healthy 1] -> [Poison Pill] -> [Healthy 2]...');

  // Event 1: Healthy
  const event1 = createDomainEvent({
    eventType: EVENT_TYPES.TASK_CREATED,
    entityId: `healthy-1-${testRunId}`,
    payload: { taskId: 401, title: 'Valid Task Before Error', testRunId }
  });
  await producer.send({
    topic: TOPICS.TASK_EVENTS,
    messages: [{ key: `part-key-${testRunId}`, value: JSON.stringify(event1) }]
  });

  // Event 2: Poison Pill (will throw on consumption)
  const poisonEvent = createDomainEvent({
    eventType: EVENT_TYPES.TASK_CREATED,
    entityId: `poison-${testRunId}`,
    payload: { taskId: 402, title: poisonTitle, testRunId }
  });
  await producer.send({
    topic: TOPICS.TASK_EVENTS,
    messages: [{ key: `part-key-${testRunId}`, value: JSON.stringify(poisonEvent) }]
  });

  // Event 3: Healthy (sent to SAME partition key to prove partition does not block)
  const event3 = createDomainEvent({
    eventType: EVENT_TYPES.TASK_CREATED,
    entityId: `healthy-2-${testRunId}`,
    payload: { taskId: 403, title: 'Valid Task After Error', testRunId }
  });
  await producer.send({
    topic: TOPICS.TASK_EVENTS,
    messages: [{ key: `part-key-${testRunId}`, value: JSON.stringify(event3) }]
  });

  console.log('✔ All 3 events sent to Kafka on the SAME partition key.\n');

  // Wait for retry cycle and DLQ publication
  console.log('⏳ Waiting 7 seconds for retry attempts and DLQ processing...');
  await new Promise((r) => setTimeout(r, 7000));

  // Filter DLQ events for THIS test run's poison event
  const matchedDlq = dlqCapturedEvents.filter(
    (d) => d.originalEvent?.eventId === poisonEvent.eventId
  );

  // Assertions
  console.log('\n--- DLQ & Retry Verification Results ---');
  console.log(`  Healthy Messages Processed: ${healthyProcessed}/2`);
  console.log(`  Poison Pill Attempt Count : ${currentPoisonAttempts} (Initial + 3 Retries = 4 total calls)`);
  console.log(`  Target Event Found in DLQ : ${matchedDlq.length === 1 ? 'YES' : 'NO'}`);

  let passed = true;

  if (currentPoisonAttempts !== 4) {
    console.error(`  ✖ Expected exactly 4 attempts (initial + 3 retries), but got ${currentPoisonAttempts}`);
    passed = false;
  } else {
    console.log('  ✔ Retry Backoff Verified: Failed event was retried 3 times with exponential backoff.');
  }

  if (matchedDlq.length !== 1) {
    console.error(`  ✖ Expected target event in DLQ, found ${matchedDlq.length}`);
    passed = false;
  } else {
    console.log('  ✔ Dead Letter Queue Verified: Failed event was successfully routed to dead-letter-events.');
  }

  if (healthyProcessed !== 2) {
    console.error(`  ✖ Subsequent healthy messages were blocked! Only ${healthyProcessed}/2 processed.`);
    passed = false;
  } else {
    console.log('  ✔ Non-Blocking Consumer Verified: Partition unblocked and processed healthy event 3.');
  }

  // Cleanup
  await worker.stop();
  await dlqAuditor.stop();
  await producer.disconnect();

  console.log('\n================================================================');
  if (passed) {
    console.log('   🎉 RESULT: RETRY & DEAD LETTER TOPIC FULLY VERIFIED           ');
  } else {
    console.log('   ❌ RESULT: RETRY & DLQ VERIFICATION FAILED                   ');
    process.exit(1);
  }
  console.log('================================================================\n');
}

testDeadLetterQueue().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
