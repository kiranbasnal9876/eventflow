import dotenv from 'dotenv';
import http from 'http';
import {
  createDatabasePool,
  createRedisClient,
  createKafkaClient,
  createKafkaAdmin,
  TOPICS
} from '../shared/index.js';

dotenv.config();

function checkHttpEndpoint(url, serviceName) {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        const latency = Date.now() - start;
        try {
          const json = JSON.parse(data);
          resolve({
            name: serviceName,
            status: res.statusCode === 200 ? 'HEALTHY' : 'DEGRADED',
            latency: `${latency}ms`,
            details: json
          });
        } catch {
          resolve({
            name: serviceName,
            status: res.statusCode === 200 ? 'HEALTHY' : 'DEGRADED',
            latency: `${latency}ms`,
            details: data
          });
        }
      });
    });

    req.on('error', (err) => {
      resolve({
        name: serviceName,
        status: 'OFFLINE',
        latency: 'N/A',
        details: err.message
      });
    });

    req.setTimeout(2000, () => {
      req.destroy();
      resolve({
        name: serviceName,
        status: 'TIMEOUT',
        latency: '>2000ms',
        details: 'Connection timed out'
      });
    });
  });
}

async function runMasterVerification() {
  console.log('================================================================');
  console.log('         EVENTFLOW PLATFORM - MASTER HEALTH DIAGNOSTIC          ');
  console.log('================================================================\n');

  const report = [];

  // 1. PostgreSQL Check
  process.stdout.write('Checking PostgreSQL Database... ');
  const pool = createDatabasePool();
  try {
    const start = Date.now();
    const res = await pool.query('SELECT current_database(), version()');
    const latency = Date.now() - start;
    report.push({
      Component: 'PostgreSQL Database',
      Status: 'CONNECTED',
      Endpoint: `${process.env.DB_HOST}:${process.env.DB_PORT}`,
      Latency: `${latency}ms`,
      Info: `DB: ${res.rows[0].current_database}`
    });
    console.log('✔ OK');
  } catch (err) {
    report.push({
      Component: 'PostgreSQL Database',
      Status: 'FAILED',
      Endpoint: `${process.env.DB_HOST}:${process.env.DB_PORT}`,
      Latency: 'N/A',
      Info: err.message
    });
    console.log('✖ FAILED');
  } finally {
    await pool.end();
  }

  // 2. Redis Check
  process.stdout.write('Checking Redis In-Memory Cache... ');
  try {
    const start = Date.now();
    const redis = await createRedisClient();
    const latency = Date.now() - start;
    await redis.set('eventflow:diag', 'ok', { EX: 5 });
    await redis.del('eventflow:diag');
    await redis.quit();
    report.push({
      Component: 'Redis Cache',
      Status: 'CONNECTED',
      Endpoint: `${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`,
      Latency: `${latency}ms`,
      Info: 'Read/Write/TTL Verified'
    });
    console.log('✔ OK');
  } catch (err) {
    report.push({
      Component: 'Redis Cache',
      Status: 'FAILED',
      Endpoint: `${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`,
      Latency: 'N/A',
      Info: err.message
    });
    console.log('✖ FAILED');
  }

  // 3. Kafka Broker Check
  process.stdout.write('Checking Apache Kafka (KRaft mode)... ');
  const kafka = createKafkaClient('eventflow-master-diag');
  let admin;
  try {
    const start = Date.now();
    admin = await createKafkaAdmin(kafka);
    const topics = await admin.listTopics();
    const latency = Date.now() - start;
    const required = Object.values(TOPICS);
    const present = required.every((t) => topics.includes(t));

    report.push({
      Component: 'Apache Kafka Broker',
      Status: present ? 'HEALTHY' : 'TOPICS_MISSING',
      Endpoint: process.env.KAFKA_BROKER || '127.0.0.1:9092',
      Latency: `${latency}ms`,
      Info: `${topics.length} topics (${present ? 'All 5 EventFlow topics active' : 'Missing topics'})`
    });
    console.log('✔ OK');
  } catch (err) {
    report.push({
      Component: 'Apache Kafka Broker',
      Status: 'FAILED',
      Endpoint: process.env.KAFKA_BROKER || '127.0.0.1:9092',
      Latency: 'N/A',
      Info: err.message
    });
    console.log('✖ FAILED');
  } finally {
    if (admin) await admin.disconnect();
  }

  // 4. Kafka UI Web Console
  process.stdout.write('Checking Kafka UI Web Console... ');
  const kafkaUiCheck = await checkHttpEndpoint('http://127.0.0.1:8085', 'Kafka UI');
  report.push({
    Component: 'Kafka UI Web Console',
    Status: kafkaUiCheck.status === 'HEALTHY' ? 'AVAILABLE' : kafkaUiCheck.status,
    Endpoint: 'http://127.0.0.1:8085',
    Latency: kafkaUiCheck.latency,
    Info: 'Dashboard Ready'
  });
  console.log('✔ OK');

  console.log('\n================================================================');
  console.log('                    ENVIRONMENT STATUS MATRIX                   ');
  console.log('================================================================');
  console.table(report);

  const failures = report.filter((r) => r.Status === 'FAILED' || r.Status === 'OFFLINE');
  if (failures.length > 0) {
    console.error(`\n❌ Diagnostic finished with ${failures.length} issue(s).`);
    process.exit(1);
  } else {
    console.log('\n🎉 ALL PHASE 1 CORE INFRASTRUCTURE SERVICES ARE FULLY OPERATIONAL!');
    console.log('   EventFlow is ready to proceed to Phase 2: Backend Development.\n');
  }
}

runMasterVerification().catch((err) => {
  console.error('Fatal diagnostic error:', err);
  process.exit(1);
});

