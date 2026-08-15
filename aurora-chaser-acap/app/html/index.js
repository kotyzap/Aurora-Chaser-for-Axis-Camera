/* Aurora Chaser settings UI */
'use strict';

// CamScripter proxies the microapp's HttpServer under this path. Bare relative
// paths hit the static-file route and return 400 — always use the proxy.
const PKG = 'aurora_chaser';
// Portable API base: works as a standalone ACAP (AXIS reverse proxy), as a
// CamScripter microapp, and in local dev — picked from the current URL.
const _isCamScripter = location.pathname.includes('/local/camscripter/');
const _isDirectPort = location.port === '32812';
const API_PREFIX = _isCamScripter
  ? `/local/camscripter/proxy/${PKG}`
  : _isDirectPort
    ? ''
    : `/local/${PKG}`;
const API = (ep) => `${API_PREFIX}/${ep}`;

const FIELDS = {
  bool: ['enabled', 'use_cloud', 'overlay_enabled', 'ptz_pan_flip', 'cg_enabled', 'custom_geometry',
         'red_aurora_enabled', 'ignore_darkness', 'cloud_enabled', 'aurorawatch_enabled', 'ptz_tilt_auto'],
  num: ['camera_port', 'ptz_channel', 'latitude', 'longitude', 'coverage_deg', 'center_bearing_deg',
        'home_preset', 'scan_radius_km', 'pp_count',
        'pp_preset_1', 'pp_preset_2', 'pp_preset_3', 'pp_preset_4', 'pp_preset_5', 'pp_preset_6', 'pp_preset_7', 'pp_preset_8',
        'pp_bearing_1', 'pp_bearing_2', 'pp_bearing_3', 'pp_bearing_4', 'pp_bearing_5', 'pp_bearing_6', 'pp_bearing_7', 'pp_bearing_8',
        'pp_width_1', 'pp_width_2', 'pp_width_3', 'pp_width_4', 'pp_width_5', 'pp_width_6', 'pp_width_7', 'pp_width_8',
        'min_probability', 'min_elevation_deg', 'cluster_deg', 'score_threshold',
        'dark_start_deg', 'dark_full_deg', 'moon_penalty', 'cloud_probe_km',
        'surge_weight', 'kp_fallback_threshold', 'kp_alert_threshold',
        'update_interval_min', 'dwell_min', 'hysteresis_deg',
        'switch_margin', 'infoticker_service_id', 'cs_view_count',
        'ptz_ref_bearing', 'ptz_tilt', 'ptz_tilt_offset', 'ptz_zoom_min_pct', 'ptz_zoom_max_pct',
        'ptz_arc_left_deg', 'ptz_arc_right_deg', 'cg_service_id',
        'cs_view_1_bearing', 'cs_view_2_bearing', 'cs_view_3_bearing', 'cs_view_4_bearing', 'cs_view_5_bearing',
        'cs_view_1_width', 'cs_view_2_width', 'cs_view_3_width', 'cs_view_4_width', 'cs_view_5_width'],
  str: ['camera_ip', 'camera_protocol', 'camera_user', 'camera_pass', 'cloud_url', 'device_access_token',
        'location_name', 'infoticker_template', 'target_mode', 'unit_system', 'om_api_key',
        'cs_home_url', 'cs_home_name',
        'cs_view_1_url', 'cs_view_2_url', 'cs_view_3_url', 'cs_view_4_url', 'cs_view_5_url',
        'cs_view_1_name', 'cs_view_2_name', 'cs_view_3_name', 'cs_view_4_name', 'cs_view_5_name',
        'cg_field_status', 'cg_field_bearing', 'cg_field_compass', 'cg_field_distance', 'cg_field_dist_unit',
        'cg_field_probability', 'cg_field_elevation', 'cg_field_band', 'cg_field_kp', 'cg_field_bz',
        'cg_field_cloud', 'cg_field_moon', 'cg_field_preset', 'cg_field_location', 'cg_field_time',
        'pp_name_1', 'pp_name_2', 'pp_name_3', 'pp_name_4', 'pp_name_5', 'pp_name_6', 'pp_name_7', 'pp_name_8'],
};

/* Quick-select locations chosen for aurora, not for offices.

   Grouped by how often the oval reaches them. "Under the oval" sites see aurora
   on ordinary quiet nights (Kp 1–3); "oval edge" needs a moderate storm; the
   mid-latitude group only lights up during severe storms, and then usually as a
   red glow low on the northern horizon rather than a curtain overhead. */
const LOCATIONS = [
  { g: 'Under the auroral oval (Kp 1–3 is enough)', items: [
    { n: 'Tromsø, NO',              lat: 69.6492, lon: 18.9553 },
    { n: 'Abisko, SE',              lat: 68.3494, lon: 18.8306 },
    { n: 'Alta, NO',                lat: 69.9689, lon: 23.2717 },
    { n: 'Kiruna, SE',              lat: 67.8558, lon: 20.2253 },
    { n: 'Rovaniemi, FI',           lat: 66.5039, lon: 25.7294 },
    { n: 'Sodankylä, FI',           lat: 67.4181, lon: 26.5906 },
    { n: 'Fairbanks, AK, US',       lat: 64.8378, lon: -147.7164 },
    { n: 'Yellowknife, NT, CA',     lat: 62.4540, lon: -114.3718 },
    { n: 'Whitehorse, YT, CA',      lat: 60.7212, lon: -135.0568 },
    { n: 'Longyearbyen, Svalbard',  lat: 78.2232, lon: 15.6469 },
    { n: 'Utqiagvik (Barrow), AK',  lat: 71.2906, lon: -156.7886 },
  ]},
  { g: 'Oval edge (needs Kp 4–5)', items: [
    { n: 'Reykjavík, IS',           lat: 64.1466, lon: -21.9426 },
    { n: 'Nuuk, GL',                lat: 64.1836, lon: -51.7214 },
    { n: 'Trondheim, NO',           lat: 63.4305, lon: 10.3951 },
    { n: 'Oulu, FI',                lat: 65.0121, lon: 25.4651 },
    { n: 'Murmansk, RU',            lat: 68.9585, lon: 33.0827 },
    { n: 'Anchorage, AK, US',       lat: 61.2181, lon: -149.9003 },
    { n: 'Churchill, MB, CA',       lat: 58.7684, lon: -94.1650 },
    { n: 'Lerwick, Shetland, UK',   lat: 60.1553, lon: -1.1494 },
    { n: 'Inverness, UK',           lat: 57.4778, lon: -4.2247 },
  ]},
  { g: 'Mid-latitude (severe storms only — mostly red 630 nm)', items: [
    { n: 'Prague, CZ',              lat: 50.0755, lon: 14.4378 },
    { n: 'CamStreamer HQ — Prague, CZ', lat: 50.0686, lon: 14.4030 },
    { n: 'Kraków, PL',              lat: 50.0647, lon: 19.9450 },
    { n: 'Berlin, DE',              lat: 52.5200, lon: 13.4050 },
    { n: 'Munich, DE',              lat: 48.1351, lon: 11.5820 },
    { n: 'Vienna, AT',              lat: 48.2082, lon: 16.3738 },
    { n: 'Copenhagen, DK',          lat: 55.6761, lon: 12.5683 },
    { n: 'Lund, SE',                lat: 55.7047, lon: 13.1910 },
    { n: 'London, UK',              lat: 51.5074, lon: -0.1278 },
    { n: 'Seattle, WA, US',         lat: 47.6062, lon: -122.3321 },
    { n: 'Minneapolis, MN, US',     lat: 44.9778, lon: -93.2650 },
  ]},
  { g: 'Southern hemisphere (aurora australis)', items: [
    { n: 'Hobart, TAS, AU',         lat: -42.8821, lon: 147.3272 },
    { n: 'Invercargill, NZ',        lat: -46.4132, lon: 168.3538 },
    { n: 'Dunedin, NZ',             lat: -45.8788, lon: 170.5028 },
    { n: 'Ushuaia, AR',             lat: -54.8019, lon: -68.3030 },
    { n: 'Mawson Station, AQ',      lat: -67.6027, lon: 62.8738 },
  ]},
];

const $ = (id) => document.getElementById(id);

// Units (display only; all internal math stays in km).
const KM_PER_MI = 1.60934;
let displayUnit = 'imperial';              // unit the scan-radius input currently shows
const toDispWith = (u, km) => u === 'metric' ? km : km / KM_PER_MI;
const fromDispWith = (u, v) => u === 'metric' ? v : v * KM_PER_MI;
const distUnit = () => displayUnit === 'metric' ? 'km' : 'mi';
const dispDist = (km) => (km == null ? null : (displayUnit === 'metric' ? km : km / KM_PER_MI));
// Canonical scan radius in km (input may hold miles).
function scanRadiusKm() { return Math.max(1, fromDispWith(displayUnit, num($('scan_radius_km').value)) || 1); }

// Distinct colors per sector (CamSwitcher views and PTZ presets, up to 8).
// Red is reserved for storm dots, so it's excluded here.
const CS_COLORS = ['#2563eb', '#e8590c', '#16a34a', '#9333ea', '#0891b2', '#db2777', '#ca8a04', '#4f46e5'];

// Build the 5 CamSwitcher view rows (fixed ids so load/collect work).
(function buildCsRows() {
  const wrap = document.getElementById('csViewRows');
  if (!wrap) return;
  let html = '';
  for (let i = 1; i <= 5; i++) {
    const col = CS_COLORS[i - 1];
    html += `<div class="csrow" data-slot="${i}" style="display:none;border-left-color:${col}">
      <span class="csswatch" style="background:${col}"></span>
      <div class="csbear"><label>View ${i} · °</label><input id="cs_view_${i}_bearing" type="number" min="0" max="359"></div>
      <div class="cswidth" style="display:none"><label>Width °</label><input id="cs_view_${i}_width" type="number" min="1" max="360"></div>
      <div><label>View ${i} — playlist</label>
        <select class="cspick" id="cs_view_${i}_pick" data-target="cs_view_${i}_url" data-name="cs_view_${i}_name" style="display:none"><option value="">— pick from camera —</option></select>
        <input class="csurl" id="cs_view_${i}_url" placeholder="pick above, or paste URL / playlist_name">
        <input type="hidden" id="cs_view_${i}_name"></div>
    </div>`;
  }
  wrap.innerHTML = html;
})();

// Build the 8 PTZ-preset assignment rows (same style as CamSwitcher).
(function buildPpRows() {
  const wrap = document.getElementById('ppRows');
  if (!wrap) return;
  let html = '';
  for (let i = 1; i <= 8; i++) {
    const col = CS_COLORS[(i - 1) % CS_COLORS.length];
    html += `<div class="csrow" data-slot="${i}" style="display:none;border-left-color:${col}">
      <span class="csswatch" style="background:${col}"></span>
      <div class="csbear"><label>Preset ${i} · °</label><input id="pp_bearing_${i}" type="number" min="0" max="359"></div>
      <div class="cswidth" style="display:none"><label>Width °</label><input id="pp_width_${i}" type="number" min="1" max="360"></div>
      <div><label>Slot ${i} — camera preset</label>
        <div style="display:flex;gap:8px;align-items:center">
          <select class="pppick" id="pp_pick_${i}" data-target="pp_preset_${i}" data-name="pp_name_${i}" style="flex:1;min-width:0"><option value="">— pick from camera —</option></select>
          <input class="csurl" id="pp_preset_${i}" type="number" min="0" title="Preset number" placeholder="#" style="flex:0 0 64px;text-align:center">
        </div>
        <input type="hidden" id="pp_name_${i}"></div>
    </div>`;
  }
  wrap.innerHTML = html;
})();
const msg = (t, kind) => { const m = $('msg'); m.textContent = t; m.style.color = kind === 'err' ? 'var(--danger)' : kind === 'ok' ? 'var(--ok)' : 'var(--muted)'; };

// ── Theme (light default, persisted) ────────────────────────────────────────
// Three themes, cycled in this order: dark (default) → night → light.
// Dark leads because this app is used after sunset by definition; night is the
// red-light mode that preserves dark adaptation; light exists for daytime setup.
// Hoisted deliberately as `var`: applyTheme() runs during module initialisation,
// well before initMap(), and any map function it calls must be able to ask "is
// the map up yet?" without touching a `let` that is still in its temporal dead
// zone. A TDZ throw here is silent-by-default and takes down every listener
// registered after it.
var mapInitialised = false;

const THEMES = ['dark', 'night', 'light'];
const THEME_LABEL = { dark: '🌙 Dark', night: '🔴 Night', light: '☀️ Light' };
let themeIdx = 0;

function applyTheme(t) {
  const theme = THEMES.includes(t) ? t : 'dark';
  themeIdx = THEMES.indexOf(theme);
  document.documentElement.setAttribute('data-theme', theme);
  // The picker shows all three states at once, so "current" is an aria-pressed
  // flag rather than a label you have to read to know where you are.
  const seg = $('themeSeg');
  if (seg) {
    seg.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.t === theme));
    });
  }
  try { localStorage.setItem('ac_theme', theme); } catch {}
  // Tiles and every drawn overlay are theme-dependent, so redraw rather than
  // leaving a light-mode basemap glowing under a night-mode interface.
  if (typeof retileMap === 'function') retileMap();
  if (mapInitialised && typeof updateMap === 'function') updateMap();
  if (typeof redrawOval === 'function') redrawOval();
}

// Kept for keyboard/API callers, but the picker sets the theme directly.
function cycleTheme() {
  applyTheme(THEMES[(themeIdx + 1) % THEMES.length]);
}
if ($('themeSeg')) {
  $('themeSeg').querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => applyTheme(b.dataset.t));
  });
}
// Restore the operator's choice; default dark, because this app is used at night
// by definition and a white flash at 2 a.m. costs twenty minutes of dark adaptation.
applyTheme((() => { try { return localStorage.getItem('ac_theme') || 'dark'; } catch { return 'dark'; } })());

// ── Quick-select location dropdown ───────────────────────────────────────────
(function buildLocationPicker() {
  const sel = $('location_preset');
  LOCATIONS.forEach((grp) => {
    const og = document.createElement('optgroup');
    og.label = grp.g;
    grp.items.forEach((it) => {
      const o = document.createElement('option');
      o.value = `${it.lat},${it.lon}`;
      o.textContent = it.n;
      o.dataset.name = it.n;
      og.appendChild(o);
    });
    sel.appendChild(og);
  });
  sel.addEventListener('change', () => {
    if (!sel.value) return;
    const [lat, lon] = sel.value.split(',');
    $('latitude').value = lat;
    $('longitude').value = lon;
    const opt = sel.options[sel.selectedIndex];
    // Strip the "AEC — " / "CamStreamer … — " prefix for a clean overlay name.
    $('location_name').value = (opt.dataset.name || '').replace(/^.*?—\s*/, '').trim() || opt.dataset.name;
    refreshDerived();
  });
})();

/** Mark the dropdown as matching the current lat/lon, else reset to placeholder. */
function syncLocationPicker() {
  const sel = $('location_preset');
  const lat = Number($('latitude').value).toFixed(4);
  const lon = Number($('longitude').value).toFixed(4);
  let match = '';
  for (const o of sel.options) {
    if (!o.value) continue;
    const [a, b] = o.value.split(',');
    if (Number(a).toFixed(4) === lat && Number(b).toFixed(4) === lon) { match = o.value; break; }
  }
  sel.value = match;
}

// ── Load / collect ──────────────────────────────────────────────────────────
function fill(s) {
  FIELDS.bool.forEach((k) => { if ($(k)) $(k).checked = !!s[k]; });
  FIELDS.num.forEach((k) => { if ($(k)) $(k).value = s[k] ?? ''; });
  FIELDS.str.forEach((k) => { if ($(k)) $(k).value = s[k] ?? ''; });
  // Port 0 means "auto" — leave the box blank so the placeholder shows.
  if ($('camera_port') && (!s.camera_port || Number(s.camera_port) === 0)) $('camera_port').value = '';
  if ($('camera_protocol') && !s.camera_protocol) $('camera_protocol').value = 'http';
  // Show scan radius (stored in km) in the chosen display unit.
  displayUnit = s.unit_system === 'imperial' ? 'imperial' : 'metric';
  if ($('unit_system')) $('unit_system').value = displayUnit;
  if ($('scan_radius_km')) $('scan_radius_km').value = Math.round(toDispWith(displayUnit, Number(s.scan_radius_km) || 0));
  updateUnitLabels();
  syncModeSeg();
  syncLocationPicker();
  syncPortHint();
  refreshDerived();
}
// Accept both "." and "," decimal separators (CZ/EU locale types comma).
const num = (v) => {
  const s = String(v).trim().replace(',', '.');
  if (s === '') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};
function collect() {
  const out = {};
  // Null-guarded, exactly like fill(). A FIELDS entry whose input does not exist
  // — because a card was removed, or a setting was added to the list before its
  // input was — would otherwise throw here and take Save down with it. The whole
  // form then refuses to save with "Cannot read properties of null", which names
  // neither the field nor the cause. Skipping the key instead means the backend
  // keeps its existing value for it (settings.cgi merges onto the stored object).
  FIELDS.bool.forEach((k) => { const el = $(k); if (el) out[k] = el.checked; });
  FIELDS.num.forEach((k) => { const el = $(k); if (el) out[k] = num(el.value); });
  FIELDS.str.forEach((k) => { const el = $(k); if (el) out[k] = el.value; });
  // Always store scan radius in km regardless of the displayed unit.
  out.scan_radius_km = Math.round(scanRadiusKm());
  return out;
}

function updateUnitLabels() {
  if ($('radiusLabel')) $('radiusLabel').textContent = `Search radius (${distUnit()})`;
}

// Switching units converts the value already typed in the radius box.
function onUnitChange() {
  const newU = $('unit_system').value === 'imperial' ? 'imperial' : 'metric';
  const km = fromDispWith(displayUnit, num($('scan_radius_km').value)); // interpret with OLD unit
  displayUnit = newU;
  $('scan_radius_km').value = Math.round(toDispWith(newU, km));
  updateUnitLabels();
  refreshDerived();
  saveDraft();
}

// ── Draft autosave (survives accidental page refresh) ────────────────────────
const DRAFT_KEY = 'ac_draft';
let draftReady = false; // don't autosave until the form is first populated
function saveDraft() {
  if (!draftReady) return;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(collect())); } catch {}
}
function readDraft() {
  try { const d = localStorage.getItem(DRAFT_KEY); return d ? JSON.parse(d) : null; } catch { return null; }
}
function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch {}
}

// Cache the lists fetched from the camera (view areas/presets, CamSwitcher
// playlists) so a page refresh re-shows them without forcing a re-fetch. These
// are just the option lists — the chosen values live in the saved settings.
const LIST_CACHE_KEY = 'sc_lists';
function cacheLists(patch) {
  try {
    const cur = JSON.parse(localStorage.getItem(LIST_CACHE_KEY) || '{}');
    localStorage.setItem(LIST_CACHE_KEY, JSON.stringify({ ...cur, ...patch }));
  } catch {}
}
function readLists() {
  try { return JSON.parse(localStorage.getItem(LIST_CACHE_KEY) || '{}'); } catch { return {}; }
}

async function fetchSettingsWithRetry(tries = 12, delayMs = 1000) {
  // After "Save & restart" the CamScripter proxy returns 500 for ~1s while the
  // app relaunches. Retry so a refresh during that window doesn't blank the form.
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(API('settings.cgi'), { cache: 'no-store' });
      if (r.ok) return await r.json();
    } catch {}
    if (i < tries - 1) {
      if (i === 0) msg('App is starting up…');
      await new Promise((res) => setTimeout(res, delayMs));
    }
  }
  throw new Error('settings unavailable');
}

async function load() {
  let saved = null;
  try { saved = await fetchSettingsWithRetry(); }
  catch (e) { msg('Load failed (using last local draft): ' + e, 'err'); }

  const draft = readDraft();
  if (draft) {
    // Restore in-progress edits the user hadn't saved yet (e.g. after refresh).
    fill({ ...(saved || {}), ...draft });
    msg('Restored your unsaved changes. Reload to discard.', 'warn');
  } else if (saved) {
    fill(saved);
    msg('Settings loaded.', 'ok');
  }
  restoreCachedLists();
  draftReady = true;
}

// Re-show the last-fetched camera lists (view areas/presets, CamSwitcher
// playlists) after a refresh, without overwriting saved selections.
function restoreCachedLists() {
  const c = readLists();
  try {
    if (Array.isArray(c.viewAreas) && c.viewAreas.length) renderViewAreas(c.viewAreas, false);
    if (Array.isArray(c.playlists) && c.playlists.length) { csPlaylists = c.playlists; populatePlaylistPickers(); }
    // Pre-select each picker to match the saved value so the dropdowns reflect
    // the current assignment (not just the hidden value/url fields).
    for (let i = 1; i <= 8; i++) { const pk = $(`pp_pick_${i}`), v = $(`pp_preset_${i}`); if (pk && v) pk.value = String(v.value || ''); }
    for (let i = 1; i <= 5; i++) { const pk = $(`cs_view_${i}_pick`), u = $(`cs_view_${i}_url`); if (pk && u) pk.value = String(u.value || ''); }
  } catch {}
}

// Reload button = discard the draft and pull the saved settings from the camera.
async function discardAndReload() {
  clearDraft();
  draftReady = false;
  try {
    const saved = await (await fetch(API('settings.cgi'))).json();
    fill(saved);
    msg('Reverted to saved settings.', 'ok');
  } catch (e) { msg('Reload failed: ' + e, 'err'); }
  draftReady = true;
}

async function save() {
  try {
    msg('Saving…');
    const r = await fetch(API('settings.cgi'), { method: 'POST', body: JSON.stringify(collect()) });
    const j = await r.json();
    if (j.ok) { clearDraft(); msg('Saved — app is restarting.', 'ok'); }
    else msg('Save error: ' + (j.error || '?'), 'err');
  } catch (e) { msg('Save failed: ' + e, 'err'); }
}

// ── Derived preview (preset map + compass) ───────────────────────────────────
const norm360 = (d) => ((d % 360) + 360) % 360;
const COMPASS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const compass = (deg) => COMPASS[Math.round(norm360(deg) / 22.5) % 16];

const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;
const EARTH_R = 6371;
function destPoint(lat, lon, bearingDeg, distKm) {
  const ang = distKm / EARTH_R, br = toRad(bearingDeg), la1 = toRad(lat), lo1 = toRad(lon);
  const la2 = Math.asin(Math.sin(la1) * Math.cos(ang) + Math.cos(la1) * Math.sin(ang) * Math.cos(br));
  const lo2 = lo1 + Math.atan2(Math.sin(br) * Math.sin(ang) * Math.cos(la1), Math.cos(ang) - Math.sin(la1) * Math.sin(la2));
  return [toDeg(la2), ((toDeg(lo2) + 540) % 360) - 180];
}

let presetNamesByNo = {};   // fetched PTZ preset names keyed by preset number
function isViewAreaMode() { return $('target_mode').value === 'camswitcher'; }
function customGeom() { return !!($('custom_geometry') && $('custom_geometry').checked); }
function fovWidth(v) { const w = num(v); return (!isFinite(w) || w <= 0) ? 40 : Math.max(1, Math.min(360, w)); }
function csViewCount() { return Math.max(1, Math.min(5, num($('cs_view_count').value) || 1)); }

/** Configured CamSwitcher views with a URL: [{name, bearing, color, slot}].
 *  360° → explicit bearings; 180° → even tiling across the arc by order. */
function csViews() {
  const n = csViewCount();
  const arc180 = !customGeom() && num($('coverage_deg').value) === 180;
  const active = [];
  for (let i = 1; i <= n; i++) {
    const url = $(`cs_view_${i}_url`) ? $(`cs_view_${i}_url`).value : '';
    const name = String(url).replace(/.*playlist_name=/, '').trim();
    if (name) active.push({ name, slot: i });
  }
  const cnt = active.length || 1;
  return active.map((a, idx) => {
    const nm = $(`cs_view_${a.slot}_name`) ? $(`cs_view_${a.slot}_name`).value.trim() : '';
    return {
      name: nm || a.name,
      slot: a.slot,
      color: CS_COLORS[a.slot - 1],
      bearing: arc180 ? presetCenter(idx, cnt) : norm360(num($(`cs_view_${a.slot}_bearing`).value)),
      width: fovWidth($(`cs_view_${a.slot}_width`) ? $(`cs_view_${a.slot}_width`).value : 40),
    };
  });
}
function ppCount() { return Math.max(1, Math.min(8, num($('pp_count').value) || 1)); }
/** Configured PTZ presets with a preset number: [{presetNo, name, bearing, color, slot}]. */
function ppViews() {
  const arc180 = !customGeom() && num($('coverage_deg').value) === 180;
  const n = ppCount();
  const active = [];
  for (let i = 1; i <= n; i++) {
    const no = num($(`pp_preset_${i}`).value);
    if (!no) continue;
    active.push({ slot: i, no, name: $(`pp_name_${i}`) ? $(`pp_name_${i}`).value.trim() : '' });
  }
  const cnt = active.length || 1;
  return active.map((a, idx) => ({
    presetNo: a.no, name: a.name || String(a.no), title: a.name,
    slot: a.slot, color: CS_COLORS[(a.slot - 1) % CS_COLORS.length],
    bearing: arc180 ? presetCenter(idx, cnt) : norm360(num($(`pp_bearing_${a.slot}`).value)),
    width: fovWidth($(`pp_width_${a.slot}`) ? $(`pp_width_${a.slot}`).value : 40),
  }));
}
function sectorCount() {
  if (isViewAreaMode()) return Math.max(1, csViews().length);
  if (isPtzTrackMode()) return 1;
  return Math.max(1, ppViews().length);
}
function presetCenter(i, n) {
  if (n == null) n = sectorCount();
  const coverage = num($('coverage_deg').value) === 180 ? 180 : 360;
  const center = norm360(num($('center_bearing_deg').value));
  if (coverage === 360) return norm360(center + (i * 360) / n);
  return norm360((center - 90) + ((i + 0.5) * 180) / n);
}
/** [{name, title, bearing, color}] per sector. */
function sectorViews() {
  if (isViewAreaMode()) return csViews().map((v) => ({ ...v, title: v.name }));
  if (isPtzTrackMode()) return [];   // continuous tracking — no fixed sectors
  return ppViews();
}

function isPtzTrackMode() { return $('target_mode').value === 'ptztrack'; }

// Camera protocol/port helper text: show the effective port and cert note.
function syncPortHint() {
  const https = ($('camera_protocol').value || 'http') === 'https';
  const p = num($('camera_port').value) || 0;
  const eff = p > 0 ? p : (https ? 443 : 80);
  const el = $('portHint');
  if (el) el.textContent = `→ port ${eff}` + (https ? ' · untrusted certs OK' : '');
}
['camera_protocol', 'camera_port'].forEach((k) => {
  const el = $(k);
  if (el) el.addEventListener('input', () => { syncPortHint(); saveDraft && saveDraft(); });
});

// Segmented control for targeting mode (replaces the dropdown).
function syncModeSeg() {
  const v = $('target_mode').value || 'camswitcher';
  document.querySelectorAll('#modeSeg .seg').forEach((b) => b.classList.toggle('active', b.dataset.val === v));
}
document.getElementById('modeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('.seg');
  if (!b) return;
  $('target_mode').value = b.dataset.val;
  syncModeSeg();
  refreshDerived();
  saveDraft();
});

function refreshDerived() {
  const va = isViewAreaMode();
  const ptz = isPtzTrackMode();
  const presets = !va && !ptz;
  // Toggle mode-specific controls.
  $('viewareaModeBox').style.display = va ? 'block' : 'none';
  $('ptzModeBox').style.display = ptz ? 'block' : 'none';
  $('ptzPresetBox').style.display = presets ? 'block' : 'none';
  const custom = customGeom();
  // Custom geometry overrides the 180° even-tiling: always show bearing + width.
  const arc180 = !custom && Number($('coverage_deg').value) === 180;
  // Show only as many rows as selected. Hide the bearing input in 180° even-tiling
  // mode; show bearing + width when custom geometry is on.
  function layoutRows(sel, cnt) {
    document.querySelectorAll(sel).forEach((row) => {
      row.style.display = Number(row.dataset.slot) <= cnt ? 'grid' : 'none';
      const bear = row.querySelector('.csbear');
      const wide = row.querySelector('.cswidth');
      if (bear) bear.style.display = arc180 ? 'none' : 'block';
      if (wide) wide.style.display = custom ? 'block' : 'none';
      row.style.gridTemplateColumns = arc180 ? 'auto 1fr'
        : custom ? 'auto 78px 78px 1fr' : 'auto 78px 1fr';
    });
  }
  if (va) layoutRows('#csViewRows .csrow', csViewCount());
  if (presets) layoutRows('#ppRows .csrow', ppCount());

  // Auto tilt makes the fixed-tilt box meaningless, so dim it rather than
  // leaving two contradictory-looking controls both active.
  const autoTilt = $('ptz_tilt_auto') ? $('ptz_tilt_auto').checked : false;
  const tiltBox = $('ptz_tilt') ? $('ptz_tilt').closest('div') : null;
  if (tiltBox) { tiltBox.style.opacity = autoTilt ? '0.45' : '1'; }
  if ($('ptz_tilt')) $('ptz_tilt').disabled = autoTilt;
  const offBox = $('ptz_tilt_offset') ? $('ptz_tilt_offset').closest('.row') : null;
  if (offBox) offBox.style.display = autoTilt ? 'grid' : 'none';

  const coverage = Number($('coverage_deg').value) === 180 ? 180 : 360;
  $('centerLabel').textContent = coverage === 360 ? 'North offset (°)' : 'Arc center bearing (°)';
  if (ptz) {
    const L = Math.max(0, Math.min(180, num($('ptz_arc_left_deg').value)));
    const R = Math.max(0, Math.min(180, num($('ptz_arc_right_deg').value)));
    $('coverageHint').textContent = (L + R >= 360)
      ? 'PTZ tracking: full 360° — the camera pans to any aurora bearing and tilts to its computed elevation.'
      : `PTZ tracking: pans up to ${L}° left and ${R}° right of its pan-0 bearing (set under PTZ tracking). Aurora outside this reach is ignored. The "Preset coverage" arc settings below are not used in this mode.`;
  } else if (custom) {
    $('coverageHint').textContent = va
      ? 'Custom geometry: each view uses its own bearing & width. A target is followed only if it falls inside some view’s width; the nearest-facing view wins. Coverage/north-offset above are ignored.'
      : 'Custom geometry: each preset uses its own bearing & width. A target is followed only if it falls inside some preset’s width; the nearest-facing preset wins. Coverage/north-offset above are ignored.';
  } else if (va) {
    $('coverageHint').textContent = coverage === 360
      ? 'Each view is placed at its own bearing; the aurora picks the nearest view.'
      : 'Views tile the 180° arc evenly by order (e.g. 2 views = two 90° halves). Set the arc-center bearing to the middle of where your cameras look.';
  } else {
    $('coverageHint').textContent = coverage === 360
      ? 'Presets are spread evenly around the full circle, starting at the north offset.'
      : 'Presets cover a 180° arc centered on the arc-center bearing (center ± 90°). Targets outside the arc are ignored. For aurora this arc normally wants to be centred on north.';
  }
  // Dim the coverage controls while custom geometry is active (they're unused then).
  const covBox = $('coverage_deg') ? $('coverage_deg').closest('.row') : null;
  if (covBox) { covBox.style.opacity = custom ? '0.45' : '1'; covBox.style.pointerEvents = custom ? 'none' : 'auto'; }

  const sv = sectorViews();
  const wcol = custom ? '<th>Width</th>' : '';
  $('presetTable').querySelector('thead').innerHTML =
    va ? `<tr><th>View (playlist)</th><th>Bearing</th>${wcol}<th>Direction</th></tr>`
       : `<tr><th>Preset</th><th>Bearing</th>${wcol}<th>Direction</th></tr>`;
  const tb = $('presetTable').querySelector('tbody');
  tb.innerHTML = '';
  const centers = [];
  const labels = [];
  sv.forEach((v) => {
    centers.push(v.bearing);
    labels.push(va ? `V${v.slot}` : String(v.presetNo));
    const dot = v.color ? `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${v.color};margin-right:6px;vertical-align:middle"></span>` : '';
    const label = va
      ? `${dot}V${v.slot} · ${(v.name || '—').slice(0, 14)}`
      : `${dot}#${v.presetNo}${v.title ? ' · ' + v.title.slice(0, 14) : ''}`;
    const wcell = custom ? `<td>${Math.round(fovWidth(v.width))}°</td>` : '';
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${label}</td><td>${Math.round(v.bearing)}°</td>${wcell}<td>${compass(v.bearing)}</td>`;
    tb.appendChild(tr);
  });
  // No probe grid to cost out any more: OVATION arrives pre-sampled as one
  // global fetch, so the only per-scan cost is the (much smaller) cloud query.
  drawCompass(centers, 1);
  updateMap();
  saveDraft(); // capture programmatic changes (location picker, view-area apply)
}

function drawCompass(centers, base) {
  const cv = $('compass'); const ctx = cv.getContext('2d');
  const W = cv.width, cx = W / 2, cy = W / 2, R = W / 2 - 26;
  const css = getComputedStyle(document.documentElement);
  const col = (v) => css.getPropertyValue(v).trim();
  ctx.clearRect(0, 0, W, W);
  // ring
  ctx.strokeStyle = col('--border'); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  // cardinal labels
  ctx.fillStyle = col('--muted'); ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  [['N',0],['E',90],['S',180],['W',270]].forEach(([t, b]) => {
    const a = (b - 90) * Math.PI / 180;
    ctx.fillText(t, cx + Math.cos(a) * (R + 14), cy + Math.sin(a) * (R + 14));
  });
  // preset spokes
  centers.forEach((c, i) => {
    const a = (c - 90) * Math.PI / 180;
    ctx.strokeStyle = col('--accent'); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
    ctx.fillStyle = col('--accent');
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif';
    ctx.fillText(String(base + i), cx + Math.cos(a) * R, cy + Math.sin(a) * R);
  });
}

// Inputs whose value changes the derived layout (sectors, map, compass).
// Guarded with a null check: the aurora build dropped several storm-era inputs
// (probe rings, samples per ring), and an unguarded $(k) here throws during
// module evaluation, which silently kills every listener registered after it —
// the page then loads looking fine but nothing responds.
['coverage_deg','center_bearing_deg','min_probability','min_elevation_deg','cluster_deg',
 'target_mode','cs_view_count','cs_home_url','update_interval_min','ptz_ref_bearing','ptz_arc_left_deg','ptz_arc_right_deg','pp_count','custom_geometry','ptz_tilt_auto']
  .forEach((k) => { const el = $(k); if (el) el.addEventListener('input', refreshDerived); });
$('custom_geometry').addEventListener('change', () => { refreshDerived(); saveDraft(); });
if ($('ptz_tilt_auto')) $('ptz_tilt_auto').addEventListener('change', () => { refreshDerived(); saveDraft(); });
// PTZ-preset rows → refresh on edit, and capture preset nice name on pick.
$('ppRows').addEventListener('input', () => { refreshDerived(); saveDraft(); });
$('ppRows').addEventListener('change', (e) => {
  const sel = e.target.closest('.pppick');
  if (!sel) return;
  const t = $(sel.dataset.target), nm = $(sel.dataset.name);
  if (t && sel.value) { t.value = sel.value; if (nm) nm.value = sel.options[sel.selectedIndex].dataset.nice || ''; refreshDerived(); saveDraft(); }
});
$('fetchPresetsBtn2').addEventListener('click', fetchPresets);

// PTZ tracking: read the camera's current pan/tilt/zoom and show it.
$('readPtzBtn').addEventListener('click', async () => {
  const c = connSettings(); c.ptz_channel = num($('ptz_channel').value) || 1;
  $('ptzPosMsg').textContent = 'Reading…';
  try {
    const r = await fetch(API('ptzpos.cgi'), { method: 'POST', body: JSON.stringify(c) });
    const j = await r.json();
    if (!j.ok) { $('ptzPosMsg').textContent = '✗ ' + (j.error || 'failed'); return; }
    const p = j.position || {};
    $('ptzPosMsg').textContent = `current: pan ${p.pan ?? '?'}° · tilt ${p.tilt ?? '?'}° · zoom ${p.zoom ?? '?'}`;
  } catch (e) { $('ptzPosMsg').textContent = '✗ ' + e; }
});
// Dynamically-built CamSwitcher view inputs → refresh on edit (event delegation).
$('csViewRows').addEventListener('input', () => { refreshDerived(); saveDraft(); });
['latitude','longitude'].forEach((k) => $(k).addEventListener('input', () => { syncLocationPicker(); updateMap(); }));

// ── Leaflet map (free OSM tiles + optional RainViewer storm radar) ────────────
let map = null, mapLayers = [], radarLayer = null, mapReady = false, stormLayers = [];

/** Plot the top storm cells as red dots. The active/selected one gets a ring.
 *  In manual mode, clicking a dot locks the camera to that direction. */
function updateAuroraMarkers(spots, activeBearing, manualOn) {
  if (!mapReady || !map) return;
  stormLayers.forEach((l) => map.removeLayer(l));
  stormLayers = [];
  if (!Array.isArray(spots) || !spots.length) return;
  const camLat = num($('latitude').value), camLon = num($('longitude').value);
  const maxScore = Math.max(...spots.map((s) => Number(s.score) || 0), 0.001);
  // The dot to emphasise: the bearing the camera is actually following (manual
  // lock or the auto-chosen cell), falling back to the strongest.
  const hiBearing = activeBearing != null ? activeBearing : (spots[0] && spots[0].bearing);

  spots.forEach((s) => {
    // Absolute lat/lon is preferred so dots stay put regardless of which quick-
    // select city is showing in the form.
    const p = (s.lat != null && s.lon != null)
      ? { lat: s.lat, lng: s.lon }
      : destPoint(camLat, camLon, Number(s.bearing), Number(s.distance) || 0);
    const isActive = hiBearing != null && Math.abs(((s.bearing - hiBearing + 540) % 360) - 180) < 8;

    // Colour carries real information here rather than just source: green =
    // the 557.7 nm curtain is above the horizon; red = only the 630 nm top is,
    // which is the mid-latitude storm signature and looks completely different
    // through a lens.
    const red = s.band === 'red';
    const col = red ? '#ef4444' : '#22c55e';
    const glow = red ? '239,68,68' : '34,197,94';
    const base = 11 + Math.round(10 * ((Number(s.score) || 0) / maxScore));
    const size = isActive ? base + 9 : base;
    // Band is encoded twice over: hue AND shape. Night mode pushes the whole map
    // through a red filter to protect dark adaptation, which flattens green and
    // red to the same tone — a filled disc (green curtain) versus a hollow ring
    // (red top only) still reads at a glance, and it helps colour-blind
    // operators in every theme.
    const fill = red ? 'transparent' : col;
    const rim = red ? Math.max(3, Math.round(size / 4)) : (isActive ? 3 : 1);
    const rimCol = isActive ? '#fff' : (red ? col : '#fff');
    const inner = isActive
      ? `<div class="aurora-active" style="background:${fill};border:${red ? rim + 'px solid ' + col : '3px solid #fff'};box-shadow:${red ? '0 0 0 2px #fff, 0 0 8px rgba(' + glow + ',.9)' : 'none'};border-radius:50%;width:${size}px;height:${size}px;box-sizing:border-box;cursor:${manualOn ? 'pointer' : 'default'}"></div>`
      : `<div style="background:${fill};border:${rim}px solid ${rimCol};opacity:.85;border-radius:50%;width:${size}px;height:${size}px;box-sizing:border-box;cursor:${manualOn ? 'pointer' : 'default'};box-shadow:0 0 5px rgba(${glow},.7)"></div>`;

    const lines = [
      `${red ? '🔴 RED 630 nm (high top)' : '🟢 GREEN 557.7 nm (curtain)'}`,
      `${Math.round(s.bearing)}° ${compass(s.bearing)} · ${s.distance == null ? '—' : Math.round(dispDist(s.distance)) + ' ' + distUnit()}`,
      `${Math.round(Number(s.probability) || 0)}% probability · ${(Number(s.elevation) || 0).toFixed(0)}° above horizon`,
      `score ${(Number(s.score) || 0).toFixed(3)}${isActive ? ' · FOLLOWING' : ''}`,
    ];
    if (s.note) lines.push(`<i>${s.note}</i>`);
    if (manualOn) lines.push('click to lock');

    const m = L.marker(p, {
      riseOnHover: true, zIndexOffset: isActive ? 1000 : 0,
      icon: L.divIcon({ className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], html: inner }),
    }).addTo(map).bindTooltip(lines.join('<br>'), { direction: 'top', opacity: 0.95 });
    if (manualOn) m.on('click', () => setManual(true, s.bearing));
    stormLayers.push(m);
  });
}

// Set manual mode / locked bearing on the backend, then refresh.
async function setManual(mode, bearing) {
  try {
    const body = {};
    if (mode != null) body.mode = mode;
    if (bearing !== undefined) body.bearing = bearing;
    await fetch(API('manual.cgi'), { method: 'POST', body: JSON.stringify(body) });
    setTimeout(poll, 600);
  } catch (e) { msg('Manual mode failed: ' + e, 'err'); }
}
const hasLeaflet = typeof L !== 'undefined';

// Basemap per theme. CARTO's dark plate is the right base at night: light mode
// tiles under a dark interface are a lantern pointed at the operator, and the
// aurora overlay's alpha ramp is unreadable over pale roads and coastlines.
// Night mode reuses the dark tiles and pushes them into red via a CSS filter on
// .leaflet-tile-pane, so there is no third tile fetch.
const TILE_SETS = {
  light: { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
           attr: '© OpenStreetMap', maxZoom: 19 },
  dark:  { url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
           attr: '© OpenStreetMap, © CARTO', maxZoom: 20, subdomains: 'abcd' },
};
function tileSetForTheme() {
  const t = document.documentElement.getAttribute('data-theme');
  return (t === 'dark' || t === 'night') ? TILE_SETS.dark : TILE_SETS.light;
}

let baseTiles = null;
function retileMap() {
  if (!mapInitialised || !mapReady || !map) return;
  const set = tileSetForTheme();
  if (baseTiles && baseTiles._acapUrl === set.url) return; // already correct
  if (baseTiles) map.removeLayer(baseTiles);
  baseTiles = L.tileLayer(set.url, {
    maxZoom: set.maxZoom, attribution: set.attr, subdomains: set.subdomains || 'abc',
  });
  baseTiles._acapUrl = set.url;
  baseTiles.addTo(map);
  baseTiles.bringToBack();
}

function initMap() {
  if (!hasLeaflet) {
    // Leaflet is vendored now, so this should not happen — but if the asset
    // failed to load, the canvas compass still gives the operator a bearing.
    $('compassFallback').style.display = 'flex';
    $('map').style.display = 'none';
    return;
  }
  const lat = num($('latitude').value) || 50.0755;
  const lon = num($('longitude').value) || 14.4378;
  // Zoom 5 rather than 9: the oval is a continental-scale feature and the
  // horizon rings are ~1200-1700 km across, so a city-level view shows neither.
  map = L.map('map', { zoomControl: true, attributionControl: true }).setView([lat, lon], 5);
  mapReady = true;
  mapInitialised = true;
  retileMap();
  initOvalLayer();
  updateMap();
  if ($('radar_toggle') && $('radar_toggle').checked) toggleRadar(true);
  if ($('oval_toggle') && $('oval_toggle').checked) refreshOval();
}


// ── Aurora oval overlay ─────────────────────────────────────────────────────
//
// ovation.cgi hands back the raw OVATION cells near the camera — the same grid
// the app aims by, so what you see is what it decided from, not a prettier
// separate feed.
//
// Drawing is done on ONE canvas rather than as Leaflet vectors. A moderate
// storm puts a couple of thousand cells in range; that many L.rectangle objects
// makes panning visibly stutter on the modest CPU behind a camera's web UI,
// while a single canvas redraw stays smooth.
let ovalCells = [];        // [[lat, lon, prob], …]
let ovalValidAt = null;
let ovalCanvas = null;
let ovalCtx = null;
let ovalLayer = null;

// Probability → colour. Deliberately a single ordered ramp from faint green to
// red, NOT the green/red band pair used for the target dots: those two encode
// emission height, and reusing the same hues for probability would make an
// intense cell look like a red-band cell. Ordered ramps also survive the night
// theme's red filter as a brightness gradient, which a categorical pair does not.
// Alpha stays low on purpose. The oval is context for the decision, not the
// subject of the map: at high opacity it buries the coastline the operator uses
// to judge where the arc actually is, and a 90% cell then looks identical to a
// 40% one because both read as solid colour.
const OVAL_STOPS = [
  [  5,   0, 255, 150, 0.07],
  [ 20,   0, 245, 140, 0.20],
  [ 40, 150, 245,  70, 0.31],
  [ 60, 255, 200,  50, 0.40],
  [ 80, 255, 120,  60, 0.48],
  [100, 255,  60,  60, 0.56],
];
function ovalColor(p) {
  let lo = OVAL_STOPS[0], hi = OVAL_STOPS[OVAL_STOPS.length - 1];
  for (let i = 0; i < OVAL_STOPS.length - 1; i++) {
    if (p >= OVAL_STOPS[i][0] && p <= OVAL_STOPS[i + 1][0]) { lo = OVAL_STOPS[i]; hi = OVAL_STOPS[i + 1]; break; }
  }
  const span = hi[0] - lo[0] || 1;
  const f = Math.max(0, Math.min(1, (p - lo[0]) / span));
  const mix = (a, b) => Math.round(a + (b - a) * f);
  return `rgba(${mix(lo[1], hi[1])},${mix(lo[2], hi[2])},${mix(lo[3], hi[3])},${(lo[4] + (hi[4] - lo[4]) * f).toFixed(3)})`;
}

function initOvalLayer() {
  if (!mapInitialised || !mapReady || !map || ovalLayer) return;
  const pane = map.createPane('auroraOval');
  // Above tiles, below the wedges/markers so the camera geometry stays readable.
  pane.style.zIndex = 350;
  pane.style.pointerEvents = 'none';
  ovalCanvas = document.createElement('canvas');
  ovalCanvas.style.position = 'absolute';
  // One GPU-composited blur over the finished canvas — far cheaper than a
  // per-draw ctx.filter, and it turns the 1° lattice into a soft band.
  ovalCanvas.style.filter = 'blur(3px)';
  pane.appendChild(ovalCanvas);
  ovalCtx = ovalCanvas.getContext('2d');
  ovalLayer = pane;
  map.on('moveend zoomend resize', redrawOval);
  // Hide mid-gesture: the canvas is positioned in container pixels, so leaving
  // it painted during a zoom animation slides the oval away from the ground.
  map.on('zoomstart movestart', () => { if (ovalCanvas) ovalCanvas.style.opacity = '0'; });
  redrawOval();
}

function redrawOval() {
  if (!mapInitialised || !mapReady || !map || !ovalCanvas || !ovalCtx) return;
  const size = map.getSize();
  if (ovalCanvas.width !== size.x || ovalCanvas.height !== size.y) {
    ovalCanvas.width = size.x; ovalCanvas.height = size.y;
  }
  // Pin the canvas to the map origin so it tracks pans.
  const origin = map.containerPointToLayerPoint([0, 0]);
  L.DomUtil.setPosition(ovalCanvas, origin);
  ovalCanvas.style.opacity = '1';

  ovalCtx.clearRect(0, 0, ovalCanvas.width, ovalCanvas.height);
  const show = !$('oval_toggle') || $('oval_toggle').checked;
  if (!show || !ovalCells.length) return;

  // Cell edges are SNAPPED TO INTEGER PIXELS and drawn with plain source-over.
  //
  // The obvious approaches both fail visibly. Additive blending ('lighter') plus
  // a 1 px overlap to close seams makes every shared edge draw twice, so the
  // grid shows up as a bright lattice over the whole oval. Fractional rects with
  // no overlap leave antialiased hairline gaps instead. Rounding both corners
  // means neighbouring cells land on exactly the same boundary: no double-draw,
  // no gap. The CSS blur on the canvas then dissolves what is left of the grid
  // into something that reads like emission rather than a spreadsheet.
  const b = map.getBounds().pad(0.15);
  for (let i = 0; i < ovalCells.length; i++) {
    const c = ovalCells[i];
    const lat = c[0], lon = c[1], p = c[2];
    if (lat < b.getSouth() || lat > b.getNorth()) continue;
    const tl = map.latLngToContainerPoint([lat + 0.5, lon - 0.5]);
    const br = map.latLngToContainerPoint([lat - 0.5, lon + 0.5]);
    const x0 = Math.round(tl.x), y0 = Math.round(tl.y);
    const x1 = Math.round(br.x), y1 = Math.round(br.y);
    if (x1 < -40 || x0 > ovalCanvas.width + 40 || y1 < -40 || y0 > ovalCanvas.height + 40) continue;
    ovalCtx.fillStyle = ovalColor(p);
    ovalCtx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  }
}

async function refreshOval() {
  if (!$('oval_toggle') || !$('oval_toggle').checked) { ovalCells = []; redrawOval(); return; }
  try {
    const lat = num($('latitude').value), lon = num($('longitude').value);
    const r = await (await fetch(API('ovation.cgi') + `?lat=${lat}&lon=${lon}&min=4&range=3000`)).json();
    if (!r || !r.ok) { ovalCells = []; redrawOval(); return; }
    ovalCells = Array.isArray(r.cells) ? r.cells : [];
    ovalValidAt = r.validAt || null;
    const el = $('ovalInfo');
    if (el) {
      el.textContent = ovalCells.length
        ? `${ovalCells.length} cells · valid ${ovalValidAt ? new Date(ovalValidAt).toLocaleTimeString() : '—'}`
        : 'no aurora in range';
    }
    redrawOval();
  } catch (e) {
    ovalCells = [];
    redrawOval();
  }
}

function clearMapLayers() {
  mapLayers.forEach((l) => map.removeLayer(l));
  mapLayers = [];
}

function updateMap() {
  if (!mapReady || !map) return;
  const lat = num($('latitude').value), lon = num($('longitude').value);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim() || '#1f6feb';
  const radiusKm = scanRadiusKm();
  const va = isViewAreaMode();
  const sv = sectorViews();
  const n = sv.length;

  clearMapLayers();

  // Scan-radius ring.
  mapLayers.push(L.circle([lat, lon], {
    radius: radiusKm * 1000, color: accent, weight: 1, fillColor: accent, fillOpacity: 0.06,
  }).addTo(map));

  // Horizon rings — the single most useful thing on this map once the oval is
  // drawn. Aurora sits 110-230 km up, so Earth curvature, not brightness, decides
  // what is visible: inside the green ring the 557.7 nm curtain clears the
  // horizon, between the rings only the 630 nm top does, and outside the red ring
  // the oval is below the horizon no matter how intense it looks.
  const R_EARTH = 6371;
  const horizonKm = (hKm) => R_EARTH * Math.acos(R_EARTH / (R_EARTH + hKm));
  // Different dash patterns, not just different colours — see the night-mode
  // note in the stylesheet: hue is unavailable once the map is redshifted.
  [
    { h: 110, col: '#22c55e', dash: '10 6', label: 'Green-curtain horizon (557.7 nm @ 110 km)' },
    { h: 230, col: '#ef4444', dash: '2 6',  label: 'Red-top horizon (630 nm @ 230 km)' },
  ].forEach((ring) => {
    const km = horizonKm(ring.h);
    mapLayers.push(L.circle([lat, lon], {
      radius: km * 1000, color: ring.col, weight: 1.6, opacity: 0.8,
      dashArray: ring.dash, fill: false,
    }).addTo(map).bindTooltip(`${ring.label} — ${Math.round(km)} km`));
  });

  // Camera marker. A divIcon rather than Leaflet's default pin: it keeps the
  // package free of marker PNG assets, and a flat dot reads better than a bright
  // blue teardrop on a dark plate.
  mapLayers.push(L.marker([lat, lon], {
    icon: L.divIcon({
      className: '', iconSize: [16, 16], iconAnchor: [8, 8],
      html: `<div style="width:16px;height:16px;border-radius:50%;background:${accent};border:2px solid rgba(255,255,255,.85);box-shadow:0 0 8px ${accent}"></div>`,
    }),
  }).addTo(map).bindPopup(
    `📷 ${$('location_name').value || 'Camera'}<br>${lat.toFixed(4)}, ${lon.toFixed(4)}`));

  // PTZ-track mode: show the camera's reference (pan 0) direction plus the
  // configurable left/right pan reach as a shaded coverage wedge.
  if (isPtzTrackMode()) {
    const ref = norm360(num($('ptz_ref_bearing').value));
    const left = Math.max(0, Math.min(180, num($('ptz_arc_left_deg').value)));
    const right = Math.max(0, Math.min(180, num($('ptz_arc_right_deg').value)));
    const span = left + right;
    if (span > 0 && span < 360) {
      const pts = [[lat, lon]];
      const STEPS = 36;
      for (let s = 0; s <= STEPS; s++) pts.push(destPoint(lat, lon, (ref - left) + (s / STEPS) * span, radiusKm));
      mapLayers.push(L.polygon(pts, { color: accent, weight: 1.5, opacity: 0.85, fillColor: accent, fillOpacity: 0.12 })
        .addTo(map).bindTooltip(`PTZ pan reach · ${left}° left + ${right}° right`));
    } else if (span >= 360) {
      mapLayers.push(L.circle([lat, lon], { radius: radiusKm * 1000, color: accent, weight: 1.5, fillColor: accent, fillOpacity: 0.10 })
        .addTo(map).bindTooltip('PTZ pan reach · full 360°'));
    }
    const end = destPoint(lat, lon, ref, radiusKm);
    mapLayers.push(L.polyline([[lat, lon], end], { color: accent, weight: 2, dashArray: '6 5', opacity: 0.9 }).addTo(map).bindTooltip(`Camera home (pan 0) · ${Math.round(ref)}° ${compass(ref)}`));
  }

  // Coverage wedges, centered on each sector's (possibly explicit) bearing.
  // In custom-geometry mode each wedge uses the view's own width; otherwise the
  // arc is split evenly among sectors.
  const custom = customGeom();
  const coverage = num($('coverage_deg').value) === 180 ? 180 : 360;
  const evenHalf = (coverage / Math.max(1, n)) / 2;
  const STEPS = 10;
  sv.forEach((v, i) => {
    const b = v.bearing;
    const half = custom ? fovWidth(v.width) / 2 : evenHalf;
    const c = v.color || accent;
    const lbl = va ? `V${v.slot}` : `${v.presetNo}`;
    const nm = v.title ? ' · ' + v.title : '';
    const tip = `${va ? 'View ' + v.slot : 'Preset ' + v.presetNo}${nm} · ${Math.round(b)}° ${compass(b)}`;
    const pts = [[lat, lon]];
    for (let s = 0; s <= STEPS; s++) {
      const ang = (b - half) + (s / STEPS) * (2 * half);
      pts.push(destPoint(lat, lon, ang, radiusKm));
    }
    mapLayers.push(L.polygon(pts, {
      color: c, weight: 1.5, opacity: 0.85, fillColor: c, fillOpacity: 0.18,
    }).addTo(map).bindTooltip(tip));
    const mid = destPoint(lat, lon, b, radiusKm * 0.78);
    mapLayers.push(L.marker(mid, {
      icon: L.divIcon({
        className: '', html: `<div style="background:${c};color:#fff;border-radius:50%;min-width:20px;height:20px;padding:0 4px;display:flex;align-items:center;justify-content:center;font:bold 11px sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.4)">${lbl}</div>`,
        iconSize: null, iconAnchor: [10, 10],
      }),
    }).addTo(map).bindTooltip(tip));
  });
}

function recenter() {
  if (!mapReady) return;
  const lat = num($('latitude').value), lon = num($('longitude').value);
  map.fitBounds(L.latLng(lat, lon).toBounds(scanRadiusKm() * 2200));
}

async function toggleRadar(on) {
  if (!mapReady) return;
  if (radarLayer) { map.removeLayer(radarLayer); radarLayer = null; }
  if (!on) return;
  try {
    const meta = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();
    const frames = (meta.radar && meta.radar.past) || [];
    const last = frames[frames.length - 1];
    if (!last) { msg('No precipitation radar data available right now.', 'err'); $('radar_toggle').checked = false; return; }
    // 256px tiles, color scheme 2, smooth on, snow on. Per RainViewer's API
    // docs the radar tiles only exist up to native zoom 7; deeper requests
    // return "Zoom Level Not Supported" placeholders. maxNativeZoom: 7 makes
    // Leaflet upscale the z7 radar at every closer zoom (soft but seamless),
    // while maxZoom keeps the OSM base map crisp.
    radarLayer = L.tileLayer(`${meta.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png`, {
      opacity: 0.6, zIndex: 400,
      maxNativeZoom: 7, maxZoom: 19,
    }).addTo(map);
  } catch (e) {
    msg('Precipitation radar failed to load (needs internet): ' + e, 'err');
    $('radar_toggle').checked = false;
  }
}

let resizeT = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (mapReady && map) map.invalidateSize(); }, 200);
});

$('unit_system').addEventListener('change', onUnitChange);
$('radar_toggle').addEventListener('change', (e) => toggleRadar(e.target.checked));
if ($('oval_toggle')) $('oval_toggle').addEventListener('change', refreshOval);
$('manual_toggle').addEventListener('change', (e) => setManual(e.target.checked, e.target.checked ? undefined : null));
$('recenterBtn').addEventListener('click', recenter);
['scan_radius_km'].forEach((k) => $(k).addEventListener('input', updateMap));

// ── Fetch view areas & presets from the camera ───────────────────────────────
let lastViewAreas = [];

function connSettings() {
  return {
    camera_ip: $('camera_ip').value,
    camera_user: $('camera_user').value,
    camera_pass: $('camera_pass').value,
    use_cloud: $('use_cloud').checked,
    cloud_url: $('cloud_url').value,
    device_access_token: $('device_access_token').value,
  };
}

function applyViewArea(va) {
  if (!va) return;
  $('ptz_channel').value = va.camera;
  const ps = va.presets || [];
  // Populate the preset dropdowns and auto-assign each slot to a preset in order.
  populatePresetPickers(ps);
  $('pp_count').value = Math.max(1, Math.min(8, ps.length || 1));
  for (let i = 1; i <= 8; i++) {
    if (i <= ps.length) {
      $(`pp_preset_${i}`).value = ps[i - 1].no;
      if ($(`pp_name_${i}`)) $(`pp_name_${i}`).value = ps[i - 1].name || '';
      if ($(`pp_pick_${i}`)) $(`pp_pick_${i}`).value = String(ps[i - 1].no);
    }
  }
  // Render the preset names so the user can sanity-check the assignment.
  $('presetList').innerHTML = ps.length
    ? 'Presets: ' + ps.map((p) => `<b>${p.no}</b>·${p.name || '—'}`).join(' &nbsp; ')
    : 'No presets defined on this view area.';
  refreshDerived();
}

/** Fill the PTZ-preset dropdowns with a view area's presets. */
function populatePresetPickers(presets) {
  const esc = (s) => String(s).replace(/"/g, '&quot;');
  const opts = '<option value="">— pick from camera —</option>' +
    (presets || []).map((p) => `<option value="${p.no}" data-nice="${esc(p.name || '')}">#${p.no} · ${p.name || '—'}</option>`).join('');
  document.querySelectorAll('.pppick').forEach((s) => { const cur = s.value; s.innerHTML = opts; s.value = cur; s.style.display = 'block'; });
}

function renderViewAreas(viewAreas, apply = true) {
  lastViewAreas = viewAreas || [];
  const sel = $('viewarea_select');
  sel.innerHTML = '';
  lastViewAreas.forEach((va, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = `View area ${va.camera} — ${va.presets.length} preset(s)`;
    sel.appendChild(o);
  });
  $('viewAreaWrap').style.display = lastViewAreas.length ? 'block' : 'none';
  if (lastViewAreas.length) {
    // Prefer the view area matching the current PTZ channel, else the first.
    const ch = num($('ptz_channel').value);
    const idx = Math.max(0, lastViewAreas.findIndex((v) => v.camera === ch));
    sel.value = String(idx);
    if (apply) {
      // Fresh fetch: apply the selected view area (fills the preset fields).
      applyViewArea(lastViewAreas[idx]);
    } else {
      // Restore from cache: show the picker options + preset list, but DON'T
      // overwrite the user's saved preset assignments.
      const va = lastViewAreas[idx];
      populatePresetPickers(va.presets);
      $('presetList').innerHTML = va.presets.length
        ? 'Presets: ' + va.presets.map((p) => `<b>${p.no}</b>·${p.name || '—'}`).join(' &nbsp; ')
        : 'No presets defined on this view area.';
    }
  }
}

$('viewarea_select').addEventListener('change', () => {
  applyViewArea(lastViewAreas[Number($('viewarea_select').value)]);
});

// Mirror the fetch-presets status to both buttons (connection card + coverage card).
function presetMsg(t) {
  $('presetFetchMsg').textContent = t;
  if ($('ppFetchMsg')) $('ppFetchMsg').textContent = t;
}
async function fetchPresets() {
  const c = connSettings();
  if (!c.use_cloud && !c.camera_ip) { presetMsg('Enter camera IP first.'); return; }
  presetMsg('Querying camera…');
  $('fetchPresetsBtn').disabled = true;
  try {
    const r = await fetch(API('presets.cgi'), { method: 'POST', body: JSON.stringify(c) });
    const j = await r.json();
    if (!j.ok) { presetMsg('✗ ' + (j.error || 'failed')); return; }
    const total = (j.viewAreas || []).reduce((n, v) => n + v.presets.length, 0);
    renderViewAreas(j.viewAreas);
    cacheLists({ viewAreas: j.viewAreas || [] });
    presetMsg(`✓ ${j.viewAreas.length} view area(s), ${total} preset(s)`);
  } catch (e) {
    presetMsg('✗ ' + e);
  } finally {
    $('fetchPresetsBtn').disabled = false;
  }
}

$('fetchPresetsBtn').addEventListener('click', fetchPresets);

// Auto-fetch once IP + user + password are all filled (debounced).
let autoFetchTimer = null;
function maybeAutoFetch() {
  const c = connSettings();
  const ready = (c.use_cloud && c.cloud_url) || (c.camera_ip && c.camera_user && c.camera_pass);
  if (!ready) return;
  clearTimeout(autoFetchTimer);
  autoFetchTimer = setTimeout(fetchPresets, 600);
}
['camera_ip', 'camera_user', 'camera_pass', 'cloud_url', 'device_access_token']
  .forEach((k) => $(k).addEventListener('change', maybeAutoFetch));

// ── Status polling ───────────────────────────────────────────────────────────
// Render the four gates as labelled bars. This is the panel that answers the
// question the app gets asked most: "it says quiet — why?"
const GATE_META = [
  { key: 'activity', label: 'Activity',  hint: 'OVATION probability × solar-wind surge × ground magnetometers' },
  { key: 'darkness', label: 'Darkness',  hint: 'solar elevation — hard gate, nothing is visible in daylight' },
  { key: 'clear',    label: 'Clear sky', hint: 'cloud along the sightline, weighted towards opaque low cloud' },
  { key: 'moon',     label: 'Moonlight', hint: 'full Moon high in the sky washes out faint aurora' },
];

function renderGates(factors, limiting) {
  const box = $('gates');
  if (!box) return;
  if (!factors) { box.innerHTML = ''; return; }
  const rows = GATE_META.map((g) => {
    const v = Math.max(0, Math.min(1, Number(factors[g.key]) || 0));
    const pct = Math.round(v * 100);
    // The limiting factor is the actionable one, so it gets the warning colour
    // and everything else stays neutral — a wall of red bars teaches nothing.
    const isLimit = (g.key === 'clear' ? 'cloud' : g.key === 'moon' ? 'moonlight' : g.key) === limiting;
    const col = isLimit ? 'var(--danger)' : v > 0.6 ? 'var(--ok)' : v > 0.25 ? 'var(--warn)' : 'var(--muted)';
    return `<div style="display:grid;grid-template-columns:82px 1fr 44px;gap:8px;align-items:center;margin:3px 0" title="${g.hint}">
      <span style="font-size:12px;color:var(--muted)">${g.label}</span>
      <span style="background:var(--border);border-radius:999px;height:8px;overflow:hidden;display:block">
        <span style="display:block;height:100%;width:${pct}%;background:${col};border-radius:999px;transition:width .3s"></span>
      </span>
      <span style="font-size:12px;text-align:right;font-weight:${isLimit ? '700' : '400'};color:${isLimit ? 'var(--danger)' : 'inherit'}">${pct}%</span>
    </div>`;
  }).join('');
  const note = limiting && limiting !== '—'
    ? `<p class="hint" style="margin:6px 0 0">Limiting factor: <b style="color:var(--danger)">${limiting}</b></p>`
    : '';
  box.innerHTML = rows + note;
}

const fmtNum = (v, d = 1, suffix = '') => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d) + suffix;

let lastSeenFetchCount = -1;

async function poll() {
  try {
    const s = await (await fetch(API('status.cgi'))).json();
    $('runPill').textContent = s.enabled ? 'RUNNING' : 'DISABLED';
    $('runPill').className = 'pill ' + (s.enabled ? 'on' : 'off');
    const vb = document.getElementById('verBadge');
    if (vb && s.version) vb.textContent = 'v' + s.version;

    const cs = s.currentStatus || {};
    $('st_status').textContent = cs.status ?? '—';
    $('st_preset').textContent = cs.preset ?? '—';
    $('st_bearing').textContent = cs.bearing == null ? '—' : Math.round(cs.bearing) + '° ' + compass(cs.bearing);
    $('st_dist').textContent = cs.distance == null || !cs.distance ? '—' : Math.round(dispDist(cs.distance)) + ' ' + distUnit();
    if ($('st_elev')) $('st_elev').textContent = fmtNum(cs.elevation, 0, '°');
    if ($('st_band')) {
      const b = cs.band && cs.band !== '—' ? String(cs.band).toUpperCase() : '—';
      $('st_band').textContent = b;
      // Class, not an inline hex: night mode overrides these to stay in the red
      // band, and an inline style would win over the theme and leak green.
      $('st_band').className = b === 'RED' ? 'band-r' : b === 'GREEN' ? 'band-g' : '';
      $('st_band').style.color = '';
    }
    if ($('st_prob')) $('st_prob').textContent = cs.probability == null ? '—' : Math.round(cs.probability) + '%';
    if ($('st_summary')) $('st_summary').textContent = s.summary || '—';

    renderGates(s.factors, s.limitingFactor);

    // Space weather row
    const sp = s.space || {};
    if ($('st_kp')) $('st_kp').textContent = fmtNum(sp.kpNow, 1);
    if ($('st_kppeak')) $('st_kppeak').textContent = fmtNum(sp.kpPeak24h, 1);
    if ($('st_bz')) {
      $('st_bz').textContent = sp.bz == null ? '—' : (sp.bz > 0 ? '+' : '') + Number(sp.bz).toFixed(1) + ' nT';
      // Southward Bz is the good case, so it reads as "ok" rather than alarming.
      $('st_bz').style.color = sp.bz == null ? 'inherit' : sp.bz < -5 ? 'var(--ok)' : sp.bz < 0 ? 'var(--warn)' : 'var(--muted)';
    }
    if ($('st_wind')) {
      $('st_wind').textContent = sp.windSpeed == null ? '—'
        : Math.round(sp.windSpeed) + ' km/s' + (sp.windSource ? ' (' + sp.windSource + ')' : '');
    }
    if ($('st_watch')) $('st_watch').textContent = sp.watchLevel ? String(sp.watchLevel).toUpperCase() : '—';

    // Sky row
    const sky = s.sky || {};
    if ($('st_sun')) $('st_sun').textContent = fmtNum(sky.sunElevation, 1, '°');
    if ($('st_moon')) {
      $('st_moon').textContent = sky.moonIllumination == null ? '—'
        : Math.round(sky.moonIllumination * 100) + '% lit, '
          + (sky.moonElevation > 0 ? fmtNum(sky.moonElevation, 0, '° up') : 'below horizon');
    }
    if ($('st_nextdark')) {
      $('st_nextdark').textContent = sky.nextDark
        ? new Date(sky.nextDark).toLocaleTimeString()
        : (sky.sunElevation != null && sky.sunElevation < -6 ? 'dark now' : 'no darkness in 36 h (polar day)');
    }
    if ($('st_valid')) $('st_valid').textContent = s.validAt ? new Date(s.validAt).toLocaleTimeString() : '—';

    // Manual state + map dots
    if (document.activeElement !== $('manual_toggle')) $('manual_toggle').checked = !!s.manualMode;
    const active = s.manualMode ? (s.manualBearing != null ? s.manualBearing : cs.bearing) : cs.bearing;
    updateAuroraMarkers(s.topSpots, active, !!s.manualMode);
    $('manualHint').textContent = !s.manualMode ? ''
      : (s.manualBearing != null ? `🔒 locked ${Math.round(s.manualBearing)}° ${compass(s.manualBearing)}` : 'auto-strongest (click a dot to lock)');

    $('st_last').textContent = s.lastFetch || '—';
    $('st_next').textContent = s.nextFetch || '—';
    $('st_count').textContent = s.fetchCount ?? 0;
    if ($('st_source')) $('st_source').textContent = s.source || '—';
    if (Array.isArray(s.log)) $('log').textContent = s.log.slice(-40).join('\n');
    // The grid regenerates every ~5 min, so refetch when the scan counter moves
    // rather than on every 5 s status poll.
    if (s.fetchCount !== lastSeenFetchCount) {
      lastSeenFetchCount = s.fetchCount;
      refreshOval();
    }
    if (s.lastError) msg('Last error: ' + s.lastError, 'err');
  } catch {}
}

// Autosave a draft on any edit to any setting field.
[...FIELDS.bool, ...FIELDS.num, ...FIELDS.str].forEach((k) => {
  const el = $(k);
  if (el) { el.addEventListener('input', saveDraft); el.addEventListener('change', saveDraft); }
});

// Info (i) icons — toggle the explanation panel right after each card header.
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.infobtn');
  if (!btn) return;
  const info = btn.closest('h2').nextElementSibling;
  if (info && info.classList.contains('cardinfo')) info.classList.toggle('open');
});

// Export current settings to a JSON file the user can save/share.
function exportSettings() {
  const data = collect();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `aurora_chaser_settings_${stamp}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  msg('Settings exported to JSON.', 'ok');
}

// Import settings from a JSON file → populate the form (then user clicks Save).
function importSettings(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      if (!obj || typeof obj !== 'object') throw new Error('not an object');
      fill({ ...collect(), ...obj }); // keep current values for any missing keys
      saveDraft();
      msg('Settings imported — review, then "Save & restart" to apply.', 'ok');
    } catch (e) {
      msg('Import failed: invalid JSON (' + e.message + ')', 'err');
    }
  };
  reader.readAsText(file);
}

// ── Fetch CamSwitcher playlists from the camera ──────────────────────────────
let csPlaylists = [];
function populatePlaylistPickers() {
  const icon = (t) => t === 'camera' ? '📷' : (t === 'playlist' ? '🎬' : '•');
  const esc = (s) => String(s).replace(/"/g, '&quot;');
  const opts = '<option value="">— pick from camera —</option>' +
    csPlaylists.map((p) => `<option value="${p.id}" data-nice="${esc(p.niceName)}">${icon(p.type)} ${p.niceName} (${p.id.slice(0, 8)}…)</option>`).join('');
  document.querySelectorAll('.cspick').forEach((s) => {
    const cur = s.value; s.innerHTML = opts; s.value = cur; s.style.display = 'block';
  });
}
async function fetchPlaylists() {
  const c = connSettings();
  if (!c.use_cloud && !c.camera_ip) { $('csFetchMsg').textContent = 'Enter camera IP first.'; return; }
  $('csFetchMsg').textContent = 'Querying CamSwitcher…';
  $('fetchPlaylistsBtn').disabled = true;
  try {
    const r = await fetch(API('playlists.cgi'), { method: 'POST', body: JSON.stringify(c) });
    const j = await r.json();
    if (!j.ok) {
      $('csFetchMsg').innerHTML = j.notInstalled
        ? '<span style="color:var(--danger)">✗ CamSwitcher app not installed/running on this camera.</span>'
        : '✗ ' + (j.error || 'failed');
      return;
    }
    csPlaylists = j.playlists || [];
    populatePlaylistPickers();
    cacheLists({ playlists: csPlaylists });
    const cams = csPlaylists.filter((p) => p.type === 'camera').length;
    const pls = csPlaylists.filter((p) => p.type === 'playlist').length;
    $('csFetchMsg').textContent = `✓ ${csPlaylists.length} found (${cams} camera, ${pls} playlist)`;
  } catch (e) {
    $('csFetchMsg').textContent = '✗ ' + e;
  } finally {
    $('fetchPlaylistsBtn').disabled = false;
  }
}
$('fetchPlaylistsBtn').addEventListener('click', fetchPlaylists);
// Picking a playlist fills the matching URL/playlist_name field.
$('viewareaModeBox').addEventListener('change', (e) => {
  const sel = e.target.closest('.cspick');
  if (!sel) return;
  const t = $(sel.dataset.target);
  if (t && sel.value) {
    t.value = sel.value;
    // Capture the playlist's nice name so it shows on the overlay/status.
    const nameEl = sel.dataset.name && $(sel.dataset.name);
    if (nameEl) nameEl.value = sel.options[sel.selectedIndex].dataset.nice || '';
    refreshDerived(); saveDraft();
  }
});

$('exportBtn').addEventListener('click', exportSettings);
$('importBtn').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', (e) => {
  if (e.target.files && e.target.files[0]) importSettings(e.target.files[0]);
  e.target.value = '';
});

$('saveBtn').addEventListener('click', save);
$('reloadBtn').addEventListener('click', discardAndReload);
$('refreshBtn').addEventListener('click', async () => { await fetch(API('refresh.cgi')); msg('Scan triggered.', 'ok'); setTimeout(poll, 1500); });
$('logBtn').addEventListener('click', poll);

// Move the Map and Live-status cards into the sticky right-hand monitor panel
// (map on top, log right beneath it) so they stay visible while editing.
(function buildMonitor() {
  const mon = $('monitor'), mapC = $('mapCard'), st = $('statusCard');
  if (mon && mapC) mon.appendChild(mapC);
  if (mon && st) mon.appendChild(st);
})();

// ── View modes: hide the settings column, and full-window live map ───────────
// Both re-fit the Leaflet map after the layout changes and remember the choice.
function refitMap() { if (mapReady && map) setTimeout(() => { map.invalidateSize(); updateMap(); }, 60); }

function setSettingsHidden(hidden) {
  const layout = document.querySelector('.layout');
  if (!layout) return;
  layout.classList.toggle('settings-hidden', hidden);
  const b = $('settingsToggle');
  if (b) b.textContent = hidden ? '⮞ Show settings' : '⮜ Hide settings';
  try { localStorage.setItem('sc_settings_hidden', hidden ? '1' : '0'); } catch {}
  refitMap();
}

function setMapFull(full) {
  if (full) {
    const hdr = document.querySelector('header');
    if (hdr) document.body.style.setProperty('--hdr', hdr.offsetHeight + 'px');
  }
  document.body.classList.toggle('map-full', full);
  const b = $('mapFullToggle');
  if (b) b.textContent = full ? '✕ Close map' : '⛶ Map view';
  try { localStorage.setItem('sc_map_full', full ? '1' : '0'); } catch {}
  refitMap();
}

if ($('settingsToggle')) $('settingsToggle').addEventListener('click', () =>
  setSettingsHidden(!document.querySelector('.layout').classList.contains('settings-hidden')));
if ($('mapFullToggle')) $('mapFullToggle').addEventListener('click', () =>
  setMapFull(!document.body.classList.contains('map-full')));
// Esc leaves full-window map.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('map-full')) setMapFull(false); });

// Restore remembered view modes.
try {
  if (localStorage.getItem('sc_settings_hidden') === '1') setSettingsHidden(true);
  if (localStorage.getItem('sc_map_full') === '1') setMapFull(true);
} catch {}

initMap();
load().then(() => { if (mapReady) setTimeout(() => { map.invalidateSize(); updateMap(); }, 200); poll(); setInterval(poll, 5000); });

// Installed version is shown from status.cgi in poll() (works through the cloud
// proxy). Try the static manifest.json too as an early/local fast-path, but
// never blank the badge on failure — leave whatever poll() set.
(function showVersion() {
  const badge = document.getElementById('verBadge');
  if (!badge) return;
  // Standalone ACAP has no CamScripter package manifest endpoint; rely on
  // status.cgi (set in poll()) for the version. Only try the CamScripter
  // fast-path when actually hosted under CamScripter.
  if (!_isCamScripter) return;
  fetch(`/local/camscripter/package/${PKG}/manifest.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((m) => { if (m.package_version) badge.textContent = 'v' + m.package_version; })
    .catch(() => {});
})();
