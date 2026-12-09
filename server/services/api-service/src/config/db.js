import { createDatabasePool, withTransaction } from '@eventflow/shared';

export const dbPool = createDatabasePool();

export { withTransaction };
export default dbPool;

