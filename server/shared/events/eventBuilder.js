import { randomUUID } from 'crypto';

/**
 * Standardized Domain Event Factory
 * Ensures all events conform to the EventFlow event contract
 *
 * @param {Object} options
 * @param {string} options.eventType - The type of event (e.g. TASK_CREATED)
 * @param {string|number} options.entityId - ID of entity being operated on
 * @param {Object} options.payload - Event data payload
 * @param {number} [options.version=1] - Schema version
 * @returns {Object} Standardized event object
 */
export function createDomainEvent({ eventType, entityId, payload, version = 1 }) {
  if (!eventType) {
    throw new Error('eventType is required for domain events');
  }
  if (!entityId) {
    throw new Error('entityId is required for domain events');
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('payload object is required for domain events');
  }

  return {
    eventId: randomUUID(),
    eventType,
    entityId: String(entityId),
    timestamp: new Date().toISOString(),
    version,
    payload
  };
}

/**
 * Validates whether an incoming message matches the EventFlow schema
 * @param {Object} event
 * @returns {boolean}
 */
export function isValidDomainEvent(event) {
  return (
    event &&
    typeof event === 'object' &&
    typeof event.eventId === 'string' &&
    typeof event.eventType === 'string' &&
    typeof event.entityId === 'string' &&
    typeof event.timestamp === 'string' &&
    typeof event.version === 'number' &&
    typeof event.payload === 'object'
  );
}

