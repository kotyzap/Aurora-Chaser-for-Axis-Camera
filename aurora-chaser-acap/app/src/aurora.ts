/**
 * Aurora scoring — the orchestrator that replaces Storm Chaser's scoreStorms().
 *
 * A storm is one condition: convection is there or it is not. An aurora you can
 * actually photograph is a conjunction of four, and three of them have nothing to
 * do with space weather:
 *
 *     score = activity × darkness × clear sky × moonlight
 *
 * Any factor at zero zeroes the product, which is the honest model — a 90 %
 * OVATION cell at noon is worth exactly nothing, and so is a perfect clear night
 * with a quiet Sun. Getting this wrong in the obvious way (score the aurora, then
 * bolt the sky conditions on as a display string) produces an app that
 * confidently swings a camera at a sunlit sky.
 *
 * The multiplicative form also gives a usable diagnostic: whichever factor is
 * lowest is the reason tonight is not working, and that is what the UI shows.
 */

import { Settings } from './settings';
import { log } from './logger';
import { compass } from './geo';
import {
  fetchOvationGrid,
  resolveCells,
  clusterByBearing,
  peakProbability,
  cellWeight,
  type OvationCell,
  type AuroraBand,
} from './ovation';
import { fetchSpaceWeather, ovalBoundaryLat, type SpaceWeather } from './spaceweather';
import { fetchCloudField, clearFactor, describeCloud, type CloudField } from './cloud';
import { fetchAuroraWatch, auroraWatchBoost, type AuroraWatchStatus } from './aurorawatch';
import { skyState, nextDarkness, type SkyState } from './sky';

/** One aimable aurora target. Mirrors Storm Chaser's StormSpot contract. */
export interface AuroraSpot {
  lat: number;
  lon: number;
  bearing: number;
  distance: number | null;
  /** Apparent elevation of the emission, degrees — drives PTZ tilt. */
  elevation: number;
  /** Which emission layer is visible from here. */
  band: AuroraBand;
  /** OVATION probability at the cell, 0…100 (%). Kept raw for display. */
  probability: number;
  /** Final combined score, 0…1, comparable across sources. */
  score: number;
  source: 'ovation' | 'kp';
  /** True = no usable geometry; raises a banner but must never be aimed at. */
  omni?: boolean;
  note?: string;
}

/** Everything one scan learned, for the UI and the overlay. */
export interface AuroraAssessment {
  spots: AuroraSpot[];
  sky: SkyState;
  space: SpaceWeather | null;
  cloud: CloudField | null;
  watch: AuroraWatchStatus | null;
  /** Peak OVATION probability anywhere in visible range, %. */
  peakProbability: number;
  /** Individual gate values, 0…1, for the "why is nothing happening" panel. */
  factors: {
    activity: number;
    darkness: number;
    clear: number;
    moon: number;
  };
  /** Name of the weakest factor — the thing standing between you and the shot. */
  limitingFactor: string;
  /** When the darkness gate next opens, if it is currently shut. */
  nextDark: Date | null;
  /** Grid validity time from OVATION. */
  validAt: Date | null;
  summary: string;
}

/**
 * Assess the sky above one camera and return ranked, aimable targets.
 *
 * Ordering matters for cost: the darkness gate is free and rejects most of the
 * day, so it runs first and short-circuits the network calls entirely. There is
 * no reason to pull a 900 KB grid at two in the afternoon.
 */
export async function assessAurora(
  lat: number,
  lon: number,
  settings: Settings
): Promise<AuroraAssessment> {
  const now = new Date();

  const measuredSky = skyState(
    now,
    lat,
    lon,
    Number(settings.dark_full_deg ?? -15),
    Number(settings.dark_start_deg ?? -6),
    Number(settings.moon_penalty ?? 0.4)
  );

  // `ignore_darkness` must neutralise the gate in the *score*, not merely skip
  // the early return. Leaving the measured darkness in place would multiply
  // every score by zero, so the flag would appear to do nothing at all — the
  // camera would still refuse to move, with no indication why.
  const sky: SkyState = settings.ignore_darkness
    ? { ...measuredSky, darkness: 1, daylight: false }
    : measuredSky;

  const base: AuroraAssessment = {
    spots: [],
    sky,
    space: null,
    cloud: null,
    watch: null,
    peakProbability: 0,
    factors: { activity: 0, darkness: sky.darkness, clear: 1, moon: sky.moonlight },
    limitingFactor: 'darkness',
    nextDark: null,
    validAt: null,
    summary: '',
  };

  // ---- Gate 1: darkness (free, and decisive) -------------------------------
  // `ignore_darkness` exists for bench-testing the camera in daylight; it is not
  // a mode anyone should run in production.
  if (sky.daylight) {
    const nd = nextDarkness(now, lat, lon, Number(settings.dark_start_deg ?? -6));
    base.nextDark = nd;
    base.summary = nd
      ? `daylight — dark from ${nd.toISOString().slice(11, 16)}Z`
      : 'daylight — no darkness in the next 36 h (polar day)';
    log('debug', `Darkness gate closed (sun ${sky.sun.elevation.toFixed(1)}°)`);
    return base;
  }

  // ---- Space weather context (cheap, always useful) ------------------------
  const [space, watch] = await Promise.all([
    fetchSpaceWeather().catch((err) => {
      log('warn', `Space weather failed: ${err}`);
      return null;
    }),
    settings.aurorawatch_enabled
      ? fetchAuroraWatch()
      : Promise.resolve(null as AuroraWatchStatus | null),
  ]);
  base.space = space;
  base.watch = watch;

  // ---- Gate 2: activity, from the OVATION grid -----------------------------
  let cells: OvationCell[] = [];
  let usedFallback = false;

  try {
    const grid = await fetchOvationGrid();
    base.validAt = grid.forecastTime;
    cells = resolveCells(grid, lat, lon, {
      minProbability: Number(settings.min_probability ?? 5),
      maxRangeKm: Number(settings.scan_radius_km ?? 1200),
      minElevationDeg: Number(settings.min_elevation_deg ?? 1),
      allowRedOnly: settings.red_aurora_enabled !== false,
      limit: 400,
    });
    cells = clusterByBearing(cells, Number(settings.cluster_deg ?? 15));
  } catch (err) {
    log('error', `OVATION unavailable: ${err}`);
    // Fall back to a Kp-derived synthetic target so a real storm still moves the
    // camera. Crude, but "point poleward during a G3" beats "do nothing".
    const kp = space?.kpNow ?? space?.kpPeak24h ?? null;
    if (kp !== null && kp >= Number(settings.kp_fallback_threshold ?? 4)) {
      cells = [syntheticPolewardCell(lat, kp)];
      usedFallback = true;
      log('warn', `Using Kp ${kp.toFixed(1)} fallback target`);
    }
  }

  base.peakProbability = peakProbability(cells);

  if (cells.length === 0) {
    base.factors.activity = 0;
    base.limitingFactor = 'activity';
    base.summary = space
      ? `quiet — ${space.summary}`
      : 'quiet — no aurora in visible range';
    return base;
  }

  // ---- Gate 3: cloud along each candidate sightline ------------------------
  const candidateBearings = cells.slice(0, 12).map((c) => c.bearing);
  const cloud = settings.cloud_enabled
    ? await fetchCloudField(
        lat,
        lon,
        candidateBearings,
        Number(settings.cloud_probe_km ?? 120),
        String(settings.om_api_key ?? '')
      )
    : null;
  base.cloud = cloud;

  // ---- Combine -------------------------------------------------------------
  const surgeBoost = 1 + (space?.surge ?? 0) * Number(settings.surge_weight ?? 0.5);
  const watchBoost = auroraWatchBoost(watch, lat, lon);
  const threshold = Number(settings.score_threshold ?? 0.05);

  const spots: AuroraSpot[] = [];
  let bestClear = 0;

  for (const c of cells) {
    const activity = Math.min(1, cellWeight(c) * surgeBoost * watchBoost);
    const clear = cloud ? clearFactor(cloud, c.bearing) : 1;
    if (clear > bestClear) bestClear = clear;

    const score = activity * sky.darkness * clear * sky.moonlight;
    if (score < threshold) continue;

    spots.push({
      lat: c.lat,
      lon: c.lon,
      bearing: c.bearing,
      distance: c.distance,
      elevation: c.elevation,
      band: c.band,
      probability: c.probability,
      score,
      source: usedFallback ? 'kp' : 'ovation',
      note: usedFallback
        ? 'Kp fallback — OVATION grid unavailable'
        : c.band === 'red'
          ? 'red 630 nm top only — low northern glow'
          : undefined,
    });
  }

  spots.sort((a, b) => b.score - a.score);

  const activityFactor = cells.length
    ? Math.min(1, cellWeight(cells[0]) * surgeBoost * watchBoost)
    : 0;
  base.factors = {
    activity: activityFactor,
    darkness: sky.darkness,
    clear: cloud ? bestClear : 1,
    moon: sky.moonlight,
  };
  base.limitingFactor = weakest(base.factors);
  base.spots = spots;
  base.summary = buildSummary(base, spots[0] ?? null);

  log(
    'debug',
    `Aurora: ${spots.length} targets, peak ${base.peakProbability}%, ` +
      `activity ${activityFactor.toFixed(2)} dark ${sky.darkness.toFixed(2)} ` +
      `clear ${base.factors.clear.toFixed(2)} moon ${sky.moonlight.toFixed(2)}`
  );

  return base;
}

/** Name of the lowest-valued gate — the reason tonight is or is not working. */
function weakest(f: AuroraAssessment['factors']): string {
  const entries: Array<[string, number]> = [
    ['activity', f.activity],
    ['darkness', f.darkness],
    ['cloud', f.clear],
    ['moonlight', f.moon],
  ];
  entries.sort((a, b) => a[1] - b[1]);
  return entries[0][0];
}

function buildSummary(a: AuroraAssessment, top: AuroraSpot | null): string {
  if (!top) {
    return a.space
      ? `no viable target — limited by ${a.limitingFactor} · ${a.space.summary}`
      : `no viable target — limited by ${a.limitingFactor}`;
  }
  const bits = [
    `${top.band.toUpperCase()} ${Math.round(top.probability)}%`,
    `${compass(top.bearing)} ${Math.round(top.bearing)}°`,
    `${top.elevation.toFixed(0)}° up`,
  ];
  if (a.cloud) bits.push(describeCloud(a.cloud, top.bearing));
  if (a.space?.wind.bz !== null && a.space?.wind.bz !== undefined) {
    bits.push(`Bz ${a.space.wind.bz > 0 ? '+' : ''}${a.space.wind.bz.toFixed(1)}`);
  }
  return bits.join(' · ');
}

/**
 * Synthetic target on the equatorward oval boundary, due poleward of the camera.
 *
 * Only used when OVATION is down. Kp gives a boundary latitude but no longitude
 * structure, so the best available guess is "straight towards the pole", which
 * is where the oval is on average anyway.
 */
function syntheticPolewardCell(lat: number, kp: number): OvationCell {
  const boundary = ovalBoundaryLat(kp);
  const poleward = lat >= 0 ? 1 : -1;
  const targetLat = poleward > 0 ? Math.max(lat, boundary) : Math.min(lat, -boundary);
  const distance = Math.max(50, Math.abs(targetLat - lat) * 111);
  return {
    lat: targetLat,
    lon: 0,
    probability: Math.min(90, kp * 10),
    distance,
    bearing: poleward > 0 ? 0 : 180,
    elevation: 10,
    band: 'green',
    greenElevation: 10,
  };
}
