import { createRedisClient } from '@eventflow/shared';

let redisClient = null;

export async function getRedisClient() {
  if (!redisClient) {
    redisClient = await createRedisClient();
  }
  return redisClient;
}

export default getRedisClient;

