import { IndexedMinHeap } from './minHeap';
import { createRng } from './prng';
import { generateTerrain } from './terrainGen';
import type { SimParams, SimStats, TerrainPreset } from './types';

const NEIGHBOR_8: ReadonlyArray<[number, number, number]> = [
  [-1, 0, 1],
  [1, 0, 1],
  [0, -1, 1],
  [0, 1, 1],
  [-1, -1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, 1, Math.SQRT2],
];

/**
 * Pure TypeScript real-time geomorphology engine combining:
 * 1. Grid-based hydraulic erosion with sediment transport & thermal slippage.
 * 2. Coast-to-peak priority-queue river-network drainage & valley downcutting.
 *
 * Uses pre-allocated Float32Array buffers to eliminate per-frame GC pauses.
 */
export class ErosionEngine {
  readonly size: number;
  readonly count: number;

  readonly height: Float32Array;
  readonly initialHeight: Float32Array;
  readonly water: Float32Array;
  readonly sediment: Float32Array;
  readonly velocity: Float32Array;
  readonly flux: Float32Array;
  readonly delta: Float32Array;

  private readonly nextWater: Float32Array;
  private readonly nextSediment: Float32Array;
  private readonly nextHeight: Float32Array;
  private readonly downstream: Int32Array;
  private readonly inDegree: Int32Array;
  private readonly dirX: Float32Array;
  private readonly dirY: Float32Array;

  private rng: () => number;
  revision = 0;
  private _iteration = 0;
  private _riverCells = 0;
  private _maxFlux = 1;

  constructor(size = 128, seed = 4219, preset: TerrainPreset = 'alpine') {
    this.size = size;
    this.count = size * size;

    this.height = new Float32Array(this.count);
    this.initialHeight = new Float32Array(this.count);
    this.water = new Float32Array(this.count);
    this.sediment = new Float32Array(this.count);
    this.velocity = new Float32Array(this.count);
    this.flux = new Float32Array(this.count);
    this.delta = new Float32Array(this.count);

    this.nextWater = new Float32Array(this.count);
    this.nextSediment = new Float32Array(this.count);
    this.nextHeight = new Float32Array(this.count);
    this.downstream = new Int32Array(this.count);
    this.inDegree = new Int32Array(this.count);
    this.dirX = new Float32Array(this.count);
    this.dirY = new Float32Array(this.count);

    this.rng = createRng(seed);
    this.reset(preset, seed);
  }

  get iteration(): number {
    return this._iteration;
  }

  reset(preset: TerrainPreset, seed: number): void {
    this.revision++;
    this.rng = createRng(seed);
    generateTerrain(this.size, preset, seed, this.height);
    this.initialHeight.set(this.height);
    this.water.fill(0);
    this.sediment.fill(0);
    this.velocity.fill(0);
    this.flux.fill(0);
    this.delta.fill(0);
    this._iteration = 0;
    this._riverCells = 0;
    this._maxFlux = 1;
  }

  /**
   * Advances the grid-based hydraulic erosion solver by one step.
   */
  step(params: SimParams): void {
    this.revision++;
    const size = this.size;
    const h = this.height;
    const w = this.water;
    const s = this.sediment;
    const vel = this.velocity;
    const nw = this.nextWater;
    const ns = this.nextSediment;
    const nh = this.nextHeight;
    const flux = this.flux;

    nw.fill(0);
    ns.fill(0);

    // 1. Add sparse stochastic precipitation above sea level
    const rainBase = params.rainRate;
    for (let i = 0; i < this.count; i++) {
      if (h[i] > params.seaLevel * 0.9) {
        w[i] += this.rng() * rainBase;
      }
      flux[i] *= 0.965;
    }

    const minSlope = 0.004;
    const gravity = 28.0;
    const capacityK = params.sedimentCapacity;
    const dissolveK = params.dissolvingRate;
    const depositK = params.depositionRate;
    const evapKeep = Math.max(0.5, 1 - params.evaporationRate);

    // 2. Gradient-directed erosion, deposition & bilinear mass advection
    for (let y = 1; y < size - 1; y++) {
      const row = y * size;
      for (let x = 1; x < size - 1; x++) {
        const i = row + x;
        const wi = w[i];
        if (wi < 1e-6) continue;

        const hi = h[i];
        const gx = (h[i - 1] - h[i + 1]) * 0.5;
        const gy = (h[i - size] - h[i + size]) * 0.5;
        let len = Math.hypot(gx, gy);

        let dx = 0;
        let dy = 0;
        if (len < 1e-7) {
          const angle = this.rng() * Math.PI * 2;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          len = 1;
        } else {
          dx = gx / len;
          dy = gy / len;
        }

        // Sample terrain height one step downhill
        const sx = x + dx;
        const sy = y + dy;
        // At the last row or column use the final valid two-cell stencil.
        // Its outer weight is 1. Reading past the grid poisons even a zero-weight term.
        const x0 = Math.min(size - 2, Math.floor(sx));
        const y0 = Math.min(size - 2, Math.floor(sy));
        const fx = sx - x0;
        const fy = sy - y0;

        const row0 = y0 * size;
        const row1 = row0 + size;
        const h00 = h[row0 + x0];
        const h10 = h[row0 + x0 + 1];
        const h01 = h[row1 + x0];
        const h11 = h[row1 + x0 + 1];
        const targetH =
          (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;

        const heightDelta = hi - targetH;
        const effectiveSlope = Math.max(heightDelta, minSlope);
        const vNew = Math.min(4.5, Math.sqrt(Math.max(0.0001, gravity * effectiveSlope)));
        vel[i] = vel[i] * 0.5 + vNew * 0.5;

        const capacity = effectiveSlope * vel[i] * wi * capacityK;
        let si = s[i];
        let deposited = 0;

        if (heightDelta < 0) {
          deposited = Math.min(-heightDelta * 0.3, si, 0.003);
        } else if (si > capacity) {
          deposited = Math.min(0.0025, depositK * (si - capacity) * 0.35);
        } else {
          // Physical pacing so alpine peaks carve dramatic gullies without flattening in seconds
          const rockHardness = 1.0 - Math.min(0.55, hi * 0.32);
          deposited = dissolveK * (si - capacity) * 0.28 * rockHardness;
          deposited = Math.max(-heightDelta * 0.12, -0.0022, deposited);
        }

        // Clamp absolute terrain edit to keep simulation stable & preserve long-lived relief
        const nextHi = Math.max(0.01, Math.min(1.25, hi + deposited));
        const actualDep = nextHi - hi;
        h[i] = nextHi;
        si = Math.max(0, si - actualDep);

        // Update accumulated drainage flux visualization buffer
        flux[i] += wi * vel[i] * 0.85;

        // Bilinearly scatter water & sediment to the 4 downhill neighbors
        const keepW = wi * evapKeep;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        nw[row0 + x0] += keepW * w00;
        nw[row0 + x0 + 1] += keepW * w10;
        nw[row1 + x0] += keepW * w01;
        nw[row1 + x0 + 1] += keepW * w11;

        ns[row0 + x0] += si * w00;
        ns[row0 + x0 + 1] += si * w10;
        ns[row1 + x0] += si * w01;
        ns[row1 + x0 + 1] += si * w11;
      }
    }

    // Drain water softly along borders so basins never artificially flood edges
    for (let x = 0; x < size; x++) {
      nw[x] *= 0.25;
      nw[(size - 1) * size + x] *= 0.25;
      ns[x] *= 0.25;
      ns[(size - 1) * size + x] *= 0.25;
    }
    for (let y = 0; y < size; y++) {
      nw[y * size] *= 0.25;
      nw[y * size + (size - 1)] *= 0.25;
      ns[y * size] *= 0.25;
      ns[y * size + (size - 1)] *= 0.25;
    }

    w.set(nw);
    s.set(ns);

    // 3. Thermal angle-of-repose slippage (talus smoothing)
    const repose = params.reposeSlope;
    nh.set(h);
    for (let y = 1; y < size - 1; y++) {
      const row = y * size;
      for (let x = 1; x < size - 1; x++) {
        const i = row + x;
        const hi = h[i];
        const avg = (h[i - 1] + h[i + 1] + h[i - size] + h[i + size]) * 0.25;
        const maxDiff = Math.max(
          Math.abs(hi - h[i - 1]),
          Math.abs(hi - h[i + 1]),
          Math.abs(hi - h[i - size]),
          Math.abs(hi - h[i + size])
        );
        if (maxDiff > repose) {
          const blend = Math.min(0.08, (maxDiff - repose) * 1.25);
          nh[i] = hi + (avg - hi) * blend;
        }
      }
    }
    h.set(nh);

    // 4. Refresh erosion delta relative to initial terrain
    let maxF = 0.001;
    for (let i = 0; i < this.count; i++) {
      this.delta[i] = h[i] - this.initialHeight[i];
      if (flux[i] > maxF) maxF = flux[i];
    }
    this._maxFlux = maxF;
    this._iteration += 1;
  }

  /**
   * Builds a dendritic river drainage graph from coastlines inland using a
   * priority queue with directional inertia, then downcuts terrain valleys
   * proportional to accumulated upstream catchment volume.
   */
  carveRiverNetwork(params: SimParams): { riverCells: number; maxFlux: number } {
    this.revision++;
    const size = this.size;
    const h = this.height;
    const sea = params.seaLevel;
    const inertia = params.riverInertia;
    const downcutStrength = params.riverDowncut;

    this.downstream.fill(-1);
    this.inDegree.fill(0);
    this.dirX.fill(0);
    this.dirY.fill(0);

    const visited = new Uint8Array(this.count);
    const heap = new IndexedMinHeap();

    // Seed priority queue with every shoreline edge touching land
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const isBorder = x === 0 || y === 0 || x === size - 1 || y === size - 1;
        if (!isBorder && h[i] > sea) continue;
        visited[i] = 1;

        for (let k = 0; k < NEIGHBOR_8.length; k++) {
          const [ox, oy, dist] = NEIGHBOR_8[k];
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const ni = ny * size + nx;
          if (h[ni] <= sea) continue;
          const ux = ox / dist;
          const uy = oy / dist;
          this.dirX[ni] = ux;
          this.dirY[ni] = uy;
          heap.push(-1.0 + h[ni] * 0.25, ni, i);
        }
      }
    }

    // Flood inland prioritizing edges aligned with current flow direction
    while (heap.size > 0) {
      const entry = heap.pop()!;
      const cur = entry.node;
      if (this.downstream[cur] !== -1) continue;
      this.downstream[cur] = entry.parent;
      if (entry.parent >= 0) {
        this.inDegree[entry.parent] += 1;
      }

      const cx = cur % size;
      const cy = Math.floor(cur / size);
      const cdx = this.dirX[cur];
      const cdy = this.dirY[cur];

      for (let k = 0; k < NEIGHBOR_8.length; k++) {
        const [ox, oy, dist] = NEIGHBOR_8[k];
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const ni = ny * size + nx;
        if (visited[ni] || h[ni] <= sea) continue;
        if (this.downstream[ni] !== -1) continue;

        const ux = ox / dist;
        const uy = oy / dist;
        const alignment = cdx * ux + cdy * uy;
        const elevationBias = (h[ni] - h[cur]) * 1.4;
        const priority = -alignment * inertia + elevationBias + (this.rng() - 0.5) * 0.08;

        this.dirX[ni] = ux * (1 - inertia) + cdx * inertia;
        this.dirY[ni] = uy * (1 - inertia) + cdy * inertia;
        const dlen = Math.hypot(this.dirX[ni], this.dirY[ni]) || 1;
        this.dirX[ni] /= dlen;
        this.dirY[ni] /= dlen;

        heap.push(priority, ni, cur);
      }
      visited[cur] = 1;
    }

    // Accumulate upstream catchment volume iteratively (Kahn's topological order)
    const volume = new Float32Array(this.count);
    const queue: number[] = [];
    for (let i = 0; i < this.count; i++) {
      if (h[i] > sea) {
        volume[i] = 1;
        if (this.inDegree[i] === 0) queue.push(i);
      }
    }

    let head = 0;
    while (head < queue.length) {
      const i = queue[head++];
      const ds = this.downstream[i];
      if (ds >= 0) {
        volume[ds] += volume[i] * 0.94;
        this.inDegree[ds] -= 1;
        if (this.inDegree[ds] === 0) queue.push(ds);
      }
    }

    // Normalize flow flux & carve realistic V-shaped river valleys
    let maxVol = 1;
    let riverCells = 0;
    for (let i = 0; i < this.count; i++) {
      if (volume[i] > maxVol) maxVol = volume[i];
    }

    const logMax = Math.log1p(maxVol);
    for (let i = 0; i < this.count; i++) {
      if (h[i] <= sea) continue;
      const normV = Math.log1p(volume[i]) / logMax;
      if (normV > 0.32) {
        riverCells++;
        const incision = Math.pow((normV - 0.25) / 0.75, 1.35) * 0.14 * downcutStrength;
        const carved = Math.max(sea - 0.015, h[i] - incision);
        h[i] = carved;
        this.water[i] = Math.max(this.water[i], normV * 0.032);
      }
      this.flux[i] = Math.max(this.flux[i], normV * 0.95);
    }

    // Gentle bank softening pass around carved channels
    const nh = this.nextHeight;
    nh.set(h);
    for (let y = 1; y < size - 1; y++) {
      const row = y * size;
      for (let x = 1; x < size - 1; x++) {
        const i = row + x;
        if (this.flux[i] > 0.35 && h[i] > sea - 0.02) {
          const avg = (h[i - 1] + h[i + 1] + h[i - size] + h[i + size]) * 0.25;
          nh[i] = h[i] * 0.72 + avg * 0.28;
        }
      }
    }
    h.set(nh);

    let maxF = 0.001;
    for (let i = 0; i < this.count; i++) {
      this.delta[i] = h[i] - this.initialHeight[i];
      if (this.flux[i] > maxF) maxF = this.flux[i];
    }

    this._riverCells = riverCells;
    this._maxFlux = maxF;
    return { riverCells, maxFlux: maxF };
  }

  /**
   * Applies an interactive terraforming brush centered at normalized UV (u, v) in [0, 1].
   */
  applyBrush(
    u: number,
    v: number,
    mode: 'rain' | 'uplift' | 'carve' | 'smooth',
    radius = 0.085,
    strength = 1.0
  ): void {
    this.revision++;
    const size = this.size;
    const cx = u * (size - 1);
    const cy = v * (size - 1);
    const rCells = Math.max(2, radius * size);
    const r2 = rCells * rCells;

    const minX = Math.max(1, Math.floor(cx - rCells));
    const maxX = Math.min(size - 2, Math.ceil(cx + rCells));
    const minY = Math.max(1, Math.floor(cy - rCells));
    const maxY = Math.min(size - 2, Math.ceil(cy + rCells));

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const falloff = Math.cos((Math.sqrt(d2) / rCells) * Math.PI * 0.5);
        const w = falloff * falloff * strength;
        const i = y * size + x;

        if (mode === 'rain') {
          this.water[i] += 0.025 * w;
          this.flux[i] = Math.min(1.5, this.flux[i] + 0.08 * w);
        } else if (mode === 'uplift') {
          this.height[i] = Math.min(1.18, this.height[i] + 0.022 * w);
          this.delta[i] = this.height[i] - this.initialHeight[i];
        } else if (mode === 'carve') {
          this.height[i] = Math.max(0, this.height[i] - 0.022 * w);
          this.delta[i] = this.height[i] - this.initialHeight[i];
        } else if (mode === 'smooth') {
          const avg =
            (this.height[i - 1] +
              this.height[i + 1] +
              this.height[i - size] +
              this.height[i + size]) *
            0.25;
          this.height[i] += (avg - this.height[i]) * Math.min(0.45, 0.32 * w);
          this.delta[i] = this.height[i] - this.initialHeight[i];
        }
      }
    }
  }

  getStats(): SimStats {
    let totalWater = 0;
    let totalSediment = 0;
    let minH = Infinity;
    let maxH = -Infinity;
    for (let i = 0; i < this.count; i++) {
      const hi = this.height[i];
      totalWater += this.water[i];
      totalSediment += this.sediment[i];
      if (hi < minH) minH = hi;
      if (hi > maxH) maxH = hi;
    }
    return {
      iteration: this._iteration,
      totalWater,
      totalSediment,
      minHeight: minH,
      maxHeight: maxH,
      relief: maxH - minH,
      maxFlux: this._maxFlux,
      riverCells: this._riverCells,
    };
  }
}
