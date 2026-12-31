import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CloudRain,
  Compass,
  Download,
  Droplets,
  Eraser,
  Eye,
  EyeOff,
  Mountain,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  StepForward,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { SoundscapeEngine } from './audio/soundscape';
import { OrogenyViewport, type ViewportHandle } from './scene/OrogenyViewport';
import { SectionPlot } from './SectionPlot';
import { prepareTerrain } from './sim/lab';
import { ErosionEngine } from './sim/erosionEngine';
import {
  DEFAULT_SIM_PARAMS,
  PRESET_META,
  RENDER_MODE_META,
  type RenderMode,
  type SimParams,
  type SimStats,
  type TerrainPreset,
  type ToolMode,
} from './sim/types';

const GRID_SIZE = 128;
const PRESET_ORDER: TerrainPreset[] = ['alpine', 'volcano', 'mesa', 'archipelago'];
const MODE_ORDER: RenderMode[] = ['terrain', 'contours', 'watershed', 'erosion'];

export function App() {
  const [preset, setPreset] = useState<TerrainPreset>('alpine');
  const [seed, setSeed] = useState<number>(4219);
  const [seedInput, setSeedInput] = useState<string>('4219');
  const [params, setParams] = useState<SimParams>(DEFAULT_SIM_PARAMS);
  const [renderMode, setRenderMode] = useState<RenderMode>('terrain');
  const [toolMode, setToolMode] = useState<ToolMode>('orbit');
  const [running, setRunning] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > 900 : true
  );
  const [hudHidden, setHudHidden] = useState<boolean>(false);
  const [audioOn, setAudioOn] = useState<boolean>(false);
  const [fps, setFps] = useState<number | string>('—');
  const [stats, setStats] = useState<SimStats>({
    iteration: 0,
    totalWater: 0,
    totalSediment: 0,
    minHeight: 0,
    maxHeight: 0.9,
    relief: 0.9,
    maxFlux: 1,
    riverCells: 0,
  });
  const [toast, setToast] = useState<string | null>(null);

  const [section, setSection] = useState<number | null>(null);
  const [engine] = useState(() => {
    const model = new ErosionEngine(GRID_SIZE, 4219, 'alpine');
    prepareTerrain(model, DEFAULT_SIM_PARAMS);
    return model;
  });
  const engineRef = useRef(engine);
  const viewportRef = useRef<ViewportHandle | null>(null);
  const [sound] = useState(() => new SoundscapeEngine());
  const soundRef = useRef(sound);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2100);
  }, []);

  useEffect(() => {
    setStats(engineRef.current.getStats());
    return () => {
      soundRef.current.dispose();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleReset = useCallback(
    (nextPreset: TerrainPreset = preset, nextSeed: number = seed) => {
      const seaLevel = PRESET_META[nextPreset].defaultSeaLevel;
      const nextParams = { ...params, seaLevel };
      engineRef.current.reset(nextPreset, nextSeed);
      prepareTerrain(engineRef.current, nextParams);
      setParams(nextParams);
      setStats(engineRef.current.getStats());
      showToast(`${PRESET_META[nextPreset].label} · Seed ${nextSeed}`);
    },
    [params, preset, seed, showToast]
  );

  const handleSelectPreset = (nextPreset: TerrainPreset) => {
    setPreset(nextPreset);
    handleReset(nextPreset, seed);
  };

  const handleRandomSeed = () => {
    const nextSeed = Math.floor(1000 + Math.random() * 89999);
    setSeed(nextSeed);
    setSeedInput(String(nextSeed));
    handleReset(preset, nextSeed);
  };

  const handleApplySeed = () => {
    const parsed = Number.parseInt(seedInput, 10);
    if (!Number.isFinite(parsed)) {
      setSeedInput(String(seed));
      return;
    }
    const clean = Math.max(1, Math.min(999999, Math.abs(parsed)));
    if (clean === seed) { setSeedInput(String(seed)); return; }
    setSeed(clean);
    setSeedInput(String(clean));
    handleReset(preset, clean);
  };

  const handleCarveRivers = useCallback(() => {
    const result = engineRef.current.carveRiverNetwork(params);
    setStats(engineRef.current.getStats());
    soundRef.current.playRiverChime();
    showToast(`Carved ${result.riverCells.toLocaleString()} river channel cells`);
  }, [params, showToast]);

  const handleStep = () => {
    setRunning(false);
    for (let i = 0; i < 5; i++) {
      engineRef.current.step(params);
    }
    setStats(engineRef.current.getStats());
  };

  const handleToggleAudio = useCallback(async () => {
    const active = await soundRef.current.toggle();
    setAudioOn(active);
    showToast(active ? 'Procedural soundscape enabled' : 'Audio muted');
  }, [showToast]);

  const handleBrushChange = useCallback(
    (active: boolean) => {
      soundRef.current.updateAmbience(params.rainRate / 0.008, active, toolMode);
    },
    [params.rainRate, toolMode]
  );

  useEffect(() => {
    soundRef.current.updateAmbience(params.rainRate / 0.008, false, toolMode);
  }, [params.rainRate, toolMode, audioOn]);

  const handleExportPng = () => {
    const url = viewportRef.current?.capturePng();
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `orogeny-${preset}-${seed}.png`;
    link.click();
    showToast('Saved PNG snapshot');
  };

  const handleExportJson = () => {
    const eng = engineRef.current;
    const payload = {
      app: 'OROGENY',
      preset,
      seed,
      size: eng.size,
      iteration: eng.iteration,
      params,
      heights: Array.from(eng.height, (v) => Number(v.toFixed(4))),
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `orogeny-heightmap-${preset}-${seed}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Exported heightmap JSON');
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) return;
      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        setRunning((r) => !r);
      } else if (key === '1') {
        setToolMode('orbit');
      } else if (key === '2') {
        setToolMode('rain');
      } else if (key === '3') {
        setToolMode('uplift');
      } else if (key === '4') {
        setToolMode('carve');
      } else if (key === '5') {
        setToolMode('smooth');
      } else if (key === 'r') {
        handleCarveRivers();
      } else if (key === 'g') {
        handleReset();
      } else if (key === 'v') {
        setRenderMode((m) => MODE_ORDER[(MODE_ORDER.indexOf(m) + 1) % MODE_ORDER.length]);
      } else if (key === 'h') {
        setHudHidden((h) => !h);
      } else if (key === 'm') {
        void handleToggleAudio();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCarveRivers, handleReset, handleToggleAudio]);

  const updateParam = <K extends keyof SimParams>(key: K, value: SimParams[K]) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <main className="app-shell" data-tool={toolMode}>
      <OrogenyViewport
        ref={viewportRef}
        engineRef={engineRef}
        section={hudHidden || !drawerOpen ? null : section}
        params={params}
        renderMode={renderMode}
        toolMode={toolMode}
        running={running}
        onBrushChange={handleBrushChange}
        onFpsUpdate={setFps}
        onTickTelemetry={() => setStats(engineRef.current.getStats())}
      />

      {toast && (
        <div className="toast hud-surface" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {!hudHidden && (
        <>
          <header className="identity-badge hud-surface">
            <div className="identity-row">
              <span className={`status-dot ${running ? '' : 'paused'}`} aria-hidden="true" />
              <h1 className="wordmark">OROGENY</h1>
            </div>
            <p className="subtitle">Hydraulic Erosion &amp; Drainage Laboratory</p>
          </header>

          <div className="telemetry-bar">
            <div className="telemetry-readouts hud-surface" aria-label="Simulation telemetry">
              <div className="metric">
                <span className="metric-label">ITER</span>
                <span className="metric-value">{stats.iteration}</span>
              </div>
              <div className="metric">
                <span className="metric-label">WATER</span>
                <span className="metric-value water">{stats.totalWater.toFixed(1)}</span>
              </div>
              <div className="metric">
                <span className="metric-label">RELIEF</span>
                <span className="metric-value">{(stats.relief * 100).toFixed(0)}%</span>
              </div>
              <div className="metric">
                <span className="metric-label">FPS</span>
                <span className="metric-value">{fps}</span>
              </div>
            </div>

            <button
              type="button"
              className={`icon-toggle-btn hud-surface ${drawerOpen ? 'active' : ''}`}
              onClick={() => setDrawerOpen((o) => !o)}
              aria-label={drawerOpen ? 'Close instrument panel' : 'Open instrument panel'}
              aria-expanded={drawerOpen}
              title="Instrument panel"
            >
              <SlidersHorizontal size={17} />
            </button>
          </div>

          {drawerOpen && (
            <aside className="inspector-drawer hud-surface" aria-label="Simulation controls">
              <section className="drawer-section">
                <span className="section-label">Landform</span>
                <div className="chip-grid">
                  {PRESET_ORDER.map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`chip-btn ${preset === key ? 'active' : ''}`}
                      onClick={() => handleSelectPreset(key)}
                    >
                      {PRESET_META[key].label}
                    </button>
                  ))}
                </div>
                <div className="seed-row">
                  <input
                    className="seed-input"
                    type="text"
                    inputMode="numeric"
                    aria-label="Terrain seed"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    onBlur={handleApplySeed}
                    onKeyDown={(e) => e.key === 'Enter' && handleApplySeed()}
                  />
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={handleRandomSeed}
                    title="Randomize terrain seed"
                    aria-label="Randomize terrain seed"
                  >
                    <Shuffle size={14} />
                  </button>
                </div>
              </section>

              <section className="drawer-section">
                <span className="section-label">Render Mode</span>
                <div className="chip-grid">
                  {MODE_ORDER.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`chip-btn ${renderMode === mode ? 'active' : ''}`}
                      onClick={() => setRenderMode(mode)}
                    >
                      {RENDER_MODE_META[mode].label}
                    </button>
                  ))}
                </div>
              </section>

              <SectionPlot engine={engine} row={section} select={setSection} sea={params.seaLevel}
                name={preset + '-' + seed} />

              <section className="drawer-section">
                <span className="section-label">Hydrology &amp; Erosion</span>
                <div className="slider-row">
                  <div className="slider-head">
                    <span>Rainfall</span>
                    <span className="slider-val">{(params.rainRate * 1000).toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Rainfall intensity"
                    min={0}
                    max={0.008}
                    step={0.0002}
                    value={params.rainRate}
                    onChange={(e) => updateParam('rainRate', Number(e.target.value))}
                  />
                </div>

                <div className="slider-row">
                  <div className="slider-head">
                    <span>Dissolution</span>
                    <span className="slider-val">{params.dissolvingRate.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Bedrock dissolution rate"
                    min={0.02}
                    max={0.45}
                    step={0.01}
                    value={params.dissolvingRate}
                    onChange={(e) => updateParam('dissolvingRate', Number(e.target.value))}
                  />
                </div>

                <div className="slider-row">
                  <div className="slider-head">
                    <span>River Inertia</span>
                    <span className="slider-val">{params.riverInertia.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    aria-label="River directional inertia"
                    min={0.05}
                    max={0.92}
                    step={0.02}
                    value={params.riverInertia}
                    onChange={(e) => updateParam('riverInertia', Number(e.target.value))}
                  />
                </div>

                <div className="slider-row">
                  <div className="slider-head">
                    <span>Sea Level</span>
                    <span className="slider-val">{(params.seaLevel * 100).toFixed(0)}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Sea level"
                    min={0.06}
                    max={0.5}
                    step={0.01}
                    value={params.seaLevel}
                    onChange={(e) => updateParam('seaLevel', Number(e.target.value))}
                  />
                </div>
              </section>

              <section className="drawer-section">
                <span className="section-label">Solar Lighting</span>
                <div className="slider-row">
                  <div className="slider-head">
                    <span>Azimuth</span>
                    <span className="slider-val">{params.sunAzimuth.toFixed(0)}°</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Sun azimuth angle"
                    min={0}
                    max={360}
                    step={1}
                    value={params.sunAzimuth}
                    onChange={(e) => updateParam('sunAzimuth', Number(e.target.value))}
                  />
                </div>

                <div className="slider-row">
                  <div className="slider-head">
                    <span>Elevation</span>
                    <span className="slider-val">{params.sunElevation.toFixed(0)}°</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Sun elevation angle"
                    min={10}
                    max={78}
                    step={1}
                    value={params.sunElevation}
                    onChange={(e) => updateParam('sunElevation', Number(e.target.value))}
                  />
                </div>
              </section>

              <section className="drawer-section">
                <span className="section-label">Export</span>
                <div className="action-row">
                  <button type="button" className="ghost-btn" onClick={handleExportPng}>
                    <Camera size={14} /> PNG
                  </button>
                  <button type="button" className="ghost-btn" onClick={handleExportJson}>
                    <Download size={14} /> JSON
                  </button>
                </div>
                <p className="hint-text">
                  Keys: Space run · 1–5 tools · R rivers · V view · G reset · M sound · H hide HUD
                </p>
              </section>
            </aside>
          )}

          <div className="mode-legend hud-surface" aria-hidden="true">
            {renderMode === 'erosion' ? (
              <>
                <span className="legend-swatch">
                  <span className="swatch-dot" style={{ background: '#e06b4f' }} /> Eroded
                </span>
                <span className="legend-swatch">
                  <span className="swatch-dot" style={{ background: '#48c9cf' }} /> Deposited
                </span>
              </>
            ) : renderMode === 'watershed' ? (
              <>
                <span className="legend-swatch">
                  <span className="swatch-dot" style={{ background: '#5ceee6' }} /> High Catchment Flux
                </span>
              </>
            ) : (
              <span>
                {PRESET_META[preset].label} · Seed {seed}
              </span>
            )}
          </div>
        </>
      )}

      <nav className="tool-dock hud-surface" aria-label="Terrain tools and playback">
        <button
          type="button"
          className={`dock-btn ${toolMode === 'orbit' ? 'active' : ''}`}
          onClick={() => setToolMode('orbit')}
          title="Orbit camera (1)"
        >
          <Compass size={16} /> <span>Orbit</span>
        </button>
        <button
          type="button"
          className={`dock-btn ${toolMode === 'rain' ? 'active-water' : ''}`}
          onClick={() => setToolMode('rain')}
          title="Cloudburst brush (2)"
        >
          <CloudRain size={16} /> <span>Rain</span>
        </button>
        <button
          type="button"
          className={`dock-btn ${toolMode === 'uplift' ? 'active' : ''}`}
          onClick={() => setToolMode('uplift')}
          title="Tectonic uplift brush (3)"
        >
          <Mountain size={16} /> <span>Uplift</span>
        </button>
        <button
          type="button"
          className={`dock-btn ${toolMode === 'carve' ? 'active' : ''}`}
          onClick={() => setToolMode('carve')}
          title="Carve valley brush (4)"
        >
          <Droplets size={16} /> <span>Carve</span>
        </button>
        <button
          type="button"
          className={`dock-btn ${toolMode === 'smooth' ? 'active' : ''}`}
          onClick={() => setToolMode('smooth')}
          title="Glacial smooth brush (5)"
        >
          <Eraser size={16} /> <span>Smooth</span>
        </button>

        <span className="dock-divider" aria-hidden="true" />

        <button
          type="button"
          className={`dock-btn ${running ? 'active' : ''}`}
          onClick={() => setRunning((r) => !r)}
          title={running ? 'Pause simulation (Space)' : 'Resume simulation (Space)'}
          aria-label={running ? 'Pause simulation' : 'Resume simulation'}
        >
          {running ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          type="button"
          className="dock-btn"
          onClick={handleStep}
          title="Advance 5 steps"
          aria-label="Advance 5 simulation steps"
        >
          <StepForward size={16} />
        </button>
        <button
          type="button"
          className="dock-btn accent-action"
          onClick={handleCarveRivers}
          title="Carve dendritic river network (R)"
        >
          <Waves size={16} /> <span>Rivers</span>
        </button>
        <button
          type="button"
          className="dock-btn"
          onClick={() => handleReset()}
          title="Reset terrain (G)"
          aria-label="Reset terrain"
        >
          <RotateCcw size={16} />
        </button>
        <button
          type="button"
          className={`dock-btn ${audioOn ? 'active-water' : ''}`}
          onClick={() => void handleToggleAudio()}
          title="Toggle procedural soundscape (M)"
          aria-label={audioOn ? 'Mute audio' : 'Enable audio'}
        >
          {audioOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
        <button
          type="button"
          className="dock-btn"
          onClick={() => setHudHidden((h) => !h)}
          title={hudHidden ? 'Show interface (H)' : 'Hide interface (H)'}
          aria-label={hudHidden ? 'Show interface' : 'Hide interface'}
        >
          {hudHidden ? <Eye size={16} /> : <EyeOff size={16} />}
        </button>
      </nav>
    </main>
  );
}
