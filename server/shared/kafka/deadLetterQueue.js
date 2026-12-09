import { randomUUID } from 'crypto';
import { TOPICS } from '../events/eventTypes.js';
import { createDomainEvent } from '../events/eventBuilder.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executes a message handler with exponential backoff retries.
 * If all retries fail, routes the message to the Dead Letter Queue (dead-letter-events).
 *
 * @param {Object} params
 * @param {Object} params.event - Deserialized domain event
 * @param {string} params.topic - Origin topic
 * @param {number} params.partition - Origin partition
 * @param {string} params.offset - Origin offset
 * @param {string} [params.key] - Message key
 * @param {Function} params.handler - Async function processing the event
 * @param {number} [params.maxRetries=3] - Maximum number of retry attempts
 * @param {number} [params.initialDelayMs=300] - Initial backoff delay
 * @param {import('kafkajs').Producer} params.producer - Kafka producer to send DLQ messages
 * @returns {Promise<{ success: boolean, routedToDlq: boolean }>}
 */
export async function executeWithRetryAndDlq({
  event,
  topic,
  partition,
  offset,
  key,
  handler,
  maxRetries = 3,
  initialDelayMs = 300,
  producer
}) {
  let attempt = 0;
  let lastError = null;

  while (attempt <= maxRetries) {
    try {
      if (attempt > 0) {
        const delay = initialDelayMs * Math.pow(2, attempt - 1);
        console.warn(`[@eventflow/dlq] Retrying event ${event.eventId} (Attempt ${attempt}/${maxRetries}) after ${delay}ms...`);
        await sleep(delay);
      }

      // Execute primary message handler
      await handler(event);
      return { success: true, routedToDlq: false };
    } catch (err) {
      lastError = err;
      attempt++;
      console.error(`[@eventflow/dlq] Attempt ${attempt} failed for event ${event.eventId}: ${err.message}`);
    }
  }

  // All retries exhausted -> Route to Dead Letter Queue as a valid Domain Event
  console.error(`[@eventflow/dlq] Max retries (${maxRetries}) exhausted for event ${event.eventId}. Routing to Dead Letter Topic: [${TOPICS.DEAD_LETTER}]`);

  const dlqDomainEvent = createDomainEvent({
    eventType: 'DEAD_LETTER_EVENT',
    entityId: key || event.entityId || randomUUID(),
    payload: {
      originalTopic: topic,
      originalPartition: partition,
      originalOffset: offset,
      originalKey: key || null,
      failureTimestamp: new Date().toISOString(),
      retryAttempts: maxRetries,
      error: {
        message: lastError.message,
        stack: lastError.stack
      },
      originalEvent: event
    }
  });

  if (producer) {
    try {
      await producer.send({
        topic: TOPICS.DEAD_LETTER,
        messages: [
          {
            key: dlqDomainEvent.entityId,
            value: JSON.stringify(dlqDomainEvent),
            headers: {
              'dlq-reason': 'MAX_RETRIES_EXCEEDED',
              'original-topic': topic,
              'original-event-type': event.eventType || 'UNKNOWN'
            }
          }
        ]
      });
      console.log(`[@eventflow/dlq] Successfully deposited failed event ${event.eventId} into DLQ [${TOPICS.DEAD_LETTER}]`);
    } catch (dlqErr) {
      console.error(`[@eventflow/dlq] CRITICAL: Failed to publish to DLQ:`, dlqErr.message);
    }
  }

  return { success: false, routedToDlq: true, error: lastError };
}
