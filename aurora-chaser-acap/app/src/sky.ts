/**
 * Sky geometry for Aurora Chaser — pure math, no network.
 *
 * Aurora differs from storms in one decisive way: activity is necessary but not
 * sufficient. A 90 % OVATION cell is worthless at noon, or under 8/8 stratus, or
 * with a full Moon 60° up. This module supplies the two gates that need no API:
 *
 *   1. Darkness  — solar elevation. Hard gate; below it nothing is visible.
 *   2. Moonlight — illuminated fraction × Moon altitude. Soft penalty.
 *
 * Plus the line-of-sight geometry that makes aurora aimable at all: an emission
 * at ~100 km altitude is visible from ~1000 km away, sitting low on the poleward
 * horizon. `apparentElevation()` turns ground distance into a camera tilt angle.
 *
 * Algorithms are the low-precision solar/lunar series from Meeus, "Astronomical
 * Algorithms" (2nd ed.), accurate to ~0.01° for the Sun and ~0.3° for the Moon —
 * far better than we need to decide "is it dark yet".
 */

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const EARTH_R = 6371; // km

const sin = (d: number): number => Math.sin(d * D2R);
const cos = (d: number): number => Math.cos(d * D2R);
const norm360 = (d: number): number => ((d % 360) + 360) % 360;

/** Julian Day from a JS Date (UTC). */
function julianDay(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

/** Julian centuries since J2000.0. */
function julianCenturies(date: Date): number {
  return (julianDay(date) - 2451545.0) / 36525;
}

/** Greenwich Mean Sidereal Time in degrees. */
function gmst(date: Date): number {
  const d = julianDay(date) - 2451545.0;
  return norm360(280.46061837 + 360.98564736629 * d);
}

/** Mean obliquity of the ecliptic, degrees. */
function obliquity(T: number): number {
  return 23.439291 - 0.0130042 * T - 1.64e-7 * T * T + 5.04e-7 * T * T * T;
}

export interface SkyPosition {
  /** Degrees above the horizon; negative = below. */
  elevation: number;
  /** Compass bearing of the body, degrees from true north. */
  azimuth: number;
}

/**
 * Convert equatorial (right ascension / declination, degrees) to horizontal
 * coordinates for an observer, including a simple refraction correction near
 * the horizon.
 */
function equatorialToHorizontal(
  raDeg: number,
  decDeg: number,
  date: Date,
  lat: number,
  lon: number,
  refract: boolean
): SkyPosition {
  const H = norm360(gmst(date) + lon - raDeg); // local hour angle
  const sinEl = sin(lat) * sin(decDeg) + cos(lat) * cos(decDeg) * cos(H);
  let elevation = Math.asin(Math.max(-1, Math.min(1, sinEl))) * R2D;

  // Classic south-referenced azimuth, rotated to a true-north compass bearing.
  // Guard the pole so tan(dec) and cos(lat) stay finite.
  const safeLat = Math.abs(lat) > 89.9 ? Math.sign(lat) * 89.9 : lat;
  const safeDec = Math.abs(decDeg) > 89.9 ? Math.sign(decDeg) * 89.9 : decDeg;
  const azimuth = norm360(
    180 +
      Math.atan2(
        sin(H),
        cos(H) * sin(safeLat) - Math.tan(safeDec * D2R) * cos(safeLat)
      ) *
        R2D
  );

  // Bennett refraction — only meaningful within a few degrees of the horizon and
  // deliberately skipped for the Sun's darkness test (we want geometric depth).
  if (refract && elevation > -1 && elevation < 15) {
    const r = 1.02 / Math.tan((elevation + 10.3 / (elevation + 5.11)) * D2R) / 60;
    elevation += r;
  }

  return { elevation, azimuth };
}

/** Apparent position of the Sun for an observer. Elevation is geometric. */
export function sunPosition(date: Date, lat: number, lon: number): SkyPosition {
  const T = julianCenturies(date);
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T); // mean longitude
  const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T); // mean anomaly
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) +
    (0.019993 - 0.000101 * T) * sin(2 * M) +
    0.000289 * sin(3 * M);
  const trueLon = L0 + C;
  const eps = obliquity(T);

  const ra = norm360(Math.atan2(cos(eps) * sin(trueLon), cos(trueLon)) * R2D);
  const dec = Math.asin(sin(eps) * sin(trueLon)) * R2D;

  return equatorialToHorizontal(ra, dec, date, lat, lon, false);
}

export interface MoonInfo extends SkyPosition {
  /** Illuminated fraction of the disc, 0 (new) … 1 (full). */
  illumination: number;
  /** 0 = new, 0.5 = full, → 1 back to new. */
  phase: number;
}

/** Apparent position and phase of the Moon for an observer. */
export function moonPosition(date: Date, lat: number, lon: number): MoonInfo {
  const T = julianCenturies(date);

  // Low-precision lunar theory (Meeus ch. 47, truncated).
  const Lp = norm360(218.3165 + 481267.8813 * T); // mean longitude
  const M = norm360(357.5291 + 35999.0503 * T); // Sun mean anomaly
  const Mp = norm360(134.9634 + 477198.8675 * T); // Moon mean anomaly
  const D = norm360(297.8502 + 445267.1115 * T); // mean elongation
  const F = norm360(93.2721 + 483202.0175 * T); // argument of latitude

  const lonEcl =
    Lp +
    6.289 * sin(Mp) +
    1.274 * sin(2 * D - Mp) +
    0.658 * sin(2 * D) +
    0.214 * sin(2 * Mp) -
    0.186 * sin(M) -
    0.114 * sin(2 * F);
  const latEcl = 5.128 * sin(F) + 0.281 * sin(Mp + F) - 0.278 * sin(F - Mp);

  const eps = obliquity(T);
  const ra = norm360(
    Math.atan2(
      sin(lonEcl) * cos(eps) - Math.tan(latEcl * D2R) * sin(eps),
      cos(lonEcl)
    ) * R2D
  );
  const dec =
    Math.asin(sin(latEcl) * cos(eps) + cos(latEcl) * sin(eps) * sin(lonEcl)) * R2D;

  const pos = equatorialToHorizontal(ra, dec, date, lat, lon, true);

  // Phase angle from elongation — good to ~1 % in illuminated fraction.
  const elong = 180 - D - 6.289 * sin(Mp) + 2.1 * sin(M) - 1.274 * sin(2 * D - Mp);
  const illumination = (1 + cos(elong)) / 2;
  const phase = norm360(D) / 360;

  return { ...pos, illumination, phase };
}

/**
 * Darkness gate, 0 … 1.
 *
 * Returns 0 while the Sun is above `fullLight` (nothing visible), 1 once it is
 * below `fullDark`, and a linear ramp between — twilight really does fade the
 * aurora in gradually rather than switching it on.
 *
 * Defaults: aurora becomes faintly visible around nautical twilight (−12°) and
 * fully so at astronomical twilight (−18°). Bright displays punch through
 * earlier, which is what `fullLight = −6°` allows for.
 */
export function darknessFactor(
  sunElevation: number,
  fullDark = -15,
  fullLight = -6
): number {
  if (sunElevation <= fullDark) return 1;
  if (sunElevation >= fullLight) return 0;
  return (fullLight - sunElevation) / (fullLight - fullDark);
}

/**
 * Moonlight penalty, 0 … 1 (1 = no penalty).
 *
 * A full Moon high in the sky washes out all but the strongest displays; the
 * same Moon below the horizon costs nothing. `maxPenalty` is the worst-case
 * multiplier subtracted at full Moon near the zenith.
 */
export function moonFactor(moon: MoonInfo, maxPenalty = 0.4): number {
  if (moon.elevation <= 0) return 1;
  // Altitude weight saturates around 40° — above that the sky glow is uniform.
  const altWeight = Math.min(1, moon.elevation / 40);
  return 1 - maxPenalty * moon.illumination * altWeight;
}

/**
 * Elevation angle of an emission at height `heightKm` seen from `groundKm`
 * away along the surface, accounting for Earth curvature.
 *
 * This is what makes aurora aimable: a curtain 600 km north at 110 km altitude
 * sits about 5° above the horizon, so the camera wants a low tilt and a due-north
 * pan. Returns a negative value once the emission is below the horizon.
 */
export function apparentElevation(groundKm: number, heightKm = 110): number {
  if (groundKm <= 0.001) return 90;
  const theta = groundKm / EARTH_R; // central angle, radians
  const num = Math.cos(theta) - EARTH_R / (EARTH_R + heightKm);
  const den = Math.sin(theta);
  return Math.atan2(num, den) * R2D;
}

/**
 * Maximum ground distance at which an emission at `heightKm` is still above the
 * geometric horizon. ~1130 km for the canonical 110 km aurora height.
 */
export function horizonRangeKm(heightKm = 110): number {
  return EARTH_R * Math.acos(EARTH_R / (EARTH_R + heightKm));
}

/** Combined sky assessment for one moment and place. */
export interface SkyState {
  sun: SkyPosition;
  moon: MoonInfo;
  darkness: number;
  moonlight: number;
  /** True when it is too light to see anything at all. */
  daylight: boolean;
}

export function skyState(
  date: Date,
  lat: number,
  lon: number,
  fullDark = -15,
  fullLight = -6,
  moonPenalty = 0.4
): SkyState {
  const sun = sunPosition(date, lat, lon);
  const moon = moonPosition(date, lat, lon);
  const darkness = darknessFactor(sun.elevation, fullDark, fullLight);
  return {
    sun,
    moon,
    darkness,
    moonlight: moonFactor(moon, moonPenalty),
    daylight: darkness <= 0,
  };
}

/**
 * Next time tonight the darkness gate opens (sun crosses `fullLight` going
 * down), searched forward in 10-minute steps over 36 h. Returns null in polar
 * summer, when it never gets dark — a real and important case for exactly the
 * latitudes this app targets.
 */
export function nextDarkness(
  from: Date,
  lat: number,
  lon: number,
  fullLight = -6
): Date | null {
  const stepMs = 10 * 60 * 1000;
  const steps = (36 * 60) / 10;
  let wasLight = sunPosition(from, lat, lon).elevation >= fullLight;
  for (let i = 1; i <= steps; i++) {
    const t = new Date(from.getTime() + i * stepMs);
    const el = sunPosition(t, lat, lon).elevation;
    const isLight = el >= fullLight;
    if (wasLight && !isLight) return t;
    wasLight = isLight;
  }
  return null;
}
