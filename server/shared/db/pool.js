import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

/**
 * Creates and configures a PostgreSQL connection pool with connection lifecycle events
 * @param {Object} [overrideConfig] - Optional override configuration
 * @returns {pg.Pool}
 */
export function createDatabasePool(overrideConfig = {}) {
  const config = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'eventflow_db',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'Admin1234',
    max: parseInt(process.env.DB_POOL_MAX || '20', 10),
    idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT_MS || '30000', 10),
    connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT_MS || '2000', 10),
    ...overrideConfig
  };

  const pool = new Pool(config);

  pool.on('error', (err) => {
    console.error('[@eventflow/shared] Unexpected error on idle PostgreSQL client:', err.message);
  });

  return pool;
}

/**
 * Helper to run a callback inside a PostgreSQL database transaction
 * Automatically performs BEGIN, COMMIT, or ROLLBACK
 *
 * @param {pg.Pool} pool
 * @param {Function} callback - async function(client) => Promise<result>
 * @returns {Promise<any>}
 */
export async function withTransaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

