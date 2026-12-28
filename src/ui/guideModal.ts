import { appState } from '../state/appState';
import type { AppLang } from '../types/powertrain';

interface GuideItem {
  name: string;
  desc: string;
}

interface GuideStep {
  title: string;
  lead: string;
  items: GuideItem[];
}

const GUIDE_DATA: Record<
  AppLang,
  {
    modalTitle: string;
    prev: string;
    next: string;
    done: string;
    steps: GuideStep[];
  }
> = {
  pt: {
    modalTitle: 'GUIA DO SIMULADOR',
    prev: '← Anterior',
    next: 'Seguinte →',
    done: 'Concluir',
    steps: [
      {
        title: '1 · Os 3 Tipos de Motorização',
        lead: 'No ecrã inicial escolhes a arquitetura base do grupo propulsor que queres construir e simular em 3D e no banco de ensaio.',
        items: [
          {
            name: 'ICE · Combustão Interna',
            desc: 'Motor térmico puro (gasolina, E85, metanol, nitrometano ou diesel) com todas as opções mecânicas, sobrealimentação, caixa e escape.',
          },
          {
            name: 'Híbrido (Combustão + Elétrico)',
            desc: 'Combina o motor ICE com assistência elétrica (MHEV 48V, Power-Split, Paralelo P2, PHEV P2+P4, EREV ou Hypercar MGU-K+H) e bateria HV.',
          },
          {
            name: '100% Elétrico (EV)',
            desc: 'Tração puramente elétrica com topologias Single, Dual AWD, Tri ou Quad-Motor, rotor, inversor SiC/GaN, bateria HV e travagem regenerativa.',
          },
        ],
      },
      {
        title: '2 · Página 1: Bloco, Geometria & Materiais',
        lead: 'Define o esqueleto físico do motor. Cada alteração muda o modelo 3D, a cilindrada, o peso, o som e os limites mecânicos.',
        items: [
          {
            name: 'Formato & Cilindros (ICE)',
            desc: 'I (Em Linha), V (60°/90°), VR (V estreito), W, Boxer (opostos) e Wankel (rotativo 1–4 rotores). Altera a ordem de ignição e o equilíbrio.',
          },
          {
            name: 'Diâmetro (Bore) & Curso (Stroke)',
            desc: 'Determinam a cilindrada e o carácter: curso curto favorece altas RPM; curso longo entrega mais binário em baixa rotação.',
          },
          {
            name: 'Materiais do Bloco & Pistões',
            desc: 'Alumínio, Ferro Fundido, Billet, Magnésio e Titânio ajustam rigidez estrutural, tolerância de pressão (boost) e massa rotativa.',
          },
          {
            name: 'Página 1 no Modo EV',
            desc: 'Configura a Topologia (1 a 4 motores), tipo de motor (PMSM, Fluxo Axial YASA, EESM, Indução), diâmetro do estator, comprimento e polos.',
          },
        ],
      },
      {
        title: '3 · Página 2: Distribuição, Válvulas, Volante & Damper',
        lead: 'Controla como o motor respira em alta rotação, a suavidade mecânica e a rapidez com que sobe e desce de rotação.',
        items: [
          {
            name: 'Camshaft & Distribuição',
            desc: 'DOHC (dupla árvore), SOHC, OHV (varetas) ou Freevalve (sem cames, controlo eletropneumático).',
          },
          {
            name: 'Tipo de Válvulas & N.º/Cil.',
            desc: 'Molas, VVT, VTEC, Desmodrómico, Pneumático ou Freevalve definem a rotação máxima antes de flutuação de válvulas.',
          },
          {
            name: 'Volante & Harmonic Damper',
            desc: 'Volantes leves (Cromoly/Carbono) dão resposta imediata. O peso do Damper protege a cambota — usa o botão Ideal para o ponto ótimo.',
          },
          {
            name: 'Página 2 no Modo EV',
            desc: 'Ajusta enrolamento (Hairpin/Litz), material da carcaça, tipo de rotor, arrefecimento, rolamentos, field weakening, regeneração e massa do rotor.',
          },
        ],
      },
      {
        title: '4 · Página 3: Admissão, Pressão & Combustível',
        lead: 'É aqui que ganhas densidade de ar e potência real — respeitando a física de detonação e limites de temperatura.',
        items: [
          {
            name: 'Admissão & Multi-Turbo',
            desc: 'Atmosférico, Turbo, Supercompressor, Biturbo, Quad Turbo ou Twincharge (Paralelo, Sequencial ou Compound) com pressão ajustável em bar.',
          },
          {
            name: 'Tipo & Material da Intake + Radiador',
            desc: 'ITBs e Velocity Stacks maximizam resposta em alta; Dual-Plenum favorece binário; radiadores Triple-Pass/Água-Ar seguram cargas altas.',
          },
          {
            name: 'Alimentação, Combustível & Compressão',
            desc: 'Injeção vs Carburador e octanagem/química (91 a 110 RON, E85, Metanol, Nitrometano, Diesel) limitam a taxa de compressão segura.',
          },
          {
            name: 'Página 3 no Modo EV',
            desc: 'Configura tensão do sistema (400V/800V+), inversor (IGBT/SiC/GaN), química/formato da bateria (kWh), arquitetura do pack e modo de condução.',
          },
        ],
      },
      {
        title: '5 · Página 4, Dyno Curves & Subsistemas 3D',
        lead: 'A Página 4 resume arquitetura, cilindrada, potência e binário de pico, enquanto a barra superior abre subsistemas 3D dedicados.',
        items: [
          {
            name: 'Dyno Curves & Unidades',
            desc: 'Curvas de potência e binário em tempo real (com linha tracejada da base ICE no modo Híbrido). Alterna entre kW/Nm e hp/lb-ft e passa o rato pelo gráfico.',
          },
          {
            name: 'Caixa de Velocidades & Escape',
            desc: 'Manual, Gated, Sequencial, DCT, Multi-Embraiagem, Automática, AMT ou E-CVT planetária; escape OEM, Cat-Back, Inconel 4-1, Titânio ou Straight Pipe com X/H/Y-Pipe.',
          },
          {
            name: 'Parte Elétrica & Ver Tudo Junto',
            desc: 'No modo Híbrido configura o motor elétrico e bateria HV; “Ver Tudo Junto” une combustão, caixa, escape e conjunto elétrico no mesmo palco 3D.',
          },
          {
            name: 'Motores Guardados',
            desc: 'Guarda, pesquisa, edita, exporta/importa em JSON e recarrega rapidamente qualquer configuração criada.',
          },
        ],
      },
      {
        title: '6 · Controlos ao Vivo, Áudio & Ambiente 3D',
        lead: 'Interage diretamente com o motor a trabalhar no centro do ecrã e personaliza o som e o estúdio nas Definições.',
        items: [
          {
            name: 'Ligar, Acelerador, Mudanças (Q/E) & Slow Mo',
            desc: 'Liga o motor, arrasta o acelerador (0–100%) ou mantém Espaço premido para aceleração total. Usa Q e E para reduzir/subir mudanças conforme a caixa e Slow Mo (1x–10x) para observar pistões e válvulas.',
          },
          {
            name: 'Ciclo dos Cilindros & Vista Corte',
            desc: 'Acompanha Admissão, Compressão, Expansão e Exaustão em tempo real e alterna a Vista Corte transparente ou Auto-Rodar.',
          },
          {
            name: 'Definições: Som, Ambiente 3D & Modo Leve',
            desc: 'Ativa síntese áudio dinâmica por tipo de motor, a oficina 3D completa (porta de garagem, vigas e dinamómetro) ou o Modo Leve para 40–60 FPS.',
          },
        ],
      },
      {
        title: '7 · Fine Tuner Mode em Detalhe',
        lead: 'O modo avançado transforma o simulador numa bancada completa de engenharia automóvel com visualização PBR, IA e inspeção peça a peça.',
        items: [
          {
            name: 'Assistente IA & Tipo de Carro',
            desc: 'Escolhe o tipo de veículo (Citadino a Camião TIR 30T) e objetivo (Equilibrado, Pista, Autonomia, Carga) ou descreve o carro em texto livre para receber recomendações dentro dos limites físicos.',
          },
          {
            name: 'Peso (1T–30T) & Métricas Reais',
            desc: 'Calcula consumo/autonomia (L/100km, kWh/100km, MPG/MPGe), peso real do motor e caixa, dimensões (C×L×P e encaixe no cofre), 0–100 km/h, vel. máx. e rampa (%).',
          },
          {
            name: 'Iluminação PBR, Combustão & Intro 3D',
            desc: 'Ativa materiais ultrarrealistas (fundição, CNC, carbono), explosões reais de combustão nos cilindros e animação cinematográfica de montagem (▶ 3D Intro).',
          },
          {
            name: 'Vista Explosiva & Inspeção de Peças',
            desc: 'Explora a Vista Explosiva (só leitura) e passa o rato sobre qualquer componente 3D para consultar tamanho, especificações e material.',
          },
        ],
      },
    ],
  },
  en: {
    modalTitle: 'SIMULATOR GUIDE',
    prev: '← Previous',
    next: 'Next →',
    done: 'Finish',
    steps: [
      {
        title: '1 · The 3 Powertrain Types',
        lead: 'From the launcher screen, choose the core powertrain architecture you want to engineer and simulate in 3D and on the dyno.',
        items: [
          {
            name: 'ICE · Internal Combustion',
            desc: 'Pure thermal engine (gasoline, E85, methanol, nitromethane or diesel) with full valvetrain, induction, gearbox and exhaust tuning.',
          },
          {
            name: 'Hybrid (Combustion + Electric)',
            desc: 'Pairs the ICE engine with electric assist (MHEV 48V, Power-Split, Parallel P2, PHEV P2+P4, EREV or Hypercar MGU-K+H) and an HV battery.',
          },
          {
            name: '100% Electric (EV)',
            desc: 'Pure electric propulsion with Single, Dual AWD, Tri or Quad-Motor topologies, rotor/stator sizing, SiC/GaN inverter and regenerative braking.',
          },
        ],
      },
      {
        title: '2 · Page 1: Block, Geometry & Materials',
        lead: 'Shapes the physical core of the engine. Every parameter updates the 3D mesh, displacement, weight, sound and stress limits.',
        items: [
          {
            name: 'Layout & Cylinders (ICE)',
            desc: 'I (Inline), V (60°/90°), VR, W, Boxer (flat-opposed) and Wankel (1–4 rotors). Changes firing order and reciprocating balance.',
          },
          {
            name: 'Bore & Stroke',
            desc: 'Set displacement and engine character: short stroke favors high RPM; long stroke builds low-end torque.',
          },
          {
            name: 'Block & Piston Materials',
            desc: 'Aluminum, Cast Iron, Billet, Magnesium and Titanium adjust structural stiffness, boost tolerance and reciprocating mass.',
          },
          {
            name: 'Page 1 in EV Mode',
            desc: 'Configure Topology (1–4 motors), motor type (PMSM, Axial Flux, EESM, Induction), stator diameter, stack length and poles.',
          },
        ],
      },
      {
        title: '3 · Page 2: Valvetrain, Flywheel & Damper',
        lead: 'Controls high-RPM breathing, mechanical smoothness and how fast the engine revs.',
        items: [
          {
            name: 'Camshaft & Valvetrain',
            desc: 'DOHC, SOHC, OHV pushrod or camless Freevalve (electro-pneumatic actuation).',
          },
          {
            name: 'Valve Actuation & Valves/Cyl',
            desc: 'Coil Springs, VVT, VTEC, Desmodromic, Pneumatic or Freevalve determine safe max RPM before valve float.',
          },
          {
            name: 'Flywheel & Harmonic Damper',
            desc: 'Lightweight flywheels (Chromoly/Carbon) sharpen throttle response. Damper weight protects the crank — click Ideal for the sweet spot.',
          },
          {
            name: 'Page 2 in EV Mode',
            desc: 'Tune winding (Hairpin/Litz), housing material, rotor type, cooling, bearings, field weakening, regen mode and rotor mass.',
          },
        ],
      },
      {
        title: '4 · Page 3: Induction, Boost & Fuel',
        lead: 'Builds air density and real power output while respecting knock and thermal physics limits.',
        items: [
          {
            name: 'Induction & Multi-Turbo',
            desc: 'Naturally Aspirated, Turbo, Supercharger, Twin-Turbo, Quad-Turbo or Twincharge (Parallel, Sequential or Compound) with adjustable bar boost.',
          },
          {
            name: 'Intake Type, Material & Radiator',
            desc: 'ITBs and Velocity Stacks favor top-end flow; Dual-Plenum boosts mid-range torque; Triple-Pass / Charge Cooler radiators handle heavy heat loads.',
          },
          {
            name: 'Fuel System, Fuel & Compression',
            desc: 'Fuel Injection vs Carburetor and fuel chemistry (91–110 RON, E85, Methanol, Nitromethane, Diesel) govern safe compression ratios.',
          },
          {
            name: 'Page 3 in EV Mode',
            desc: 'Set pack voltage (400V/800V+), inverter (IGBT/SiC/GaN), battery chemistry/capacity (kWh), pack architecture and drive mode.',
          },
        ],
      },
      {
        title: '5 · Page 4, Dyno Curves & 3D Subsystems',
        lead: 'Page 4 summarizes architecture, displacement and peak numbers, while the top bar opens dedicated 3D subsystem views.',
        items: [
          {
            name: 'Dyno Curves & Units',
            desc: 'Real-time power and torque curves (with dashed ICE baseline in Hybrid mode). Toggle kW/Nm vs hp/lb-ft and hover the chart for exact RPM readouts.',
          },
          {
            name: 'Gearbox & Exhaust',
            desc: 'Manual, Gated, Sequential, DCT, Multi-Clutch, Automatic, AMT or E-CVT; OEM, Cat-Back, Inconel 4-1, Titanium or Straight Pipe exhaust with X/H/Y-Pipe.',
          },
          {
            name: 'Electric Subsystem & View All',
            desc: 'In Hybrid mode, inspect and tune the e-motor and HV battery; “View All Together” connects combustion, gearbox, exhaust and HV hardware in 3D.',
          },
          {
            name: 'Saved Engines (Garage)',
            desc: 'Save, search, edit, JSON export/import and reload any build you create.',
          },
        ],
      },
      {
        title: '6 · Live Controls, Audio & 3D Studio',
        lead: 'Operate the running engine at the center of the viewport and customize sound and studio visuals in Settings.',
        items: [
          {
            name: 'Start, Throttle, Gears (Q/E) & Slow Mo',
            desc: 'Start the engine, drag the throttle bar (0–100%) or hold Space for full throttle. Press Q / E to downshift or upshift through your gearbox speeds, and Slow Mo (1x–10x) to inspect pistons and valves.',
          },
          {
            name: 'Cylinder Cycle & Cutaway',
            desc: 'Track Intake, Compression, Power and Exhaust strokes live and toggle transparent Cutaway or Auto-Rotate.',
          },
          {
            name: 'Settings: Audio, 3D Studio & Lightweight',
            desc: 'Enable dynamic Web Audio synthesis per layout, the enclosed 3D workshop bay, or Lightweight Mode for steady 40–60 FPS.',
          },
        ],
      },
      {
        title: '7 · Fine Tuner Mode in Detail',
        lead: 'Transforms the simulator into a complete vehicle engineering suite with PBR materials, AI advisor and part-by-part inspection.',
        items: [
          {
            name: 'AI Tuning Advisor & Car Archetype',
            desc: 'Pick a vehicle class (City Hatch to 30T Semi) and goal (Balanced, Track, Autonomy, Haulage) or describe your build to get physics-safe tuning advice.',
          },
          {
            name: 'Vehicle Weight (1T–30T) & Real Metrics',
            desc: 'Computes fuel/energy economy (L/100km, kWh/100km, MPG/MPGe), engine + gearbox weight, bay fit dimensions, 0–100 km/h, top speed and max grade (%).',
          },
          {
            name: 'PBR Lighting, Combustion & 3D Intro',
            desc: 'Unlocks ultra-realistic cast/CNC/carbon surface shading, real cylinder combustion flashes and the cinematic assembly intro (▶ 3D Intro).',
          },
          {
            name: 'Exploded View & Part Inspection',
            desc: 'Toggle read-only Exploded View and hover any 3D component to inspect its exact size, specs and material.',
          },
        ],
      },
    ],
  },
};

export function createGuideModal(opts: { closeSettings: () => void }) {
  const backdrop = document.getElementById('guide-backdrop') as HTMLElement | null;
  const btnOpen = document.getElementById('settings-btn-guide');
  const btnClose = document.getElementById('btn-guide-close');
  const btnPrev = document.getElementById('btn-guide-prev') as HTMLButtonElement | null;
  const btnNext = document.getElementById('btn-guide-next') as HTMLButtonElement | null;
  const titleEl = document.getElementById('guide-modal-title');
  const pillEl = document.getElementById('guide-step-pill');
  const stepTitleEl = document.getElementById('guide-step-title');
  const stepLeadEl = document.getElementById('guide-step-lead');
  const itemsEl = document.getElementById('guide-step-items');
  const shortcutsEl = document.getElementById('guide-shortcuts-card');
  const dotBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-guide-step]'));

  let currentStep = 0;

  function render() {
    const lang: AppLang = appState.appLang === 'en' ? 'en' : 'pt';
    const dict = GUIDE_DATA[lang] || GUIDE_DATA.pt;
    const total = dict.steps.length;
    currentStep = Math.max(0, Math.min(total - 1, currentStep));
    const step = dict.steps[currentStep];

    if (titleEl) titleEl.textContent = dict.modalTitle;
    if (pillEl) pillEl.textContent = `${currentStep + 1} / ${total}`;
    if (stepTitleEl) stepTitleEl.textContent = step.title;
    if (stepLeadEl) stepLeadEl.textContent = step.lead;

    if (itemsEl) {
      itemsEl.innerHTML = '';
      for (const item of step.items) {
        const card = document.createElement('div');
        card.className = 'guide-item-card';
        const strong = document.createElement('strong');
        strong.textContent = item.name;
        const span = document.createElement('span');
        span.textContent = item.desc;
        card.append(strong, span);
        itemsEl.appendChild(card);
      }
    }

    if (shortcutsEl) {
      const showShortcuts = currentStep === 5;
      shortcutsEl.hidden = !showShortcuts;
      if (showShortcuts) {
        const isEn = lang === 'en';
        const title = isEn ? 'Keyboard Shortcuts' : 'Atalhos de Teclado';
        const rows = isEn
          ? [
              ['Shift', 'Brake (hold)'],
              ['Space', 'Throttle (hold)'],
              ['Q / E', 'Shift down / up'],
              ['Space', 'Skip intro'],
            ]
          : [
              ['Shift', 'Travar (manter premido)'],
              ['Espaço', 'Acelerar (manter premido)'],
              ['Q / E', 'Reduzir / subir mudança'],
              ['Espaço', 'Saltar intro'],
            ];
        shortcutsEl.innerHTML = '';
        const heading = document.createElement('div');
        heading.className = 'guide-shortcuts-title';
        heading.textContent = title;
        const grid = document.createElement('div');
        grid.className = 'guide-shortcuts-grid';
        for (const [key, desc] of rows) {
          const row = document.createElement('div');
          row.className = 'guide-shortcut-row';
          const kbd = document.createElement('span');
          kbd.className = 'guide-shortcut-kbd';
          kbd.textContent = key;
          const lbl = document.createElement('span');
          lbl.textContent = desc;
          row.append(kbd, lbl);
          grid.appendChild(row);
        }
        shortcutsEl.append(heading, grid);
      }
    }

    dotBtns.forEach((b, idx) => {
      b.classList.toggle('ativo', idx === currentStep);
      b.setAttribute('aria-selected', idx === currentStep ? 'true' : 'false');
    });

    if (btnPrev) {
      btnPrev.textContent = dict.prev;
      btnPrev.disabled = currentStep === 0;
    }
    if (btnNext) {
      btnNext.textContent = currentStep === total - 1 ? dict.done : dict.next;
    }
  }

  function setOpen(open: boolean) {
    if (!backdrop) return;
    if (open) {
      render();
      backdrop.hidden = false;
    } else {
      backdrop.hidden = true;
    }
  }

  btnOpen?.addEventListener('click', () => {
    opts.closeSettings();
    currentStep = 0;
    setOpen(true);
  });
  btnClose?.addEventListener('click', () => setOpen(false));
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) setOpen(false);
  });
  btnPrev?.addEventListener('click', () => {
    if (currentStep > 0) {
      currentStep--;
      render();
    }
  });
  btnNext?.addEventListener('click', () => {
    const total = GUIDE_DATA.pt.steps.length;
    if (currentStep < total - 1) {
      currentStep++;
      render();
    } else {
      setOpen(false);
    }
  });
  dotBtns.forEach((b) => {
    b.addEventListener('click', () => {
      const idx = parseInt(b.getAttribute('data-guide-step') || '0', 10);
      if (Number.isFinite(idx)) {
        currentStep = idx;
        render();
      }
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop && !backdrop.hidden) {
      setOpen(false);
    }
  });

  return { syncLang: render };
}
