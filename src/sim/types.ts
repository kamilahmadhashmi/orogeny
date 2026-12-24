export type TerrainPreset = 'alpine' | 'volcano' | 'mesa' | 'archipelago';

export type RenderMode = 'terrain' | 'contours' | 'watershed' | 'erosion';

export type ToolMode = 'orbit' | 'rain' | 'uplift' | 'carve' | 'smooth';

export interface SimParams {
  /** Uniform precipitation added per simulation step */
  rainRate: number;
  /** Fraction of surface water evaporated per step */
  evaporationRate: number;
  /** Sediment carrying capacity multiplier */
  sedimentCapacity: number;
  /** Rate at which fast water dissolves bedrock */
  dissolvingRate: number;
  /** Rate at which saturated water deposits sediment */
  depositionRate: number;
  /** Threshold slope above which thermal talus slippage occurs */
  reposeSlope: number;
  /** Directional inertia for priority-queue river carving (0..0.95) */
  riverInertia: number;
  /** Strength of drainage downcutting during river carving */
  riverDowncut: number;
  /** Normalized water level (0..1) */
  seaLevel: number;
  /** Sun azimuth in degrees (0..360) */
  sunAzimuth: number;
  /** Sun elevation in degrees (8..80) */
  sunElevation: number;
}

export interface SimStats {
  iteration: number;
  totalWater: number;
  totalSediment: number;
  minHeight: number;
  maxHeight: number;
  relief: number;
  maxFlux: number;
  riverCells: number;
}

export const DEFAULT_SIM_PARAMS: SimParams = {
  rainRate: 0.0012,
  evaporationRate: 0.022,
  sedimentCapacity: 2.2,
  dissolvingRate: 0.08,
  depositionRate: 0.11,
  reposeSlope: 0.042,
  riverInertia: 0.45,
  riverDowncut: 0.55,
  seaLevel: 0.22,
  sunAzimuth: 228,
  sunElevation: 31,
};

export const PRESET_META: Record<
  TerrainPreset,
  { label: string; subtitle: string; defaultSeaLevel: number }
> = {
  alpine: {
    label: 'Alpine Ridge',
    subtitle: 'Folded peaks & glacial saddles',
    defaultSeaLevel: 0.2,
  },
  volcano: {
    label: 'Caldera',
    subtitle: 'Shield cone with crater basin',
    defaultSeaLevel: 0.23,
  },
  mesa: {
    label: 'Mesa Plateau',
    subtitle: 'Stratified tableland & scarps',
    defaultSeaLevel: 0.18,
  },
  archipelago: {
    label: 'Archipelago',
    subtitle: 'Clustered oceanic ridges',
    defaultSeaLevel: 0.34,
  },
};

export const RENDER_MODE_META: Record<RenderMode, { label: string; short: string }> = {
  terrain: { label: 'Terrain', short: 'TRN' },
  contours: { label: 'Contours', short: 'CNT' },
  watershed: { label: 'Watershed', short: 'HYD' },
  erosion: { label: 'Erosion Δ', short: 'ΔH' },
};
