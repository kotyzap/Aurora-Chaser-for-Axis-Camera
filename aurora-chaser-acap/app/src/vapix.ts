/**
 * VAPIX API Client with Digest Authentication
 * Handles PTZ preset calls, view switching, and overlay updates
 */

import { log } from './logger';
import crypto from 'crypto';

export interface DigestAuthContext {
  ip: string;
  port: number;
  user: string;
  pass: string;
  tls: boolean;
}

/**
 * Call a VAPIX API endpoint with Digest authentication
 */
export async function vapixRequest(
  ctx: DigestAuthContext,
  path: string,
  method: string = 'GET'
): Promise<string> {
  const proto = ctx.tls ? 'https' : 'http';
  const url = `${proto}://${ctx.ip}:${ctx.port}${path}`;

  try {
    // First request without auth — get the 401 challenge
    let resp = await fetch(url, { method });

    if (resp.status === 401) {
      const wwwAuth = resp.headers.get('www-authenticate') || '';
      log('debug', `VAPIX challenge: ${wwwAuth}`);

      // ── Attempt 1: Digest ────────────────────────────────────────────────
      const digestAuth = parseDigestChallenge(wwwAuth, ctx.user, ctx.pass, method, path);
      resp = await fetch(url, {
        method,
        headers: { Authorization: `Digest ${digestAuth}` },
      });

      // ── Attempt 2: Basic (fallback for cameras that allow it on LAN/loopback)
      if (resp.status === 401) {
        log('debug', `Digest auth failed (challenge: ${wwwAuth}), falling back to Basic`);
        const b64 = Buffer.from(`${ctx.user}:${ctx.pass}`).toString('base64');
        resp = await fetch(url, {
          method,
          headers: { Authorization: `Basic ${b64}` },
        });
      }

      if (resp.status === 401) {
        throw new Error(`VAPIX HTTP 401 (challenge: ${wwwAuth})`);
      }
    }

    if (!resp.ok) {
      throw new Error(`VAPIX HTTP ${resp.status}`);
    }

    return await resp.text();
  } catch (err) {
    log('error', `VAPIX request failed: ${err}`);
    throw err;
  }
}

/**
 * A camera connection as posted by the settings UI (connSettings()) merged with
 * stored Settings. Supports a direct LAN connection (Digest auth) or the
 * device-connect.net cloud relay (Bearer token).
 */
export interface CameraConn {
  use_cloud: boolean;
  cloud_url: string;
  device_access_token: string;
  ip: string;
  port: number;
  tls: boolean;
  user: string;
  pass: string;
}

export interface PtzPreset {
  no: number;
  name: string;
}
export interface ViewArea {
  camera: number;
  presets: PtzPreset[];
}

/**
 * Low-level GET/POST against the camera, transparently choosing the direct
 * (Digest) path or the cloud relay. `path` must start with '/'.
 */
export async function cameraRequest(
  conn: CameraConn,
  path: string,
  method: string = 'GET'
): Promise<string> {
  if (conn.use_cloud) {
    // Cloud relay: cloud_url is the device base on device-connect.net; the
    // access token authorizes the call. (Best-effort — direct LAN is the
    // primary path.)
    const base = (conn.cloud_url || '').replace(/\/+$/, '');
    if (!base) throw new Error('cloud_url not set');
    const headers: Record<string, string> = {};
    if (conn.device_access_token) {
      headers['Authorization'] = `Bearer ${conn.device_access_token}`;
    }
    const resp = await fetch(`${base}${path}`, { method, headers });
    if (!resp.ok) throw new Error(`Cloud HTTP ${resp.status}`);
    return await resp.text();
  }
  return vapixRequest(
    { ip: conn.ip, port: conn.port, user: conn.user, pass: conn.pass, tls: conn.tls },
    path,
    method
  );
}

/**
 * List PTZ presets grouped by view area (camera channel).
 * Parses the legacy `query=presetposall` text format, with a fallback for
 * single-camera firmwares that return a flat list.
 */
export async function getPresets(conn: CameraConn): Promise<ViewArea[]> {
  const text = await cameraRequest(conn, '/axis-cgi/com/ptz.cgi?query=presetposall');
  const areas: ViewArea[] = [];
  let cur: ViewArea | null = null;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cam = line.match(/camera\s+(\d+)/i);
    if (/^Preset Positions/i.test(line) && cam) {
      cur = { camera: Number(cam[1]), presets: [] };
      areas.push(cur);
      continue;
    }
    const m = line.match(/^presetposno(\d+)=(.*)$/i);
    if (m) {
      if (!cur) {
        cur = { camera: 1, presets: [] };
        areas.push(cur);
      }
      cur.presets.push({ no: Number(m[1]), name: m[2] });
    }
  }

  const total = areas.reduce((n, a) => n + a.presets.length, 0);
  if (total === 0) {
    // Nothing parsed — surface the raw camera response right in the app's own
    // log panel. Common causes: no PTZ presets saved on the camera yet (VAPIX
    // then legitimately returns an empty/near-empty body — create at least one
    // preset via the camera's own PTZ admin page first), wrong ptz_channel, or
    // a response format this parser doesn't recognize.
    log('debug', `getPresets: 0 presets parsed. Raw response (first 300 chars): ${JSON.stringify(text.slice(0, 300))}`);
  } else {
    log('debug', `getPresets: ${areas.length} view area(s), ${total} preset(s)`);
  }
  return areas;
}

/**
 * Read the camera's current pan/tilt/zoom for a channel.
 */
export async function getPtzPosition(
  conn: CameraConn,
  channel: number
): Promise<{ pan?: number; tilt?: number; zoom?: number }> {
  const text = await cameraRequest(
    conn,
    `/axis-cgi/com/ptz.cgi?camera=${channel}&query=position`
  );
  const pos: { pan?: number; tilt?: number; zoom?: number } = {};
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.trim().match(/^(pan|tilt|zoom)=(-?[\d.]+)/i);
    if (m) (pos as Record<string, number>)[m[1].toLowerCase()] = Number(m[2]);
  }
  return pos;
}

export interface CamSwitcherEntry {
  id: string;
  niceName: string;
  type: 'camera' | 'playlist';
}

/**
 * List CamSwitcher playlists/cameras via the 2.X API.
 * Returns `notInstalled: true` when the CamSwitcher ACAP isn't present/running
 * on the camera (404 / connection refused via the local proxy).
 *
 * CamSwitcher 2.X endpoint:
 *   GET /local/camswitcher/react/local/camswitcher/api/playlists.cgi?action=get
 * Response: { status, message, data: { [uuid]: { niceName, ... } } }
 * UUID prefix determines type: 'c' → camera, 'p' → playlist.
 */
export async function getCamSwitcherPlaylists(
  conn: CameraConn
): Promise<{ playlists?: CamSwitcherEntry[]; notInstalled?: boolean }> {
  let text: string;
  try {
    text = await cameraRequest(
      conn,
      '/local/camswitcher/react/local/camswitcher/api/playlists.cgi?action=get'
    );
  } catch (err) {
    const msg = String(err);
    if (/HTTP 404|ECONNREFUSED|HTTP 502|HTTP 503/i.test(msg)) {
      return { notInstalled: true };
    }
    throw err;
  }

  let parsed: { status?: number; data?: Record<string, { niceName?: string }> };
  try {
    parsed = JSON.parse(text);
  } catch {
    return { notInstalled: true };
  }

  // CamSwitcher not installed/running returns non-200 status or no data object.
  if (!parsed.data || typeof parsed.data !== 'object') {
    return { notInstalled: true };
  }

  const playlists: CamSwitcherEntry[] = Object.entries(parsed.data).map(([id, v]) => {
    // UUID prefix: 'c' = camera source, 'p' = multi-clip playlist.
    const type: 'camera' | 'playlist' = id.startsWith('p') ? 'playlist' : 'camera';
    return {
      id,
      niceName: v.niceName || id,
      type,
    };
  });
  return { playlists };
}

/**
 * Cloud-aware PTZ/overlay helpers used by the scan loop. Unlike the
 * DigestAuthContext variants below, these accept a CameraConn so they work over
 * both a direct LAN connection (Digest) and the device-connect.net cloud relay.
 */

/** Go to a PTZ preset by number (cloud-aware). */
export async function gotoPresetConn(
  conn: CameraConn,
  channel: number,
  presetNo: number
): Promise<void> {
  await cameraRequest(
    conn,
    `/axis-cgi/com/ptz.cgi?camera=${channel}&gotoserverpresetno=${presetNo}`
  );
  log('info', `Preset: camera=${channel}, preset=${presetNo}`);
}

/**
 * Switch to a CamSwitcher view (cloud-aware). Accepts any of the forms the
 * settings UI can produce:
 *  - a full URL ("http://cam/local/camswitcher/...")   → origin stripped
 *  - a CGI path ("/local/camswitcher/...")             → used as-is
 *  - a bare playlist UUID or name (dropdown pick)      → wrapped in
 *    /local/camswitcher/api/playlist_switch.cgi?playlist_name=<value>
 */
export async function switchViewConn(conn: CameraConn, view: string): Promise<void> {
  let viewUrl = String(view || '').trim();
  if (!viewUrl) throw new Error('camswitcher: empty view value');
  const abs = viewUrl.match(/^https?:\/\/[^/]+(\/.*)$/i);
  if (abs) viewUrl = abs[1];
  if (!viewUrl.startsWith('/')) {
    viewUrl = `/local/camswitcher/api/playlist_switch.cgi?playlist_name=${encodeURIComponent(viewUrl)}`;
  }
  await cameraRequest(conn, viewUrl);
  log('info', `Switched view: ${viewUrl}`);
}

/** Issue an absolute PTZ move (cloud-aware). pan/tilt in degrees, zoom 1..9999. */
export async function ptzAbsoluteMove(
  conn: CameraConn,
  channel: number,
  pan: number,
  tilt: number,
  zoom: number
): Promise<void> {
  const q = `camera=${channel}&pan=${pan.toFixed(1)}&tilt=${tilt.toFixed(1)}&zoom=${Math.round(zoom)}`;
  await cameraRequest(conn, `/axis-cgi/com/ptz.cgi?${q}`);
  log('info', `PTZ move: ${q}`);
}

/**
 * Go to a PTZ preset by number
 */
export async function gotoPreset(
  ctx: DigestAuthContext,
  channel: number,
  presetNo: number
): Promise<void> {
  const path = `/axis-cgi/com/ptz.cgi?camera=${channel}&gotoserverpresetno=${presetNo}`;
  await vapixRequest(ctx, path, 'GET');
  log('info', `Preset: camera=${channel}, preset=${presetNo}`);
}

/**
 * Switch to a CamSwitcher view
 */
export async function switchCamSwitcherView(
  ctx: DigestAuthContext,
  viewUrl: string
): Promise<void> {
  // viewUrl is typically a /axis-cgi/com/ptzcontrol.cgi?... call
  await vapixRequest(ctx, viewUrl, 'GET');
  log('info', `Switched view: ${viewUrl}`);
}

/**
 * Update CamOverlay Custom Graphics fields (cloud-aware).
 * CamOverlay's documented API is a plain GET:
 *   /local/camoverlay/api/customGraphics.cgi?service_id=N&<field>=<value>&...
 * Routed through cameraRequest so it works over direct LAN (Digest) and the
 * device-connect.net relay alike.
 */
export async function updateCustomGraphicsConn(
  conn: CameraConn,
  serviceId: number,
  fields: Record<string, string>
): Promise<void> {
  const params = new URLSearchParams({ service_id: String(serviceId) });
  for (const [name, value] of Object.entries(fields)) params.set(name, value);
  await cameraRequest(conn, `/local/camoverlay/api/customGraphics.cgi?${params.toString()}`);
  log('debug', `Updated custom graphics: ${Object.keys(fields).length} fields`);
}

/**
 * Parse a single Digest challenge from a WWW-Authenticate value.
 * Cameras can send multiple schemes in one header (concatenated by undici) or
 * multiple separate headers.  We extract only the FIRST Digest challenge so
 * that the regex never sees a second realm/nonce/algorithm and overwrites the
 * first with a mismatched value.
 */
function extractFirstDigest(authHeader: string): string {
  // Find the first occurrence of "Digest " and cut off at the next scheme keyword
  const start = authHeader.search(/\bDigest\s/i);
  if (start === -1) return authHeader;
  const rest = authHeader.slice(start + 7); // skip "Digest "
  // A subsequent scheme starts with a word followed by a space (Basic , Digest )
  const nextScheme = rest.search(/(?:^|,\s*)(?:Basic|Digest|Bearer|NTLM|Negotiate)\s/i);
  return nextScheme === -1 ? rest : rest.slice(0, nextScheme);
}

/**
 * Parse Digest challenge and build authorization header.
 * Supports MD5, SHA-256, MD5-sess and SHA-256-sess (AXIS OS 11/12 default).
 */
function parseDigestChallenge(
  authHeader: string,
  user: string,
  pass: string,
  method: string,
  uri: string
): string {
  // Isolate the first Digest challenge to avoid corrupted parses when multiple
  // WWW-Authenticate schemes appear in the same header string.
  const challenge = extractFirstDigest(authHeader);

  const params: Record<string, string> = {};

  // Match key="value" (quoted)
  const quoted = /(\w+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = quoted.exec(challenge))) params[m[1]] = m[2];

  // Match key=value (unquoted) — only if not already captured
  const unquoted = /(\w+)=([^\s,;"]+)/g;
  while ((m = unquoted.exec(challenge))) {
    if (!(m[1] in params)) params[m[1]] = m[2];
  }

  const realm     = params.realm     || '';
  const nonce     = params.nonce     || '';
  const opaque    = params.opaque    || '';
  const algorithm = params.algorithm || 'MD5';
  const qopVal    = params.qop       || '';

  const nc     = '00000001';
  const cnonce = crypto.randomBytes(8).toString('hex');

  const algo    = algorithm.toUpperCase();
  const hashFn  = algo.includes('SHA-256') ? 'sha256' : 'md5';
  const isSess  = algo.includes('-SESS') || algo.includes('SESS');

  const hash = (s: string) => crypto.createHash(hashFn).update(s).digest('hex');

  // HA1: for -sess variants, hash twice with nonce + cnonce
  let ha1 = hash(`${user}:${realm}:${pass}`);
  if (isSess) ha1 = hash(`${ha1}:${nonce}:${cnonce}`);

  const ha2 = hash(`${method}:${uri}`);

  // Prefer qop=auth if the server offers it (value may be "auth,auth-int")
  const useQop = qopVal.split(',').map((s) => s.trim()).includes('auth') ? 'auth' : '';

  let response: string;
  if (useQop === 'auth') {
    response = hash(`${ha1}:${nonce}:${nc}:${cnonce}:auth:${ha2}`);
  } else {
    response = hash(`${ha1}:${nonce}:${ha2}`);
  }

  let header = `username="${user}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${response}", algorithm=${algorithm}`;
  if (opaque)          header += `, opaque="${opaque}"`;
  if (useQop === 'auth') header += `, qop=auth, nc=${nc}, cnonce="${cnonce}"`;

  return header;
}
