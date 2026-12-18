import 'dotenv/config';
import express from 'express';
import type http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { assertProductionAuthConfig } from './src/server/auth';
import { createGuardianAngelApp } from './src/server/app';
import { GuardianAngelDatabase } from './src/server/db';
import { createInitialSourceRegistry } from './src/server/multiSourceCollector';
import { DeliveryNotifier } from './src/server/notifier';
import { IntelligenceScheduler } from './src/server/scheduler';
import { isAutoLlmSynthesisEnabled } from './src/server/bedrockProvider';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fail closed in production if ADMIN_SWEEP_TOKEN is unset or still a placeholder
assertProductionAuthConfig();

const PORT = Number(process.env.PORT) || 3000;

// Layer 3 · Durable SQLite WAL Persistence ("The Central Bible" + Isolated User Profiles)
const db = new GuardianAngelDatabase();
db.seedIfEmpty(createInitialSourceRegistry());

// Layer 4 & Layer 2 · Durable Delivery Notifier & Extracted Mutex Scheduler
const notifier = new DeliveryNotifier(db);
const scheduler = new IntelligenceScheduler(db, notifier);

const app = createGuardianAngelApp({ db, notifier, scheduler });

let httpServer: http.Server | null = null;
let shuttingDown = false;

async function gracefulShutdown(signal: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[SHUTDOWN] Received ${signal}; draining HTTP connections and active sweeps...`);

  // Hard ceiling so rolling restarts (AWS/Azure/Docker) never hang indefinitely
  const forceExitTimer = setTimeout(() => {
    console.error('[SHUTDOWN] Graceful drain timed out after 18s; forcing exit.');
    try {
      db.close();
    } catch {
      // Ignore secondary close error
    }
    process.exit(exitCode || 1);
  }, 18_000);
  forceExitTimer.unref();

  try {
    scheduler.stop();

    if (httpServer) {
      await new Promise<void>((resolve) => {
        httpServer!.close(() => resolve());
      });
    }

    const drained = await scheduler.waitForIdle(15_000);
    if (!drained) {
      console.warn('[SHUTDOWN] Active sweep did not finish within 15s; closing SQLite WAL.');
    }

    db.close();
    console.log('[SHUTDOWN] Clean shutdown complete.');
    process.exit(exitCode);
  } catch (err) {
    console.error('[SHUTDOWN_ERROR]', err);
    process.exit(1);
  }
}

process.on('unhandledRejection', (reason) => {
  console.error(
    '[UNHANDLED_REJECTION]',
    reason instanceof Error ? `${reason.message}\n${reason.stack ?? ''}` : String(reason)
  );
});

process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT_EXCEPTION]', err.message, err.stack ?? '');
  void gracefulShutdown('uncaughtException', 1);
});

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM', 0);
});

process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT', 0);
});

// Serve frontend (Vite middleware in dev, static dist in production)
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Containers must listen on 0.0.0.0 (compose publishes it on 127.0.0.1 only). Outside production the
  // dev auth mode is open, so default to loopback unless HOST is set explicitly.
  const HOST = process.env.HOST?.trim() || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  httpServer = app.listen(PORT, HOST, () => {
    console.log(
      `Guardian Angel server listening on http://${HOST}:${PORT} (SQLite WAL: ${db.dbPath})`
    );
    scheduler.start();
    // Non-blocking startup hydration of live cross-asset market context + 28 allowlisted RSS feeds
    setTimeout(() => {
      scheduler
        .executeSweep({ trigger: 'automatic', includeGemini: isAutoLlmSynthesisEnabled() })
        .catch(() => {
          // Non-fatal on startup; provider health and circuit breakers persist cleanly in SQLite
        });
    }, 1000);
  });
}

startServer().catch((err) => {
  console.error('[STARTUP_ERROR]', err);
  process.exit(1);
});
