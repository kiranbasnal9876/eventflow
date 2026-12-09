import dotenv from 'dotenv';
import { createDatabasePool, createRedisClient, withTransaction } from '../shared/index.js';

dotenv.config();

async function verifyInfrastructure() {
  console.log('========================================================');
  console.log('   EventFlow Infrastructure Verification (PostgreSQL & Redis)');
  console.log('========================================================\n');

  let allPassed = true;

  // 1. Verify PostgreSQL Connection
  console.log('▶ Testing PostgreSQL Connection...');
  const pool = createDatabasePool();
  try {
    const startTime = Date.now();
    const res = await pool.query('SELECT current_database(), current_user, version()');
    const latency = Date.now() - startTime;
    const row = res.rows[0];

    console.log(`  ✔ Connected to PostgreSQL in ${latency}ms`);
    console.log(`  ✔ Current Database : ${row.current_database}`);
    console.log(`  ✔ Current User     : ${row.current_user}`);
    console.log(`  ✔ Engine Version   : ${row.version.split(' ')[0]} ${row.version.split(' ')[1]}`);

    // Test Transaction helper
    console.log('▶ Testing PostgreSQL Transaction Rollback / Commit helper...');
    await withTransaction(pool, async (client) => {
      const txRes = await client.query('SELECT 42 as answer');
      if (txRes.rows[0].answer !== 42) throw new Error('Transaction test failed');
    });
    console.log('  ✔ Transaction execution validated successfully.');
  } catch (err) {
    allPassed = false;
    console.error('  ✖ PostgreSQL Connection Failed:', err.message);
  } finally {
    await pool.end();
  }

  console.log('');

  // 2. Verify Redis Connection
  console.log('▶ Testing Redis Connection...');
  try {
    const startTime = Date.now();
    const redis = await createRedisClient();
    const latency = Date.now() - startTime;
    console.log(`  ✔ Connected to Redis in ${latency}ms`);

    // Test set / get / expire
    const testKey = 'eventflow:healthcheck';
    const testValue = `ok-${Date.now()}`;
    await redis.set(testKey, testValue, { EX: 10 });
    const retrieved = await redis.get(testKey);

    if (retrieved === testValue) {
      console.log('  ✔ Redis Read/Write/TTL operation succeeded.');
    } else {
      throw new Error(`Retrieved value mismatch: expected ${testValue}, got ${retrieved}`);
    }

    await redis.del(testKey);
    await redis.quit();
    console.log('  ✔ Redis graceful disconnect completed.');
  } catch (err) {
    allPassed = false;
    console.error('  ✖ Redis Connection Failed:', err.message);
  }

  console.log('\n========================================================');
  if (allPassed) {
    console.log('   🎉 RESULT: ALL INFRASTRUCTURE CHECKS PASSED');
  } else {
    console.log('   ❌ RESULT: INFRASTRUCTURE CHECKS FAILED');
    process.exit(1);
  }
  console.log('========================================================\n');
}

verifyInfrastructure().catch((err) => {
  console.error('Unexpected runner error:', err);
  process.exit(1);
});

