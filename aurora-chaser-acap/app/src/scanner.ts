/**
 * Aurora Chaser scan loop.
 *
 * Structurally identical to Storm Chaser's: assess → rank → aim → publish state,
 * with hysteresis and dwell to stop the camera twitching. Two differences matter.
 *
 * 1. Ranking needs no distance falloff. Storm Chaser had to discount far storms
 *    because a cell 400 km away is not photographable; here distance is already
 *    baked into the score as apparent elevation, and a curtain 600 km north is
 *    a perfectly good subject. Re-applying a distance penalty would systematically
 *    aim at the near edge of the oval instead of its brightest part.
 *
 * 2. Tilt is computed, not configured. The elevation of the emission follows from
 *    its distance, so the camera can be aimed in two axes rather than one.
 */

import { Settings } from './settings';
import { updateScannerState, getScannerState } from './server';
import { log } from './logger';
import { assessAurora, type AuroraSpot, type AuroraAssessment } from './aurora';
import { angDiff, compass, norm360 } from './geo';
import { describeCloud } from './cloud';
import {
  gotoPresetConn,
  switchViewConn,
  ptzAbsoluteMove,
  updateCustomGraphicsConn,
  type CameraConn,
} from './vapix';

let isRunning = false;
let currentSettings: Settings | null = null;

let manualMode = false;
let manualBearing: number | null = null;

let lastBearing: number | null = null;
let lastMoveTime = 0;

export function setCurrentSettings(settings: Settings): void {
  currentSettings = settings;
}

/** Set manual mode and/or the locked bearing. Pass null to leave a field as-is. */
export function setManual(mode: boolean | null, bearing?: number | null): void {
  if (mode !== null && mode !== undefined) manualMode = mode;
  if (bearing !== undefined && bearing !== null) manualBearing = bearing;
  log('info', `Manual mode=${manualMode} bearing=${manualBearing}`);
  if (currentSettings) {
    scanOnce(currentSettings).catch((err) => log('error', `Manual scan error: ${err}`));
  }
}

export function getManual(): { manualMode: boolean; manualBearing: number | null } {
  return { manualMode, manualBearing };
}

export async function triggerScanNow(): Promise<void> {
  if (!currentSettings) throw new Error('Scanner not initialized');
  await scanOnce(currentSettings);
}

export function startScanLoop(
  settings: Settings,
  _httpPort: number,
  _onSettingsChange: (newSettings: Settings) => void
): NodeJS.Timeout {
  isRunning = true;
  currentSettings = settings;

  scanOnce(settings).catch((err) => log('error', `Scan error: ${err}`));

  const interval = setInterval(
    () => {
      const s = currentSettings ?? settings;
      if (isRunning && s.enabled) {
        scanOnce(s).catch((err) => log('error', `Scan error: ${err}`));
      }
    },
    (settings.update_interval_min ?? 5) * 60 * 1000
  );

  return interval;
}

export function stopScanLoop(): void {
  isRunning = false;
}

function buildCameraConn(settings: Settings): CameraConn {
  const tls = settings.camera_protocol === 'https';
  const port = Number(settings.camera_port) || (tls ? 443 : 80);
  return {
    use_cloud: !!settings.use_cloud,
    cloud_url: settings.cloud_url ?? '',
    device_access_token: settings.device_access_token ?? '',
    ip: settings.camera_ip ?? '',
    port,
    tls,
    user: settings.camera_user ?? 'root',
    pass: settings.camera_pass ?? '',
  };
}

/**
 * Effective sector geometry for the idx-th ACTIVE slot among n active slots,
 * mirroring the settings UI's map preview exactly.
 *
 * Carried over verbatim from Storm Chaser v5.3.3, including the fix where a
 * 180° arc derives sector centres from the arc centre rather than the stored
 * per-slot bearings (which stay at their defaults because the UI hides them in
 * that mode). Aurora installs default to a 180° arc centred on north, so this
 * path is the common one here rather than the exception.
 */
function sectorGeometry(
  idx: number,
  n: number,
  storedBearing: number,
  storedWidth: number,
  settings: Settings
): { bearing: number; halfWidth: number } {
  const custom = !!settings.custom_geometry;
  const coverage = Number(settings.coverage_deg) === 180 ? 180 : 360;
  const center = norm360(Number(settings.center_bearing_deg) || 0);
  const cnt = Math.max(1, n);
  const bearing =
    !custom && coverage === 180
      ? norm360(center - 90 + ((idx + 0.5) * 180) / cnt)
      : norm360(isFinite(storedBearing) ? storedBearing : 0);
  const halfWidth = custom
    ? (storedWidth > 0 ? Math.min(360, storedWidth) : 60) / 2
    : coverage / cnt / 2;
  return { bearing, halfWidth };
}

function nearestPreset(bearing: number, settings: Settings): number | null {
  const count = Math.max(1, Math.min(8, Number(settings.pp_count) || 0));
  const active: Array<{ presetNo: number; slot: number }> = [];
  for (let i = 1; i <= count; i++) {
    const presetNo = Number(settings[`pp_preset_${i}`]);
    if (!isFinite(presetNo) || presetNo <= 0) continue;
    active.push({ presetNo, slot: i });
  }
  let best: { presetNo: number; diff: number } | null = null;
  active.forEach((a, idx) => {
    const g = sectorGeometry(
      idx,
      active.length,
      Number(settings[`pp_bearing_${a.slot}`]),
      Number(settings[`pp_width_${a.slot}`]) || 0,
      settings
    );
    const diff = angDiff(bearing, g.bearing);
    const effective = diff <= g.halfWidth ? diff : diff + 1000;
    if (!best || effective < best.diff) best = { presetNo: a.presetNo, diff: effective };
  });
  return best ? (best as { presetNo: number }).presetNo : null;
}

function nearestView(bearing: number, settings: Settings): string | null {
  const count = Math.max(1, Math.min(5, Number(settings.cs_view_count) || 0));
  const active: Array<{ url: string; slot: number }> = [];
  for (let i = 1; i <= count; i++) {
    const url = String(settings[`cs_view_${i}_url`] ?? '');
    if (!url) continue;
    active.push({ url, slot: i });
  }
  let best: { url: string; diff: number } | null = null;
  active.forEach((a, idx) => {
    const g = sectorGeometry(
      idx,
      active.length,
      Number(settings[`cs_view_${a.slot}_bearing`]),
      Number(settings[`cs_view_${a.slot}_width`]) || 0,
      settings
    );
    const diff = angDiff(bearing, g.bearing);
    const effective = diff <= g.halfWidth ? diff : diff + 1000;
    if (!best || effective < best.diff) best = { url: a.url, diff: effective };
  });
  return best ? (best as { url: string }).url : null;
}

/**
 * Absolute pan/tilt/zoom for ptztrack mode.
 *
 * Tilt is the substantive change from Storm Chaser. A storm is on the ground, so
 * one fixed tilt covers everything; an aurora's apparent elevation is a direct
 * function of its distance, from ~2° for a red top 1500 km away to 40°+ for a
 * curtain overhead. `ptz_tilt_offset` biases the frame down a little so some
 * landscape stays in shot — a pure sky frame with no horizon is rarely the
 * photograph anyone wanted.
 *
 * Zoom stays wide by default. Aurora fills the sky; zooming in on it is almost
 * always a mistake, which is why ptz_zoom_max_pct defaults to 0.
 */
function ptzTarget(
  spot: AuroraSpot,
  settings: Settings
): { pan: number; tilt: number; zoom: number } {
  const ref = Number(settings.ptz_ref_bearing) || 0;
  const left = Number(settings.ptz_arc_left_deg) || 120;
  const right = Number(settings.ptz_arc_right_deg) || 120;

  let off = ((spot.bearing - ref + 540) % 360) - 180;
  if (settings.ptz_pan_flip) off = -off;
  off = Math.max(-left, Math.min(right, off));

  let tilt: number;
  if (settings.ptz_tilt_auto === false) {
    tilt = Number(settings.ptz_tilt) || 0;
  } else {
    const offset = Number(settings.ptz_tilt_offset ?? -3);
    // Clamp into a sane camera range; many PTZ heads refuse tilt below −5°.
    tilt = Math.max(-5, Math.min(85, spot.elevation + offset));
  }

  const zoomPct = Math.max(
    Number(settings.ptz_zoom_min_pct) || 0,
    Number(settings.ptz_zoom_max_pct) || 0
  );
  const zoom = Math.max(1, Math.round((zoomPct / 100) * 9999));

  return { pan: off, tilt, zoom };
}

/** Build the InfoTicker / Custom Graphics field values from the assessment. */
function buildOverlayFields(
  settings: Settings,
  assessment: AuroraAssessment,
  top: AuroraSpot | null
): Record<string, string> {
  const metric = settings.unit_system === 'metric';
  const distUnit = metric ? 'km' : 'mi';
  const distVal =
    !top || top.distance === null
      ? '—'
      : (metric ? top.distance : top.distance * 0.621371).toFixed(0);

  const space = assessment.space;
  const moon = assessment.sky.moon;

  return {
    status: getScannerState().status,
    bearing: top ? top.bearing.toFixed(0) : '—',
    compass: top ? compass(top.bearing) : '—',
    distance: distVal,
    dist_unit: distUnit,
    probability: top ? top.probability.toFixed(0) : '0',
    elevation: top ? top.elevation.toFixed(0) : '—',
    band: top ? top.band.toUpperCase() : '—',
    kp: space?.kpNow !== null && space?.kpNow !== undefined ? space.kpNow.toFixed(1) : '—',
    bz:
      space?.wind.bz !== null && space?.wind.bz !== undefined
        ? `${space.wind.bz > 0 ? '+' : ''}${space.wind.bz.toFixed(1)}`
        : '—',
    cloud:
      assessment.cloud && top ? describeCloud(assessment.cloud, top.bearing) : 'n/a',
    moon: `${Math.round(moon.illumination * 100)}%${moon.elevation > 0 ? ` ${moon.elevation.toFixed(0)}°` : ' set'}`,
    preset: String(getScannerState().preset),
    location: settings.location_name ?? '',
    time: new Date().toLocaleTimeString(),
  };
}

/**
 * Dispatch the camera action. Honors hysteresis_deg and dwell_min unless forced.
 * Never throws — camera failures are logged and swallowed.
 */
async function aimCamera(
  spot: AuroraSpot,
  settings: Settings,
  opts?: { force?: boolean }
): Promise<number> {
  let chosenPreset = getScannerState().preset ?? settings.home_preset ?? 0;

  const now = Date.now();
  if (!opts?.force) {
    const hysteresis = Number(settings.hysteresis_deg) || 0;
    const dwellMs = (Number(settings.dwell_min) || 0) * 60 * 1000;
    if (lastBearing !== null && angDiff(spot.bearing, lastBearing) < hysteresis) {
      log('debug', `Hysteresis: Δbearing < ${hysteresis}° — holding`);
      return chosenPreset;
    }
    if (lastMoveTime && now - lastMoveTime < dwellMs) {
      log('debug', `Dwell: < ${settings.dwell_min}min since last move — holding`);
      return chosenPreset;
    }
  }

  const conn = buildCameraConn(settings);
  const channel = Number(settings.ptz_channel) || 1;

  try {
    switch (settings.target_mode) {
      case 'presets': {
        const presetNo = nearestPreset(spot.bearing, settings);
        if (presetNo === null) {
          log('warn', 'presets mode: no preset slot configured');
          break;
        }
        await gotoPresetConn(conn, channel, presetNo);
        chosenPreset = presetNo;
        break;
      }
      case 'camswitcher': {
        const url = nearestView(spot.bearing, settings);
        if (!url) {
          log('warn', 'camswitcher mode: no view URL configured');
          break;
        }
        await switchViewConn(conn, url);
        break;
      }
      case 'ptztrack': {
        const t = ptzTarget(spot, settings);
        await ptzAbsoluteMove(conn, channel, t.pan, t.tilt, t.zoom);
        break;
      }
    }
    lastBearing = spot.bearing;
    lastMoveTime = now;
  } catch (err) {
    log('error', `Camera aim failed: ${err}`);
  }

  return chosenPreset;
}

/** Push overlay fields. Failures here must never affect aiming. */
async function updateOverlay(
  settings: Settings,
  assessment: AuroraAssessment,
  top: AuroraSpot | null
): Promise<void> {
  if (!settings.cg_enabled) return;
  try {
    const fields: Record<string, string> = {};
    const fv = buildOverlayFields(settings, assessment, top);
    const map: Array<[string, string]> = [
      ['cg_field_status', 'status'],
      ['cg_field_bearing', 'bearing'],
      ['cg_field_compass', 'compass'],
      ['cg_field_distance', 'distance'],
      ['cg_field_dist_unit', 'dist_unit'],
      ['cg_field_probability', 'probability'],
      ['cg_field_elevation', 'elevation'],
      ['cg_field_band', 'band'],
      ['cg_field_kp', 'kp'],
      ['cg_field_bz', 'bz'],
      ['cg_field_cloud', 'cloud'],
      ['cg_field_moon', 'moon'],
      ['cg_field_preset', 'preset'],
      ['cg_field_location', 'location'],
      ['cg_field_time', 'time'],
    ];
    for (const [settingKey, valueKey] of map) {
      const fieldName = String(settings[settingKey] ?? '');
      if (fieldName) fields[fieldName] = fv[valueKey];
    }
    if (Object.keys(fields).length) {
      const conn = buildCameraConn(settings);
      await updateCustomGraphicsConn(conn, Number(settings.cg_service_id) || 1, fields);
    }
  } catch (err) {
    log('warn', `Custom Graphics update failed: ${err}`);
  }
}

/** Shared state publish so every exit path reports the same shape. */
function publish(
  assessment: AuroraAssessment,
  settings: Settings,
  extra: {
    status: string;
    top: AuroraSpot | null;
    preset: number;
    intervalMs: number;
  }
): void {
  const { top } = extra;
  const space = assessment.space;
  updateScannerState({
    status: extra.status,
    bearing: top?.bearing ?? 0,
    distance: top?.distance ?? 0,
    elevation: top?.elevation ?? 0,
    band: top?.band ?? '—',
    probability: top?.probability ?? 0,
    intensity: top ? top.score * 100 : 0,
    preset: extra.preset,
    topSpots: assessment.spots.slice(0, 5),
    factors: assessment.factors,
    limitingFactor: assessment.limitingFactor,
    summary: assessment.summary,
    peakProbability: assessment.peakProbability,
    kpNow: space?.kpNow ?? null,
    kpPeak24h: space?.kpPeak24h ?? null,
    kpSeries: (space?.kpSeries ?? []).map((p) => ({
      time: p.time.toISOString(),
      kp: p.kp,
      kind: p.kind,
    })),
    bz: space?.wind.bz ?? null,
    bt: space?.wind.bt ?? null,
    windSpeed: space?.wind.speed ?? null,
    windSource: space?.wind.source ?? null,
    watchLevel: assessment.watch?.level ?? null,
    sunElevation: assessment.sky.sun.elevation,
    moonIllumination: assessment.sky.moon.illumination,
    moonElevation: assessment.sky.moon.elevation,
    nextDark: assessment.nextDark ? assessment.nextDark.toISOString() : null,
    validAt: assessment.validAt ? assessment.validAt.toISOString() : null,
    lastUpdate: Date.now(),
    nextFetch: Date.now() + extra.intervalMs,
    fetchCount: getScannerState().fetchCount + 1,
    source: top?.source ?? '—',
    lastError: null,
  });
}

async function scanOnce(settings: Settings): Promise<void> {
  const startTime = Date.now();
  const intervalMs = (Number(settings.update_interval_min) || 5) * 60 * 1000;

  try {
    updateScannerState({ status: 'scanning...' });

    const assessment = await assessAurora(settings.latitude, settings.longitude, settings);

    // Manual override: lock to the operator's bearing, but still report the real
    // assessment so the UI does not go blank while locked.
    if (manualMode && manualBearing !== null) {
      const mb = manualBearing;
      let nearest: AuroraSpot | null = null;
      for (const s of assessment.spots) {
        if (!nearest || angDiff(s.bearing, mb) < angDiff(nearest.bearing, mb)) nearest = s;
      }
      const match = nearest && angDiff(nearest.bearing, mb) <= 20 ? nearest : null;
      const target: AuroraSpot = {
        lat: match ? match.lat : settings.latitude,
        lon: match ? match.lon : settings.longitude,
        bearing: mb,
        distance: match ? match.distance : null,
        elevation: match ? match.elevation : 10,
        band: match ? match.band : 'green',
        probability: match ? match.probability : 0,
        score: 1,
        source: 'ovation',
      };
      const chosenPreset = await aimCamera(target, settings, { force: true });
      await updateOverlay(settings, assessment, target);
      publish(assessment, settings, {
        status: 'manual',
        top: target,
        preset: chosenPreset,
        intervalMs,
      });
      log('info', `Manual lock: bearing=${mb}° preset=${chosenPreset}`);
      return;
    }

    if (assessment.spots.length === 0) {
      const homePreset = settings.home_preset ?? 0;
      // Return to home view when nothing is worth watching, so a public stream
      // shows the default scene rather than the last aurora's leftover framing.
      if (homePreset > 0 && getScannerState().preset !== homePreset) {
        try {
          await gotoPresetConn(buildCameraConn(settings), Number(settings.ptz_channel) || 1, homePreset);
        } catch (err) {
          log('warn', `Home preset failed: ${err}`);
        }
      }
      await updateOverlay(settings, assessment, null);
      publish(assessment, settings, {
        status: assessment.sky.daylight ? 'daylight' : `quiet (${assessment.limitingFactor})`,
        top: null,
        preset: homePreset,
        intervalMs,
      });
      log('debug', `No viable aurora target — limited by ${assessment.limitingFactor}`);
      return;
    }

    // Already ranked by combined score in aurora.ts — no distance re-weighting.
    const top = assessment.spots[0];
    const chosenPreset = await aimCamera(top, settings);
    await updateOverlay(settings, assessment, top);

    publish(assessment, settings, {
      status: 'active',
      top,
      preset: chosenPreset,
      intervalMs,
    });

    log(
      'info',
      `Aurora: ${top.band} ${top.probability.toFixed(0)}% bearing=${top.bearing.toFixed(1)}° ` +
        `elev=${top.elevation.toFixed(1)}° dist=${(top.distance ?? 0).toFixed(0)}km ` +
        `score=${top.score.toFixed(3)} preset=${chosenPreset}`
    );
  } catch (err) {
    log('error', `Scan failed: ${err}`);
    updateScannerState({
      status: `error: ${err}`,
      lastError: String(err),
      fetchCount: getScannerState().fetchCount + 1,
      nextFetch: Date.now() + intervalMs,
    });
  }

  log('debug', `Scan completed in ${Date.now() - startTime}ms`);
}
