/**
 * HTTP server for Aurora Chaser ACAP.
 * Handles settings.cgi, status.cgi and the camera-introspection endpoints.
 */

import { IncomingMessage, ServerResponse } from 'http';
import fs from 'fs';
import path from 'path';
import { URL } from 'url';
import { Settings } from './settings';
import { log } from './logger';
import {
  getPresets,
  getPtzPosition,
  getCamSwitcherPlaylists,
  type CameraConn,
} from './vapix';
import { setManual, triggerScanNow, getManual } from './scanner';
import { fetchOvationGrid } from './ovation';
import { haversineKm } from './geo';
import { getRecentLogs } from './logger';

// Use process.cwd() which is set by the launcher script to APP_DIR
// This is more reliable than __dirname in ACAP environments
const APP_DIR = process.cwd();
const HTML_DIR = path.join(APP_DIR, 'html');

export const APP_VERSION = '1.1.1';

/**
 * Static assets served from html/, with an explicit allow-list rather than a
 * path join against user input — the reverse proxy hands us whatever segment it
 * was given, and "serve any file the last path segment names" is how a settings
 * page turns into an arbitrary-file read.
 */
const STATIC_ASSETS: Record<string, string> = {
  '/index.js': 'application/javascript',
  '/leaflet.js': 'application/javascript',
  '/leaflet.css': 'text/css',
};

// Debug: log the actual paths being used
console.log(`[DEBUG] process.cwd()=${process.cwd()}`);
console.log(`[DEBUG] APP_DIR=${APP_DIR}`);
console.log(`[DEBUG] HTML_DIR=${HTML_DIR}`);
try {
  console.log(`[DEBUG] html/ files:`, require('fs').readdirSync(HTML_DIR).slice(0, 5));
} catch (e) {
  console.log(`[DEBUG] could not read HTML_DIR (${HTML_DIR}): ${e}`);
}

// Current scanner state (updated by scanner loop)
export interface ScannerState {
  lastUpdate: number;
  nextFetch: number; // epoch ms of the next scheduled scan
  bearing: number;
  distance: number;
  /** Apparent elevation of the target emission, degrees. */
  elevation: number;
  /** 'green' | 'red' | '—' */
  band: string;
  /** OVATION probability at the target, %. */
  probability: number;
  /** Final combined score ×100 — kept as `intensity` for UI compatibility. */
  intensity: number;
  preset: number;
  status: string;
  topSpots: Array<{
    lat: number;
    lon: number;
    bearing: number;
    distance: number | null;
    elevation?: number;
    band?: string;
    probability?: number;
    score?: number;
    source: string;
    omni?: boolean;
    note?: string;
  }>;

  // ---- Gate diagnostics: why tonight is or is not working ------------------
  factors: { activity: number; darkness: number; clear: number; moon: number };
  limitingFactor: string;
  summary: string;
  peakProbability: number;

  // ---- Space weather ------------------------------------------------------
  kpNow: number | null;
  kpPeak24h: number | null;
  kpSeries: Array<{ time: string; kp: number; kind: string }>;
  bz: number | null;
  bt: number | null;
  windSpeed: number | null;
  windSource: string | null;
  watchLevel: string | null;

  // ---- Sky ----------------------------------------------------------------
  sunElevation: number;
  moonIllumination: number;
  moonElevation: number;
  nextDark: string | null;
  validAt: string | null;

  fetchCount: number;
  source: string;
  lastError: string | null;
}

let scannerState: ScannerState = {
  lastUpdate: 0,
  nextFetch: 0,
  bearing: 0,
  distance: 0,
  elevation: 0,
  band: '—',
  probability: 0,
  intensity: 0,
  preset: 0,
  status: 'initializing',
  topSpots: [],
  factors: { activity: 0, darkness: 0, clear: 1, moon: 1 },
  limitingFactor: '—',
  summary: '',
  peakProbability: 0,
  kpNow: null,
  kpPeak24h: null,
  kpSeries: [],
  bz: null,
  bt: null,
  windSpeed: null,
  windSource: null,
  watchLevel: null,
  sunElevation: 0,
  moonIllumination: 0,
  moonElevation: 0,
  nextDark: null,
  validAt: null,
  fetchCount: 0,
  source: '—',
  lastError: null,
};

export function updateScannerState(newState: Partial<ScannerState>): void {
  scannerState = { ...scannerState, ...newState };
}

export function getScannerState(): ScannerState {
  return scannerState;
}

export async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  settings: Settings,
  onSettingsChange: (newSettings: Settings) => void
): Promise<void> {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  // The camera's reverse proxy can forward the request with any prefix left on
  // the path (e.g. "/local/aurora_chaser/api/settings.cgi" or just "/settings.cgi").
  // Match on the final path segment so routing works regardless of the prefix.
  const _seg = urlObj.pathname.split('/').filter(Boolean).pop() || '';
  let pathname = _seg ? '/' + _seg : '/';
  const searchParams = urlObj.searchParams;

  // status.cgi is polled by the UI every 5s — logging it at debug level fills
  // the 100-line ring buffer within ~2 scan intervals and pushes out the
  // actual scan/PTZ/CamSwitcher events the log panel exists to show.
  if (pathname !== '/status.cgi') {
    log('debug', `${req.method} ${pathname}`);
  }

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  try {
    // Settings CGI
    if (pathname === '/settings.cgi') {
      if (req.method === 'POST') {
        await handleSettingsPost(req, res, settings, onSettingsChange);
      } else {
        await handleSettingsGet(req, res, settings);
      }
      return;
    }

    // Status CGI
    if (pathname === '/status.cgi') {
      if (req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, message: 'Scan triggered' }));
      } else {
        await handleStatusGet(req, res, settings);
      }
      return;
    }

    // PTZ presets grouped by view area
    if (pathname === '/presets.cgi') {
      const body = await readJsonBody(req);
      const conn = buildConn(body, settings);
      try {
        const viewAreas = await getPresets(conn);
        sendJson(res, 200, { ok: true, viewAreas });
      } catch (err) {
        sendJson(res, 200, { ok: false, error: String(err) });
      }
      return;
    }

    // Current PTZ pan/tilt/zoom
    if (pathname === '/ptzpos.cgi') {
      const body = await readJsonBody(req);
      const conn = buildConn(body, settings);
      const channel = Number(body.ptz_channel ?? settings.ptz_channel ?? 1);
      try {
        const position = await getPtzPosition(conn, channel);
        sendJson(res, 200, { ok: true, position });
      } catch (err) {
        sendJson(res, 200, { ok: false, error: String(err) });
      }
      return;
    }

    // CamSwitcher playlists / cameras
    if (pathname === '/playlists.cgi') {
      const body = await readJsonBody(req);
      const conn = buildConn(body, settings);
      try {
        const result = await getCamSwitcherPlaylists(conn);
        if (result.notInstalled) {
          sendJson(res, 200, { ok: false, notInstalled: true });
        } else {
          sendJson(res, 200, { ok: true, playlists: result.playlists ?? [] });
        }
      } catch (err) {
        sendJson(res, 200, { ok: false, error: String(err) });
      }
      return;
    }

    // Manual mode / locked bearing
    if (pathname === '/manual.cgi') {
      const body = await readJsonBody(req);
      const mode = typeof body.mode === 'boolean' ? body.mode : null;
      const bearing = typeof body.bearing === 'number' ? body.bearing : null;
      setManual(mode, bearing);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Trigger an immediate scan
    if (pathname === '/refresh.cgi') {
      triggerScanNow().catch((err) => log('error', `refresh.cgi scan error: ${err}`));
      sendJson(res, 200, { ok: true });
      return;
    }

    // The OVATION oval itself, for the map overlay.
    //
    // The full grid is 65,160 cells (~900 KB) — far too much to hand a browser
    // on a camera every few minutes. This trims it to cells that are actually
    // worth drawing: above a probability floor, and within a radius generous
    // enough to show the oval sweeping past rather than a disc cut out around
    // the camera. Typically a few hundred to a couple of thousand cells.
    if (pathname === '/ovation.cgi') {
      try {
        const grid = await fetchOvationGrid();
        const lat = Number(searchParams.get('lat') ?? settings.latitude);
        const lon = Number(searchParams.get('lon') ?? settings.longitude);
        const minProb = Math.max(1, Number(searchParams.get('min') ?? 5));
        const rangeKm = Math.max(200, Number(searchParams.get('range') ?? 3000));

        const cells: Array<[number, number, number]> = [];
        for (let i = 0; i < grid.probs.length; i++) {
          const p = grid.probs[i];
          if (p < minProb) continue;
          const cLat = grid.lats[i];
          // Cheap latitude reject before the haversine — same trick as the
          // aiming path, and it matters here because this runs over 65k cells.
          if (Math.abs(cLat - lat) > rangeKm / 111 + 1) continue;
          const cLon = grid.lons[i];
          if (haversineKm(lat, lon, cLat, cLon) > rangeKm) continue;
          cells.push([cLat, cLon, p]);
        }

        sendJson(res, 200, {
          ok: true,
          validAt: grid.forecastTime.toISOString(),
          observedAt: grid.observationTime.toISOString(),
          fetchedAt: new Date(grid.fetchedAt).toISOString(),
          count: cells.length,
          cells,
        });
      } catch (err) {
        sendJson(res, 200, { ok: false, error: String(err) });
      }
      return;
    }

    // Serve the settings UI and its assets.
    //
    // Leaflet is vendored into html/ rather than pulled from a CDN: cameras are
    // routinely installed on networks with no route to the public internet, and
    // an aurora map that silently degrades to a compass because unpkg.com is
    // unreachable is exactly the wrong failure on the one night it matters.
    if (pathname === '/' || pathname === '/index.html') {
      return serveFile(res, path.join(HTML_DIR, 'index.html'), 'text/html');
    }

    if (STATIC_ASSETS[pathname]) {
      return serveFile(res, path.join(HTML_DIR, pathname.slice(1)), STATIC_ASSETS[pathname]);
    }

    // 404
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  } catch (err) {
    log('error', `Request handler error: ${err}`);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(err) }));
  }
}

async function handleSettingsGet(
  req: IncomingMessage,
  res: ServerResponse,
  settings: Settings
): Promise<void> {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(settings, null, 2));
}

async function handleSettingsPost(
  req: IncomingMessage,
  res: ServerResponse,
  settings: Settings,
  onSettingsChange: (newSettings: Settings) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    let body = '';

    req.on('data', (chunk) => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const newSettings = JSON.parse(body);

        // Merge with existing settings
        const merged = { ...settings, ...newSettings };

        // Validate required fields — camera_ip can be empty when using cloud
        if (!merged.use_cloud && !merged.camera_ip) {
          throw new Error('camera_ip required when not using cloud');
        }

        onSettingsChange(merged);

        // Run a scan immediately after every Save so the map/overlay reflect the
        // new settings without waiting for the next interval. Non-blocking and
        // defensive — a scan failure must never fail the Save response.
        triggerScanNow().catch((err) => log('error', `post-save scan error: ${err}`));

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, settings: merged }));
        resolve();
      } catch (err) {
        log('error', `Settings POST error: ${err}`);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
        reject(err);
      }
    });

    req.on('error', reject);
  });
}

async function handleStatusGet(
  req: IncomingMessage,
  res: ServerResponse,
  settings: Settings
): Promise<void> {
  const state = getScannerState();
  const { manualMode, manualBearing } = getManual();

  const lastFetch = state.lastUpdate
    ? new Date(state.lastUpdate).toLocaleTimeString()
    : '—';

  const nextFetch = state.nextFetch
    ? new Date(state.nextFetch).toLocaleTimeString()
    : '—';

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      // Pill + version badge
      enabled: settings.enabled,
      version: APP_VERSION,
      // Status block (UI reads s.currentStatus.*)
      currentStatus: {
        status: state.status,
        preset: state.preset,
        bearing: state.bearing,
        distance: state.distance,
        elevation: state.elevation,
        band: state.band,
        probability: state.probability,
        intensity: state.intensity,
      },
      // Manual override
      manualMode,
      manualBearing,
      // Aurora dots on the map
      topSpots: state.topSpots,
      // Gate diagnostics — the "why" panel
      factors: state.factors,
      limitingFactor: state.limitingFactor,
      summary: state.summary,
      peakProbability: state.peakProbability,
      // Space weather
      space: {
        kpNow: state.kpNow,
        kpPeak24h: state.kpPeak24h,
        kpSeries: state.kpSeries,
        bz: state.bz,
        bt: state.bt,
        windSpeed: state.windSpeed,
        windSource: state.windSource,
        watchLevel: state.watchLevel,
      },
      // Sky
      sky: {
        sunElevation: state.sunElevation,
        moonIllumination: state.moonIllumination,
        moonElevation: state.moonElevation,
        nextDark: state.nextDark,
      },
      validAt: state.validAt,
      // Stats row
      lastFetch,
      nextFetch,
      fetchCount: state.fetchCount,
      source: state.source,
      // Log panel
      log: getRecentLogs(),
      lastError: state.lastError,
    })
  );
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      if (!body.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Build a camera connection from the posted conn settings (connSettings() in
 * the UI) falling back to stored Settings for fields the UI doesn't send
 * (port, protocol).
 */
function buildConn(body: Record<string, unknown>, settings: Settings): CameraConn {
  const protocol = (body.camera_protocol as string) ?? settings.camera_protocol ?? 'http';
  const tls = protocol === 'https';
  const port =
    Number(body.camera_port ?? settings.camera_port) || (tls ? 443 : 80);
  return {
    use_cloud: (body.use_cloud as boolean) ?? settings.use_cloud,
    cloud_url: (body.cloud_url as string) ?? settings.cloud_url,
    device_access_token:
      (body.device_access_token as string) ?? settings.device_access_token,
    ip: (body.camera_ip as string) || settings.camera_ip,
    port,
    tls,
    user: (body.camera_user as string) || settings.camera_user,
    pass: (body.camera_pass as string) || settings.camera_pass,
  };
}

function serveFile(res: ServerResponse, filePath: string, contentType: string): void {
  try {
    log('debug', `Attempting to serve: ${filePath}`);
    const content = fs.readFileSync(filePath, 'utf8');
    log('debug', `Successfully served: ${filePath}`);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch (err) {
    log('error', `Failed to serve ${filePath}: ${err}`);
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}
