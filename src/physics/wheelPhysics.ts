import type {
  ChassisBodyType,
  ChassisConfig,
  TireCompound,
  WheelDesign,
  WheelFinish,
  WheelMaterial,
  WheelSetup,
} from '../types/powertrain';
import type { ChassisOptionSpec } from './chassisPhysics';

export const WHEEL_DESIGN_SPECS: Record<
  WheelDesign,
  ChassisOptionSpec<WheelDesign> & { massFactor: number; dragMult: number; fadeBonusPct: number }
> = {
  multi_spoke: {
    id: 'multi_spoke',
    labelPt: 'Raios Múltiplos',
    labelEn: 'Multi-Spoke',
    notePt: 'Desenho clássico, leve e com boa refrigeração dos travões',
    noteEn: 'Classic light design with good brake cooling',
    color: [0.72, 0.75, 0.80, 1.0],
    spec: [0.84, 66],
    massFactor: 1.0,
    dragMult: 1,
    fadeBonusPct: 1,
  },
  five_spoke: {
    id: 'five_spoke',
    labelPt: 'Cinco Raios',
    labelEn: 'Five-Spoke',
    notePt: 'Raios largos e abertos, ligeiramente mais leve',
    noteEn: 'Wide open spokes, slightly lighter',
    color: [0.66, 0.70, 0.76, 1.0],
    spec: [0.82, 62],
    massFactor: 0.98,
    dragMult: 1,
    fadeBonusPct: 1,
  },
  mesh: {
    id: 'mesh',
    labelPt: 'Malha Cruzada',
    labelEn: 'Cross Mesh',
    notePt: 'Malha rígida e leve que ventila bem os discos',
    noteEn: 'Stiff, light lattice that vents the rotors well',
    color: [0.78, 0.72, 0.56, 1.0],
    spec: [0.86, 70],
    massFactor: 0.96,
    dragMult: 1,
    fadeBonusPct: 2,
  },
  steel_holes: {
    id: 'steel_holes',
    labelPt: 'Aço com Furos',
    labelEn: 'Holed Steelie',
    notePt: 'Disco estampado simples e resistente',
    noteEn: 'Plain, tough pressed disc',
    color: [0.34, 0.37, 0.42, 1.0],
    spec: [0.54, 34],
    massFactor: 1.04,
    dragMult: 1,
    fadeBonusPct: 0,
  },
  aero_cover: {
    id: 'aero_cover',
    labelPt: 'Tampa Aerodinâmica',
    labelEn: 'Aero Cover',
    notePt: 'Menos arrasto, mas os travões arrefecem pior',
    noteEn: 'Less drag, but the brakes cool worse',
    color: [0.30, 0.56, 0.80, 1.0],
    spec: [0.76, 54],
    massFactor: 1.08,
    dragMult: 0.985,
    fadeBonusPct: -5,
  },
  beadlock: {
    id: 'beadlock',
    labelPt: 'Todo-o-Terreno (Beadlock)',
    labelEn: 'Off-Road Beadlock',
    notePt: 'Anel aparafusado que prende o talão a baixa pressão',
    noteEn: 'Bolted ring clamping the bead at low pressure',
    color: [0.56, 0.46, 0.34, 1.0],
    spec: [0.60, 40],
    massFactor: 1.2,
    dragMult: 1.01,
    fadeBonusPct: 0,
  },
  fuchs: {
    id: 'fuchs',
    labelPt: 'Porsche Fuchs',
    labelEn: 'Porsche Fuchs',
    notePt: 'Cinco pétalas forjadas e aba polida, do Porsche 911 de 1966',
    noteEn: 'Five forged petals and a polished lip, from the 1966 Porsche 911',
    color: [0.70, 0.72, 0.76, 1.0],
    spec: [0.88, 72],
    massFactor: 0.92,
    dragMult: 1,
    fadeBonusPct: 1,
  },
  montecarlo: {
    id: 'montecarlo',
    labelPt: 'Speedline Montecarlo (Lancia Delta)',
    labelEn: 'Speedline Montecarlo (Lancia Delta)',
    notePt: 'Raios finos atravessados por um anel, do Delta Integrale Evoluzione',
    noteEn: 'Thin spokes crossed by a ring, from the Delta Integrale Evoluzione',
    color: [0.74, 0.76, 0.80, 1.0],
    spec: [0.84, 64],
    massFactor: 1.0,
    dragMult: 1,
    fadeBonusPct: 1,
  },
  f40: {
    id: 'f40',
    labelPt: 'Speedline (Ferrari F40)',
    labelEn: 'Speedline (Ferrari F40)',
    notePt: 'Estrela de cinco pontas aparafusada à aba, com porca central',
    noteEn: 'Five-point star bolted to the lip, with a centre lock',
    color: [0.72, 0.74, 0.78, 1.0],
    spec: [0.86, 68],
    massFactor: 1.02,
    dragMult: 1,
    fadeBonusPct: 1,
  },
  teledial: {
    id: 'teledial',
    labelPt: 'Disco de Telefone (Alfa Romeo)',
    labelEn: 'Telephone Dial (Alfa Romeo)',
    notePt: 'Cinco furos redondos, dos Alfa Romeo GTA ao 8C',
    noteEn: 'Five round holes, from the Alfa Romeo GTA to the 8C',
    color: [0.76, 0.78, 0.82, 1.0],
    spec: [0.86, 66],
    massFactor: 1.05,
    dragMult: 1,
    fadeBonusPct: 0,
  },
  bbs_rs: {
    id: 'bbs_rs',
    labelPt: 'BBS RS',
    labelEn: 'BBS RS',
    notePt: 'Três peças: malha apertada, parafusos à vista e aba polida',
    noteEn: 'Three-piece: tight lattice, exposed bolts and polished lip',
    color: [0.86, 0.68, 0.24, 1.0],
    spec: [0.88, 72],
    massFactor: 0.98,
    dragMult: 1,
    fadeBonusPct: 2,
  },
  minilite: {
    id: 'minilite',
    labelPt: 'Minilite',
    labelEn: 'Minilite',
    notePt: 'Oito raios curtos, do Mini de competição',
    noteEn: 'Eight stubby spokes, from the racing Mini',
    color: [0.70, 0.72, 0.74, 1.0],
    spec: [0.80, 58],
    massFactor: 0.96,
    dragMult: 1,
    fadeBonusPct: 1,
  },
  te37: {
    id: 'te37',
    labelPt: 'Volk Racing TE37',
    labelEn: 'Volk Racing TE37',
    notePt: 'Seis raios forjados numa só peça, muito leve',
    noteEn: 'Six spokes forged in one piece, very light',
    color: [0.66, 0.46, 0.24, 1.0],
    spec: [0.82, 60],
    massFactor: 0.85,
    dragMult: 1,
    fadeBonusPct: 2,
  },
  wire: {
    id: 'wire',
    labelPt: 'Raios de Arame (Aston Martin DB5)',
    labelEn: 'Wire Wheel (Aston Martin DB5)',
    notePt: 'Arame cruzado e porca de orelhas; bonita, mas pesada',
    noteEn: 'Laced wire and an eared spinner; pretty, but heavy',
    color: [0.86, 0.88, 0.92, 1.0],
    spec: [0.95, 90],
    massFactor: 1.15,
    dragMult: 1.005,
    fadeBonusPct: 2,
  },
  oz_ultraleggera: {
    id: 'oz_ultraleggera',
    labelPt: 'OZ Ultraleggera',
    labelEn: 'OZ Ultraleggera',
    notePt: 'Seis raios duplos muito finos, sem nada a mais',
    noteEn: 'Six very thin double spokes, with nothing to spare',
    color: [0.62, 0.65, 0.70, 1.0],
    spec: [0.86, 68],
    massFactor: 0.86,
    dragMult: 1,
    fadeBonusPct: 2,
  },
  oz_superturismo: {
    id: 'oz_superturismo',
    labelPt: 'OZ Superturismo LM',
    labelEn: 'OZ Superturismo LM',
    notePt: 'Quinze raios finos, inspirada nas jantes dos Audi de Le Mans',
    noteEn: 'Fifteen thin spokes, after the wheels of the Le Mans Audis',
    color: [0.74, 0.76, 0.80, 1.0],
    spec: [0.84, 62],
    massFactor: 0.94,
    dragMult: 1,
    fadeBonusPct: 2,
  },
  oz_rally: {
    id: 'oz_rally',
    labelPt: 'OZ Rally Racing',
    labelEn: 'OZ Rally Racing',
    notePt: 'Disco central grande e raios curtos, dos ralis dos anos 90',
    noteEn: 'Large centre disc and short spokes, from 1990s rallying',
    color: [0.92, 0.93, 0.94, 1.0],
    spec: [0.64, 60],
    massFactor: 1.02,
    dragMult: 1,
    fadeBonusPct: 0,
  },
};

export const WHEEL_MATERIAL_SPECS: Record<
  WheelMaterial,
  ChassisOptionSpec<WheelMaterial> & { massFactor: number }
> = {
  steel: {
    id: 'steel',
    labelPt: 'Aço',
    labelEn: 'Steel',
    notePt: 'Barato e resistente, o mais pesado',
    noteEn: 'Cheap and tough, the heaviest',
    color: [0.36, 0.39, 0.44, 1.0],
    spec: [0.56, 36],
    massFactor: 1.28,
  },
  cast_alu: {
    id: 'cast_alu',
    labelPt: 'Alumínio Fundido',
    labelEn: 'Cast Aluminum',
    notePt: 'A jante de liga leve de série',
    noteEn: 'The everyday alloy wheel',
    color: [0.72, 0.76, 0.82, 1.0],
    spec: [0.78, 56],
    massFactor: 1.0,
  },
  forged_alu: {
    id: 'forged_alu',
    labelPt: 'Alumínio Forjado',
    labelEn: 'Forged Aluminum',
    notePt: 'Mais densa e leve que a fundida',
    noteEn: 'Denser and lighter than cast',
    color: [0.80, 0.84, 0.90, 1.0],
    spec: [0.88, 72],
    massFactor: 0.78,
  },
  magnesium: {
    id: 'magnesium',
    labelPt: 'Magnésio',
    labelEn: 'Magnesium',
    notePt: 'Liga de competição muito leve',
    noteEn: 'Very light racing alloy',
    color: [0.68, 0.63, 0.54, 1.0],
    spec: [0.86, 74],
    massFactor: 0.66,
  },
  carbon: {
    id: 'carbon',
    labelPt: 'Fibra de Carbono',
    labelEn: 'Carbon Fiber',
    notePt: 'Massa mínima não suspensa e rotativa',
    noteEn: 'Minimal unsprung and rotating mass',
    color: [0.14, 0.16, 0.19, 1.0],
    spec: [0.46, 32],
    massFactor: 0.58,
  },
};

export const WHEEL_FINISH_SPECS: Record<WheelFinish, ChassisOptionSpec<WheelFinish>> = {
  silver: {
    id: 'silver',
    labelPt: 'Prateado',
    labelEn: 'Silver',
    notePt: 'Pintura prateada clássica',
    noteEn: 'Classic silver paint',
    color: [0.78, 0.80, 0.83, 1.0],
    spec: [0.90, 70],
  },
  anthracite: {
    id: 'anthracite',
    labelPt: 'Antracite',
    labelEn: 'Anthracite',
    notePt: 'Cinzento escuro acetinado',
    noteEn: 'Satin dark grey',
    color: [0.24, 0.26, 0.29, 1.0],
    spec: [0.70, 48],
  },
  bronze: {
    id: 'bronze',
    labelPt: 'Bronze',
    labelEn: 'Bronze',
    notePt: 'Bronze metalizado de rali',
    noteEn: 'Metallic rally bronze',
    color: [0.66, 0.46, 0.24, 1.0],
    spec: [0.80, 56],
  },
  gold: {
    id: 'gold',
    labelPt: 'Dourado',
    labelEn: 'Gold',
    notePt: 'Dourado de competição',
    noteEn: 'Motorsport gold',
    color: [0.86, 0.68, 0.24, 1.0],
    spec: [0.86, 62],
  },
  white: {
    id: 'white',
    labelPt: 'Branco',
    labelEn: 'White',
    notePt: 'Branco brilhante',
    noteEn: 'Gloss white',
    color: [0.92, 0.93, 0.94, 1.0],
    spec: [0.60, 60],
  },
};

export const TIRE_COMPOUND_SPECS: Record<
  TireCompound,
  ChassisOptionSpec<TireCompound> & {
    lateral: number;
    launch: number;
    brake: number;
    crr: number;
    massFactor: number;
  }
> = {
  eco: {
    id: 'eco',
    labelPt: 'Económico',
    labelEn: 'Eco',
    notePt: 'Baixa resistência ao rolamento, menos aderência',
    noteEn: 'Low rolling resistance, less grip',
    color: [0.20, 0.62, 0.40, 1.0],
    spec: [0.30, 16],
    lateral: 0.91,
    launch: 0.92,
    brake: 0.92,
    crr: 0.80,
    massFactor: 0.93,
  },
  touring: {
    id: 'touring',
    labelPt: 'Estrada',
    labelEn: 'Touring',
    notePt: 'Equilíbrio entre conforto, duração e aderência',
    noteEn: 'Balance of comfort, wear and grip',
    color: [0.30, 0.34, 0.40, 1.0],
    spec: [0.30, 16],
    lateral: 1,
    launch: 1,
    brake: 1,
    crr: 1,
    massFactor: 1,
  },
  sport: {
    id: 'sport',
    labelPt: 'Desportivo',
    labelEn: 'Sport',
    notePt: 'Mais aderência em curva e travagem',
    noteEn: 'More cornering and braking grip',
    color: [0.22, 0.50, 0.86, 1.0],
    spec: [0.32, 18],
    lateral: 1.07,
    launch: 1.06,
    brake: 1.07,
    crr: 1.08,
    massFactor: 1.02,
  },
  semi_slick: {
    id: 'semi_slick',
    labelPt: 'Semi-Slick',
    labelEn: 'Semi-Slick',
    notePt: 'De estrada para pista, gasta-se depressa',
    noteEn: 'Road-legal track tyre, wears fast',
    color: [0.92, 0.62, 0.14, 1.0],
    spec: [0.34, 20],
    lateral: 1.18,
    launch: 1.16,
    brake: 1.15,
    crr: 1.22,
    massFactor: 1.03,
  },
  slick: {
    id: 'slick',
    labelPt: 'Slick de Competição',
    labelEn: 'Racing Slick',
    notePt: 'Máxima aderência em seco, sem rasto',
    noteEn: 'Peak dry grip, no tread',
    color: [0.86, 0.20, 0.18, 1.0],
    spec: [0.36, 22],
    lateral: 1.30,
    launch: 1.27,
    brake: 1.24,
    crr: 1.30,
    massFactor: 0.92,
  },
  wet: {
    id: 'wet',
    labelPt: 'Chuva',
    labelEn: 'Wet',
    notePt: 'Sulcos fundos para escoar água; em seco perde um pouco',
    noteEn: 'Deep grooves to clear water; gives a little away in the dry',
    color: [0.18, 0.74, 0.86, 1.0],
    spec: [0.34, 20],
    lateral: 0.95,
    launch: 0.95,
    brake: 0.95,
    crr: 1.12,
    massFactor: 1,
  },
  all_terrain: {
    id: 'all_terrain',
    labelPt: 'Todo-o-Terreno',
    labelEn: 'All-Terrain',
    notePt: 'Blocos grossos para terra, pesado em asfalto',
    noteEn: 'Chunky blocks for dirt, heavy on tarmac',
    color: [0.56, 0.44, 0.28, 1.0],
    spec: [0.24, 12],
    lateral: 0.86,
    launch: 0.92,
    brake: 0.86,
    crr: 1.32,
    massFactor: 1.22,
  },
  drag: {
    id: 'drag',
    labelPt: 'Arranque (Drag)',
    labelEn: 'Drag Radial',
    notePt: 'Borracha mole para o máximo de tração no arranque',
    noteEn: 'Soft rubber for maximum launch traction',
    color: [0.62, 0.34, 0.86, 1.0],
    spec: [0.34, 20],
    lateral: 0.97,
    launch: 1.38,
    brake: 0.98,
    crr: 1.45,
    massFactor: 1.05,
  },
};

function setup(
  design: WheelDesign,
  material: WheelMaterial,
  finish: WheelFinish,
  compound: TireCompound,
  [frontW, frontA, frontIn]: [number, number, number],
  [rearW, rearA, rearIn]: [number, number, number] = [frontW, frontA, frontIn]
): WheelSetup {
  return {
    wheel_design: design,
    wheel_material: material,
    wheel_finish: finish,
    wheel_front_in: frontIn,
    wheel_rear_in: rearIn,
    tire_compound: compound,
    tire_front_width_mm: frontW,
    tire_rear_width_mm: rearW,
    tire_front_aspect: frontA,
    tire_rear_aspect: rearA,
  };
}

/** The set each body type comes with: the physics numbers of the body already include it. */
export const STOCK_WHEELS: Record<ChassisBodyType, WheelSetup> = {
  hatch_compact: setup('multi_spoke', 'cast_alu', 'silver', 'touring', [185, 65, 15]),
  unibody_coupe: setup('five_spoke', 'cast_alu', 'silver', 'sport', [225, 45, 17]),
  sedan_gt: setup('multi_spoke', 'cast_alu', 'silver', 'touring', [225, 50, 17]),
  grand_limo: setup('multi_spoke', 'forged_alu', 'anthracite', 'touring', [255, 40, 19]),
  hypercar_monocoque: setup('mesh', 'forged_alu', 'anthracite', 'semi_slick', [265, 35, 19], [325, 30, 20]),
  open_wheel_buggy: setup('five_spoke', 'magnesium', 'anthracite', 'slick', [245, 50, 13], [325, 45, 13]),
  pickup_truck: setup('beadlock', 'cast_alu', 'anthracite', 'all_terrain', [265, 70, 17]),
};

export function tireRadiusMm(rimIn: number, widthMm: number, aspect: number): number {
  return rimIn * 12.7 + (widthMm * aspect) / 100;
}

/** Smallest rim that goes over the disc and its caliper. */
export function minRimIn(discMm: number, bodyType: ChassisBodyType): number {
  const allowanceMm = bodyType === 'open_wheel_buggy' ? 50 : 86; // the buggy's calipers are tucked in
  return Math.max(13, Math.min(22, Math.ceil((discMm + allowanceMm) / 25.4)));
}

const snap = (value: unknown, min: number, max: number, step: number, fallback: number): number => {
  const n = Number(value ?? NaN);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, min + Math.round((n - min) / step) * step));
};

/** Plus sizing: the sidewall that keeps the outer radius closest to the wanted one. */
function aspectForRadius(radiusMm: number, rimIn: number, widthMm: number): number {
  return snap(((radiusMm - rimIn * 12.7) * 100) / widthMm, 25, 80, 5, 25);
}

/** Keeps the outer radius inside 265..445 mm. */
function clampAspect(aspect: number, rimIn: number, widthMm: number): number {
  const lo = Math.ceil(((265 - rimIn * 12.7) * 20) / widthMm) * 5;
  const hi = Math.floor(((445 - rimIn * 12.7) * 20) / widthMm) * 5;
  return Math.max(lo, Math.min(hi, aspect));
}

const pick = <T extends string>(value: T | undefined, specs: Record<T, unknown>, fallback: T): T =>
  value && Object.prototype.hasOwnProperty.call(specs, value) ? value : fallback;

export function sanitizeWheels(
  raw: Partial<WheelSetup>,
  bodyType: ChassisBodyType,
  brakeFrontMm: number,
  brakeRearMm: number
): WheelSetup {
  const stock = STOCK_WHEELS[bodyType] || STOCK_WHEELS.unibody_coupe;
  const axle = (
    rim: number | undefined,
    width: number | undefined,
    aspect: number | undefined,
    stockRim: number,
    stockWidth: number,
    stockAspect: number,
    discMm: number
  ) => {
    const widthMm = snap(width, 155, 355, 10, stockWidth);
    let aspectPct = snap(aspect, 25, 80, 5, stockAspect);
    const wantedRim = Math.round(snap(rim, 13, 22, 1, stockRim));
    const rimIn = Math.max(wantedRim, minRimIn(discMm, bodyType));
    if (rimIn > wantedRim && !Number.isFinite(Number(rim ?? NaN))) {
      aspectPct = aspectForRadius(tireRadiusMm(stockRim, stockWidth, stockAspect), rimIn, widthMm);
    }
    return { rimIn, widthMm, aspectPct: clampAspect(aspectPct, rimIn, widthMm) };
  };
  const front = axle(
    raw.wheel_front_in,
    raw.tire_front_width_mm,
    raw.tire_front_aspect,
    stock.wheel_front_in,
    stock.tire_front_width_mm,
    stock.tire_front_aspect,
    brakeFrontMm
  );
  const rear = axle(
    raw.wheel_rear_in,
    raw.tire_rear_width_mm,
    raw.tire_rear_aspect,
    stock.wheel_rear_in,
    stock.tire_rear_width_mm,
    stock.tire_rear_aspect,
    brakeRearMm
  );
  return {
    wheel_design: pick(raw.wheel_design, WHEEL_DESIGN_SPECS, stock.wheel_design),
    wheel_material: pick(raw.wheel_material, WHEEL_MATERIAL_SPECS, stock.wheel_material),
    wheel_finish: pick(raw.wheel_finish, WHEEL_FINISH_SPECS, stock.wheel_finish),
    wheel_front_in: front.rimIn,
    wheel_rear_in: rear.rimIn,
    tire_compound: pick(raw.tire_compound, TIRE_COMPOUND_SPECS, stock.tire_compound),
    tire_front_width_mm: front.widthMm,
    tire_rear_width_mm: rear.widthMm,
    tire_front_aspect: front.aspectPct,
    tire_rear_aspect: rear.aspectPct,
  };
}

export function wheelSetupOf(cfg: ChassisConfig): WheelSetup {
  return sanitizeWheels(cfg, cfg.chassis_type, cfg.brake_front_size_mm || 0, cfg.brake_rear_size_mm || 0);
}

export function growWheelsForBrakes(cfg: ChassisConfig): Partial<WheelSetup> {
  // The set as it is now, before the new discs push the rims up
  const now = sanitizeWheels(cfg, cfg.chassis_type, 0, 0);
  const patch: Partial<WheelSetup> = {};
  const frontMin = minRimIn(cfg.brake_front_size_mm, cfg.chassis_type);
  const rearMin = minRimIn(cfg.brake_rear_size_mm, cfg.chassis_type);
  if (now.wheel_front_in < frontMin) {
    const radius = tireRadiusMm(now.wheel_front_in, now.tire_front_width_mm, now.tire_front_aspect);
    patch.wheel_front_in = frontMin;
    patch.tire_front_aspect = aspectForRadius(radius, frontMin, now.tire_front_width_mm);
  }
  if (now.wheel_rear_in < rearMin) {
    const radius = tireRadiusMm(now.wheel_rear_in, now.tire_rear_width_mm, now.tire_rear_aspect);
    patch.wheel_rear_in = rearMin;
    patch.tire_rear_aspect = aspectForRadius(radius, rearMin, now.tire_rear_width_mm);
  }
  return patch;
}

export function isStockWheels(cfg: ChassisConfig): boolean {
  const now = wheelSetupOf(cfg);
  const stock = sanitizeWheels({}, cfg.chassis_type, cfg.brake_front_size_mm || 0, cfg.brake_rear_size_mm || 0);
  return (Object.keys(stock) as (keyof WheelSetup)[]).every((k) => now[k] === stock[k]);
}

export interface WheelEffects {
  radiusRatio: number;
  lateral: number;
  launch: number;
  brake: number;
  crr: number;
  drag: number;
  fadeBonusPct: number;
  massDeltaKg: number;
  totalMassKg: number;
  cornerMassKg: { front: number; rear: number };
}

/** Rim plus tyre of one corner. */
function cornerKg(s: WheelSetup, rimIn: number, widthMm: number, aspect: number): number {
  const wheel =
    9.8 *
    Math.pow(rimIn / 17, 1.9) *
    Math.pow(widthMm / 225, 0.7) *
    WHEEL_MATERIAL_SPECS[s.wheel_material].massFactor *
    WHEEL_DESIGN_SPECS[s.wheel_design].massFactor;
  const tire =
    9.3 *
    (tireRadiusMm(rimIn, widthMm, aspect) / 317) *
    (widthMm / 225) *
    (0.7 + (0.3 * ((widthMm * aspect) / 100)) / 101) *
    TIRE_COMPOUND_SPECS[s.tire_compound].massFactor;
  return wheel + tire;
}

function measureSet(s: WheelSetup, drivetrain: ChassisConfig['drivetrain_type']) {
  const rf = tireRadiusMm(s.wheel_front_in, s.tire_front_width_mm, s.tire_front_aspect);
  const rr = tireRadiusMm(s.wheel_rear_in, s.tire_rear_width_mm, s.tire_rear_aspect);
  const driven = (front: number, rear: number) =>
    drivetrain === 'FWD' ? front : drivetrain === 'RWD' ? rear : (front + rear) / 2;
  const front = cornerKg(s, s.wheel_front_in, s.tire_front_width_mm, s.tire_front_aspect);
  const rear = cornerKg(s, s.wheel_rear_in, s.tire_rear_width_mm, s.tire_rear_aspect);
  return {
    drivenRadius: driven(rf, rr),
    drivenWidth: driven(s.tire_front_width_mm, s.tire_rear_width_mm),
    meanWidth: (s.tire_front_width_mm + s.tire_rear_width_mm) / 2,
    brakeWidth: 0.62 * s.tire_front_width_mm + 0.38 * s.tire_rear_width_mm,
    meanAspect: (s.tire_front_aspect + s.tire_rear_aspect) / 2,
    compound: TIRE_COMPOUND_SPECS[s.tire_compound],
    design: WHEEL_DESIGN_SPECS[s.wheel_design],
    front,
    rear,
    totalKg: 2 * front + 2 * rear,
  };
}

/** Everything is relative to the stock set of the body type, so that set changes nothing. */
export function computeWheelEffects(cfg: ChassisConfig): WheelEffects {
  const now = measureSet(wheelSetupOf(cfg), cfg.drivetrain_type);
  const stock = measureSet(STOCK_WHEELS[cfg.chassis_type] || STOCK_WHEELS.unibody_coupe, cfg.drivetrain_type);
  const widthRatio = now.meanWidth / stock.meanWidth;
  return {
    radiusRatio: now.drivenRadius / stock.drivenRadius,
    lateral:
      (now.compound.lateral / stock.compound.lateral) *
      Math.pow(widthRatio, 0.1) *
      (1 + (stock.meanAspect - now.meanAspect) * 0.0008),
    launch: (now.compound.launch / stock.compound.launch) * Math.pow(now.drivenWidth / stock.drivenWidth, 0.12),
    brake: (now.compound.brake / stock.compound.brake) * Math.pow(now.brakeWidth / stock.brakeWidth, 0.06),
    crr: now.compound.crr / stock.compound.crr,
    drag: (now.design.dragMult / stock.design.dragMult) * (1 + 0.05 * (widthRatio - 1)),
    fadeBonusPct: now.design.fadeBonusPct - stock.design.fadeBonusPct,
    massDeltaKg: now.totalKg - stock.totalKg,
    totalMassKg: now.totalKg,
    cornerMassKg: { front: now.front, rear: now.rear },
  };
}
