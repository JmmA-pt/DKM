import type { AppLang, SteamEngineTypeId } from '../types/powertrain';

export interface SteamTypeI18nEntry {
  name: string;
  badge: string;
  era: string;
  desc: string;
  specs: string;
}

export interface SteamTranslations {
  modePill: string;
  backLauncher: string;
  liveBadge: string;
  pageTitles: [string, string, string, string];
  prevPageTitle: string;
  nextPageTitle: string;
  cutaway: string;
  explodedOn: string;
  explodedOff: string;
  explodedTitle: string;
  autoRotate: string;
  resetView: string;
  settings: string;

  winTypeTitle: string;
  winTypeSubtitle: string;
  winConfigTitle: string;
  winConfigSubtitle: string;
  winDynoTitle: string;
  winDynoSubtitle: string;

  tabBoiler: string;
  tabCylinders: string;
  tabMechanics: string;

  lblBoilerType: string;
  lblFuelType: string;
  lblPressure: string;
  lblSuperheat: string;
  lblCondenser: string;
  lblCylinders: string;
  lblActing: string;
  lblBore: string;
  lblStroke: string;
  lblValveGear: string;
  lblCutoff: string;
  lblFlywheel: string;
  lblGovernor: string;
  lblMaxRpm: string;
  lblReverser: string;

  reverserForward: string;
  reverserReverse: string;

  btnStartSteam: string;
  btnStopSteam: string;
  lblRegulator: string;
  btnSlowMo: string;
  btnWhistle: string;

  telRpm: string;
  telPressure: string;
  telCutoff: string;
  telPower: string;
  telTorque: string;

  dynoSection: string;
  pvSection: string;
  legendPower: string;
  legendTorque: string;
  steamOffReadout: string;

  statMep: string;
  statIndicated: string;
  statEff: string;
  statSteamFlow: string;
  statFuel: string;
  statPistonSpeed: string;

  launchStatusSteam: string;
  launchTitleSteam: string;

  warnings: Record<string, string>;
  types: Record<SteamEngineTypeId, SteamTypeI18nEntry>;

  optBoiler: Record<string, string>;
  optFuel: Record<string, string>;
  optSuperheat: Record<string, string>;
  optCondenser: Record<string, string>;
  optActing: Record<string, string>;
  optValveGear: Record<string, string>;
  optFlywheel: Record<string, string>;
  optGovernor: Record<string, string>;
}

export const STEAM_I18N: Record<AppLang, SteamTranslations> = {
  pt: {
    modePill: 'VAPOR · ERA CLÁSSICA',
    backLauncher: '← Início',
    liveBadge: 'TEMPO REAL',
    pageTitles: [
      '1 · CALDEIRA & VAPOR',
      '2 · CILINDROS & VÁLVULAS',
      '3 · VOLANTE & REGULADOR',
      '4 · TIPO DE MOTOR & DYNO',
    ],
    prevPageTitle: 'Página anterior',
    nextPageTitle: 'Próxima página',
    cutaway: 'Vista Corte',
    explodedOn: 'Vista Explosiva: ATIVA',
    explodedOff: 'Vista Explosiva',
    explodedTitle: 'Vista explosiva de inspeção (apenas leitura)',
    autoRotate: 'Auto-Rodar',
    resetView: 'Repor Vista',
    settings: 'Definições',

    winTypeTitle: 'TIPO DE MOTOR A VAPOR',
    winTypeSubtitle: 'ARQUITETURA HISTÓRICA & CINEMÁTICA',
    winConfigTitle: 'CONFIGURAÇÃO DO MOTOR A VAPOR',
    winConfigSubtitle: 'CALDEIRA · DISTRIBUIÇÃO · MECÂNICA',
    winDynoTitle: 'TELEMETRIA · DYNO & DIAGRAMA P-V',
    winDynoSubtitle: 'INDICADOR DE WATT & CURVA DE BINÁRIO',

    tabBoiler: 'Caldeira & Vapor',
    tabCylinders: 'Cilindros & Válvulas',
    tabMechanics: 'Volante & Regulador',

    lblBoilerType: 'TIPO DE CALDEIRA',
    lblFuelType: 'COMBUSTÍVEL',
    lblPressure: 'PRESSÃO CALDEIRA (BAR)',
    lblSuperheat: 'SOBREAQUECIMENTO',
    lblCondenser: 'CONDENSADOR',
    lblCylinders: 'CILINDROS / ESTÁGIOS',
    lblActing: 'AÇÃO DO PISTÃO',
    lblBore: 'DIÂMETRO / BORE (mm)',
    lblStroke: 'CURSO / STROKE (mm)',
    lblValveGear: 'DISTRIBUIÇÃO (VALVE GEAR)',
    lblCutoff: 'ADMISSÃO / CUT-OFF (%)',
    lblFlywheel: 'VOLANTE DE INÉRCIA',
    lblGovernor: 'REGULADOR CENTRÍFUGO',
    lblMaxRpm: 'ROTAÇÃO MÁX. (RPM)',
    lblReverser: 'INVERSOR DE MARCHA',

    reverserForward: 'Avante (Forward)',
    reverserReverse: 'Retaguarda (Reverse)',

    btnStartSteam: 'Abrir Regulador',
    btnStopSteam: 'Fechar Vapor',
    lblRegulator: 'REGULADOR DE VAPOR',
    btnSlowMo: 'Slow Mo',
    btnWhistle: 'Apito',

    telRpm: 'ROTAÇÃO',
    telPressure: 'CALDEIRA',
    telCutoff: 'CUT-OFF',
    telPower: 'POTÊNCIA',
    telTorque: 'BINÁRIO',

    dynoSection: 'CURVAS DYNO',
    pvSection: 'DIAGRAMA INDICADOR P-V',
    legendPower: 'Potência',
    legendTorque: 'Binário',
    steamOffReadout: 'Regulador fechado',

    statMep: 'PME (MEP)',
    statIndicated: 'POT. INDICADA',
    statEff: 'EFIC. TÉRMICA',
    statSteamFlow: 'CAUDAL VAPOR',
    statFuel: 'CONSUMO COMB.',
    statPistonSpeed: 'VEL. PISTÃO',

    launchStatusSteam: 'PRESSÃO DE CALDEIRA · ERA DO VAPOR',
    launchTitleSteam: 'Motor a Vapor',

    warnings: {
      warn_boiler_overpressure: 'Aviso: pressão excede o limite seguro desta caldeira.',
      warn_piston_speed: 'Aviso: velocidade média do pistão acima de 9.5 m/s.',
      warn_beam_overspeed: 'Aviso: balancim Watt Beam acima do regime seguro (>65 RPM).',
      warn_engine_overpressure: 'Aviso: pressão muito acima do nominal para esta arquitetura.',
    },

    types: {
      watt_beam: {
        name: 'Balancim de Watt (Beam)',
        badge: '1776 · ATMOSFÉRICO / CONDENSADOR',
        era: 'Revolução Industrial',
        desc: 'O ícone de James Watt: cilindro vertical gigante com condensador separado, grande balancim oscilante no topo e volante colossal de baixa rotação.',
        specs: '1 Cil · 12–45 RPM · 1–5 bar',
      },
      locomotive: {
        name: 'Locomotiva Stephenson',
        badge: '1829–1948 · ALTA PRESSÃO',
        era: 'Era Ferroviária',
        desc: 'Dois cilindros horizontais de duplo efeito com distribuição Walschaerts e escape direto na chaminé (blastpipe) para avivar a fornalha.',
        specs: '2 Cil · 40–350 RPM · 10–22 bar',
      },
      corliss: {
        name: 'Estacionário Corliss',
        badge: '1849 · VÁLVULAS ROTATIVAS',
        era: 'Fábricas & Moinhos',
        desc: 'Quatro válvulas cilíndricas rotativas comandadas por prato oscilante e regulador centrífugo de Watt, oferecendo controlo de cut-off cirúrgico.',
        specs: '1–2 Cil · 30–140 RPM · 6–14 bar',
      },
      compound_marine: {
        name: 'Marítimo Tripla Expansão',
        badge: '1885 · COMPOUND HP / IP / LP',
        era: 'Transatlânticos',
        desc: 'O vapor expande sequencialmente por três cilindros de diâmetro crescente (Alta, Média e Baixa Pressão) antes de ir para o condensador a vácuo.',
        specs: '3 Cil · 40–190 RPM · 12–24 bar',
      },
      uniflow: {
        name: 'Uniflow Alta Eficiência',
        badge: '1908 · FLUXO UNIDIRECIONAL',
        era: 'Vapor Moderno',
        desc: 'Admissão por válvulas poppet nas cabeças e escape por janelas centrais, reduzindo drasticamente a condensação interna e permitindo maior RPM.',
        specs: '2–4 Cil · 100–600 RPM · 14–30 bar',
      },
      turbine: {
        name: 'Turbina a Vapor Parsons',
        badge: '1884+ · ROTOR MULTI-ESTÁGIO',
        era: 'Propulsão & Centrais',
        desc: 'Vapor sobreaquecido a alta pressão expande através de coroas sucessivas de pás rotativas, entregando rotação contínua sem pistões.',
        specs: 'Multi-Estágio · 1000–5000 RPM · 20–60 bar',
      },
    },

    optBoiler: {
      'Fire-Tube': 'Tubos de Fumo (Locomotiva)',
      'Water-Tube': 'Tubos de Água (Alta Pressão)',
      Cornish: 'Cornish / Lancashire',
      'Flash Steam': 'Serpentina Rápida (Flash)',
    },
    optFuel: {
      'Carvão Antracite': 'Carvão Antracite',
      'Lenha / Biomassa': 'Lenha / Biomassa',
      'Fuelóleo Pesado': 'Fuelóleo Pesado',
      'Coque / Turfa': 'Coque / Turfa',
    },
    optSuperheat: {
      Saturado: 'Vapor Saturado',
      'Moderado (+60°C)': 'Sobreaquecido (+60°C)',
      'Alto (+150°C)': 'Alta Sobreaquec. (+150°C)',
    },
    optCondenser: {
      Atmosférico: 'Escape Atmosférico (Chuff)',
      'Jato de Água': 'Condensador a Jato',
      'Superfície (Vácuo)': 'Condensador Superfície (Vácuo)',
    },
    optActing: {
      'Simples Efeito': 'Simples Efeito (1 face)',
      'Duplo Efeito': 'Duplo Efeito (2 faces)',
    },
    optValveGear: {
      'Corrediça D': 'Válvula de Corrediça D',
      Stephenson: 'Setor de Stephenson',
      Walschaerts: 'Distribuição Walschaerts',
      'Corliss Rotativa': 'Válvulas Rotativas Corliss',
      'Poppet Uniflow': 'Válvulas Poppet Uniflow',
      'Bocal Fixo': 'Bocais Convergentes (Turbina)',
    },
    optFlywheel: {
      Leve: 'Leve / Manivela',
      Padrão: 'Padrão Ferro Fundido',
      'Volante Industrial': 'Volante Industrial Raiado',
      'Colossal Beam': 'Volante Colossal (Beam)',
    },
    optGovernor: {
      Manual: 'Manual (Regulador)',
      'Watt Centrífugo': 'Centrífugo de Watt',
      'Porter Alta Vel.': 'Porter Contrapeso',
      'Hartnell Mola': 'Hartnell de Mola',
    },
  },
  en: {
    modePill: 'STEAM · CLASSIC ERA',
    backLauncher: '← Home',
    liveBadge: 'LIVE',
    pageTitles: [
      '1 · BOILER & STEAM',
      '2 · CYLINDERS & VALVES',
      '3 · FLYWHEEL & GOVERNOR',
      '4 · ENGINE TYPE & DYNO',
    ],
    prevPageTitle: 'Previous page',
    nextPageTitle: 'Next page',
    cutaway: 'Cutaway View',
    explodedOn: 'Exploded View: ON',
    explodedOff: 'Exploded View',
    explodedTitle: 'Read-only exploded inspection view',
    autoRotate: 'Auto-Rotate',
    resetView: 'Reset View',
    settings: 'Settings',

    winTypeTitle: 'TYPE OF STEAM ENGINE',
    winTypeSubtitle: 'HISTORICAL ARCHITECTURE & KINEMATICS',
    winConfigTitle: 'STEAM ENGINE CONFIGURATION',
    winConfigSubtitle: 'BOILER · VALVE GEAR · MECHANICS',
    winDynoTitle: 'TELEMETRY · DYNO & P-V INDICATOR',
    winDynoSubtitle: 'WATT INDICATOR LOOP & TORQUE CURVE',

    tabBoiler: 'Boiler & Steam',
    tabCylinders: 'Cylinders & Valves',
    tabMechanics: 'Flywheel & Governor',

    lblBoilerType: 'BOILER TYPE',
    lblFuelType: 'FUEL SOURCE',
    lblPressure: 'BOILER PRESSURE (BAR)',
    lblSuperheat: 'SUPERHEATER',
    lblCondenser: 'CONDENSER',
    lblCylinders: 'CYLINDERS / STAGES',
    lblActing: 'PISTON ACTION',
    lblBore: 'CYLINDER BORE (mm)',
    lblStroke: 'PISTON STROKE (mm)',
    lblValveGear: 'VALVE GEAR',
    lblCutoff: 'STEAM CUT-OFF (%)',
    lblFlywheel: 'FLYWHEEL MASS',
    lblGovernor: 'GOVERNOR',
    lblMaxRpm: 'MAX OPERATING RPM',
    lblReverser: 'REVERSER LINK',

    reverserForward: 'Forward Gear',
    reverserReverse: 'Reverse Gear',

    btnStartSteam: 'Open Regulator',
    btnStopSteam: 'Shut Steam',
    lblRegulator: 'STEAM REGULATOR',
    btnSlowMo: 'Slow Mo',
    btnWhistle: 'Whistle',

    telRpm: 'SPEED',
    telPressure: 'BOILER',
    telCutoff: 'CUT-OFF',
    telPower: 'POWER',
    telTorque: 'TORQUE',

    dynoSection: 'DYNO CURVES',
    pvSection: 'P-V INDICATOR DIAGRAM',
    legendPower: 'Power',
    legendTorque: 'Torque',
    steamOffReadout: 'Regulator closed',

    statMep: 'MEAN EFF. PRESS.',
    statIndicated: 'INDICATED POWER',
    statEff: 'THERMAL EFF.',
    statSteamFlow: 'STEAM FLOW',
    statFuel: 'FUEL BURN',
    statPistonSpeed: 'PISTON SPEED',

    launchStatusSteam: 'BOILER PRESSURE · THE STEAM ERA',
    launchTitleSteam: 'Steam Engine',

    warnings: {
      warn_boiler_overpressure: 'Warning: pressure exceeds safe rating for this boiler type.',
      warn_piston_speed: 'Warning: mean piston speed exceeds 9.5 m/s.',
      warn_beam_overspeed: 'Warning: Watt walking beam exceeds safe speed (>65 RPM).',
      warn_engine_overpressure: 'Warning: pressure far above nominal for this architecture.',
    },

    types: {
      watt_beam: {
        name: 'Watt Beam Engine',
        badge: '1776 · CONDENSING BEAM',
        era: 'Industrial Revolution',
        desc: 'James Watt’s landmark engine: tall vertical cylinder with separate condenser, overhead oscillating walking beam, and colossal spoked flywheel.',
        specs: '1 Cyl · 12–45 RPM · 1–5 bar',
      },
      locomotive: {
        name: 'Stephenson Locomotive',
        badge: '1829–1948 · HIGH-PRESSURE',
        era: 'Railway Era',
        desc: 'Twin horizontal double-acting cylinders with Walschaerts valve gear and blastpipe stack exhaust creating the iconic steam chuff.',
        specs: '2 Cyl · 40–350 RPM · 10–22 bar',
      },
      corliss: {
        name: 'Corliss Mill Engine',
        badge: '1849 · ROTARY VALVES',
        era: 'Factory Powerhouse',
        desc: 'Four cylindrical rotary valves driven by an oscillating wrist-plate and Watt flyball governor for razor-sharp cut-off control.',
        specs: '1–2 Cyl · 30–140 RPM · 6–14 bar',
      },
      compound_marine: {
        name: 'Triple-Expansion Marine',
        badge: '1885 · COMPOUND HP / IP / LP',
        era: 'Ocean Liners',
        desc: 'Steam expands sequentially across three stepped-diameter cylinders (High, Intermediate, Low pressure) into a vacuum surface condenser.',
        specs: '3 Cyl · 40–190 RPM · 12–24 bar',
      },
      uniflow: {
        name: 'Uniflow High-Speed',
        badge: '1908 · ONE-WAY STEAM FLOW',
        era: 'Late Reciprocating',
        desc: 'Poppet admission valves at the hot cylinder heads with central exhaust ports minimize thermal condensation losses at higher RPM.',
        specs: '2–4 Cyl · 100–600 RPM · 14–30 bar',
      },
      turbine: {
        name: 'Parsons Steam Turbine',
        badge: '1884+ · MULTI-STAGE ROTOR',
        era: 'Marine & Power',
        desc: 'High-pressure superheated steam expands smoothly across multi-stage bladed turbine discs, delivering vibration-free rotary power.',
        specs: 'Multi-Stage · 1000–5000 RPM · 20–60 bar',
      },
    },

    optBoiler: {
      'Fire-Tube': 'Fire-Tube (Locomotive)',
      'Water-Tube': 'Water-Tube (High Pressure)',
      Cornish: 'Cornish / Lancashire',
      'Flash Steam': 'Flash Coil Boiler',
    },
    optFuel: {
      'Carvão Antracite': 'Anthracite Coal',
      'Lenha / Biomassa': 'Wood / Biomass',
      'Fuelóleo Pesado': 'Heavy Fuel Oil',
      'Coque / Turfa': 'Coke / Peat',
    },
    optSuperheat: {
      Saturado: 'Saturated Steam',
      'Moderado (+60°C)': 'Moderate Superheat (+60°C)',
      'Alto (+150°C)': 'High Superheat (+150°C)',
    },
    optCondenser: {
      Atmosférico: 'Atmospheric Exhaust',
      'Jato de Água': 'Jet Condenser',
      'Superfície (Vácuo)': 'Surface Condenser (Vacuum)',
    },
    optActing: {
      'Simples Efeito': 'Single-Acting (1 side)',
      'Duplo Efeito': 'Double-Acting (2 sides)',
    },
    optValveGear: {
      'Corrediça D': 'D-Slide Valve',
      Stephenson: 'Stephenson Link',
      Walschaerts: 'Walschaerts Gear',
      'Corliss Rotativa': 'Corliss Rotary Valves',
      'Poppet Uniflow': 'Uniflow Poppet Valves',
      'Bocal Fixo': 'Convergent Nozzles (Turbine)',
    },
    optFlywheel: {
      Leve: 'Light / Crank Disc',
      Padrão: 'Standard Cast Iron',
      'Volante Industrial': 'Heavy Mill Flywheel',
      'Colossal Beam': 'Colossal Beam Flywheel',
    },
    optGovernor: {
      Manual: 'Manual (Regulator)',
      'Watt Centrífugo': 'Watt Flyball',
      'Porter Alta Vel.': 'Porter Weighted',
      'Hartnell Mola': 'Hartnell Spring',
    },
  },
};
