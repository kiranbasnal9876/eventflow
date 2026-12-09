import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createDatabasePool } from '../shared/index.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations() {
  console.log('========================================================');
  console.log('          EventFlow Database Migration Runner           ');
  console.log('========================================================\n');

  const pool = createDatabasePool();
  const client = await pool.connect();

  try {
    // 1. Ensure migrations tracking table exists
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id SERIAL PRIMARY KEY,
        migration_name VARCHAR(255) UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // 2. Fetch already executed migrations
    const executedRes = await client.query('SELECT migration_name FROM schema_migrations');
    const executedMigrations = new Set(executedRes.rows.map((r) => r.migration_name));

    // 3. Read migration files in directory
    const migrationsDir = path.join(__dirname, 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    const pendingFiles = files.filter((f) => !executedMigrations.has(f));

    if (pendingFiles.length === 0) {
      console.log('✔ Database schema is up to date. No pending migrations.\n');
    } else {
      console.log(`▶ Found ${pendingFiles.length} pending migration(s) to execute:\n`);

      for (const file of pendingFiles) {
        const filePath = path.join(migrationsDir, file);
        const sql = fs.readFileSync(filePath, 'utf-8');

        console.log(`Applying: ${file}...`);
        const startTime = Date.now();

        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query(
            'INSERT INTO schema_migrations (migration_name) VALUES ($1)',
            [file]
          );
          await client.query('COMMIT');
          const elapsed = Date.now() - startTime;
          console.log(`  ✔ Successfully applied ${file} in ${elapsed}ms`);
        } catch (migrationErr) {
          await client.query('ROLLBACK');
          console.error(`  ✖ Failed to apply ${file}. Transaction rolled back.`);
          throw migrationErr;
        }
      }
      console.log('\n✔ All pending migrations successfully applied!');
    }

    // 4. Verify all tables in database
    const tablesRes = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);

    console.log('\n--- Active Database Tables ---');
    tablesRes.rows.forEach((r, idx) => {
      console.log(`  ${idx + 1}. ${r.table_name}`);
    });

    console.log('\n========================================================');
    console.log('   🎉 MIGRATIONS COMPLETED SUCCESSFULLY                 ');
    console.log('========================================================\n');
    
  } catch (error) {
    console.error('\n✖ Migration error:', error.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations();

