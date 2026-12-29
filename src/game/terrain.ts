/**
 * Shared pure terrain heightfield for seamless single-level undulating snow terrain.
 * Zero Three.js dependencies so simulation, renderer, and unit tests share one truth.
 */
export const TERRAIN_SLOPE_GRADE = 0.24; // meters dropped per meter downhill (-Z)

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Returns the gentle base downhill incline height (negative as z moves downhill toward -Z).
 */
export function groundBaseY(z: number): number {
  return z * TERRAIN_SLOPE_GRADE;
}

let escapeValleyActive = false;

/**
 * Enables or disables the smooth alpine valley widening & flattening past 1,800m
 * used in Escape Mode. Zero effect on Endless Mode or any terrain before 1,800m.
 */
export function setEscapeValleyMode(enabled: boolean): void {
  escapeValleyActive = enabled;
}

export function isEscapeValleyMode(): boolean {
  return escapeValleyActive;
}

/**
 * Returns the smooth undulating snow surface offset relative to groundBaseY(z).
 * - Center ski run (|x| < 10m): gently groomed smooth undulating roll.
 * - Shoulder berms (|x| = 10..16m): soft curved powder banks transitioning organically.
 * - Outer forest flanks (|x| > 16m): deeper rolling snow drifts under the snow monster trees.
 * - In Escape Mode past 1,800m: smoothly widens and flattens into a scenic rescue village valley.
 */
export function getTerrainSlopeOffset(x: number, z: number): number {
  const absX = Math.abs(x);

  // Subtle curved valley centerline meandering very gently downhill for organic flow
  const trailCurve = Math.sin(z * 0.018) * 2.4 + Math.sin(z * 0.007 + 1.2) * 1.8;
  const localDist = Math.abs(x - trailCurve);

  // Escape Mode valley widening & flattening starting at 1,800m (z = -1800)
  const valleyDist = escapeValleyActive ? Math.max(0, -1800 - z) : 0;
  const valleyBlend = smoothstep(0, 175, valleyDist);
  const valleyLift = valleyDist * 0.145 * valleyBlend;

  // Smooth roll along the groomed trail so it feels alive without throwing off ski physics
  const groomedRoll =
    (Math.sin(z * 0.045) * 0.22 +
      Math.cos(x * 0.14 + z * 0.032) * 0.09 +
      Math.sin(x * 0.29 - z * 0.085) * 0.04) *
    (1 - valleyBlend * 0.88);

  // Soft curved powder berms fading organically outward (widening dramatically in the valley)
  const bermStart = 9.2 + valleyBlend * 18.0;
  const bermEnd = 19.5 + valleyBlend * 22.0;
  const forestStart = 14.0 + valleyBlend * 22.0;
  const forestEnd = 42.0 + valleyBlend * 24.0;
  const bermBlend = smoothstep(bermStart, bermEnd, localDist);
  const forestBlend = smoothstep(forestStart, forestEnd, localDist);

  // Multi-octave organic snow mounds & wind drifts
  const drift1 =
    Math.sin(x * 0.11 + z * 0.07) * 0.85 +
    Math.cos(x * 0.065 - z * 0.095) * 0.7;
  const drift2 =
    Math.sin(x * 0.23 - z * 0.17 + 1.4) * 0.35 +
    Math.cos(x * 0.31 + z * 0.21) * 0.22;

  const bermHeight = bermBlend * (1.25 + drift1 * 0.55 + drift2 * 0.4) * (1 - valleyBlend * 0.35);
  const forestRoll = forestBlend * (2.6 + Math.abs(drift1) * 1.1 + absX * 0.055);

  return groomedRoll + bermHeight + forestRoll + valleyLift;
}

/**
 * Full world-space snow surface height at (x, z).
 */
export function getTerrainHeight(x: number, z: number): number {
  return groundBaseY(z) + getTerrainSlopeOffset(x, z);
}

/**
 * Approximate meandering center X of the groomed ski run at world Z.
 */
export function getTrailCenterX(z: number): number {
  return Math.sin(z * 0.018) * 2.4 + Math.sin(z * 0.007 + 1.2) * 1.8;
}

/**
 * Deterministic wind-scoured hardpack snow patches along the trail (0 = normal powder, 1 = hardpack).
 * Pure matte compressed white snow (NO ice) where lateral ski edge grip drops by ~50%.
 */
export function isWindScouredHardpack(x: number, z: number): number {
  const localDist = Math.abs(x - getTrailCenterX(z));
  if (localDist > 10.5) return 0;
  // Smooth organic wind-swept bands spaced naturally along the run (skip opening 60m)
  if (z > -60) return 0;
  const band =
    Math.sin(z * 0.031 + Math.sin(x * 0.09) * 1.4) *
    Math.cos(x * 0.12 - z * 0.019 + 0.7);
  // Keep patches occasional (~18-24% of trail area) so entering one feels noticeable
  return smoothstep(0.46, 0.78, band) * (1 - smoothstep(8.2, 10.5, localDist));
}

/**
 * Effective downhill slope grade (positive = steeper drop toward -Z) combining base grade
 * and local undulating terrain pitch so steeper rolls naturally accelerate skis faster.
 */
export function getLocalSlopeSteepness(x: number, z: number): number {
  const eps = 1.5;
  const hUp = getTerrainHeight(x, z + eps);
  const hDown = getTerrainHeight(x, z - eps);
  const grade = (hUp - hDown) / (eps * 2);
  return Math.max(0.08, Math.min(0.55, grade));
}

