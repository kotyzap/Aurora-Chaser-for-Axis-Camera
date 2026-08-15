/**
 * Cloud cover from Open-Meteo — the gate that decides whether any of the space
 * weather matters.
 *
 * Carried over from Storm Chaser's openmeteo.ts, but inverted in spirit: there we
 * wanted convection, here we want the absence of everything. Only two variables
 * are needed, so the request is far cheaper than the storm probe grid was.
 *
 * The subtlety is *where* to sample. Cloud directly overhead is irrelevant if the
 * aurora is 600 km north — what blocks the shot is the cloud along the line of
 * sight, which for a low curtain means cloud somewhere well out towards the
 * horizon. We therefore sample at the camera and at a point partway to each
 * candidate bearing, and take the worse of the two.
 *
 * Open-Meteo's free tier is NON-COMMERCIAL. Set `om_api_key` for commercial
 * deployments; that also switches to the customer-api base URL.
 */

import { log } from './logger';
import { destPoint } from './geo';
import { USER_AGENT } from './ovation';

export interface CloudSample {
  /** Total cloud cover, %. */
  total: number;
  /** Low cloud, % — the layer that actually blocks a horizon view. */
  low: number;
  mid: number;
  high: number;
}

export interface CloudField {
  /** Cloud at the camera itself. */
  home: CloudSample | null;
  /** Cloud sampled along each requested bearing, keyed by bearing (rounded). */
  byBearing: Map<number, CloudSample>;
  /** True when the fetch failed entirely and gating should be skipped. */
  unavailable: boolean;
}

interface OmCurrent {
  cloud_cover?: number | null;
  cloud_cover_low?: number | null;
  cloud_cover_mid?: number | null;
  cloud_cover_high?: number | null;
}

interface OmResponse {
  current?: OmCurrent;
}

function toSample(c: OmCurrent | undefined): CloudSample | null {
  if (!c) return null;
  const total = Number(c.cloud_cover ?? NaN);
  if (!isFinite(total)) return null;
  return {
    total,
    low: Number(c.cloud_cover_low ?? total) || 0,
    mid: Number(c.cloud_cover_mid ?? 0) || 0,
    high: Number(c.cloud_cover_high ?? 0) || 0,
  };
}

/**
 * Fetch cloud cover at the camera plus one sightline probe per bearing.
 *
 * `probeDistanceKm` should be a fraction of the distance to the target, not the
 * full distance: the obstruction that matters sits between you and the curtain,
 * typically within the first couple of hundred kilometres for a low target.
 */
export async function fetchCloudField(
  lat: number,
  lon: number,
  bearings: number[],
  probeDistanceKm = 120,
  apiKey = ''
): Promise<CloudField> {
  const field: CloudField = { home: null, byBearing: new Map(), unavailable: false };

  // Deduplicate to whole degrees of bearing and cap the request size — Open-Meteo
  // bills by location count and we gain nothing from 60 near-identical probes.
  const uniq: number[] = [];
  const seen = new Set<number>();
  for (const b of bearings) {
    const key = Math.round(((b % 360) + 360) % 360);
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(key);
    if (uniq.length >= 12) break;
  }

  const points: Array<{ lat: number; lon: number; bearing: number | null }> = [
    { lat, lon, bearing: null },
  ];
  for (const b of uniq) {
    const p = destPoint(lat, lon, b, probeDistanceKm);
    points.push({ lat: p.lat, lon: p.lon, bearing: b });
  }

  try {
    const lats = points.map((p) => p.lat.toFixed(4)).join(',');
    const lons = points.map((p) => p.lon.toFixed(4)).join(',');
    const base = apiKey
      ? 'https://customer-api.open-meteo.com/v1/forecast'
      : 'https://api.open-meteo.com/v1/forecast';
    const url =
      base +
      `?latitude=${lats}&longitude=${lons}` +
      `&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high` +
      `&timezone=UTC` +
      (apiKey ? `&apikey=${encodeURIComponent(apiKey)}` : '');

    const resp = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) throw new Error(`Open-Meteo HTTP ${resp.status}`);

    const raw: unknown = await resp.json();
    const arr: OmResponse[] = Array.isArray(raw) ? (raw as OmResponse[]) : [raw as OmResponse];

    for (let i = 0; i < points.length && i < arr.length; i++) {
      const sample = toSample(arr[i]?.current);
      if (!sample) continue;
      const pt = points[i];
      if (pt.bearing === null) field.home = sample;
      else field.byBearing.set(pt.bearing, sample);
    }

    log('debug', `Cloud: home ${field.home?.total ?? '—'}%, ${field.byBearing.size} sightlines`);
  } catch (err) {
    log('warn', `Cloud fetch failed: ${err}`);
    field.unavailable = true;
  }

  return field;
}

/**
 * Clear-sky factor for one bearing, 0…1.
 *
 * Weighted towards low cloud, which is opaque; high cirrus dims an aurora but
 * rarely hides it, and some of the most striking photographs have thin cirrus in
 * them. When the fetch failed we return 1 rather than 0 — refusing to chase
 * because a weather API was down would be the wrong failure mode.
 */
export function clearFactor(field: CloudField, bearing: number): number {
  if (field.unavailable) return 1;

  const key = nearestBearingKey(field.byBearing, bearing);
  const sight = key === null ? null : field.byBearing.get(key) ?? null;
  const home = field.home;
  const samples = [sight, home].filter((s): s is CloudSample => s !== null);
  if (samples.length === 0) return 1;

  let worst = 1;
  for (const s of samples) {
    const opaque = Math.max(s.low, s.mid * 0.8);
    const thin = s.high * 0.35;
    const blocked = Math.min(100, opaque + thin) / 100;
    worst = Math.min(worst, 1 - blocked);
  }
  return Math.max(0, worst);
}

function nearestBearingKey(map: Map<number, CloudSample>, bearing: number): number | null {
  let best: number | null = null;
  let bestDiff = Infinity;
  const b = ((bearing % 360) + 360) % 360;
  for (const key of map.keys()) {
    let d = Math.abs(key - b);
    if (d > 180) d = 360 - d;
    if (d < bestDiff) {
      bestDiff = d;
      best = key;
    }
  }
  return best;
}

/** Human-readable cloud summary for the overlay. */
export function describeCloud(field: CloudField, bearing: number): string {
  if (field.unavailable) return 'cloud n/a';
  const key = nearestBearingKey(field.byBearing, bearing);
  const s = (key === null ? null : field.byBearing.get(key)) ?? field.home;
  if (!s) return 'cloud n/a';
  return `${Math.round(s.total)}% cloud`;
}
