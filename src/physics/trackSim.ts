import type {
  ChassisBodyType,
  ChassisConfig,
  DynoPoint,
  EngineMode,
  EvConfig,
  IceConfig,
  VehicleArchetypeId,
} from '../types/powertrain';
import { appState } from '../state/appState';
import {
  computeChassisMetrics,
  computeChassisTrackDynamics,
  computeEffectiveInertialMassKg,
  computeVehicleDragForceN,
} from './chassisPhysics';
import {
  computeEvPhysicalDimensionsAndWeight,
  computeIcePhysicalDimensionsAndWeight,
  VEHICLE_ARCHETYPES,
} from './fineTunerPhysics';
import {
  getEvGearboxBehavior,
  getEvMaxGears,
  getIceGearboxBehavior,
  getIceMaxGears,
  resolveGearRatios,
} from './gearboxSim';
import { sampleDynoAtRpm } from './units';

export type TrackCircuitId =
  | 'monza'
  | 'spa'
  | 'nordschleife'
  | 'suzuka'
  | 'silverstone'
  | 'laguna_seca'
  | 'interlagos'
  | 'le_mans'
  | 'road_america'
  | 'daytona_nascar'
  | 'rally_portugal'
  | 'drag_strip';

export interface TrackCornerMarker {
  frac: number;
  name: string;
}

export interface TrackCircuitSpec {
  id: TrackCircuitId;
  name: string;
  shortName: string;
  countryCode: string;
  lengthMeters: number;
  turns: number;
  gripMultiplier: number;
  characteristicPt: string;
  characteristicEn: string;
  sectorSplits: [number, number];
  hasOverpass?: boolean;
  isDragStrip?: boolean;
  corners: TrackCornerMarker[];
  controlPoints: ReadonlyArray<readonly [number, number]>;
}

export interface TrackSample {
  s: number;
  ds: number;
  rx: number;
  ry: number;
  tx: number;
  ty: number;
  kappa: number;
}

export interface TrackGeometry {
  spec: TrackCircuitSpec;
  samples: TrackSample[];
  totalLengthMeters: number;
}

export interface TrackVehicleInput {
  mode: EngineMode;
  archetypeId?: VehicleArchetypeId;
  vehicleWeightTonnes?: number;
  peakPowerKw: number;
  peakTorqueNm: number;
  idleRpm: number;
  maxRpm: number;
  dynoPoints: DynoPoint[];
  iceConfig?: IceConfig;
  evConfig?: EvConfig;
  chassisConfig?: ChassisConfig;
  evEffPct?: number;
  customGearRatios?: number[];
}

export interface TrackProfileEstimate {
  estLapTimeSec: number;
  estSectorTimesSec: [number, number, number];
  estTopSpeedKmh: number;
  estAvgSpeedKmh: number;
  estFuelOrEnergyLap: number;
  isElectric: boolean;
  estStintLaps: number;
  vAllowedMs: number[];
  vProfileMs: number[];
  vMaxCornerMs: number[];
  powerToWeightKwPerT: number;
  resolvedChassisType?: ChassisBodyType;
  resolvedCdA: number;
  resolvedDownforceClA: number;
  resolvedMassKg: number;
}

export interface TrackTrailPoint {
  rx: number;
  ry: number;
  mode: 'accel' | 'coast' | 'brake';
}

export interface TrackRunState {
  running: boolean;
  lapFinished: boolean;
  simSpeed: number;
  totalLaps: number;
  currentLap: number;
  lapTimesSec: number[];
  bestLapTimeSec: number | null;
  lastLapTimeSec: number | null;
  distanceM: number;
  progress: number;
  elapsedSec: number;
  speedMs: number;
  speedKmh: number;
  rpm: number;
  gear: number;
  maxGears: number;
  isContinuousGearbox: boolean;
  throttle: number;
  brake: number;
  latG: number;
  longG: number;
  powerKwNow: number;
  rx: number;
  ry: number;
  tx: number;
  ty: number;
  currentSector: 1 | 2 | 3;
  sectorTimesSec: [number | null, number | null, number | null];
  peakSpeedKmh: number;
  avgSpeedKmh: number;
  peakLatG: number;
  peakAccelG: number;
  peakBrakeG: number;
  peakPowerKwUsed: number;
  avgPowerKwUsed: number;
  shiftCount: number;
  fuelOrEnergyUsed: number;
  shiftCutTimerSec: number;
  redlineSec: number;
  trail: TrackTrailPoint[];
  _energyAccumJ: number;
  _powerIntegralKwSec: number;
  _lastTrailDistM: number;
  _lapStartElapsedSec: number;
  _lapStartDistM: number;
}

interface ArchetypeTrackDynamics {
  muBase: number;
  downforceClA: number;
  brakeG: number;
}

const ARCHETYPE_TRACK_DYNAMICS: Record<VehicleArchetypeId, ArchetypeTrackDynamics> = {
  city: { muBase: 0.96, downforceClA: 0.05, brakeG: 0.95 },
  compact_hatch: { muBase: 1.08, downforceClA: 0.14, brakeG: 1.08 },
  track: { muBase: 1.38, downforceClA: 0.74, brakeG: 1.42 },
  gt: { muBase: 1.24, downforceClA: 0.38, brakeG: 1.25 },
  supercar: { muBase: 1.46, downforceClA: 1.18, brakeG: 1.54 },
  hypercar: { muBase: 1.62, downforceClA: 1.98, brakeG: 1.76 },
  offroad: { muBase: 0.92, downforceClA: 0.04, brakeG: 0.92 },
  truck_light: { muBase: 0.76, downforceClA: 0.02, brakeG: 0.75 },
  truck_heavy: { muBase: 0.68, downforceClA: 0.01, brakeG: 0.66 },
};

export const TRACK_CIRCUITS: Record<TrackCircuitId, TrackCircuitSpec> = {
  monza: {
    id: 'monza',
    name: 'Autodromo Nazionale Monza',
    shortName: 'Monza',
    countryCode: 'IT',
    lengthMeters: 5793,
    turns: 11,
    gripMultiplier: 1.01,
    characteristicPt: 'Templo da Velocidade · Retas longas & chicanes fortes',
    characteristicEn: 'Temple of Speed · Long straights & heavy chicanes',
    sectorSplits: [0.34, 0.68],
    corners: [
      { frac: 0.14, name: 'Rettifilo' },
      { frac: 0.25, name: 'Curva Grande' },
      { frac: 0.37, name: 'Roggia' },
      { frac: 0.51, name: 'Lesmo' },
      { frac: 0.72, name: 'Ascari' },
      { frac: 0.89, name: 'Parabolica' },
    ],
    controlPoints: [
      [0.24, 0.82],
      [0.48, 0.82],
      [0.74, 0.82],
      [0.79, 0.81],
      [0.80, 0.77],
      [0.83, 0.76],
      [0.88, 0.69],
      [0.91, 0.58],
      [0.88, 0.46],
      [0.80, 0.38],
      [0.76, 0.38],
      [0.74, 0.34],
      [0.68, 0.31],
      [0.64, 0.20],
      [0.54, 0.16],
      [0.45, 0.23],
      [0.39, 0.36],
      [0.34, 0.45],
      [0.28, 0.46],
      [0.25, 0.50],
      [0.21, 0.48],
      [0.14, 0.56],
      [0.10, 0.68],
      [0.13, 0.79],
    ],
  },
  spa: {
    id: 'spa',
    name: 'Circuit de Spa-Francorchamps',
    shortName: 'Spa-Francorchamps',
    countryCode: 'BE',
    lengthMeters: 7004,
    turns: 19,
    gripMultiplier: 1.03,
    characteristicPt: 'Alta velocidade, curvas rápidas & desnível icónico',
    characteristicEn: 'High-speed sweepers, Eau Rouge & Kemmel Straight',
    sectorSplits: [0.32, 0.69],
    corners: [
      { frac: 0.08, name: 'La Source' },
      { frac: 0.17, name: 'Eau Rouge' },
      { frac: 0.28, name: 'Kemmel' },
      { frac: 0.40, name: 'Bruxelles' },
      { frac: 0.55, name: 'Pouhon' },
      { frac: 0.82, name: 'Blanchimont' },
      { frac: 0.94, name: 'Bus Stop' },
    ],
    controlPoints: [
      [0.20, 0.25],
      [0.11, 0.17],
      [0.14, 0.12],
      [0.24, 0.22],
      [0.33, 0.31],
      [0.36, 0.30],
      [0.50, 0.20],
      [0.68, 0.15],
      [0.74, 0.22],
      [0.71, 0.28],
      [0.78, 0.38],
      [0.88, 0.44],
      [0.84, 0.53],
      [0.72, 0.48],
      [0.64, 0.57],
      [0.75, 0.70],
      [0.84, 0.78],
      [0.74, 0.86],
      [0.58, 0.80],
      [0.45, 0.69],
      [0.33, 0.55],
      [0.24, 0.39],
      [0.26, 0.32],
    ],
  },
  nordschleife: {
    id: 'nordschleife',
    name: 'Nürburgring Nordschleife',
    shortName: 'Nordschleife',
    countryCode: 'DE',
    lengthMeters: 20832,
    turns: 73,
    gripMultiplier: 0.96,
    characteristicPt: 'Inferno Verde · 20.8 km técnicos & Döttinger Höhe',
    characteristicEn: 'Green Hell · 20.8 km technical coaster & long straight',
    sectorSplits: [0.34, 0.68],
    corners: [
      { frac: 0.12, name: 'Flugplatz' },
      { frac: 0.27, name: 'Adenauer Forst' },
      { frac: 0.52, name: 'Karussell' },
      { frac: 0.73, name: 'Pflanzgarten' },
      { frac: 0.89, name: 'Döttinger Höhe' },
    ],
    controlPoints: [
      [0.30, 0.80],
      [0.18, 0.86],
      [0.11, 0.80],
      [0.16, 0.70],
      [0.12, 0.58],
      [0.18, 0.48],
      [0.24, 0.42],
      [0.20, 0.30],
      [0.29, 0.22],
      [0.38, 0.27],
      [0.44, 0.18],
      [0.55, 0.14],
      [0.65, 0.20],
      [0.61, 0.30],
      [0.70, 0.34],
      [0.78, 0.24],
      [0.87, 0.28],
      [0.89, 0.40],
      [0.80, 0.47],
      [0.84, 0.58],
      [0.76, 0.66],
      [0.64, 0.60],
      [0.56, 0.67],
      [0.46, 0.73],
      [0.37, 0.77],
    ],
  },
  suzuka: {
    id: 'suzuka',
    name: 'Suzuka International Circuit',
    shortName: 'Suzuka',
    countryCode: 'JP',
    lengthMeters: 5807,
    turns: 18,
    gripMultiplier: 1.04,
    characteristicPt: 'Traçado técnico em 8 · Esses, Degner, Spoon & 130R',
    characteristicEn: 'Technical figure-8 · Esses, Spoon Curve & 130R',
    sectorSplits: [0.35, 0.67],
    hasOverpass: true,
    corners: [
      { frac: 0.12, name: 'Turn 1' },
      { frac: 0.24, name: 'Esses' },
      { frac: 0.40, name: 'Degner' },
      { frac: 0.52, name: 'Hairpin' },
      { frac: 0.68, name: 'Spoon' },
      { frac: 0.84, name: '130R' },
      { frac: 0.93, name: 'Casio' },
    ],
    controlPoints: [
      [0.54, 0.64],
      [0.74, 0.56],
      [0.88, 0.48],
      [0.91, 0.38],
      [0.83, 0.33],
      [0.77, 0.40],
      [0.72, 0.30],
      [0.65, 0.36],
      [0.60, 0.24],
      [0.52, 0.22],
      [0.46, 0.34],
      [0.42, 0.44],
      [0.49, 0.49],
      [0.45, 0.56],
      [0.37, 0.46],
      [0.32, 0.52],
      [0.24, 0.68],
      [0.14, 0.72],
      [0.11, 0.82],
      [0.22, 0.84],
      [0.37, 0.74],
      [0.46, 0.68],
    ],
  },
  silverstone: {
    id: 'silverstone',
    name: 'Silverstone Circuit GP',
    shortName: 'Silverstone GP',
    countryCode: 'UK',
    lengthMeters: 5891,
    turns: 18,
    gripMultiplier: 1.04,
    characteristicPt: 'Curvas de carga aerodinâmica · Maggotts-Becketts & Hangar',
    characteristicEn: 'High-downforce flow · Maggotts-Becketts & Hangar Straight',
    sectorSplits: [0.33, 0.68],
    corners: [
      { frac: 0.14, name: 'Village' },
      { frac: 0.30, name: 'Brooklands' },
      { frac: 0.44, name: 'Copse' },
      { frac: 0.56, name: 'Maggotts-Becketts' },
      { frac: 0.76, name: 'Stowe' },
      { frac: 0.90, name: 'Club' },
    ],
    controlPoints: [
      [0.35, 0.82],
      [0.50, 0.84],
      [0.60, 0.76],
      [0.56, 0.66],
      [0.64, 0.60],
      [0.68, 0.46],
      [0.64, 0.34],
      [0.72, 0.28],
      [0.78, 0.20],
      [0.68, 0.14],
      [0.52, 0.18],
      [0.44, 0.28],
      [0.36, 0.24],
      [0.28, 0.30],
      [0.22, 0.44],
      [0.14, 0.56],
      [0.12, 0.68],
      [0.22, 0.76],
    ],
  },
  laguna_seca: {
    id: 'laguna_seca',
    name: 'WeatherTech Raceway Laguna Seca',
    shortName: 'Laguna Seca',
    countryCode: 'US',
    lengthMeters: 3602,
    turns: 11,
    gripMultiplier: 0.99,
    characteristicPt: 'Circuito compacto & travagens fortes · Corkscrew icónico',
    characteristicEn: 'Compact braking & traction test · Iconic Corkscrew',
    sectorSplits: [0.34, 0.68],
    corners: [
      { frac: 0.16, name: 'Andretti' },
      { frac: 0.36, name: 'Turn 4' },
      { frac: 0.56, name: 'Rahal' },
      { frac: 0.68, name: 'Corkscrew' },
      { frac: 0.82, name: 'Rainey' },
      { frac: 0.93, name: 'Turn 11' },
    ],
    controlPoints: [
      [0.28, 0.78],
      [0.56, 0.80],
      [0.82, 0.78],
      [0.88, 0.72],
      [0.82, 0.66],
      [0.70, 0.62],
      [0.62, 0.52],
      [0.64, 0.38],
      [0.52, 0.26],
      [0.36, 0.20],
      [0.24, 0.22],
      [0.22, 0.30],
      [0.27, 0.36],
      [0.20, 0.46],
      [0.14, 0.58],
      [0.16, 0.72],
      [0.20, 0.78],
    ],
  },
  interlagos: {
    id: 'interlagos',
    name: 'Autódromo José Carlos Pace (Interlagos)',
    shortName: 'Interlagos',
    countryCode: 'BR',
    lengthMeters: 4309,
    turns: 15,
    gripMultiplier: 0.99,
    characteristicPt: 'Curvas técnicas, S do Senna & Subida dos Boxes em altitude',
    characteristicEn: 'Flowing elevation changes, Senna S & Subida dos Boxes climb',
    sectorSplits: [0.30, 0.72],
    corners: [
      { frac: 0.11, name: 'S do Senna' },
      { frac: 0.25, name: 'Curva do Sol' },
      { frac: 0.39, name: 'Lago' },
      { frac: 0.56, name: 'Ferradura' },
      { frac: 0.69, name: 'Pinheirinho' },
      { frac: 0.85, name: 'Junção' },
    ],
    controlPoints: [
      [0.26, 0.80],
      [0.54, 0.74],
      [0.80, 0.64],
      [0.86, 0.56],
      [0.78, 0.52],
      [0.82, 0.44],
      [0.74, 0.30],
      [0.56, 0.22],
      [0.34, 0.20],
      [0.16, 0.28],
      [0.18, 0.42],
      [0.34, 0.42],
      [0.44, 0.36],
      [0.54, 0.42],
      [0.48, 0.54],
      [0.34, 0.50],
      [0.24, 0.58],
      [0.14, 0.70],
      [0.18, 0.80],
    ],
  },
  le_mans: {
    id: 'le_mans',
    name: 'Circuit des 24 Heures du Mans',
    shortName: 'Le Mans',
    countryCode: 'FR',
    lengthMeters: 13626,
    turns: 38,
    gripMultiplier: 1.0,
    characteristicPt: '24 Horas de resistência · Retas de Mulsanne & Curvas Porsche',
    characteristicEn: '24h endurance icon · Mulsanne Straights & Porsche Curves',
    sectorSplits: [0.33, 0.68],
    corners: [
      { frac: 0.10, name: 'Dunlop' },
      { frac: 0.22, name: 'Tertre Rouge' },
      { frac: 0.40, name: 'Hunaudières' },
      { frac: 0.59, name: 'Mulsanne' },
      { frac: 0.73, name: 'Arnage' },
      { frac: 0.86, name: 'Porsche' },
    ],
    controlPoints: [
      [0.16, 0.66],
      [0.16, 0.44],
      [0.22, 0.34],
      [0.18, 0.24],
      [0.26, 0.18],
      [0.44, 0.20],
      [0.47, 0.24],
      [0.50, 0.20],
      [0.66, 0.20],
      [0.69, 0.24],
      [0.72, 0.20],
      [0.88, 0.22],
      [0.91, 0.28],
      [0.84, 0.44],
      [0.78, 0.62],
      [0.72, 0.70],
      [0.75, 0.78],
      [0.68, 0.84],
      [0.50, 0.80],
      [0.36, 0.76],
      [0.28, 0.82],
      [0.20, 0.78],
    ],
  },
  road_america: {
    id: 'road_america',
    name: 'Road America · Trans-Am Series',
    shortName: 'Trans-Am (Road America)',
    countryCode: 'US',
    lengthMeters: 6515,
    turns: 14,
    gripMultiplier: 1.0,
    characteristicPt: 'Clássico Trans-Am americano · Retas longas, Carousel & The Kink',
    characteristicEn: 'Iconic American Trans-Am road course · High-speed Carousel & Kink',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.12, name: 'Turn 1' },
      { frac: 0.28, name: 'Moraine Sweep' },
      { frac: 0.50, name: 'Carousel' },
      { frac: 0.66, name: 'The Kink' },
      { frac: 0.80, name: 'Canada Corner' },
    ],
    controlPoints: [
      [0.14, 0.62],
      [0.14, 0.30],
      [0.24, 0.20],
      [0.34, 0.28],
      [0.30, 0.42],
      [0.26, 0.54],
      [0.42, 0.52],
      [0.54, 0.36],
      [0.72, 0.30],
      [0.84, 0.36],
      [0.86, 0.50],
      [0.72, 0.56],
      [0.64, 0.66],
      [0.76, 0.78],
      [0.66, 0.84],
      [0.48, 0.74],
      [0.32, 0.76],
      [0.20, 0.74],
    ],
  },
  daytona_nascar: {
    id: 'daytona_nascar',
    name: 'Daytona International Speedway (NASCAR)',
    shortName: 'Daytona (NASCAR)',
    countryCode: 'US',
    lengthMeters: 4023,
    turns: 4,
    gripMultiplier: 1.38,
    characteristicPt: 'Oval NASCAR com inclinação de 31° · Velocidade máxima em vácuo',
    characteristicEn: '31° banked NASCAR superspeedway · Flat-out drafting speeds',
    sectorSplits: [0.34, 0.67],
    corners: [
      { frac: 0.10, name: 'Tri-Oval' },
      { frac: 0.26, name: 'Turn 1' },
      { frac: 0.42, name: 'Turn 2' },
      { frac: 0.60, name: 'Backstretch' },
      { frac: 0.78, name: 'Turn 3' },
      { frac: 0.90, name: 'Turn 4' },
    ],
    controlPoints: [
      [0.50, 0.76],
      [0.72, 0.71],
      [0.88, 0.58],
      [0.89, 0.40],
      [0.76, 0.24],
      [0.50, 0.22],
      [0.24, 0.24],
      [0.11, 0.40],
      [0.12, 0.58],
      [0.28, 0.71],
    ],
  },
  rally_portugal: {
    id: 'rally_portugal',
    name: 'Rally de Portugal (WRC · Fafe & Arganil)',
    shortName: 'Rali de Portugal',
    countryCode: 'PT',
    lengthMeters: 5840,
    turns: 18,
    gripMultiplier: 0.72,
    characteristicPt: 'Rali de Portugal (Terra) · Troços de Arganil, Lousã & Salto de Fafe',
    characteristicEn: 'WRC Rally de Portugal (Gravel) · Arganil, Lousã & Fafe Jump stage',
    sectorSplits: [0.33, 0.66],
    corners: [
      { frac: 0.14, name: 'Lousã' },
      { frac: 0.34, name: 'Arganil' },
      { frac: 0.54, name: 'Mortágua' },
      { frac: 0.74, name: 'Salto Fafe' },
      { frac: 0.90, name: 'Pedra Sentada' },
    ],
    controlPoints: [
      [0.16, 0.74],
      [0.14, 0.54],
      [0.26, 0.46],
      [0.18, 0.30],
      [0.32, 0.20],
      [0.44, 0.34],
      [0.52, 0.20],
      [0.68, 0.22],
      [0.62, 0.38],
      [0.78, 0.34],
      [0.88, 0.46],
      [0.76, 0.58],
      [0.86, 0.72],
      [0.70, 0.80],
      [0.54, 0.66],
      [0.44, 0.80],
      [0.30, 0.72],
      [0.24, 0.80],
    ],
  },
  drag_strip: {
    id: 'drag_strip',
    name: '3 km Standing-Start Drag Strip',
    shortName: 'Drag Strip 3 km',
    countryCode: 'DRAG',
    lengthMeters: 3000,
    turns: 0,
    gripMultiplier: 1.14,
    isDragStrip: true,
    characteristicPt: 'Arrancada de 3.00 km · Partida parada & velocidade máxima',
    characteristicEn: '3.00 km Standing-Start Drag Strip · Pure top-speed pull',
    sectorSplits: [0.134, 0.536],
    corners: [
      { frac: 0.134, name: '402m' },
      { frac: 0.333, name: '1 km' },
      { frac: 0.536, name: '1.61 km' },
      { frac: 0.8, name: '2.4 km' },
      { frac: 0.99, name: '3 km' },
    ],
    controlPoints: [
      [0.08, 0.52],
      [0.92, 0.52],
    ],
  },
};

export const TRACK_CIRCUIT_LIST: TrackCircuitSpec[] = [
  TRACK_CIRCUITS.monza,
  TRACK_CIRCUITS.spa,
  TRACK_CIRCUITS.nordschleife,
  TRACK_CIRCUITS.suzuka,
  TRACK_CIRCUITS.silverstone,
  TRACK_CIRCUITS.laguna_seca,
  TRACK_CIRCUITS.interlagos,
  TRACK_CIRCUITS.le_mans,
  TRACK_CIRCUITS.road_america,
  TRACK_CIRCUITS.daytona_nascar,
  TRACK_CIRCUITS.rally_portugal,
  TRACK_CIRCUITS.drag_strip,
];

const geometryCache = new Map<TrackCircuitId, TrackGeometry>();

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function buildTrackGeometry(circuitId: TrackCircuitId): TrackGeometry {
  const cached = geometryCache.get(circuitId);
  if (cached) return cached;

  const spec = TRACK_CIRCUITS[circuitId] || TRACK_CIRCUITS.monza;
  if (spec.isDragStrip) {
    const count = 180;
    const ds = spec.lengthMeters / count;
    const samples: TrackSample[] = [];
    for (let i = 0; i < count; i++) {
      const frac = i / count;
      samples.push({
        s: i * ds,
        ds,
        rx: 0.08 + frac * 0.84,
        ry: 0.52,
        tx: 1,
        ty: 0,
        kappa: 0,
      });
    }
    const geom: TrackGeometry = {
      spec,
      samples,
      totalLengthMeters: spec.lengthMeters,
    };
    geometryCache.set(circuitId, geom);
    return geom;
  }

  const pts = spec.controlPoints;
  const nCtrl = pts.length;
  const subDivs = spec.id === 'nordschleife' ? 24 : 18;
  const rawPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < nCtrl; i++) {
    const p0 = pts[(i - 1 + nCtrl) % nCtrl];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % nCtrl];
    const p3 = pts[(i + 2) % nCtrl];
    for (let s = 0; s < subDivs; s++) {
      const t = s / subDivs;
      rawPts.push({
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
      });
    }
  }

  const count = rawPts.length;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of rawPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const span = Math.max(1e-4, maxX - minX, maxY - minY);
  const padX = (1 - (maxX - minX) / span) * 0.5;
  const padY = (1 - (maxY - minY) / span) * 0.5;

  const normPts = rawPts.map((p) => ({
    x: 0.08 + ((p.x - minX) / span + padX) * 0.84,
    y: 0.1 + ((p.y - minY) / span + padY) * 0.8,
  }));

  let normPerimeter = 0;
  const rawSegLen: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = normPts[i];
    const b = normPts[(i + 1) % count];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    rawSegLen.push(d);
    normPerimeter += d;
  }

  const meterScale = spec.lengthMeters / Math.max(1e-4, normPerimeter);

  // Compute raw curvature at each point in 1/m, then smooth locally to avoid spline quantization spikes.
  const rawKappa: number[] = [];
  for (let i = 0; i < count; i++) {
    const prev = normPts[(i - 2 + count) % count];
    const curr = normPts[i];
    const next = normPts[(i + 2) % count];
    const ax = (curr.x - prev.x) * meterScale;
    const ay = (curr.y - prev.y) * meterScale;
    const bx = (next.x - curr.x) * meterScale;
    const by = (next.y - curr.y) * meterScale;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    const lc = Math.hypot(ax + bx, ay + by);
    if (la < 0.5 || lb < 0.5 || lc < 0.5) {
      rawKappa.push(0);
    } else {
      const cross = ax * by - ay * bx;
      const k = (2 * cross) / (la * lb * lc);
      rawKappa.push(Math.max(-0.085, Math.min(0.085, k)));
    }
  }

  const samples: TrackSample[] = [];
  let accumS = 0;
  for (let i = 0; i < count; i++) {
    const curr = normPts[i];
    const next = normPts[(i + 1) % count];
    const ds = rawSegLen[i] * meterScale;
    const dx = next.x - curr.x;
    const dy = next.y - curr.y;
    const len = Math.max(1e-6, Math.hypot(dx, dy));

    // Smooth curvature over +-2 neighbor window
    let kSum = 0;
    for (let o = -2; o <= 2; o++) {
      kSum += rawKappa[(i + o + count) % count];
    }

    samples.push({
      s: accumS,
      ds,
      rx: curr.x,
      ry: curr.y,
      tx: dx / len,
      ty: dy / len,
      kappa: kSum / 5,
    });
    accumS += ds;
  }

  const geom: TrackGeometry = {
    spec,
    samples,
    totalLengthMeters: accumS,
  };
  geometryCache.set(circuitId, geom);
  return geom;
}

function computeTireMaxLongitudinalForceN(
  speedMs: number,
  massKg: number,
  muBase: number,
  launchGripMult: number,
  downforceClA: number
): number {
  const g = 9.81;
  const downforceN = 0.5 * 1.225 * Math.max(0, downforceClA) * speedMs * speedMs;
  const launchBoost = speedMs < 24 ? Math.max(0.82, launchGripMult) : 1.0;
  return (massKg * g + downforceN) * Math.min(2.25, muBase * 1.05 * launchBoost);
}

function computeSoftRevLimitFactor(rawRpm: number, maxRpm: number): number {
  if (rawRpm <= maxRpm) return 1;
  return Math.max(0, Math.min(1, 1 - (rawRpm - maxRpm) / (maxRpm * 0.015)));
}

function computeEquilibriumTopSpeedMs(
  params: {
    massKg: number;
    cdA: number;
    crr: number;
    downforceClA: number;
    muBase: number;
    launchGripMult: number;
    wheelRadiusM: number;
    gearRatios: number[];
    finalDrive: number;
    drivetrainEff: number;
    idleRpm: number;
    maxRpm: number;
    isEv: boolean;
    isContinuous: boolean;
    peakPowerKw: number;
  },
  dynoPoints: DynoPoint[]
): number {
  const maxPhysicalMs = 220;

  if (params.isContinuous || dynoPoints.length === 0) {
    const targetRpm = Math.min(params.maxRpm * 0.96, Math.max(params.idleRpm + 400, params.maxRpm * 0.88));
    const sample = dynoPoints.length > 0 ? sampleDynoAtRpm(dynoPoints, targetRpm, !params.isEv) : null;
    const rawPeakKw = sample && sample.powerKw > 0 ? sample.powerKw : params.peakPowerKw;
    const effPowerW = Math.max(15000, rawPeakKw * 1000 * params.drivetrainEff);
    const topGear = Math.max(0.35, params.gearRatios[params.gearRatios.length - 1] || 1.0);
    const vGearTopMs = ((params.maxRpm / (topGear * params.finalDrive)) * 2 * Math.PI * params.wheelRadiusM) / 60;
    const vHiLimit = Math.min(maxPhysicalMs, Math.max(20, vGearTopMs));

    let lo = 1;
    let hi = vHiLimit;
    for (let iter = 0; iter < 24; iter++) {
      const mid = 0.5 * (lo + hi);
      const wheelForceN = Math.min(
        computeTireMaxLongitudinalForceN(mid, params.massKg, params.muBase, params.launchGripMult, params.downforceClA),
        effPowerW / Math.max(4.0, mid)
      );
      const dragN = computeVehicleDragForceN({
        massKg: params.massKg,
        cdA: params.cdA,
        crr: params.crr,
        speedMs: mid,
        downforceClA: params.downforceClA,
      });
      if (wheelForceN >= dragN) lo = mid;
      else hi = mid;
    }
    return Math.max(20, lo);
  }

  let bestTopSpeedMs = 20;
  for (let gi = 0; gi < params.gearRatios.length; gi++) {
    const gr = Math.max(0.25, params.gearRatios[gi]);
    const vGearRedline = ((params.maxRpm / (gr * params.finalDrive)) * 2 * Math.PI * params.wheelRadiusM) / 60;
    const vMaxSearch = Math.min(maxPhysicalMs, vGearRedline * 1.01);
    if (vMaxSearch <= bestTopSpeedMs) continue;

    const netForceAtSpeed = (v: number): number => {
      const rpm = computeRpmForSpeed(v, gr, params.finalDrive, params.wheelRadiusM);
      const revFactor = computeSoftRevLimitFactor(rpm, params.maxRpm);
      if (revFactor <= 0) return -1e6;
      const sample = sampleDynoAtRpm(dynoPoints, Math.max(params.idleRpm, Math.min(params.maxRpm, rpm)), !params.isEv);
      const rawForceN = (sample.torqueNm * gr * params.finalDrive * params.drivetrainEff * revFactor) / params.wheelRadiusM;
      const maxTireN = computeTireMaxLongitudinalForceN(
        v,
        params.massKg,
        params.muBase,
        params.launchGripMult,
        params.downforceClA
      );
      const dragN = computeVehicleDragForceN({
        massKg: params.massKg,
        cdA: params.cdA,
        crr: params.crr,
        speedMs: v,
        downforceClA: params.downforceClA,
      });
      return Math.min(maxTireN, rawForceN) - dragN;
    };

    const steps = 48;
    const stepDv = (vMaxSearch - 1) / steps;
    let gearTop = 0;
    let bracketLo = 1;
    let bracketHi = vMaxSearch;
    let foundCrossover = false;

    for (let s = 1; s <= steps; s++) {
      const v0 = 1 + (s - 1) * stepDv;
      const v1 = 1 + s * stepDv;
      const n0 = netForceAtSpeed(v0);
      const n1 = netForceAtSpeed(v1);
      if (n0 >= 0) gearTop = v0;
      if (n0 >= 0 && n1 < 0) {
        bracketLo = v0;
        bracketHi = v1;
        foundCrossover = true;
      }
    }

    if (foundCrossover) {
      for (let b = 0; b < 16; b++) {
        const mid = 0.5 * (bracketLo + bracketHi);
        if (netForceAtSpeed(mid) >= 0) bracketLo = mid;
        else bracketHi = mid;
      }
      gearTop = Math.max(gearTop, bracketLo);
    } else if (netForceAtSpeed(vMaxSearch) >= 0) {
      gearTop = vMaxSearch;
    }

    if (gearTop > bestTopSpeedMs) {
      bestTopSpeedMs = gearTop;
    }
  }

  return Math.max(20, Math.min(maxPhysicalMs, bestTopSpeedMs));
}

function resolveVehicleParams(input: TrackVehicleInput) {
  const hasExplicitArchetypeOnly = Boolean(input.archetypeId && !input.chassisConfig);
  const chassis = input.chassisConfig ?? appState.getChassisConfig();
  const chassisM = computeChassisMetrics(chassis);
  const chassisDyn = computeChassisTrackDynamics(chassis);

  const archId: VehicleArchetypeId = input.archetypeId || chassisDyn.archetypeHint;
  const archBase = VEHICLE_ARCHETYPES[archId] || VEHICLE_ARCHETYPES.track;
  const baseDyn = ARCHETYPE_TRACK_DYNAMICS[archId] || ARCHETYPE_TRACK_DYNAMICS.track;

  // When a vehicle chassis is configured (or no special non-chassis archetype overrides it),
  // drive aero, rolling resistance, downforce, tires, wheel radius, and tank size from that chassis type.
  const arch = hasExplicitArchetypeOnly
    ? archBase
    : {
        ...archBase,
        cdA: chassisDyn.cdA,
        crr: chassisDyn.crr,
        tankLiters: chassisDyn.tankLiters,
      };
  const dyn = hasExplicitArchetypeOnly
    ? {
        muBase: Math.round(baseDyn.muBase * chassisM.lateralGripMult * 1000) / 1000,
        brakeG: Math.round(baseDyn.brakeG * (chassisM.brakeDecelG / 1.04) * 1000) / 1000,
        downforceClA: baseDyn.downforceClA,
      }
    : {
        muBase: Math.round(chassisDyn.muBase * chassisM.lateralGripMult * 1000) / 1000,
        brakeG: Math.round(chassisDyn.brakeBaseG * (chassisM.brakeDecelG / 1.04) * 1000) / 1000,
        downforceClA: chassisDyn.downforceClA,
      };
  const isEv = input.mode === 'electric';

  let weightT = Number(input.vehicleWeightTonnes);
  if (!Number.isFinite(weightT) || weightT <= 0) {
    const powertrainKg =
      isEv && input.evConfig
        ? computeEvPhysicalDimensionsAndWeight(input.evConfig).powertrainWeightKg
        : input.iceConfig
          ? computeIcePhysicalDimensionsAndWeight(input.iceConfig).powertrainWeightKg
          : 210;
    const baseChassisKg = hasExplicitArchetypeOnly ? 1180 + chassisM.totalWeightDeltaKg : chassisM.chassisTotalMassKg;
    weightT = (baseChassisKg + powertrainKg) / 1000;
  } else if (!hasExplicitArchetypeOnly) {
    weightT = Math.max(0.75, weightT + chassisM.totalWeightDeltaKg / 1000);
  }
  weightT = Math.max(0.65, Math.min(30, weightT));
  const massKg = weightT * 1000;
  const wheelRadiusM =
    weightT >= 8 ? 0.5 : weightT >= 3.5 ? 0.41 : hasExplicitArchetypeOnly ? 0.33 : chassisDyn.wheelRadiusM;

  const maxGears = isEv
    ? getEvMaxGears(
        input.evConfig?.gearbox_type || 'Redutor 1V Direto',
        input.evConfig?.gearbox_speeds || '1'
      )
    : getIceMaxGears(
        input.iceConfig?.gearbox_type || 'Manual',
        input.iceConfig?.gearbox_speeds || 6
      );

  const gearRatios = resolveGearRatios(maxGears, input.customGearRatios, isEv);
  const finalDrive = isEv
    ? Math.max(4.5, Math.min(16.0, Number(input.evConfig?.final_drive) || 9.73))
    : Math.max(2.0, Math.min(5.0, Number(input.iceConfig?.final_drive) || 3.73));

  const behavior = isEv
    ? getEvGearboxBehavior(
        input.evConfig?.gearbox_type || 'Redutor 1V Direto',
        input.evConfig?.diff_type || 'Diferencial Aberto',
        finalDrive
      )
    : getIceGearboxBehavior(
        input.iceConfig?.gearbox_type || 'Manual',
        input.iceConfig?.clutch_type || 'Monodisco Orgânica',
        finalDrive,
        input.iceConfig?.clutch_count
      );

  const chassisLossAdjust = chassisM.drivetrainEfficiency / 0.89;
  const drivetrainEff = isEv
    ? Math.max(0.84, Math.min(0.97, ((input.evEffPct || 94) / 100) * Math.min(1.01, chassisLossAdjust)))
    : (behavior.isContinuous ? 0.87 : 0.9) * Math.max(0.91, Math.min(1.04, chassisLossAdjust));

  const idleRpm = Math.max(0, input.idleRpm || (isEv ? 0 : 850));
  const maxRpm = Math.max(1500, input.maxRpm || (isEv ? 16000 : 6500));

  const vMaxStraightMs = computeEquilibriumTopSpeedMs(
    {
      massKg,
      cdA: arch.cdA,
      crr: arch.crr,
      downforceClA: dyn.downforceClA,
      muBase: dyn.muBase,
      launchGripMult: chassisM.launchGripMult,
      wheelRadiusM,
      gearRatios,
      finalDrive,
      drivetrainEff,
      idleRpm,
      maxRpm,
      isEv,
      isContinuous: behavior.isContinuous,
      peakPowerKw: input.peakPowerKw,
    },
    input.dynoPoints
  );

  return {
    arch,
    dyn,
    chassis,
    chassisM,
    hasExplicitArchetypeOnly,
    weightT,
    massKg,
    wheelRadiusM,
    isEv,
    maxGears,
    gearRatios,
    finalDrive,
    behavior,
    drivetrainEff,
    idleRpm,
    maxRpm,
    vMaxStraightMs,
  };
}

function computeRpmForSpeed(
  speedMs: number,
  gearRatio: number,
  finalDrive: number,
  wheelRadiusM: number
): number {
  const wheelRpm = (Math.max(0, speedMs) / Math.max(0.1, wheelRadiusM)) * (60 / (2 * Math.PI));
  return wheelRpm * gearRatio * finalDrive;
}

function evaluateBestGearForSpeed(
  speedMs: number,
  vp: ReturnType<typeof resolveVehicleParams>,
  input: TrackVehicleInput
): { gear: number; rpm: number; wheelForceN: number; enginePowerKw: number } {
  const maxTireForce = computeTireMaxLongitudinalForceN(
    speedMs,
    vp.massKg,
    vp.dyn.muBase,
    vp.chassisM.launchGripMult,
    vp.dyn.downforceClA
  );

  if (vp.behavior.isContinuous) {
    const targetRpm = Math.min(vp.maxRpm * 0.96, Math.max(vp.idleRpm + 400, vp.maxRpm * 0.88));
    const sample = sampleDynoAtRpm(input.dynoPoints, targetRpm, !vp.isEv);
    const powerW = Math.max(0, sample.powerKw * 1000 * vp.drivetrainEff);
    const wheelForceN = Math.min(maxTireForce, powerW / Math.max(4.5, speedMs));
    return { gear: 1, rpm: targetRpm, wheelForceN, enginePowerKw: sample.powerKw };
  }

  let bestGear = 1;
  let bestForce = -1;
  let bestRpm = vp.idleRpm;
  let bestPow = 0;

  for (let gi = 0; gi < vp.gearRatios.length; gi++) {
    const gr = vp.gearRatios[gi];
    const rawRpm = computeRpmForSpeed(speedMs, gr, vp.finalDrive, vp.wheelRadiusM);
    const overRevPenalty = computeSoftRevLimitFactor(rawRpm, vp.maxRpm);
    if (overRevPenalty <= 0 && gi < vp.gearRatios.length - 1) continue;
    const clampedRpm = Math.max(vp.idleRpm, Math.min(vp.maxRpm, rawRpm));
    const sample = sampleDynoAtRpm(input.dynoPoints, clampedRpm, !vp.isEv);
    const rawWheelTorque = sample.torqueNm * gr * vp.finalDrive * vp.drivetrainEff * overRevPenalty;
    const force = Math.min(maxTireForce, rawWheelTorque / vp.wheelRadiusM);
    if (force > bestForce) {
      bestForce = force;
      bestGear = gi + 1;
      bestRpm = clampedRpm;
      bestPow = sample.powerKw;
    }
  }

  return {
    gear: bestGear,
    rpm: bestRpm,
    wheelForceN: Math.max(0, bestForce),
    enginePowerKw: bestPow,
  };
}

function computeBrakeAccelMs2(
  speedMs: number,
  vp: ReturnType<typeof resolveVehicleParams>,
  gripMult: number
): number {
  const g = 9.81;
  const totalDrag = computeVehicleDragForceN({
    massKg: vp.massKg,
    cdA: vp.arch.cdA,
    crr: vp.arch.crr,
    speedMs,
    downforceClA: vp.dyn.downforceClA,
  });
  const downforce = 0.5 * 1.225 * vp.dyn.downforceClA * speedMs * speedMs;
  const tireBrake = (vp.massKg * g + downforce) * vp.dyn.brakeG * gripMult;
  return Math.max(3.5, (tireBrake + totalDrag) / vp.massKg);
}

function computeFuelOrEnergyRatePerSec(
  powerKw: number,
  throttle: number,
  vp: ReturnType<typeof resolveVehicleParams>,
  input: TrackVehicleInput
): number {
  const activeKw = Math.max(4, powerKw * Math.max(0.08, throttle));
  if (vp.isEv) {
    // kWh per second
    const eff = Math.max(0.76, vp.drivetrainEff);
    return activeKw / (3600 * eff);
  }
  const fuel = input.iceConfig?.combustivel || 'Gasolina 95';
  const isDiesel = fuel === 'Diesel' || fuel === 'Biodiesel';
  const isE85 = fuel === 'E85' || fuel === 'Etanol';
  const isHybrid = input.mode === 'hybrid';
  // BSFC approximation (L/kWh) under track WOT/mixed load
  let lPerKwh = isDiesel ? 0.255 : isE85 ? 0.44 : 0.325;
  if (isHybrid) lPerKwh *= 0.84;
  return (activeKw * lPerKwh) / 3600;
}

export function estimateTrackLap(
  geom: TrackGeometry,
  input: TrackVehicleInput
): TrackProfileEstimate {
  const vp = resolveVehicleParams(input);
  const samples = geom.samples;
  const n = samples.length;
  const g = 9.81;
  const gripMult = geom.spec.gripMultiplier;

  // 1. Cornering speed limits (3 iterations for aero downforce convergence)
  const vMaxCornerMs = new Array<number>(n).fill(vp.vMaxStraightMs);
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < n; i++) {
      const k = Math.abs(samples[i].kappa);
      if (k < 1e-4) {
        vMaxCornerMs[i] = vp.vMaxStraightMs;
        continue;
      }
      const vPrev = vMaxCornerMs[i];
      const downforce = 0.5 * 1.225 * vp.dyn.downforceClA * vPrev * vPrev;
      const latForce = (vp.massKg * g + downforce) * vp.dyn.muBase * gripMult;
      const latAccel = latForce / vp.massKg;
      const vCorner = Math.sqrt(latAccel / k);
      vMaxCornerMs[i] = Math.max(9.0, Math.min(vp.vMaxStraightMs, vCorner));
    }
  }

  // 2. Backward braking pass from lap end to start
  const vAllowedMs = vMaxCornerMs.slice();
  for (let i = n - 2; i >= 0; i--) {
    const vNext = vAllowedMs[i + 1];
    const aBrake = computeBrakeAccelMs2(vNext, vp, gripMult);
    const vBack = Math.sqrt(Math.max(0, vNext * vNext + 2 * aBrake * samples[i].ds));
    if (vBack < vAllowedMs[i]) vAllowedMs[i] = vBack;
  }

  // 3. Forward acceleration pass (standing start from 0 m/s on every track)
  const vProfileMs = vAllowedMs.slice();
  vProfileMs[0] = 0.0;
  for (let i = 0; i < n - 1; i++) {
    const vCurr = vProfileMs[i];
    const best = evaluateBestGearForSpeed(vCurr, vp, input);
    const dragN = computeVehicleDragForceN({
      massKg: vp.massKg,
      cdA: vp.arch.cdA,
      crr: vp.arch.crr,
      speedMs: vCurr,
      downforceClA: vp.dyn.downforceClA,
    });
    const activeGr = vp.gearRatios[Math.max(0, Math.min(vp.gearRatios.length - 1, best.gear - 1))] || 1;
    const effMassKg = computeEffectiveInertialMassKg(
      vp.massKg,
      activeGr * vp.finalDrive,
      vp.chassisM.unsprungWeightDeltaKg
    );
    const aAccel = (best.wheelForceN - dragN) / effMassKg;
    const vFwd = Math.sqrt(Math.max(1.0, vCurr * vCurr + 2 * aAccel * samples[i].ds));
    vProfileMs[i + 1] = Math.min(vAllowedMs[i + 1], vFwd);
  }

  // 4. Integrate estimated lap time, sectors, and fuel/energy
  let estLapTimeSec = 0;
  let s1Time = 0;
  let s2Time = 0;
  let estTopSpeedMs = 0;
  let energyOrFuel = 0;
  const s1Dist = geom.totalLengthMeters * geom.spec.sectorSplits[0];
  const s2Dist = geom.totalLengthMeters * geom.spec.sectorSplits[1];

  for (let i = 0; i < n; i++) {
    const nextIdx = Math.min(n - 1, i + 1);
    const vAvg = Math.max(2.0, 0.5 * (vProfileMs[i] + vProfileMs[nextIdx]));
    const dt = samples[i].ds / vAvg;
    estLapTimeSec += dt;
    if (samples[i].s < s1Dist) s1Time = estLapTimeSec;
    if (samples[i].s < s2Dist) s2Time = estLapTimeSec;
    if (vProfileMs[i] > estTopSpeedMs) estTopSpeedMs = vProfileMs[i];

    const isBraking = vProfileMs[nextIdx] < vProfileMs[i] - 0.15;
    const best = evaluateBestGearForSpeed(vAvg, vp, input);
    const thr = isBraking ? 0.0 : 0.96;
    energyOrFuel += computeFuelOrEnergyRatePerSec(best.enginePowerKw, thr, vp, input) * dt;
  }

  const s1 = Math.max(1, s1Time);
  const s2 = Math.max(1, s2Time - s1);
  const s3 = Math.max(1, estLapTimeSec - s1 - s2);

  const capacity = vp.isEv
    ? Math.max(20, Number(input.evConfig?.battery_kwh) || 85) * 0.92
    : vp.arch.tankLiters;
  const estStintLaps = Math.max(1, Math.round((capacity / Math.max(0.05, energyOrFuel)) * 10) / 10);

  return {
    estLapTimeSec,
    estSectorTimesSec: [s1, s2, s3],
    estTopSpeedKmh: Math.round(estTopSpeedMs * 3.6),
    estAvgSpeedKmh: Math.round((geom.totalLengthMeters / Math.max(1, estLapTimeSec)) * 3.6),
    estFuelOrEnergyLap: Number(energyOrFuel.toFixed(2)),
    isElectric: vp.isEv,
    estStintLaps,
    vAllowedMs,
    vProfileMs,
    vMaxCornerMs,
    powerToWeightKwPerT: Math.round((input.peakPowerKw / vp.weightT) * 10) / 10,
    resolvedChassisType: vp.hasExplicitArchetypeOnly ? undefined : vp.chassis.chassis_type,
    resolvedCdA: vp.arch.cdA,
    resolvedDownforceClA: vp.dyn.downforceClA,
    resolvedMassKg: Math.round(vp.massKg),
  };
}

export function createTrackRunState(
  geom: TrackGeometry,
  _profile: TrackProfileEstimate,
  input: TrackVehicleInput,
  simSpeed = 1,
  totalLaps = 1
): TrackRunState {
  const vp = resolveVehicleParams(input);
  const s0 = geom.samples[0];
  const cleanLaps = geom.spec.isDragStrip ? 1 : Math.max(1, Math.round(Number(totalLaps) || 1));

  return {
    running: false,
    lapFinished: false,
    simSpeed,
    totalLaps: cleanLaps,
    currentLap: 1,
    lapTimesSec: [],
    bestLapTimeSec: null,
    lastLapTimeSec: null,
    distanceM: 0,
    progress: 0,
    elapsedSec: 0,
    speedMs: 0,
    speedKmh: 0,
    rpm: vp.isEv ? 0 : vp.idleRpm,
    gear: 1,
    maxGears: vp.maxGears,
    isContinuousGearbox: vp.behavior.isContinuous,
    throttle: 0,
    brake: 0,
    latG: 0,
    longG: 0,
    powerKwNow: 0,
    rx: s0.rx,
    ry: s0.ry,
    tx: s0.tx,
    ty: s0.ty,
    currentSector: 1,
    sectorTimesSec: [null, null, null],
    peakSpeedKmh: 0,
    avgSpeedKmh: 0,
    peakLatG: 0,
    peakAccelG: 0,
    peakBrakeG: 0,
    peakPowerKwUsed: 0,
    avgPowerKwUsed: 0,
    shiftCount: 0,
    fuelOrEnergyUsed: 0,
    shiftCutTimerSec: 0,
    redlineSec: 0,
    trail: [{ rx: s0.rx, ry: s0.ry, mode: 'accel' }],
    _energyAccumJ: 0,
    _powerIntegralKwSec: 0,
    _lastTrailDistM: 0,
    _lapStartElapsedSec: 0,
    _lapStartDistM: 0,
  };
}

function sampleTrackAtDistance(geom: TrackGeometry, distanceM: number): {
  idx: number;
  frac: number;
  rx: number;
  ry: number;
  tx: number;
  ty: number;
  kappa: number;
} {
  const samples = geom.samples;
  const n = samples.length;
  const d = geom.spec.isDragStrip
    ? Math.max(0, Math.min(geom.totalLengthMeters, distanceM))
    : ((distanceM % geom.totalLengthMeters) + geom.totalLengthMeters) % geom.totalLengthMeters;

  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= d) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = geom.spec.isDragStrip ? samples[Math.min(n - 1, lo + 1)] : samples[(lo + 1) % n];
  const t = Math.max(0, Math.min(1, (d - a.s) / Math.max(1e-4, a.ds)));
  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const tLen = Math.max(1e-5, Math.hypot(tx, ty));
  return {
    idx: lo,
    frac: t,
    rx: a.rx + (b.rx - a.rx) * t,
    ry: a.ry + (b.ry - a.ry) * t,
    tx: tx / tLen,
    ty: ty / tLen,
    kappa: a.kappa + (b.kappa - a.kappa) * t,
  };
}

export function stepTrackSimulation(
  run: TrackRunState,
  geom: TrackGeometry,
  profile: TrackProfileEstimate,
  input: TrackVehicleInput,
  dtRealSec: number
): void {
  if (!run.running || run.lapFinished) return;

  const vp = resolveVehicleParams(input);
  const n = geom.samples.length;
  const gripMult = geom.spec.gripMultiplier;
  const totalDt = Math.min(0.25, Math.max(0.001, dtRealSec) * run.simSpeed);
  const steps = Math.max(1, Math.ceil(totalDt / 0.02));
  const subDt = totalDt / steps;
  const g = 9.81;

  for (let step = 0; step < steps; step++) {
    if (run.lapFinished) break;

    const lapSampleDist = geom.spec.isDragStrip ? run.distanceM - run._lapStartDistM : run.distanceM;
    const pos = sampleTrackAtDistance(geom, lapSampleDist);
    const look1 = Math.min(n - 1, pos.idx + 1);
    const look2 = Math.min(n - 1, pos.idx + 2);
    const vTarget = Math.min(
      profile.vAllowedMs[pos.idx],
      profile.vAllowedMs[look1],
      profile.vAllowedMs[look2]
    );
    const vCornerCap = profile.vMaxCornerMs[pos.idx];

    // Decide throttle / brake (hold 100% WOT on clear straights up to aero/gearing top speed)
    let throttle = 1.0;
    let brake = 0.0;
    if (!geom.spec.isDragStrip) {
      if (run.speedMs > vTarget * 1.008) {
        throttle = 0;
        brake = Math.max(0.18, Math.min(1.0, (run.speedMs - vTarget) / 3.2));
      } else if (run.speedMs > vCornerCap * 0.975 && Math.abs(pos.kappa) >= 1e-4) {
        throttle = Math.max(0.22, Math.min(0.65, (vCornerCap - run.speedMs) / 2.2 + 0.45));
      } else if (vTarget < vp.vMaxStraightMs * 0.992) {
        throttle = Math.max(0.45, Math.min(1.0, (vTarget - run.speedMs) / 2.8));
      } else {
        throttle = 1.0;
      }
    }

    // Shift cut timer
    if (run.shiftCutTimerSec > 0) {
      run.shiftCutTimerSec = Math.max(0, run.shiftCutTimerSec - subDt);
    }

    // Gear selection with hysteresis so gears don't chatter
    const best = evaluateBestGearForSpeed(run.speedMs, vp, input);
    if (!vp.behavior.isContinuous && best.gear !== run.gear) {
      const curGr = vp.gearRatios[Math.max(0, Math.min(vp.gearRatios.length - 1, run.gear - 1))];
      const curRpm = computeRpmForSpeed(run.speedMs, curGr, vp.finalDrive, vp.wheelRadiusM);
      const shouldUpshift = best.gear > run.gear && curRpm >= vp.maxRpm * 0.94;
      const shouldDownshift =
        best.gear < run.gear &&
        (curRpm <= Math.max(vp.idleRpm + 300, vp.maxRpm * 0.56) || brake > 0.35);
      if (shouldUpshift || shouldDownshift || curRpm > vp.maxRpm * 1.02) {
        run.gear = best.gear;
        run.shiftCount++;
        run.shiftCutTimerSec = (vp.behavior.shiftCutMs || 60) / 1000;
      }
    } else if (vp.behavior.isContinuous) {
      run.gear = 1;
    }

    const activeGr = vp.gearRatios[Math.max(0, Math.min(vp.gearRatios.length - 1, run.gear - 1))];
    const wheelRpm = computeRpmForSpeed(run.speedMs, activeGr, vp.finalDrive, vp.wheelRadiusM);
    const launchSlipRpm =
      !vp.isEv && !vp.behavior.isContinuous && run.speedMs < 5.5 && throttle > 0.2
        ? Math.min(vp.maxRpm * 0.42, vp.idleRpm + 1300) * Math.max(0, 1 - run.speedMs / 5.5)
        : 0;
    const activeRpm = vp.behavior.isContinuous
      ? best.rpm
      : Math.max(vp.idleRpm, launchSlipRpm, Math.min(vp.maxRpm * 1.01, wheelRpm));
    const dynoNow = sampleDynoAtRpm(input.dynoPoints, Math.min(vp.maxRpm, activeRpm), !vp.isEv);

    const shiftFactor = run.shiftCutTimerSec > 0 ? 0.12 : 1.0;
    const revCutFactor = vp.behavior.isContinuous ? 1.0 : computeSoftRevLimitFactor(wheelRpm, vp.maxRpm);
    const maxTireForce = computeTireMaxLongitudinalForceN(
      run.speedMs,
      vp.massKg,
      vp.dyn.muBase,
      vp.chassisM.launchGripMult,
      vp.dyn.downforceClA
    );
    const wheelForceN =
      throttle > 0
        ? Math.min(
            maxTireForce,
            ((dynoNow.torqueNm * activeGr * vp.finalDrive * vp.drivetrainEff) / vp.wheelRadiusM) *
              throttle *
              shiftFactor *
              revCutFactor
          )
        : 0;

    const dragN = computeVehicleDragForceN({
      massKg: vp.massKg,
      cdA: vp.arch.cdA,
      crr: vp.arch.crr,
      speedMs: run.speedMs,
      downforceClA: vp.dyn.downforceClA,
    });
    const effMassKg = computeEffectiveInertialMassKg(
      vp.massKg,
      activeGr * vp.finalDrive,
      vp.chassisM.unsprungWeightDeltaKg
    );
    const brakeAccel = brake > 0 ? computeBrakeAccelMs2(run.speedMs, vp, gripMult) * brake : 0;
    const netAccel = (wheelForceN - dragN) / effMassKg - brakeAccel;

    const prevSpeed = run.speedMs;
    run.speedMs = Math.max(0, Math.min(vp.vMaxStraightMs * 1.005, run.speedMs + netAccel * subDt));
    const dv = run.speedMs - prevSpeed;

    run.distanceM += run.speedMs * subDt;
    run.elapsedSec += subDt;
    run.rpm = activeRpm;
    run.throttle = throttle;
    run.brake = brake;
    run.powerKwNow = Math.max(0, dynoNow.powerKw * throttle * shiftFactor);
    run._powerIntegralKwSec += run.powerKwNow * subDt;

    if (activeRpm >= vp.maxRpm * 0.94) {
      run.redlineSec += subDt;
    }

    run.fuelOrEnergyUsed += computeFuelOrEnergyRatePerSec(dynoNow.powerKw, throttle, vp, input) * subDt;

    const latG = (run.speedMs * run.speedMs * Math.abs(pos.kappa)) / g;
    const longG = dv / (subDt * g);
    run.latG = latG;
    run.longG = longG;
    if (latG > run.peakLatG) run.peakLatG = latG;
    if (longG > run.peakAccelG) run.peakAccelG = longG;
    if (-longG > run.peakBrakeG) run.peakBrakeG = -longG;
    if (run.powerKwNow > run.peakPowerKwUsed) run.peakPowerKwUsed = run.powerKwNow;

    const kmh = run.speedMs * 3.6;
    if (kmh > run.peakSpeedKmh) run.peakSpeedKmh = Math.round(kmh);

    const s1Dist = geom.totalLengthMeters * geom.spec.sectorSplits[0];
    const s2Dist = geom.totalLengthMeters * geom.spec.sectorSplits[1];
    const lapDistM = run.distanceM - run._lapStartDistM;
    const lapElapsedSec = run.elapsedSec - run._lapStartElapsedSec;
    if (run.sectorTimesSec[0] === null && lapDistM >= s1Dist) {
      run.sectorTimesSec[0] = lapElapsedSec;
      run.currentSector = 2;
    }
    if (run.sectorTimesSec[1] === null && lapDistM >= s2Dist) {
      run.sectorTimesSec[1] = lapElapsedSec - (run.sectorTimesSec[0] || 0);
      run.currentSector = 3;
    }

    if (run.distanceM - run._lastTrailDistM >= Math.max(18, geom.totalLengthMeters / 240)) {
      const trailSampleDist = geom.spec.isDragStrip
        ? run.distanceM - run._lapStartDistM
        : run.distanceM;
      const nextPos = sampleTrackAtDistance(geom, trailSampleDist);
      run.trail.push({
        rx: nextPos.rx,
        ry: nextPos.ry,
        mode: brake > 0.15 ? 'brake' : throttle >= 0.72 ? 'accel' : 'coast',
      });
      if (run.trail.length > 320) run.trail.shift();
      run._lastTrailDistM = run.distanceM;
    }

    if (lapDistM >= geom.totalLengthMeters) {
      const s1 = run.sectorTimesSec[0] || lapElapsedSec * geom.spec.sectorSplits[0];
      const s2 =
        run.sectorTimesSec[1] ||
        lapElapsedSec * (geom.spec.sectorSplits[1] - geom.spec.sectorSplits[0]);
      run.sectorTimesSec[2] = Math.max(0.5, lapElapsedSec - s1 - s2);
      run.lapTimesSec.push(lapElapsedSec);
      run.lastLapTimeSec = lapElapsedSec;
      run.bestLapTimeSec =
        run.bestLapTimeSec === null ? lapElapsedSec : Math.min(run.bestLapTimeSec, lapElapsedSec);

      if (!geom.spec.isDragStrip && run.currentLap < run.totalLaps) {
        run.currentLap += 1;
        run._lapStartDistM += geom.totalLengthMeters;
        run._lapStartElapsedSec = run.elapsedSec;
        run.currentSector = 1;
        run.sectorTimesSec = [null, null, null];
      } else {
        run.distanceM = run._lapStartDistM + geom.totalLengthMeters;
        run.lapFinished = true;
        run.running = false;
      }
    }
  }

  const finalSampleDist = run.lapFinished
    ? geom.totalLengthMeters
    : geom.spec.isDragStrip
      ? run.distanceM - run._lapStartDistM
      : run.distanceM;
  const finalPos = sampleTrackAtDistance(geom, finalSampleDist);
  run.rx = finalPos.rx;
  run.ry = finalPos.ry;
  run.tx = finalPos.tx;
  run.ty = finalPos.ty;
  const curLapProgress = (run.distanceM - run._lapStartDistM) / Math.max(1, geom.totalLengthMeters);
  run.progress = run.lapFinished
    ? 1
    : Math.max(0, Math.min(1, curLapProgress));
  run.speedKmh = Math.round(run.speedMs * 3.6);
  run.avgSpeedKmh =
    run.elapsedSec > 0.05
      ? Math.round((run.distanceM / run.elapsedSec) * 3.6)
      : run.speedKmh;
  run.avgPowerKwUsed =
    run.elapsedSec > 0.05 ? Math.round(run._powerIntegralKwSec / run.elapsedSec) : 0;
}

export function formatLapTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '--:--.--';
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  const secInt = Math.floor(secs);
  const hundredths = Math.floor((secs - secInt) * 100);
  return `${mins}:${String(secInt).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
