import { Noise2D } from './prng';
import type { TerrainPreset } from './types';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Generates normalized initial elevation fields in [0, 1] for each landform archetype.
 */
export function generateTerrain(
  size: number,
  preset: TerrainPreset,
  seed: number,
  out: Float32Array
): void {
  const noiseA = new Noise2D(seed);
  const noiseB = new Noise2D(seed * 7919 + 104729);
  const inv = 1 / (size - 1);

  let minH = Infinity;
  let maxH = -Infinity;

  for (let y = 0; y < size; y++) {
    const ny = y * inv;
    const dy = (ny - 0.5) * 2;
    for (let x = 0; x < size; x++) {
      const nx = x * inv;
      const dx = (nx - 0.5) * 2;
      const r = Math.hypot(dx, dy);

      // Domain warp for natural tectonic folding
      const wx = noiseA.fbm(nx * 2.4 + 3.1, ny * 2.4 - 1.7, 3) * 0.28;
      const wy = noiseB.fbm(nx * 2.4 - 2.3, ny * 2.4 + 4.9, 3) * 0.28;
      const ux = nx + wx;
      const uy = ny + wy;

      let h = 0;

      if (preset === 'alpine') {
        const island = 1 - smoothstep(0.62, 1.06, r + wx * 0.22);
        const ridges = noiseA.ridged(ux * 3.1, uy * 3.1, 6);
        const broad = noiseB.fbm(ux * 1.9, uy * 1.9, 4) * 0.5 + 0.5;
        const spine = Math.exp(-Math.pow((dx * 0.72 + dy * 0.42 + wy * 0.65) * 2.1, 2));
        h = (ridges * 0.62 + broad * 0.34 + spine * 0.28) * island;
      } else if (preset === 'volcano') {
        const cone = Math.max(0, 1 - r * 1.02);
        const shapedCone = Math.pow(cone, 1.35);
        const caldera = smoothstep(0.06, 0.2, r);
        const craterDip = (1 - caldera) * 0.29;
        const ribs = noiseA.ridged(ux * 4.2, uy * 4.2, 5) * 0.24;
        const flanks = (noiseB.fbm(ux * 2.5, uy * 2.5, 4) * 0.5 + 0.5) * 0.22;
        const falloff = 1 - smoothstep(0.76, 1.12, r);
        h = (shapedCone * 0.88 - craterDip + ribs * cone + flanks * falloff) * falloff;
      } else if (preset === 'mesa') {
        const plateauMask = 1 - smoothstep(0.66, 1.08, r + wy * 0.2);
        const raw = noiseA.fbm(ux * 2.5, uy * 2.5, 5) * 0.5 + 0.5;
        // Stepped sedimentary terraces
        const steps = 4.2;
        const terraced = (Math.floor(raw * steps) + smoothstep(0.62, 0.96, (raw * steps) % 1)) / steps;
        const canyon = noiseB.ridged(ux * 3.4, uy * 3.4, 4);
        const blend = raw * 0.28 + terraced * 0.72;
        h = (blend * 0.88 + (1 - canyon) * 0.12) * plateauMask;
      } else {
        // Archipelago: multiple sculpted ridges rising out of deep sea
        const base = noiseA.fbm(ux * 3.6, uy * 3.6, 5) * 0.5 + 0.5;
        const ridges = noiseB.ridged(ux * 4.4, uy * 4.4, 5);
        const cluster =
          Math.exp(-((dx + 0.28) ** 2 + (dy + 0.18) ** 2) * 3.6) * 0.48 +
          Math.exp(-((dx - 0.31) ** 2 + (dy - 0.2) ** 2) * 4.2) * 0.42 +
          Math.exp(-((dx - 0.1) ** 2 + (dy + 0.36) ** 2) * 6.5) * 0.34;
        const rim = 1 - smoothstep(0.78, 1.15, r);
        h = (base * 0.36 + ridges * 0.38 + cluster * 0.62) * rim;
      }

      const idx = y * size + x;
      out[idx] = h;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }
  }

  // Normalize to [0.02, 0.94] so headroom exists for uplift & carving
  const span = maxH - minH > 1e-6 ? maxH - minH : 1;
  for (let i = 0; i < out.length; i++) {
    out[i] = 0.02 + ((out[i] - minH) / span) * 0.9;
  }
}
