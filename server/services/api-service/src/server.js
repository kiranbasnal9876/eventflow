import '@eventflow/shared';
import app from './app.js';
import { dbPool } from './config/db.js';
import { closeKafkaProducer } from './config/kafka.js';

const PORT = process.env.API_PORT || process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`[API Service] running on port ${PORT} (PID: ${process.pid})`);
});

// Graceful Shutdown
async function gracefulShutdown(signal) {
  console.log(`\n[API Service] Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    console.log('[API Service] HTTP server closed.');
    try {
      await closeKafkaProducer();
      await dbPool.end();
      console.log('[API Service] Database and Kafka connections closed.');
      process.exit(0);
    } catch (err) {
      console.error('[API Service] Error during graceful shutdown:', err);
      process.exit(1);
    }
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
