/**
 * NOAA SWPC OVATION aurora nowcast.
 *
 * https://services.swpc.noaa.gov/json/ovation_aurora_latest.json
 *
 * A global 1°×1° grid of "probability of visible aurora", ~65 000 cells, valid
 * roughly 30–70 minutes ahead of the observation time. Shape:
 *
 *   {
 *     "Observation Time": "2026-08-13T22:44:00Z",
 *     "Forecast Time":    "2026-08-13T23:54:00Z",
 *     "Data Format": "[Longitude, Latitude, Aurora]",
 *     "coordinates": [[0,-90,6],[0,-89,0], ...]
 *   }
 *
 * Longitude runs 0…359 (NOT −180…180 — converted on ingest); latitude −90…90;
 * the third element is a percentage 0…100.
 *
 * This replaces Storm Chaser's probe-ring approach entirely: the grid arrives
 * pre-sampled, so there is nothing to fan out and no per-point request budget to
 * respect. One ~900 KB fetch every few minutes covers the whole planet, which is
 * why it is cached aggressively here — SWPC only regenerates it every ~5 min.
 */

import { log } from './logger';
import { bearingTo, haversineKm } from './geo';
import { apparentElevation, horizonRangeKm } from './sky';

export const OVATION_URL = 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json';

export const USER_AGENT = 'AuroraChaser-ACAP/1.0.0 (pavel@kotyza.com)';

/**
 * Emission bands.
 *
 * Aurora is not one layer. The familiar green curtain is 557.7 nm oxygen at
 * 100–120 km; above it sits the 630 nm red emission at 200–400 km. That
 * difference is the whole story for mid-latitude observers: during the May 2024
 * G5 storm people in Bohemia, at 50°N, photographed red aurora whose *base* was
 * over the Baltic. They were seeing the top of a curtain hundreds of kilometres
 * away, because a higher emission clears the horizon from further off.
 *
 *   green @110 km → geometric horizon ≈ 1130 km
 *   red   @230 km → geometric horizon ≈ 1650 km
 *
 * Evaluating only the green layer would discard exactly the cells that produce
 * a visible display in Czechia, Poland or southern Germany, and the app would
 * report "nothing" on the rare nights that actually matter there.
 */
export type AuroraBand = 'green' | 'red';

export const BAND_HEIGHT_KM: Record<AuroraBand, number> = {
  green: 110,
  red: 230,
};

/** One grid cell resolved relative to the camera. */
export interface OvationCell {
  lat: number;
  lon: number;
  /** Probability of visible aurora, 0…100 (%). */
  probability: number;
  /** Great-circle distance from the camera, km. */
  distance: number;
  /** True bearing from the camera, degrees. */
  bearing: number;
  /** Apparent elevation of the visible emission above the horizon, degrees. */
  elevation: number;
  /** Which emission layer clears the horizon at this distance. */
  band: AuroraBand;
  /**
   * Elevation of the green layer, degrees — negative when only the red top is
   * above the horizon. Useful for the UI: green visible means a structured
   * curtain, red-only means a diffuse glow low in the north.
   */
  greenElevation: number;
}

export interface OvationGrid {
  observationTime: Date;
  forecastTime: Date;
  /** [lonIndex][latIndex] would be wasteful — kept as a flat typed array. */
  lons: Int16Array;
  lats: Int16Array;
  probs: Uint8Array;
  fetchedAt: number;
}

let cache: OvationGrid | null = null;
let inFlight: Promise<OvationGrid> | null = null;

/** SWPC regenerates the file every ~5 min; never re-fetch faster than this. */
const MIN_CACHE_MS = 4 * 60 * 1000;
/** Beyond this the cached grid is stale enough to be worse than nothing. */
const MAX_CACHE_MS = 45 * 60 * 1000;

interface OvationRaw {
  'Observation Time'?: string;
  'Forecast Time'?: string;
  coordinates?: number[][];
}

/**
 * Fetch (or return cached) OVATION grid. Concurrent callers share one request.
 */
export async function fetchOvationGrid(force = false): Promise<OvationGrid> {
  const now = Date.now();
  if (!force && cache && now - cache.fetchedAt < MIN_CACHE_MS) return cache;
  if (inFlight) return inFlight;

  inFlight = (async (): Promise<OvationGrid> => {
    const t0 = Date.now();
    const resp = await fetch(OVATION_URL, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) throw new Error(`OVATION HTTP ${resp.status}`);

    const raw = (await resp.json()) as OvationRaw;
    const coords = raw.coordinates;
    if (!Array.isArray(coords) || coords.length === 0) {
      throw new Error('OVATION response had no coordinates');
    }

    const n = coords.length;
    const lons = new Int16Array(n);
    const lats = new Int16Array(n);
    const probs = new Uint8Array(n);

    for (let i = 0; i < n; i++) {
      const c = coords[i];
      if (!c || c.length < 3) continue;
      // Grid longitude is 0…359; fold to −180…180 so it matches camera settings.
      const lon = c[0] > 180 ? c[0] - 360 : c[0];
      lons[i] = lon;
      lats[i] = c[1];
      probs[i] = Math.max(0, Math.min(255, Math.round(c[2])));
    }

    const grid: OvationGrid = {
      observationTime: new Date(raw['Observation Time'] ?? Date.now()),
      forecastTime: new Date(raw['Forecast Time'] ?? Date.now()),
      lons,
      lats,
      probs,
      fetchedAt: Date.now(),
    };
    cache = grid;
    log(
      'debug',
      `OVATION: ${n} cells in ${Date.now() - t0}ms, valid ${grid.forecastTime.toISOString()}`
    );
    return grid;
  })();

  try {
    return await inFlight;
  } catch (err) {
    // Serve a stale grid rather than nothing — a 20-minute-old oval is still a
    // far better aiming hint than falling back to "point north and hope".
    if (cache && Date.now() - cache.fetchedAt < MAX_CACHE_MS) {
      log('warn', `OVATION fetch failed (${err}) — using cached grid`);
      return cache;
    }
    throw err;
  } finally {
    inFlight = null;
  }
}

export interface OvationQuery {
  /** Ignore cells below this probability, %. */
  minProbability: number;
  /** Ignore cells farther than this, km. Clamped to the geometric horizon. */
  maxRangeKm: number;
  /** Ignore curtains lower than this above the horizon, degrees. */
  minElevationDeg: number;
  /** Green-line emission altitude, km. */
  greenHeightKm: number;
  /** Red-line emission altitude, km. Set equal to green to disable red reach. */
  redHeightKm: number;
  /**
   * Allow cells visible only via their red top. Off = classic green-curtain
   * chasing at high latitude; on = mid-latitude storm nights become detectable.
   */
  allowRedOnly: boolean;
  /** Keep at most this many cells, strongest first. */
  limit: number;
}

export const DEFAULT_QUERY: OvationQuery = {
  minProbability: 5,
  maxRangeKm: 1700,
  minElevationDeg: 1,
  greenHeightKm: BAND_HEIGHT_KM.green,
  redHeightKm: BAND_HEIGHT_KM.red,
  allowRedOnly: true,
  limit: 200,
};

/**
 * Resolve the grid into cells visible from the camera, sorted by a blend of
 * probability and how high the curtain sits.
 *
 * The elevation filter is what stops the app aiming at a brilliant oval over
 * Svalbard from a camera in Scotland: at 1 800 km that curtain is below the
 * horizon and physically cannot be photographed, however red the map looks.
 */
export function resolveCells(
  grid: OvationGrid,
  lat: number,
  lon: number,
  query: Partial<OvationQuery> = {}
): OvationCell[] {
  const q = { ...DEFAULT_QUERY, ...query };
  // The reachable horizon is set by the highest emission we are willing to
  // count — red when mid-latitude reach is enabled, green otherwise.
  const topHeight = q.allowRedOnly ? Math.max(q.greenHeightKm, q.redHeightKm) : q.greenHeightKm;
  const horizon = horizonRangeKm(topHeight);
  const maxRange = Math.min(q.maxRangeKm, horizon);

  // Cheap bounding box before the (much costlier) haversine, in the same spirit
  // as the probe-grid budget in Storm Chaser. 1° of latitude ≈ 111 km; longitude
  // shrinks with cos(lat), and near the pole the box degenerates to "all of it".
  const dLat = maxRange / 111 + 1;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const dLon = Math.abs(cosLat) < 0.05 ? 180 : maxRange / (111 * Math.abs(cosLat)) + 1;

  const cells: OvationCell[] = [];
  const n = grid.probs.length;

  for (let i = 0; i < n; i++) {
    const p = grid.probs[i];
    if (p < q.minProbability) continue;

    const cLat = grid.lats[i];
    if (Math.abs(cLat - lat) > dLat) continue;

    const cLon = grid.lons[i];
    if (dLon < 180) {
      let dl = Math.abs(cLon - lon);
      if (dl > 180) dl = 360 - dl;
      if (dl > dLon) continue;
    }

    const distance = haversineKm(lat, lon, cLat, cLon);
    if (distance > maxRange) continue;

    // Evaluate both emission layers and keep whichever clears the horizon.
    // Green wins when both do — a structured curtain is the better target.
    const greenElevation = apparentElevation(distance, q.greenHeightKm);
    let band: AuroraBand = 'green';
    let elevation = greenElevation;
    if (greenElevation < q.minElevationDeg) {
      if (!q.allowRedOnly) continue;
      const redElevation = apparentElevation(distance, q.redHeightKm);
      if (redElevation < q.minElevationDeg) continue;
      band = 'red';
      elevation = redElevation;
    }

    cells.push({
      lat: cLat,
      lon: cLon,
      probability: p,
      distance,
      bearing: bearingTo(lat, lon, cLat, cLon),
      elevation,
      band,
      greenElevation,
    });
  }

  cells.sort((a, b) => cellWeight(b) - cellWeight(a));
  return cells.slice(0, q.limit);
}

/**
 * Ranking weight for a single cell.
 *
 * Probability dominates, but elevation breaks ties in favour of curtains that
 * actually fill the frame. A cell 5° up is a thin green smudge on the horizon; the
 * same probability 25° up is the shot. The curve saturates at 30° because
 * anything higher is overhead and no longer usefully "in a direction".
 *
 * Red-only cells are discounted twice over: the 630 nm top is intrinsically
 * fainter than the green curtain below it, and it is being viewed through a very
 * long, low slant path. They should win only when nothing green is in range —
 * which is exactly the mid-latitude storm case, where they are the whole show.
 */
export function cellWeight(c: OvationCell): number {
  const prob = c.probability / 100;
  const elev = Math.min(1, Math.max(0, c.elevation) / 30);
  const geometry = 0.55 + 0.45 * elev;
  if (c.band === 'green') return prob * geometry;

  // Red top only: fixed band discount plus a gentle falloff past ~800 km, where
  // even a strong red arc becomes a faint wash rather than a photograph.
  const range = Math.max(0, 1 - Math.max(0, c.distance - 800) / 1200);
  return prob * geometry * 0.5 * (0.4 + 0.6 * range);
}

/**
 * Cluster nearby cells into arcs so the camera aims at the centre of a curtain
 * rather than at whichever single 1° cell happened to score highest.
 *
 * OVATION output is noisy at cell level; without this the bearing jitters by
 * 10–20° between scans and the hysteresis in the scanner ends up doing all the
 * work. Cells within `bucketDeg` of each other in bearing are merged, weighted
 * by their individual weights.
 */
export function clusterByBearing(cells: OvationCell[], bucketDeg = 15): OvationCell[] {
  if (cells.length === 0) return [];
  const buckets = new Map<number, OvationCell[]>();
  for (const c of cells) {
    const key = Math.round(c.bearing / bucketDeg);
    const list = buckets.get(key);
    if (list) list.push(c);
    else buckets.set(key, [c]);
  }

  const merged: OvationCell[] = [];
  for (const list of buckets.values()) {
    let wSum = 0;
    let sinSum = 0;
    let cosSum = 0;
    let distSum = 0;
    let elevSum = 0;
    let greenElevSum = 0;
    let latSum = 0;
    let lonSum = 0;
    let bestProb = 0;
    let anyGreen = false;
    for (const c of list) {
      if (c.band === 'green') anyGreen = true;
      const w = cellWeight(c) || 1e-6;
      wSum += w;
      // Circular mean — averaging 355° and 5° as numbers gives 180°, i.e. exactly
      // backwards, which is a delightful way to point a camera at the ground.
      sinSum += Math.sin((c.bearing * Math.PI) / 180) * w;
      cosSum += Math.cos((c.bearing * Math.PI) / 180) * w;
      distSum += c.distance * w;
      elevSum += c.elevation * w;
      greenElevSum += c.greenElevation * w;
      latSum += c.lat * w;
      lonSum += c.lon * w;
      if (c.probability > bestProb) bestProb = c.probability;
    }
    const bearing = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
    merged.push({
      lat: latSum / wSum,
      lon: lonSum / wSum,
      probability: bestProb,
      distance: distSum / wSum,
      bearing,
      elevation: elevSum / wSum,
      band: anyGreen ? 'green' : 'red',
      greenElevation: greenElevSum / wSum,
    });
  }

  merged.sort((a, b) => cellWeight(b) - cellWeight(a));
  return merged;
}

/**
 * Peak probability anywhere in range — drives the "is anything happening at all"
 * banner independently of whether a specific bearing won the ranking.
 */
export function peakProbability(cells: OvationCell[]): number {
  let peak = 0;
  for (const c of cells) if (c.probability > peak) peak = c.probability;
  return peak;
}
