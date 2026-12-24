import type { TrackCarSpec } from './trackSim';
import type { FineTunerGoal, IceConfig, VehicleArchetypeId } from '../types/powertrain';

export interface EngineEasterEgg {
  id: string;
  triggerLabel: string;
  carName: string;
  engineCode: string;
  archetypeId: VehicleArchetypeId;
  goal: FineTunerGoal;
  weightT: number;
  /** Set when the car is nothing like its archetype. */
  carSpec?: TrackCarSpec;
  storyPt: string;
  storyEn: string;
  cluePt: string;
  clueEn: string;
  featuredOnBoard?: boolean;
  config: Partial<IceConfig>;
  aliases: string[];
}

export const ENGINE_EASTER_EGGS: EngineEasterEgg[] = [
  {
    id: 'freedom_v8',
    triggerLabel: 'Freedom V8',
    carName: 'Dodge Challenger SRT Demon / Demon 170',
    engineCode: '6.2L Supercharged HEMI V8',
    archetypeId: 'gt',
    goal: 'performance',
    weightT: 1.9,
    storyPt: 'Força bruta americana no estado puro! Um V8 HEMI 6.2L com supercompressor de 1.5 bar a beber E85, projetado para arrancar o asfalto na reta de 1/4 de milha com binário instantâneo.',
    storyEn: 'Pure American muscle unleashed! A 6.2L supercharged HEMI V8 running 1.5 bar of boost on E85, engineered to twist the chassis and devour the quarter-mile with instant low-end torque.',
    cluePt: 'Liberdade americana em estado bruto: oito cilindros, um compressor voraz e sede insaciável de etanol.',
    clueEn: 'Raw American freedom: eight cylinders, a ravenous supercharger, and an unquenchable thirst for ethanol.',
    featuredOnBoard: true,
    aliases: ['freedom v8', 'freedomv8'],
    config: {
      formato: 'V',
      v_angle: '90',
      v8_sound: 'Americano',
      cilindros: 8,
      bore: 104,
      stroke: 91,
      ciclo: '4T',
      camshaft: 'OHV',
      valve_type: 'Molas',
      num_valvulas: 2,
      material: 'Ferro Fundido',
      piston_material: 'Forged',
      admissao: 'Supercompressor',
      boost_control: 'bypass_sc',
      sc_bar: 1.5,
      turbo_bar: 0,
      intake_type: 'Plenum OEM',
      intake_material: 'Alumínio Fundido',
      fuel_system: 'Injeção',
      combustivel: 'Etanol (E85)',
      compression_ratio: 9.5,
      max_rpm: 6500,
      flywheel: 'Monomassa Aço',
      damper: 'ATI Super Damper',
      gearbox_type: 'Automática',
      gearbox_speeds: 8,
      clutch_type: 'Conversor de Binário',
      final_drive: 3.09,
      gear_ratios: [4.71, 3.14, 2.11, 1.67, 1.29, 1.0, 0.84, 0.67],
      exhaust_type: 'Sport Cat-Back',
      exhaust_muffler: 'Twin-Chamber Muscle',
      exhaust_tips: 'Dupla',
      exhaust_junction: 'H-Pipe',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'koenigsegg_50_tt_v8',
    triggerLabel: 'Odin V8',
    carName: 'Koenigsegg Jesko / Agera RS',
    engineCode: '5.0L Twin-Turbo Flat-Plane V8 (DOHC)',
    archetypeId: 'supercar',
    goal: 'performance',
    weightT: 1.4,
    storyPt: 'Engenharia sueca levada ao extremo: um V8 flat-plane de 5.0L biturbo em alumínio billet, distribuição DOHC de 4 válvulas por cilindro e turbos paralelos a 1.7 bar que gritam até às 8500 RPM a beber E85.',
    storyEn: 'Swedish engineering pushed to the limit: a 5.0L billet-aluminum twin-turbo flat-plane V8 with DOHC 4-valve heads and parallel turbos at 1.7 bar screaming to 8500 RPM on E85.',
    cluePt: 'O pai dos deuses nórdicos forjado em alumínio sueco: cambota plana, dois turbos e fúria até às 8500 RPM.',
    clueEn: 'The all-father of Norse gods forged in Swedish billet: flat-plane crank, twin turbos, and fury to 8500 RPM.',
    aliases: ['odin v8', 'odinv8'],
    config: {
      formato: 'V',
      v_angle: '90',
      v8_sound: 'Americano',
      cilindros: 8,
      bore: 92,
      stroke: 95,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'VVT',
      num_valvulas: 4,
      material: 'Alumínio Billet',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Paralelo',
      turbo_bar: 1.7,
      sc_bar: 0,
      intake_type: 'Dual-Plenum',
      intake_material: 'Fibra de Carbono',
      radiator_type: 'Triple-Pass Racing',
      fuel_system: 'Injeção',
      combustivel: 'Etanol (E85)',
      compression_ratio: 8.6,
      max_rpm: 8500,
      flywheel: 'Carbono Multi-Disco',
      damper: 'ATI Super Damper',
      gearbox_type: 'DCT',
      gearbox_speeds: 9,
      clutch_type: 'Carbono Multi-Disco',
      final_drive: 3.42,
      gear_ratios: [4.72, 3.64, 2.81, 2.17, 1.68, 1.3, 1.0, 0.77, 0.6],
      exhaust_type: 'Inconel 4-1',
      exhaust_muffler: 'Straight-Through',
      exhaust_tips: 'Dupla',
      exhaust_junction: 'X-Pipe',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'koenigsegg_why_shift',
    triggerLabel: 'Why Shift',
    carName: 'Koenigsegg Regera',
    engineCode: '5.0L Twin-Turbo V8 + KDD Tri-Motor Hybrid',
    archetypeId: 'supercar',
    goal: 'performance',
    weightT: 1.6,
    storyPt: 'Quem precisa de caixa de velocidades? O sistema Koenigsegg Direct Drive (KDD) liga o V8 5.0L biturbo diretamente às rodas através de um acoplamento hidráulico e 3 motores elétricos de fluxo axial de 800V.',
    storyEn: 'Who needs gears? Koenigsegg Direct Drive (KDD) couples the 5.0L twin-turbo V8 straight to the rear axle via a hydraulic coupling and three 800V axial-flux electric motors for seamless hypercar thrust.',
    cluePt: 'E se um hipercarro simplesmente recusasse ter caixa de velocidades? Um único golpe de força até ao limite.',
    clueEn: 'What if a hypercar flat-out refused to shift gears? One relentless surge all the way to Vmax.',
    featuredOnBoard: true,
    aliases: ['why shift', 'whyshift'],
    config: {
      formato: 'V',
      v_angle: '90',
      v8_sound: 'Americano',
      cilindros: 8,
      bore: 92,
      stroke: 95,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'VVT',
      num_valvulas: 4,
      material: 'Alumínio Billet',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Paralelo',
      turbo_bar: 1.4,
      sc_bar: 0,
      intake_type: 'Dual-Plenum',
      intake_material: 'Fibra de Carbono',
      radiator_type: 'Triple-Pass Racing',
      fuel_system: 'Injeção',
      combustivel: 'Etanol (E85)',
      compression_ratio: 9.0,
      max_rpm: 8250,
      flywheel: 'Carbono Multi-Disco',
      damper: 'ATI Super Damper',
      gearbox_type: 'E-CVT',
      gearbox_speeds: 1,
      clutch_type: 'Conversor de Binário',
      final_drive: 2.73,
      gear_ratios: [1.0],
      exhaust_type: 'Inconel 4-1',
      exhaust_muffler: 'Straight-Through',
      exhaust_tips: 'Dupla',
      exhaust_junction: 'X-Pipe',
      exhaust_diameter: 76,
      hybrid_enabled: true,
      hybrid_type: 'Hypercar MGU-K+H',
      hybrid_mode: 'E-Boost Máximo',
      emotor_arch: 'Axial Flux',
      emotor_kw: 520,
      emotor_winding: 'Litz Alta Freq.',
      emotor_cooling: 'Imersão Dielétrica',
      inverter_type: 'SiC Dual 800V',
      hv_voltage: 800,
      battery_arch: 'T-Pack Central',
      battery_chem: 'NCA Performance',
      cell_format: 'Pouch (Bolsa)',
      battery_kwh: 4.5,
    },
  },
  {
    id: 'koenigsegg_tfg',
    triggerLabel: 'TFG',
    carName: 'Koenigsegg Gemera',
    engineCode: '2.0L I3 Twin-Turbo Freevalve (Tiny Friendly Giant)',
    archetypeId: 'supercar',
    goal: 'balanced',
    weightT: 1.9,
    storyPt: 'O "Tiny Friendly Giant": apenas 3 cilindros e 2.0L, mas capaz de humilhar supercarros! Graças à tecnologia Freevalve sem cames e dois turbos sequenciais a 2.0 bar, extrai potência extrema num bloco ultracompacto.',
    storyEn: 'The "Tiny Friendly Giant": just 3 cylinders and 2.0L, yet built to humble supercars! Camless Freevalve actuation and sequential twin-turbos at 2.0 bar unlock colossal output from a featherweight block.',
    cluePt: 'Um pequeno gigante amigável: apenas três cilindros sem árvore de cames, nascido para humilhar supercarros.',
    clueEn: 'A tiny, friendly giant: just three camless cylinders born to humiliate exotic supercars.',
    featuredOnBoard: true,
    aliases: ['tfg', 'tiny friendly giant'],
    config: {
      formato: 'I',
      cilindros: 3,
      bore: 95,
      stroke: 94,
      ciclo: '4T',
      camshaft: 'Freevalve',
      valve_type: 'Freevalve',
      num_valvulas: 4,
      material: 'Alumínio Billet',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Sequencial',
      turbo_bar: 2.0,
      sc_bar: 0,
      intake_type: 'Plenum OEM',
      intake_material: 'Fibra de Carbono',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Etanol (E85)',
      compression_ratio: 9.5,
      max_rpm: 8500,
      flywheel: 'Carbono Multi-Disco',
      damper: 'Fluido Viscoso',
      gearbox_type: 'DCT',
      gearbox_speeds: 9,
      clutch_type: 'Carbono Multi-Disco',
      final_drive: 3.42,
      gear_ratios: [4.72, 3.64, 2.81, 2.17, 1.68, 1.3, 1.0, 0.77, 0.6],
      exhaust_type: 'Titânio Valvetronic',
      exhaust_muffler: 'Valvetronic',
      exhaust_tips: 'Dupla',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 70,
      hybrid_enabled: false,
    },
  },
  {
    id: 'audi_s1',
    triggerLabel: 'Audi Quattro',
    carName: 'Audi Sport quattro S1 E2 (Group B)',
    engineCode: '2.1L I5 20V Turbo',
    archetypeId: 'track',
    goal: 'performance',
    weightT: 1.1,
    storyPt: 'A lenda selvagem do Grupo B! Um 5 cilindros em linha de 2.1L com 20 válvulas e turbo a 2.2 bar sem blow-off valve, famoso pelo som inconfundível de compressor surge ("stututu"), rugido assimétrico e chamas de rali.',
    storyEn: 'The untamed Group B rally legend! A 2.1L 20-valve inline-5 pushing 2.2 bar with no blow-off valve, famous for its iconic compressor surge flutter ("stututu"), warbling off-beat exhaust note, and fire-spitting rally stages.',
    cluePt: 'Cinco cilindros a uivar na gravilha, compressor surge sem BOV e a loucura sem regras do Grupo B.',
    clueEn: 'Five cylinders howling across gravel, raw compressor surge with no BOV, and lawless Group B madness.',
    aliases: ['audi quattro', 'quattro', 'audi s1', 'quattro s1'],
    config: {
      formato: 'I',
      cilindros: 5,
      bore: 80,
      stroke: 86,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'Molas',
      num_valvulas: 4,
      material: 'Ferro Fundido',
      piston_material: 'Forged Heavy',
      admissao: 'Turbo',
      boost_control: 'no_bov',
      turbo_bar: 2.2,
      sc_bar: 0,
      intake_type: 'Plenum OEM',
      intake_material: 'Alumínio Fundido',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 102',
      compression_ratio: 7.5,
      max_rpm: 8200,
      flywheel: 'Aligeirado Cromoly',
      damper: 'ATI Super Damper',
      gearbox_type: 'Sequencial',
      gearbox_speeds: 6,
      clutch_type: 'Cerâmica Racing',
      final_drive: 4.56,
      gear_ratios: [2.8, 2.14, 1.69, 1.36, 1.12, 0.93],
      exhaust_type: 'Straight Pipe',
      exhaust_muffler: 'Sem Silenciador',
      exhaust_tips: 'Simples',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'yamahas_revenge',
    triggerLabel: "Yamaha's Revenge",
    carName: 'Lexus LFA',
    engineCode: '1LR-GUE 4.8L V10 NA (Yamaha Acoustic)',
    archetypeId: 'track',
    goal: 'performance',
    weightT: 1.5,
    storyPt: 'Uma sinfonia mecânica afinada pela divisão acústica da Yamaha! Um V10 atmosférico de 4.8L com pistões de titânio e 10 borboletas individuais (ITBs) que sobe das 0 às 9500 RPM num piscar de olhos.',
    storyEn: 'A mechanical symphony tuned by Yamaha’s acoustic engineers! A 4.8L naturally aspirated V10 with titanium internals and 10 individual throttle bodies that screams to 9500 RPM faster than an analog tach can follow.',
    cluePt: 'A vingança acústica de quem fabrica pianos: dez cilindros atmosféricos afinados como uma ópera às 9500 RPM.',
    clueEn: 'The acoustic revenge of piano makers: ten naturally aspirated cylinders tuned like an opera at 9500 RPM.',
    featuredOnBoard: true,
    aliases: ["yamaha's revenge", 'yamahas revenge', 'yamaha revenge'],
    config: {
      formato: 'V',
      v_angle: '60',
      cilindros: 10,
      bore: 88,
      stroke: 79,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'VVT',
      num_valvulas: 4,
      material: 'Alumínio',
      piston_material: 'Titânio',
      admissao: 'Atmosférico',
      turbo_bar: 0,
      sc_bar: 0,
      intake_type: 'ITBs',
      intake_material: 'Magnésio',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 12.0,
      max_rpm: 9500,
      flywheel: 'Aligeirado Cromoly',
      damper: 'ATI Super Damper',
      gearbox_type: 'Sequencial',
      gearbox_speeds: 6,
      clutch_type: 'Duplo Disco Aço',
      final_drive: 3.42,
      gear_ratios: [3.23, 2.19, 1.61, 1.23, 0.97, 0.8],
      exhaust_type: 'Titânio Valvetronic',
      exhaust_muffler: 'Valvetronic',
      exhaust_tips: 'Quádrupla',
      exhaust_junction: 'X-Pipe',
      exhaust_diameter: 63,
      hybrid_enabled: false,
    },
  },
  {
    id: 'r32_relic',
    triggerLabel: 'R32 Relic',
    carName: 'Nissan Skyline GT-R (BNR32)',
    engineCode: 'RB26DETT 2.6L I6 Twin-Turbo',
    archetypeId: 'track',
    goal: 'performance',
    weightT: 1.4,
    storyPt: 'O coração do "Godzilla"! O lendário RB26DETT de 6 cilindros em linha, bloco de ferro fundido indestrutível, 6 ITBs e dois turbos paralelos, nascido para dominar o Grupo A em pista e estrada.',
    storyEn: 'The beating heart of "Godzilla"! The iconic RB26DETT inline-6 with an iron block, 6 individual throttle bodies, and parallel twin-turbos, homologated to dominate Group A touring car racing.',
    cluePt: 'Uma relíquia indomável de 1989 que reescreveu as regras do Grupo A e acordou o monstro japonês.',
    clueEn: 'An untamed 1989 relic that rewrote Group A racing and awakened the Japanese monster.',
    aliases: ['r32 relic', 'r32relic'],
    config: {
      formato: 'I',
      cilindros: 6,
      bore: 86,
      stroke: 74,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'Molas',
      num_valvulas: 4,
      material: 'Ferro Fundido',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Paralelo',
      turbo_bar: 1.1,
      sc_bar: 0,
      intake_type: 'ITBs',
      intake_material: 'Alumínio Fundido',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 8.5,
      max_rpm: 8200,
      flywheel: 'Aligeirado Cromoly',
      damper: 'Fluido Viscoso',
      gearbox_type: 'Manual',
      gearbox_speeds: 5,
      clutch_type: 'Duplo Disco Aço',
      final_drive: 4.11,
      gear_ratios: [3.21, 1.93, 1.3, 1.0, 0.75],
      exhaust_type: 'Titânio Valvetronic',
      exhaust_muffler: 'Valvetronic',
      exhaust_tips: 'Simples',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'forbidden_v16',
    triggerLabel: 'Forbidden V16',
    carName: 'Bugatti Tourbillon',
    engineCode: '8.3L Naturally Aspirated V16 (Cosworth)',
    archetypeId: 'supercar',
    goal: 'performance',
    weightT: 2.0,
    storyPt: 'Uma obra-prima quase proibida na era moderna: 16 cilindros em V a 90° com 8.3 litros, totalmente atmosférico e desenvolvido com a Cosworth para girar até às 9000 RPM com precisão cirúrgica.',
    storyEn: 'A near-forbidden masterpiece of the modern era: an 8.3-liter 90° V16, purely naturally aspirated and co-engineered with Cosworth to spin effortlessly to 9000 RPM.',
    cluePt: 'Dezasseis cilindros puros, sem qualquer turbo — uma joia mecânica quase proibida no século XXI.',
    clueEn: 'Sixteen pure cylinders with zero turbos — a mechanical jewel that feels almost forbidden today.',
    aliases: ['forbidden v16', 'forbiddenv16'],
    config: {
      formato: 'V',
      v_angle: '90',
      cilindros: 16,
      bore: 95,
      stroke: 73,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'VVT',
      num_valvulas: 4,
      material: 'Titanium Billet',
      piston_material: 'Titânio',
      admissao: 'Atmosférico',
      turbo_bar: 0,
      sc_bar: 0,
      intake_type: 'ITBs',
      intake_material: 'Fibra de Carbono',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 102',
      compression_ratio: 12.5,
      max_rpm: 9000,
      flywheel: 'Carbono Multi-Disco',
      damper: 'ATI Super Damper',
      gearbox_type: 'DCT',
      gearbox_speeds: 8,
      clutch_type: 'Carbono Multi-Disco',
      final_drive: 3.42,
      gear_ratios: [3.91, 2.68, 1.96, 1.48, 1.15, 0.92, 0.75, 0.62],
      exhaust_type: 'Titânio Valvetronic',
      exhaust_muffler: 'Valvetronic',
      exhaust_tips: 'Quádrupla',
      exhaust_junction: 'X-Pipe',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'tokyo_titan',
    triggerLabel: 'Tokyo Titan',
    carName: 'Toyota Supra Mk4 (A80)',
    engineCode: '2JZ-GTE 3.0L I6 Sequential Twin-Turbo',
    archetypeId: 'gt',
    goal: 'performance',
    weightT: 1.5,
    storyPt: 'O titã de Tóquio! O 2JZ-GTE de 3.0L em linha com bloco de ferro sobredimensionado e turbos sequenciais, capaz de aguentar pressões absurdas sem pestanejar — um ícone absoluto da engenharia JDM.',
    storyEn: 'The Tokyo Titan! Toyota’s 3.0L 2JZ-GTE inline-6 with an overbuilt cast-iron block and sequential twin-turbos, revered worldwide for its bulletproof bottom end and relentless boost potential.',
    cluePt: 'O titã das madrugadas de Tóquio: seis cilindros em ferro fundido que engolem pressão sem pestanejar.',
    clueEn: 'The titan of Tokyo’s midnight highways: an iron inline-six that swallows boost without blinking.',
    aliases: ['tokyo titan', 'tokyotitan'],
    config: {
      formato: 'I',
      cilindros: 6,
      bore: 86,
      stroke: 86,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'VVT',
      num_valvulas: 4,
      material: 'Ferro Fundido',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Sequencial',
      turbo_bar: 1.4,
      sc_bar: 0,
      intake_type: 'Plenum OEM',
      intake_material: 'Alumínio Billet',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 8.5,
      max_rpm: 7200,
      flywheel: 'Aligeirado Cromoly',
      damper: 'ATI Super Damper',
      gearbox_type: 'Manual',
      gearbox_speeds: 6,
      clutch_type: 'Duplo Disco Aço',
      final_drive: 3.13,
      gear_ratios: [3.83, 2.36, 1.69, 1.31, 1.0, 0.79],
      exhaust_type: 'Sport Cat-Back',
      exhaust_muffler: 'Straight-Through',
      exhaust_tips: 'Simples',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 80,
      hybrid_enabled: false,
    },
  },
  {
    id: 'brap_machine',
    triggerLabel: 'Brap Machine',
    carName: 'Mazda RX-7 (FD3S)',
    engineCode: '13B-REW 2-Rotor Twin-Turbo Wankel',
    archetypeId: 'track',
    goal: 'performance',
    weightT: 1.3,
    storyPt: 'Sem pistões, só rotores triangulares! O 13B-REW bi-rotor Wankel com turbos sequenciais gira suave até às 8500 RPM, entregando o inconfundível "brap-brap" e uma leveza imbatível no eixo dianteiro.',
    storyEn: 'No pistons, just spinning triangles! The twin-rotor 13B-REW Wankel with sequential twin-turbos revs silky-smooth to 8500 RPM, delivering the unmistakable rotary "brap" and razor-sharp front-end balance.',
    cluePt: 'Zero pistões, só triângulos a girar até ao redline com um "brap-brap" que vicia na primeira aceleradela.',
    clueEn: 'Zero pistons, just spinning triangles screaming to redline with a "brap-brap" that hooks you at first rev.',
    aliases: ['brap machine', 'brapmachine'],
    config: {
      formato: 'WANKEL',
      cilindros: 2,
      bore: 86,
      stroke: 86,
      ciclo: '4T',
      material: 'Alumínio',
      piston_material: 'Forged',
      camshaft: 'Half-Bridge',
      valve_type: 'Aço Nitretado 3mm',
      num_valvulas: 4,
      admissao: 'Biturbo',
      turbo_config: 'Sequencial',
      turbo_bar: 1.0,
      sc_bar: 0,
      intake_type: 'Plenum OEM',
      intake_material: 'Alumínio Fundido',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 9.0,
      max_rpm: 8500,
      flywheel: 'Aligeirado Cromoly',
      damper: 'ATI Super Damper',
      gearbox_type: 'Manual',
      gearbox_speeds: 5,
      clutch_type: 'Cerâmica Racing',
      final_drive: 4.1,
      gear_ratios: [3.48, 2.02, 1.39, 1.0, 0.72],
      exhaust_type: 'Straight Pipe',
      exhaust_muffler: 'Sem Silenciador',
      exhaust_tips: 'Simples',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'le_mans_1991',
    triggerLabel: 'Le Mans 1991',
    carName: 'Mazda 787B (Le Mans Winner)',
    engineCode: 'R26B 4-Rotor Naturally Aspirated Wankel',
    archetypeId: 'supercar',
    goal: 'performance',
    weightT: 1.0,
    storyPt: 'O grito que conquistou Le Mans em 1991! O quadri-rotor R26B atmosférico com trombetas de admissão variáveis e 9000 RPM produziu um dos sons mais arrepiantes da história do automobilismo.',
    storyEn: 'The scream that conquered Le Mans in 1991! The naturally aspirated 4-rotor R26B with variable-length velocity stacks and a 9000 RPM redline created one of the most spine-tingling soundtracks in motorsport history.',
    cluePt: 'Quatro rotores a rasgar a noite de 1991: o grito que entrou para a imortalidade em Le Mans.',
    clueEn: 'Four rotors tearing through the 1991 night: the scream that carved immortality at Le Mans.',
    featuredOnBoard: true,
    aliases: ['le mans 1991', 'lemans 1991', 'le mans 91'],
    config: {
      formato: 'WANKEL',
      cilindros: 4,
      bore: 92,
      stroke: 90,
      ciclo: '4T',
      material: 'Alumínio Billet',
      piston_material: 'Titânio',
      camshaft: 'Peripheral Port',
      valve_type: 'Cerâmica Carbono',
      num_valvulas: 6,
      admissao: 'Atmosférico',
      turbo_bar: 0,
      sc_bar: 0,
      intake_type: 'Velocity Stacks',
      intake_material: 'Alumínio Billet',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 102',
      compression_ratio: 10.0,
      max_rpm: 9000,
      flywheel: 'Carbono Multi-Disco',
      damper: 'Polia Sólida',
      gearbox_type: 'Manual',
      gearbox_speeds: 5,
      clutch_type: 'Carbono Multi-Disco',
      final_drive: 3.73,
      gear_ratios: [2.71, 1.94, 1.45, 1.15, 0.93],
      exhaust_type: 'Inconel 4-1',
      exhaust_muffler: 'Sem Silenciador',
      exhaust_tips: 'Simples',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 80,
      hybrid_enabled: false,
    },
  },
  {
    id: 'crimson_twelve_head',
    triggerLabel: 'Crimson Twelve Head',
    carName: 'Ferrari Testarossa',
    engineCode: 'Tipo F113 4.9L Flat-12 / Boxer 12',
    archetypeId: 'gt',
    goal: 'performance',
    weightT: 1.5,
    storyPt: 'Elegância italiana com alma de corrida! Um 12 cilindros opostos (Flat-12) de 4.9L com cabeças pintadas a vermelho, centro de gravidade baixíssimo e caixa manual de grelha aberta (Gated Manual).',
    storyEn: 'Italian grand touring drama! A 4.9L Flat-12 with signature red cam covers, an ultra-low center of gravity, and a classic gated manual gearbox.',
    cluePt: 'Doze cilindros opostos escondidos sob cabeças pintadas a vermelho carmesim e grelha metálica clássica.',
    clueEn: 'Twelve flat-opposed cylinders hidden beneath crimson cam covers and a classic gated shifter.',
    aliases: ['crimson twelve head', 'crimson twelve', 'crimson 12 head'],
    config: {
      formato: 'B',
      cilindros: 12,
      bore: 82,
      stroke: 78,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'Molas',
      num_valvulas: 4,
      material: 'Alumínio',
      piston_material: 'Forged',
      admissao: 'Atmosférico',
      turbo_bar: 0,
      sc_bar: 0,
      intake_type: 'Dual-Plenum',
      intake_material: 'Alumínio Fundido',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 9.3,
      max_rpm: 7000,
      flywheel: 'Aligeirado Cromoly',
      damper: 'Elastómero OEM',
      gearbox_type: 'Gated Manual',
      gearbox_speeds: 5,
      clutch_type: 'Duplo Disco Aço',
      final_drive: 3.42,
      gear_ratios: [3.14, 2.01, 1.42, 1.07, 0.81],
      exhaust_type: 'Sport Cat-Back',
      exhaust_muffler: 'Ressonador / Glasspack',
      exhaust_tips: 'Quádrupla',
      exhaust_junction: 'X-Pipe',
      exhaust_diameter: 63,
      hybrid_enabled: false,
    },
  },
  {
    id: 'nissan_r33_godzilla_father',
    triggerLabel: 'Godzilla father',
    carName: 'Nissan Skyline GT-R (BCNR33 / R33)',
    engineCode: 'RB26DETT 2.6L I6 Twin-Turbo (R33 Spec)',
    archetypeId: 'track',
    goal: 'performance',
    weightT: 1.5,
    storyPt: 'O pai da geração moderna dos GT-R de Nürburgring! O R33 herdou o lendário RB26DETT 2.6L de 6 cilindros em linha em ferro fundido, cambota reforçada, 6 borboletas individuais (ITBs) e dois turbos paralelos, sendo o primeiro carro de produção a baixar dos 8 minutos no Inferno Verde.',
    storyEn: 'The father of modern Nürburgring GT-Rs! The R33 carried an evolved iron-block 2.6L RB26DETT inline-6 with an upgraded crankshaft collar, 6 individual throttle bodies, and parallel twin-turbos—becoming the first production car to lap the Nordschleife under 8 minutes.',
    cluePt: 'O pai do monstro moderno: o primeiro carro de produção a quebrar os 8 minutos no Inferno Verde.',
    clueEn: 'The father of the modern monster: the first production car to shatter the 8-minute mark at the Green Hell.',
    aliases: ['godzilla father', 'godzillafather'],
    config: {
      formato: 'I',
      cilindros: 6,
      bore: 86,
      stroke: 74,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'Molas',
      num_valvulas: 4,
      material: 'Ferro Fundido',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Paralelo',
      turbo_bar: 1.2,
      sc_bar: 0,
      intake_type: 'ITBs',
      intake_material: 'Alumínio Fundido',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 8.5,
      max_rpm: 8000,
      flywheel: 'Aligeirado Cromoly',
      damper: 'Fluido Viscoso',
      gearbox_type: 'Manual',
      gearbox_speeds: 5,
      clutch_type: 'Duplo Disco Aço',
      final_drive: 4.11,
      gear_ratios: [3.21, 1.93, 1.3, 1.0, 0.75],
      exhaust_type: 'Sport Cat-Back',
      exhaust_muffler: 'Ressonador / Glasspack',
      exhaust_tips: 'Simples',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'nissan_r34_jdm_legend',
    triggerLabel: 'JDM legend',
    carName: 'Nissan Skyline GT-R (BNR34 / R34 V-Spec)',
    engineCode: 'RB26DETT 2.6L I6 Ball-Bearing Twin-Turbo',
    archetypeId: 'track',
    goal: 'performance',
    weightT: 1.6,
    storyPt: 'A lenda suprema da cultura JDM! No R34, o RB26DETT recebeu turbos cerâmicos de rolamentos de esferas para resposta imediata, 6 ITBs de precisão e caixa manual Getrag de 6 velocidades para devorar qualquer estrada ou circuito.',
    storyEn: 'The ultimate JDM icon! In the R34, the RB26DETT gained ball-bearing twin-turbos for razor-sharp boost response, 6 individual throttle bodies, and a rugged 6-speed Getrag manual built for midnight touge and circuit domination.',
    cluePt: 'A lenda absoluta JDM: seis cilindros biturbo de rolamentos, seis velocidades e aura imortal.',
    clueEn: 'The ultimate JDM legend: ball-bearing twin-turbo six, six gears, and immortal street aura.',
    aliases: ['jdm legend', 'jdmlegend'],
    config: {
      formato: 'I',
      cilindros: 6,
      bore: 86,
      stroke: 74,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'Molas',
      num_valvulas: 4,
      material: 'Ferro Fundido',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Paralelo',
      turbo_bar: 1.4,
      sc_bar: 0,
      intake_type: 'ITBs',
      intake_material: 'Alumínio Billet',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 8.5,
      max_rpm: 8200,
      flywheel: 'Aligeirado Cromoly',
      damper: 'ATI Super Damper',
      gearbox_type: 'Manual',
      gearbox_speeds: 6,
      clutch_type: 'Duplo Disco Aço',
      final_drive: 3.55,
      gear_ratios: [3.83, 2.36, 1.69, 1.31, 1.0, 0.79],
      exhaust_type: 'Titânio Valvetronic',
      exhaust_muffler: 'Valvetronic',
      exhaust_tips: 'Simples',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 80,
      hybrid_enabled: false,
    },
  },
  {
    id: 'nissan_r35_godzilla',
    triggerLabel: 'Godzilla',
    carName: 'Nissan GT-R (R35)',
    engineCode: 'VR38DETT 3.8L Twin-Turbo V6',
    archetypeId: 'supercar',
    goal: 'performance',
    weightT: 1.7,
    storyPt: 'O verdadeiro Godzilla da era moderna! Montado à mão por mestres Takumi em sala limpa: um V6 a 60° de 3.8L em alumínio com camisas revestidas a plasma, biturbo paralelo e caixa DCT de 6 velocidades que catapultou o R35 contra os maiores supercarros do planeta.',
    storyEn: 'The modern-day Godzilla! Hand-assembled by Takumi master craftsmen in a clean room: a 3.8L plasma-sprayed aluminum 60° V6 with parallel twin-turbos and a 6-speed dual-clutch transaxle engineered to humiliate exotic supercars.',
    cluePt: 'O próprio Godzilla renascido: montado à mão por mestres Takumi para caçar supercarros europeus.',
    clueEn: 'Godzilla reborn: hand-built by Takumi masters in a clean room to hunt European exotics.',
    featuredOnBoard: true,
    aliases: ['godzilla'],
    config: {
      formato: 'V',
      v_angle: '60',
      cilindros: 6,
      bore: 95.5,
      stroke: 88.5,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'VVT',
      num_valvulas: 4,
      material: 'Alumínio',
      piston_material: 'Forged',
      admissao: 'Biturbo',
      turbo_config: 'Paralelo',
      turbo_bar: 1.3,
      sc_bar: 0,
      intake_type: 'Dual-Plenum',
      intake_material: 'Alumínio Fundido',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 9.0,
      max_rpm: 7100,
      flywheel: 'Aligeirado Cromoly',
      damper: 'ATI Super Damper',
      gearbox_type: 'DCT',
      gearbox_speeds: 6,
      clutch_type: 'Duplo Disco Aço',
      final_drive: 3.7,
      gear_ratios: [4.06, 2.3, 1.6, 1.25, 1.0, 0.8],
      exhaust_type: 'Titânio Valvetronic',
      exhaust_muffler: 'Valvetronic',
      exhaust_tips: 'Quádrupla',
      exhaust_junction: 'Y-Pipe',
      exhaust_diameter: 76,
      hybrid_enabled: false,
    },
  },
  {
    id: 'f1_v10_screaming',
    triggerLabel: 'Screaming engine',
    carName: 'Formula 1 V10 Era (3.0L 19,000 RPM)',
    engineCode: '3.0L 90° V10 NA (DOHC Pneumatic)',
    archetypeId: 'track',
    goal: 'performance',
    // 605 kg with the driver, plus fuel; slick tyres and wings
    weightT: 0.65,
    carSpec: { cdA: 1.3, downforceClA: 3, muBase: 1.9, brakeG: 1.2 },
    storyPt:
      'O grito puro que fez tremer as bancadas de toda a era dourada da Fórmula 1! Um V10 atmosférico de 3.0L a 90° em alumínio billet, curso ultracurto de 41 mm, válvulas pneumáticas, trombetas em fibra de carbono, coletor Inconel 4-1 e sequencial de 7 velocidades a rasgar até às 19.000 RPM.',
    storyEn:
      'The spine-tingling scream that defined Formula 1’s golden era! A 3.0L 90° naturally aspirated billet V10 with an ultra-short 41 mm stroke, pneumatic valves, carbon velocity stacks, Inconel 4-1 headers, and a 7-speed sequential box howling to 19,000 RPM.',
    cluePt:
      'Dez cilindros a noventa graus sem qualquer turbo, válvulas a ar e um grito agudo que só acorda perto das dezanove mil rotações.',
    clueEn:
      'Ten naturally aspirated cylinders at ninety degrees with pneumatic valves and a piercing wail that peaks at nineteen thousand RPM.',
    featuredOnBoard: true,
    aliases: ['screaming engine', 'screamingengine'],
    config: {
      formato: 'V',
      v_angle: '90',
      cilindros: 10,
      bore: 96.5,
      stroke: 41,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'Pneumático',
      num_valvulas: 4,
      material: 'Alumínio Billet',
      piston_material: 'Forged',
      admissao: 'Atmosférico',
      turbo_config: 'Paralelo',
      turbo_bar: 0,
      sc_bar: 0,
      intake_type: 'Velocity Stacks',
      intake_material: 'Fibra de Carbono',
      radiator_type: 'OEM Alumínio',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 102',
      compression_ratio: 13.5,
      max_rpm: 19000,
      flywheel: 'Carbono Multi-Disco',
      damper: 'ATI Super Damper',
      damper_weight: 4.4,
      gearbox_type: 'Sequencial',
      gearbox_speeds: 7,
      gear_ratios: [2.85, 2.26, 1.84, 1.54, 1.31, 1.14, 1],
      clutch_type: 'Carbono Multi-Disco',
      clutch_count: 3,
      final_drive: 4.15,
      exhaust_type: 'Inconel 4-1',
      exhaust_muffler: 'Sem Silenciador',
      exhaust_tips: 'Dupla',
      exhaust_junction: 'Coletor Merge',
      exhaust_diameter: 70,
      hybrid_enabled: false,
    },
  },
  {
    id: 'vw_19_tdi_squid',
    triggerLabel: '1.9 Nokia Squid',
    carName: 'VW Golf Mk4 / SEAT León 1.9 TDI (ARL)',
    engineCode: '1.9L TDI Pumpe-Düse I4 (8V SOHC)',
    archetypeId: 'gt',
    goal: 'economy',
    weightT: 1.35,
    storyPt:
      'O lendário bloco 1.9 TDI em ferro fundido, tão indestrutível quanto um Nokia 3310! Motor Pumpe-Düse 8V SOHC de curso longo (79,5×95,5 mm) com turbo a 1,8 bar, linha direta e nuvem negra de choco a cada aceleradela — binário brutal logo em baixas e mais resistente do que qualquer carro moderno.',
    storyEn:
      'The legendary cast-iron 1.9 TDI block — practically as indestructible as a Nokia 3310! Long-stroke 8V SOHC Pumpe-Düse diesel (79.5×95.5 mm) pushing 1.8 bar through a straight pipe, rolling thick black squid smoke on throttle with monstrous low-end torque.',
    cluePt:
      'Tão duro como um telemóvel finlandês clássico e deixa uma nuvem negra como uma lula sempre que aceleras a gasóleo.',
    clueEn:
      'As unbreakable as an old Finnish brick phone, leaving a pitch-black squid cloud behind every time you floor the diesel.',
    featuredOnBoard: true,
    aliases: ['1.9 nokia squid', '1.9nokiasquid', 'nokia squid', 'nokiasquid'],
    config: {
      formato: 'I',
      cilindros: 4,
      bore: 79.5,
      stroke: 95.5,
      ciclo: '4T',
      camshaft: 'SOHC',
      valve_type: 'Molas',
      num_valvulas: 2,
      material: 'Ferro Fundido',
      piston_material: 'Forged',
      admissao: 'Turbo',
      turbo_config: 'Paralelo',
      turbo_bar: 1.8,
      sc_bar: 0,
      intake_type: 'Plenum OEM',
      intake_material: 'Plástico ABS',
      radiator_type: 'Duplo Núcleo',
      fuel_system: 'Injeção',
      combustivel: 'Diesel',
      compression_ratio: 19.0,
      max_rpm: 5000,
      flywheel: 'Dupla Massa',
      damper: 'Elastómero OEM',
      damper_weight: 3.6,
      gearbox_type: 'Manual',
      gearbox_speeds: 6,
      clutch_type: 'Monodisco Orgânica',
      final_drive: 3.38,
      gear_ratios: [3.77, 2.09, 1.32, 0.98, 0.78, 0.65],
      exhaust_type: 'Straight Pipe',
      exhaust_muffler: 'Sem Silenciador',
      exhaust_tips: 'Dupla',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 70,
      hybrid_enabled: false,
    },
  },
  {
    id: 'vtec_kicked_in',
    triggerLabel: 'VTEC Just Kicked In',
    carName: 'Honda S2000 (AP1)',
    engineCode: 'F20C 2.0L I4 DOHC VTEC',
    archetypeId: 'track',
    goal: 'performance',
    weightT: 1.27,
    storyPt: 'Um 2.0L atmosférico com 125 cv por litro! Até às 5850 RPM é um quatro cilindros educado; depois o VTEC troca para as cames de alta, o som muda de um segundo para o outro e a rotação só acaba às 9000 RPM.',
    storyEn: 'A naturally aspirated 2.0L making 125 PS per liter! Up to 5850 RPM it is a polite four-cylinder; then VTEC swaps to the high-rpm cams, the sound changes in an instant, and it does not stop until 9000 RPM.',
    cluePt: 'Quatro cilindros sem turbo e com duas personalidades: calmo em baixo, possuído a partir das 5850 RPM.',
    clueEn: 'Four cylinders, no turbo, and two personalities: calm down low, possessed from 5850 RPM.',
    aliases: ['vtec just kicked in', 'vtec kicked in'],
    config: {
      formato: 'I',
      cilindros: 4,
      bore: 87,
      stroke: 84,
      ciclo: '4T',
      camshaft: 'DOHC',
      valve_type: 'VTEC',
      num_valvulas: 4,
      material: 'Alumínio',
      piston_material: 'Forged',
      admissao: 'Atmosférico',
      turbo_bar: 0,
      sc_bar: 0,
      intake_type: 'Plenum OEM',
      intake_material: 'Alumínio Fundido',
      fuel_system: 'Injeção',
      combustivel: 'Gasolina 98',
      compression_ratio: 11.7,
      max_rpm: 9000,
      flywheel: 'Aligeirado Cromoly',
      damper: 'Elastómero OEM',
      gearbox_type: 'Manual',
      gearbox_speeds: 6,
      clutch_type: 'Monodisco Orgânica',
      // 4.10 differential times the 1.16 secondary gear of its gearbox
      final_drive: 4.76,
      gear_ratios: [3.13, 2.05, 1.48, 1.16, 0.98, 0.81],
      exhaust_type: 'OEM Catalisador',
      exhaust_muffler: 'OEM Câmara',
      exhaust_tips: 'Dupla',
      exhaust_junction: 'Sem União',
      exhaust_diameter: 60,
      hybrid_enabled: false,
    },
  },
];

export function matchEngineEasterEgg(rawText: string): EngineEasterEgg | null {
  const norm = rawText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;

  let bestEgg: EngineEasterEgg | null = null;
  let bestScore = -1;
  for (const egg of ENGINE_EASTER_EGGS) {
    for (const alias of egg.aliases) {
      const aNorm = alias.replace(/['’`]/g, '');
      if (norm === aNorm) {
        return egg;
      }
      if (norm.includes(aNorm) && aNorm.length > bestScore) {
        bestScore = aNorm.length;
        bestEgg = egg;
      }
    }
  }
  return bestEgg;
}

const DISCOVERED_EGGS_KEY = 'dkm_discovered_secrets_v2';
const DISCOVERED_MODES_KEY = 'dkm_discovered_secret_modes_v1';

const ALL_EASTER_EGG_IDS = ENGINE_EASTER_EGGS.map((e) => e.id);

export type SecretWorkspaceMode = 'steam' | 'jet';

export interface SecretModeEntry {
  id: SecretWorkspaceMode;
  triggerLabel: string;
  namePt: string;
  nameEn: string;
  detailPt: string;
  detailEn: string;
}

export const SECRET_WORKSPACES: SecretModeEntry[] = [
  {
    id: 'steam',
    triggerLabel: 'Like the Old Days',
    namePt: 'Motor a Vapor Clássico',
    nameEn: 'Classic Steam Engine',
    detailPt: 'Caldeira · Cilindro · Diagrama P-V',
    detailEn: 'Boiler · Piston · P-V Diagram',
  },
  {
    id: 'jet',
    triggerLabel: 'After the Burn',
    namePt: 'Turbina a Jato',
    nameEn: 'Jet Turbine Engine',
    detailPt: 'Turbofan / Turbojet · Pós-Combustão',
    detailEn: 'Turbofan / Turbojet · Afterburner',
  },
];

const ALL_SECRET_MODE_IDS: SecretWorkspaceMode[] = SECRET_WORKSPACES.map((m) => m.id);

function isLocalhost(): boolean {
  try {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1';
  } catch {
    return false;
  }
}

function readStoredList<T extends string>(key: string, valid: readonly T[]): T[] {
  const raw = window.localStorage.getItem(key);
  const parsed = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(parsed)) return [];
  const validSet = new Set<string>(valid);
  return parsed.filter((x): x is T => typeof x === 'string' && validSet.has(x));
}

export function getDiscoveredEasterEggIds(): string[] {
  try {
    const hasRaw = window.localStorage.getItem(DISCOVERED_EGGS_KEY) !== null;
    const stored = readStoredList(DISCOVERED_EGGS_KEY, ALL_EASTER_EGG_IDS);
    if (isLocalhost()) {
      const merged = Array.from(new Set([...ALL_EASTER_EGG_IDS, ...stored]));
      if (!hasRaw || merged.length !== stored.length) {
        window.localStorage.setItem(DISCOVERED_EGGS_KEY, JSON.stringify(merged));
      }
      return merged;
    }
    return stored;
  } catch {
    return isLocalhost() ? [...ALL_EASTER_EGG_IDS] : [];
  }
}

export function getDiscoveredSecretModes(): SecretWorkspaceMode[] {
  try {
    const hasRaw = window.localStorage.getItem(DISCOVERED_MODES_KEY) !== null;
    const stored = readStoredList(DISCOVERED_MODES_KEY, ALL_SECRET_MODE_IDS);
    if (isLocalhost()) {
      const merged = Array.from(new Set([...ALL_SECRET_MODE_IDS, ...stored]));
      if (!hasRaw || merged.length !== stored.length) {
        window.localStorage.setItem(DISCOVERED_MODES_KEY, JSON.stringify(merged));
      }
      return merged;
    }
    return stored;
  } catch {
    return isLocalhost() ? [...ALL_SECRET_MODE_IDS] : [];
  }
}

export function markSecretModeDiscovered(mode: SecretWorkspaceMode): boolean {
  const existing = getDiscoveredSecretModes();
  if (existing.includes(mode)) return false;
  existing.push(mode);
  try {
    window.localStorage.setItem(DISCOVERED_MODES_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage errors
  }
  return true;
}

export function markEasterEggDiscovered(id: string): boolean {
  const existing = getDiscoveredEasterEggIds();
  if (existing.includes(id)) return false;
  existing.push(id);
  try {
    window.localStorage.setItem(DISCOVERED_EGGS_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage errors
  }
  return true;
}

export function getUndiscoveredClueEggs(): EngineEasterEgg[] {
  const discovered = new Set(getDiscoveredEasterEggIds());
  return ENGINE_EASTER_EGGS.filter((e) => !discovered.has(e.id));
}

export function getContextualClueForEngine(cfg?: Partial<IceConfig>): EngineEasterEgg | null {
  const remaining = getUndiscoveredClueEggs();
  if (!remaining.length || !cfg) return null;
  const fmt = cfg.formato || '';
  const cyl = Number(cfg.cilindros) || 0;
  const adm = cfg.admissao || '';
  const cam = cfg.camshaft || '';
  const hyb = Boolean(cfg.hybrid_enabled);

  const exact = remaining.find((egg) => {
    const ec = egg.config;
    if (ec.formato !== fmt) return false;
    if (fmt === 'WANKEL') return ec.cilindros === cyl || true;
    if (hyb && ec.hybrid_enabled) return true;
    if (ec.cilindros === cyl && (!adm || ec.admissao === adm)) return true;
    if (cam === 'Freevalve' && ec.camshaft === 'Freevalve') return true;
    return false;
  });
  if (exact) return exact;

  return remaining.find((egg) => egg.config.formato === fmt) || null;
}

const PART_CLUE_PREFS: Record<string, string[]> = {
  'ice-wankel': ['brap_machine', 'le_mans_1991'],
  'ice-turbo': ['r32_relic', 'nissan_r33_godzilla_father', 'nissan_r34_jdm_legend', 'nissan_r35_godzilla', 'tokyo_titan', 'audi_s1', 'vw_19_tdi_squid'],
  'ice-supercharger': ['freedom_v8'],
  'ice-gearbox': ['koenigsegg_why_shift', 'crimson_twelve_head'],
  'ice-hybrid-motor': ['koenigsegg_why_shift'],
  'ice-head': ['koenigsegg_50_tt_v8', 'koenigsegg_tfg', 'yamahas_revenge', 'forbidden_v16'],
  'ice-block': ['forbidden_v16', 'tokyo_titan', 'vw_19_tdi_squid'],
  'ice-crank': ['koenigsegg_50_tt_v8', 'nissan_r33_godzilla_father'],
  'ice-valvetrain': ['vtec_kicked_in', 'koenigsegg_tfg', 'f1_v10_screaming', 'audi_s1'],
  'ice-exhaust': ['yamahas_revenge', 'f1_v10_screaming', 'vw_19_tdi_squid', 'le_mans_1991'],
  'ice-intake': ['f1_v10_screaming', 'nissan_r34_jdm_legend', 'r32_relic'],
  'ice-flywheel': ['crimson_twelve_head', 'nissan_r35_godzilla'],
};

export function getRotatingClue(slotOffset = 0): EngineEasterEgg | null {
  const remaining = getUndiscoveredClueEggs();
  if (!remaining.length) return null;
  const idx = Math.abs(Math.floor(slotOffset)) % remaining.length;
  return remaining[idx];
}

export function getClueForPartId(partId: string): EngineEasterEgg | null {
  const remaining = getUndiscoveredClueEggs();
  if (!remaining.length) return null;
  const prefs = PART_CLUE_PREFS[partId];
  if (!prefs) return null;
  for (const id of prefs) {
    const found = remaining.find((e) => e.id === id);
    if (found) return found;
  }
  return null;
}
