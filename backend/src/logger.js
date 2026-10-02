const config = require("./config");

// Minimal structured logger. Every line is a single JSON object so log
// aggregators (Loki, CloudWatch, Datadog) can index the fields without custom
// parsing. Human-readable output is still possible by piping through `jq`.
//
// Levels follow the conventional syslog severities, and anything below the
// configured threshold is dropped before serialization to keep hot paths cheap.
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

// Debug output is useful locally but noisy in production, so the default level
// depends on the environment.
const defaultLevel = config.isTest
  ? "warn"
  : config.isProduction
    ? "info"
    : "debug";
const activeLevel =
  LEVELS[process.env.LOG_LEVEL] !== undefined
    ? process.env.LOG_LEVEL
    : defaultLevel;

function shouldLog(level) {
  return LEVELS[level] <= LEVELS[activeLevel];
}

// Reduce an Error to a plain object so it survives JSON serialization with its
// message and stack intact.
function serializeError(error) {
  if (!error) return undefined;
  if (!(error instanceof Error)) return { message: String(error) };
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
  };
}

// Emit one structured line. Errors are routed to stderr and everything else to
// stdout, matching how container runtimes split the two streams.
function write(level, message, context = {}) {
  if (!shouldLog(level)) return;

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...context,
  };

  if (entry.error instanceof Error) {
    entry.error = serializeError(entry.error);
  }

  const line = JSON.stringify(entry);
  if (level === "error") {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

module.exports = {
  error: (message, context) => write("error", message, context),
  warn: (message, context) => write("warn", message, context),
  info: (message, context) => write("info", message, context),
  debug: (message, context) => write("debug", message, context),
  level: activeLevel,
};
