# Cambota, bielas e pistões 3D: desenho

Data: 2026-12-22 · Estado: aprovado e implementado

## Objetivo

Dar mais detalhe à cambota, às bielas e aos pistões, para que o interior do motor pareça mecânica real na Vista Corte.

**Fora desta fase:** distribuição, volante e polia, bloco e cabeça, Wankel. A física, o som e os motores guardados não mudam.

**Seria um falhanço se:** as peças se atravessassem, o motor ficasse menos fluido, ou só o 4 em linha ficasse bem.

## Abordagens

| Opção | Prós e contras |
|---|---|
| **A. Peças geradas por código (escolhida)** | Adapta-se a curso, diâmetro, formato e n.º de cilindros. Mais trabalho de geometria. |
| B. Juntar mais formas simples | Rápido, mas mantém o aspeto de blocos e aumenta as operações de desenho. |
| C. Modelos CAD/Blender | Mais realista, mas não se adapta às configurações e aumenta o download. |

## O que se vai ver

### Cambota

```
nariz   apoio  braço moente braço  apoio  ...  flange
 ═╤═   ██████   ▐█▌  ▓▓▓▓   ▐█▌   ██████  ...  ▐█▌ (parafusos)
                 └─ contrapeso em leque, do lado oposto ao moente
```

- Deixa de haver varão a atravessar o motor: só existe veio nos apoios.
- Braços com contrapeso em leque, arestas chanfradas e raio de concordância junto aos moentes.
- Moentes polidos e braços com acabamento forjado. Mantêm-se os insertos de tungsténio.
- Nariz com chaveta à frente e flange aparafusada atrás.
- Furos de óleo representados por rebaixos escuros, sem furar a malha.
- As capas de mancal passam para os apoios, entre cilindros.

A disposição sai dos ângulos de ignição que a app já calcula. Entre dois cilindros vizinhos:

| Situação | Resultado |
|---|---|
| Par V/W/boxer com o mesmo ângulo de moente | Um moente partilhado por duas bielas |
| Par V/W/boxer com ângulos diferentes | Dois moentes separados por um braço fino |
| Restantes casos | Apoio principal entre os dois |

Com os ângulos atuais, o V8 a 90° e o V12 a 60° partilham moentes. V6, V8 a 60°, W e boxer ficam com moentes desfasados. **Não se alteram os ângulos**, para não mexer na ordem de ignição nem no som.

### Bielas

- Corpo em I que alarga até à cabeça, olhal com casquilho em bronze.
- Capa separada por uma linha de junta, com dois parafusos.
- A largura encolhe quando o par de cilindros está muito próximo (W16 e diâmetros pequenos).

### Pistões

- Ranhuras reais com três segmentos.
- Saia recortada nos lados do cavilhão, com revestimento de grafite a seguir a curvatura.
- Cavilhão oco.
- Coroa com cavidade e cavas para 2 ou 4 válvulas, conforme a configuração. Sem cavas nos motores a 2 tempos.

## Limites medidos

Calculado para 1 a 16 cilindros em I, VR, V, W e boxer, com a escala de diâmetro em 0,72, 1 e 1,32 (unidades da cena):

- Apoio principal mais estreito: 0,130 (W). Há espaço em todos os casos.
- Espaço mínimo para o braço fino: 0,033 (W, diâmetro mínimo). O braço tem de caber aí, com folga.
- Com diâmetro máximo e curso mínimo, o contrapeso atual (raio 0,184) já toca na saia do pistão (0,150). O raio novo fica limitado pela folga ao pistão no ponto morto inferior.

## Como encaixa no código

- **Novo `src/graphics/rotatingAssembly.ts`:** funções puras que calculam a disposição da cambota e geram as malhas. Fica separado porque `iceViewer.ts` já tem 5007 linhas.
- **`iceViewer.ts`:** cria as malhas em `rebuildScene()` e desenha-as em `renderGL()`. Saem o varão, as peças antigas e as três cópias das capas de mancal.
- **`webglCore.ts`:** as malhas antigas são libertadas a cada reconstrução, para não acumular memória gráfica ao mudar parâmetros.
- `crankWeb` mantém-se, porque o motor a vapor também o usa.
- A identificação ao passar o rato continua a ser feita peça a peça, e não por uma caixa única à volta da cambota.
- Mantêm-se a Vista Explosiva, a animação de montagem, as cores por material e as descrições das peças.
- Cada malha tem versão normal e versão simplificada para o Modo Leve.
- Sem dependências novas.

## Como se confirma que ficou bem

**Testes automáticos** (I, VR, V, W e boxer, 1 a 16 cilindros, diâmetro e curso nos extremos):

- apoios, braços e bielas não se sobrepõem ao longo do eixo;
- o contrapeso não toca no pistão;
- o V8 a 90° tem 4 moentes e 5 apoios; o 4 em linha tem 4 moentes e 5 apoios;
- cada malha é fechada, tem as faces viradas para fora e fica abaixo de 65 536 vértices.

**Desempenho:** as operações de desenho por frame não podem aumentar. Valores atuais do motor completo: I4 533, V8 685, W16 1157.

**Visual:** comparação antes/depois em I4, V6, V8, boxer 6, VR6 e W16, incluindo Vista Explosiva e Modo Leve.

**Regressão:** os 71 testes existentes, a verificação de tipos e o build continuam a passar.

## Fica ao critério de quem implementa

Número de segmentos das malhas, medidas exatas de chanfros e raios, e tons dos acabamentos, desde que respeitem os pontos acima.
