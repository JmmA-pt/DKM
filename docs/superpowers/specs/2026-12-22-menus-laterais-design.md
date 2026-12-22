# Menus laterais: desenho

Data: 2026-12-22 · Estado: implementado

## Objetivo

Ver o motor. Os menus deixam de estar por cima dele, perdem os números e passam para uma barra lateral de símbolos que se abre com um clique.

**Não muda:** as opções em si, os valores, a física, o som, os motores guardados e o ecrã inicial.

**Fora do plano:** o vapor e o jato ficam como estão, com os menus atuais. Não são apagados.

**Seria um falhanço se:** alguma opção de hoje desaparecesse, fossem precisos mais cliques para as opções mais usadas, ou o motor continuasse tapado com o menu aberto.

## Hoje

Parte do ecrã coberta por menus, medida a 1440 × 900 no motor de combustão:

| Situação | Coberto |
|---|---|
| Motor desligado, página 1 | 23% |
| Motor ligado, página 3 | 35% |
| Caixa de Velocidades aberta | 47% |

- As opções estão em três sítios: páginas 1 a 5 em baixo, botões em cima à esquerda, vista em cima à direita.
- Volante e damper estão na página das válvulas; combustível, radiador e rotação máxima estão na página da admissão.
- As opções que não se aplicam (por exemplo, pressão do turbo num motor atmosférico) ficam à vista, só desativadas.

## Abordagens

| Opção | Prós e contras |
|---|---|
| **A. Barra que se abre, com as opções por baixo do nome (proposta)** | Uma só zona do ecrã, cerca de 300 px. Os nomes e as opções ficam juntos. Só uma categoria aberta de cada vez. |
| B. Barra com nomes e uma segunda coluna para as opções | Nomes sempre todos à vista, mas ocupa cerca de 500 px. |
| C. Barra fixa de símbolos e um cartão flutuante | Ocupa pouco, mas os nomes só aparecem ao passar o rato, o que falha em ecrãs táteis. |

## Barra lateral

- **Fechada:** cerca de 56 px, só símbolos. O nome aparece ao passar o rato.
- **Clique num símbolo:** a barra abre, mostra os nomes de todas as categorias e as opções da que foi escolhida.
- **Clique noutra categoria:** troca. Clicar na que está aberta, no botão de fechar ou Esc: volta aos símbolos.
- Clicar no motor não a fecha, para se poder rodar o motor enquanto se escolhe.
- **O motor desvia-se** e centra-se no espaço livre.
- As opções que não se aplicam ficam escondidas em vez de desativadas. Os valores mantêm-se.
- O 3D acompanha: abrir Caixa mostra a caixa, abrir Escape mostra o escape, as outras mostram o motor.
- A barra lembra-se de estar aberta ou fechada enquanto o site estiver aberto.

## Painel do motor

Um só painel, no canto inferior direito, com 480 × 228 px, e 400 × 190 px em janelas pequenas (as versões de 240 × 112 e 320 × 152 px ficaram pequenas demais). Junta o que hoje está em três sítios.

- **Conta-rotações analógico:** ponteiro, zona vermelha e o número das rotações no centro. Usa o mostrador que o site já tem (`tachometerGauge.ts`).
- **Potência e binário:** o valor atual, com uma barra que enche até ao máximo do motor, e o máximo escrito ao lado. Com o motor desligado mostra só os máximos. Clicar abre as curvas completas em Resultados.
- Os valores atuais são os da curva do dyno para as rotações do momento, tal como hoje no gráfico. Ou seja, são os de carga máxima e não descem com o acelerador.
- **Controlos:** ligar/desligar, acelerador, mudança e câmara lenta, numa linha por baixo.
- **Cilindros:** bolas de cor, só na combustão e no híbrido e só com o motor ligado. A legenda aparece ao passar o rato.
- **kW/Nm ou cv/lb-ft:** o botão de unidades fica em Resultados, junto às curvas, para o painel ser pequeno.
- **Definições:** a opção de conta-rotações digital deixa de existir. Fica só a escolha de mostrar ou não o número no centro.
- **Chassis e Pista** usam o mesmo painel, com os comandos próprios de cada um (travar e guardar no Chassis; os da volta ficam na barra lateral da Pista).

## Vista

Em cima à direita, só símbolos: corte, vista explosiva (sempre visível), rodar, repor, ver tudo junto e vista limpa. Em cima à esquerda fica apenas o botão Início.

## Categorias

### Combustão e híbrido

| Categoria | Opções |
|---|---|
| Bloco | formato, cilindros, ângulo em V (só V e W), diâmetro, curso, material do motor |
| Cambota e pistões | material do pistão, volante, damper, peso do damper, rotação máxima |
| Válvulas | árvore de cames, tipo de válvulas, válvulas por cilindro |
| Admissão | tipo de admissão, tipo e material da intake; com turbo: multi-turbo, pressão, controlo do boost; com supercharger: pressão |
| Combustível | alimentação, combustível, compressão, radiador |
| Escape | tipo, ponteiras, junção, diâmetro |
| Caixa | tipo, mudanças, embraiagem, discos, relação final, relações |
| Parte elétrica (só híbrido) | as 12 opções de hoje, em dois grupos: motor elétrico e bateria |
| Resultados | dados do conjunto e curvas do dyno |
| Fine Tuner | como hoje, na barra |

### Outros motores

| Motor | Categorias |
|---|---|
| Elétrico | Estator, Rotor (com rolamentos, peso e arrefecimento), Inversor e condução (com enfraquecimento de campo e regeneração), Bateria, Caixa, Resultados, Fine Tuner |
| Chassis | Carroçaria, Pesos, Transmissão (tração e diferencial), Travões, Suspensão, Resultados, Fine Tuner |
| Pista | Motor e circuito, Volta, Resultados |

No fundo da barra, separados por uma linha: Garagem de Chassis (ou Voltar ao Motor), Motores Guardados e Definições, onde hoje existem.

## Telemóvel

Abaixo de 680 px, a barra passa para o fundo do ecrã, com os símbolos na horizontal. A categoria abre numa folha até meia altura e o motor fica visível em cima. O painel reduz-se a uma faixa: conta-rotações pequeno, potência, binário e ligar.

## Como se faz

- Uma única peça nova, `src/ui/sideMenu.ts`, usada nestes motores, com a lista de categorias de cada um.
- Os campos atuais são mudados de sítio com os mesmos identificadores. Os controladores e o Fine Tuner continuam a funcionar sem reescrita.
- Uma segunda peça, `src/ui/enginePanel.ts`, para o painel do motor.
- A câmara passa a contar com o espaço ocupado pela barra.
- Símbolos SVG desenhados no próprio projeto, sem bibliotecas novas. Textos em português e inglês.
- Acessível por teclado: setas, Enter, Esc, e nome em cada símbolo.

## Etapas

1. Barra lateral, painel do motor e vista no motor de combustão e híbrido.
2. Elétrico e chassis.
3. Pista.
4. Telemóvel e teclado.

## Verificação

- Um teste confirma que todos os campos de hoje existem numa e só numa categoria.
- Volto a medir a cobertura. Meta: até 10% com a barra fechada e até 30% aberta, sem tapar o motor.
  Medido a 1440 × 900: 7% fechada; 24% aberta (28% em Resultados e Fine Tuner, onde a barra é mais larga). A 1024 × 768: 11% fechada e 35% aberta.
- Comparação visual em todos estes motores, e confirmação de que o vapor e o jato não mudaram, a 1440 × 900, 1024 × 768 e 375 × 812, em português e inglês.
- Testes, tipos e build.
