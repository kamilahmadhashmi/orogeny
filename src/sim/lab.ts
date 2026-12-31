import type { ErosionEngine } from './erosionEngine';
import type { SimParams } from './types';

export function prepareTerrain(engine: ErosionEngine, params: SimParams) {
  engine.carveRiverNetwork(params);
  for (let i = 0; i < 6; i++) engine.step(params);
}

// Discard long stalls instead of replaying minutes of background work.
export class StepClock {
  private fraction = 0;

  advance(seconds: number) {
    this.fraction += Math.min(seconds, 0.05) * 60;
    const ticks = Math.floor(this.fraction + 1e-9);
    this.fraction -= ticks;
    return ticks;
  }
}

export function profile(engine: ErosionEngine, row: number) {
  if (!Number.isInteger(row) || row < 0 || row >= engine.size) throw new RangeError('Invalid row');
  const start = row * engine.size;
  return Array.from({ length: engine.size }, (_, x) => {
    const original = engine.initialHeight[start + x];
    const current = engine.height[start + x];
    return { x, original, current, change: current - original };
  });
}
