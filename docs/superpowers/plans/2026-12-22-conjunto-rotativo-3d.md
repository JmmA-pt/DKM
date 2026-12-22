# Cambota, bielas e pistões 3D: plano de implementação

**Objetivo:** substituir as formas simples da cambota, bielas e pistões por malhas geradas por código.

**Arquitetura:** funções puras em `rotatingAssembly.ts` calculam a disposição e devolvem `MeshData`. O `iceViewer.ts` cria os buffers em `rebuildScene()` e desenha-os em `renderGL()`.

**Desenho:** [2026-12-22-conjunto-rotativo-3d-design.md](../specs/2026-12-22-conjunto-rotativo-3d-design.md)

## Restrições globais

- Sem dependências novas; física, som e ângulos de ignição inalterados.
- Cada malha tem menos de 65 536 vértices, com versão normal e simplificada.
- Operações de desenho por frame (V/W a 90°): I4 ≤ 533, V8 ≤ 685, W16 ≤ 1157.
- `crankWeb` mantém-se (motor a vapor). O Wankel mantém o veio atual.

## Pontos a vigiar

- Número ímpar de cilindros em V/W/boxer: a última coluna tem só um cilindro.
- 1 cilindro: não há vizinho para calcular a espessura dos braços.
- Diâmetro máximo com curso mínimo: contrapeso contra pistão.
- Mudar parâmetros muitas vezes: as malhas antigas têm de ser libertadas.
- Alternar o Modo Leve sem reconstruir a cena.

## Tarefa 1: disposição da cambota

Ficheiros: `src/graphics/rotatingAssembly.ts`, `tests/rotatingAssembly.test.ts`

- [x] Teste que falha: ordem e contiguidade ao longo do eixo, bielas dentro dos moentes, folga ao pistão, contagens de V8 a 90° (4 moentes, 5 apoios), I4 (4 e 5) e V12 a 60° (6 e 7).
- [x] `computeCrankLayout(input: CrankLayoutInput): CrankLayout`, com `mains`, `pins`, `webs`, `rodW` e `cwR`.

## Tarefa 2: malhas

Ficheiros: os mesmos.

- [x] Teste que falha: cada malha é fechada, tem volume positivo, normais unitárias viradas para fora e respeita o limite de vértices.
- [x] `buildCrankMeshes(layout, detail)`: `forged`, `ground`, `tungsten`, `oilHoles`.
- [x] `buildRodMeshes(spec, detail)`: `body`, `bronze`, `bolts`.
- [x] `buildPistonMeshes(spec, detail)`: `body`, `coating`, `ring1`, `ring2`, `ring3`, `pin`.

## Tarefa 3: integração

Ficheiros: `src/graphics/iceViewer.ts`, `src/graphics/webglCore.ts`

- [x] `webglCore.ts`: `releaseMesh(mesh)` e registo do rato separado do desenho.
- [x] `iceViewer.ts`: criar e libertar malhas, desenhar, e pôr as capas de mancal nos apoios.

## Tarefa 4: verificação

- [x] Comparação visual em I4, V6, V8, B6, VR6 e W16, com Vista Explosiva e Modo Leve.
- [x] Contagem de operações de desenho, tempo de reconstrução, testes, tipos e build.
