import type {
  AppLang,
  BrakeMaterial,
  BrakePistonCount,
  BrakeType,
  ChassisBodyType,
  ChassisConfig,
  ChassisFrameType,
  ChassisMaterial,
  ChassisMetrics,
  DifferentialMaterial,
  DifferentialType,
  DrivetrainMaterial,
  DrivetrainType,
  EnginePosition,
  IceConfig,
  SimPhysicsFlags,
  SimPhysicsMode,
  SuspensionMaterial,
  SuspensionType,
  VehicleArchetypeId,
} from '../types/powertrain';
import { computeWheelEffects, sanitizeWheels, STOCK_WHEELS } from './wheelPhysics';

export interface ChassisOptionSpec<T extends string> {
  id: T;
  labelPt: string;
  labelEn: string;
  notePt: string;
  noteEn: string;
  color: [number, number, number, number];
  spec: [number, number];
}

export const CHASSIS_BODY_TYPE_SPECS: Record<
  ChassisBodyType,
  ChassisOptionSpec<ChassisBodyType> & { baseMassKg: number; rigidityBonus: number }
> = {
  unibody_coupe: {
    id: 'unibody_coupe',
    labelPt: 'Coupé Desportivo (GT)',
    labelEn: 'Sports Coupé (GT)',
    notePt: 'Plataforma equilibrada de centro de gravidade baixo e boa rigidez',
    noteEn: 'Balanced low-CG sports coupé shell with clean torsional stiffness',
    color: [0.30, 0.56, 0.80, 1.0],
    spec: [0.76, 54],
    baseMassKg: 980,
    rigidityBonus: 0.015,
  },
  hatch_compact: {
    id: 'hatch_compact',
    labelPt: 'Compacto / Rally Hatch',
    labelEn: 'Compact / Rally Hatch',
    notePt: 'Carroçaria curta e leve com transferências ágeis entre curvas',
    noteEn: 'Short-overhang nimble shell built for quick rally & street transitions',
    color: [0.24, 0.72, 0.64, 1.0],
    spec: [0.78, 56],
    baseMassKg: 890,
    rigidityBonus: 0.012,
  },
  sedan_gt: {
    id: 'sedan_gt',
    labelPt: 'Berlina / Gran Turismo',
    labelEn: 'Sedan / Grand Tourer',
    notePt: 'Maior rigidez estrutural de cabina e estabilidade direcional a alta vel.',
    noteEn: 'Long cabin floorplan optimized for high-speed touring stability',
    color: [0.46, 0.54, 0.66, 1.0],
    spec: [0.70, 48],
    baseMassKg: 1180,
    rigidityBonus: 0.008,
  },
  hypercar_monocoque: {
    id: 'hypercar_monocoque',
    labelPt: 'Hipercarro / Protótipo LMP',
    labelEn: 'Hypercar / LMP Prototype',
    notePt: 'Silhueta ultra-baixa com fundo plano e máxima rigidez torsional',
    noteEn: 'Ultra-low ground-effect silhouette with extreme torsional stiffness',
    color: [0.18, 0.82, 0.78, 1.0],
    spec: [0.88, 72],
    baseMassKg: 740,
    rigidityBonus: 0.055,
  },
  open_wheel_buggy: {
    id: 'open_wheel_buggy',
    labelPt: 'Monolugar / Track Exoesqueleto',
    labelEn: 'Open-Wheel / Track Exoskeleton',
    notePt: 'Peso pluma extremo sem painéis supérfluos para rácio peso-potência recorde',
    noteEn: 'Featherweight stripped exoskeleton maximizing power-to-weight ratio',
    color: [0.95, 0.52, 0.16, 1.0],
    spec: [0.90, 76],
    baseMassKg: 540,
    rigidityBonus: 0.048,
  },
  pickup_truck: {
    id: 'pickup_truck',
    labelPt: 'SUV / Pick-up Heavy-Duty',
    labelEn: 'Heavy-Duty Truck / SUV',
    notePt: 'Estrutura reforçada para carga pesada e reboque a custa de maior massa',
    noteEn: 'High-payload utility platform built for towing & rough terrain durability',
    color: [0.68, 0.52, 0.30, 1.0],
    spec: [0.58, 36],
    baseMassKg: 1460,
    rigidityBonus: -0.018,
  },
  grand_limo: {
    id: 'grand_limo',
    labelPt: 'Flagship Hyper-GT / Limousine (5.4m)',
    labelEn: 'Flagship Hyper-GT / Concept Limo',
    notePt: 'Plataforma executiva/conceito longa (5.40 m × 2.10 m) para máxima estabilidade e luxo blindado',
    noteEn: 'Long-wheelbase flagship platform (5.40 m × 2.10 m) engineered for armored luxury & Vmax stability',
    color: [0.28, 0.72, 0.90, 1.0],
    spec: [0.80, 62],
    baseMassKg: 1680,
    rigidityBonus: 0.028,
  },
};

export const CHASSIS_FRAME_TYPE_SPECS: Record<
  ChassisFrameType,
  ChassisOptionSpec<ChassisFrameType> & { massMult: number; rigidityBonus: number }
> = {
  perimeter_rails: {
    id: 'perimeter_rails',
    labelPt: 'Longarinas Perimetrais OEM',
    labelEn: 'Perimeter Box Rails (OEM)',
    notePt: 'Duas longarinas fechadas e travessas aparafusadas de série',
    noteEn: 'Closed-section perimeter rails & bolted crossmembers',
    color: [0.44, 0.49, 0.56, 1.0],
    spec: [0.68, 44],
    massMult: 1.0,
    rigidityBonus: 0.0,
  },
  tubular_spaceframe: {
    id: 'tubular_spaceframe',
    labelPt: 'Tubular · Motor Dianteiro',
    labelEn: 'Tubular · Front Engine',
    notePt: 'Treliça tubular com roll-cage que se adapta ao motor montado à frente',
    noteEn: 'Triangulated spaceframe + roll cage that adapts to the front-mounted engine',
    color: [0.34, 0.72, 0.88, 1.0],
    spec: [0.84, 66],
    massMult: 0.86,
    rigidityBonus: 0.035,
  },
  tubular_mid: {
    id: 'tubular_mid',
    labelPt: 'Tubular · Motor Central / Traseiro',
    labelEn: 'Tubular · Mid / Rear Engine',
    notePt: 'Treliça tubular com roll-cage que se adapta ao motor atrás do habitáculo',
    noteEn: 'Triangulated spaceframe + roll cage that adapts to an engine behind the cabin',
    color: [0.92, 0.44, 0.30, 1.0],
    spec: [0.84, 66],
    massMult: 0.86,
    rigidityBonus: 0.035,
  },
  monocoque_tub: {
    id: 'monocoque_tub',
    labelPt: 'Célula Monocoque Central',
    labelEn: 'Closed Monocoque Tub',
    notePt: 'Banheira estrutural contínua com subchassis dianteiro/traseiro leves',
    noteEn: 'Central structural survival cell with bolted front & rear subframes',
    color: [0.20, 0.24, 0.28, 1.0],
    spec: [0.50, 38],
    massMult: 0.78,
    rigidityBonus: 0.048,
  },
  spaceframe_honeycomb: {
    id: 'spaceframe_honeycomb',
    labelPt: 'Spaceframe + Monocoque Favo de Mel',
    labelEn: 'Spaceframe / Honeycomb Monocoque',
    notePt: 'Célula central em favo de mel combinada com subquadros tubulares espaciais dianteiro e traseiro',
    noteEn: 'Honeycomb monocoque survival cell mated to triangulated front & rear tubular spaceframes',
    color: [0.64, 0.70, 0.76, 1.0],
    spec: [0.90, 76],
    massMult: 0.92,
    rigidityBonus: 0.052,
  },
  twin_spar_backbone: {
    id: 'twin_spar_backbone',
    labelPt: 'Viga Dupla / Backbone Central',
    labelEn: 'Twin-Spar / Central Backbone',
    notePt: 'Túnel central reforçado de elevada rigidez à torção e baixo momento polar',
    noteEn: 'Rigid central spine frame minimizing flex along the tunnel',
    color: [0.60, 0.68, 0.76, 1.0],
    spec: [0.80, 58],
    massMult: 0.90,
    rigidityBonus: 0.025,
  },
  ladder_heavy: {
    id: 'ladder_heavy',
    labelPt: 'Quadro em Escada Reforçado',
    labelEn: 'Heavy-Duty Ladder Frame',
    notePt: 'Vigas em C de secção alta capazes de suportar binário bruto extremo',
    noteEn: 'Deep C-channel ladder beams engineered for extreme torque loads',
    color: [0.56, 0.46, 0.34, 1.0],
    spec: [0.62, 40],
    massMult: 1.24,
    rigidityBonus: -0.010,
  },
};

export const CHASSIS_MATERIAL_SPECS: Record<
  ChassisMaterial,
  ChassisOptionSpec<ChassisMaterial> & { massMult: number; rigidityBonus: number }
> = {
  mild_steel: {
    id: 'mild_steel',
    labelPt: 'Aço Estampado OEM',
    labelEn: 'Stamped OEM Steel',
    notePt: 'Material base económico, reparável e de massa elevada',
    noteEn: 'Conventional stamped mild steel · economical and heavy',
    color: [0.22, 0.25, 0.30, 1.0],
    spec: [0.58, 38],
    massMult: 1.0,
    rigidityBonus: 0.0,
  },
  high_strength_steel: {
    id: 'high_strength_steel',
    labelPt: 'Aço Alta Resistência (AHSS)',
    labelEn: 'High-Strength Steel (AHSS)',
    notePt: 'Ligas de boro/AHSS que reduzem espessura mantendo rigidez elevada',
    noteEn: 'Boron/AHSS alloys reducing gauge thickness while stiffening the bay',
    color: [0.30, 0.38, 0.48, 1.0],
    spec: [0.72, 50],
    massMult: 0.88,
    rigidityBonus: 0.018,
  },
  chromoly_4130: {
    id: 'chromoly_4130',
    labelPt: 'Aço Cromoly 4130 Motorsport',
    labelEn: '4130 Chromoly Motorsport',
    notePt: 'Padrão de competição FIA/NHRA · grande resistência à fadiga',
    noteEn: 'FIA/NHRA race-spec 4130 alloy balancing low mass and crash toughness',
    color: [0.58, 0.64, 0.72, 1.0],
    spec: [0.84, 66],
    massMult: 0.76,
    rigidityBonus: 0.032,
  },
  alu_6061: {
    id: 'alu_6061',
    labelPt: 'Alumínio Hidroformado 6061',
    labelEn: 'Hydroformed 6061 Aluminum',
    notePt: 'Corte dramático na massa do chassis mantendo excelente precisão',
    noteEn: 'Hydroformed aluminum extrusions cutting chassis mass dramatically',
    color: [0.76, 0.81, 0.88, 1.0],
    spec: [0.88, 72],
    massMult: 0.62,
    rigidityBonus: 0.028,
  },
  magnesium_alloy: {
    id: 'magnesium_alloy',
    labelPt: 'Liga Magnésio-Alumínio',
    labelEn: 'Magnesium-Aluminum Alloy',
    notePt: 'Ligas ultraleves exóticas usadas em subquadros de supercarros',
    noteEn: 'Exotic lightweight magnesium alloy used in supercar subframes',
    color: [0.68, 0.63, 0.54, 1.0],
    spec: [0.86, 74],
    massMult: 0.52,
    rigidityBonus: 0.035,
  },
  titanium_aluminum: {
    id: 'titanium_aluminum',
    labelPt: 'Titânio-Alumínio / Favo Mel (Sem Carbono)',
    labelEn: 'Titanium-Aluminum / Honeycomb (Non-Carbon)',
    notePt: 'Liga aeroespacial Ti-Al e núcleo alveolar sem carbono · alta rigidez torsional e térmica',
    noteEn: 'Non-carbon aerospace Ti-Al alloy with metallic honeycomb core · extreme rigidity & heat resistance',
    color: [0.74, 0.72, 0.67, 1.0],
    spec: [0.92, 80],
    massMult: 0.84,
    rigidityBonus: 0.050,
  },
  carbon_monocoque: {
    id: 'carbon_monocoque',
    labelPt: 'Compósito Fibra de Carbono',
    labelEn: 'Carbon Fiber Composite',
    notePt: 'Rigidez extrema ao nível Fórmula 1 / Hipercarro com peso mínimo',
    noteEn: 'F1/Hypercar carbon prepreg · maximum torsional stiffness & minimal weight',
    color: [0.12, 0.14, 0.17, 1.0],
    spec: [0.46, 32],
    massMult: 0.42,
    rigidityBonus: 0.055,
  },
};

export const ENGINE_POSITION_SPECS: Record<
  EnginePosition,
  ChassisOptionSpec<EnginePosition> & { defaultFrontPct: number; polarAgilityBonus: number }
> = {
  front: {
    id: 'front',
    labelPt: 'Motor Dianteiro (FR / FF)',
    labelEn: 'Front-Engine (FR / FF)',
    notePt: 'Estabilidade em reta, peso sobre o eixo diretor',
    noteEn: 'Straight-line stability with nose weight over steering axle',
    color: [0.38, 0.56, 0.78, 1.0],
    spec: [0.68, 46],
    defaultFrontPct: 54,
    polarAgilityBonus: 0,
  },
  mid: {
    id: 'mid',
    labelPt: 'Motor Central (MR)',
    labelEn: 'Mid-Engine (MR)',
    notePt: 'Momento polar mínimo, entrada em curva fulminante',
    noteEn: 'Minimal polar inertia for razor-sharp corner turn-in',
    color: [0.20, 0.78, 0.72, 1.0],
    spec: [0.82, 62],
    defaultFrontPct: 46,
    polarAgilityBonus: 0.045,
  },
  mid_rear: {
    id: 'mid_rear',
    labelPt: 'Motor Central-Traseiro',
    labelEn: 'Mid-Rear Engine',
    notePt: 'Bloco junto ao eixo traseiro · tração de saída e agilidade máxima',
    noteEn: 'Mounted right ahead of rear axle · sharp rotation & exit grip',
    color: [0.32, 0.86, 0.60, 1.0],
    spec: [0.84, 64],
    defaultFrontPct: 42,
    polarAgilityBonus: 0.048,
  },
  rear: {
    id: 'rear',
    labelPt: 'Motor Traseiro (RR)',
    labelEn: 'Rear-Engine (RR)',
    notePt: 'Peso sobre o eixo traseiro para máxima tração em arranque',
    noteEn: 'Rear-biased mass loading rear tires for launch bite',
    color: [0.92, 0.52, 0.18, 1.0],
    spec: [0.76, 56],
    defaultFrontPct: 39,
    polarAgilityBonus: 0.015,
  },
};

export const DEFAULT_CHASSIS_CONFIG: ChassisConfig = {
  chassis_type: 'unibody_coupe',
  frame_type: 'perimeter_rails',
  chassis_material: 'mild_steel',
  drivetrain_type: 'RWD',
  drivetrain_material: 'carbon_steel',
  brake_type: 'vented_disc',
  brake_material: 'cast_iron',
  brake_front_pistons: 4,
  brake_rear_pistons: 4,
  brake_front_size_mm: 320,
  brake_rear_size_mm: 300,
  diff_type: 'lsd_torsen',
  diff_material: 'nodular_iron',
  suspension_type: 'sport_progressive',
  suspension_front_type: 'sport_progressive',
  suspension_rear_type: 'sport_progressive',
  suspension_material: 'stamped_steel',
  engine_position: 'front',
  weight_balance_front_pct: 54,
  ride_height_mm: -15,
  wheelbase_mm: 2700,
  track_width_mm: 1620,
  vehicle_length_mm: 4620,
  vehicle_width_mm: 1880,
  curb_ballast_kg: 0,
};

/** The car on the chassis page when the app opens: a small front-wheel-drive hatch to go with the default I4. */
export const START_CHASSIS_CONFIG: ChassisConfig = {
  chassis_type: 'hatch_compact',
  frame_type: 'perimeter_rails',
  chassis_material: 'high_strength_steel',
  drivetrain_type: 'FWD',
  drivetrain_material: 'carbon_steel',
  brake_type: 'vented_disc',
  brake_material: 'cast_iron',
  brake_front_pistons: 1,
  brake_rear_pistons: 1,
  brake_front_size_mm: 260,
  brake_rear_size_mm: 260,
  diff_type: 'open',
  diff_material: 'nodular_iron',
  suspension_type: 'oem_comfort',
  suspension_front_type: 'oem_comfort',
  suspension_rear_type: 'oem_comfort',
  suspension_material: 'stamped_steel',
  engine_position: 'front',
  weight_balance_front_pct: 62,
  ride_height_mm: 0,
  wheelbase_mm: 2570,
  track_width_mm: 1500,
  vehicle_length_mm: 4050,
  vehicle_width_mm: 1720,
  curb_ballast_kg: 80,
  ...STOCK_WHEELS.hatch_compact,
};

export const DRIVETRAIN_TYPE_SPECS: Record<
  DrivetrainType,
  ChassisOptionSpec<DrivetrainType> & {
    baseMassKg: number;
    lossPct: number;
    launchMult: number;
    lateralMult: number;
  }
> = {
  RWD: {
    id: 'RWD',
    labelPt: 'RWD · Tração Traseira',
    labelEn: 'RWD · Rear-Wheel Drive',
    notePt: 'Equilíbrio clássico, direção pura e transferência de peso traseira',
    noteEn: 'Classic balance, pure steering feel & rear weight-transfer bite',
    color: [0.46, 0.54, 0.64, 1.0],
    spec: [0.74, 52],
    baseMassKg: 42,
    lossPct: 10.5,
    launchMult: 1.0,
    lateralMult: 1.01,
  },
  FWD: {
    id: 'FWD',
    labelPt: 'FWD · Tração Dianteira',
    labelEn: 'FWD · Front-Wheel Drive',
    notePt: 'Conjunto compacto sem veio longitudinal, menor massa e perdas',
    noteEn: 'Compact transaxle layout without propshaft, low mass & losses',
    color: [0.38, 0.56, 0.68, 1.0],
    spec: [0.70, 48],
    baseMassKg: 26,
    lossPct: 8.5,
    launchMult: 0.90,
    lateralMult: 0.96,
  },
  AWD: {
    id: 'AWD',
    labelPt: 'AWD · Integral Permanente',
    labelEn: 'AWD · All-Wheel Drive',
    notePt: 'Arrancada explosiva às 4 rodas e tração vetorial em saída de curva',
    noteEn: 'Explosive 4-wheel launch grip & vectoring traction on corner exit',
    color: [0.22, 0.72, 0.68, 1.0],
    spec: [0.82, 62],
    baseMassKg: 68,
    lossPct: 13.5,
    launchMult: 1.24,
    lateralMult: 1.07,
  },
  '4WD': {
    id: '4WD',
    labelPt: '4WD · 4×4 Caixa Redutora',
    labelEn: '4WD · 4×4 Transfer Case',
    notePt: 'Caixa de transferência pesada para carga extrema e máxima robustez',
    noteEn: 'Heavy-duty transfer case built for extreme torque & off-road grit',
    color: [0.72, 0.52, 0.24, 1.0],
    spec: [0.58, 38],
    baseMassKg: 94,
    lossPct: 16.0,
    launchMult: 1.18,
    lateralMult: 0.97,
  },
};

export const DRIVETRAIN_MATERIAL_SPECS: Record<
  DrivetrainMaterial,
  ChassisOptionSpec<DrivetrainMaterial> & { massFactor: number; lossDeltaPct: number }
> = {
  carbon_steel: {
    id: 'carbon_steel',
    labelPt: 'Aço Carbono OEM',
    labelEn: 'OEM Carbon Steel',
    notePt: 'Robusto e económico, maior inércia rotacional nos eixos',
    noteEn: 'Durable and economical with higher rotating inertia',
    color: [0.48, 0.51, 0.56, 1.0],
    spec: [0.68, 44],
    massFactor: 1.0,
    lossDeltaPct: 0.5,
  },
  chromoly_4130: {
    id: 'chromoly_4130',
    labelPt: 'Aço Cromoly 4130',
    labelEn: '4130 Chromoly Steel',
    notePt: 'Tubular de parede fina para binários altos de arrancada',
    noteEn: 'Thin-wall tubular steel rated for high drag-launch torque',
    color: [0.68, 0.73, 0.80, 1.0],
    spec: [0.82, 64],
    massFactor: 0.82,
    lossDeltaPct: 0.0,
  },
  forged_alu: {
    id: 'forged_alu',
    labelPt: 'Alumínio Forjado 7075',
    labelEn: '7075 Forged Aluminum',
    notePt: 'Veio leve que reduz perdas e acelera a resposta do motor',
    noteEn: 'Lightweight shaft lowering rotating inertia & drivetrain lag',
    color: [0.78, 0.83, 0.90, 1.0],
    spec: [0.88, 72],
    massFactor: 0.65,
    lossDeltaPct: -0.6,
  },
  carbon_fiber: {
    id: 'carbon_fiber',
    labelPt: 'Fibra de Carbono',
    labelEn: 'Carbon Fiber Composite',
    notePt: 'Massa mínima, amortecimento de torção e máxima eficiência',
    noteEn: 'Ultra-low mass, torsional damping & peak drivetrain efficiency',
    color: [0.16, 0.18, 0.21, 1.0],
    spec: [0.46, 34],
    massFactor: 0.44,
    lossDeltaPct: -1.3,
  },
};

export const BRAKE_TYPE_SPECS: Record<
  BrakeType,
  ChassisOptionSpec<BrakeType> & {
    baseMassKg: number;
    rotorRadiusScale: number;
    decelMult: number;
    fadeBonus: number;
    caliperColor: [number, number, number, number];
  }
> = {
  solid_disc: {
    id: 'solid_disc',
    labelPt: 'Disco Sólido Clássico',
    labelEn: 'Classic Solid Disc',
    notePt: 'Disco maciço leve de estrada, menor dissipação em uso intenso',
    noteEn: 'Simple lightweight solid disc, prone to heat soak on track',
    color: [0.50, 0.53, 0.58, 1.0],
    spec: [0.60, 38],
    baseMassKg: 42,
    rotorRadiusScale: 0.90,
    decelMult: 0.93,
    fadeBonus: -8,
    caliperColor: [0.32, 0.35, 0.40, 1.0],
  },
  vented_disc: {
    id: 'vented_disc',
    labelPt: 'Discos Ventilados OEM',
    labelEn: 'OEM Vented Discs',
    notePt: 'Canais internos radiais · Bom tato urbano e refrigeração base',
    noteEn: 'Internal radial cooling vanes · Smooth street modulation',
    color: [0.58, 0.61, 0.66, 1.0],
    spec: [0.72, 48],
    baseMassKg: 48,
    rotorRadiusScale: 0.94,
    decelMult: 1.0,
    fadeBonus: 0,
    caliperColor: [0.35, 0.39, 0.45, 1.0],
  },
  drilled_slotted: {
    id: 'drilled_slotted',
    labelPt: 'Perfurados & Ranhurados',
    labelEn: 'Drilled & Slotted Sport',
    notePt: 'Evacuação de gases e água com mordida inicial mais viva',
    noteEn: 'Gas/wet evacuation with crisper initial pad bite',
    color: [0.66, 0.70, 0.76, 1.0],
    spec: [0.80, 62],
    baseMassKg: 45,
    rotorRadiusScale: 1.04,
    decelMult: 1.07,
    fadeBonus: 12,
    caliperColor: [0.86, 0.19, 0.16, 1.0],
  },
  slotted_track: {
    id: 'slotted_track',
    labelPt: 'Ranhurados Endurance (J-Hook)',
    labelEn: 'Endurance J-Hook Slotted',
    notePt: 'Ranhuras sem furos que eliminam fissuras térmicas em pista longa',
    noteEn: 'Crack-resistant J-hook grooves built for long endurance stints',
    color: [0.70, 0.74, 0.80, 1.0],
    spec: [0.84, 66],
    baseMassKg: 46,
    rotorRadiusScale: 1.08,
    decelMult: 1.12,
    fadeBonus: 18,
    caliperColor: [0.22, 0.56, 0.92, 1.0],
  },
  floating_6pot: {
    id: 'floating_6pot',
    labelPt: 'Flutuante Bi-Partido (Alu Hat)',
    labelEn: '2-Piece Floating Track Disc',
    notePt: 'Campânula em alumínio flutuante que evita empeno sob alta temp.',
    noteEn: 'Floating alloy bell preventing thermal coning under hard stops',
    color: [0.74, 0.78, 0.84, 1.0],
    spec: [0.86, 70],
    baseMassKg: 41,
    rotorRadiusScale: 1.12,
    decelMult: 1.16,
    fadeBonus: 24,
    caliperColor: [0.92, 0.64, 0.12, 1.0],
  },
  carbon_ceramic: {
    id: 'carbon_ceramic',
    labelPt: 'Carbocerâmicos CCM-R',
    labelEn: 'CCM-R Carbon-Ceramic',
    notePt: 'Redução drástica de massa não suspensa e resistência extrema ao fade',
    noteEn: 'Massive unsprung mass drop & fade-proof endurance braking',
    color: [0.24, 0.26, 0.29, 1.0],
    spec: [0.42, 30],
    baseMassKg: 26,
    rotorRadiusScale: 1.18,
    decelMult: 1.22,
    fadeBonus: 34,
    caliperColor: [0.14, 0.78, 0.70, 1.0],
  },
};

export const BRAKE_PISTON_OPTIONS: ReadonlyArray<{
  count: BrakePistonCount;
  labelPt: string;
  labelEn: string;
  decelMult: number;
  fadeBonus: number;
  massDeltaKg: number;
}> = [
  { count: 1, labelPt: '1 Pistão (Pinça Flutuante)', labelEn: '1-Piston Floating', decelMult: 0.92, fadeBonus: -5, massDeltaKg: -3.2 },
  { count: 2, labelPt: '2 Pistões (Desportivo Base)', labelEn: '2-Piston Street', decelMult: 0.96, fadeBonus: 0, massDeltaKg: -1.8 },
  { count: 4, labelPt: '4 Pistões (Pinça Fixa)', labelEn: '4-Piston Fixed', decelMult: 1.0, fadeBonus: 6, massDeltaKg: 0 },
  { count: 6, labelPt: '6 Pistões (Monobloco GT)', labelEn: '6-Piston Monoblock', decelMult: 1.05, fadeBonus: 12, massDeltaKg: 2.0 },
  { count: 8, labelPt: '8 Pistões (Superdesportivo)', labelEn: '8-Piston Supercar', decelMult: 1.09, fadeBonus: 16, massDeltaKg: 3.6 },
  { count: 10, labelPt: '10 Pistões (Hipercarro)', labelEn: '10-Piston Hypercar', decelMult: 1.12, fadeBonus: 20, massDeltaKg: 4.8 },
];

export const BRAKE_MATERIAL_SPECS: Record<
  BrakeMaterial,
  ChassisOptionSpec<BrakeMaterial> & {
    massFactor: number;
    decelMult: number;
    fadeBase: number;
  }
> = {
  cast_iron: {
    id: 'cast_iron',
    labelPt: 'Ferro Fundido Cinzento',
    labelEn: 'Grey Cast Iron',
    notePt: 'Clássico e previsível a frio, pesado nos cubos',
    noteEn: 'Predictable cold bite with heavier unsprung rotor mass',
    color: [0.50, 0.52, 0.56, 1.0],
    spec: [0.64, 42],
    massFactor: 1.0,
    decelMult: 1.0,
    fadeBase: 54,
  },
  high_carbon_iron: {
    id: 'high_carbon_iron',
    labelPt: 'Ferro Alto Carbono + Pinça Alumínio',
    labelEn: 'High-Carbon Iron + Alu Caliper',
    notePt: 'Dissipação térmica superior e pinças mais rígidas',
    noteEn: 'Higher thermal conductivity & stiffer aluminum calipers',
    color: [0.68, 0.71, 0.76, 1.0],
    spec: [0.80, 62],
    massFactor: 0.88,
    decelMult: 1.06,
    fadeBase: 68,
  },
  ceramic_composite: {
    id: 'ceramic_composite',
    labelPt: 'Composto Cerâmico (SiC)',
    labelEn: 'SiC Ceramic Composite',
    notePt: 'Estável até 900 °C com metade do peso do ferro',
    noteEn: 'Fade-free past 900 °C at roughly half the rotor weight',
    color: [0.27, 0.29, 0.33, 1.0],
    spec: [0.48, 32],
    massFactor: 0.58,
    decelMult: 1.12,
    fadeBase: 82,
  },
  carbon_carbon: {
    id: 'carbon_carbon',
    labelPt: 'Carbono-Carbono + Pinça Titânio',
    labelEn: 'Carbon-Carbon + Titanium Caliper',
    notePt: 'Especificação F1/Prototipo · massa mínima e travagem extrema',
    noteEn: 'F1/Prototype spec · featherweight unsprung mass & extreme bite',
    color: [0.16, 0.17, 0.20, 1.0],
    spec: [0.36, 24],
    massFactor: 0.42,
    decelMult: 1.18,
    fadeBase: 92,
  },
};

export const DIFF_TYPE_SPECS: Record<
  DifferentialType,
  ChassisOptionSpec<DifferentialType> & {
    baseMassKg: number;
    launchMult: number;
    lateralMult: number;
  }
> = {
  open: {
    id: 'open',
    labelPt: 'Diferencial Aberto',
    labelEn: 'Open Differential',
    notePt: 'Suave em curva lenta, perde tração quando a roda interior patina',
    noteEn: 'Smooth in tight turns but spins the unloaded inside tire under power',
    color: [0.54, 0.58, 0.64, 1.0],
    spec: [0.68, 46],
    baseMassKg: 26,
    launchMult: 0.94,
    lateralMult: 0.95,
  },
  lsd_torsen: {
    id: 'lsd_torsen',
    labelPt: 'LSD Helicoidal (Torsen)',
    labelEn: 'Helical LSD (Torsen)',
    notePt: 'Engrenagens sem-fim progressivas sem desgaste de discos',
    noteEn: 'Progressive torque-sensing gears with zero clutch wear',
    color: [0.80, 0.64, 0.28, 1.0],
    spec: [0.82, 62],
    baseMassKg: 29,
    launchMult: 1.03,
    lateralMult: 1.02,
  },
  lsd_clutch: {
    id: 'lsd_clutch',
    labelPt: 'LSD Embraiagem 2-Vias',
    labelEn: '2-Way Clutch-Pack LSD',
    notePt: 'Bloqueio mecânico agressivo em aceleração e travagem',
    noteEn: 'Aggressive mechanical lock on both throttle & trail braking',
    color: [0.88, 0.44, 0.18, 1.0],
    spec: [0.80, 58],
    baseMassKg: 31,
    launchMult: 1.08,
    lateralMult: 1.05,
  },
  e_diff: {
    id: 'e_diff',
    labelPt: 'e-Diff Vetorial Eletrónico',
    labelEn: 'Electronic Torque-Vector e-Diff',
    notePt: 'Atuadores instantâneos que otimizam entrada e saída de curva',
    noteEn: 'Instant active lock maximizing corner turn-in & exit traction',
    color: [0.22, 0.78, 0.74, 1.0],
    spec: [0.88, 70],
    baseMassKg: 34,
    launchMult: 1.11,
    lateralMult: 1.08,
  },
  spool_locked: {
    id: 'spool_locked',
    labelPt: 'Bloqueio Total (Spool / Drag)',
    labelEn: 'Locked Spool (Drag / Drift)',
    notePt: 'Eixo 100% solidário: máximo lançamento em linha reta, subviragem em curva',
    noteEn: '100% locked axle: peak straight-line launch, stiff tight cornering',
    color: [0.85, 0.22, 0.22, 1.0],
    spec: [0.76, 54],
    baseMassKg: 22,
    launchMult: 1.13,
    lateralMult: 0.94,
  },
};

export const DIFF_MATERIAL_SPECS: Record<
  DifferentialMaterial,
  ChassisOptionSpec<DifferentialMaterial> & { massFactor: number; effBonusPct: number }
> = {
  nodular_iron: {
    id: 'nodular_iron',
    labelPt: 'Ferro Nodular Fundido',
    labelEn: 'Nodular Cast Iron',
    notePt: 'Carcaça rígida silenciosa, peso tradicional',
    noteEn: 'Rigid, quiet housing with conventional cast weight',
    color: [0.34, 0.37, 0.42, 1.0],
    spec: [0.46, 30],
    massFactor: 1.0,
    effBonusPct: 0,
  },
  forged_steel_4340: {
    id: 'forged_steel_4340',
    labelPt: 'Aço Forjado 4340',
    labelEn: '4340 Forged Steel',
    notePt: 'Coroa e pinhão tratados para suportar binários de competição',
    noteEn: 'Heat-treated ring & pinion built for extreme shock loads',
    color: [0.64, 0.69, 0.76, 1.0],
    spec: [0.80, 62],
    massFactor: 0.90,
    effBonusPct: 0.4,
  },
  billet_alu_6061: {
    id: 'billet_alu_6061',
    labelPt: 'Alumínio Billet 6061-T6',
    labelEn: '6061-T6 Billet Aluminum',
    notePt: 'Carcaça maquinada CNC com aletas térmicas e menor peso',
    noteEn: 'CNC finned billet case saving weight & cooling diff oil faster',
    color: [0.78, 0.84, 0.92, 1.0],
    spec: [0.88, 74],
    massFactor: 0.68,
    effBonusPct: 0.7,
  },
  titanium_6al4v: {
    id: 'titanium_6al4v',
    labelPt: 'Titânio Ti-6Al-4V',
    labelEn: 'Ti-6Al-4V Titanium',
    notePt: 'Carcaça e semi-carretos em titânio aeroespacial ultraleve',
    noteEn: 'Aerospace-grade ultra-light titanium carrier & gears',
    color: [0.72, 0.67, 0.58, 1.0],
    spec: [0.90, 76],
    massFactor: 0.54,
    effBonusPct: 1.1,
  },
};

export const SUSPENSION_TYPE_SPECS: Record<
  SuspensionType,
  ChassisOptionSpec<SuspensionType> & {
    baseMassKg: number;
    rideHeightMm: number;
    lateralMult: number;
    brakeStabilityMult: number;
    springColor: [number, number, number, number];
  }
> = {
  oem_comfort: {
    id: 'oem_comfort',
    labelPt: 'Conforto OEM (MacPherson)',
    labelEn: 'OEM Comfort (MacPherson)',
    notePt: 'Curso longo e macio, mais inclinação da carroçaria em apoio',
    noteEn: 'Plush long travel with higher body roll under hard cornering',
    color: [0.42, 0.46, 0.52, 1.0],
    spec: [0.58, 36],
    baseMassKg: 48,
    rideHeightMm: 12,
    lateralMult: 0.94,
    brakeStabilityMult: 0.95,
    springColor: [0.18, 0.20, 0.24, 1.0],
  },
  sport_progressive: {
    id: 'sport_progressive',
    labelPt: 'Desportiva (Molas Progressivas)',
    labelEn: 'Sport Progressive Springs',
    notePt: 'Rebaixamento equilibrado (-15 mm) para estrada e pista ocasional',
    noteEn: 'Balanced -15 mm drop for spirited road & occasional track days',
    color: [0.22, 0.56, 0.88, 1.0],
    spec: [0.74, 52],
    baseMassKg: 44,
    rideHeightMm: -15,
    lateralMult: 1.0,
    brakeStabilityMult: 1.0,
    springColor: [0.16, 0.52, 0.92, 1.0],
  },
  coilover_2way: {
    id: 'coilover_2way',
    labelPt: 'Coilovers Ajustáveis (2-Vias)',
    labelEn: '2-Way Adjustable Coilovers',
    notePt: 'Compressão e extensão independentes, controlo preciso de transferência',
    noteEn: 'Independent bump/rebound damping & sharp weight-transfer control',
    color: [0.92, 0.56, 0.14, 1.0],
    spec: [0.84, 66],
    baseMassKg: 38,
    rideHeightMm: -28,
    lateralMult: 1.07,
    brakeStabilityMult: 1.05,
    springColor: [0.96, 0.62, 0.14, 1.0],
  },
  pushrod_track: {
    id: 'pushrod_track',
    labelPt: 'Pushrod / Duplo Triângulo Pista',
    labelEn: 'Track Pushrod Double-Wishbone',
    notePt: 'Geometria fixa sem mergulho, máxima carga lateral e aero estável',
    noteEn: 'Anti-dive geometry & inboard dampers for peak lateral G stability',
    color: [0.18, 0.84, 0.72, 1.0],
    spec: [0.88, 72],
    baseMassKg: 34,
    rideHeightMm: -38,
    lateralMult: 1.13,
    brakeStabilityMult: 1.10,
    springColor: [0.14, 0.82, 0.72, 1.0],
  },
  inboard_mag_pushrod: {
    id: 'inboard_mag_pushrod',
    labelPt: 'Pushrod Magnético Inboard',
    labelEn: 'Inboard Magnetic Pushrod',
    notePt: 'Amortecedores magneto-reológicos horizontais inboard · zero mergulho e resposta em milissegundos',
    noteEn: 'Horizontal inboard magnetorheological pushrod dampers · millisecond active damping & near-zero unsprung weight',
    color: [0.16, 0.86, 0.96, 1.0],
    spec: [0.92, 78],
    baseMassKg: 36,
    rideHeightMm: -24,
    lateralMult: 1.12,
    brakeStabilityMult: 1.12,
    springColor: [0.16, 0.86, 0.96, 1.0],
  },
  air_adaptive: {
    id: 'air_adaptive',
    labelPt: 'Pneumática Regulável em Altura (Air)',
    labelEn: 'Height-Adjustable Pneumatic',
    notePt: 'Altura regulável eletronicamente com fole pneumático e nivelamento ativo por eixo',
    noteEn: 'Electronically height-adjustable pneumatic bellows with active leveling per axle',
    color: [0.58, 0.44, 0.92, 1.0],
    spec: [0.78, 56],
    baseMassKg: 54,
    rideHeightMm: -20,
    lateralMult: 1.04,
    brakeStabilityMult: 1.03,
    springColor: [0.46, 0.34, 0.82, 1.0],
  },
};

export const SUSPENSION_MATERIAL_SPECS: Record<
  SuspensionMaterial,
  ChassisOptionSpec<SuspensionMaterial> & { massFactor: number; stiffnessGripBonus: number }
> = {
  stamped_steel: {
    id: 'stamped_steel',
    labelPt: 'Aço Estampado',
    labelEn: 'Stamped Steel',
    notePt: 'Resistente a impactos, massa não suspensa elevada',
    noteEn: 'Impact-tolerant OEM arms with higher unsprung weight',
    color: [0.36, 0.39, 0.44, 1.0],
    spec: [0.50, 32],
    massFactor: 1.0,
    stiffnessGripBonus: 0,
  },
  forged_alu: {
    id: 'forged_alu',
    labelPt: 'Alumínio Forjado',
    labelEn: 'Forged Aluminum',
    notePt: 'Triângulos maquinados que melhoram leitura do asfalto',
    noteEn: 'Machined forged wishbones sharpening tire contact response',
    color: [0.78, 0.82, 0.88, 1.0],
    spec: [0.84, 68],
    massFactor: 0.72,
    stiffnessGripBonus: 0.025,
  },
  light_titanium: {
    id: 'light_titanium',
    labelPt: 'Titânio & Molas Helicoide Leve',
    labelEn: 'Titanium & Lightweight Coils',
    notePt: 'Molas de baixa massa não suspensa com rigidez constante',
    noteEn: 'Ultra-low unsprung spring mass with high fatigue resilience',
    color: [0.76, 0.70, 0.60, 1.0],
    spec: [0.88, 74],
    massFactor: 0.56,
    stiffnessGripBonus: 0.045,
  },
  carbon_composite: {
    id: 'carbon_composite',
    labelPt: 'Fibra de Carbono Aero',
    labelEn: 'Aero Carbon Composite',
    notePt: 'Braços aerodinâmicos de flexão zero ao nível GT3/LMP',
    noteEn: 'Zero-deflection GT3/LMP aero wishbones & minimal unsprung mass',
    color: [0.16, 0.18, 0.21, 1.0],
    spec: [0.44, 30],
    massFactor: 0.40,
    stiffnessGripBonus: 0.065,
  },
};

export function sanitizeChassisConfig(raw: Partial<ChassisConfig> | null | undefined): ChassisConfig {
  const src = raw || {};
  const suspType =
    src.suspension_type && src.suspension_type in SUSPENSION_TYPE_SPECS
      ? src.suspension_type
      : DEFAULT_CHASSIS_CONFIG.suspension_type;
  const suspension_front_type =
    src.suspension_front_type && src.suspension_front_type in SUSPENSION_TYPE_SPECS
      ? src.suspension_front_type
      : suspType;
  const suspension_rear_type =
    src.suspension_rear_type && src.suspension_rear_type in SUSPENSION_TYPE_SPECS
      ? src.suspension_rear_type
      : suspType;
  const engPos =
    src.engine_position && src.engine_position in ENGINE_POSITION_SPECS
      ? src.engine_position
      : DEFAULT_CHASSIS_CONFIG.engine_position;
  const rawBalance = Number(src.weight_balance_front_pct);
  const weight_balance_front_pct = Number.isFinite(rawBalance)
    ? Math.max(35, Math.min(70, Math.round(rawBalance)))
    : ENGINE_POSITION_SPECS[engPos].defaultFrontPct;
  const rawHeight = Number(src.ride_height_mm);
  const ride_height_mm = Number.isFinite(rawHeight)
    ? Math.max(-50, Math.min(50, Math.round(rawHeight)))
    : SUSPENSION_TYPE_SPECS[suspType].rideHeightMm;
  const brakeType =
    src.brake_type && src.brake_type in BRAKE_TYPE_SPECS
      ? src.brake_type
      : DEFAULT_CHASSIS_CONFIG.brake_type;
  const validPistons: BrakePistonCount[] = [1, 2, 4, 6, 8, 10];
  const legacyPistons = Number((src as { brake_pistons?: unknown }).brake_pistons) as BrakePistonCount;
  const rawFrontPistons = Number(src.brake_front_pistons ?? legacyPistons) as BrakePistonCount;
  const brake_front_pistons: BrakePistonCount = validPistons.includes(rawFrontPistons)
    ? rawFrontPistons
    : DEFAULT_CHASSIS_CONFIG.brake_front_pistons;
  const rawRearPistons = Number(src.brake_rear_pistons ?? legacyPistons) as BrakePistonCount;
  const brake_rear_pistons: BrakePistonCount = validPistons.includes(rawRearPistons)
    ? rawRearPistons
    : DEFAULT_CHASSIS_CONFIG.brake_rear_pistons;
  const legacySize = Number((src as { brake_size_mm?: unknown }).brake_size_mm);
  const rawFrontBrake = Number(src.brake_front_size_mm ?? legacySize);
  const brake_front_size_mm = Number.isFinite(rawFrontBrake)
    ? Math.max(260, Math.min(440, Math.round(rawFrontBrake / 5) * 5))
    : DEFAULT_CHASSIS_CONFIG.brake_front_size_mm;
  const rawRearBrake = Number(src.brake_rear_size_mm ?? (Number.isFinite(legacySize) ? legacySize - 20 : NaN));
  const brake_rear_size_mm = Number.isFinite(rawRearBrake)
    ? Math.max(240, Math.min(420, Math.round(rawRearBrake / 5) * 5))
    : DEFAULT_CHASSIS_CONFIG.brake_rear_size_mm;
  const rawWb = Number(src.wheelbase_mm);
  const wheelbase_mm = Number.isFinite(rawWb)
    ? Math.max(2000, Math.min(6000, Math.round(rawWb / 10) * 10))
    : DEFAULT_CHASSIS_CONFIG.wheelbase_mm;
  const rawTw = Number(src.track_width_mm);
  const track_width_mm = Number.isFinite(rawTw)
    ? Math.max(1200, Math.min(3000, Math.round(rawTw / 10) * 10))
    : DEFAULT_CHASSIS_CONFIG.track_width_mm;
  const rawLen = Number(src.vehicle_length_mm);
  const vehicle_length_mm = Number.isFinite(rawLen)
    ? Math.max(3600, Math.min(6800, Math.round(rawLen / 10) * 10))
    : Math.max(3600, Math.min(6800, wheelbase_mm + 1920));
  const rawWid = Number(src.vehicle_width_mm);
  const vehicle_width_mm = Number.isFinite(rawWid)
    ? Math.max(1600, Math.min(2500, Math.round(rawWid / 10) * 10))
    : Math.max(1600, Math.min(2500, track_width_mm + 260));
  const rawBallast = Number(src.curb_ballast_kg);
  const curb_ballast_kg = Number.isFinite(rawBallast)
    ? Math.max(-250, Math.min(1200, Math.round(rawBallast / 10) * 10))
    : 0;

  const chassis_type =
    src.chassis_type && src.chassis_type in CHASSIS_BODY_TYPE_SPECS
      ? src.chassis_type
      : DEFAULT_CHASSIS_CONFIG.chassis_type;

  return {
    ...sanitizeWheels(src, chassis_type, brake_front_size_mm, brake_rear_size_mm),
    chassis_type,
    frame_type:
      // The two tubular chassis follow the engine position
      src.frame_type === 'tubular_spaceframe' || src.frame_type === 'tubular_mid'
        ? engPos === 'front' ? 'tubular_spaceframe' : 'tubular_mid'
        : src.frame_type && src.frame_type in CHASSIS_FRAME_TYPE_SPECS
          ? src.frame_type
          : DEFAULT_CHASSIS_CONFIG.frame_type,
    chassis_material:
      src.chassis_material && src.chassis_material in CHASSIS_MATERIAL_SPECS
        ? src.chassis_material
        : DEFAULT_CHASSIS_CONFIG.chassis_material,
    drivetrain_type:
      src.drivetrain_type && src.drivetrain_type in DRIVETRAIN_TYPE_SPECS
        ? src.drivetrain_type
        : DEFAULT_CHASSIS_CONFIG.drivetrain_type,
    drivetrain_material:
      src.drivetrain_material && src.drivetrain_material in DRIVETRAIN_MATERIAL_SPECS
        ? src.drivetrain_material
        : DEFAULT_CHASSIS_CONFIG.drivetrain_material,
    brake_type: brakeType,
    brake_material:
      src.brake_material && src.brake_material in BRAKE_MATERIAL_SPECS
        ? src.brake_material
        : DEFAULT_CHASSIS_CONFIG.brake_material,
    brake_front_pistons,
    brake_rear_pistons,
    brake_front_size_mm,
    brake_rear_size_mm,
    diff_type:
      src.diff_type && src.diff_type in DIFF_TYPE_SPECS
        ? src.diff_type
        : DEFAULT_CHASSIS_CONFIG.diff_type,
    diff_material:
      src.diff_material && src.diff_material in DIFF_MATERIAL_SPECS
        ? src.diff_material
        : DEFAULT_CHASSIS_CONFIG.diff_material,
    suspension_type: suspension_front_type,
    suspension_front_type,
    suspension_rear_type,
    suspension_material:
      src.suspension_material && src.suspension_material in SUSPENSION_MATERIAL_SPECS
        ? src.suspension_material
        : DEFAULT_CHASSIS_CONFIG.suspension_material,
    engine_position: engPos,
    weight_balance_front_pct,
    ride_height_mm,
    wheelbase_mm,
    track_width_mm,
    vehicle_length_mm,
    vehicle_width_mm,
    curb_ballast_kg,
  };
}

export function getOptionLabel<T extends string>(
  spec: ChassisOptionSpec<T>,
  lang: AppLang
): string {
  return lang === 'en' ? spec.labelEn : spec.labelPt;
}

const BASELINE_BODY_FRAME_KG = 980; // Default unibody_coupe (980) + perimeter_rails (1.0) + mild_steel (1.0)
const BASELINE_TOTAL_MASS_KG = 42 + 48 + 29 + 44; // Default RWD + carbon steel + vented iron + torsen + sport steel = 163 kg
const BASELINE_UNSPRUNG_KG = 48 + 44 * 0.55; // 72.2 kg

export function computeChassisMetrics(cfgInput: ChassisConfig): ChassisMetrics {
  const cfg = sanitizeChassisConfig(cfgInput);
  const bodySpec = CHASSIS_BODY_TYPE_SPECS[cfg.chassis_type];
  const frameSpec = CHASSIS_FRAME_TYPE_SPECS[cfg.frame_type];
  const bodyMatSpec = CHASSIS_MATERIAL_SPECS[cfg.chassis_material];
  const dtType = DRIVETRAIN_TYPE_SPECS[cfg.drivetrain_type];
  const dtMat = DRIVETRAIN_MATERIAL_SPECS[cfg.drivetrain_material];
  const brType = BRAKE_TYPE_SPECS[cfg.brake_type];
  const brMat = BRAKE_MATERIAL_SPECS[cfg.brake_material];
  const dfType = DIFF_TYPE_SPECS[cfg.diff_type];
  const dfMat = DIFF_MATERIAL_SPECS[cfg.diff_material];
  const suFront = SUSPENSION_TYPE_SPECS[cfg.suspension_front_type || cfg.suspension_type];
  const suRear = SUSPENSION_TYPE_SPECS[cfg.suspension_rear_type || cfg.suspension_type];
  const suMat = SUSPENSION_MATERIAL_SPECS[cfg.suspension_material];
  const engSpec = ENGINE_POSITION_SPECS[cfg.engine_position];
  const wheels = computeWheelEffects(cfg);

  const suBaseMassKg = suFront.baseMassKg * 0.52 + suRear.baseMassKg * 0.48;
  const suLateralMult = suFront.lateralMult * 0.54 + suRear.lateralMult * 0.46;
  const suBrakeStabMult = suFront.brakeStabilityMult * 0.65 + suRear.brakeStabilityMult * 0.35;

  const frontPistonSpec =
    BRAKE_PISTON_OPTIONS.find((p) => p.count === cfg.brake_front_pistons) || BRAKE_PISTON_OPTIONS[2];
  const rearPistonSpec =
    BRAKE_PISTON_OPTIONS.find((p) => p.count === cfg.brake_rear_pistons) || BRAKE_PISTON_OPTIONS[2];
  const pistonMassDeltaKg =
    frontPistonSpec.massDeltaKg * 0.55 + rearPistonSpec.massDeltaKg * 0.45;
  const pistonDecelMult =
    frontPistonSpec.decelMult * 0.62 + rearPistonSpec.decelMult * 0.38;
  const pistonFadeBonus =
    frontPistonSpec.fadeBonus * 0.62 + rearPistonSpec.fadeBonus * 0.38;
  const avgBrakeSizeMm = cfg.brake_front_size_mm * 0.62 + cfg.brake_rear_size_mm * 0.38;
  const brakeSizeScale = avgBrakeSizeMm / 312.4;
  const drivetrainMass = Math.round(dtType.baseMassKg * dtMat.massFactor * 10) / 10;
  const brakesMass =
    Math.round(
      (brType.baseMassKg * brMat.massFactor * Math.pow(brakeSizeScale, 1.35) +
        pistonMassDeltaKg) *
        10
    ) / 10;
  const diffMass = Math.round(dfType.baseMassKg * dfMat.massFactor * 10) / 10;
  const suspensionMass = Math.round(suBaseMassKg * suMat.massFactor * 10) / 10;

  const totalMass = drivetrainMass + brakesMass + diffMass + suspensionMass;
  const unsprungMass = brakesMass + suspensionMass * 0.55;
  const lenMm = cfg.vehicle_length_mm ?? 4620;
  const widMm = cfg.vehicle_width_mm ?? 1880;
  const ballastKg = cfg.curb_ballast_kg ?? 0;
  const frameDimensionDeltaKg =
    (cfg.wheelbase_mm - 2700) * 0.04 +
    (cfg.track_width_mm - 1620) * 0.03 +
    (lenMm - 4620) * 0.11 +
    (widMm - 1880) * 0.15;
  const chassisBodyMassKg =
    Math.round(
      Math.max(
        180,
        bodySpec.baseMassKg * frameSpec.massMult * bodyMatSpec.massMult +
          frameDimensionDeltaKg +
          ballastKg
      ) * 10
    ) / 10;
  // The body mass already includes the stock wheels, so only the difference counts
  const chassisTotalMassKg = Math.round((chassisBodyMassKg + totalMass + wheels.massDeltaKg) * 10) / 10;

  const bodyDeltaKg = chassisBodyMassKg - BASELINE_BODY_FRAME_KG;
  const totalWeightDeltaKg =
    Math.round((totalMass - BASELINE_TOTAL_MASS_KG + bodyDeltaKg + wheels.massDeltaKg) * 10) / 10;
  const unsprungWeightDeltaKg =
    Math.round((unsprungMass - BASELINE_UNSPRUNG_KG + wheels.massDeltaKg) * 10) / 10;

  const trackWidthBonus = (cfg.track_width_mm - 1620) * 0.00018;
  const wheelbaseStability = (cfg.wheelbase_mm - 2700) * -0.00004;
  const rigidityBonus =
    bodySpec.rigidityBonus + frameSpec.rigidityBonus + bodyMatSpec.rigidityBonus;
  const lightnessAgilityBonus = Math.max(-0.04, Math.min(0.055, -bodyDeltaKg * 0.00008));

  const drivetrainLossPct = Math.max(
    4.5,
    Math.min(
      22,
      Math.round((dtType.lossPct + dtMat.lossDeltaPct - dfMat.effBonusPct) * 10) / 10
    )
  );
  const drivetrainEfficiency = Math.round((1 - drivetrainLossPct / 100) * 1000) / 1000;

  const frontFrac = cfg.weight_balance_front_pct / 100;
  const rearFrac = 1 - frontFrac;
  const balanceIdealPenalty = Math.abs(frontFrac - 0.5) * 0.16; // 50/50 maximizes cornering neutrality
  const driveWeightBias =
    cfg.drivetrain_type === 'FWD'
      ? (frontFrac - 0.52) * 0.35
      : cfg.drivetrain_type === 'RWD'
        ? (rearFrac - 0.46) * 0.32
        : (0.04 - Math.abs(frontFrac - 0.5) * 0.12);
  const cgHeightBonus = Math.max(-0.04, Math.min(0.035, (-15 - cfg.ride_height_mm) * 0.0008));

  const launchGripMult =
    Math.round(
      dtType.launchMult *
        dfType.launchMult *
        (1 + suMat.stiffnessGripBonus * 0.45 + driveWeightBias + rigidityBonus * 0.25) *
        wheels.launch *
        1000
    ) / 1000;

  const unsprungGripBonus = Math.max(-0.04, Math.min(0.06, -unsprungWeightDeltaKg * 0.0011));
  const lateralGripMult =
    Math.round(
      dtType.lateralMult *
        dfType.lateralMult *
        suLateralMult *
        (1 +
          suMat.stiffnessGripBonus +
          unsprungGripBonus +
          engSpec.polarAgilityBonus +
          cgHeightBonus +
          trackWidthBonus +
          wheelbaseStability +
          rigidityBonus +
          lightnessAgilityBonus -
          balanceIdealPenalty) *
        wheels.lateral *
        1000
    ) / 1000;

  const brakeSizeDecelMult = 1 + (avgBrakeSizeMm - 312.4) * 0.0008;
  const rawBrakeG =
    1.04 *
    brType.decelMult *
    brMat.decelMult *
    pistonDecelMult *
    brakeSizeDecelMult *
    suBrakeStabMult *
    wheels.brake *
    (1 + unsprungGripBonus * 0.4 + cgHeightBonus * 0.45 - Math.abs(frontFrac - 0.52) * 0.08);
  // Grippier tyres than stock lift the ceiling with them, up to 2.2 G
  const maxBrakeG = Math.min(2.2, 1.92 * Math.max(1, wheels.brake));
  const brakeDecelG = Math.round(Math.max(0.82, Math.min(maxBrakeG, rawBrakeG)) * 100) / 100;

  // 100 km/h = 27.778 m/s -> d = v^2 / (2 * a) + ~4.2m reaction/ramp distance
  const vMs = 100 / 3.6;
  const brakeDistance100To0M =
    Math.round(((vMs * vMs) / (2 * brakeDecelG * 9.81) + 4.2) * 10) / 10;

  const thermalFadeResistancePct = Math.min(
    99,
    Math.max(
      25,
      Math.round(
        brMat.fadeBase +
          brType.fadeBonus * 0.45 +
          pistonFadeBonus * 0.5 +
          (avgBrakeSizeMm - 312.4) * 0.08 +
          wheels.fadeBonusPct
      )
    )
  );

  const scoreRaw =
    50 +
    (launchGripMult - 1) * 45 +
    (lateralGripMult - 1) * 95 +
    (brakeDecelG - 1.04) * 32 +
    (thermalFadeResistancePct - 60) * 0.18 +
    rigidityBonus * 75 -
    totalWeightDeltaKg * 0.025;
  const chassisScore = Math.max(25, Math.min(99, Math.round(scoreRaw)));

  return {
    chassisBodyMassKg,
    chassisTotalMassKg,
    totalWeightDeltaKg,
    unsprungWeightDeltaKg,
    drivetrainLossPct,
    drivetrainEfficiency,
    launchGripMult,
    lateralGripMult,
    tireGripMult: wheels.lateral,
    brakeDecelG,
    brakeDistance100To0M,
    thermalFadeResistancePct,
    rideHeightDeltaMm: cfg.ride_height_mm,
    chassisScore,
    componentMassKg: {
      bodyFrame: chassisBodyMassKg,
      drivetrain: drivetrainMass,
      brakes: brakesMass,
      diff: diffMass,
      suspension: suspensionMass,
      wheels: Math.round(wheels.totalMassKg * 10) / 10,
    },
  };
}

export interface ChassisEngineDims {
  fmt: string;
  cylCount: number;
  banks: number;
  perBank: number;
  scaleToBay: number;
  cylRadius: number;
  cylPitchX: number;
  blockLenX: number;
  blockWidthZ: number;
  crankH: number;
  deckH: number;
  gearboxLenX: number;
  gearboxRadius: number;
  flywheelRadius: number;
  pulleyRadius: number;
  totalLenX: number;
}

/**
 * Computes physical chassis-scaled 3D dimensions for an engine + gearbox from bore, stroke, layout, and speed count.
 * Chassis wheelbase 2700 mm maps to 3.10 scene units; powertrain CAD uses 0.00124 units/mm so cylinder banks,
 * valvetrain height, and longitudinal gearboxes match real automotive engine-bay proportions.
 */
export function computeChassisEngineDims(
  ic: Partial<IceConfig> | null | undefined,
  maxBayLen = 1.65
): ChassisEngineDims {
  const CHASSIS_UNITS_PER_MM = 0.00124;
  const fmt = ic?.formato || 'I';
  const rawCyl = Math.round(Number(ic?.cilindros) || 4);
  const cylCount = Math.max(1, Math.min(16, rawCyl));
  const rawBore = Math.max(25, Math.min(1000, Number(ic?.bore) || 82));
  const rawStroke = Math.max(25, Math.min(1000, Number(ic?.stroke) || 84));
  // 1:1 true automotive scale up to 145 mm; smooth sublinear growth for oversized industrial/marine bores
  const effBore = rawBore <= 145 ? rawBore : 145 + (rawBore - 145) * 0.24;
  const effStroke = rawStroke <= 145 ? rawStroke : 145 + (rawStroke - 145) * 0.24;

  const boreUnit = effBore * CHASSIS_UNITS_PER_MM;
  const strokeUnit = effStroke * CHASSIS_UNITS_PER_MM;

  const banks = fmt === 'W' ? 4 : fmt === 'V' || fmt === 'VR' || fmt === 'B' ? 2 : 1;
  const perBank = fmt === 'WANKEL' ? cylCount : Math.max(1, Math.ceil(cylCount / banks));

  const rawPitch = Math.max(0.105, boreUnit * 1.28);
  const rawCylR = Math.max(0.050, Math.min(0.155, boreUnit * 0.56));
  const rawDeckH = Math.max(0.175, Math.min(0.42, strokeUnit * 1.95));
  const rawCrankH = Math.max(0.19, Math.min(0.39, strokeUnit * 1.85 + boreUnit * 0.48));

  let rawBlockLen =
    fmt === 'WANKEL'
      ? Math.max(0.34, cylCount * Math.max(0.12, boreUnit * 1.22) + 0.16)
      : Math.max(0.44, perBank * rawPitch + boreUnit * 0.72 + 0.08);
  if (fmt === 'V' || fmt === 'W') {
    rawBlockLen += 0.06;
  }

  const gbType = ic?.gearbox_type || 'Manual';
  const gbSpeeds = Math.max(4, Math.min(9, Math.round(Number(ic?.gearbox_speeds) || 6)));
  const rawGbLen =
    gbType === 'E-CVT'
      ? 0.48
      : 0.52 + (gbSpeeds - 4) * 0.036 + (gbType === 'Automática' || gbType === 'DCT' ? 0.05 : 0);

  const rawCombined = rawBlockLen + rawGbLen + 0.16;
  const scaleToBay = Math.max(0.68, Math.min(1.0, maxBayLen / Math.max(0.55, rawCombined)));

  const cylPitchX = rawPitch * scaleToBay;
  const cylRadius = rawCylR * scaleToBay;
  const deckH = rawDeckH * scaleToBay;
  const crankH = rawCrankH * scaleToBay;
  const blockLenX = rawBlockLen * scaleToBay;
  const gearboxLenX = rawGbLen * Math.max(0.8, scaleToBay);

  const deg = fmt === 'VR' ? 15 : fmt === 'W' ? 72 : parseFloat(ic?.v_angle || '90') || 90;
  const halfRad = (Math.min(110, Math.max(12, deg)) * 0.5 * Math.PI) / 180;
  const blockWidthZ =
    fmt === 'B'
      ? Math.max(0.52, cylRadius * 2.2 + deckH * 2.0)
      : fmt === 'V' || fmt === 'VR' || fmt === 'W'
        ? Math.max(0.28, (Math.sin(halfRad) * deckH * 1.45 + cylRadius * 2.1) * (fmt === 'W' ? 1.24 : 1.0))
        : fmt === 'WANKEL'
          ? Math.max(0.22, cylRadius * 3.1)
          : Math.max(0.22, cylRadius * 2.6 + 0.04);

  const flywheelRadius = Math.max(0.14, Math.min(0.25, crankH * 0.88));
  const gearboxRadius = Math.max(0.145, Math.min(0.23, flywheelRadius * 0.94));
  const pulleyRadius = Math.max(0.068, Math.min(0.135, crankH * 0.44));

  return {
    fmt,
    cylCount,
    banks,
    perBank,
    scaleToBay,
    cylRadius,
    cylPitchX,
    blockLenX,
    blockWidthZ,
    crankH,
    deckH,
    gearboxLenX,
    gearboxRadius,
    flywheelRadius,
    pulleyRadius,
    totalLenX: blockLenX + gearboxLenX + 0.14,
  };
}

export interface ChassisTrackDynamics {
  archetypeHint: VehicleArchetypeId;
  cdA: number;
  crr: number;
  downforceClA: number;
  muBase: number;
  brakeBaseG: number;
  wheelRadiusM: number;
  tankLiters: number;
  refWidthMm: number;
}

export const CHASSIS_BODY_TRACK_SPECS: Record<ChassisBodyType, ChassisTrackDynamics> = {
  hatch_compact: {
    archetypeHint: 'compact_hatch',
    cdA: 0.72,
    crr: 0.0115,
    downforceClA: 0.08,
    muBase: 1.08,
    brakeBaseG: 1.0,
    wheelRadiusM: 0.305,
    tankLiters: 48,
    refWidthMm: 1790,
  },
  unibody_coupe: {
    archetypeHint: 'gt',
    cdA: 0.67,
    crr: 0.0115,
    downforceClA: 0.28,
    muBase: 1.2,
    brakeBaseG: 1.08,
    wheelRadiusM: 0.325,
    tankLiters: 58,
    refWidthMm: 1880,
  },
  sedan_gt: {
    archetypeHint: 'gt',
    cdA: 0.71,
    crr: 0.0118,
    downforceClA: 0.2,
    muBase: 1.14,
    brakeBaseG: 1.04,
    wheelRadiusM: 0.33,
    tankLiters: 66,
    refWidthMm: 1890,
  },
  grand_limo: {
    archetypeHint: 'gt',
    cdA: 0.79,
    crr: 0.0124,
    downforceClA: 0.16,
    muBase: 1.08,
    brakeBaseG: 0.98,
    wheelRadiusM: 0.345,
    tankLiters: 84,
    refWidthMm: 1960,
  },
  hypercar_monocoque: {
    archetypeHint: 'hypercar',
    cdA: 0.54,
    crr: 0.0112,
    downforceClA: 0.92,
    muBase: 1.38,
    brakeBaseG: 1.24,
    wheelRadiusM: 0.335,
    tankLiters: 75,
    refWidthMm: 2010,
  },
  open_wheel_buggy: {
    archetypeHint: 'track',
    cdA: 0.72,
    crr: 0.0115,
    downforceClA: 1.08,
    muBase: 1.44,
    brakeBaseG: 1.26,
    wheelRadiusM: 0.305,
    tankLiters: 42,
    refWidthMm: 1860,
  },
  pickup_truck: {
    archetypeHint: 'offroad',
    cdA: 1.12,
    crr: 0.0155,
    downforceClA: 0.02,
    muBase: 0.94,
    brakeBaseG: 0.88,
    wheelRadiusM: 0.385,
    tankLiters: 96,
    refWidthMm: 2040,
  },
};

/**
 * Derives aerodynamic drag (CdA), downforce (ClA), rolling resistance (Crr),
 * tire grip baseline, and wheel radius from the configured chassis body, frame,
 * track/width geometry, and ride height.
 */
export function computeChassisTrackDynamics(raw: ChassisConfig): ChassisTrackDynamics {
  const cfg = sanitizeChassisConfig(raw);
  const base = CHASSIS_BODY_TRACK_SPECS[cfg.chassis_type] || CHASSIS_BODY_TRACK_SPECS.unibody_coupe;

  const refWidthMm = base.refWidthMm;
  const actualWidthMm = Math.max(1350, Math.min(2600, cfg.vehicle_width_mm ?? refWidthMm));
  const widthRatio = Math.max(0.84, Math.min(1.26, actualWidthMm / refWidthMm));
  const widthAeroFactor = 0.68 + 0.32 * widthRatio;

  const rideHeightClamped = Math.max(-45, Math.min(50, cfg.ride_height_mm));
  const rideDragFactor = 1 + rideHeightClamped * 0.0014;
  const rideDownforceFactor = 1 - rideHeightClamped * 0.0028;

  const frameAeroFactor =
    cfg.frame_type === 'monocoque_tub' || cfg.frame_type === 'spaceframe_honeycomb'
      ? 0.97
      : cfg.frame_type === 'ladder_heavy'
        ? 1.04
        : 1.0;
  const frameDownforceBonus =
    (cfg.frame_type === 'monocoque_tub' || cfg.frame_type === 'spaceframe_honeycomb') && base.downforceClA >= 0.15
      ? 0.04
      : 0;

  const wheels = computeWheelEffects(cfg);
  const cdA = Math.max(
    0.38,
    Math.round(base.cdA * widthAeroFactor * rideDragFactor * frameAeroFactor * wheels.drag * 1000) / 1000
  );
  const downforceClA = Math.max(
    0.01,
    Math.round((base.downforceClA * rideDownforceFactor + frameDownforceBonus) * 1000) / 1000
  );

  return {
    archetypeHint: base.archetypeHint,
    cdA,
    crr: base.crr * wheels.crr,
    downforceClA,
    muBase: base.muBase,
    brakeBaseG: base.brakeBaseG,
    wheelRadiusM: base.wheelRadiusM * wheels.radiusRatio,
    tankLiters: base.tankLiters,
    refWidthMm: base.refWidthMm,
  };
}

export const SIM_PHYSICS_PRESETS: Record<SimPhysicsMode, SimPhysicsFlags> = {
  realistic: {
    aeroDrag: true,
    aeroAppendages: true,
    wheelRolling: true,
    tireGripLimit: true,
    drivetrainLosses: true,
    rotationalInertia: true,
    engineBraking: true,
    dynoRollers: true,
    brakeFade: true,
  },
  free_dyno: {
    aeroDrag: false,
    aeroAppendages: false,
    wheelRolling: false,
    tireGripLimit: false,
    drivetrainLosses: true,
    rotationalInertia: true,
    engineBraking: true,
    dynoRollers: true,
    brakeFade: false,
  },
  vacuum: {
    aeroDrag: false,
    aeroAppendages: false,
    wheelRolling: false,
    tireGripLimit: false,
    drivetrainLosses: false,
    rotationalInertia: false,
    engineBraking: false,
    dynoRollers: false,
    brakeFade: false,
  },
};

export function resolveSimPhysicsFlags(mode?: SimPhysicsMode): SimPhysicsFlags {
  return SIM_PHYSICS_PRESETS[mode || 'realistic'] || SIM_PHYSICS_PRESETS.realistic;
}

/**
 * Computes longitudinal resistive force (N) from aerodynamic drag,
 * downforce-induced appendage drag, and speed-loaded tire rolling resistance.
 * Optional `flags` toggle individual physical forces (defaults to full realistic).
 */
export function computeVehicleDragForceN(params: {
  massKg: number;
  cdA: number;
  crr: number;
  speedMs: number;
  downforceClA?: number;
  flags?: Partial<SimPhysicsFlags>;
}): number {
  const g = 9.81;
  const v = Math.max(0, params.speedMs);
  const f = params.flags
    ? { ...SIM_PHYSICS_PRESETS.realistic, ...params.flags }
    : SIM_PHYSICS_PRESETS.realistic;
  const clA = f.aeroAppendages ? Math.max(0, params.downforceClA ?? 0) : 0;
  const dynPressure = 0.5 * 1.225 * v * v;
  const bodyAeroN = f.aeroDrag ? dynPressure * Math.max(0.3, params.cdA) : 0;
  const appendageAeroN = f.aeroAppendages ? dynPressure * (clA * 0.16) : 0;
  const normalLoadN = Math.max(100, params.massKg) * g + dynPressure * clA;
  // Tire hysteresis rises noticeably past 250 km/h (69.44 m/s)
  const highSpeedTireTerm = v > 69.44 ? 0.00016 * (v - 69.44) * (v - 69.44) : 0;
  const rollingN = f.wheelRolling
    ? normalLoadN * Math.max(0.004, params.crr) * (1 + 0.00012 * v * v + highSpeedTireTerm)
    : 0;
  return bodyAeroN + appendageAeroN + rollingN;
}

/**
 * Effective linear inertial mass (kg) accounting for rotating wheel, drivetrain,
 * and flywheel inertia scaled through the active gear ratio.
 */
export function computeEffectiveInertialMassKg(
  massKg: number,
  totalDriveRatio: number,
  unsprungWeightDeltaKg = 0
): number {
  const m = Math.max(40, massKg);
  const clampedRatio = Math.max(0, Math.min(20, totalDriveRatio));
  const unsprungAdjust = Math.max(-0.012, Math.min(0.012, unsprungWeightDeltaKg * 0.00025));
  const inertiaAdd = Math.max(0.015, Math.min(0.095, 0.028 + 0.0018 * clampedRatio + unsprungAdjust));
  return m * (1 + inertiaAdd);
}

/** The car accelerates this many times faster than a real one, so that top gear is not a long wait. */
const REV_PACE = 3;

/**
 * How fast the revs climb (rpm per second) while the engine pulls a car in gear. It depends on the
 * ratio, not on the gear number, so it holds for any gearbox: twice as tall climbs four times slower.
 * Used by the engine garage, which has no dyno rollers to turn.
 */
export function computeInGearRevRate(p: {
  torqueNm: number;
  rpm: number;
  /** Gear ratio times final drive. */
  driveRatio: number;
  rotInertia: number;
  peakPowerKw: number;
  vehicleMassKg: number;
  efficiency: number;
  dyn: ChassisTrackDynamics;
  physicsMode?: SimPhysicsMode;
}): number {
  const flags = resolveSimPhysicsFlags(p.physicsMode);
  // A small engine pulls something lighter than a car, such as a motorbike
  const massKg = Math.min(p.vehicleMassKg, Math.max(40, p.peakPowerKw * 20));
  const turnsPerMetre = p.driveRatio / (2 * Math.PI * p.dyn.wheelRadiusM);
  const eff = flags.drivetrainLosses ? p.efficiency : 1.0;
  const driveN = (p.torqueNm * p.driveRatio * eff) / p.dyn.wheelRadiusM;
  const speedMs = p.rpm / 60 / turnsPerMetre;
  const dragN = computeVehicleDragForceN({
    ...p.dyn,
    massKg,
    cdA: p.dyn.cdA * Math.sqrt(massKg / p.vehicleMassKg),
    speedMs,
    flags,
  });
  // In realistic mode the car genuinely hits its aerodynamic top-speed wall;
  // in free_dyno / vacuum aero & rolling drag are off so every gear pulls cleanly to redline.
  const netN = flags.aeroDrag ? Math.max(0, driveN - dragN) : Math.max(driveN * 0.15, driveN - dragN);
  const inertiaKg = flags.rotationalInertia
    ? massKg + p.rotInertia * (p.driveRatio / p.dyn.wheelRadiusM) ** 2
    : massKg;
  return (netN / inertiaKg) * 60 * turnsPerMetre * REV_PACE;
}
