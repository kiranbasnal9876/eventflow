import { createKafkaConsumer } from './client.js';
import { isValidDomainEvent } from '../events/eventBuilder.js';
import { executeWithRetryAndDlq } from './deadLetterQueue.js';

/**
 * Resilient Kafka Consumer Runner
 * Wraps consumer lifecycle, graceful shutdown, schema validation, and error boundaries
 *
 * @param {Object} options
 * @param {import('kafkajs').Kafka} options.kafka - Kafka client instance
 * @param {string} options.groupId - Unique consumer group identifier
 * @param {string[]} options.topics - Array of topic names to subscribe to
 * @param {Function} options.onMessage - Async handler: async ({ event, rawMessage, topic, partition })
 * @param {boolean} [options.fromBeginning=false] - Whether to read from offset 0
 * @param {boolean} [options.enableDlq=false] - Whether to automatically retry and route failures to DLQ
 * @param {import('kafkajs').Producer} [options.producer] - Producer instance for DLQ routing
 * @param {number} [options.maxRetries=3] - Maximum retry attempts before routing to DLQ
 * @param {number} [options.initialDelayMs=300] - Initial exponential backoff delay
 * @param {Function} [options.onError] - Optional custom error handler
 * @returns {Promise<{ consumer: import('kafkajs').Consumer, stop: Function }>}
 */

export async function startConsumerGroup({
  kafka,
  groupId,
  topics,
  onMessage,
  fromBeginning = false,
  enableDlq = false,
  producer = null,
  maxRetries = 3,
  initialDelayMs = 300,
  onError
}) {
  if (!groupId) throw new Error('groupId is required');
  if (!Array.isArray(topics) || topics.length === 0) throw new Error('topics array is required');
  if (typeof onMessage !== 'function') throw new Error('onMessage handler function is required');

  const consumer = await createKafkaConsumer(kafka, groupId);

  for (const topic of topics) {
    await consumer.subscribe({ topic, fromBeginning });
    console.log(`[@eventflow/consumer][${groupId}] Subscribed to topic: ${topic}`);
  }

  let isRunning = true;

  // Run the consumer loop
  await consumer.run({
    autoCommit: true,
    autoCommitInterval: 5000,
    eachMessage: async ({ topic, partition, message }) => {
      if (!isRunning) return;

      const rawValue = message.value?.toString();
      const messageKey = message.key?.toString();

      try {
        const parsed = JSON.parse(rawValue);

        // Validate event structure
        if (!isValidDomainEvent(parsed)) {
          console.warn(`[@eventflow/consumer][${groupId}] Malformed domain event dropped on ${topic}[${partition}]:`, rawValue);
          return;
        }

        if (enableDlq && producer) {
          await executeWithRetryAndDlq({
            event: parsed,
            topic,
            partition,
            offset: message.offset,
            key: messageKey,
            handler: async (evt) => {
              await onMessage({
                event: evt,
                rawMessage: message,
                topic,
                partition,
                key: messageKey,
                offset: message.offset
              });
            },
            maxRetries,
            initialDelayMs,
            producer
          });
        } else {
          // Direct execution without automated DLQ
          await onMessage({
            event: parsed,
            rawMessage: message,
            topic,
            partition,
            key: messageKey,
            offset: message.offset
          });
        }
      } catch (err) {
        console.error(`[@eventflow/consumer][${groupId}] Error on ${topic}[${partition}] offset ${message.offset}:`, err.message);
        if (onError) {
          await onError(err, { topic, partition, message, rawValue });
        }
      }
    }
  });

  const stop = async () => {
    isRunning = false;
    try {
      await consumer.disconnect();
      console.log(`[@eventflow/consumer][${groupId}] Consumer disconnected cleanly.`);
    } catch (e) {
      console.error(`[@eventflow/consumer][${groupId}] Disconnect error:`, e.message);
    }
  };

  return { consumer, stop };
}
