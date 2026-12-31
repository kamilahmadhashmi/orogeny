import { createServer } from 'vite';
import { cpus } from 'node:os';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const { ErosionEngine } = await vite.ssrLoadModule('/src/sim/erosionEngine.ts');
  const { DEFAULT_SIM_PARAMS, PRESET_META } = await vite.ssrLoadModule('/src/sim/types.ts');
  const { prepareTerrain } = await vite.ssrLoadModule('/src/sim/lab.ts');
  console.log(process.version, cpus()[0].model);
  for (const [preset, meta] of Object.entries(PRESET_META)) {
    const params = { ...DEFAULT_SIM_PARAMS, seaLevel: meta.defaultSeaLevel };
    const model = new ErosionEngine(128, 4219, preset);
    prepareTerrain(model, params);
    for (let i = 0; i < 60; i++) model.step(params);
    const samples = [];
    for (let i = 0; i < 300; i++) {
      const start = performance.now();
      model.step(params);
      samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    if (!model.height.every(Number.isFinite)) throw Error('Invalid elevation');
    console.log(preset, 'median', ((samples[149]+samples[150])/2).toFixed(3), 'ms, p95', samples[284].toFixed(3), 'ms');
  }
} finally {
  await vite.close();
}
