/**
 * Simple logging utility for Aurora Chaser ACAP
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

// In-memory ring buffer for the last 100 log lines (returned by status.cgi → UI log panel).
const LOG_BUFFER_SIZE = 100;
const logBuffer: string[] = [];

export function getRecentLogs(): string[] {
  return logBuffer.slice();
}

function getTimestamp(): string {
  return new Date().toISOString();
}

export function log(level: LogLevel, message: string): void {
  const timestamp = getTimestamp();
  const prefix = `[${timestamp}] [${level.toUpperCase()}]`;
  const line = `${prefix} ${message}`;

  // Keep ring buffer
  logBuffer.push(line);
  if (logBuffer.length > LOG_BUFFER_SIZE) logBuffer.shift();

  switch (level) {
    case 'debug':
      console.log(line);
      break;
    case 'info':
      console.log(line);
      break;
    case 'warn':
      console.warn(line);
      break;
    case 'error':
      console.error(line);
      break;
    case 'fatal':
      console.error(line);
      break;
  }
}
