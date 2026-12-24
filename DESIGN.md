# OROGENY — Design & Architecture Specification

## Product Identity
- **Name**: `OROGENY`
- **Tagline**: Real-time hydraulic erosion, river-network incision & alpine terrain laboratory.
- **Audience**: Creative technologists, graphics/simulation engineers, geologists, students, and anyone curious about how landscapes are carved by water and tectonics.
- **Mood**: Precision geological observatory / museum-grade floating topographic diorama under warm low-angle sunlight.

## Aesthetic Direction (Selected)
We evaluated five directions:
1. **Survey Instrument / Obsidian Diorama (SELECTED)**: Full-bleed dark slate studio backdrop (`#0d1114` to `#192026` subtle radial depth), floating stratified terrain cutaway block, hairline translucent glass edge-HUD (`rgba(16, 21, 26, 0.72)`), warm sandstone/brass accent (`#d9a066`), glacier-teal hydrological accent (`#3cc3c8`), `Space Grotesk` display + `IBM Plex Mono` tabular telemetry.
2. Bright Cartographic Atlas (ivory paper backdrop, ink contours) — strong, slightly flatter for 3D lighting drama.
3. Brutalist Field Manual — overly stark for a tactile terrain toy.
4. Neon Synthwave Wireframe — cliché, obscures geological realism.
5. Heavy Dashboard Sidebar — rejected; fights the immersive full-viewport canvas.

## Color & Typography Tokens
- `--bg-void: #0b0f13` (canvas studio floor)
- `--bg-panel: rgba(13, 18, 23, 0.78)` with `backdrop-filter: blur(14px)`
- `--border-hairline: rgba(226, 234, 240, 0.14)`
- `--ink-primary: #eef2f5`
- `--ink-muted: #93a1ad`
- `--accent-brass: #d9a066` (active tool / tectonic / erosion highlight)
- `--accent-water: #48c9cf` (hydrology / river / deposition highlight)
- `--danger-erode: #e06b4f` (net erosion delta)
- Font display/UI: `'Space Grotesk', system-ui, sans-serif`
- Font telemetry: `'IBM Plex Mono', ui-monospace, monospace` (`font-variant-numeric: tabular-nums`)

## Layout & User Journey
- **Opening state**: Full-viewport 3D floating geological cutaway block already alive with subtle golden-hour light, shimmering alpine water, and live gentle hydraulic erosion ticking.
- **Top-left identity badge**: Minimal wordmark `OROGENY` + compact status line + live simulation indicator dot.
- **Top-right telemetry strip**: Tabular monospace readouts (`ITER`, `WATER`, `RELIEF`, `FPS`) + drawer toggle button.
- **Bottom-center floating tool dock**: `Orbit` · `Rain` · `Uplift` · `Carve` · `Smooth` | `Play/Pause` · `Step` · `Rivers` · `Reset` · `Sound`.
- **Right collapsible instrument drawer** (collapsed cleanly on narrow screens, compact 272px on desktop):
  - Landform Preset (`Alpine`, `Volcano`, `Mesa`, `Archipelago`)
  - Render Mode (`Terrain`, `Contours`, `Watershed`, `Erosion Δ`)
  - Simulation sliders (`Rainfall`, `Dissolution`, `Slippage`, `River Inertia`, `Sun Angle`, `Sea Level`)
  - Seed input + Randomize + Export PNG + Export Heightmap JSON.
- **Keyboard shortcuts**: `Space` Play/Pause, `1–5` Tools, `R` Carve Rivers, `G` New Terrain, `V` Cycle View Mode, `M` Audio Mute, `H` Toggle HUD.

## Accessibility & Performance
- WCAG AA contrast for all controls and text overlays.
- Full keyboard accessibility with visible `:focus-visible` outlines.
- `prefers-reduced-motion` honored (pauses auto-turntable / dampens UI transitions).
- Pure TypeScript simulation kernel using pre-allocated `Float32Array` buffers (zero GC churn per frame!) for silky 60 FPS on integrated AMD Radeon graphics.
