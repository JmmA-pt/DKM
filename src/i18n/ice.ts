export const ICE_I18N = {
    pt: {
        explodedOn: 'Sair Explosiva',
        explodedOff: 'Vista Explosiva',
        explodedTitle: 'Vista explosiva de inspeção (apenas leitura, não modificável)',
        langBtn: 'PT → EN',
        langBtnTitle: 'Mudar idioma (Português / English)',
        hint: 'Arrastar fundo: rodar · Scroll: zoom · Botão dir.: mover',
        startEngine: 'Ligar Motor',
        stopEngine: 'Desligar Motor',
        throttleLabel: 'ACELERADOR',
        throttleTitle: 'Posição do acelerador (0% – 100%) · Arraste ou prima Espaço para 100%',
        throttleAria: 'Posição do acelerador em percentagem',
        slowMo: 'Slow Mo',
        slowMoTitle: 'Alternar câmara lenta: 1x → 2x → 5x → 10x → Desligado',
        soundOn: 'Som On',
        soundOff: 'Som Off',
        soundTitle: 'Ativar ou silenciar o som do motor',
        unitBtnTitle: 'Alternar unidades entre kW / Nm e hp / lb-ft',
        telRpm: 'ROTAÇÃO ATUAL',
        telGear: 'MUDANÇA',
        gearTitle: 'Mudanças: prima Q (reduzir) ou E (subir)',
        gearDownTitle: 'Reduzir mudança (Q)',
        gearUpTitle: 'Subir mudança (E)',
        dynoTitle: 'DYNO CURVES',
        estPower: 'POTÊNCIA EST.',
        estTorque: 'BINÁRIO EST.',
        powerWord: 'Potência',
        torqueWord: 'Binário',
        totalWord: 'Total',
        iceWord: 'Comb.',
        evWord: 'EV',
        hybridWord: 'Híbrido',
        dynoLegendIce: 'Base Combustão (tracejado)',
        engineOff: 'Motor desligado',
        cursorPrefix: 'Cursor',
        liveBadge: 'TEMPO REAL',
        elViewBoth: 'Conjunto Elétrico (Motor + Bateria)',
        elViewMotor: 'Só Motor Elétrico',
        elViewBattery: 'Só Bateria HV',
        lblGbType: 'TIPO DE CAIXA',
        lblGbSpeeds: 'N.º DE MUDANÇAS',
        lblClutchType: 'TIPO DE EMBRAIAGEM',
        lblClutchCount: 'N.º DE EMBRAIAGENS (3 – 6)',
        lblGbFinal: 'RELAÇÃO FINAL (2 – 5)',
        lblGearRatios: 'TAMANHO DAS MUDANÇAS (0.4 – 5)',
        btnGearReset: 'Repor',
        lblExhType: 'TIPO DE ESCAPE',
        lblExhTips: 'SAÍDA / PONTEIRAS',
        lblExhJunction: 'UNIÃO / JUNÇÃO (B · VR · V · W)',
        exhJuncTitle: 'Disponível para motores Boxer (B), VR, V e W',
        exhSingleBankLabel: 'Bancada única',
        lblExhDiam: 'DIÂMETRO DO TUBO (mm)',
        gbTypeOpts: {
            'Manual': 'Manual (Sincronizada)',
            'Gated Manual': 'Manual Gated (Grelha H)',
            'Sequencial': 'Sequencial (Dog-Box)',
            'DCT': 'Dupla Embraiagem (DCT)',
            'Multi-Embraiagem': 'Multi-Embraiagem (3–6)',
            'Automática': 'Automática (Epicíclica)',
            'AMT': 'AMT (Automática Avançada)',
            'E-CVT': 'E-CVT (Híbrido Planetário)'
        },
        gbSpeedsEcvtTitle: 'E-CVT planetária tem variação contínua (sem mudanças fixas)',
        gbSpeedOpts: {
            '4': '4 Mudanças',
            '5': '5 Mudanças',
            '6': '6 Mudanças',
            '7': '7 Mudanças',
            '8': '8 Mudanças',
            '9': '9 Mudanças'
        },
        clutchOpts: {
            'Monodisco Orgânica': 'Monodisco Orgânica',
            'Cerâmica Racing': 'Cerâmica (Racing)',
            'Duplo Disco Aço': 'Duplo Disco Aço',
            'Carbono Multi-Disco': 'Carbono Multi-Disco',
            'Multi-Discos': 'Multi-Discos (5 Discos)',
            'Multi-Embraiagem': 'Multi-Embraiagem (3–6)',
            'Dupla Embraiagem': 'Dupla Embraiagem (K1+K2)',
            'Conversor de Binário': 'Conversor de Binário',
            'Sem Embraiagem (E-CVT)': 'Planetário Direto (E-CVT)'
        },
        clutchCountOpts: {
            '3': '3 Embraiagens',
            '4': '4 Embraiagens',
            '5': '5 Embraiagens',
            '6': '6 Embraiagens'
        },
        clutchEcvtLockedTitle: 'E-CVT planetária não usa embraiagem de fricção',
        clutchLockedByGbTitle: 'Tipo de embraiagem bloqueado pela arquitetura da caixa selecionada',
        gearRatioInvertedMsg: (pairs: Array<{ lowerGear: number; higherGear: number }>) =>
            `Relação invertida: ${pairs.map((p) => `${p.higherGear}ª > ${p.lowerGear}ª`).join(', ')}`,
        finalDriveOpts: {
            '2.92': '2.92:1 (Longa GT)',
            '3.42': '3.42:1 (Equilibrada)',
            '3.73': '3.73:1 (Desportiva)',
            '4.10': '4.10:1 (Curta Track)',
            '4.56': '4.56:1 (Drag / Rally)'
        },
        exhTypeOpts: {
            'OEM Catalisador': 'OEM c/ Catalisador',
            'Sport Cat-Back': 'Sport Cat-Back',
            'Inconel 4-1': 'Inconel Competição 4-1',
            'Titânio Valvetronic': 'Titânio Valvetronic',
            'Straight Pipe': 'Linha Direta (Straight)'
        },
        exhTipsOpts: {
            'Simples': 'Simples',
            'Dupla': 'Dupla',
            'Quádrupla': 'Quádrupla'
        },
        exhJunctionOpts: {
            'X-Pipe': 'X-Pipe Junction (Cruzado)',
            'H-Pipe': 'H-Pipe (Tubo Compensador)',
            'Y-Pipe': 'Y-Pipe (Junção 2-em-1)',
            'Coletor Merge': 'Coletor Merge (Cone Venturi)',
            'Sem União': 'Direto / Dual Independente'
        },
        exhJunctionShort: {
            'X-Pipe': 'X-Pipe',
            'H-Pipe': 'H-Pipe',
            'Y-Pipe': 'Y-Pipe 2-1',
            'Coletor Merge': 'Merge Cone',
            'Sem União': 'Direto'
        },
        exhFlowNotes: {
            'OEM Catalisador': 'Fluxo OEM c/ catalisador',
            'Sport Cat-Back': '+2.5% fluxo desportivo',
            'Inconel 4-1': '+4.5% competição Inconel',
            'Titânio Valvetronic': '+3.8% válvula ativa',
            'Straight Pipe': '+5.5% fluxo livre + pops'
        },
        lblSumArch: 'ARQUITETURA',
        lblSumDisp: 'CILINDRADA',
        lblSumAdm: 'ADMISSÃO & PRESSÃO',
        lblSumBuild: 'BLOCO & COMBUSTÍVEL',
        rotaryWord: 'Rotativo',
        compShort: 'Comp.',
        pistonWord: 'Pistão',
        rotorMatWord: 'Rotor',
        lblFormato: 'FORMATO',
        lblCilindros: 'N.º DE CILINDROS',
        lblRotors: 'N.º DE ROTORES',
        lblBore: 'DIÂMETRO (mm)',
        lblStroke: 'CURSO (mm)',
        lblVAngle: 'ÂNGULO EM V',
        lblV8Sound: 'TIPO DE V8',
        lblMaterial: 'MATERIAL DO MOTOR',
        lblPistonMaterial: 'MATERIAL DO PISTÃO',
        lblRotorMaterial: 'MATERIAL DO ROTOR',
        lblCamshaft: 'CAMSHAFT',
        lblValveType: 'TIPO DE VÁLVULAS',
        lblValves: 'VÁLVULAS / CIL.',
        lblWankelPorting: 'PORTING ROTATIVO',
        lblWankelApexSeals: 'SELOS (APEX SEALS)',
        lblWankelPorts: 'PORTAS / ROTOR',
        lblCiclo: 'CICLO (2T / 4T)',
        lblFlywheel: 'VOLANTE (FLYWHEEL)',
        lblDamper: 'HARMONIC DAMPER',
        lblDamperWeight: 'PESO DO DAMPER (kg)',
        damperWeightAria: 'Peso do harmonic damper em quilogramas (máximo 2000 kg)',
        damperIdealPrefix: 'Ideal',
        damperIdealTitle: (motorTag: string, kg: string, statusTxt: string) => `Sugestão para ${motorTag}: ${kg} kg (${statusTxt} · máx. 2000 kg) — clique para aplicar`,
        damperStatusOk: 'peso equilibrado',
        damperStatusLight: 'leve demais para este motor',
        damperStatusHeavy: 'acima do ideal',
        lblAdmissao: 'TIPO DE ADMISSÃO',
        lblTurboConfig: 'MULTI-TURBO',
        lblTwinchargeConfig: 'CONFIG. TWINCHARGE',
        lblFuelSystem: 'ALIMENTAÇÃO',
        lblIntakeType: 'TIPO DE INTAKE',
        lblIntakeMaterial: 'MATERIAL DA INTAKE',
        lblRadiatorType: 'TIPO DE RADIADOR',
        lblBoostControl: 'VÁLVULA / CONTROLO BOOST',
        lblCombustivel: 'COMBUSTÍVEL',
        lblTurboBoost: 'PRESSÃO TURBO (bar)',
        lblScBoost: 'PRESSÃO SUPERCHARGER (bar)',
        lblCr: 'COMPRESSÃO (:1)',
        lblRpm: 'ROTAÇÃO MÁX. (RPM)',
        lblHybridType: 'SISTEMA HÍBRIDO',
        lblEmotorArch: 'MOTOR ELÉTRICO (ARQ.)',
        lblEmotorKw: 'POTÊNCIA ELÉTRICA (kW)',
        lblBatteryArch: 'ARQ. DA BATERIA HV',
        lblBatteryChem: 'QUÍMICA BATERIA',
        lblBatteryKwh: 'CAPACIDADE (kWh)',
        lblEmWinding: 'ENROLAMENTO',
        lblEmCooling: 'ARREFECIMENTO EV',
        lblInverterType: 'INVERSOR / PCU',
        lblHvVoltage: 'TENSÃO HV',
        lblHybridMode: 'MODO DE ASSISTÊNCIA',
        lblCellFormat: 'FORMATO CÉLULAS',
        hybridTypeOpts: {
            'MHEV 48V': 'MHEV 48V (BSG P0/P1)',
            'HEV Power-Split': 'HEV Power-Split (Série-Par.)',
            'HEV Paralelo P2': 'HEV Paralelo (P2 Inline)',
            'PHEV P2+P4': 'PHEV e-AWD (P2 + P4)',
            'EREV Série': 'EREV / REEV (Série Puro)',
            'Hypercar MGU-K+H': 'Hypercar (MGU-K + MGU-H)'
        },
        hybridTypeShort: {
            'MHEV 48V': 'MHEV 48V',
            'HEV Power-Split': 'Power-Split',
            'HEV Paralelo P2': 'HEV P2',
            'PHEV P2+P4': 'PHEV P2+P4',
            'EREV Série': 'EREV Série',
            'Hypercar MGU-K+H': 'MGU-K+H'
        },
        emotorArchOpts: {
            'PMSM Radial': 'PMSM Radial (Ímanes N52)',
            'Axial Flux': 'Fluxo Axial (Disco YASA)',
            'EESM Bobinado': 'Rotor Bobinado (EESM)',
            'Motor Indução': 'Indução AC (Gaiola Cobre)',
            'In-Wheel Hub': 'In-Wheel (Cubo de Roda)'
        },
        emotorArchShort: {
            'PMSM Radial': 'PMSM',
            'Axial Flux': 'Axial Flux',
            'EESM Bobinado': 'EESM',
            'Motor Indução': 'Indução',
            'In-Wheel Hub': 'In-Wheel'
        },
        emotorWindingOpts: {
            'Hairpin Cobre': 'Hairpin Cobre',
            'Litz Alta Freq.': 'Fio Litz Alta Freq.',
            'Concentrado': 'Bobine Concentrada',
            'Alumínio Leve': 'Alumínio Leve'
        },
        emotorCoolingOpts: {
            'Ar (Aletas)': 'Ar (Aletas + Ventoinha)',
            'Glicol (Camisa)': 'Glicol (Camisa Água)',
            'Óleo Direto': 'Óleo Direto (Spray)',
            'Imersão Dielétrica': 'Imersão Dielétrica'
        },
        inverterOpts: {
            'MOSFET 48V': 'MOSFET 48V',
            'IGBT Silício': 'IGBT Silício',
            'SiC Dual 800V': 'SiC Dual High-Power',
            'GaN Alta Freq.': 'GaN Alta Frequência'
        },
        inverterShort: {
            'MOSFET 48V': '48V MOS',
            'IGBT Silício': 'IGBT',
            'SiC Dual 800V': 'SiC Dual',
            'GaN Alta Freq.': 'GaN'
        },
        hvVoltageOpts: {
            '48': '48 V (Mild Hybrid)',
            '400': '400 V (HV Padrão)',
            '800': '800 V (Ultra-Performance)'
        },
        hybridModeOpts: {
            'Equilibrado': 'Equilibrado (Auto)',
            'E-Boost Máximo': 'Sport / E-Boost Máx.',
            'Carga / Eco': 'Carga / Eco Sustain'
        },
        batteryArchOpts: {
            'Sub-Piso': 'Sub-Piso (Underfloor)',
            'T-Pack Central': 'Túnel Central (T-Pack)',
            'Traseira Compacta': 'Traseira Compacta',
            'Estrutural 800V': 'Estrutural 800V Monobloco'
        },
        batteryArchShort: {
            'Sub-Piso': 'Sub-Piso',
            'T-Pack Central': 'T-Pack',
            'Traseira Compacta': 'Traseira',
            'Estrutural 800V': 'Estrutural'
        },
        batteryChemOpts: {
            'NMC 811': 'NMC 811 (Alta Densidade)',
            'LFP (LiFePO4)': 'LFP (Ferro-Fosfato)',
            'NCA Performance': 'NCA (Alta Descarga)',
            'NiMH Clássica': 'NiMH (HEV Clássica)',
            'Supercondensador': 'Supercondensador (Burst)'
        },
        cellFormatOpts: {
            'Prismática': 'Prismática (Módulos)',
            'Cilíndrica 4680': 'Cilíndrica 2170 / 4680',
            'Blade (Lâmina)': 'Blade (Cell-to-Pack)',
            'Pouch (Bolsa)': 'Pouch (Empilhada)'
        },
        cylUnit: 'Cilindros',
        rotorUnit: 'Rotores',
        valvesUnit: 'Válvulas',
        fmtOpts: { I: 'I (Em Linha)', V: 'V (Em V)', VR: 'VR (V Estreito)', W: 'W (Em W)', B: 'B (Boxer)', WANKEL: 'Wankel (Rotativo)' },
        vOpts: { '60': '60° (Apertado)', '90': '90° (Aberto)' },
        v8SoundOpts: { Europeu: 'Europeu', Americano: 'Americano' },
        matOpts: {
            'Alumínio': 'Alumínio',
            'Ferro Fundido': 'Ferro Fundido',
            'Alumínio Billet': 'Alumínio Billet',
            'Forged': 'Forged (Forjado)',
            'Forged Heavy': 'Forged Heavy',
            'Magnésio': 'Magnésio',
            'Titanium': 'Titânio',
            'Titanium Billet': 'Titânio Billet',
            'Titanium Forged': 'Titânio Forged'
        },
        pistonMatOpts: {
            'Alumínio': 'Alumínio',
            'Forged': 'Forged',
            'Forged Heavy': 'Forged Heavy',
            'Titânio': 'Titânio'
        },
        camOpts: { 'DOHC': 'DOHC (Dupla)', 'SOHC': 'SOHC (Simples)', 'OHV': 'OHV (Varetas)', 'Freevalve': 'Freevalve (Sem Cames)' },
        vTypeOpts: { 'Molas': 'Molas Helicoidais', 'VVT': 'VVT (Variável)', 'Desmodrómico': 'Desmodrómico', 'Pneumático': 'Pneumático', 'Freevalve': 'Freevalve (Eletropneumático)', 'Reed Valve': 'Reed Valve (Lâminas)' },
        valvesOpts: { '4': '4 Válvulas', '2': '2 Válvulas' },
        wankelPortingOpts: {
            'Side Port': 'Side Port (OEM)',
            'Street Port': 'Street Port (Alargado)',
            'Half-Bridge': 'Half-Bridge Port',
            'Full-Bridge': 'Full-Bridge Port (Brap)',
            'Peripheral Port': 'Peripheral Port (Racing)'
        },
        wankelPortingShort: {
            'Side Port': 'Side Port',
            'Street Port': 'Street Port',
            'Half-Bridge': 'Half-Bridge',
            'Full-Bridge': 'Full-Bridge',
            'Peripheral Port': 'Peripheral'
        },
        wankelSealOpts: {
            'Aço 2mm OEM': 'Aço 2mm (OEM)',
            'Aço Nitretado 3mm': 'Aço Nitretado 3mm (Boost)',
            'Cerâmica Carbono': 'Cerâmica Carbono (Motorsport)'
        },
        wankelPortsOpts: {
            '4': '4 Portas (Padrão)',
            '6': '6 Portas (High-Power)'
        },
        wankelNoCamTitle: 'Wankel não usa cames nem válvulas — configura o porting rotativo, os selos de vértice e as portas por rotor',
        wankelCycleTitle: 'Motores Wankel operam sempre em ciclo de 4 tempos (4T)',
        reedLockedTitle: 'Motores de 2 tempos utilizam exclusivamente admissão por Reed Valve',
        twoStrokeNoCamTitle: 'Motores 2T com Reed Valve não utilizam árvore de cames nem válvulas de cabeça',
        flywheelOpts: {
            'Monomassa Aço': 'Monomassa (Aço)',
            'Dupla Massa': 'Dupla Massa (DMF)',
            'Aligeirado Cromoly': 'Aligeirado (Cromoly)',
            'Alumínio Billet': 'Alumínio Billet',
            'Carbono Multi-Disco': 'Carbono Multi-Disco'
        },
        flywheelShort: {
            'Monomassa Aço': 'Monomassa',
            'Dupla Massa': 'DMF',
            'Aligeirado Cromoly': 'Cromoly',
            'Alumínio Billet': 'Alum. Billet',
            'Carbono Multi-Disco': 'Carbono'
        },
        damperOpts: {
            'Elastómero OEM': 'Elastómero OEM',
            'Fluido Viscoso': 'Fluido Viscoso (Fluidampr)',
            'ATI Super Damper': 'ATI Super Damper',
            'Polia Sólida': 'Polia Sólida (Sem Damper)'
        },
        damperShort: {
            'Elastómero OEM': 'Damper OEM',
            'Fluido Viscoso': 'Fluidampr',
            'ATI Super Damper': 'ATI Damper',
            'Polia Sólida': 'Sem Damper'
        },
        admOpts: { 'Atmosférico': 'Atmosférico', 'Turbo': 'Turbo', 'Supercompressor': 'Supercompressor', 'Biturbo': 'Biturbo', 'Quad Turbo': 'Quad Turbo', 'Twincharge': 'Twincharge' },
        turboCfgOpts: { 'Paralelo': 'Paralelo', 'Sequencial': 'Sequencial', 'Compound': 'Compound (Série)' },
        fuelSystemOpts: { 'Injeção': 'Injeção', 'Carburador': 'Carburador' },
        fuelSystemShort: { 'Injeção': 'Injeção', 'Carburador': 'Carburador' },
        dieselFuelSystemTitle: 'Motores Diesel utilizam sistema de injeção',
        intakeTypeOpts: {
            'Plenum OEM': 'Plenum OEM',
            'ITBs': 'Corpos Individuais (ITBs)',
            'Dual-Plenum': 'Coletor Dual-Plenum',
            'Velocity Stacks': 'Velocity Stacks (Trombetas)',
            'Cold Air Intake': 'Cold Air Intake (CAI)'
        },
        intakeTypeShort: {
            'Plenum OEM': 'Plenum OEM',
            'ITBs': 'ITBs',
            'Dual-Plenum': 'Dual-Plenum',
            'Velocity Stacks': 'Vel. Stacks',
            'Cold Air Intake': 'CAI'
        },
        intakeMatOpts: {
            'Alumínio Fundido': 'Alumínio Fundido',
            'Plástico ABS': 'Plástico ABS / Compósito',
            'Alumínio Billet': 'Alumínio Billet',
            'Fibra de Carbono': 'Fibra de Carbono',
            'Magnésio': 'Magnésio',
            'Titânio': 'Titânio'
        },
        intakeMatShort: {
            'Alumínio Fundido': 'Alum. Fundido',
            'Plástico ABS': 'Plástico ABS',
            'Alumínio Billet': 'Billet',
            'Fibra de Carbono': 'Carbono',
            'Magnésio': 'Magnésio',
            'Titânio': 'Titânio'
        },
        radiatorLockedTitle: 'Disponível quando equipado com radiador/intercooler (Turbo, Biturbo, Quad Turbo ou Twincharge)',
        boostControlLockedTitle: 'Disponível em motores sobrealimentados (Turbo ou Supercompressor)',
        boostControlOpts: {
            blow_off: 'Blow-Off Valve (BOV)',
            no_bov: 'Surge',
            e_turbo: 'E-Turbo (Spool Elétrico)',
            bypass_sc: 'Bypass Valve (Superchargers)',
            diverter: 'Diverter Valve (Recirculação)',
            wastegate: 'Wastegate (Externa)',
        },
        boostControlShort: {
            blow_off: 'BOV',
            no_bov: 'Surge',
            e_turbo: 'E-Turbo',
            bypass_sc: 'Bypass SC',
            diverter: 'Diverter',
            wastegate: 'Wastegate',
        },
        radiatorOpts: {
            'OEM Alumínio': 'Alumínio OEM (Tube & Fin)',
            'Duplo Núcleo': 'Duplo Núcleo (Bar & Plate)',
            'Triple-Pass Racing': 'Triple-Pass Racing (Ventoinhas)',
            'Cobre / Latão': 'Cobre / Latão (Clássico)',
            'Água-Ar (Charge Cooler)': 'Água-Ar (Charge Cooler)'
        },
        radiatorShort: {
            'OEM Alumínio': 'Rad. OEM',
            'Duplo Núcleo': 'Duplo Núcleo',
            'Triple-Pass Racing': 'Triple-Pass',
            'Cobre / Latão': 'Cobre/Latão',
            'Água-Ar (Charge Cooler)': 'Água-Ar'
        },
        fuelOpts: {
            'Gasolina 91': 'Gasolina 91 RON (Normal)',
            'Gasolina 95': 'Gasolina 95 RON (91 AKI)',
            'Gasolina 98': 'Gasolina 98 RON (93 AKI)',
            'Gasolina 102': 'Gasolina 102 RON (Corrida)',
            'Gasolina 110': 'Gasolina 110 RON (Avgas/Race)',
            'Etanol (E85)': 'Etanol E85 (~108 RON)',
            'Metanol': 'Metanol (~115 RON)',
            'Nitrometano': 'Nitrometano (Top Fuel)',
            'Diesel': 'Diesel (Gasóleo)',
            'Biodiesel': 'Biodiesel'
        },
        warnPiston: (v: string, lim: string) => `Vel. média do pistão elevada (${v} m/s > ${lim} m/s)`,
        warnCr: (lim: number | string) => `Taxa de compressão > ${lim}:1`,
        warnCrBoost: (cr: string, boost: string, lim: number | string) =>
            `Compressão alta para +${boost} bar (${cr}:1 > máx. ${lim}:1)`,
        warnBoost: (boost: string, lim: string, peakCyl: number) =>
            `Pressão demasiado alta (${boost} bar > máx. ${lim} bar · pico ~${peakCyl} bar)`,
        phaseHudTitle: 'CICLO DOS CILINDROS',
        phaseIntake: 'Admissão',
        phaseComp: 'Compressão',
        phasePower: 'Expansão',
        phaseExhaust: 'Exaustão'
    },
    en: {
        explodedOn: 'Exit Exploded',
        explodedOff: 'Exploded View',
        explodedTitle: 'Exploded inspection view (read-only, non-editable)',
        langBtn: 'EN → PT',
        langBtnTitle: 'Switch language (Português / English)',
        hint: 'Drag background: orbit · Scroll: zoom · Right-click: pan',
        startEngine: 'Start Engine',
        stopEngine: 'Stop Engine',
        throttleLabel: 'THROTTLE',
        throttleTitle: 'Throttle position (0% – 100%) · Drag or hold Spacebar for 100%',
        throttleAria: 'Throttle position percentage',
        slowMo: 'Slow Mo',
        slowMoTitle: 'Toggle slow motion: 1x -> 2x -> 5x -> 10x -> Off',
        soundOn: 'Sound On',
        soundOff: 'Muted',
        soundTitle: 'Mute or unmute engine audio',
        unitBtnTitle: 'Switch units between kW / Nm and hp / lb-ft',
        telRpm: 'CURRENT RPM',
        telGear: 'GEAR',
        gearTitle: 'Gearbox: press Q (downshift) or E (upshift)',
        gearDownTitle: 'Downshift (Q)',
        gearUpTitle: 'Upshift (E)',
        dynoTitle: 'DYNO CURVES',
        estPower: 'EST. POWER',
        estTorque: 'EST. TORQUE',
        powerWord: 'Power',
        torqueWord: 'Torque',
        totalWord: 'Total',
        iceWord: 'ICE',
        evWord: 'EV',
        hybridWord: 'Hybrid',
        dynoLegendIce: 'Combustion Base (dashed)',
        engineOff: 'Engine off',
        cursorPrefix: 'Cursor',
        liveBadge: 'REAL TIME',
        elViewBoth: 'Electric Set (Motor + Battery)',
        elViewMotor: 'E-Motor Only',
        elViewBattery: 'HV Battery Only',
        lblGbType: 'GEARBOX TYPE',
        lblGbSpeeds: 'NUMBER OF GEARS',
        lblClutchType: 'CLUTCH TYPE',
        lblClutchCount: 'NUMBER OF CLUTCHES (3 – 6)',
        lblGbFinal: 'FINAL DRIVE (2 – 5)',
        lblGearRatios: 'GEAR RATIOS / SIZE (0.4 – 5)',
        btnGearReset: 'Reset',
        lblExhType: 'EXHAUST TYPE',
        lblExhTips: 'TIPS / OUTLET',
        lblExhJunction: 'EXHAUST JUNCTION (B · VR · V · W)',
        exhJuncTitle: 'Available only for Boxer (B), VR, V, and W engines',
        exhSingleBankLabel: 'Single bank',
        lblExhDiam: 'PIPE DIAMETER (mm)',
        gbTypeOpts: {
            'Manual': 'Manual (Synchromesh)',
            'Gated Manual': 'Gated Manual (Open-Gate H)',
            'Sequencial': 'Sequential (Dog-Box)',
            'DCT': 'Dual-Clutch (DCT)',
            'Multi-Embraiagem': 'Multi-Clutch (3–6)',
            'Automática': 'Automatic (Planetary)',
            'AMT': 'AMT (Advanced Automated)',
            'E-CVT': 'E-CVT (Planetary Hybrid)'
        },
        gbSpeedsEcvtTitle: 'Planetary E-CVT is continuously variable (no fixed gears)',
        gbSpeedOpts: {
            '4': '4-Speed',
            '5': '5-Speed',
            '6': '6-Speed',
            '7': '7-Speed',
            '8': '8-Speed',
            '9': '9-Speed'
        },
        clutchOpts: {
            'Monodisco Orgânica': 'Single-Disc Organic',
            'Cerâmica Racing': 'Sintered Ceramic Paddle',
            'Duplo Disco Aço': 'Twin-Plate Steel',
            'Carbono Multi-Disco': 'Carbon Multi-Plate',
            'Multi-Discos': 'Multi-Disc Pack (5-Plate)',
            'Multi-Embraiagem': 'Multi-Clutch (3–6)',
            'Dupla Embraiagem': 'Dual-Clutch (K1+K2)',
            'Conversor de Binário': 'Torque Converter',
            'Sem Embraiagem (E-CVT)': 'Direct Planetary (E-CVT)'
        },
        clutchCountOpts: {
            '3': '3 Clutches',
            '4': '4 Clutches',
            '5': '5 Clutches',
            '6': '6 Clutches'
        },
        clutchEcvtLockedTitle: 'Planetary E-CVT has no discrete friction clutch',
        clutchLockedByGbTitle: 'Clutch type is locked by the selected gearbox architecture',
        gearRatioInvertedMsg: (pairs: Array<{ lowerGear: number; higherGear: number }>) =>
            `Inverted ratio: ${pairs.map((p) => `${p.higherGear}th > ${p.lowerGear}th`).join(', ')}`,
        finalDriveOpts: {
            '2.92': '2.92:1 (Long GT)',
            '3.42': '3.42:1 (Balanced)',
            '3.73': '3.73:1 (Sport)',
            '4.10': '4.10:1 (Short Track)',
            '4.56': '4.56:1 (Drag / Rally)'
        },
        exhTypeOpts: {
            'OEM Catalisador': 'OEM Catalytic',
            'Sport Cat-Back': 'Sport Cat-Back',
            'Inconel 4-1': 'Inconel 4-1 Race',
            'Titânio Valvetronic': 'Titanium Valvetronic',
            'Straight Pipe': 'Straight Pipe (Decat)'
        },
        exhTipsOpts: {
            'Simples': 'Single',
            'Dupla': 'Dual',
            'Quádrupla': 'Quad'
        },
        exhJunctionOpts: {
            'X-Pipe': 'X-Pipe Junction (Scavenging)',
            'H-Pipe': 'H-Pipe (Balance Tube)',
            'Y-Pipe': 'Y-Pipe (2-into-1 Merge)',
            'Coletor Merge': 'Merge Collector (Venturi Cone)',
            'Sem União': 'True Dual (No Crossover)'
        },
        exhJunctionShort: {
            'X-Pipe': 'X-Pipe',
            'H-Pipe': 'H-Pipe',
            'Y-Pipe': 'Y-Pipe 2-1',
            'Coletor Merge': 'Merge Cone',
            'Sem União': 'No Merge'
        },
        exhFlowNotes: {
            'OEM Catalisador': 'OEM catalytic flow',
            'Sport Cat-Back': '+2.5% sport high-flow',
            'Inconel 4-1': '+4.5% Inconel race flow',
            'Titânio Valvetronic': '+3.8% active valve',
            'Straight Pipe': '+5.5% open flow + pops'
        },
        lblSumArch: 'ARCHITECTURE',
        lblSumDisp: 'DISPLACEMENT',
        lblSumAdm: 'INDUCTION & BOOST',
        lblSumBuild: 'MATERIALS & FUEL',
        rotaryWord: 'Rotary',
        compShort: 'CR',
        pistonWord: 'Piston',
        rotorMatWord: 'Rotor',
        lblFormato: 'ENGINE FORMAT',
        lblCilindros: 'CYLINDERS',
        lblRotors: 'ROTORS',
        lblBore: 'BORE (mm)',
        lblStroke: 'STROKE (mm)',
        lblVAngle: 'V-ANGLE',
        lblV8Sound: 'V8 TYPE',
        lblMaterial: 'BLOCK MATERIAL',
        lblPistonMaterial: 'PISTON MATERIAL',
        lblRotorMaterial: 'ROTOR MATERIAL',
        lblCamshaft: 'CAMSHAFT',
        lblValveType: 'VALVE TYPE',
        lblValves: 'VALVES / CYL.',
        lblWankelPorting: 'ROTARY PORTING',
        lblWankelApexSeals: 'APEX SEALS',
        lblWankelPorts: 'PORTS / ROTOR',
        lblCiclo: 'CYCLE (2T / 4T)',
        lblFlywheel: 'FLYWHEEL',
        lblDamper: 'HARMONIC DAMPER',
        lblDamperWeight: 'DAMPER WEIGHT (kg)',
        damperWeightAria: 'Harmonic damper weight in kilograms (max 2000 kg)',
        damperIdealPrefix: 'Ideal',
        damperIdealTitle: (motorTag: string, kg: string, statusTxt: string) => `Suggested for ${motorTag}: ${kg} kg (${statusTxt} · max 2000 kg) — click to apply`,
        damperStatusOk: 'balanced weight',
        damperStatusLight: 'too light for this engine',
        damperStatusHeavy: 'heavier than ideal',
        lblAdmissao: 'INDUCTION',
        lblTurboConfig: 'TURBO LAYOUT',
        lblTwinchargeConfig: 'TWINCHARGE LAYOUT',
        lblFuelSystem: 'FUEL SYSTEM',
        lblIntakeType: 'INTAKE TYPE',
        lblIntakeMaterial: 'INTAKE MATERIAL',
        lblRadiatorType: 'RADIATOR TYPE',
        lblBoostControl: 'BOOST VALVE / SPOOL',
        lblCombustivel: 'FUEL',
        lblTurboBoost: 'TURBO BOOST (bar)',
        lblScBoost: 'SUPERCHARGER BOOST (bar)',
        lblCr: 'COMPRESSION (:1)',
        lblRpm: 'MAX RPM',
        lblHybridType: 'HYBRID SYSTEM',
        lblEmotorArch: 'E-MOTOR ARCH.',
        lblEmotorKw: 'ELECTRIC POWER (kW)',
        lblBatteryArch: 'HV BATTERY ARCH.',
        lblBatteryChem: 'BATTERY CHEMISTRY',
        lblBatteryKwh: 'CAPACITY (kWh)',
        lblEmWinding: 'WINDING',
        lblEmCooling: 'EV COOLING',
        lblInverterType: 'INVERTER / PCU',
        lblHvVoltage: 'HV VOLTAGE',
        lblHybridMode: 'ASSIST MODE',
        lblCellFormat: 'CELL FORMAT',
        hybridTypeOpts: {
            'MHEV 48V': 'MHEV 48V (BSG P0/P1)',
            'HEV Power-Split': 'HEV Power-Split (Series-Par.)',
            'HEV Paralelo P2': 'HEV Parallel (P2 Inline)',
            'PHEV P2+P4': 'PHEV e-AWD (P2 + P4)',
            'EREV Série': 'EREV / REEV (Pure Series)',
            'Hypercar MGU-K+H': 'Hypercar (MGU-K + MGU-H)'
        },
        hybridTypeShort: {
            'MHEV 48V': 'MHEV 48V',
            'HEV Power-Split': 'Power-Split',
            'HEV Paralelo P2': 'HEV P2',
            'PHEV P2+P4': 'PHEV P2+P4',
            'EREV Série': 'EREV Series',
            'Hypercar MGU-K+H': 'MGU-K+H'
        },
        emotorArchOpts: {
            'PMSM Radial': 'Radial PMSM (N52 Magnets)',
            'Axial Flux': 'Axial Flux (YASA Disc)',
            'EESM Bobinado': 'Wound Rotor (EESM)',
            'Motor Indução': 'AC Induction (Copper Cage)',
            'In-Wheel Hub': 'In-Wheel Hub Motors'
        },
        emotorArchShort: {
            'PMSM Radial': 'PMSM',
            'Axial Flux': 'Axial Flux',
            'EESM Bobinado': 'EESM',
            'Motor Indução': 'Induction',
            'In-Wheel Hub': 'In-Wheel'
        },
        emotorWindingOpts: {
            'Hairpin Cobre': 'Copper Hairpin',
            'Litz Alta Freq.': 'High-Freq. Litz Wire',
            'Concentrado': 'Concentrated Coil',
            'Alumínio Leve': 'Lightweight Aluminum'
        },
        emotorCoolingOpts: {
            'Ar (Aletas)': 'Air (Finned + Fan)',
            'Glicol (Camisa)': 'Glycol Water Jacket',
            'Óleo Direto': 'Direct Oil Spray',
            'Imersão Dielétrica': 'Dielectric Immersion'
        },
        inverterOpts: {
            'MOSFET 48V': '48V MOSFET',
            'IGBT Silício': 'Silicon IGBT',
            'SiC Dual 800V': 'Dual SiC High-Power',
            'GaN Alta Freq.': 'High-Freq. GaN'
        },
        inverterShort: {
            'MOSFET 48V': '48V MOS',
            'IGBT Silício': 'IGBT',
            'SiC Dual 800V': 'Dual SiC',
            'GaN Alta Freq.': 'GaN'
        },
        hvVoltageOpts: {
            '48': '48 V (Mild Hybrid)',
            '400': '400 V (Standard HV)',
            '800': '800 V (Ultra-Performance)'
        },
        hybridModeOpts: {
            'Equilibrado': 'Balanced (Auto)',
            'E-Boost Máximo': 'Sport / Max E-Boost',
            'Carga / Eco': 'Charge / Eco Sustain'
        },
        batteryArchOpts: {
            'Sub-Piso': 'Underfloor Skate',
            'T-Pack Central': 'Central Tunnel (T-Pack)',
            'Traseira Compacta': 'Compact Rear Trunk',
            'Estrutural 800V': 'Structural 800V Monocoque'
        },
        batteryArchShort: {
            'Sub-Piso': 'Underfloor',
            'T-Pack Central': 'T-Pack',
            'Traseira Compacta': 'Rear Compact',
            'Estrutural 800V': 'Structural'
        },
        batteryChemOpts: {
            'NMC 811': 'NMC 811 (High Density)',
            'LFP (LiFePO4)': 'LFP (Lithium Iron)',
            'NCA Performance': 'NCA (High C-Rate)',
            'NiMH Clássica': 'NiMH (Classic HEV)',
            'Supercondensador': 'Supercapacitor (Burst)'
        },
        cellFormatOpts: {
            'Prismática': 'Prismatic Modules',
            'Cilíndrica 4680': 'Cylindrical 2170 / 4680',
            'Blade (Lâmina)': 'Blade (Cell-to-Pack)',
            'Pouch (Bolsa)': 'Stacked Pouch Cells'
        },
        cylUnit: 'Cylinders',
        rotorUnit: 'Rotors',
        valvesUnit: 'Valves',
        fmtOpts: { I: 'I (Inline)', V: 'V (V-Type)', VR: 'VR (Narrow V)', W: 'W (W-Type)', B: 'B (Boxer Flat)', WANKEL: 'Wankel (Rotary)' },
        vOpts: { '60': '60° (Narrow)', '90': '90° (Wide)' },
        v8SoundOpts: { Europeu: 'European', Americano: 'American' },
        matOpts: {
            'Alumínio': 'Aluminum',
            'Ferro Fundido': 'Cast Iron',
            'Alumínio Billet': 'Billet Aluminum',
            'Forged': 'Forged',
            'Forged Heavy': 'Forged Heavy',
            'Magnésio': 'Magnesium',
            'Titanium': 'Titanium',
            'Titanium Billet': 'Titanium Billet',
            'Titanium Forged': 'Titanium Forged'
        },
        pistonMatOpts: {
            'Alumínio': 'Aluminum',
            'Forged': 'Forged',
            'Forged Heavy': 'Forged Heavy',
            'Titânio': 'Titanium'
        },
        camOpts: { 'DOHC': 'DOHC (Dual Cam)', 'SOHC': 'SOHC (Single Cam)', 'OHV': 'OHV (Pushrod)', 'Freevalve': 'Freevalve (Camless)' },
        vTypeOpts: { 'Molas': 'Coil Springs', 'VVT': 'VVT (Variable)', 'Desmodrómico': 'Desmodromic', 'Pneumático': 'Pneumatic', 'Freevalve': 'Freevalve (Electro-Pneumatic)', 'Reed Valve': 'Reed Valve' },
        valvesOpts: { '4': '4 Valves', '2': '2 Valves' },
        wankelPortingOpts: {
            'Side Port': 'Side Port (OEM)',
            'Street Port': 'Street Port (Enlarged)',
            'Half-Bridge': 'Half-Bridge Port',
            'Full-Bridge': 'Full-Bridge Port (Brap)',
            'Peripheral Port': 'Peripheral Port (Racing)'
        },
        wankelPortingShort: {
            'Side Port': 'Side Port',
            'Street Port': 'Street Port',
            'Half-Bridge': 'Half-Bridge',
            'Full-Bridge': 'Full-Bridge',
            'Peripheral Port': 'Peripheral'
        },
        wankelSealOpts: {
            'Aço 2mm OEM': '2mm Steel (OEM)',
            'Aço Nitretado 3mm': '3mm Nitrided Steel (Boost)',
            'Cerâmica Carbono': 'Carbon Ceramic (Race)'
        },
        wankelPortsOpts: {
            '4': '4-Port (Standard)',
            '6': '6-Port (High-Power)'
        },
        wankelNoCamTitle: 'Wankel rotaries have no camshafts or valves — configure rotary porting, apex seals, and ports per rotor',
        wankelCycleTitle: 'Wankel rotary engines always operate on a 4-stroke cycle (4T)',
        reedLockedTitle: '2-stroke engines use fixed Reed Valve induction (4-stroke valves removed)',
        twoStrokeNoCamTitle: '2-stroke Reed Valve engines do not use camshafts or poppet valves',
        flywheelOpts: {
            'Monomassa Aço': 'Single-Mass (Steel)',
            'Dupla Massa': 'Dual-Mass (DMF)',
            'Aligeirado Cromoly': 'Lightweight Chromoly',
            'Alumínio Billet': 'Billet Aluminum',
            'Carbono Multi-Disco': 'Carbon Multi-Plate'
        },
        flywheelShort: {
            'Monomassa Aço': 'Single-Mass',
            'Dupla Massa': 'DMF',
            'Aligeirado Cromoly': 'Chromoly',
            'Alumínio Billet': 'Billet Alu',
            'Carbono Multi-Disco': 'Carbon'
        },
        damperOpts: {
            'Elastómero OEM': 'OEM Elastomer',
            'Fluido Viscoso': 'Viscous Fluid (Fluidampr)',
            'ATI Super Damper': 'ATI Super Damper',
            'Polia Sólida': 'Solid Pulley (Undamped)'
        },
        damperShort: {
            'Elastómero OEM': 'OEM Damper',
            'Fluido Viscoso': 'Fluidampr',
            'ATI Super Damper': 'ATI Damper',
            'Polia Sólida': 'No Damper'
        },
        admOpts: { 'Atmosférico': 'Nat. Aspirated', 'Turbo': 'Turbocharged', 'Supercompressor': 'Supercharged', 'Biturbo': 'Twin-Turbo', 'Quad Turbo': 'Quad-Turbo', 'Twincharge': 'Twincharged' },
        turboCfgOpts: { 'Paralelo': 'Parallel', 'Sequencial': 'Sequential', 'Compound': 'Compound (Series)' },
        fuelSystemOpts: { 'Injeção': 'Injector', 'Carburador': 'Carburetor' },
        fuelSystemShort: { 'Injeção': 'Injector', 'Carburador': 'Carburetor' },
        dieselFuelSystemTitle: 'Diesel engines require fuel injection',
        intakeTypeOpts: {
            'Plenum OEM': 'OEM Plenum',
            'ITBs': 'Individual Throttle Bodies (ITBs)',
            'Dual-Plenum': 'Dual-Plenum Resonance (VIS)',
            'Velocity Stacks': 'Open Velocity Stacks',
            'Cold Air Intake': 'Cold Air Intake (CAI)'
        },
        intakeTypeShort: {
            'Plenum OEM': 'OEM Plenum',
            'ITBs': 'ITBs',
            'Dual-Plenum': 'Dual-Plenum',
            'Velocity Stacks': 'Vel. Stacks',
            'Cold Air Intake': 'CAI'
        },
        intakeMatOpts: {
            'Alumínio Fundido': 'Cast Aluminum',
            'Plástico ABS': 'ABS / Composite Nylon',
            'Alumínio Billet': 'Billet Aluminum',
            'Fibra de Carbono': 'Carbon Fiber',
            'Magnésio': 'Cast Magnesium',
            'Titânio': 'Titanium'
        },
        intakeMatShort: {
            'Alumínio Fundido': 'Cast Alu.',
            'Plástico ABS': 'ABS Plastic',
            'Alumínio Billet': 'Billet Alu.',
            'Fibra de Carbono': 'Carbon',
            'Magnésio': 'Magnesium',
            'Titânio': 'Titanium'
        },
        radiatorLockedTitle: 'Available when equipped with a front intercooler/radiator (Turbo, Twin-Turbo, Quad-Turbo, or Twincharged)',
        boostControlLockedTitle: 'Available with forced induction (Turbo or Supercharger)',
        boostControlOpts: {
            blow_off: 'Blow-Off Valve (BOV)',
            no_bov: 'Surge',
            e_turbo: 'E-Turbo (Electric Spool)',
            bypass_sc: 'Bypass Valve (Superchargers)',
            diverter: 'Diverter Valve (Recirculating)',
            wastegate: 'Wastegate (External)',
        },
        boostControlShort: {
            blow_off: 'BOV',
            no_bov: 'Surge',
            e_turbo: 'E-Turbo',
            bypass_sc: 'Bypass SC',
            diverter: 'Diverter',
            wastegate: 'Wastegate',
        },
        radiatorOpts: {
            'OEM Alumínio': 'OEM Aluminum (Tube & Fin)',
            'Duplo Núcleo': 'Dual-Core Bar & Plate',
            'Triple-Pass Racing': 'Triple-Pass Racing (Dual Fans)',
            'Cobre / Latão': 'Copper / Brass (Heavy-Duty)',
            'Água-Ar (Charge Cooler)': 'Water-to-Air Charge Cooler'
        },
        radiatorShort: {
            'OEM Alumínio': 'OEM Rad.',
            'Duplo Núcleo': 'Dual-Core',
            'Triple-Pass Racing': 'Triple-Pass',
            'Cobre / Latão': 'Copper/Brass',
            'Água-Ar (Charge Cooler)': 'Water-to-Air'
        },
        fuelOpts: {
            'Gasolina 91': 'Gasoline 91 RON (87 AKI)',
            'Gasolina 95': 'Gasoline 95 RON (91 AKI)',
            'Gasolina 98': 'Gasoline 98 RON (93 AKI)',
            'Gasolina 102': 'Gasoline 102 RON (Race)',
            'Gasolina 110': 'Gasoline 110 RON (Leaded Race)',
            'Etanol (E85)': 'Ethanol E85 (~108 RON)',
            'Metanol': 'Methanol (~115 RON)',
            'Nitrometano': 'Nitromethane (Top Fuel)',
            'Diesel': 'Diesel',
            'Biodiesel': 'Biodiesel'
        },
        warnPiston: (v: string, lim: string) => `High mean piston speed (${v} m/s > ${lim} m/s)`,
        warnCr: (lim: number | string) => `Compression ratio > ${lim}:1`,
        warnCrBoost: (cr: string, boost: string, lim: number | string) =>
            `Compression too high for +${boost} bar (${cr}:1 > ${lim}:1 max)`,
        warnBoost: (boost: string, lim: string, peakCyl: number) =>
            `Boost pressure too high (${boost} bar > ${lim} bar max · ~${peakCyl} bar cyl peak)`,
        phaseHudTitle: 'CYLINDER CYCLES',
        phaseIntake: 'Intake',
        phaseComp: 'Compression',
        phasePower: 'Power',
        phaseExhaust: 'Exhaust'
    }
};
export type IceTranslations = (typeof ICE_I18N)['pt'];
