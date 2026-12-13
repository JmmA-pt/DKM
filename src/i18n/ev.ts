export const EV_I18N = {
    pt: {
        cutawayOn: 'Vista Corte',
        cutawayOff: 'Carcaça Sólida',
        cutawayTitle: 'Alternar vista de corte transparente',
        explodedOn: 'Sair Explosiva',
        explodedOff: 'Vista Explosiva',
        explodedTitle: 'Vista explosiva de inspeção (apenas leitura, não modificável)',
        autoRotate: 'Auto-Rodar',
        autoRotateTitle: 'Rodar o modelo automaticamente',
        resetView: 'Repor Vista',
        resetViewTitle: 'Repor ângulo inicial da câmara',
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
        telUnits: 'UNIDADES',
        telGeo: 'ARQUITETURA',
        dynoTitle: 'DYNO CURVES',
        estPower: 'POTÊNCIA EST.',
        estTorque: 'BINÁRIO EST.',
        powerWord: 'Potência',
        torqueWord: 'Binário',
        engineOff: 'Motor desligado',
        standbyReady: 'Armado · 0 RPM (pronto)',
        cursorPrefix: 'Cursor',
        liveBadge: 'TEMPO REAL',
        pageTitles: [
            '1 · ARQUITETURA & ESTATOR',
            '2 · ROTOR & ARREFECIMENTO',
            '3 · INVERSOR, MAPA & RPM',
            '4 · DADOS ELÉTRICOS & DYNO',
            '5 · FINE TUNER MODE'
        ],
        pagePrevTitle: 'Página anterior',
        pageNextTitle: 'Próxima página',
        backLauncher: '← Início',
        backLauncherTitle: 'Voltar ao ecrã inicial (ICE · Híbrido · 100% Elétrico)',
        topEngine: '← Motor Elétrico',
        topEngineTitle: 'Voltar ao modelo 3D do Motor Elétrico',
        topGearbox: 'Redutor EV',
        topGearboxTitle: 'Ver modelo separado do Redutor / Caixa EV 3D',
        topBattery: 'Bateria',
        topBatteryTitle: 'Ver modelo separado do Pack de Bateria HV 3D',
        topAll: 'Ver Tudo Junto',
        topAllTitle: 'Ver Motor Elétrico, Redutor EV e Bateria HV juntos em 3D',
        viewEngineBtn: 'Ver Motor',
        gbPanelTitle: 'REDUTOR & CAIXA EV',
        lblGbType: 'TIPO DE REDUTOR',
        lblGbSpeeds: 'ESTÁGIOS / VEL.',
        lblDiffType: 'DIFERENCIAL / VETOR.',
        lblGbFinal: 'REDUÇÃO FINAL',
        lblGearRatios: 'TAMANHO DAS MUDANÇAS (0.4 – 5)',
        btnGearReset: 'Repor',
        batPanelTitle: 'PACK DE BATERIA HV',
        lblCellFormat: 'FORMATO DE CÉLULAS',
        lblPackArch: 'ARQUITETURA PACK',
        cellFormatOpts: {
            'Prismática': 'Prismática (Módulos)',
            'Cilíndrica 4680': 'Cilíndrica 4680',
            'Blade (Lâmina)': 'Lâmina (Cell-to-Pack)',
            'Pouch (Bolsa)': 'Bolsa (Pouch Empilhada)'
        },
        cellFormatShort: {
            'Prismática': 'Prismática',
            'Cilíndrica 4680': '4680',
            'Blade (Lâmina)': 'Blade',
            'Pouch (Bolsa)': 'Pouch'
        },
        packArchOpts: {
            'Skateboard (Piso)': 'Skateboard (Piso)',
            'T-Pack Central': 'T-Pack Central',
            'Estrutural 800V': 'Estrutural Monobloco'
        },
        packArchShort: {
            'Skateboard (Piso)': 'Skateboard',
            'T-Pack Central': 'T-Pack',
            'Estrutural 800V': 'Estrutural'
        },
        gbTypeOpts: {
            'Redutor 1V Direto': 'Redutor 1V Direto',
            'Caixa EV 2V': 'Caixa EV 2V (Tipo Taycan)',
            'E-CVT Planetária': 'Planetária (E-CVT)',
            'Coaxial Direto': 'Coaxial Concêntrico'
        },
        gbTypeShort: {
            'Redutor 1V Direto': 'Redutor 1V',
            'Caixa EV 2V': 'Caixa 2V',
            'E-CVT Planetária': 'E-CVT',
            'Coaxial Direto': 'Coaxial'
        },
        gbSpeedOpts: {
            '1': '1 Velocidade (Direta)',
            '2': '2 Velocidades (Baixa/Alta)',
            'Contínua': 'Contínua (Planetária)'
        },
        gbSteplessLabel: 'Contínua',
        gbSteplessShort: 'Cont.',
        gbSpeedsEcvtTitle: 'Planetária E-CVT tem variação contínua (sem estágios fixos)',
        diffOpts: {
            'Diferencial Aberto': 'Diferencial Aberto',
            'LSD Mecânico': 'LSD Mecânico',
            'e-LSD Vetorizado': 'e-LSD Vetorizado',
            'Spool Direto': 'Bloqueio Direto (Spool)'
        },
        diffShort: {
            'Diferencial Aberto': 'Aberto',
            'LSD Mecânico': 'LSD',
            'e-LSD Vetorizado': 'e-LSD',
            'Spool Direto': 'Spool'
        },
        finalDriveOpts: {
            '6.80': '6.80:1 (Alta Vel.)',
            '8.20': '8.20:1 (Equilibrada)',
            '9.73': '9.73:1 (Padrão EV)',
            '11.20': '11.20:1 (Arranque)',
            '13.50': '13.50:1 (Torque Máx.)'
        },
        lblSumArch: 'ARQUITETURA EV',
        lblSumDisp: 'ESTATOR & REGIME',
        lblSumAdm: 'BATERIA & EFICIÊNCIA',
        lblSumBuild: 'CONSTRUÇÃO & TÉRMICA',
        lblTopology: 'TOPOLOGIA',
        lblMotorType: 'TIPO DE MOTOR',
        lblStatorDiam: 'DIÂM. ESTATOR (mm)',
        lblStackLen: 'COMPR. NÚCLEO (mm)',
        lblPoles: 'POLOS MAGNÉTICOS',
        lblWinding: 'ENROLAMENTO',
        lblHousingMat: 'MATERIAL CARCAÇA',
        lblRotorType: 'ROTOR & ÍMANES',
        lblCooling: 'ARREFECIMENTO',
        lblBearingType: 'ROLAMENTOS',
        lblFieldWeakening: 'ENFRAQ. CAMPO (FW)',
        lblRegenMode: 'TRAVAGEM REGEN.',
        lblRotorMass: 'PESO DO ROTOR (kg)',
        rotorMassAria: 'Peso do conjunto do rotor em quilogramas (máximo 500 kg)',
        rotorIdealPrefix: 'Ideal',
        rotorIdealTitle: (motorTag: string, kg: string, statusTxt: string) => `Sugestão para ${motorTag}: ${kg} kg (${statusTxt}) — clique para aplicar`,
        rotorStatusOk: 'inércia equilibrada',
        rotorStatusLight: 'leve demais · menor estabilidade térmica',
        rotorStatusHeavy: 'acima do ideal · resposta mais lenta',
        lblVoltage: 'TENSÃO HV (V)',
        lblInverter: 'INVERSOR',
        lblCurrentLimit: 'CORRENTE INV. (A)',
        lblBatteryChem: 'QUÍMICA BATERIA',
        lblBatteryKwh: 'CAPACIDADE (kWh)',
        lblDriveMode: 'MAPA / MODO',
        lblRpm: 'ROTAÇÃO MÁX. (RPM)',
        topologyOpts: {
            'Single': 'Single Motor (1x)',
            'Dual': 'Dual Motor AWD (2x)',
            'Tri': 'Tri Motor Vector (3x)',
            'Quad': 'Quad Motor (4x)',
            'In-Wheel': 'Hub Motors (4x Roda)'
        },
        motorTypeOpts: {
            'PMSM': 'PMSM (Íman Permanente)',
            'Induction AC': 'Indução AC (Gaiola)',
            'Axial Flux': 'Fluxo Axial (Disco)',
            'SynRM': 'Relutância (EESM/SynRM)'
        },
        poleOpts: {
            '4': '4 Polos',
            '6': '6 Polos',
            '8': '8 Polos',
            '12': '12 Polos',
            '16': '16 Polos'
        },
        windingOpts: {
            'Hairpin Cobre': 'Hairpin (Barras Cobre)',
            'Distribuído Litz': 'Distribuído (Cobre Litz)',
            'Concentrado': 'Concentrado (Bobines)',
            'Alumínio Leve': 'Alumínio Revestido'
        },
        windingShort: {
            'Hairpin Cobre': 'Hairpin',
            'Distribuído Litz': 'Litz Cobre',
            'Concentrado': 'Concentrado',
            'Alumínio Leve': 'Alu. Leve'
        },
        housingOpts: {
            'Alumínio Fundido': 'Alumínio Fundido',
            'Alumínio Billet': 'Alumínio Billet CNC',
            'Magnésio': 'Liga de Magnésio',
            'Fibra de Carbono': 'Fibra de Carbono',
            'Titânio': 'Titânio'
        },
        rotorOpts: {
            'Neodímio N52 (V-Shape)': 'Neodímio N52 (Em V)',
            'Halbach Array': 'Halbach Array',
            'Gaiola de Cobre': 'Gaiola de Esquilo (Cobre)',
            'Rotor Bobinado (EESM)': 'Rotor Bobinado (Sem Ímanes)',
            'Manga Carbono (Alta RPM)': 'Manga Carbono (Alta RPM)'
        },
        rotorShort: {
            'Neodímio N52 (V-Shape)': 'N52 V-Shape',
            'Halbach Array': 'Halbach',
            'Gaiola de Cobre': 'Gaiola Cobre',
            'Rotor Bobinado (EESM)': 'EESM Bobinado',
            'Manga Carbono (Alta RPM)': 'Manga Carbono'
        },
        coolingOpts: {
            'Ar (Aletas)': 'Arrefecido a Ar (Aletas)',
            'Glicol (Camisa Água)': 'Líquido · Camisa Glicol',
            'Óleo Direto': 'Spray Direto de Óleo',
            'Imersão Dielétrica': 'Imersão Dielétrica'
        },
        coolingShort: {
            'Ar (Aletas)': 'Ar (Aletas)',
            'Glicol (Camisa Água)': 'Glicol',
            'Óleo Direto': 'Óleo Direto',
            'Imersão Dielétrica': 'Imersão Diel.'
        },
        bearingOpts: {
            'Aço Padrão': 'Esferas em Aço',
            'Cerâmica Si3N4': 'Híbrido Cerâmica (Si3N4)',
            'Magnético Ativo': 'Magnéticos (Ultra-RPM)'
        },
        fwOpts: {
            'Conservador': 'Conservador (Eficiência)',
            'Equilibrado': 'Equilibrado (MTPA+FW)',
            'Agressivo': 'Agressivo (Alta Rotação)'
        },
        regenOpts: {
            'Desligada': 'Desligada (Coast)',
            'Standard (50 kW)': 'Padrão (~50 kW)',
            'One-Pedal Alta (180 kW)': 'One-Pedal (~180 kW)',
            'Track Regen (Max)': 'Track Regen (Máx.)'
        },
        regenShort: {
            'Desligada': 'Off',
            'Standard (50 kW)': '50 kW',
            'One-Pedal Alta (180 kW)': '180 kW',
            'Track Regen (Max)': 'Max'
        },
        voltageOpts: {
            '400': '400 V (Standard EV)',
            '800': '800 V (Performance HV)',
            '900': '900 V (Ultra-HV)',
            '1200': '1200 V (Track HV)'
        },
        inverterOpts: {
            'IGBT Silício': 'IGBT Silício',
            'SiC Dual': 'SiC (Carboneto Silício)',
            'SiC Racing 1200A': 'SiC Dual-Stage Track',
            'GaN Alta Freq.': 'GaN (Alta Frequência)'
        },
        inverterShort: {
            'IGBT Silício': 'IGBT',
            'SiC Dual': 'SiC Dual',
            'SiC Racing 1200A': 'SiC Track',
            'GaN Alta Freq.': 'GaN HV'
        },
        batteryOpts: {
            'LFP (LiFePO4)': 'LFP (Ferro-Fosfato)',
            'NMC 811': 'NMC 811 (Alta Densidade)',
            'NCA Performance': 'NCA (Descarga Alta)',
            'Estado Sólido': 'Estado Sólido (Solid)',
            'Supercondensador': 'Híbrido Supercap.'
        },
        driveModeOpts: {
            'Eco': 'Eco (70% Potência)',
            'Normal': 'Normal (Equilibrado)',
            'Sport': 'Sport (Resposta Rápida)',
            'Ludicrous': 'Ludicrous (Boost Máx.)'
        },
        effWord: 'Efic.',
        regenWord: 'Regen',
        rotorWord: 'Rotor',
        reducerWord: 'Redutor',
        invWord: 'Inv.',
        warnTipSpeed: (v: string, lim: string) => `Vel. periférica do rotor elevada (${v} m/s > ${lim} m/s)`,
        warnBackEmf: (rpm: number, v: number) => `RPM > teto Back-EMF para ${v}V (${rpm} RPM)`,
        warnThermal: (kw: number, cap: number) => `Sobrecarga térmica (${kw} kW/un > ${cap} kW arrefecimento)`
    },
    en: {
        cutawayOn: 'Cutaway View',
        cutawayOff: 'Solid Housing',
        cutawayTitle: 'Toggle transparent cutaway view',
        explodedOn: 'Exit Exploded',
        explodedOff: 'Exploded View',
        explodedTitle: 'Exploded inspection view (read-only, non-editable)',
        autoRotate: 'Auto-Rotate',
        autoRotateTitle: 'Rotate the model automatically',
        resetView: 'Reset View',
        resetViewTitle: 'Reset initial camera angle',
        langBtn: 'EN → PT',
        langBtnTitle: 'Switch language (Português / English)',
        hint: 'Drag background: orbit · Scroll: zoom · Right-click: pan',
        startEngine: 'Arm Motor',
        stopEngine: 'Power Off',
        throttleLabel: 'THROTTLE',
        throttleTitle: 'Throttle demand (0% – 100%) · Drag or hold Spacebar for 100%',
        throttleAria: 'Throttle demand percentage',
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
        telUnits: 'MOTORS',
        telGeo: 'ARCHITECTURE',
        dynoTitle: 'EV DYNO CURVES',
        estPower: 'EST. POWER',
        estTorque: 'EST. TORQUE',
        powerWord: 'Power',
        torqueWord: 'Torque',
        engineOff: 'Motor off',
        standbyReady: 'Armed · 0 RPM (ready)',
        cursorPrefix: 'Cursor',
        liveBadge: 'REAL TIME',
        pageTitles: [
            '1 · ARCHITECTURE & STATOR',
            '2 · ROTOR & COOLING',
            '3 · INVERTER, MAP & RPM',
            '4 · EV SPECS & DYNO',
            '5 · FINE TUNER MODE'
        ],
        pagePrevTitle: 'Previous page',
        pageNextTitle: 'Next page',
        backLauncher: '← Home',
        backLauncherTitle: 'Return to start screen (ICE · Hybrid · 100% Electric)',
        topEngine: '← Electric Motor',
        topEngineTitle: 'Return to 3D Electric Motor model',
        topGearbox: 'EV Gearbox',
        topGearboxTitle: 'View standalone 3D EV Reducer / Gearbox model',
        topBattery: 'Battery',
        topBatteryTitle: 'View standalone 3D HV Battery Pack model',
        topAll: 'View All Together',
        topAllTitle: 'View Electric Motor, EV Reducer & HV Battery Pack together in 3D',
        viewEngineBtn: 'View Motor',
        gbPanelTitle: 'EV REDUCER & GEARBOX',
        lblGbType: 'REDUCER / GEARBOX TYPE',
        lblGbSpeeds: 'STAGES / SPEEDS',
        lblDiffType: 'DIFFERENTIAL / TV',
        lblGbFinal: 'FINAL REDUCTION',
        lblGearRatios: 'GEAR RATIOS / SIZE (0.4 – 5)',
        btnGearReset: 'Reset',
        batPanelTitle: 'HV BATTERY PACK',
        lblCellFormat: 'CELL FORMAT',
        lblPackArch: 'PACK ARCHITECTURE',
        cellFormatOpts: {
            'Prismática': 'Prismatic Modules',
            'Cilíndrica 4680': '4680 Cylindrical Array',
            'Blade (Lâmina)': 'Blade (Cell-to-Pack)',
            'Pouch (Bolsa)': 'Stacked Pouch Cells'
        },
        cellFormatShort: {
            'Prismática': 'Prismatic',
            'Cilíndrica 4680': '4680 Cyl.',
            'Blade (Lâmina)': 'Blade CTP',
            'Pouch (Bolsa)': 'Pouch'
        },
        packArchOpts: {
            'Skateboard (Piso)': 'Flat Skateboard Tray',
            'T-Pack Central': 'Central T-Pack Spine',
            'Estrutural 800V': 'Structural Monocoque'
        },
        packArchShort: {
            'Skateboard (Piso)': 'Skateboard',
            'T-Pack Central': 'T-Pack',
            'Estrutural 800V': 'Structural'
        },
        gbTypeOpts: {
            'Redutor 1V Direto': '1-Speed Direct Reduction',
            'Caixa EV 2V': '2-Speed EV (Taycan-Style)',
            'E-CVT Planetária': 'Planetary E-CVT',
            'Coaxial Direto': 'Concentric Coaxial Drive'
        },
        gbTypeShort: {
            'Redutor 1V Direto': '1-Spd Red.',
            'Caixa EV 2V': '2-Spd EV',
            'E-CVT Planetária': 'E-CVT',
            'Coaxial Direto': 'Coaxial'
        },
        gbSpeedOpts: {
            '1': '1-Speed (Direct)',
            '2': '2-Speed (Launch / Cruise)',
            'Contínua': 'Stepless (Planetary)'
        },
        gbSteplessLabel: 'Stepless',
        gbSteplessShort: 'Stepless',
        gbSpeedsEcvtTitle: 'Planetary E-CVT is continuously variable (no fixed gear ratios)',
        diffOpts: {
            'Diferencial Aberto': 'Open Differential',
            'LSD Mecânico': 'Mechanical Clutch LSD',
            'e-LSD Vetorizado': 'Active Torque-Vectoring e-LSD',
            'Spool Direto': 'Locked Direct Spool'
        },
        diffShort: {
            'Diferencial Aberto': 'Open',
            'LSD Mecânico': 'LSD',
            'e-LSD Vetorizado': 'e-LSD',
            'Spool Direto': 'Spool'
        },
        finalDriveOpts: {
            '6.80': '6.80:1 (High Speed)',
            '8.20': '8.20:1 (Balanced)',
            '9.73': '9.73:1 (Standard EV)',
            '11.20': '11.20:1 (Launch)',
            '13.50': '13.50:1 (Max Torque)'
        },
        lblSumArch: 'EV ARCHITECTURE',
        lblSumDisp: 'STATOR & REGIME',
        lblSumAdm: 'BATTERY & EFFICIENCY',
        lblSumBuild: 'BUILD & THERMAL',
        lblTopology: 'TOPOLOGY',
        lblMotorType: 'MOTOR TYPE',
        lblStatorDiam: 'STATOR DIAM. (mm)',
        lblStackLen: 'STACK LENGTH (mm)',
        lblPoles: 'MAGNETIC POLES',
        lblWinding: 'WINDING',
        lblHousingMat: 'HOUSING MATERIAL',
        lblRotorType: 'ROTOR & MAGNETS',
        lblCooling: 'COOLING SYSTEM',
        lblBearingType: 'BEARINGS',
        lblFieldWeakening: 'FIELD WEAKENING',
        lblRegenMode: 'REGEN BRAKING',
        lblRotorMass: 'ROTOR MASS (kg)',
        rotorMassAria: 'Rotor assembly weight in kilograms (max 500 kg)',
        rotorIdealPrefix: 'Ideal',
        rotorIdealTitle: (motorTag: string, kg: string, statusTxt: string) => `Suggested for ${motorTag}: ${kg} kg (${statusTxt}) — click to apply`,
        rotorStatusOk: 'balanced inertia',
        rotorStatusLight: 'too light · reduced thermal mass',
        rotorStatusHeavy: 'heavier than ideal · slower rev response',
        lblVoltage: 'HV VOLTAGE (V)',
        lblInverter: 'INVERTER STAGE',
        lblCurrentLimit: 'PHASE CURRENT (A)',
        lblBatteryChem: 'BATTERY CHEMISTRY',
        lblBatteryKwh: 'BATTERY PACK (kWh)',
        lblDriveMode: 'DRIVE MAP',
        lblRpm: 'MAX ROTOR RPM',
        topologyOpts: {
            'Single': 'Single Motor (1x)',
            'Dual': 'Dual Motor AWD (2x)',
            'Tri': 'Tri Motor Vector (3x)',
            'Quad': 'Quad Motor (4x)',
            'In-Wheel': 'In-Wheel Hubs (4x)'
        },
        motorTypeOpts: {
            'PMSM': 'PMSM (Permanent Magnet)',
            'Induction AC': 'AC Induction (Squirrel Cage)',
            'Axial Flux': 'Axial Flux (Disc YASA)',
            'SynRM': 'Switched / EESM (Magnet-Free)'
        },
        poleOpts: {
            '4': '4 Poles',
            '6': '6 Poles',
            '8': '8 Poles',
            '12': '12 Poles',
            '16': '16 Poles'
        },
        windingOpts: {
            'Hairpin Cobre': 'Hairpin Copper Bars',
            'Distribuído Litz': 'Distributed Copper Litz',
            'Concentrado': 'Concentrated Wound Coils',
            'Alumínio Leve': 'Copper-Clad Aluminum'
        },
        windingShort: {
            'Hairpin Cobre': 'Hairpin',
            'Distribuído Litz': 'Litz Cu',
            'Concentrado': 'Concentrated',
            'Alumínio Leve': 'Alu. Clad'
        },
        housingOpts: {
            'Alumínio Fundido': 'Cast Aluminum',
            'Alumínio Billet': 'CNC Billet Aluminum',
            'Magnésio': 'Magnesium Alloy',
            'Fibra de Carbono': 'Carbon Fiber Sleeve',
            'Titânio': 'Titanium Housing'
        },
        rotorOpts: {
            'Neodímio N52 (V-Shape)': 'Neodymium N52 (V-IPM)',
            'Halbach Array': 'Halbach Magnet Array',
            'Gaiola de Cobre': 'Copper Squirrel Cage',
            'Rotor Bobinado (EESM)': 'Wound Field Rotor (EESM)',
            'Manga Carbono (Alta RPM)': 'Carbon-Sleeved High-RPM'
        },
        rotorShort: {
            'Neodímio N52 (V-Shape)': 'N52 V-IPM',
            'Halbach Array': 'Halbach',
            'Gaiola de Cobre': 'Cu Cage',
            'Rotor Bobinado (EESM)': 'EESM Wound',
            'Manga Carbono (Alta RPM)': 'Carbon Sleeve'
        },
        coolingOpts: {
            'Ar (Aletas)': 'Air-Cooled Fins',
            'Glicol (Camisa Água)': 'Liquid Glycol Jacket',
            'Óleo Direto': 'Direct Oil Spray Cooling',
            'Imersão Dielétrica': 'Dielectric Full Immersion'
        },
        coolingShort: {
            'Ar (Aletas)': 'Air Fins',
            'Glicol (Camisa Água)': 'Glycol',
            'Óleo Direto': 'Direct Oil',
            'Imersão Dielétrica': 'Dielectric'
        },
        bearingOpts: {
            'Aço Padrão': 'Steel Ball Bearings',
            'Cerâmica Si3N4': 'Hybrid Ceramic (Si3N4)',
            'Magnético Ativo': 'Active Magnetic (Ultra-RPM)'
        },
        fwOpts: {
            'Conservador': 'Conservative (Efficiency)',
            'Equilibrado': 'Balanced (MTPA+FW)',
            'Agressivo': 'Aggressive (High-RPM Top End)'
        },
        regenOpts: {
            'Desligada': 'Off (Free Coast)',
            'Standard (50 kW)': 'Standard (~50 kW)',
            'One-Pedal Alta (180 kW)': 'One-Pedal High (~180 kW)',
            'Track Regen (Max)': 'Track Regen (Max)'
        },
        regenShort: {
            'Desligada': 'Off',
            'Standard (50 kW)': '50 kW',
            'One-Pedal Alta (180 kW)': '180 kW',
            'Track Regen (Max)': 'Max'
        },
        voltageOpts: {
            '400': '400 V (Standard EV)',
            '800': '800 V (Performance HV)',
            '900': '900 V (Ultra-HV)',
            '1200': '1200 V (Track HV)'
        },
        inverterOpts: {
            'IGBT Silício': 'Silicon IGBT',
            'SiC Dual': 'Silicon Carbide (SiC)',
            'SiC Racing 1200A': 'Dual-Stage SiC Track',
            'GaN Alta Freq.': 'Gallium Nitride (GaN)'
        },
        inverterShort: {
            'IGBT Silício': 'IGBT',
            'SiC Dual': 'SiC Dual',
            'SiC Racing 1200A': 'SiC Track',
            'GaN Alta Freq.': 'GaN HV'
        },
        batteryOpts: {
            'LFP (LiFePO4)': 'LFP (Lithium Iron)',
            'NMC 811': 'NMC 811 (High Energy)',
            'NCA Performance': 'NCA (High Discharge)',
            'Estado Sólido': 'Solid-State Cell',
            'Supercondensador': 'Hybrid Supercapacitor'
        },
        driveModeOpts: {
            'Eco': 'Eco (70% Current)',
            'Normal': 'Normal (Balanced)',
            'Sport': 'Sport (Instant Response)',
            'Ludicrous': 'Ludicrous (Overboost)'
        },
        effWord: 'Eff.',
        regenWord: 'Regen',
        rotorWord: 'Rotor',
        reducerWord: 'Reducer',
        invWord: 'Inv.',
        warnTipSpeed: (v: string, lim: string) => `High rotor tip speed (${v} m/s > ${lim} m/s)`,
        warnBackEmf: (rpm: number, v: number) => `RPM exceeds ${v}V back-EMF ceiling (${rpm} RPM)`,
        warnThermal: (kw: number, cap: number) => `Thermal overload (${kw} kW/unit > ${cap} kW cooling limit)`
    }
};
export type EvTranslations = (typeof EV_I18N)['pt'];
