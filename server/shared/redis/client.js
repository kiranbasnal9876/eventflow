import { createClient } from 'redis';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Creates and connects a Redis client with reconnection strategy
 * @param {Object} [overrideConfig]
 * @returns {Promise<ReturnType<typeof createClient>>}
 */
export async function createRedisClient(overrideConfig = {}) {
  const host = process.env.REDIS_HOST || '127.0.0.1';
  const port = process.env.REDIS_PORT || 6379;
  const password = process.env.REDIS_PASSWORD || undefined;

  const url = password ? `redis://:${password}@${host}:${port}` : `redis://${host}:${port}`;

  const client = createClient({
    url,
    socket: {
      reconnectStrategy: (retries) => {
        if (retries > 10) {
          console.error('[@eventflow/shared] Redis reconnect limit reached. Failing.');
          return new Error('Redis reconnection limit exceeded');
        }
        // Exponential backoff with a cap of 3000ms
        const delay = Math.min(retries * 100, 3000);
        return delay;
      }
    },
    ...overrideConfig
  });

  client.on('error', (err) => {
    console.error('[@eventflow/shared] Redis client error:', err.message);
  });

  client.on('reconnecting', () => {
    console.warn('[@eventflow/shared] Redis client reconnecting...');
  });

  await client.connect();
  return client;
}

