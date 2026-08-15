/**
 * AuroraWatch UK (Lancaster University) — ground-based magnetometer status.
 *
 * https://aurorawatch.lancs.ac.uk/api-info/0.2/
 *
 * Everything else in this app is a model or a satellite measurement 1.5 million
 * km upstream. This is the only source that measures the geomagnetic field
 * *where the observer is standing*. When a magnetometer in Lancaster registers a
 * 200 nT hourly range, something is genuinely happening now — no propagation
 * delay, no model assumption.
 *
 * Its coverage is the UK and, loosely, northwest Europe. It is a corroborating
 * signal rather than an aiming source: it has no direction, so it can raise
 * confidence and trigger an alert, but it cannot tell the camera where to look.
 *
 * Response is XML. Rather than pull in a parser dependency for four fields, we
 * match the handful of elements we need — the schema is small, stable and
 * documented by a DTD that has not changed in years.
 *
 * Usage rules from the API docs: activity updates every ~3 minutes, so do not
 * poll faster than that.
 */

import { log } from './logger';
import { USER_AGENT } from './ovation';

const STATUS_URL = 'https://aurorawatch-api.lancs.ac.uk/0.2/current-status.xml';

/** Documented status ladder, quietest first. */
export type AuroraWatchLevel = 'green' | 'yellow' | 'amber' | 'red';

const LEVEL_ORDER: AuroraWatchLevel[] = ['green', 'yellow', 'amber', 'red'];

export interface AuroraWatchStatus {
  level: AuroraWatchLevel;
  /** Free-text meaning, e.g. "Aurora likely". */
  description: string;
  /** Timestamp the status was issued. */
  updated: Date | null;
  /** 0…1 — green → 0, red → 1. */
  intensity: number;
}

let cache: { at: number; value: AuroraWatchStatus } | null = null;
const CACHE_MS = 3 * 60 * 1000;

const DESCRIPTIONS: Record<AuroraWatchLevel, string> = {
  green: 'No significant activity',
  yellow: 'Minor geomagnetic activity',
  amber: 'Aurora likely (possible from Scotland/N. England)',
  red: 'Aurora very likely (possible much further south)',
};

export async function fetchAuroraWatch(): Promise<AuroraWatchStatus | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;

  try {
    const resp = await fetch(STATUS_URL, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/xml,text/xml' },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) throw new Error(`AuroraWatch HTTP ${resp.status}`);

    const xml = await resp.text();

    // <site_status ... status_id="green"> is the field of record; some responses
    // also carry a <status_id> element. Accept either.
    const idMatch =
      /status_id\s*=\s*"([a-z]+)"/i.exec(xml) ?? /<status_id>\s*([a-z]+)\s*<\/status_id>/i.exec(xml);
    const raw = (idMatch?.[1] ?? '').toLowerCase();
    const level = (LEVEL_ORDER as string[]).includes(raw)
      ? (raw as AuroraWatchLevel)
      : null;
    if (!level) throw new Error('no recognisable status_id in response');

    const dateMatch = /<updated>[\s\S]*?<datetime>([^<]+)<\/datetime>/i.exec(xml);
    const updated = dateMatch ? new Date(dateMatch[1].trim()) : null;

    const descMatch = /<description>([^<]+)<\/description>/i.exec(xml);

    const value: AuroraWatchStatus = {
      level,
      description: descMatch?.[1]?.trim() || DESCRIPTIONS[level],
      updated: updated && !isNaN(updated.getTime()) ? updated : null,
      intensity: LEVEL_ORDER.indexOf(level) / (LEVEL_ORDER.length - 1),
    };

    cache = { at: Date.now(), value };
    log('debug', `AuroraWatch UK: ${level}`);
    return value;
  } catch (err) {
    log('warn', `AuroraWatch UK failed: ${err}`);
    return cache?.value ?? null;
  }
}

/**
 * Confidence multiplier from ground truth, ≥1.
 *
 * A red alert from a real magnetometer is worth boosting an OVATION score for;
 * a green one is not evidence of absence (the station may simply be far from the
 * observer), so it never penalises. Only applied when the camera is plausibly
 * within the network's useful range.
 */
export function auroraWatchBoost(
  status: AuroraWatchStatus | null,
  lat: number,
  lon: number
): number {
  if (!status) return 1;
  // Rough northwest-Europe box; outside it the UK magnetometers say nothing
  // useful about local conditions.
  const inRange = lat > 45 && lat < 70 && lon > -15 && lon < 30;
  if (!inRange) return 1;
  switch (status.level) {
    case 'red':
      return 1.35;
    case 'amber':
      return 1.2;
    case 'yellow':
      return 1.05;
    default:
      return 1;
  }
}
