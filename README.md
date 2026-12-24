# OROGENY

**Real-time 3D hydraulic erosion, dendritic river-network incision, and alpine terrain laboratory in the browser.**

OROGENY transforms physical geomorphology algorithms into an interactive, 60 FPS WebGL diorama. Sculpt tectonic ridges, trigger localized cloudbursts, watch sediment dissolve and deposit in real time, and carve full coast-to-peak dendritic river networks across four procedural landform archetypes—all backed by custom GLSL strata shaders and procedural Web Audio soundscapes.

![OROGENY 3D Geomorphology Laboratory](./docs/orogeny-desktop.png)

---

## Features

- **Hybrid Real-Time Geomorphology Engine (`src/sim/`)**
  - **Hydraulic Erosion Solver**: Continuous rainfall, gradient-directed flow vectors, velocity-coupled sediment carrying capacity, bedrock dissolution/deposition, bilinear mass advection, evaporation, and thermal angle-of-repose slippage—running inside pre-allocated `Float32Array` buffers with zero per-frame garbage collection.
  - **Priority-Queue River Network Incision**: Coast-to-peak binary min-heap drainage extraction with configurable directional inertia, iterative topological upstream catchment accumulation, and dynamic V-shaped valley downcutting.
- **Four Procedural Landform Archetypes**
  - `Alpine Ridge` — Domain-warped ridged multifractal peaks and glacial saddles.
  - `Caldera` — Shield volcano cone with crater depression and ribbed flanks.
  - `Mesa Plateau` — Stepped sedimentary tablelands and eroded scarps.
  - `Archipelago` — Clustered oceanic ridges emerging from deep bathymetry.
- **Custom GLSL Stratified Diorama Renderer**
  - Floating geological cutaway block with exposed sedimentary bedrock cross-sections.
  - Elevation- and slope-driven biome blending (bathymetry, shoreline cobble, alpine meadow, scree, granite strata bands, snowline).
  - Live glistening river channels and translucent Fresnel ocean plane with animated shoreline foam.
  - Four real-time scientific visualization modes:
    - **Terrain** — Natural alpine diorama with dynamic golden-hour lighting.
    - **Contours** — Hypsometric ramp with crisp minor and major elevation contour lines.
    - **Watershed** — High-contrast catchment drainage flux network.
    - **Erosion Δ** — Net elevation delta heatmap (warm terracotta = eroded, cyan = deposited).
- **Interactive Terraforming Brushes**
  - Raycasted 3D ring cursor directly over the terrain surface: **Orbit**, **Rain (Cloudburst)**, **Uplift**, **Carve**, and **Smooth**.
- **Procedural Web Audio Soundscape**
  - Zero external audio assets. Synthesizes wind ambience, reactive rainfall texture, tactile sculpting rumble, and harmonic river-carving chimes via the Web Audio API (muted by default until enabled).
- **Export & Keyboard Controls**
  - One-click **PNG snapshot** and **heightmap JSON export**.
  - Shortcuts: `Space` play/pause · `1–5` tools · `R` carve rivers · `V` cycle render mode · `G` reset terrain · `M` toggle sound · `H` hide HUD.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Core Simulation | Pure TypeScript (`Float32Array` typed buffers, binary min-heap, deterministic Mulberry32 PRNG) |
| 3D Rendering | Three.js, custom GLSL vertex/fragment shaders, GPU `DataTexture` sync |
| Interface | React 19, Vite 8, Lucide icons, editorial glass-hairline CSS |
| Audio | Native Web Audio API procedural synthesis |
| Testing | Vitest |

---

## Architecture Overview

```text
orogeny/
├── src/
│   ├── sim/
│   │   ├── types.ts            # Simulation parameters, presets, telemetry types
│   │   ├── prng.ts             # Deterministic PRNG + 2D gradient / FBM / ridged noise
│   │   ├── minHeap.ts          # Allocation-light binary min-heap for river extraction
│   │   ├── terrainGen.ts       # Landform archetype generators
│   │   ├── erosionEngine.ts    # Hydraulic erosion + drainage-network solver
│   │   └── __tests__/          # Vitest unit tests for core simulation invariants
│   ├── scene/
│   │   ├── terrainShaders.ts   # GLSL terrain, strata, contours, watershed & water shaders
│   │   └── OrogenyViewport.tsx # Three.js scene, cutaway skirt, raycasted brushes, DPR scaling
│   ├── audio/
│   │   └── soundscape.ts       # Procedural wind, rain & sculpting Web Audio engine
│   ├── App.tsx                 # Minimal HUD, keyboard shortcuts, presets, export actions
│   └── styles.css              # Design tokens, glass surfaces, responsive layout
├── DESIGN.md                   # Visual direction and design-token specification
├── THIRD_PARTY_NOTICES.md      # Preserved attribution & license text
└── LICENSE                     # MIT License
```

The simulation kernel (`src/sim/`) is completely decoupled from React and Three.js, making every numerical solver deterministic, testable in Node.js, and straightforward to port to Web Workers or WebGPU compute shaders in the future.

---

## Installation & Local Development

### Prerequisites
- Node.js 20+ (tested on Node.js 22)
- Modern browser with WebGL2 support

### Setup

```bash
git clone https://github.com/kamilahmadhashmi/orogeny.git
cd orogeny
npm install
```

### Scripts

```bash
npm run dev        # Start Vite dev server
npm run test       # Run Vitest unit tests
npm run typecheck  # Type-check with TypeScript
npm run build      # Type-check and build production bundle to dist/
npm run preview    # Serve production build locally at http://127.0.0.1:4173
```

---

## Performance Considerations

- **Zero per-frame simulation allocations**: All hydraulic and drainage buffers are pre-allocated `Float32Array` / `Int32Array` arrays sized once at startup (`128 × 128` grid = 16,384 cells).
- **Direct GPU texture upload**: Only height (`RGBA Float32`) and hydrology/delta (`RGBA Uint8`) textures are updated per frame—no geometry rebuilding during live erosion.
- **Integrated-GPU friendly**: DPR capped at `2`, single-pass terrain shader with analytical normals derived directly from the height texture.

---

## Future Roadmap

- Optional **WebGPU compute shader** backend for `512 × 512` and `1024 × 1024` real-time grids.
- **Cross-section slice tool** to inspect stratigraphic rock thickness along any drawn line.
- **Rain-shadow / orographic precipitation** coupled to wind direction.
- **GeoTIFF / 16-bit PNG heightmap export** for Blender, Unreal Engine, and Godot.

---

## License

MIT License — see [LICENSE](./LICENSE).

---

# INSPIRATION

OROGENY is an independently conceived interactive 3D product built in TypeScript, React, Three.js, GLSL, and Web Audio. Its core geomorphological modeling concepts were inspired by:

- **Original Repository**: `dandrino/terrain-erosion-3-ways`
- **GitHub URL**: https://github.com/dandrino/terrain-erosion-3-ways
- **Creator**: Daniel Andrino
- **Engineering Concepts Inspiring This Implementation**:
  - Semi-physical grid-based hydraulic erosion with gradient-directed water/sediment advection, velocity-coupled carrying capacity, and angle-of-repose thermal slippage.
  - Graph-based river-network generation using a priority queue seeded from coastlines with directional inertia, upstream catchment volume accumulation, and valley downcutting.
- **License & Attribution**: MIT License — Copyright (c) 2018 Daniel Andrino. Full notice preserved in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
