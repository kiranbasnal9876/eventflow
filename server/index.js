import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SERVICES = [
  { name: 'API', script: path.join(__dirname, 'services/api-service/src/server.js') },
  { name: 'NOTIF', script: path.join(__dirname, 'services/notification-service/src/server.js') },
  { name: 'ACT', script: path.join(__dirname, 'services/activity-service/src/server.js') },
  { name: 'ANALYT', script: path.join(__dirname, 'services/analytics-service/src/server.js') }
];

console.log('[EventFlow] Starting all 4 backend microservices...');

const children = SERVICES.map((svc) => {
  const child = spawn(process.execPath, [svc.script], {
    cwd: __dirname,
    stdio: 'inherit',
    env: process.env
  });

  child.on('exit', (code, signal) => {
    if (signal !== 'SIGTERM' && signal !== 'SIGINT') {
      console.log(`[EventFlow][${svc.name}] exited (code: ${code}, signal: ${signal})`);
    }
  });

  return child;
});

function shutdownAll(signal) {
  console.log(`\n[EventFlow] Received ${signal}. Stopping all microservices...`);
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', () => shutdownAll('SIGINT'));
process.on('SIGTERM', () => shutdownAll('SIGTERM'));
process.once('SIGUSR2', () => {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  setTimeout(() => process.kill(process.pid, 'SIGUSR2'), 300);
});

