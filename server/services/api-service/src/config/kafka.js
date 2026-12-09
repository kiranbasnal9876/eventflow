import { createKafkaClient, createKafkaProducer } from '@eventflow/shared';

let producer = null;

export async function getKafkaProducer() {
  if (!producer) {
    const kafka = createKafkaClient('eventflow-api-service');
    producer = await createKafkaProducer(kafka);
    console.log('[@eventflow/api-service] Kafka Producer connected successfully');
  }
  return producer;
}

export async function closeKafkaProducer() {
  if (producer) {
    await producer.disconnect();
    producer = null;
  }
}

