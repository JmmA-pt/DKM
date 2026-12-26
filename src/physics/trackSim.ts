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
  DEFAULT_CHASSIS_CONFIG,
} from './chassisPhysics';
import { fitChassisToEngine } from './tubularChassis';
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
import { TRACK_OUTLINES } from './trackOutlines';
import { sampleDynoAtRpm } from './units';

/** Races of the 2026 Formula 1 season, in calendar order. */
export const F1_2026_CIRCUITS = [
  'albert_park',
  'shanghai',
  'suzuka',
  'miami',
  'montreal',
  'monaco',
  'barcelona',
  'red_bull_ring',
  'silverstone',
  'spa',
  'hungaroring',
  'zandvoort',
  'monza',
  'madring',
  'baku',
  'sepang',
  'marina_bay',
  'cota',
  'mexico_city',
  'interlagos',
  'las_vegas',
  'lusail',
  'yas_marina',
] as const;

export type TrackCircuitId =
  | (typeof F1_2026_CIRCUITS)[number]
  | 'nordschleife'
  | 'le_mans'
  | 'laguna_seca'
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
  /** Only for a layout without a real outline in TRACK_OUTLINES. */
  controlPoints?: ReadonlyArray<readonly [number, number]>;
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
  /** Extent of rx and ry. Both use the same scale, so the layout keeps its real shape. */
  width: number;
  height: number;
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
  /** Only with archetypeId and no chassisConfig. */
  carSpec?: TrackCarSpec;
  /** Inertia of the engine's turning parts (kg·m²), from its dyno. */
  rotInertia?: number;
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

/** A car unlike any archetype, such as a Formula 1 car. Replaces the archetype's figures. */
export interface TrackCarSpec extends ArchetypeTrackDynamics {
  cdA: number;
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
      { frac: 0.11, name: 'Rettifilo' },
      { frac: 0.18, name: 'Curva Grande' },
      { frac: 0.321, name: 'Roggia' },
      { frac: 0.418, name: 'Lesmo' },
      { frac: 0.645, name: 'Ascari' },
      { frac: 0.85, name: 'Parabolica' },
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
      { frac: 0.034, name: 'La Source' },
      { frac: 0.14, name: 'Eau Rouge' },
      { frac: 0.24, name: 'Kemmel' },
      { frac: 0.335, name: 'Les Combes' },
      { frac: 0.415, name: 'Bruxelles' },
      { frac: 0.535, name: 'Pouhon' },
      { frac: 0.691, name: 'Stavelot' },
      { frac: 0.825, name: 'Blanchimont' },
      { frac: 0.947, name: 'Bus Stop' },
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
      { frac: 0.075, name: 'Hocheichen' },
      { frac: 0.126, name: 'Flugplatz' },
      { frac: 0.253, name: 'Adenauer Forst' },
      { frac: 0.434, name: 'Bergwerk' },
      { frac: 0.581, name: 'Karussell' },
      { frac: 0.737, name: 'Pflanzgarten' },
      { frac: 0.887, name: 'Döttinger Höhe' },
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
      { frac: 0.09, name: 'Turn 1' },
      { frac: 0.2, name: 'Esses' },
      { frac: 0.37, name: 'Degner' },
      { frac: 0.462, name: 'Hairpin' },
      { frac: 0.64, name: 'Spoon' },
      { frac: 0.817, name: '130R' },
      { frac: 0.894, name: 'Casio' },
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
      { frac: 0.05, name: 'Abbey' },
      { frac: 0.156, name: 'The Loop' },
      { frac: 0.314, name: 'Brooklands' },
      { frac: 0.35, name: 'Luffield' },
      { frac: 0.504, name: 'Copse' },
      { frac: 0.63, name: 'Maggotts-Becketts' },
      { frac: 0.836, name: 'Stowe' },
      { frac: 0.93, name: 'Club' },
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
      { frac: 0.17, name: 'Andretti' },
      { frac: 0.325, name: 'Turn 4' },
      { frac: 0.572, name: 'Turn 6' },
      { frac: 0.72, name: 'Corkscrew' },
      { frac: 0.798, name: 'Rainey' },
      { frac: 0.943, name: 'Turn 11' },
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
      { frac: 0.087, name: 'S do Senna' },
      { frac: 0.145, name: 'Curva do Sol' },
      { frac: 0.34, name: 'Lago' },
      { frac: 0.475, name: 'Ferradura' },
      { frac: 0.57, name: 'Pinheirinho' },
      { frac: 0.748, name: 'Junção' },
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
      { frac: 0.058, name: 'Dunlop' },
      { frac: 0.139, name: 'Tertre Rouge' },
      { frac: 0.37, name: 'Hunaudières' },
      { frac: 0.567, name: 'Mulsanne' },
      { frac: 0.745, name: 'Arnage' },
      { frac: 0.85, name: 'Porsche' },
      { frac: 0.978, name: 'Ford' },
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
      { frac: 0.1, name: 'Turn 1' },
      { frac: 0.173, name: 'Turn 3' },
      { frac: 0.359, name: 'Turn 5' },
      { frac: 0.57, name: 'Carousel' },
      { frac: 0.664, name: 'The Kink' },
      { frac: 0.794, name: 'Canada Corner' },
      { frac: 0.893, name: 'Turn 14' },
    ],
  },
  daytona_nascar: {
    id: 'daytona_nascar',
    name: 'Daytona International Speedway (NASCAR)',
    shortName: 'Daytona (NASCAR)',
    countryCode: 'US',
    lengthMeters: 4023,
    turns: 4,
    // 31° banking: the track itself holds the car in the turns
    gripMultiplier: 3.2,
    characteristicPt: 'Oval NASCAR com inclinação de 31° · Velocidade máxima em vácuo',
    characteristicEn: '31° banked NASCAR superspeedway · Flat-out drafting speeds',
    sectorSplits: [0.34, 0.67],
    corners: [
      { frac: 0.18, name: 'Turn 1' },
      { frac: 0.31, name: 'Turn 2' },
      { frac: 0.47, name: 'Backstretch' },
      { frac: 0.64, name: 'Turn 3' },
      { frac: 0.77, name: 'Turn 4' },
      { frac: 0.97, name: 'Tri-Oval' },
    ],
  },
  albert_park: {
    id: 'albert_park',
    name: 'Albert Park Circuit (Melbourne)',
    shortName: 'Albert Park',
    countryCode: 'AU',
    lengthMeters: 5278,
    turns: 14,
    gripMultiplier: 1.0,
    characteristicPt: 'Parque citadino rápido · Asfalto semi-permanente à volta do lago',
    characteristicEn: 'Fast parkland track · Semi-permanent asphalt around the lake',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.064, name: 'Turn 1' },
      { frac: 0.202, name: 'Turn 3' },
      { frac: 0.353, name: 'Turn 6' },
      { frac: 0.632, name: 'Turn 9' },
      { frac: 0.776, name: 'Turn 11' },
      { frac: 0.902, name: 'Turn 14' },
    ],
  },
  shanghai: {
    id: 'shanghai',
    name: 'Shanghai International Circuit',
    shortName: 'Shanghai',
    countryCode: 'CN',
    lengthMeters: 5451,
    turns: 16,
    gripMultiplier: 1.02,
    characteristicPt: 'Caracol da curva 1 & reta traseira de 1.2 km',
    characteristicEn: 'Snail-shaped Turn 1 & 1.2 km back straight',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.068, name: 'Turn 1' },
      { frac: 0.252, name: 'Turn 6' },
      { frac: 0.429, name: 'Turn 9' },
      { frac: 0.598, name: 'Turn 13' },
      { frac: 0.843, name: 'Turn 14' },
      { frac: 0.91, name: 'Turn 16' },
    ],
  },
  miami: {
    id: 'miami',
    name: 'Miami International Autodrome',
    shortName: 'Miami',
    countryCode: 'US',
    lengthMeters: 5412,
    turns: 19,
    gripMultiplier: 0.99,
    characteristicPt: 'Circuito à volta do estádio · Três retas longas',
    characteristicEn: 'Stadium loop · Three long straights',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.045, name: 'Turn 1' },
      { frac: 0.181, name: 'Turn 4' },
      { frac: 0.284, name: 'Turn 7' },
      { frac: 0.553, name: 'Turn 11' },
      { frac: 0.615, name: 'Turn 14' },
      { frac: 0.88, name: 'Turn 17' },
    ],
  },
  montreal: {
    id: 'montreal',
    name: 'Circuit Gilles-Villeneuve (Montréal)',
    shortName: 'Montréal',
    countryCode: 'CA',
    lengthMeters: 4361,
    turns: 14,
    gripMultiplier: 0.99,
    characteristicPt: 'Retas, travagens fortes & Muro dos Campeões',
    characteristicEn: 'Straights, heavy braking & the Wall of Champions',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.112, name: 'Senna' },
      { frac: 0.22, name: 'Turn 3' },
      { frac: 0.34, name: 'Turn 6' },
      { frac: 0.511, name: 'Turn 8' },
      { frac: 0.663, name: 'Hairpin' },
      { frac: 0.945, name: 'Wall of Champions' },
    ],
  },
  monaco: {
    id: 'monaco',
    name: 'Circuit de Monaco',
    shortName: 'Monaco',
    countryCode: 'MC',
    lengthMeters: 3337,
    turns: 19,
    gripMultiplier: 0.97,
    characteristicPt: 'Ruas estreitas do Mónaco · A pista mais lenta da F1',
    characteristicEn: 'Narrow streets of Monaco · The slowest track in F1',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.076, name: 'Ste Dévote' },
      { frac: 0.284, name: 'Casino' },
      { frac: 0.39, name: 'Hairpin' },
      { frac: 0.53, name: 'Tunnel' },
      { frac: 0.727, name: 'Tabac' },
      { frac: 0.8, name: 'Piscine' },
      { frac: 0.892, name: 'Rascasse' },
    ],
  },
  barcelona: {
    id: 'barcelona',
    name: 'Circuit de Barcelona-Catalunya',
    shortName: 'Barcelona-Catalunya',
    countryCode: 'ES',
    lengthMeters: 4657,
    turns: 14,
    gripMultiplier: 1.03,
    characteristicPt: 'Pista de testes completa · Curvas longas & reta de 1 km',
    characteristicEn: 'All-round test track · Long corners & 1 km straight',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.152, name: 'Elf' },
      { frac: 0.245, name: 'Renault' },
      { frac: 0.35, name: 'Repsol' },
      { frac: 0.433, name: 'Seat' },
      { frac: 0.598, name: 'Campsa' },
      { frac: 0.724, name: 'La Caixa' },
      { frac: 0.918, name: 'New Holland' },
    ],
  },
  red_bull_ring: {
    id: 'red_bull_ring',
    name: 'Red Bull Ring (Spielberg)',
    shortName: 'Red Bull Ring',
    countryCode: 'AT',
    lengthMeters: 4326,
    turns: 10,
    gripMultiplier: 1.01,
    characteristicPt: 'Volta curta na montanha · Três subidas & travagens',
    characteristicEn: 'Short mountain lap · Uphill straights & big stops',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.076, name: 'Niki Lauda' },
      { frac: 0.294, name: 'Remus' },
      { frac: 0.48, name: 'Schlossgold' },
      { frac: 0.603, name: 'Rauch' },
      { frac: 0.84, name: 'Rindt' },
      { frac: 0.896, name: 'Red Bull Mobile' },
    ],
  },
  hungaroring: {
    id: 'hungaroring',
    name: 'Hungaroring (Budapeste)',
    shortName: 'Hungaroring',
    countryCode: 'HU',
    lengthMeters: 4381,
    turns: 14,
    gripMultiplier: 1.0,
    characteristicPt: 'Sinuosa & lenta · Quase sem retas',
    characteristicEn: 'Twisty & slow · Hardly any straights',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.081, name: 'Turn 1' },
      { frac: 0.201, name: 'Turn 2' },
      { frac: 0.352, name: 'Turn 4' },
      { frac: 0.487, name: 'Chicane' },
      { frac: 0.65, name: 'Turn 11' },
      { frac: 0.745, name: 'Turn 12' },
      { frac: 0.873, name: 'Turn 14' },
    ],
  },
  zandvoort: {
    id: 'zandvoort',
    name: 'Circuit Zandvoort',
    shortName: 'Zandvoort',
    countryCode: 'NL',
    lengthMeters: 4259,
    turns: 14,
    gripMultiplier: 1.05,
    characteristicPt: 'Dunas à beira-mar · Curvas inclinadas',
    characteristicEn: 'Seaside dunes · Banked corners',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.105, name: 'Tarzan' },
      { frac: 0.212, name: 'Hugenholtz' },
      { frac: 0.417, name: 'Scheivlak' },
      { frac: 0.492, name: 'Masters' },
      { frac: 0.75, name: 'Hans Ernst' },
      { frac: 0.9, name: 'Luyendyk' },
    ],
  },
  madring: {
    id: 'madring',
    name: 'Madring (Madrid)',
    shortName: 'Madring',
    countryCode: 'ES',
    lengthMeters: 5414,
    turns: 22,
    gripMultiplier: 0.99,
    characteristicPt: 'Estreia em 2026 · La Monumental, curva inclinada a 24%',
    characteristicEn: 'New for 2026 · La Monumental, a 24% banked corner',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.037, name: 'Turn 1' },
      { frac: 0.241, name: 'Turn 5' },
      { frac: 0.465, name: 'La Monumental' },
      { frac: 0.565, name: 'Turn 13' },
      { frac: 0.921, name: 'Turn 22' },
    ],
  },
  baku: {
    id: 'baku',
    name: 'Baku City Circuit',
    shortName: 'Baku',
    countryCode: 'AZ',
    lengthMeters: 6003,
    turns: 20,
    gripMultiplier: 0.97,
    characteristicPt: 'Castelo apertado & reta de 2.2 km junto ao mar',
    characteristicEn: 'Tight castle section & 2.2 km seafront straight',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.03, name: 'Turn 1' },
      { frac: 0.231, name: 'Turn 3' },
      { frac: 0.445, name: 'Castle' },
      { frac: 0.604, name: 'Turn 15' },
      { frac: 0.663, name: 'Turn 16' },
      { frac: 0.763, name: 'Turn 20' },
    ],
  },
  sepang: {
    id: 'sepang',
    name: 'Sepang International Circuit',
    shortName: 'Sepang',
    countryCode: 'MY',
    lengthMeters: 5543,
    turns: 15,
    gripMultiplier: 1.02,
    characteristicPt: 'Duas retas longas & curvas largas de alta velocidade',
    characteristicEn: 'Two long straights & wide high-speed corners',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.065, name: 'Turn 1' },
      { frac: 0.235, name: 'Turn 4' },
      { frac: 0.345, name: 'Turn 6' },
      { frac: 0.521, name: 'Turn 9' },
      { frac: 0.71, name: 'Turn 14' },
      { frac: 0.878, name: 'Turn 15' },
    ],
  },
  marina_bay: {
    id: 'marina_bay',
    name: 'Marina Bay Street Circuit (Singapura)',
    shortName: 'Singapore',
    countryCode: 'SG',
    lengthMeters: 4927,
    turns: 19,
    gripMultiplier: 0.97,
    characteristicPt: 'Ruas de Singapura à noite · Muitas travagens',
    characteristicEn: 'Singapore streets at night · Lots of braking',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.061, name: 'Turn 1' },
      { frac: 0.173, name: 'Turn 5' },
      { frac: 0.339, name: 'Turn 7' },
      { frac: 0.509, name: 'Turn 10' },
      { frac: 0.71, name: 'Turn 14' },
      { frac: 0.862, name: 'Turn 16' },
      { frac: 0.94, name: 'Turn 18' },
    ],
  },
  cota: {
    id: 'cota',
    name: 'Circuit of the Americas (Austin)',
    shortName: 'COTA',
    countryCode: 'US',
    lengthMeters: 5513,
    turns: 20,
    gripMultiplier: 1.02,
    characteristicPt: 'Subida para a curva 1, esses rápidos & reta de 1 km',
    characteristicEn: 'Uphill Turn 1, fast esses & 1 km straight',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.061, name: 'Turn 1' },
      { frac: 0.2, name: 'Esses' },
      { frac: 0.411, name: 'Turn 11' },
      { frac: 0.629, name: 'Turn 12' },
      { frac: 0.723, name: 'Turn 15' },
      { frac: 0.859, name: 'Turn 19' },
      { frac: 0.914, name: 'Turn 20' },
    ],
  },
  mexico_city: {
    id: 'mexico_city',
    name: 'Autódromo Hermanos Rodríguez',
    shortName: 'Mexico City',
    countryCode: 'MX',
    lengthMeters: 4304,
    turns: 17,
    gripMultiplier: 0.98,
    characteristicPt: 'Reta de 1.2 km & estádio Foro Sol',
    characteristicEn: '1.2 km straight & the Foro Sol stadium',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.21, name: 'Turn 1' },
      { frac: 0.42, name: 'Turn 4' },
      { frac: 0.58, name: 'Esses' },
      { frac: 0.779, name: 'Turn 12' },
      { frac: 0.836, name: 'Foro Sol' },
      { frac: 0.89, name: 'Peraltada' },
    ],
  },
  las_vegas: {
    id: 'las_vegas',
    name: 'Las Vegas Strip Circuit',
    shortName: 'Las Vegas',
    countryCode: 'US',
    lengthMeters: 6201,
    turns: 17,
    gripMultiplier: 0.96,
    characteristicPt: 'Reta de 1.9 km na Strip · Velocidade máxima à noite',
    characteristicEn: '1.9 km blast down the Strip · Top speed at night',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.021, name: 'Turn 1' },
      { frac: 0.229, name: 'Turn 5' },
      { frac: 0.3, name: 'Sphere' },
      { frac: 0.497, name: 'Turn 12' },
      { frac: 0.65, name: 'The Strip' },
      { frac: 0.811, name: 'Turn 14' },
    ],
  },
  lusail: {
    id: 'lusail',
    name: 'Lusail International Circuit (Catar)',
    shortName: 'Lusail',
    countryCode: 'QA',
    lengthMeters: 5419,
    turns: 16,
    gripMultiplier: 1.03,
    characteristicPt: 'Curvas rápidas encadeadas · Muita carga lateral',
    characteristicEn: 'Flowing fast corners · High lateral load',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.09, name: 'Turn 1' },
      { frac: 0.266, name: 'Turn 4' },
      { frac: 0.358, name: 'Turn 6' },
      { frac: 0.538, name: 'Turn 10' },
      { frac: 0.69, name: 'Turn 13' },
      { frac: 0.873, name: 'Turn 16' },
    ],
  },
  yas_marina: {
    id: 'yas_marina',
    name: 'Yas Marina Circuit (Abu Dhabi)',
    shortName: 'Yas Marina',
    countryCode: 'AE',
    lengthMeters: 5281,
    turns: 16,
    gripMultiplier: 1.01,
    characteristicPt: 'Duas retas longas & setor final junto à marina',
    characteristicEn: 'Two long straights & a marina-side final sector',
    sectorSplits: [0.33, 0.67],
    corners: [
      { frac: 0.052, name: 'Turn 1' },
      { frac: 0.249, name: 'Turn 5' },
      { frac: 0.484, name: 'Turn 6' },
      { frac: 0.685, name: 'Turn 9' },
      { frac: 0.803, name: 'Turn 12' },
      { frac: 0.945, name: 'Turn 16' },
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
  },
};

export const TRACK_CIRCUIT_LIST: TrackCircuitSpec[] = [
  ...F1_2026_CIRCUITS.map((id) => TRACK_CIRCUITS[id]),
  TRACK_CIRCUITS.nordschleife,
  TRACK_CIRCUITS.le_mans,
  TRACK_CIRCUITS.laguna_seca,
  TRACK_CIRCUITS.road_america,
  TRACK_CIRCUITS.daytona_nascar,
  TRACK_CIRCUITS.rally_portugal,
  TRACK_CIRCUITS.drag_strip,
];

/** Degrees clockwise from north up to the way each circuit is usually shown. */
const MAP_ROTATION: Partial<Record<TrackCircuitId, number>> = {
  albert_park: -40,
  shanghai: 124,
  suzuka: 125,
  miami: 180,
  montreal: 115,
  monaco: 32,
  barcelona: 57,
  silverstone: -77,
  spa: -90,
  hungaroring: -38,
  monza: -90,
  madring: 90,
  interlagos: -90,
  las_vegas: -90,
  lusail: -61,
  yas_marina: 90,
  le_mans: -100,
  laguna_seca: -127,
  road_america: 90,
  daytona_nascar: -129,
};

const geometryCache = new Map<TrackCircuitId, TrackGeometry>();

/** Smooth closed curve through the points: centripetal Catmull-Rom, which does not overshoot. */
function smoothClosedCurve(pts: Array<[number, number]>, stepsPerSegment: number): Array<[number, number]> {
  const n = pts.length;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const p = [pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    const k = [0];
    for (let j = 0; j < 3; j++) {
      k.push(k[j] + Math.max(1e-6, Math.sqrt(Math.hypot(p[j + 1][0] - p[j][0], p[j + 1][1] - p[j][1]))));
    }
    for (let step = 0; step < stepsPerSegment; step++) {
      const t = k[1] + ((k[2] - k[1]) * step) / stepsPerSegment;
      const mix = (a: number, b: number, from: number, to: number) =>
        (a * (to - t) + b * (t - from)) / (to - from);
      const axis = (d: 0 | 1) => {
        const a1 = mix(p[0][d], p[1][d], k[0], k[1]);
        const a2 = mix(p[1][d], p[2][d], k[1], k[2]);
        const a3 = mix(p[2][d], p[3][d], k[2], k[3]);
        return mix(mix(a1, a2, k[0], k[2]), mix(a2, a3, k[1], k[3]), k[1], k[2]);
      };
      out.push([axis(0), axis(1)]);
    }
  }
  return out;
}

export function buildTrackGeometry(circuitId: TrackCircuitId): TrackGeometry {
  const cached = geometryCache.get(circuitId);
  if (cached) return cached;

  const spec = TRACK_CIRCUITS[circuitId] || TRACK_CIRCUITS.monza;
  const length = spec.lengthMeters;
  if (spec.isDragStrip) {
    const count = 180;
    const ds = length / count;
    const samples = Array.from({ length: count }, (_, i) => ({
      s: i * ds,
      ds,
      rx: i / count,
      ry: 0,
      tx: 1,
      ty: 0,
      kappa: 0,
    }));
    const geom: TrackGeometry = { spec, samples, totalLengthMeters: length, width: 1, height: 0 };
    geometryCache.set(circuitId, geom);
    return geom;
  }

  const turn = ((MAP_ROTATION[spec.id] ?? 0) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const flat = (TRACK_OUTLINES as Record<string, readonly number[]>)[spec.id];
  const points: Array<[number, number]> = flat
    ? Array.from({ length: flat.length / 2 }, (_, i) => {
        const [x, y] = [flat[i * 2], flat[i * 2 + 1]];
        return [x * cos - y * sin, x * sin + y * cos];
      })
    : (spec.controlPoints ?? []).map(([x, y]) => [x, y]);
  const curve = smoothClosedCurve(points, 12);
  const m = curve.length;
  const cum = [0];
  for (let i = 0; i < m; i++) {
    const a = curve[i];
    const b = curve[(i + 1) % m];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }

  // Evenly spaced samples, scaled to the official length of the lap
  const count = Math.min(2000, Math.max(180, Math.round(length / 6)));
  const ds = length / count;
  const metres = length / cum[m];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0, seg = 0; i < count; i++) {
    const at = (i / count) * cum[m];
    while (cum[seg + 1] < at) seg++;
    const t = (at - cum[seg]) / Math.max(1e-9, cum[seg + 1] - cum[seg]);
    const a = curve[seg];
    const b = curve[(seg + 1) % m];
    xs.push((a[0] + (b[0] - a[0]) * t) * metres);
    ys.push((a[1] + (b[1] - a[1]) * t) * metres);
  }

  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  const span = Math.max(spanX, spanY);
  // A car cuts the corner using the width of the track, so the bend is measured over 25 m to each
  // side. ponytail: tuned against real GT lap times, a true racing line if they must match closer
  const reach = Math.max(1, Math.round(25 / ds));
  const samples: TrackSample[] = xs.map((x, i) => {
    const next = (i + 1) % count;
    const len = Math.max(1e-6, Math.hypot(xs[next] - x, ys[next] - ys[i]));
    const before = (i - reach + count) % count;
    const after = (i + reach) % count;
    const inX = x - xs[before];
    const inY = ys[i] - ys[before];
    const outX = xs[after] - x;
    const outY = ys[after] - ys[i];
    const bend = Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY);
    return {
      s: i * ds,
      ds,
      rx: (x - minX) / span,
      ry: (ys[i] - minY) / span,
      tx: (xs[next] - x) / len,
      ty: (ys[next] - ys[i]) / len,
      kappa: bend / (reach * ds),
    };
  });

  const geom: TrackGeometry = {
    spec,
    samples,
    totalLengthMeters: length,
    width: spanX / span,
    height: spanY / span,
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
    const effPowerW = Math.max(2000, rawPeakKw * 1000 * params.drivetrainEff);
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
  // A secret car laps the same whatever is on the chassis page: its archetype was tuned on the default chassis
  // A tubular chassis is built around the engine, so its wheelbase may be longer than the chosen one
  const chassis = fitChassisToEngine(
    input.chassisConfig ?? (hasExplicitArchetypeOnly ? DEFAULT_CHASSIS_CONFIG : appState.getChassisConfig()),
    input.mode === 'electric' ? null : input.iceConfig,
    input.mode === 'hybrid'
  );
  const metrics = computeChassisMetrics(chassis);
  // muBase already carries the tyre's grip (through lateralGripMult), so launch must not count it again
  const chassisM = { ...metrics, launchGripMult: metrics.launchGripMult / metrics.tireGripMult };
  const chassisDyn = computeChassisTrackDynamics(chassis);

  const archId: VehicleArchetypeId = input.archetypeId || chassisDyn.archetypeHint;
  const archBase = VEHICLE_ARCHETYPES[archId] || VEHICLE_ARCHETYPES.track;
  const baseDyn = input.carSpec ?? (ARCHETYPE_TRACK_DYNAMICS[archId] || ARCHETYPE_TRACK_DYNAMICS.track);

  // When a vehicle chassis is configured (or no special non-chassis archetype overrides it),
  // drive aero, rolling resistance, downforce, tires, wheel radius, and tank size from that chassis type.
  const arch = hasExplicitArchetypeOnly
    ? { ...archBase, cdA: input.carSpec?.cdA ?? archBase.cdA }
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
  if (!(Number(input.vehicleWeightTonnes) > 0)) {
    // An engine too small for a car pulls something lighter, such as a motorbike with its rider
    const pulledT = Math.min(weightT, Math.max(0.1, input.peakPowerKw * 0.04));
    arch.cdA *= Math.sqrt(pulledT / weightT);
    weightT = pulledT;
  }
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
  let finalDrive = isEv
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

  const topSpeedParams = {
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
  };
  if (!isEv && !behavior.isContinuous) {
    // An engine that revs very high, or a tiny one, has a primary reduction before the gearbox, as in
    // Formula 1 and motorbikes. Without it the upper gears are for speeds the car can never reach.
    const powerTopSpeedMs = computeEquilibriumTopSpeedMs(
      { ...topSpeedParams, isContinuous: true, finalDrive: 0.01 },
      input.dynoPoints
    );
    const topRatio = gearRatios[gearRatios.length - 1] * finalDrive;
    const excess = (((maxRpm / 60) * 2 * Math.PI * wheelRadiusM) / topRatio) / powerTopSpeedMs;
    // Road cars stay under 1.5. Full effect from 1.65, where top gear ends 10% above the top speed
    const share = Math.max(0, Math.min(1, (excess - 1.5) / 0.15));
    finalDrive *= 1 + share * (excess / 1.1 - 1);
  }
  const vMaxStraightMs = computeEquilibriumTopSpeedMs({ ...topSpeedParams, finalDrive }, input.dynoPoints);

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

/** Mass the engine has to speed up in a gear: the car plus its own turning parts, heaviest in 1st. */
function computeGearMassKg(vp: ReturnType<typeof resolveVehicleParams>, input: TrackVehicleInput, gearRatio: number) {
  const driveRatio = gearRatio * vp.finalDrive;
  // A continuous gearbox holds the engine at the same revs while the car speeds up
  const rotInertia = vp.behavior.isContinuous ? 0 : (input.rotInertia ?? 0);
  return (
    computeEffectiveInertialMassKg(vp.massKg, driveRatio, vp.chassisM.unsprungWeightDeltaKg) +
    rotInertia * (driveRatio / vp.wheelRadiusM) ** 2
  );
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
    const effMassKg = computeGearMassKg(vp, input, activeGr);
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

/** Standing start to 100 km/h with the same simulation as the tracks; null when the car does not get there. */
export function computeZeroTo100Sec(input: TrackVehicleInput): number | null {
  // Endless straight, so that slow cars are not cut off by the end of the strip
  const geom = { ...buildTrackGeometry('drag_strip'), totalLengthMeters: 1e6 };
  const profile = estimateTrackLap(buildTrackGeometry('drag_strip'), input);
  const run = createTrackRunState(geom, profile, input);
  run.running = true;
  while (run.speedMs < 100 / 3.6 && run.elapsedSec < 60) {
    stepTrackSimulation(run, geom, profile, input, 0.02);
  }
  return run.speedMs >= 100 / 3.6 ? run.elapsedSec : null;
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
    const effMassKg = computeGearMassKg(vp, input, activeGr);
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
