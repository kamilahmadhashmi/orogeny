import { describe, expect, it } from 'vitest';
import { ErosionEngine } from '../erosionEngine';
import { IndexedMinHeap } from '../minHeap';
import { createRng } from '../prng';
import { generateTerrain } from '../terrainGen';
import { DEFAULT_SIM_PARAMS, type TerrainPreset } from '../types';

describe('createRng', () => {
  it('produces deterministic sequences for identical seeds', () => {
    const a = createRng(1337);
    const b = createRng(1337);
    for (let i = 0; i < 20; i++) {
      expect(a()).toBe(b());
    }
  });
});

describe('IndexedMinHeap', () => {
  it('pops entries in ascending priority order', () => {
    const heap = new IndexedMinHeap();
    heap.push(5.2, 10, -1);
    heap.push(1.1, 20, -1);
    heap.push(3.8, 30, -1);
    heap.push(0.4, 40, -1);
    heap.push(2.7, 50, -1);

    const ordered: number[] = [];
    while (heap.size > 0) {
      ordered.push(heap.pop()!.node);
    }
    expect(ordered).toEqual([40, 20, 50, 30, 10]);
  });
});

describe('generateTerrain', () => {
  const presets: TerrainPreset[] = ['alpine', 'volcano', 'mesa', 'archipelago'];

  it.each(presets)('generates normalized finite heights for %s', (preset) => {
    const size = 48;
    const out = new Float32Array(size * size);
    generateTerrain(size, preset, 4219, out);

    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < out.length; i++) {
      expect(Number.isFinite(out[i])).toBe(true);
      if (out[i] < min) min = out[i];
      if (out[i] > max) max = out[i];
    }
    expect(min).toBeGreaterThanOrEqual(0.01);
    expect(max).toBeLessThanOrEqual(0.95);
    expect(max - min).toBeGreaterThan(0.5);
  });
});

describe('ErosionEngine', () => {
  it('stays numerically finite and bounded over many hydraulic erosion steps', () => {
    const engine = new ErosionEngine(48, 4219, 'alpine');
    for (let i = 0; i < 40; i++) {
      engine.step(DEFAULT_SIM_PARAMS);
    }
    const stats = engine.getStats();
    expect(stats.iteration).toBe(40);
    expect(Number.isFinite(stats.totalWater)).toBe(true);
    expect(Number.isFinite(stats.totalSediment)).toBe(true);
    expect(stats.totalWater).toBeGreaterThan(0);
    expect(stats.minHeight).toBeGreaterThanOrEqual(0);
    expect(stats.maxHeight).toBeLessThanOrEqual(1.3);
  });

  it('preserves dramatic mountain relief after 300 continuous erosion steps', () => {
    const engine = new ErosionEngine(64, 4219, 'alpine');
    const initialRelief = engine.getStats().relief;
    for (let i = 0; i < 300; i++) {
      engine.step(DEFAULT_SIM_PARAMS);
    }
    const stats = engine.getStats();
    expect(stats.relief).toBeGreaterThan(initialRelief * 0.65);
    expect(stats.totalWater).toBeGreaterThan(10);
  });

  it('carves dendritic river channels and records negative elevation deltas', () => {
    const engine = new ErosionEngine(64, 777, 'alpine');
    const result = engine.carveRiverNetwork(DEFAULT_SIM_PARAMS);
    expect(result.riverCells).toBeGreaterThan(50);

    let carvedCount = 0;
    for (let i = 0; i < engine.count; i++) {
      if (engine.delta[i] < -0.005) carvedCount++;
    }
    expect(carvedCount).toBeGreaterThan(25);
  });

  it('applies interactive uplift and rain brushes locally', () => {
    const engine = new ErosionEngine(48, 99, 'mesa');
    const centerIdx = 24 * 48 + 24;
    const beforeH = engine.height[centerIdx];
    const beforeW = engine.water[centerIdx];

    engine.applyBrush(0.5, 0.5, 'uplift', 0.12, 1.0);
    engine.applyBrush(0.5, 0.5, 'rain', 0.12, 1.0);

    expect(engine.height[centerIdx]).toBeGreaterThan(beforeH);
    expect(engine.water[centerIdx]).toBeGreaterThan(beforeW);
  });
});
