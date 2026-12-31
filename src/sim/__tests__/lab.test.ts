import { it, expect } from 'vitest';
import { ErosionEngine } from '../erosionEngine';
import { prepareTerrain, profile, StepClock } from '../lab';
import { DEFAULT_SIM_PARAMS as params, PRESET_META } from '../types';

it.each([30, 60, 90, 120, 144])('runs 600 steps in ten seconds at %i Hz', hz => {
  const clock = new StepClock();
  let count = 0;
  for (let i = 0; i < hz * 10; i++) count += clock.advance(1 / hz);
  expect(count).toBe(600);
});

it('bounds catch-up after a background tab resumes', () => {
  const clock = new StepClock();
  expect(clock.advance(600)).toBe(3);
  expect(clock.advance(0)).toBe(0);
});

it('reproduces the opening landscape after painting and resetting', () => {
  expect(params.seaLevel).toBe(PRESET_META.alpine.defaultSeaLevel);
  const model = new ErosionEngine(48);
  prepareTerrain(model, params);
  const heights = model.height.slice();
  const water = model.water.slice();
  model.applyBrush(.5, .5, 'uplift');
  model.reset('alpine', 4219);
  prepareTerrain(model, params);
  expect(model.height).toEqual(heights);
  expect(model.water).toEqual(water);
  expect(model.iteration).toBe(6);
});

it('reports signed changes along the selected row and preserves the baseline', () => {
  const model = new ErosionEngine(33);
  const before = profile(model, 16);
  const revision = model.revision;
  model.applyBrush(.5, .5, 'carve');
  const after = profile(model, 16);
  expect(model.revision).toBeGreaterThan(revision);
  expect(after).toHaveLength(33);
  expect(after[16].original).toBe(before[16].current);
  expect(after[16].change).toBeLessThan(0);
  expect(after[0].change).toBe(0);
  expect(() => profile(model, 33)).toThrow(RangeError);
});

it('keeps the final bilinear sample in bounds when flow points straight down', () => {
  const model = new ErosionEngine(32);
  model.height.fill(0.6);
  const i = 30 * 32 + 16;
  model.height[i + 32] = 0.1;
  model.water[i] = 1;
  model.step({ ...params, rainRate: 0 });
  expect(model.water[i + 32]).toBeGreaterThan(0);
  for (const field of [model.height, model.velocity, model.sediment, model.flux, model.delta]) {
    expect(field.every(Number.isFinite)).toBe(true);
  }
});
