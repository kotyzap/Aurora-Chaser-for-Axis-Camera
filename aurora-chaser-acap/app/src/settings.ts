/**
 * Settings for Aurora Chaser ACAP.
 *
 * Camera, PTZ, CamSwitcher and CamOverlay blocks are carried over unchanged from
 * Storm Chaser so existing installs and the settings UI keep working. The storm
 * scoring block (CAPE, precipitation, gust weights, NWS/GDACS/Blitzortung) is
 * replaced by the aurora gates.
 */

import fs from 'fs';
import path from 'path';

export interface Settings {
  enabled: boolean;

  // ---- Camera connection --------------------------------------------------
  camera_ip: string;
  camera_protocol: 'http' | 'https';
  camera_port: number;
  camera_user: string;
  camera_pass: string;
  use_cloud: boolean;
  cloud_url: string;
  device_access_token: string;
  ptz_channel: number;

  // ---- Location -----------------------------------------------------------
  latitude: number;
  longitude: number;
  location_name: string;
  unit_system: 'imperial' | 'metric';

  target_mode: 'presets' | 'camswitcher' | 'ptztrack';

  // ---- PTZ tracking -------------------------------------------------------
  ptz_ref_bearing: number;
  ptz_pan_flip: boolean;
  /**
   * Fixed tilt fallback, degrees. Ignored when ptz_tilt_auto is on, which is the
   * better default for aurora: the apparent elevation of the curtain is known
   * from its distance, so the camera can tilt to it instead of guessing.
   */
  ptz_tilt: number;
  ptz_tilt_auto: boolean;
  /** Degrees added to the computed elevation, to frame some foreground. */
  ptz_tilt_offset: number;
  ptz_zoom_min_pct: number;
  ptz_zoom_max_pct: number;
  ptz_arc_left_deg: number;
  ptz_arc_right_deg: number;

  // ---- CamSwitcher: up to 5 views -----------------------------------------
  cs_view_count: number;
  cs_home_url: string;
  cs_home_name: string;
  cs_view_1_url: string;
  cs_view_1_bearing: number;
  cs_view_1_width: number;
  cs_view_1_name: string;
  cs_view_2_url: string;
  cs_view_2_bearing: number;
  cs_view_2_width: number;
  cs_view_2_name: string;
  cs_view_3_url: string;
  cs_view_3_bearing: number;
  cs_view_3_width: number;
  cs_view_3_name: string;
  cs_view_4_url: string;
  cs_view_4_bearing: number;
  cs_view_4_width: number;
  cs_view_4_name: string;
  cs_view_5_url: string;
  cs_view_5_bearing: number;
  cs_view_5_width: number;
  cs_view_5_name: string;

  // ---- Preset geometry ----------------------------------------------------
  coverage_deg: number;
  center_bearing_deg: number;
  custom_geometry: boolean;
  pp_count: number;
  home_preset: number;

  // ---- Aurora search ------------------------------------------------------
  /**
   * Search radius, km. Much larger than Storm Chaser's 80 km by necessity: at
   * 110 km altitude the green layer is above the horizon out to ~1130 km, and
   * the red top out to ~1650 km. A short radius simply hides the aurora.
   */
  scan_radius_km: number;
  /** Ignore OVATION cells below this probability, %. */
  min_probability: number;
  /** Ignore curtains lower than this above the horizon, degrees. */
  min_elevation_deg: number;
  /** Bearing bucket width for merging noisy cells into one arc, degrees. */
  cluster_deg: number;
  /** Final score below which a target is not worth moving the camera for. */
  score_threshold: number;
  /**
   * Count the 630 nm red top, visible far south of the oval. This is what makes
   * the app useful in Czechia, Poland or southern Germany during a severe storm.
   */
  red_aurora_enabled: boolean;

  // ---- Sky gates ----------------------------------------------------------
  /** Solar elevation at which aurora starts to become visible, degrees. */
  dark_start_deg: number;
  /** Solar elevation below which darkness is complete, degrees. */
  dark_full_deg: number;
  /** Worst-case score multiplier removed by a full Moon high in the sky, 0…1. */
  moon_penalty: number;
  /** Bench-testing escape hatch — chase in daylight. Not for production. */
  ignore_darkness: boolean;

  // ---- Cloud --------------------------------------------------------------
  cloud_enabled: boolean;
  /** How far along each sightline to sample cloud, km. */
  cloud_probe_km: number;
  /** Open-Meteo commercial key; the free tier is non-commercial only. */
  om_api_key: string;

  // ---- Space weather ------------------------------------------------------
  /** How strongly a southward Bz surge boosts the score, 0…1. */
  surge_weight: number;
  /** Minimum Kp for the synthetic poleward fallback when OVATION is down. */
  kp_fallback_threshold: number;
  /** Use AuroraWatch UK magnetometers as corroborating ground truth. */
  aurorawatch_enabled: boolean;
  /** Raise an alert when Kp reaches this, regardless of local visibility. */
  kp_alert_threshold: number;

  // ---- Timing -------------------------------------------------------------
  update_interval_min: number;
  dwell_min: number;
  hysteresis_deg: number;
  switch_margin: number;

  // ---- Overlay ------------------------------------------------------------
  overlay_enabled: boolean;
  infoticker_service_id: number;
  infoticker_template: string;

  // ---- CamOverlay Custom Graphics ----------------------------------------
  cg_enabled: boolean;
  cg_service_id: number;
  cg_field_status: string;
  cg_field_bearing: string;
  cg_field_compass: string;
  cg_field_distance: string;
  cg_field_dist_unit: string;
  cg_field_probability: string;
  cg_field_elevation: string;
  cg_field_band: string;
  cg_field_kp: string;
  cg_field_bz: string;
  cg_field_cloud: string;
  cg_field_moon: string;
  cg_field_preset: string;
  cg_field_location: string;
  cg_field_time: string;

  // ---- Preset slots (up to 8) --------------------------------------------
  [key: string]: unknown;
  pp_preset_1?: number;
  pp_bearing_1?: number;
  pp_width_1?: number;
  pp_name_1?: string;
  pp_preset_2?: number;
  pp_bearing_2?: number;
  pp_width_2?: number;
  pp_name_2?: string;
  pp_preset_3?: number;
  pp_bearing_3?: number;
  pp_width_3?: number;
  pp_name_3?: string;
  pp_preset_4?: number;
  pp_bearing_4?: number;
  pp_width_4?: number;
  pp_name_4?: string;
  pp_preset_5?: number;
  pp_bearing_5?: number;
  pp_width_5?: number;
  pp_name_5?: string;
  pp_preset_6?: number;
  pp_bearing_6?: number;
  pp_width_6?: number;
  pp_name_6?: string;
  pp_preset_7?: number;
  pp_bearing_7?: number;
  pp_width_7?: number;
  pp_name_7?: string;
  pp_preset_8?: number;
  pp_bearing_8?: number;
  pp_width_8?: number;
  pp_name_8?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,

  camera_ip: '127.0.0.1',
  camera_protocol: 'http',
  camera_port: 0,
  camera_user: 'root',
  camera_pass: '',
  use_cloud: false,
  cloud_url: '',
  device_access_token: '',
  ptz_channel: 1,

  // Tromsø — a latitude where the app earns its keep on an ordinary night.
  latitude: 69.6492,
  longitude: 18.9553,
  location_name: 'Tromsø, Norway',
  unit_system: 'metric',

  target_mode: 'presets',

  // Aurora sits poleward, so the sensible default reference is due north.
  ptz_ref_bearing: 0,
  ptz_pan_flip: false,
  ptz_tilt: 10,
  ptz_tilt_auto: true,
  ptz_tilt_offset: -3,
  ptz_zoom_min_pct: 0,
  ptz_zoom_max_pct: 0, // aurora wants the widest field available
  ptz_arc_left_deg: 120,
  ptz_arc_right_deg: 120,

  cs_view_count: 3,
  cs_home_url: '',
  cs_home_name: '',
  cs_view_1_url: '',
  cs_view_1_bearing: 315,
  cs_view_1_width: 60,
  cs_view_1_name: '',
  cs_view_2_url: '',
  cs_view_2_bearing: 0,
  cs_view_2_width: 60,
  cs_view_2_name: '',
  cs_view_3_url: '',
  cs_view_3_bearing: 45,
  cs_view_3_width: 60,
  cs_view_3_name: '',
  cs_view_4_url: '',
  cs_view_4_bearing: 90,
  cs_view_4_width: 60,
  cs_view_4_name: '',
  cs_view_5_url: '',
  cs_view_5_bearing: 270,
  cs_view_5_width: 60,
  cs_view_5_name: '',

  // Aurora lives in the northern half of the sky for most of the inhabited
  // world, so a 180° arc centred on north is a better default than full circle.
  coverage_deg: 180,
  center_bearing_deg: 0,
  custom_geometry: false,
  pp_count: 3,
  home_preset: 0,

  scan_radius_km: 1200,
  min_probability: 5,
  min_elevation_deg: 1,
  cluster_deg: 15,
  score_threshold: 0.05,
  red_aurora_enabled: true,

  dark_start_deg: -6,
  dark_full_deg: -15,
  moon_penalty: 0.4,
  ignore_darkness: false,

  cloud_enabled: true,
  cloud_probe_km: 120,
  om_api_key: '',

  surge_weight: 0.5,
  kp_fallback_threshold: 4,
  aurorawatch_enabled: false,
  kp_alert_threshold: 6,

  // OVATION regenerates every ~5 min; scanning faster only burns bandwidth.
  update_interval_min: 5,
  dwell_min: 3,
  hysteresis_deg: 12,
  switch_margin: 0.25,

  overlay_enabled: false,
  infoticker_service_id: 6,
  infoticker_template:
    'AURORA | {status} | {compass} {bearing}° | {probability}% | {elevation}° up | Kp {kp} | Bz {bz}',

  cg_enabled: false,
  cg_service_id: 1,
  cg_field_status: '',
  cg_field_bearing: '',
  cg_field_compass: '',
  cg_field_distance: '',
  cg_field_dist_unit: '',
  cg_field_probability: '',
  cg_field_elevation: '',
  cg_field_band: '',
  cg_field_kp: '',
  cg_field_bz: '',
  cg_field_cloud: '',
  cg_field_moon: '',
  cg_field_preset: '',
  cg_field_location: '',
  cg_field_time: '',
};

// Preset slots default to an even fan across the northern sky.
for (let i = 1; i <= 8; i++) {
  DEFAULT_SETTINGS[`pp_preset_${i}`] = 0;
  DEFAULT_SETTINGS[`pp_bearing_${i}`] = (270 + ((i - 1) * 180) / 3) % 360;
  DEFAULT_SETTINGS[`pp_width_${i}`] = 60;
  DEFAULT_SETTINGS[`pp_name_${i}`] = '';
}

const SETTINGS_FILENAME = 'settings.json';

export function loadSettings(persistentDataPath: string): Settings {
  const settingsPath = path.join(persistentDataPath, SETTINGS_FILENAME);
  try {
    const data = fs.readFileSync(settingsPath, 'utf8');
    return { ...DEFAULT_SETTINGS, ...JSON.parse(data) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(persistentDataPath: string, settings: Settings): void {
  const settingsPath = path.join(persistentDataPath, SETTINGS_FILENAME);
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    console.error(`Failed to save settings: ${err}`);
  }
}
