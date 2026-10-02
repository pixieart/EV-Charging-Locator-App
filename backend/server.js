const { app, sweeper } = require('./src/app');
const config = require('./src/config');
const logger = require('./src/logger');
const { db } = require('./src/db');

// Start the Express server used by the mobile app and test suite.
const server = app.listen(config.port, () => {
  logger.info('EV charging locator API listening', {
    port: config.port,
    environment: config.NODE_ENV,
    // Surfaced so an operator can see at a glance whether demo credentials are
    // active and whether rate limiting is enforced for this instance.
    demoAccountsSeeded: config.seedDemoAccounts,
    rateLimiting: config.rateLimit.enabled
  });
});

// A port already in use is the most common local startup failure and has an
// obvious cause. Reporting it as a stack trace through the uncaught-exception
// handler buries that, so it is handled explicitly here.
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    logger.error('port already in use', {
      port: config.port,
      hint: `Another process is listening on port ${config.port}. Stop it, or start this one with a different PORT.`
    });
  } else {
    logger.error('failed to start the HTTP server', { error });
  }
  process.exit(1);
});

// Graceful shutdown: stop accepting new connections, let in-flight requests
// finish, then close the database. Forcing the process down mid-request risks a
// truncated response and, on a busy SQLite write, a stale WAL.
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info('shutdown signal received, closing server', { signal });

  // Stop the periodic sweeper so no new work begins during shutdown.
  sweeper.stop();

  // Safety net: if connections refuse to drain (a hung keep-alive client), exit
  // anyway rather than hanging the deploy forever.
  const forceExitTimer = setTimeout(() => {
    logger.error('graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, 10000);
  if (typeof forceExitTimer.unref === 'function') forceExitTimer.unref();

  server.close((error) => {
    if (error) {
      logger.error('error while closing the HTTP server', { error });
    }

    try {
      db.close();
      logger.info('database connection closed, shutdown complete');
    } catch (closeError) {
      logger.error('error while closing the database', { error: closeError });
    }

    clearTimeout(forceExitTimer);
    process.exit(error ? 1 : 0);
  });
}

// Both signals are handled: SIGTERM is what orchestrators (Docker, Kubernetes,
// Render) send, SIGINT is Ctrl+C during local development.
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// A last-resort guard for errors that escape the request lifecycle. The process
// state may be inconsistent after an uncaught exception, so log and exit so the
// supervisor can restart it cleanly.
process.on('uncaughtException', (error) => {
  logger.error('uncaught exception, shutting down', { error });
  shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  logger.error('unhandled promise rejection, shutting down', {
    error: reason instanceof Error ? reason : new Error(String(reason))
  });
  shutdown('unhandledRejection');
});
