import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { createDatabasePool, createRedisClient, withTransaction } from '../shared/index.js';

dotenv.config();

const SALT_ROUNDS = 12;

function getSeedDemoUsers() {
  const adminEmail = process.env.DEMO_ADMIN_EMAIL;
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD;
  const userEmail = process.env.DEMO_USER_EMAIL;
  const userPassword = process.env.DEMO_USER_PASSWORD;

  const list = [];
  if (adminEmail && adminPassword) {
    list.push({
      name: process.env.DEMO_ADMIN_NAME || 'Alex Mercer',
      email: adminEmail.toLowerCase(),
      password: adminPassword,
      role: 'admin'
    });
  }
  if (userEmail && userPassword) {
    list.push({
      name: process.env.DEMO_USER_NAME || 'Maya Lin',
      email: userEmail.toLowerCase(),
      password: userPassword,
      role: 'user'
    });
  }

  return list;
}

async function seedDatabase() {
  console.log('========================================================');
  console.log('         EventFlow Demo Users & Sample Data Seeder      ');
  console.log('========================================================\n');

  const demoUsers = getSeedDemoUsers();
  if (demoUsers.length === 0) {
    console.warn('⚠ No DEMO_* credentials configured in server/.env. Skipping seed.');
    return;
  }

  const pool = createDatabasePool();

  try {
    const seededUsers = await withTransaction(pool, async (client) => {
      const results = [];

      for (const account of demoUsers) {
        const passwordHash = await bcrypt.hash(account.password, SALT_ROUNDS);
        const upsertSql = `
          INSERT INTO users (name, email, password_hash, role)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (email) DO UPDATE
          SET name = EXCLUDED.name,
              password_hash = EXCLUDED.password_hash,
              role = EXCLUDED.role,
              updated_at = NOW()
          RETURNING id, name, email, role;
        `;
        const res = await client.query(upsertSql, [
          account.name,
          account.email,
          passwordHash,
          account.role
        ]);
        results.push(res.rows[0]);
        console.log(`  ✔ Seeded ${res.rows[0].role.toUpperCase()} account: ${res.rows[0].email} (ID: ${res.rows[0].id})`);
      }

      const adminUser = results.find((u) => u.role === 'admin') || results[0];
      const devUser = results.find((u) => u.role === 'user') || adminUser;

      // Seed starter tasks for demo admin only if none exist yet for adminUser
      const existingTasks = await client.query(
        'SELECT COUNT(*) FROM tasks WHERE created_by = $1;',
        [adminUser.id]
      );

      if (parseInt(existingTasks.rows[0].count, 10) === 0) {
        console.log('\n▶ Creating starter demo tasks...');
        const sampleTasks = [
          {
            title: 'Configure Kafka Partition Rebalancing Alerts',
            description: 'Monitor consumer lag across notification-service and activity-service groups.',
            status: 'in_progress',
            priority: 'high',
            dueOffsetDays: 2,
            assigneeId: devUser.id
          },
          {
            title: 'Review Dead Letter Topic Replay Runbook',
            description: 'Verify exponential backoff thresholds and dead-letter-events payload inspection.',
            status: 'pending',
            priority: 'urgent',
            dueOffsetDays: 1,
            assigneeId: adminUser.id
          },
          {
            title: 'Optimize Redis Analytics Hash Projections',
            description: 'Ensure dashboard overview cards reflect atomic task status transitions in <5ms.',
            status: 'completed',
            priority: 'medium',
            dueOffsetDays: -1,
            assigneeId: devUser.id
          }
        ];

        for (const item of sampleTasks) {
          const dueDate = new Date(Date.now() + item.dueOffsetDays * 86400000);
          const taskRes = await client.query(
            `INSERT INTO tasks (title, description, status, priority, due_date, created_by)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, title, status, priority;`,
            [item.title, item.description, item.status, item.priority, dueDate, adminUser.id]
          );
          const task = taskRes.rows[0];

          await client.query(
            `INSERT INTO task_assignments (task_id, user_id, assigned_by)
             VALUES ($1, $2, $3)
             ON CONFLICT (task_id, user_id) DO NOTHING;`,
            [task.id, item.assigneeId, adminUser.id]
          );

          await client.query(
            `INSERT INTO task_activity (task_id, user_id, action, details)
             VALUES ($1, $2, 'CREATED', $3);`,
            [task.id, adminUser.id, JSON.stringify({ title: task.title, status: task.status, priority: task.priority })]
          );

          console.log(`  ✔ Created demo task #${task.id}: "${task.title}" (${task.status})`);
        }
      } else {
        console.log('\n✔ Demo starter tasks already exist. Skipping duplicate task seeding.');
      }

      return results;
    });

    // Sync Redis analytics counters so dashboard reflects seeded data immediately
    try {
      const redis = await createRedisClient();
      const userCountRes = await pool.query('SELECT COUNT(*) AS count FROM users;');
      const taskTotalRes = await pool.query('SELECT COUNT(*) AS count FROM tasks;');
      const statusRes = await pool.query('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status;');
      const priorityRes = await pool.query('SELECT priority, COUNT(*) AS count FROM tasks GROUP BY priority;');

      const statusMap = { pending: '0', in_progress: '0', completed: '0', archived: '0' };
      for (const row of statusRes.rows) statusMap[row.status] = String(row.count);

      const priorityMap = { low: '0', medium: '0', high: '0', urgent: '0' };
      for (const row of priorityRes.rows) priorityMap[row.priority] = String(row.count);

      await redis.hSet('eventflow:analytics:overview', {
        total_users: String(userCountRes.rows[0].count),
        total_tasks: String(taskTotalRes.rows[0].count),
        'status:pending': statusMap.pending,
        'status:in_progress': statusMap.in_progress,
        'status:completed': statusMap.completed,
        'status:archived': statusMap.archived,
        'priority:low': priorityMap.low,
        'priority:medium': priorityMap.medium,
        'priority:high': priorityMap.high,
        'priority:urgent': priorityMap.urgent
      });
      await redis.quit();
      console.log('✔ Redis analytics overview synced with PostgreSQL.');
    } catch (redisErr) {
      console.warn('⚠ Redis sync skipped (non-fatal):', redisErr.message);
    }

    console.log('\n========================================================');
    console.log(`   🎉 SEED COMPLETE (${seededUsers.length} demo accounts ready)`);
    console.log('========================================================\n');
  } catch (error) {
    console.error('\n✖ Seeding failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seedDatabase();

