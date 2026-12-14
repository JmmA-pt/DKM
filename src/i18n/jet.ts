import type { AppLang, JetEngineTypeId } from '../types/powertrain';

export interface JetTypeI18nEntry {
  name: string;
  badge: string;
  era: string;
  desc: string;
  specs: string;
}

export interface JetTranslations {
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

  winDynoTitle: string;

  lblIntakeType: string;
  lblBpr: string;
  lblCompStages: string;
  lblOpr: string;
  lblFanDiam: string;
  lblBladeMat: string;
  lblCombustor: string;
  lblFuelType: string;
  lblTit: string;
  lblTurbStages: string;
  lblSpools: string;
  lblFuelFlow: string;
  lblAfterburner: string;
  lblNozzleType: string;
  lblCycleMode: string;
  lblMaxRpm: string;
  lblReverser: string;

  reverserClosed: string;
  reverserDeployed: string;

  btnStartJet: string;
  btnStopJet: string;
  lblThrottle: string;
  btnSlowMo: string;
  btnAfterburner: string;
  abDisabledTitle: string;

  telRpm: string;
  telEgt: string;
  telThrust: string;
  telOpr: string;
  telTsfc: string;

  dynoSection: string;
  stationSection: string;
  legendPower: string;
  legendTorque: string;
  jetOffReadout: string;

  statDryThrust: string;
  statWetThrust: string;
  statTsfc: string;
  statEgt: string;
  statJetVel: string;
  statTwr: string;

  launchStatusJet: string;
  launchTitleJet: string;

  warnings: Record<string, string>;
  types: Record<JetEngineTypeId, JetTypeI18nEntry>;

  optIntake: Record<string, string>;
  optBladeMat: Record<string, string>;
  optCombustor: Record<string, string>;
  optFuel: Record<string, string>;
  optSpools: Record<string, string>;
  optAfterburner: Record<string, string>;
  optNozzle: Record<string, string>;
  optCycle: Record<string, string>;
}

export const JET_I18N: Record<AppLang, JetTranslations> = {
  pt: {
    modePill: 'JATO · TURBINA A GÁS',
    backLauncher: '← Início',
    liveBadge: 'TEMPO REAL',
    pageTitles: [
      '1 · ADMISSÃO & COMPRESSOR',
      '2 · CÂMARA & COMBUSTÍVEL',
      '3 · PÓS-COMBUSTOR & BOCAL',
      '4 · TIPO DE MOTOR & EMPUXO',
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

    winDynoTitle: 'TELEMETRIA · EMPUXO & ESTAÇÕES',

    lblIntakeType: 'TIPO DE ADMISSÃO',
    lblBpr: 'BYPASS RATIO (BPR)',
    lblCompStages: 'ESTÁGIOS COMPRESSOR',
    lblOpr: 'RAZÃO DE PRESSÃO (OPR)',
    lblFanDiam: 'DIÂMETRO ENTRADA (mm)',
    lblBladeMat: 'MATERIAL DAS PÁS',
    lblCombustor: 'CÂMARA DE COMBUSTÃO',
    lblFuelType: 'COMBUSTÍVEL',
    lblTit: 'TEMP. TURBINA TIT (°C)',
    lblTurbStages: 'ESTÁGIOS DE TURBINA',
    lblSpools: 'ARQUITETURA EIXOS',
    lblFuelFlow: 'TAXA INJEÇÃO (%)',
    lblAfterburner: 'PÓS-COMBUSTOR (AB)',
    lblNozzleType: 'TIPO DE BOCAL',
    lblCycleMode: 'CICLO / PROPULSOR',
    lblMaxRpm: 'ROTAÇÃO MÁX. N1 (RPM)',
    lblReverser: 'INVERSOR DE EMPUXO',

    reverserClosed: 'Fechado (Empuxo Direto)',
    reverserDeployed: 'Ativo (Thrust Reverser)',

    btnStartJet: 'Ligar Turbina',
    btnStopJet: 'Cortar Combustível',
    lblThrottle: 'MANETE DE POTÊNCIA',
    btnSlowMo: 'Slow Mo',
    btnAfterburner: 'Afterburner',
    abDisabledTitle: 'Pós-combustor indisponível neste motor ou ciclo',

    telRpm: 'ROTAÇÃO N1',
    telEgt: 'EGT',
    telThrust: 'EMPUXO',
    telOpr: 'OPR',
    telTsfc: 'TSFC',

    dynoSection: 'CURVA POTÊNCIA / EMPUXO',
    stationSection: 'PERFIL DE ESTAÇÕES (S0→S9)',
    legendPower: 'Potência Eq.',
    legendTorque: 'Binário Eq.',
    jetOffReadout: 'Turbina parada',

    statDryThrust: 'EMPUXO SECO',
    statWetThrust: 'PÓS-COMBUSTÃO',
    statTsfc: 'CONSUMO TSFC',
    statEgt: 'EGT MÁX.',
    statJetVel: 'VEL. EXAUSTÃO',
    statTwr: 'EMPUXO / PESO',

    launchStatusJet: 'IGNIÇÃO · PÓS-COMBUSTÃO ATIVA',
    launchTitleJet: 'Motor a Jato',

    warnings: {
      warn_blade_overtemp: 'Aviso: TIT excede o limite térmico do material das pás.',
      warn_compressor_surge: 'Aviso: OPR elevado para este número de estágios (risco de surge).',
      warn_turboprop_ab: 'Aviso: Pós-combustor não é suportado em turbopropulsores.',
      warn_ab_unsupported: 'Aviso: Pós-combustor indisponível nesta arquitetura de motor.',
    },

    types: {
      turbojet_centrifugal: {
        name: 'Turbojato Centrífugo',
        badge: '1939 · WHITTLE / HEINKEL',
        era: 'Alvorada do Jato',
        desc: 'Compressor centrífugo radial de fluxo único e câmaras individuais (canular). Pioneiro nos primeiros jatos da aviação.',
        specs: 'BPR 0.0 · OPR 4.5 · 16500 RPM',
      },
      turbojet_axial: {
        name: 'Turbojato Axial Clássico',
        badge: '1944 · FLUXO AXIAL PURO',
        era: 'Era Supersónica',
        desc: 'Múltiplos estágios de compressor axial fino e bocal convergente-divergente com pós-combustão para Mach 2+.',
        specs: 'BPR 0.0 · OPR 13.5 · Pós-Comb.',
      },
      turboprop: {
        name: 'Turbopropulsor (Turboprop)',
        badge: '1953 · HÉLICE REDUTORA',
        era: 'Eficiência Regional',
        desc: 'Gerador de gás aciona caixa redutora frontal e hélice multipás de passo variável, entregando enorme tração a baixa velocidade.',
        specs: 'Hélice Frontal · OPR 14 · 6 Estágios',
      },
      ramjet: {
        name: 'Ramjet Supersónico',
        badge: '1958 · ESTATORREATOR PURO',
        era: 'Mach 2.5–4.0',
        desc: 'Sem compressor nem turbina rotativa: usa cone supersónico de choque para comprimir o ar em voo até OPR elevados.',
        specs: '0 Estágios Rot. · Mach 3.5 · Pós-Comb.',
      },
      turbofan_low: {
        name: 'Turbofan Militar (Baixo Bypass)',
        badge: '1960 · CAÇA PÓS-COMBUSTOR',
        era: 'Caças Supersónicos',
        desc: 'Fan compacto de baixo bypass com mistura de fluxo, pós-combustor de alta energia e bocal convergente-divergente.',
        specs: 'BPR 0.6 · OPR 28 · Con-Di',
      },
      turboramjet: {
        name: 'Turboramjet Mach 3+',
        badge: '1964 · CONE CHOQUE / BLEED',
        era: 'Reconhecimento Mach 3',
        desc: 'Cone frontal móvel de ondas de choque e tubos externos de bypass direto para o pós-combustor a velocidades extremas.',
        specs: 'Cone Mach 3 · Tubos Bleed · BPR 0.3',
      },
      turbofan_high: {
        name: 'Turbofan Alto Bypass',
        badge: '1969 · WIDE-BODY COMERCIAL',
        era: 'Aviação Comercial',
        desc: 'Fan frontal em compósito de carbono (BPR 9.6), arquitetura tri-eixo e bocal Chevron silencioso para máxima autonomia.',
        specs: 'BPR 9.6 · OPR 40 · 3 Eixos',
      },
      propfan: {
        name: 'Propfan / Open Rotor',
        badge: '1986 · HÉLICE CONTRA-ROTATIVA',
        era: 'Ultra-Eficiência Mach 0.8',
        desc: 'Duas fileiras de pás em flecha contra-rotativas sem carenagem externa, unindo economia de turboprop à velocidade de jato.',
        specs: 'Contra-Rotativo · OPR 36 · BPR 12',
      },
      turbofan_geared: {
        name: 'Turbofan Geared (GTF)',
        badge: '2016 · CAIXA PLANETÁRIA',
        era: 'Nova Geração Comercial',
        desc: 'Redutor planetário permite que o fan de Ø2000mm rode lento enquanto o núcleo compacto atinge OPR 54 com 6 estágios.',
        specs: 'Ø2000mm · OPR 54 · BPR 12',
      },
      scramjet: {
        name: 'Scramjet Hipersónico',
        badge: '2020 · COMBUSTÃO SUPERSÓNICA',
        era: 'Voo Hipersónico Mach 6+',
        desc: 'Rampa frontal hipersónica em cunha e combustão em fluxo supersónico com Hidrogénio Líquido sem partes rotativas.',
        specs: 'Rampa Mach 6+ · OPR 140 · LH2',
      },
    },

    optIntake: {
      'Subsonic Pitot': 'Pitot Subsónica',
      'Supersonic Cone': 'Cone Supersónico',
      'Diverterless DSI': 'DSI Furtiva',
      'Scramjet Wedge': 'Rampa Hipersónica Scramjet',
    },
    optBladeMat: {
      'Liga de Titânio': 'Liga de Titânio',
      'Inconel 718': 'Superliga Inconel 718',
      'Compósito Carbono': 'Compósito Fibra Carbono',
    },
    optCombustor: {
      Canular: 'Canular (Câmaras Separadas)',
      Anular: 'Anular Contínua',
      'Can-Anular': 'Can-Anular Híbrida',
    },
    optFuel: {
      'Jet-A1 (Querosene)': 'Jet-A1 (Querosene)',
      'JP-8 Militar': 'JP-8 Militar',
      'SAF Biocombustível': 'SAF Sustentável',
      'Hidrogénio Líquido': 'Hidrogénio Líquido (LH2)',
    },
    optSpools: {
      '1 Eixo': '1 Eixo (Single Spool)',
      '2 Eixos': '2 Eixos (N1 + N2)',
      '3 Eixos': '3 Eixos (N1 + N2 + N3)',
    },
    optAfterburner: {
      Desligado: 'Desligado (Dry)',
      'Pós-Combustor Padrão': 'Pós-Combustor Padrão',
      'Pós-Combustor Máx.': 'Pós-Combustor Máximo',
    },
    optNozzle: {
      'Convergente Fixo': 'Convergente Fixo',
      'Convergente-Divergente': 'Convergente-Divergente (Pétalas)',
      'Chevron Silenciador': 'Chevron Silenciador',
    },
    optCycle: {
      Turbojato: 'Turbojato Puro',
      Turbofan: 'Turbofan (Fan + Bypass)',
      Turboprop: 'Turbopropulsor (Hélice)',
      Propfan: 'Propfan (Contra-Rotativo)',
      Ramjet: 'Ramjet (Estatorreator)',
      Scramjet: 'Scramjet (Hipersónico)',
    },
  },
  en: {
    modePill: 'JET · GAS TURBINE',
    backLauncher: '← Home',
    liveBadge: 'LIVE',
    pageTitles: [
      '1 · INTAKE & COMPRESSOR',
      '2 · COMBUSTOR & FUEL',
      '3 · AFTERBURNER & NOZZLE',
      '4 · ENGINE TYPE & THRUST',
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

    winDynoTitle: 'TELEMETRY · THRUST & STATIONS',

    lblIntakeType: 'INTAKE TYPE',
    lblBpr: 'BYPASS RATIO (BPR)',
    lblCompStages: 'COMPRESSOR STAGES',
    lblOpr: 'PRESSURE RATIO (OPR)',
    lblFanDiam: 'INLET DIAMETER (mm)',
    lblBladeMat: 'BLADE MATERIAL',
    lblCombustor: 'COMBUSTOR TYPE',
    lblFuelType: 'FUEL GRADE',
    lblTit: 'TURBINE INLET TEMP (°C)',
    lblTurbStages: 'TURBINE STAGES',
    lblSpools: 'SPOOL LAYOUT',
    lblFuelFlow: 'INJECTION RATE (%)',
    lblAfterburner: 'AFTERBURNER (AUGMENTOR)',
    lblNozzleType: 'EXHAUST NOZZLE',
    lblCycleMode: 'PROPULSION CYCLE',
    lblMaxRpm: 'MAX N1 SPEED (RPM)',
    lblReverser: 'THRUST REVERSER',

    reverserClosed: 'Stowed (Forward Thrust)',
    reverserDeployed: 'Deployed (Reverser)',

    btnStartJet: 'Spool Turbine',
    btnStopJet: 'Fuel Cutoff',
    lblThrottle: 'THROTTLE LEVER',
    btnSlowMo: 'Slow Mo',
    btnAfterburner: 'Afterburner',
    abDisabledTitle: 'Afterburner is unavailable on this engine or cycle',

    telRpm: 'N1 SPEED',
    telEgt: 'EGT',
    telThrust: 'THRUST',
    telOpr: 'OPR',
    telTsfc: 'TSFC',

    dynoSection: 'EQUIV. POWER / TORQUE',
    stationSection: 'STATION PROFILE (S0→S9)',
    legendPower: 'Equiv. Power',
    legendTorque: 'Equiv. Torque',
    jetOffReadout: 'Turbine spooled down',

    statDryThrust: 'DRY THRUST',
    statWetThrust: 'WET (AB) THRUST',
    statTsfc: 'TSFC',
    statEgt: 'MAX EGT',
    statJetVel: 'EXHAUST VEL.',
    statTwr: 'THRUST / WEIGHT',

    launchStatusJet: 'IGNITION · AFTERBURNER ENGAGED',
    launchTitleJet: 'Jet Engine',

    warnings: {
      warn_blade_overtemp: 'Warning: TIT exceeds thermal limit of selected blade material.',
      warn_compressor_surge: 'Warning: OPR is too high for stage count (compressor surge risk).',
      warn_turboprop_ab: 'Warning: Afterburner is not supported on turboprop engines.',
      warn_ab_unsupported: 'Warning: Afterburner is unavailable on this engine architecture.',
    },

    types: {
      turbojet_centrifugal: {
        name: 'Centrifugal Turbojet',
        badge: '1939 · WHITTLE / HEINKEL',
        era: 'Dawn of Jet Flight',
        desc: 'Single radial centrifugal impeller compressor feeding separate canular combustion chambers. The birthplace of jet propulsion.',
        specs: 'BPR 0.0 · OPR 4.5 · 16500 RPM',
      },
      turbojet_axial: {
        name: 'Axial-Flow Turbojet',
        badge: '1944 · PURE AXIAL FLOW',
        era: 'Supersonic Era',
        desc: 'Slim multi-stage axial compressor and convergent-divergent afterburning nozzle engineered for Mach 2+ flight.',
        specs: 'BPR 0.0 · OPR 13.5 · Afterburner',
      },
      turboprop: {
        name: 'Geared Turboprop',
        badge: '1953 · REDUCTION PROPELLER',
        era: 'Regional Efficiency',
        desc: 'Gas-generator turbine drives a front planetary reduction gearbox and wide multi-blade propeller for high low-speed thrust.',
        specs: 'Front Prop · OPR 14 · 6 Stages',
      },
      ramjet: {
        name: 'Supersonic Ramjet',
        badge: '1958 · PURE ATHODYD',
        era: 'Mach 2.5–4.0',
        desc: 'Zero rotating compressor or turbine blades: relies on a supersonic shock cone to compress incoming air for combustion.',
        specs: '0 Rotating Stages · Mach 3.5',
      },
      turbofan_low: {
        name: 'Low-Bypass Fighter Turbofan',
        badge: '1960 · AUGMENTED FIGHTER',
        era: 'Supersonic Fighters',
        desc: 'Compact low-bypass fan mixing cold bypass air with an afterburning core and convergent-divergent variable petal nozzle.',
        specs: 'BPR 0.6 · OPR 28 · Con-Di',
      },
      turboramjet: {
        name: 'Mach 3+ Turboramjet',
        badge: '1964 · SHOCK CONE / BLEED',
        era: 'High-Mach Recon',
        desc: 'Translating supersonic shock-cone inlet and external bypass bleed ducts feeding the afterburner at extreme Mach speeds.',
        specs: 'Shock Cone · Bleed Ducts · BPR 0.3',
      },
      turbofan_high: {
        name: 'High-Bypass Commercial Turbofan',
        badge: '1969 · WIDE-BODY AIRLINER',
        era: 'Commercial Aviation',
        desc: 'Large carbon-composite front fan (BPR 9.6), 3-spool core, and acoustic Chevron nozzle for peak range and low noise.',
        specs: 'BPR 9.6 · OPR 40 · 3-Spool',
      },
      propfan: {
        name: 'Propfan / Open Rotor',
        badge: '1986 · CONTRA-ROTATING UDF',
        era: 'Mach 0.8 Ultra-Efficiency',
        desc: 'Twin unducted contra-rotating scimitar propellers combining turboprop fuel economy with near-turbofan cruise speeds.',
        specs: 'Contra-Rotating · OPR 36 · BPR 12',
      },
      turbofan_geared: {
        name: 'Geared Turbofan (GTF)',
        badge: '2016 · PLANETARY GEARBOX',
        era: 'Modern Airliners',
        desc: 'Front planetary reduction gear lets a Ø2000mm ultra-high bypass fan spin slowly ahead of a compact OPR 54 6-stage core.',
        specs: 'Ø2000mm · OPR 54 · BPR 12',
      },
      scramjet: {
        name: 'Hypersonic Scramjet',
        badge: '2020 · SUPERSONIC COMBUSTION',
        era: 'Hypersonic Mach 6+',
        desc: 'Hypersonic shock-wedge inlet and liquid-hydrogen supersonic combustion channel with zero moving rotor stages.',
        specs: 'Shock Wedge · OPR 140 · LH2',
      },
    },

    optIntake: {
      'Subsonic Pitot': 'Subsonic Pitot',
      'Supersonic Cone': 'Supersonic Shock Cone',
      'Diverterless DSI': 'Stealth DSI Inlet',
      'Scramjet Wedge': 'Hypersonic Scramjet Wedge',
    },
    optBladeMat: {
      'Liga de Titânio': 'Titanium Alloy',
      'Inconel 718': 'Inconel 718 Superalloy',
      'Compósito Carbono': 'Carbon Composite',
    },
    optCombustor: {
      Canular: 'Canular (Individual Cans)',
      Anular: 'Annular Ring',
      'Can-Anular': 'Can-Annular',
    },
    optFuel: {
      'Jet-A1 (Querosene)': 'Jet-A1 (Kerosene)',
      'JP-8 Militar': 'JP-8 Military',
      'SAF Biocombustível': 'Sustainable SAF',
      'Hidrogénio Líquido': 'Liquid Hydrogen (LH2)',
    },
    optSpools: {
      '1 Eixo': '1-Spool',
      '2 Eixos': '2-Spool (N1 + N2)',
      '3 Eixos': '3-Spool (N1 + N2 + N3)',
    },
    optAfterburner: {
      Desligado: 'Off (Dry)',
      'Pós-Combustor Padrão': 'Standard Afterburner',
      'Pós-Combustor Máx.': 'Full Max Afterburner',
    },
    optNozzle: {
      'Convergente Fixo': 'Fixed Convergent',
      'Convergente-Divergente': 'Convergent-Divergent',
      'Chevron Silenciador': 'Acoustic Chevron',
    },
    optCycle: {
      Turbojato: 'Pure Turbojet',
      Turbofan: 'Turbofan (Bypass Fan)',
      Turboprop: 'Geared Turboprop',
      Propfan: 'Propfan (Open Rotor)',
      Ramjet: 'Ramjet (Athodyd)',
      Scramjet: 'Hypersonic Scramjet',
    },
  },
};
