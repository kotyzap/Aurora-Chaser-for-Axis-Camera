# Aurora Chaser ACAP

Points an Axis PTZ camera at the brightest **visible** aurora. Standalone `.eap`
for AXIS OS 12.10+ — no CamScripter dependency. Forked from Storm Chaser v5.3.3,
which supplies the camera, VAPIX, CamSwitcher, CamOverlay and settings-UI layers
essentially unchanged.

---

## The idea

A storm is one condition: convection is there or it is not. An aurora you can
actually photograph is a conjunction of four, and three of them have nothing to
do with space weather:

```
score = activity × darkness × clear sky × moonlight
```

Any factor at zero zeroes the product. That is the honest model — a 90 % OVATION
cell at noon is worth exactly nothing, and so is a perfect clear night with a
quiet Sun. The multiplicative form also gives a free diagnostic: whichever factor
is lowest is the reason tonight is not working, and the UI says so instead of
reporting a bare "quiet".

---

## Data sources

| Source | Endpoint | Role |
|---|---|---|
| **OVATION nowcast** | `services.swpc.noaa.gov/json/ovation_aurora_latest.json` | Global 1°×1° grid of visible-aurora probability, valid ~30 min ahead. **The aiming source.** |
| **Planetary Kp** | `.../products/noaa-planetary-k-index-forecast.json`, `.../json/planetary_k_index_1m.json` | 3-hourly index + 3-day forecast. Planning, and the fallback target. |
| **Solar wind** | `.../json/rtsw/rtsw_mag_1m.json`, `.../json/rtsw/rtsw_wind_1m.json` | Bz/Bt and speed/density measured at L1 (IMAP, ACE backup). 30–60 min of real warning. |
| **Cloud cover** | Open-Meteo `cloud_cover*` | The gate that decides whether any of the above matters. |
| **AuroraWatch UK** | `aurorawatch-api.lancs.ac.uk/0.2/current-status.xml` | Ground magnetometers. Corroboration only — it has no direction. |
| **Sun & Moon** | computed locally | Darkness and moonlight gates. No network. |

> **The SWPC "viewline" was removed from the experimental aurora product in May
> 2026.** Do not build against it; only the dashboard images remain. This app uses
> the OVATION grid directly, which is both still published and more useful.

Open-Meteo's free tier is **non-commercial only**. Set `om_api_key` for commercial
deployments; the app then switches to `customer-api.open-meteo.com`.

---

## Why the search radius is 1200 km, not 80

Storm Chaser sampled an 80 km ring because a storm is on the ground. Aurora is
not: the green 557.7 nm curtain sits at ~110 km, the red 630 nm top at ~230 km.
Earth curvature therefore sets the reach, not the weather:

| Emission | Height | Geometric horizon |
|---|---|---|
| Green (557.7 nm) | 110 km | **~1175 km** |
| Red (630 nm) | 230 km | **~1690 km** |

`sky.apparentElevation()` converts ground distance into the elevation angle the
camera should tilt to — a curtain 600 km north sits about 7.6° up, one overhead
sits at 40°+, and the app aims accordingly.

### Red aurora and mid latitudes

This is why `red_aurora_enabled` exists and defaults **on**. During the May 2024
G5 storm, observers in Bohemia at 50°N photographed red aurora whose base was over
the Baltic — they were seeing the *top* of a curtain hundreds of kilometres away.
A model that only evaluated the 110 km layer would discard those cells as "below
horizon" and report nothing on exactly the nights that matter most south of 60°N.

Red-only cells are discounted in ranking (the 630 nm top is fainter and viewed
through a long slant path), so they win only when nothing green is in range —
which is precisely the mid-latitude storm case.

---

## What changed from Storm Chaser

**Replaced**

| Storm Chaser | Aurora Chaser |
|---|---|
| `openmeteo.ts` — probe grid + CAPE/precip/gust scoring | `ovation.ts` — pre-sampled global grid, band-aware cell resolution |
| `nws.ts`, `gdacs.ts`, `blitz.ts` | `spaceweather.ts`, `aurorawatch.ts` |
| — | `sky.ts` — sun/moon, darkness gate, line-of-sight geometry |
| — | `cloud.ts` — cloud-cover gate along each sightline |
| — | `aurora.ts` — the four-gate orchestrator |

**Kept unchanged:** `vapix.ts` (Digest MD5/SHA-256, PTZ, CamSwitcher, CamOverlay),
`geo.ts`, `logger.ts`, `server.ts` routing, and the whole settings-UI shell
including the sector-geometry fix from v5.3.3.

**Behavioural differences worth knowing**

- **No distance falloff in ranking.** Storm Chaser discounted far storms because
  they are unphotographable. Here distance is already expressed as apparent
  elevation, so re-applying a penalty would systematically aim at the near edge of
  the oval instead of its brightest part.
- **Tilt is computed, not configured** (`ptz_tilt_auto`, default on).
- **Zoom stays wide** (`ptz_zoom_max_pct` defaults to 0). Aurora fills the sky.
- **Default coverage is a 180° arc centred on north**, not 360°.
- **Scan interval 5 min** — OVATION only regenerates every ~5 min.
- **Cells are clustered by bearing** before ranking. OVATION is noisy at single-cell
  level; without clustering the bearing jitters 10–20° per scan and hysteresis ends
  up doing all the work.

---

## Failure behaviour

Chosen so the app degrades toward *still useful*, never toward *silently wrong*:

- **OVATION unreachable, cache < 45 min old** → serve the stale grid. A 20-minute-old
  oval beats a synthetic guess.
- **OVATION unreachable, cold cache, Kp ≥ `kp_fallback_threshold`** → synthesise a
  poleward target on the modelled oval boundary. Crude, but better than parking.
- **Cloud API down** → the gate *opens*. Refusing to chase because a weather API is
  down is the wrong failure mode.
- **AuroraWatch green** → no penalty ever. The station may simply be far away;
  absence of evidence is not evidence of absence.
- **Polar day** → the darkness gate stays shut, `nextDarkness()` returns null, and
  the status panel says "no darkness in the next 36 h" rather than pretending.
- **Daylight** → short-circuits *before* any network call.

---

## Build

```sh
cd aurora-chaser-acap
npm --prefix app install        # once
npm --prefix app run build      # tsc → app/dist/
sh build.sh arm64               # ARTPEC-8/9  → Aurora_Chaser_*_aarch64.eap
sh build.sh armhf               # ARTPEC-7
```

The Dockerfile bundles a Node 20 runtime for the target architecture and expects
`app/dist/` to be compiled already.

**Install:** camera UI → System → Apps → *Allow unsigned apps* → **Add app** →
upload the matching `.eap`. Settings UI appears at
`http://<camera>/local/aurora_chaser/`.

The manifest keeps the Storm Chaser `vendorId` (`19f191bb41`) — reuse it for the
signing portal, or clear it for unsigned installs.

---

## Verification

Two suites were run against this build.

**Astronomy** — checked against independently known values, not against itself:
solstice noon elevations at Prague (63.36° / 16.48°, both within 0.01°), solar-noon
azimuth due south in the north and due north in the south, Tromsø midnight sun on
21 Jun and polar night on 21 Dec, the 3 Jan 2026 full moon and 18 Jan 2026 new moon
illuminations, and horizon ranges for both emission heights. All pass.

**Pipeline** — 31 checks over fixtures built from the live response shapes: grid
parsing and longitude folding, the Prague red-aurora case (red-only cells detected;
disabling red discards them), the 355°/5° circular-mean trap, Kp/RTSW/AuroraWatch
parsing, the four-gate product under clear vs overcast sky, daylight
short-circuiting before any network call, stale-cache precedence over the Kp
fallback, and hemisphere-correct fallback bearings. All pass.

The settings UI was loaded in headless Chromium against stubbed CGI endpoints:
zero console errors, all status fields populated, gate bars rendering with the
correct limiting factor.

**Not yet verified:** live SWPC/Open-Meteo responses (this build environment's
network allowlist excludes them) and on-camera VAPIX behaviour. First install
should confirm the app log shows a real OVATION cell count and a plausible
`valid` timestamp.

---

## Settings worth attention

| Setting | Default | Note |
|---|---|---|
| `scan_radius_km` | 1200 | Clamped to the horizon for the highest enabled emission. Shrinking hides real targets. |
| `red_aurora_enabled` | true | **Leave on below ~60°N.** Off = mid-latitude storms register as nothing. |
| `min_elevation_deg` | 1 | Below ~1° targets are technically visible but rarely photographable. |
| `cluster_deg` | 15 | Merge width for noisy cells. |
| `dark_start_deg` / `dark_full_deg` | −6 / −15 | Score ramps linearly between them. |
| `moon_penalty` | 0.4 | Worst case, full Moon near zenith. |
| `surge_weight` | 0.5 | How hard a southward Bz boosts above the 30-min-old grid. |
| `ignore_darkness` | false | Bench testing only. Neutralises the gate in the score, not just the early return. |

---

## Licence & attribution

NOAA SWPC data is public domain. Open-Meteo free tier is non-commercial.
AuroraWatch UK data is © Lancaster University — see their API terms.
