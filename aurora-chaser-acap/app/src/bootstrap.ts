#!/usr/bin/env node
/**
 * Aurora Chaser ACAP — bootstrap entry point
 * Runs as the main application on AXIS OS 11/12
 */

import fs from 'fs';
import path from 'path';
import { createServer } from 'http';
import { handleRequest, APP_VERSION } from './server';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, type Settings } from './settings';
import { log } from './logger';
import { startScanLoop, stopScanLoop, setCurrentSettings } from './scanner';

const HTTP_PORT = Number(process.env.HTTP_PORT ?? 32812);
const PERSISTENT_DATA_PATH = process.env.PERSISTENT_DATA_PATH ?? path.join(__dirname, '../localdata');


// Keep the app alive on unexpected errors so a single bad scan/fetch doesn't
// crash the process and trigger respawn (which the proxy sees as 502).
process.on('uncaughtException', (e) => {
  try { log('error', `uncaughtException: ${(e && e.stack) || e}`); } catch {}
});
process.on('unhandledRejection', (e) => {
  try { log('error', `unhandledRejection: ${e}`); } catch {}
});
let settings: Settings;
let server: ReturnType<typeof createServer>;
let scanInterval: NodeJS.Timeout | null = null;

async function main(): Promise<void> {
  log('info', `=== Aurora Chaser ACAP v${APP_VERSION} ===`);
  log('info', `HTTP_PORT=${HTTP_PORT}`);
  log('info', `PERSISTENT_DATA_PATH=${PERSISTENT_DATA_PATH}`);

  // Ensure persistence directory exists
  try {
    fs.mkdirSync(PERSISTENT_DATA_PATH, { recursive: true });
  } catch (err) {
    log('error', `Failed to create ${PERSISTENT_DATA_PATH}: ${err}`);
    process.exit(1);
  }

  // Load settings
  settings = loadSettings(PERSISTENT_DATA_PATH);
  log('info', `Settings loaded: ${settings.enabled ? 'enabled' : 'disabled'}`);

  // Create HTTP server
  server = createServer(async (req, res) => {
    try {
      await handleRequest(req, res, settings, (newSettings) => {
        settings = newSettings;
        setCurrentSettings(settings);
        saveSettings(PERSISTENT_DATA_PATH, settings);
      });
    } catch (err) {
      log('error', `Request handler error: ${err}`);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: String(err) }));
    }
  });

  // Start listening — loopback only. The AXIS reverse proxy targets
  // http://localhost:<port> and enforces `access: admin`; binding 0.0.0.0 would
  // let anyone on the LAN reach settings.cgi (camera password, cloud token)
  // directly on the internal port, bypassing that auth gate.
  server.listen(HTTP_PORT, '127.0.0.1', () => {
    log('info', `HTTP server listening on 127.0.0.1:${HTTP_PORT}`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    log('error', `HTTP server error: ${err}`);
    // Exit so AXIS OS respawns and logs a visible failure — especially important
    // for EADDRINUSE (port taken by another ACAP), which otherwise leaves the
    // process running silently with no HTTP server.
    process.exit(1);
  });

  // Start scan loop if enabled
  if (settings.enabled) {
    scanInterval = startScanLoop(settings, HTTP_PORT, (newSettings) => {
      settings = newSettings;
      saveSettings(PERSISTENT_DATA_PATH, settings);
    });
    log('info', 'Scan loop started');
  }

  // Graceful shutdown on SIGINT
  process.on('SIGINT', () => {
    log('info', 'SIGINT received, shutting down gracefully');
    if (scanInterval) {
      clearInterval(scanInterval);
    }
    stopScanLoop();
    server.close(() => {
      log('info', 'Server closed');
      process.exit(0);
    });
  });

  process.on('SIGTERM', () => {
    log('info', 'SIGTERM received, shutting down gracefully');
    if (scanInterval) {
      clearInterval(scanInterval);
    }
    stopScanLoop();
    server.close(() => {
      log('info', 'Server closed');
      process.exit(0);
    });
  });

  log('info', 'Bootstrap complete, running...');
}

main().catch((err) => {
  log('fatal', `Bootstrap failed: ${err}`);
  process.exit(1);
});
