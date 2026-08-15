/**
 * NOAA SWPC space-weather context: planetary Kp and real-time solar wind.
 *
 * OVATION tells you where the oval is *now*. These two tell you where it is
 * *going*, on two different clocks:
 *
 *   Kp forecast   — 3-hourly, out to 3 days. Trip planning, "is tonight worth it".
 *   Solar wind Bz — 1-minute, measured at L1. 30–60 minutes of genuine warning,
 *                   because that is how long the plasma takes to reach us.
 *
 * Bz is the one that matters operationally. A southward (negative) Bz couples the
 * solar wind to Earth's field and the oval expands within the hour; a northward
 * Bz can sit on a 700 km/s stream and produce nothing at all. Any app that only
 * watches Kp is always reporting the past — Kp is a 3-hour *average*, published
 * after the fact.
 */

import { log } from './logger';
import { USER_AGENT } from './ovation';

const KP_FORECAST_URL =
  'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';
const KP_NOW_URL = 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json';
const RTSW_MAG_URL = 'https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json';
const RTSW_WIND_URL = 'https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json';

const TIMEOUT_MS = 20000;

async function getJson(url: string): Promise<unknown> {
  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp.json();
}

/** SWPC timestamps are UTC but frequently lack the trailing Z. */
function parseUtc(s: string): Date {
  const t = s.trim().replace(' ', 'T');
  return new Date(/[Zz]|[+-]\d{2}:?\d{2}$/.test(t) ? t : `${t}Z`);
}

export interface KpPoint {
  time: Date;
  kp: number;
  kind: 'observed' | 'estimated' | 'predicted';
  /** NOAA G-scale label, e.g. "G1" — null below storm level. */
  scale: string | null;
}

/**
 * 3-hourly Kp: recent observations plus the 3-day prediction, one series.
 * Wire format is a header row followed by data rows:
 *   ["time_tag","kp","observed","noaa_scale"]
 *   ["2026-08-06T00:00:00","1.33","observed",null]
 */
export async function fetchKpSeries(): Promise<KpPoint[]> {
  const raw = (await getJson(KP_FORECAST_URL)) as unknown[][];
  if (!Array.isArray(raw) || raw.length < 2) return [];

  const out: KpPoint[] = [];
  for (let i = 1; i < raw.length; i++) {
    const row = raw[i];
    if (!Array.isArray(row) || row.length < 3) continue;
    const time = parseUtc(String(row[0]));
    const kp = Number(row[1]);
    if (!isFinite(kp) || isNaN(time.getTime())) continue;
    const kindRaw = String(row[2] ?? '').toLowerCase();
    const kind: KpPoint['kind'] =
      kindRaw === 'observed' ? 'observed' : kindRaw === 'estimated' ? 'estimated' : 'predicted';
    out.push({ time, kp, kind, scale: row[3] ? String(row[3]) : null });
  }
  out.sort((a, b) => a.time.getTime() - b.time.getTime());
  return out;
}

/** Most recent estimated Kp (1-minute cadence, more current than the 3-h series). */
export async function fetchKpNow(): Promise<number | null> {
  try {
    const raw = (await getJson(KP_NOW_URL)) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw) || raw.length === 0) return null;
    for (let i = raw.length - 1; i >= 0; i--) {
      const kp = Number(raw[i]?.kp_index ?? raw[i]?.estimated_kp ?? raw[i]?.kp);
      if (isFinite(kp)) return kp;
    }
    return null;
  } catch (err) {
    log('warn', `Kp nowcast failed: ${err}`);
    return null;
  }
}

export interface SolarWind {
  time: Date | null;
  /** Total interplanetary field strength, nT. */
  bt: number | null;
  /** North–south field component in GSM, nT. Negative = southward = good. */
  bz: number | null;
  /** Bulk speed, km/s. */
  speed: number | null;
  /** Proton density, p/cm³. */
  density: number | null;
  /** Spacecraft supplying the data (IMAP, ACE, DSCOVR…). */
  source: string | null;
}

/**
 * Latest usable magnetometer + plasma sample from the real-time solar wind feed.
 *
 * The feed interleaves several spacecraft and marks rows with quality flags, so
 * we walk backwards to the newest row that actually carries a finite bz_gsm
 * rather than trusting the last element.
 */
export async function fetchSolarWind(): Promise<SolarWind> {
  const result: SolarWind = {
    time: null,
    bt: null,
    bz: null,
    speed: null,
    density: null,
    source: null,
  };

  try {
    const mag = (await getJson(RTSW_MAG_URL)) as Array<Record<string, unknown>>;
    if (Array.isArray(mag)) {
      for (let i = 0; i < mag.length; i++) {
        const row = mag[i];
        const bz = Number(row?.bz_gsm);
        if (!isFinite(bz)) continue;
        const bt = Number(row?.bt);
        result.bz = bz;
        result.bt = isFinite(bt) ? bt : null;
        result.source = row?.source ? String(row.source) : null;
        const ts = row?.time_tag ? parseUtc(String(row.time_tag)) : null;
        result.time = ts && !isNaN(ts.getTime()) ? ts : null;
        break;
      }
    }
  } catch (err) {
    log('warn', `RTSW mag failed: ${err}`);
  }

  try {
    const wind = (await getJson(RTSW_WIND_URL)) as Array<Record<string, unknown>>;
    if (Array.isArray(wind)) {
      for (let i = 0; i < wind.length; i++) {
        const row = wind[i];
        const speed = Number(row?.speed ?? row?.proton_speed);
        if (!isFinite(speed)) continue;
        const density = Number(row?.density ?? row?.proton_density);
        result.speed = speed;
        result.density = isFinite(density) ? density : null;
        break;
      }
    }
  } catch (err) {
    log('warn', `RTSW plasma failed: ${err}`);
  }

  return result;
}

export interface SpaceWeather {
  kpNow: number | null;
  kpSeries: KpPoint[];
  /** Highest predicted Kp within the next 24 h. */
  kpPeak24h: number | null;
  wind: SolarWind;
  /** 0…1 multiplier applied to OVATION scores; >0.5 means conditions favour a surge. */
  surge: number;
  /** Short human-readable summary for the overlay. */
  summary: string;
}

/**
 * Coupling proxy, 0…1.
 *
 * A simplified stand-in for the epsilon/Newell coupling functions: strongly
 * southward Bz plus high speed drives reconnection and the oval expands
 * equatorward. Northward Bz gets no credit however fast the wind.
 *
 * This deliberately does NOT try to predict Kp — it exists to say "the next 30–60
 * minutes look better than the last grid suggests", which is the window the
 * camera can still act on.
 */
export function couplingIndex(wind: SolarWind): number {
  const bz = wind.bz;
  if (bz === null || bz >= 0) return 0;
  const south = Math.min(1, -bz / 15); // −15 nT is already a serious storm
  const speed = wind.speed === null ? 0.5 : Math.min(1, Math.max(0, (wind.speed - 300) / 500));
  return Math.min(1, south * (0.55 + 0.45 * speed));
}

/** Fetch everything, tolerating partial failure. */
export async function fetchSpaceWeather(): Promise<SpaceWeather> {
  const [kpNow, kpSeriesResult, wind] = await Promise.all([
    fetchKpNow(),
    fetchKpSeries().catch((err) => {
      log('warn', `Kp forecast failed: ${err}`);
      return [] as KpPoint[];
    }),
    fetchSolarWind(),
  ]);

  const now = Date.now();
  const horizon = now + 24 * 3600 * 1000;
  let kpPeak24h: number | null = null;
  for (const p of kpSeriesResult) {
    const t = p.time.getTime();
    if (t < now || t > horizon) continue;
    if (kpPeak24h === null || p.kp > kpPeak24h) kpPeak24h = p.kp;
  }

  const surge = couplingIndex(wind);

  const bits: string[] = [];
  if (kpNow !== null) bits.push(`Kp ${kpNow.toFixed(1)}`);
  if (wind.bz !== null) bits.push(`Bz ${wind.bz > 0 ? '+' : ''}${wind.bz.toFixed(1)} nT`);
  if (wind.speed !== null) bits.push(`${Math.round(wind.speed)} km/s`);
  if (kpPeak24h !== null) bits.push(`peak Kp ${kpPeak24h.toFixed(1)}/24h`);

  return {
    kpNow,
    kpSeries: kpSeriesResult,
    kpPeak24h,
    wind,
    surge,
    summary: bits.join(' · ') || 'space weather unavailable',
  };
}

/**
 * Equatorward edge of the auroral oval in corrected geomagnetic latitude for a
 * given Kp — the classic Feldstein/NOAA lookup that every "can I see it from
 * here" table is built on.
 *
 * Used only as a fallback when the OVATION grid is unreachable: it produces a
 * synthetic poleward target so the camera still does something sensible during a
 * storm instead of parking at home preset.
 */
export function ovalBoundaryLat(kp: number): number {
  const table = [66.5, 64.5, 62.4, 60.4, 58.3, 56.3, 54.2, 52.2, 50.1, 48.1];
  const k = Math.max(0, Math.min(9, kp));
  const lo = Math.floor(k);
  const hi = Math.min(9, lo + 1);
  return table[lo] + (table[hi] - table[lo]) * (k - lo);
}
