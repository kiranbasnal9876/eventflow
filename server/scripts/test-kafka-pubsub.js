import {
  TOPICS,
  EVENT_TYPES,
  createDomainEvent,
  createKafkaClient,
  createKafkaProducer,
  createKafkaConsumer
} from '../shared/index.js';
import dotenv from 'dotenv';

dotenv.config();

async function testPubSub() {
  console.log('========================================================');
  console.log('       EventFlow Kafka End-to-End Pub/Sub Test          ');
  console.log('========================================================\n');

  const kafka = createKafkaClient('eventflow-pubsub-tester');
  let producer;
  let consumer;

  try {
    const testGroupId = `test-group-${Date.now()}`;
    console.log(`▶ Initializing Consumer (group: ${testGroupId})...`);
    consumer = await createKafkaConsumer(kafka, testGroupId);

    await consumer.subscribe({
      topic: TOPICS.TASK_EVENTS,
      fromBeginning: true
    });
    console.log(`✔ Subscribed to topic: [${TOPICS.TASK_EVENTS}] (fromBeginning: true)`);

    console.log('▶ Initializing Producer...');
    producer = await createKafkaProducer(kafka);
    console.log('✔ Producer connected with Idempotency enabled.\n');

    // Create a sample domain event
    const sampleEvent = createDomainEvent({
      eventType: EVENT_TYPES.TASK_CREATED,
      entityId: 'test-task-101',
      payload: {
        taskId: 101,
        title: 'Learn Kafka with EventFlow',
        status: 'pending',
        priority: 'high',
        assignedTo: 'kiran'
      }
    });

    console.log('▶ Publishing domain event to Kafka...');
    console.log('Event Payload:', JSON.stringify(sampleEvent, null, 2));

    const publishPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timeout waiting for consumed event (20s)'));
      }, 20000);

      consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const rawValue = message.value.toString();
            const parsed = JSON.parse(rawValue);

            if (parsed.eventId === sampleEvent.eventId) {
              clearTimeout(timeout);
              console.log('\n✔ CONSUMED EVENT MATCHED!');
              console.log(`  Topic     : ${topic}`);
              console.log(`  Partition : ${partition}`);
              console.log(`  Offset    : ${message.offset}`);
              console.log(`  EventId   : ${parsed.eventId}`);
              console.log(`  EventType : ${parsed.eventType}`);
              resolve(parsed);
            }
          } catch (e) {
            console.error('Error parsing consumed message:', e);
          }
        }
      });
    });

    // Produce message keyed by entityId for partition affinity
    await producer.send({
      topic: TOPICS.TASK_EVENTS,
      messages: [
        {
          key: sampleEvent.entityId,
          value: JSON.stringify(sampleEvent),
          headers: {
            'event-type': sampleEvent.eventType,
            'source-service': 'pubsub-tester'
          }
        }
      ]
    });

    console.log('✔ Event successfully sent to Kafka broker. Awaiting consumption...');
    await publishPromise;

    console.log('\n========================================================');
    console.log('   🎉 RESULT: KAFKA PUB/SUB VERIFIED SUCCESSFULLY       ');
    console.log('========================================================\n');
  } catch (err) {
    console.error('\n✖ Pub/Sub test failed:', err.message);
    process.exit(1);
  } finally {
    if (consumer) await consumer.disconnect();
    if (producer) await producer.disconnect();
  }
}

testPubSub();
