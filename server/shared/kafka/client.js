import { Kafka, logLevel, Partitioners } from 'kafkajs';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Creates and configures a KafkaJS instance
 *
 * @param {string} [clientId] - Specific service client ID
 * @param {Object} [overrideConfig] - Optional override settings
 * @returns {Kafka}
 */
export function createKafkaClient(clientId = 'eventflow-app', overrideConfig = {}) {
  const brokers = (process.env.KAFKA_BROKER || '127.0.0.1:9092').split(',');

  return new Kafka({
    clientId,
    brokers,
    logLevel: process.env.NODE_ENV === 'production' ? logLevel.ERROR : logLevel.WARN,
    retry: {
      initialRetryTime: 300,
      retries: 8,
      maxRetryTime: 10000,
      factor: 2
    },
    ...overrideConfig
  });
}

/**
 * Creates and connects a Kafka Producer with Idempotency enabled
 *
 * @param {Kafka} kafka
 * @param {Object} [producerConfig]
 * @returns {Promise<import('kafkajs').Producer>}
 */
export async function createKafkaProducer(kafka, producerConfig = {}) {
  const producer = kafka.producer({
    createPartitioner: Partitioners.LegacyPartitioner,
    idempotent: true,
    maxInFlightRequests: 1,
    ...producerConfig
  });

  await producer.connect();
  return producer;
}

/**
 * Creates and connects a Kafka Consumer for a specific Consumer Group
 *
 * @param {Kafka} kafka
 * @param {string} groupId - Consumer group name
 * @param {Object} [consumerConfig]
 * @returns {Promise<import('kafkajs').Consumer>}
 */
export async function createKafkaConsumer(kafka, groupId, consumerConfig = {}) {
  if (!groupId) {
    throw new Error('groupId is required to create a Kafka Consumer');
  }

  const consumer = kafka.consumer({
    groupId,
    sessionTimeout: 30000,
    heartbeatInterval: 3000,
    ...consumerConfig
  });

  await consumer.connect();
  return consumer;

}

/**
 * Creates and connects a Kafka Admin client
 *
 * @param {Kafka} kafka
 * @returns {Promise<import('kafkajs').Admin>}
 */
export async function createKafkaAdmin(kafka) {

  const admin = kafka.admin();
  await admin.connect();
  return admin;

}
