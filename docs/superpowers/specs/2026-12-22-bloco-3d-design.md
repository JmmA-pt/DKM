# Bloco 3D e corte real: desenho

Data: 2026-12-22 · Estado: aprovado e implementado

## Objetivo

Trocar a caixa translúcida do bloco por um bloco com camisas, passagens de água e apoios da cambota, e fazer da Vista Corte um corte a sério, que mostre a cambota, as bielas e os pistões.

**Fora desta etapa:** pormenor da cabeça (câmaras, condutas, válvulas), distribuição, volante e Wankel. A física, o som e os motores guardados não mudam.

**Seria um falhanço se:** o interior se visse pior do que hoje, as peças móveis atravessassem o bloco, ou o motor ficasse menos fluido.

## O que se passa hoje

Parte da cambota, bielas e pistões que nenhuma peça opaca tapa, na vista inicial (frente) e do lado oposto (trás). O véu das peças translúcidas não entra na conta.

| Motor | Antes | Estimativa do desenho | Medido no final |
|---|---|---|---|
| I4 | 44% / 56% | 94% / 94% | 91% / 91% |
| VR6 | 38% / 51% | 94% / 94% | 92% / 92% |
| Boxer 6 | 49% / 48% | 88% / 82% | 85% / 80% |
| V8 a 90° | 30% / 36% | 52% / 54% | 40% / 39% |
| W16 | 13% / 16% | 55% / 54% | 38% / 36% |

- São estimativas, feitas a cortar as formas atuais numa cópia temporária, com a admissão e o escape do lado cortado também removidos.
- Nos V e W, o que mais tapa é a cabeça com a tampa das válvulas. Cortar só o bloco quase não ajudaria.
- Nos V e W, a bancada de trás fica sempre atrás da da frente. Por isso não se chega aos valores dos outros formatos.

## Abordagens

| Opção | Prós e contras |
|---|---|
| **A. Bloco gerado por código + plano de corte (proposta)** | Corte limpo com faces maciças; segue a câmara e adapta-se a todos os formatos. Mais trabalho de geometria. |
| B. Manter o bloco translúcido e juntar pormenor | Mais simples, mas mais peças translúcidas sobrepostas tornam o interior mais confuso. |
| C. Modelar já o bloco aberto de um lado | Sem alterações ao shader, mas o corte ficava fixo e o lado oposto continuava tapado. |

## O corte

```
   Em linha / VR            V / W (em degrau)           Boxer
      |███                    ░░ \  | ███              ░░░░░░░░░░
      |███                  ░░░░  \ |███               ──────────
   ░░ |███                    ░░░  \|██                ██████████
      |███                        |███
   ░ = retirado   █ = fica    (visto de frente)
```

- **Em linha e VR:** plano vertical pelo eixo da cambota.
- **V e W:** a bancada do lado da câmara é cortada a meio dos cilindros; o cárter é cortado pelo eixo da cambota. As duas bancadas sobrepõem-se em baixo, por isso a face cortada é tapada com o stencil buffer (`capSection`).
- **Boxer:** plano horizontal pelo eixo da cambota.
- Retira-se sempre o lado virado para a câmara. Ao dar a volta ao motor, o corte muda de lado, com uma margem para não oscilar.
- As faces cortadas aparecem maciças: metal claro no bloco, mais escuro nas camisas, azul nas passagens de água.
- A cabeça, a tampa e o cárter de óleo são cortados pelo mesmo plano, mas continuam a ser formas simples até à etapa seguinte.
- Admissão, escape, alternador, filtro de óleo e motor de arranque do lado cortado ficam translúcidos, para não desaparecerem.
- Com a Vista Corte desligada, o bloco aparece fechado e inteiro.

## O bloco

- Bancada com cilindros abertos de verdade e camisas com espessura visível.
- Passagens de água de cada lado dos cilindros.
- Topo maquinado e junta da cabeça. O topo sobe até à cabeça: hoje fica abaixo da coroa do pistão no ponto morto superior (0,999 contra 1,02).
- Cárter com paredes, divisórias nos apoios da cambota e capas de mancal com dois parafusos.
- Nervuras, tampões de latão e parafusos exteriores mantêm-se.

## Medidas que condicionam o desenho

- **Em linha, V e boxer:** há parede suficiente entre cilindros (pelo menos 0,54 do raio do cilindro).
- **VR e W: os cilindros vizinhos sobrepõem-se em baixo** (até 0,18 do raio), porque o espaço entre eles é curto. Com camisas reais, isso via-se. Proposta: aumentar o passo entre cilindros de 1,65 para 1,9 raios. A parede mínima passa a 0,065 do raio, e o W16 fica cerca de 14% mais comprido.
- **Curso máximo com diâmetro mínimo:** as bielas atravessam hoje a parede do cárter. A largura do cárter passa a depender também do curso.

## Como encaixa no código

- **Novo `src/graphics/engineBlock.ts`:** funções puras que geram as malhas do bloco, como na primeira fase. O construtor de sólidos de `rotatingAssembly.ts` passa a ser partilhado.
- **`webglCore.ts`:** plano de corte no shader, desligado por omissão. Os visualizadores elétrico, a jato, a vapor e de chassis não mudam de aspeto.
- **`iceViewer.ts`:** troca as caixas do bloco e as camisas translúcidas pelas malhas novas e escolhe o plano.
- As malhas são reaproveitadas enquanto a geometria não mudar.
- Mantêm-se a Vista Explosiva, a animação de montagem, as cores por material e a identificação ao passar o rato.
- O Modo Leve usa malhas simplificadas, com o mesmo corte. Sem dependências novas.

## Como se confirma que ficou bem

**Testes automáticos** (todos os formatos, 1 a 16 cilindros, diâmetro e curso nos extremos):

- malhas fechadas, viradas para fora e abaixo de 65 536 vértices;
- cilindros vizinhos sem sobreposição, com parede entre eles;
- pistões dentro das camisas; bielas e contrapesos sem tocar no cárter;
- coroa do pistão abaixo do topo do bloco.

**Visibilidade:** repetir a medição da tabela com o bloco final. Nenhum motor pode ficar pior do que hoje.

**Desempenho:** as operações de desenho não podem passar dos valores atuais (I4 485, V8 581, W16 945).

**Visual:** I4, V6, V8, boxer 6, VR6 e W16, de frente e de trás, com o corte ligado e desligado, na Vista Explosiva e no Modo Leve. Confirmar também os modos Híbrido e Track Sim, que usam o mesmo motor.

## Fica ao critério de quem implementa

Número de segmentos, tons exatos, espessuras e raios, desde que respeitem os pontos acima.
